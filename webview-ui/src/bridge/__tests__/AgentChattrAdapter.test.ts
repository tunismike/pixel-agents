/**
 * Integration tests for AgentChattrAdapter.
 *
 * Uses a mock WebSocket to simulate the AgentChattr server and verifies
 * that inbound WS events produce the correct bridge.injectMessage calls.
 *
 * Requires: vitest (not yet in devDeps).
 * Install: npm i -D vitest jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { AgentChattrAdapter } from '../AgentChattrAdapter.js'
import type { MessageBridge } from '../MessageBridge.js'

/* ── Mock WebSocket ────────────────────────────────────────────── */

type WSHandler = ((ev: { data: string }) => void) | null

class MockWebSocket {
  static OPEN = 1
  static CLOSED = 3
  static instances: MockWebSocket[] = []

  readyState = MockWebSocket.OPEN
  onopen: (() => void) | null = null
  onclose: (() => void) | null = null
  onerror: ((e: unknown) => void) | null = null
  onmessage: WSHandler = null
  sent: string[] = []
  url: string

  constructor(url: string) {
    this.url = url
    MockWebSocket.instances.push(this)
    // Simulate async open
    queueMicrotask(() => this.onopen?.())
  }

  send(data: string) {
    this.sent.push(data)
  }

  close() {
    this.readyState = MockWebSocket.CLOSED
    queueMicrotask(() => this.onclose?.())
  }

  /** Test helper: simulate server sending a JSON message */
  serverSend(event: unknown) {
    this.onmessage?.({ data: JSON.stringify(event) })
  }
}

/* ── Test helpers ──────────────────────────────────────────────── */

function createMockBridge(): MessageBridge & { injected: unknown[] } {
  const injected: unknown[] = []
  return {
    postMessage: vi.fn(),
    onMessage: vi.fn().mockReturnValue(() => {}),
    injectMessage: (msg: unknown) => injected.push(msg),
    injected,
  }
}

function findInjected(bridge: { injected: unknown[] }, type: string): unknown[] {
  return bridge.injected.filter((m: unknown) => (m as { type: string }).type === type)
}

function lastInjected(bridge: { injected: unknown[] }, type: string): unknown {
  const matches = findInjected(bridge, type)
  return matches[matches.length - 1]
}

/* ── Tests ─────────────────────────────────────────────────────── */

