/**
 * Standalone MessageBridge — runs the Pixel Office in a plain browser tab.
 *
 * Replaces VS Code extension responsibilities:
 *  - Loads sprites from /assets/ via fetch + canvas decode
 *  - Loads default layout from /assets/default-layout.json
 *  - Persists layout and agent seats to localStorage
 *  - Dispatches synthetic messages identical to the VS Code extension protocol
 */

import type { MessageBridge } from './MessageBridge.js'

/* ── Constants ─────────────────────────────────────────────────── */

const CHAR_COUNT = 6
const CHAR_FRAME_W = 16
const CHAR_FRAME_H = 32
const CHAR_FRAMES_PER_ROW = 7
const CHAR_DIRECTIONS = ['down', 'up', 'right'] as const

const FLOOR_TILE_SIZE = 16
const FLOOR_PATTERN_COUNT = 7

const WALL_PIECE_WIDTH = 16
const WALL_PIECE_HEIGHT = 32
const WALL_GRID_COLS = 4
const WALL_BITMASK_COUNT = 16

const ALPHA_THRESHOLD = 10

const STORAGE_KEY_LAYOUT = 'pixel-agents-standalone-layout'
const STORAGE_KEY_SEATS = 'pixel-agents-standalone-seats'
const STORAGE_KEY_SOUND = 'pixel-agents-standalone-sound'

/* ── PNG → SpriteData helpers ──────────────────────────────────── */

/** Decode a PNG URL into an ImageData via an offscreen canvas. */
async function loadImageData(url: string): Promise<ImageData | null> {
  try {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error(`Failed to load ${url}`))
      img.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = img.width
    canvas.height = img.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    return ctx.getImageData(0, 0, img.width, img.height)
  } catch {
    console.warn(`[StandaloneBridge] Could not load image: ${url}`)
    return null
  }
}

