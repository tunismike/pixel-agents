/**
 * AgentChattrAdapter — connects to AgentChattr's WebSocket and translates
 * its events into Pixel Agents office messages.
 *
 * AgentChattr events (from its WS at ws://host:8300/ws?token=xxx):
 *   - {type: "agents", data: {name: {color, label}}}       → agent registry
 *   - {type: "status", data: {agent: {...}, paused}}        → online/offline
 *   - {type: "message", data: {sender, text, type, ...}}    → chat/join/leave
 *   - {type: "typing", agent, active}                       → typing indicator
 *
 * Pixel Agents messages (injected via bridge.injectMessage):
 *   - agentCreated {id}
 *   - agentMeta {id, name, color, label, isAgent}
 *   - agentClosed {id}
 *   - agentStatus {id, status: "active" | "waiting"}
 *   - agentToolStart {id, toolId, status}
 *   - agentToolDone {id, toolId}
 *   - agentToolsClear {id}
 *   - agentSpeakingBubble {id, text}
 *   - agentMentionWalk {fromId, toId}
 */

import type { MessageBridge } from './MessageBridge.js'
import { AgentRegistry } from './AgentRegistry.js'
import type { AgentConfig } from './AgentRegistry.js'

/* ── Types ─────────────────────────────────────────────────────── */

interface ChatMessage {
  id: number
  sender: string
  text: string
  type: string          // "chat" | "join" | "leave" | "system"
  timestamp: number
  time: string
  attachments?: Array<{ url: string; name: string }>
  reply_to?: number | null
}

interface AgentChattrEvent {
  type: string
  data?: unknown
  agent?: string
  active?: boolean
}

/** A chat message stored for the feed UI */
export interface ChatFeedMessage {
  id: number
  sender: string
  text: string
  msgType: string  // "chat" | "join" | "leave" | "system"
  time: string
  color: string | null  // sender's AgentChattr color, or null
}

export interface AgentChattrAdapterOptions {
  /** AgentChattr WebSocket URL, e.g. "ws://127.0.0.1:8300/ws?token=abc123" */
  wsUrl: string
  /** Bridge with injectMessage support */
  bridge: MessageBridge
  /** Auto-reconnect delay in ms (default 3000) */
  reconnectDelay?: number
  /** How long a "typing" animation plays after a message (ms, default 2000) */
  typingDurationMs?: number
  /** Callback when connection state changes */
  onConnectionChange?: (connected: boolean) => void
  /** Callback when a new chat message is received */
  onChatMessage?: (msg: ChatFeedMessage) => void
}

/* ── Adapter ───────────────────────────────────────────────────── */

export class AgentChattrAdapter {
  private ws: WebSocket | null = null
  private bridge: MessageBridge
  private wsUrl: string
  private reconnectDelay: number
  private typingDurationMs: number
  private onConnectionChange?: (connected: boolean) => void
  private onChatMessage?: (msg: ChatFeedMessage) => void

  /** Consolidated agent identity state */
  readonly registry = new AgentRegistry()
  /** Active typing timers per agent (to auto-clear) */
  private typingTimers = new Map<string, ReturnType<typeof setTimeout>>()
  /** Active "tool" IDs per agent (synthetic, for animation) */
  private activeToolIds = new Map<string, string>()
  /** Reconnect timer handle */
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  /** Whether we intentionally disconnected */
  private disposed = false
  /** Username from AgentChattr settings (default sender for outbound messages) */
  private username = 'user'

  constructor(opts: AgentChattrAdapterOptions) {
    this.bridge = opts.bridge
    this.wsUrl = opts.wsUrl
    this.reconnectDelay = opts.reconnectDelay ?? 3000
    this.typingDurationMs = opts.typingDurationMs ?? 2000
    this.onConnectionChange = opts.onConnectionChange
    this.onChatMessage = opts.onChatMessage
  }

  /** Start the WebSocket connection */
  connect(): void {
    this.disposed = false
    this.createWebSocket()
  }