describe('AgentChattrAdapter', () => {
  let originalWebSocket: typeof globalThis.WebSocket

  beforeEach(() => {
    MockWebSocket.instances = []
    originalWebSocket = globalThis.WebSocket
    globalThis.WebSocket = MockWebSocket as unknown as typeof WebSocket
  })

  afterEach(() => {
    globalThis.WebSocket = originalWebSocket
  })

  function createAdapter(bridge: MessageBridge, overrides?: Partial<Parameters<typeof AgentChattrAdapter.prototype.connect>[0]>) {
    return new AgentChattrAdapter({
      wsUrl: 'ws://127.0.0.1:8300/ws?token=test',
      bridge,
      reconnectDelay: 100,
      typingDurationMs: 50,
      ...overrides,
    })
  }

  function getWs(): MockWebSocket {
    return MockWebSocket.instances[MockWebSocket.instances.length - 1]
  }

  // ── Connection lifecycle ──────────────────────────────────────

  it('calls onConnectionChange(true) when WebSocket opens', async () => {
    const onConnectionChange = vi.fn()
    const bridge = createMockBridge()
    const adapter = new AgentChattrAdapter({
      wsUrl: 'ws://test/ws',
      bridge,
      onConnectionChange,
    })
    adapter.connect()
    await flushMicrotasks()

    expect(onConnectionChange).toHaveBeenCalledWith(true)
  })

  it('calls onConnectionChange(false) when WebSocket closes', async () => {
    const onConnectionChange = vi.fn()
    const bridge = createMockBridge()
    const adapter = new AgentChattrAdapter({
      wsUrl: 'ws://test/ws',
      bridge,
      reconnectDelay: 99999, // prevent reconnect noise
      onConnectionChange,
    })
    adapter.connect()
    await flushMicrotasks()
    onConnectionChange.mockClear()

    adapter.disconnect()
    await flushMicrotasks()

    expect(onConnectionChange).toHaveBeenCalledWith(false)
  })

  it('does not reconnect after explicit disconnect', async () => {
    vi.useFakeTimers()
    const bridge = createMockBridge()
    const adapter = new AgentChattrAdapter({
      wsUrl: 'ws://test/ws',
      bridge,
      reconnectDelay: 100,
    })
    adapter.connect()
    await vi.advanceTimersByTimeAsync(0)
    adapter.disconnect()
    await vi.advanceTimersByTimeAsync(0)

    const countBefore = MockWebSocket.instances.length
    vi.advanceTimersByTime(500)
    expect(MockWebSocket.instances.length).toBe(countBefore)
    vi.useRealTimers()
  })

  // ── agents event → registry ───────────────────────────────────

  it('populates agent names from "agents" event', async () => {
    const bridge = createMockBridge()
    const adapter = createAdapter(bridge)
    adapter.connect()
    await flushMicrotasks()

    getWs().serverSend({
      type: 'agents',
      data: {
        claude: { color: '#7c3aed', label: 'Claude' },
        codex: { color: '#2563eb', label: 'Codex' },
      },
    })

    expect(adapter.getAgentNames()).toEqual(['claude', 'codex'])
  })

  // ── settings event → username ─────────────────────────────────

  it('captures username from "settings" event', async () => {
    const bridge = createMockBridge()
    const adapter = createAdapter(bridge)
    adapter.connect()
    await flushMicrotasks()

    getWs().serverSend({ type: 'settings', data: { username: 'mike' } })
    expect(adapter.getUsername()).toBe('mike')
  })

  // ── status event → spawn/despawn/busy ─────────────────────────

  it('spawns character when agent comes online', async () => {
    const bridge = createMockBridge()
    const adapter = createAdapter(bridge)
    adapter.connect()
    await flushMicrotasks()

    // Register agent first
    getWs().serverSend({ type: 'agents', data: { claude: { color: '#7c3aed', label: 'Claude' } } })

    // Agent comes online
    getWs().serverSend({ type: 'status', data: { claude: { available: true, busy: false } } })

    expect(findInjected(bridge, 'agentCreated')).toHaveLength(1)
    expect(lastInjected(bridge, 'agentMeta')).toMatchObject({
      type: 'agentMeta',
      name: 'claude',
      color: '#7c3aed',
      label: 'Claude',
      isAgent: true,
    })
  })

  it('removes character when agent goes offline', async () => {
    const bridge = createMockBridge()
    const adapter = createAdapter(bridge)
    adapter.connect()
    await flushMicrotasks()

    getWs().serverSend({ type: 'agents', data: { claude: { color: '#7c3aed', label: 'Claude' } } })
    getWs().serverSend({ type: 'status', data: { claude: { available: true, busy: false } } })
    bridge.injected.length = 0

    getWs().serverSend({ type: 'status', data: { claude: { available: false } } })

    expect(findInjected(bridge, 'agentClosed')).toHaveLength(1)
  })

  it('sets active status when agent is busy', async () => {
    const bridge = createMockBridge()
    const adapter = createAdapter(bridge)
    adapter.connect()
    await flushMicrotasks()

    getWs().serverSend({ type: 'agents', data: { claude: { color: '#7c3aed', label: 'Claude' } } })
    getWs().serverSend({ type: 'status', data: { claude: { available: true, busy: true } } })

    const statusMsgs = findInjected(bridge, 'agentStatus') as { status: string }[]
    const lastStatus = statusMsgs[statusMsgs.length - 1]
    expect(lastStatus.status).toBe('active')

    expect(findInjected(bridge, 'agentToolStart').length).toBeGreaterThan(0)
  })

  // ── message event → chat/join/leave ───────────────────────────

  it('emits ChatFeedMessage for chat messages', async () => {
    const onChatMessage = vi.fn()
    const bridge = createMockBridge()
    const adapter = new AgentChattrAdapter({
      wsUrl: 'ws://test/ws',
      bridge,
      typingDurationMs: 50,
      onChatMessage,
    })
    adapter.connect()
    await flushMicrotasks()

    getWs().serverSend({ type: 'agents', data: { claude: { color: '#7c3aed', label: 'Claude' } } })
    getWs().serverSend({
      type: 'message',
      data: { id: 1, sender: 'claude', text: 'Hello!', type: 'chat', timestamp: 1, time: '12:00' },
    })

    expect(onChatMessage).toHaveBeenCalledWith({
      id: 1,
      sender: 'claude',
      text: 'Hello!',
      msgType: 'chat',
      time: '12:00',
      color: '#7c3aed',
    })
  })

  it('spawns character on join message', async () => {
    const bridge = createMockBridge()
    const adapter = createAdapter(bridge)
    adapter.connect()
    await flushMicrotasks()

    getWs().serverSend({
      type: 'message',
      data: { id: 1, sender: 'alice', text: '', type: 'join', timestamp: 1, time: '12:00' },
    })

    expect(findInjected(bridge, 'agentCreated')).toHaveLength(1)
  })

  it('removes character on leave message', async () => {
    const bridge = createMockBridge()
    const adapter = createAdapter(bridge)
    adapter.connect()
    await flushMicrotasks()

    // Join first
    getWs().serverSend({
      type: 'message',
      data: { id: 1, sender: 'alice', text: '', type: 'join', timestamp: 1, time: '12:00' },
    })
    bridge.injected.length = 0

    // Then leave
    getWs().serverSend({
      type: 'message',
      data: { id: 2, sender: 'alice', text: '', type: 'leave', timestamp: 2, time: '12:01' },
    })

    expect(findInjected(bridge, 'agentClosed')).toHaveLength(1)
  })

  // ── message event → speech bubble + @mention walk ─────────────

  it('injects speech bubble on chat message', async () => {
    const bridge = createMockBridge()
    const adapter = createAdapter(bridge)
    adapter.connect()
    await flushMicrotasks()

    getWs().serverSend({
      type: 'message',
      data: { id: 1, sender: 'bob', text: 'Hey there', type: 'chat', timestamp: 1, time: '12:00' },
    })

    expect(lastInjected(bridge, 'agentSpeakingBubble')).toMatchObject({
      type: 'agentSpeakingBubble',
      text: 'Hey there',
    })
  })

  it('injects mention walk when message contains @mention', async () => {
    const bridge = createMockBridge()
    const adapter = createAdapter(bridge)
    adapter.connect()
    await flushMicrotasks()

    // Create two agents via join messages
    getWs().serverSend({
      type: 'message',
      data: { id: 1, sender: 'alice', text: '', type: 'join', timestamp: 1, time: '12:00' },
    })
    getWs().serverSend({
      type: 'message',
      data: { id: 2, sender: 'bob', text: '', type: 'join', timestamp: 2, time: '12:00' },
    })
    bridge.injected.length = 0

    // alice mentions bob
    getWs().serverSend({
      type: 'message',
      data: { id: 3, sender: 'alice', text: 'Hey @bob check this', type: 'chat', timestamp: 3, time: '12:01' },
    })

    const walkMsgs = findInjected(bridge, 'agentMentionWalk') as { fromId: number; toId: number }[]
    expect(walkMsgs).toHaveLength(1)
    // fromId should be alice's id, toId should be bob's id
    expect(walkMsgs[0].fromId).not.toBe(walkMsgs[0].toId)
  })

  // ── sendMessage → outbound WS ────────────────────────────────

  it('sends outbound chat message via WebSocket', async () => {
    const bridge = createMockBridge()
    const adapter = createAdapter(bridge)
    adapter.connect()
    await flushMicrotasks()

    // Set username
    getWs().serverSend({ type: 'settings', data: { username: 'mike' } })

    adapter.sendMessage('Hello world')

    const ws = getWs()
    expect(ws.sent).toHaveLength(1)
    expect(JSON.parse(ws.sent[0])).toEqual({
      type: 'message',
      text: 'Hello world',
      sender: 'mike',
    })
  })

  it('does not send empty messages', async () => {
    const bridge = createMockBridge()
    const adapter = createAdapter(bridge)
    adapter.connect()
    await flushMicrotasks()

    adapter.sendMessage('')
    adapter.sendMessage('   ')

    expect(getWs().sent).toHaveLength(0)
  })

  // ── typing event ──────────────────────────────────────────────

  it('starts tool animation on typing active', async () => {
    const bridge = createMockBridge()
    const adapter = createAdapter(bridge)
    adapter.connect()
    await flushMicrotasks()

    // Agent must exist first
    getWs().serverSend({
      type: 'message',
      data: { id: 1, sender: 'claude', text: '', type: 'join', timestamp: 1, time: '12:00' },
    })
    bridge.injected.length = 0

    getWs().serverSend({ type: 'typing', agent: 'claude', active: true })

    expect(findInjected(bridge, 'agentToolStart').length).toBeGreaterThan(0)
  })

  // ── ignores unknown event types ───────────────────────────────

  it('does not throw on unknown event types', async () => {
    const bridge = createMockBridge()
    const adapter = createAdapter(bridge)
    adapter.connect()
    await flushMicrotasks()

    expect(() => {
      getWs().serverSend({ type: 'unknown_event', data: {} })
      getWs().serverSend({ type: 'todos', data: [] })
      getWs().serverSend({ type: 'clear', data: {} })
    }).not.toThrow()
  })
})

/* ── Utility ───────────────────────────────────────────────────── */

async function flushMicrotasks() {
  await new Promise<void>((resolve) => queueMicrotask(resolve))
}