/** Extract a sub-region of an ImageData as SpriteData (string[][]). */
function regionToSprite(
  imgData: ImageData,
  ox: number, oy: number,
  w: number, h: number,
): string[][] {
  const sprite: string[][] = []
  for (let y = 0; y < h; y++) {
    const row: string[] = []
    for (let x = 0; x < w; x++) {
      const idx = ((oy + y) * imgData.width + (ox + x)) * 4
      const r = imgData.data[idx]
      const g = imgData.data[idx + 1]
      const b = imgData.data[idx + 2]
      const a = imgData.data[idx + 3]
      if (a < ALPHA_THRESHOLD) {
        row.push('')
      } else {
        row.push(
          `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase(),
        )
      }
    }
    sprite.push(row)
  }
  return sprite
}

/* ── Asset loaders ─────────────────────────────────────────────── */

async function loadCharacterSprites(basePath: string) {
  const characters: Array<{ down: string[][][]; up: string[][][]; right: string[][][] }> = []

  for (let ci = 0; ci < CHAR_COUNT; ci++) {
    const imgData = await loadImageData(`${basePath}/characters/char_${ci}.png`)
    if (!imgData) return null

    const charData: { down: string[][][]; up: string[][][]; right: string[][][] } = {
      down: [], up: [], right: [],
    }
    for (let dirIdx = 0; dirIdx < CHAR_DIRECTIONS.length; dirIdx++) {
      const dir = CHAR_DIRECTIONS[dirIdx]
      const rowOffsetY = dirIdx * CHAR_FRAME_H
      const frames: string[][][] = []
      for (let f = 0; f < CHAR_FRAMES_PER_ROW; f++) {
        frames.push(regionToSprite(imgData, f * CHAR_FRAME_W, rowOffsetY, CHAR_FRAME_W, CHAR_FRAME_H))
      }
      charData[dir] = frames
    }
    characters.push(charData)
  }
  return characters
}

async function loadFloorTiles(basePath: string) {
  const imgData = await loadImageData(`${basePath}/floors.png`)
  if (!imgData) return null

  const sprites: string[][][] = []
  for (let t = 0; t < FLOOR_PATTERN_COUNT; t++) {
    sprites.push(regionToSprite(imgData, t * FLOOR_TILE_SIZE, 0, FLOOR_TILE_SIZE, FLOOR_TILE_SIZE))
  }
  return sprites
}

async function loadWallTiles(basePath: string) {
  const imgData = await loadImageData(`${basePath}/walls.png`)
  if (!imgData) return null

  const sprites: string[][][] = []
  for (let mask = 0; mask < WALL_BITMASK_COUNT; mask++) {
    const ox = (mask % WALL_GRID_COLS) * WALL_PIECE_WIDTH
    const oy = Math.floor(mask / WALL_GRID_COLS) * WALL_PIECE_HEIGHT
    sprites.push(regionToSprite(imgData, ox, oy, WALL_PIECE_WIDTH, WALL_PIECE_HEIGHT))
  }
  return sprites
}

async function loadFurnitureAssets(basePath: string) {
  try {
    const res = await fetch(`${basePath}/furniture/furniture-catalog.json`)
    if (!res.ok) return null
    const data = await res.json()
    const catalog = data.assets || []
    const sprites: Record<string, string[][]> = {}

    for (const asset of catalog) {
      let filePath = asset.file
      if (!filePath.startsWith('assets/')) filePath = `assets/${filePath}`
      const imgData = await loadImageData(`/${filePath}`)
      if (imgData) {
        sprites[asset.id] = regionToSprite(imgData, 0, 0, asset.width, asset.height)
      }
    }
    return { catalog, sprites }
  } catch {
    return null
  }
}

async function loadDefaultLayout(basePath: string) {
  try {
    // Check localStorage first
    const saved = localStorage.getItem(STORAGE_KEY_LAYOUT)
    if (saved) {
      return JSON.parse(saved)
    }
    // Fall back to bundled default
    const res = await fetch(`${basePath}/default-layout.json`)
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

/* ── Bridge ─────────────────────────────────────────────────────── */

export function createStandaloneBridge(): MessageBridge {
  const listeners = new Set<(msg: unknown) => void>()

  /** Emit a synthetic message to all registered listeners (mimics extension → webview). */
  function emit(msg: unknown): void {
    for (const fn of listeners) {
      try { fn(msg) } catch (e) { console.error('[StandaloneBridge] listener error:', e) }
    }
  }

  /** Handle outbound messages from the webview (mimics webview → extension). */
  function handleOutbound(msg: Record<string, unknown>): void {
    switch (msg.type) {
      case 'webviewReady':
        // Kick off asset loading + layout delivery
        bootstrap()
        break
      case 'saveLayout':
        localStorage.setItem(STORAGE_KEY_LAYOUT, JSON.stringify(msg.layout))
        break
      case 'saveAgentSeats':
        localStorage.setItem(STORAGE_KEY_SEATS, JSON.stringify(msg.seats))
        break
      case 'setSoundEnabled':
        localStorage.setItem(STORAGE_KEY_SOUND, JSON.stringify(msg.enabled))
        break
      case 'openClaude':
        console.log('[StandaloneBridge] "Open Claude" requested — no-op in standalone mode')
        break
      case 'focusAgent':
      case 'closeAgent':
        console.log(`[StandaloneBridge] ${msg.type} id=${msg.id} — no-op in standalone mode`)
        break
      case 'openSessionsFolder':
      case 'exportLayout':
      case 'importLayout':
        console.log(`[StandaloneBridge] ${msg.type} — not available in standalone mode`)
        break
      default:
        console.log(`[StandaloneBridge] Unhandled outbound: ${msg.type}`)
    }
  }

  async function bootstrap(): Promise<void> {
    const basePath = './assets'

    // Load sound preference
    try {
      const soundStr = localStorage.getItem(STORAGE_KEY_SOUND)
      emit({ type: 'settingsLoaded', soundEnabled: soundStr ? JSON.parse(soundStr) : true })
    } catch {
      emit({ type: 'settingsLoaded', soundEnabled: true })
    }

    // Load sprites in parallel
    const [characters, floors, walls, furniture] = await Promise.all([
      loadCharacterSprites(basePath),
      loadFloorTiles(basePath),
      loadWallTiles(basePath),
      loadFurnitureAssets(basePath),
    ])

    if (characters) {
      emit({ type: 'characterSpritesLoaded', characters })
    }
    if (floors) {
      emit({ type: 'floorTilesLoaded', sprites: floors })
    }
    if (walls) {
      emit({ type: 'wallTilesLoaded', sprites: walls })
    }
    if (furniture) {
      emit({ type: 'furnitureAssetsLoaded', catalog: furniture.catalog, sprites: furniture.sprites })
    }

    // Load layout
    const layout = await loadDefaultLayout(basePath)
    emit({ type: 'layoutLoaded', layout })

    // Restore agent seats
    try {
      const seatsStr = localStorage.getItem(STORAGE_KEY_SEATS)
      if (seatsStr) {
        const meta = JSON.parse(seatsStr)
        // No agents to restore yet — this will be used when AgentChattr adapter spawns agents
        console.log('[StandaloneBridge] Restored seat assignments:', Object.keys(meta).length)
      }
    } catch { /* ignore */ }

    // No existing agents in standalone — they'll be added via addAgent() calls later
    emit({ type: 'existingAgents', agents: [], agentMeta: {} })
  }

  return {
    postMessage(msg: unknown): void {
      // Schedule to next microtask so callers don't see synchronous side effects
      queueMicrotask(() => handleOutbound(msg as Record<string, unknown>))
    },

    onMessage(handler: (msg: unknown) => void): () => void {
      listeners.add(handler)
      return () => listeners.delete(handler)
    },

    injectMessage(msg: unknown): void {
      emit(msg)
    },
  }
}