  /** Cleanly disconnect and stop reconnecting */
  disconnect(): void {
    this.disposed = true
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.ws) {
      this.ws.close()
      this.ws = null
    }
    // Clear all typing timers
    for (const timer of this.typingTimers.values()) clearTimeout(timer)
    this.typingTimers.clear()
  }

  /** Check if currently connected */
  get connected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN
  }

  /** Send a chat message to AgentChattr */
  sendMessage(text: string, sender?: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return
    const trimmed = text.trim()
    if (!trimmed) return
    this.ws.send(JSON.stringify({
      type: 'message',
      text: trimmed,
      sender: sender ?? this.username,
    }))
  }

  /** Get the list of known agent names (for @mention autocomplete) */
  getAgentNames(): string[] {
    return this.registry.getAgentNames()
  }

  /** Get the configured username */
  getUsername(): string {
    return this.username
  }

  /* ── Internal ──────────────────────────────────────────────── */

  private inject(msg: unknown): void {
    if (this.bridge.injectMessage) {
      this.bridge.injectMessage(msg)
    }
  }

  private createWebSocket(): void {
    try {
      this.ws = new WebSocket(this.wsUrl)
    } catch (e) {
      console.error('[AgentChattrAdapter] Failed to create WebSocket:', e)
      this.scheduleReconnect()
      return
    }

    this.ws.onopen = () => {
      console.log('[AgentChattrAdapter] Connected to AgentChattr')
      this.onConnectionChange?.(true)
    }

    this.ws.onclose = () => {
      console.log('[AgentChattrAdapter] Disconnected')
      this.onConnectionChange?.(false)
      if (!this.disposed) this.scheduleReconnect()
    }

    this.ws.onerror = (e) => {
      console.warn('[AgentChattrAdapter] WebSocket error:', e)
    }

    this.ws.onmessage = (e) => {
      try {
        const event = JSON.parse(e.data) as AgentChattrEvent
        this.handleEvent(event)
      } catch (err) {
        console.warn('[AgentChattrAdapter] Failed to parse message:', err)
      }
    }
  }

  private scheduleReconnect(): void {
    if (this.disposed) return
    if (this.reconnectTimer) return
    console.log(`[AgentChattrAdapter] Reconnecting in ${this.reconnectDelay}ms...`)
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.createWebSocket()
    }, this.reconnectDelay)
  }

  /* ── Agent ID management ───────────────────────────────────── */

  /** Get or create a Pixel Agents character ID for a given sender name. */
  private ensureAgent(name: string): number {
    const existing = this.registry.getId(name)
    if (existing !== undefined) return existing

    const id = this.registry.ensureId(name)
    const meta = this.registry.getMeta(name)

    // Spawn the character in the office
    this.inject({ type: 'agentCreated', id })
    // Send metadata so UI can display name + color
    if (meta) {
      this.inject({
        type: 'agentMeta',
        id: meta.id,
        name: meta.name,
        color: meta.color,
        label: meta.label,
        isAgent: meta.isAgent,
      })
    }

    console.log(`[AgentChattrAdapter] Spawned character id=${id} for "${name}"`)
    return id
  }

  /** Remove an agent's character from the office. */
  private removeAgent(name: string): void {
    const id = this.registry.getId(name)
    if (id === undefined) return

    // Clear any active tool animation
    this.clearToolAnimation(name)

    this.inject({ type: 'agentClosed', id })
    this.registry.remove(name)

    console.log(`[AgentChattrAdapter] Removed character id=${id} for "${name}"`)
  }

  /* ── Tool animation helpers ────────────────────────────────── */

  /**
   * Start a synthetic "tool" animation on an agent's character.
   * This makes the character sit at their desk and type/read.
   */
  private startToolAnimation(name: string, status: string): void {
    const id = this.registry.getId(name)
    if (id === undefined) return

    // Clear existing tool if any
    this.clearToolAnimation(name)

    const toolId = `chattr-${name}-${Date.now()}`
    this.activeToolIds.set(name, toolId)

    this.inject({ type: 'agentStatus', id, status: 'active' })
    this.inject({ type: 'agentToolStart', id, toolId, status })
  }

  /** End the current tool animation for an agent. */
  private clearToolAnimation(name: string): void {
    const id = this.registry.getId(name)
    const toolId = this.activeToolIds.get(name)
    if (id === undefined || !toolId) return

    this.inject({ type: 'agentToolDone', id, toolId })
    this.inject({ type: 'agentToolsClear', id })
    this.activeToolIds.delete(name)

    // Clear any pending typing timer
    const timer = this.typingTimers.get(name)
    if (timer) {
      clearTimeout(timer)
      this.typingTimers.delete(name)
    }
  }

  /**
   * Play a brief typing animation, then auto-clear after typingDurationMs.
   * Used when an agent sends a chat message.
   */
  private flashTypingAnimation(name: string, status: string): void {
    this.startToolAnimation(name, status)

    const timer = setTimeout(() => {
      this.typingTimers.delete(name)
      this.clearToolAnimation(name)
      // Set to waiting after typing
      const id = this.registry.getId(name)
      if (id !== undefined) {
        this.inject({ type: 'agentStatus', id, status: 'waiting' })
      }
    }, this.typingDurationMs)

    this.typingTimers.set(name, timer)
  }

  /* ── Event handlers ────────────────────────────────────────── */

  private handleEvent(event: AgentChattrEvent): void {
    switch (event.type) {
      case 'agents':
        this.handleAgentsConfig(event.data as Record<string, AgentConfig>)
        break
      case 'status':
        this.handleStatus(event.data as Record<string, unknown>)
        break
      case 'message':
        this.handleMessage(event.data as ChatMessage)
        break
      case 'typing':
        this.handleTyping(event.agent!, event.active!)
        break
      case 'settings':
        this.handleSettings(event.data as Record<string, unknown>)
        break
      case 'todos':
      case 'todo_update':
      case 'clear':
        // These are AgentChattr UI concerns, not office-relevant
        break
      default:
        break
    }
  }

  /**
   * "agents" event — sent on connect with the registry of configured agents.
   * We store names so we can distinguish agents from human users.
   */
  private handleAgentsConfig(data: Record<string, AgentConfig>): void {
    this.registry.setAgentConfigs(data)
    console.log('[AgentChattrAdapter] Agent registry:', this.registry.getAgentNames())
  }

  /** "settings" event — capture username for outbound messages */
  private handleSettings(data: Record<string, unknown>): void {
    if (typeof data.username === 'string' && data.username) {
      this.username = data.username
    }
  }

  /**
   * "status" event — agent online/offline/busy state.
   * Shape: { paused: bool, claude: { available, busy, label, color, session_id }, ... }
   */
  private handleStatus(data: Record<string, unknown>): void {
    for (const [key, value] of Object.entries(data)) {
      if (key === 'paused') continue
      if (!this.registry.isKnownAgent(key)) continue

      const agentStatus = value as { available?: boolean; busy?: boolean } | undefined
      if (!agentStatus) continue

      if (agentStatus.available) {
        // Agent is online — ensure character exists
        const id = this.ensureAgent(key)

        // Map busy state to character activity
        if (agentStatus.busy) {
          // Agent is actively working — sit at desk and type
          this.startToolAnimation(key, 'Working...')
          this.inject({ type: 'agentStatus', id, status: 'active' })
        } else {
          // Agent is available but idle — stop any tool animation
          this.clearToolAnimation(key)
          this.inject({ type: 'agentStatus', id, status: 'waiting' })
        }
      } else {
        // Agent went offline — remove character
        this.removeAgent(key)
      }
    }
  }

  /**
   * "message" event — a chat message was posted.
   *
   * Mapping:
   *   - type "join"  → spawn character + brief animation
   *   - type "leave" → despawn character
   *   - type "chat"  → typing animation + speech bubble on the sender
   *   - @mentions    → walk sender toward mentioned agent
   */
  private handleMessage(msg: ChatMessage): void {
    const { sender, text, type } = msg

    // Emit feed message for all types
    const senderConfig = this.registry.getConfig(sender)
    this.onChatMessage?.({
      id: msg.id,
      sender,
      text,
      msgType: type,
      time: msg.time,
      color: senderConfig?.color ?? null,
    })

    if (type === 'join') {
      this.ensureAgent(sender)
      return
    }

    if (type === 'leave') {
      this.removeAgent(sender)
      return
    }

    // For system messages, ignore
    if (type === 'system' || sender === 'system') return

    // Ensure the sender has a character (handles both agents and humans)
    const senderId = this.ensureAgent(sender)

    // Determine animation label
    const isAgent = this.registry.isKnownAgent(sender)
    const truncated = text.length > 40 ? text.slice(0, 37) + '...' : text
    const label = isAgent
      ? `Responding: ${truncated}`
      : `Says: ${truncated}`

    // Flash a typing animation for the sender
    this.flashTypingAnimation(sender, label)

    // Show a speech bubble with the message text
    this.inject({ type: 'agentSpeakingBubble', id: senderId, text })

    // Detect @mentions and trigger mention walks
    const mentionPattern = /@(\w+)/g
    let match: RegExpExecArray | null
    while ((match = mentionPattern.exec(text)) !== null) {
      const mentionedName = match[1]
      const mentionedId = this.registry.getId(mentionedName)
      if (mentionedId !== undefined && mentionedId !== senderId) {
        this.inject({ type: 'agentMentionWalk', fromId: senderId, toId: mentionedId })
      }
    }
  }

  /**
   * "typing" event — real-time typing indicator from AgentChattr.
   *
   * Note: AgentChattr only sends these for agents that have active
   * terminal sessions, not for MCP-connected agents. So this is
   * a best-effort enhancement.
   */
  private handleTyping(agent: string, active: boolean): void {
    if (!this.registry.hasName(agent)) return

    if (active) {
      this.startToolAnimation(agent, 'Thinking...')
    } else {
      this.clearToolAnimation(agent)
    }
  }
}
