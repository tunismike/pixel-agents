/**
 * Tests for useChattrConnection hook.
 *
 * Requires: vitest + @testing-library/react (not yet in devDeps).
 * Install: npm i -D vitest @testing-library/react @testing-library/react-hooks jsdom
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

// Mock dependencies before importing the hook
vi.mock('../bridge/BridgeContext.js', () => ({
  useBridge: vi.fn(),
}))

vi.mock('../bridge/AgentChattrAdapter.js', () => ({
  AgentChattrAdapter: vi.fn(),
}))

vi.mock('../notificationSound.js', () => ({
  playDoneSound: vi.fn(),
}))

import { useBridge } from '../bridge/BridgeContext.js'
import { AgentChattrAdapter } from '../bridge/AgentChattrAdapter.js'
import { useChattrConnection } from '../useChattrConnection.js'

const mockUseBridge = useBridge as ReturnType<typeof vi.fn>
const MockAdapter = AgentChattrAdapter as ReturnType<typeof vi.fn>

describe('useChattrConnection', () => {
  let mockBridge: { injectMessage: ReturnType<typeof vi.fn>; postMessage: ReturnType<typeof vi.fn> }
  let mockAdapterInstance: { connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn>; getAgentNames: ReturnType<typeof vi.fn>; sendMessage: ReturnType<typeof vi.fn> }

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()

    mockBridge = {
      injectMessage: vi.fn(),
      postMessage: vi.fn(),
    }
    mockUseBridge.mockReturnValue(mockBridge)

    mockAdapterInstance = {
      connect: vi.fn(),
      disconnect: vi.fn(),
      getAgentNames: vi.fn().mockReturnValue([]),
      sendMessage: vi.fn(),
    }
    MockAdapter.mockImplementation(() => mockAdapterInstance)
  })

  it('starts in disconnected state', () => {
    const { result } = renderHook(() => useChattrConnection())

    expect(result.current.connState).toBe('disconnected')
    expect(result.current.chatMessages).toEqual([])
    expect(result.current.agentNames).toEqual([])
    expect(result.current.unreadCount).toBe(0)
    expect(result.current.canConnect).toBe(true)
  })

  it('canConnect is false when bridge has no injectMessage', () => {
    mockUseBridge.mockReturnValue({ postMessage: vi.fn() })
    const { result } = renderHook(() => useChattrConnection())

    expect(result.current.canConnect).toBe(false)
  })

  it('connects and transitions to connecting state', () => {
    const { result } = renderHook(() => useChattrConnection())

    act(() => {
      result.current.setHost('127.0.0.1:8300')
      result.current.setToken('test-token')
    })

    act(() => {
      result.current.handleConnect()
    })

    expect(MockAdapter).toHaveBeenCalledTimes(1)
    expect(mockAdapterInstance.connect).toHaveBeenCalled()
    expect(result.current.connState).toBe('connecting')
    expect(localStorage.getItem('pixel-agents-chattr-autoconnect')).toBe('true')
  })

  it('disconnects and clears state', () => {
    const { result } = renderHook(() => useChattrConnection())

    act(() => {
      result.current.handleConnect()
    })

    act(() => {
      result.current.handleDisconnect()
    })

    expect(mockAdapterInstance.disconnect).toHaveBeenCalled()
    expect(result.current.connState).toBe('disconnected')
    expect(result.current.chatMessages).toEqual([])
    expect(result.current.agentNames).toEqual([])
    expect(localStorage.getItem('pixel-agents-chattr-autoconnect')).toBeNull()
  })

  it('auto-connects when localStorage flags are set', () => {
    localStorage.setItem('pixel-agents-chattr-autoconnect', 'true')
    localStorage.setItem('pixel-agents-chattr-url', 'ws://127.0.0.1:8300')
    localStorage.setItem('pixel-agents-chattr-token', 'saved-token')

    renderHook(() => useChattrConnection())

    expect(MockAdapter).toHaveBeenCalledTimes(1)
    expect(mockAdapterInstance.connect).toHaveBeenCalled()
  })

  it('does not auto-connect when autoconnect flag is missing', () => {
    localStorage.setItem('pixel-agents-chattr-url', 'ws://127.0.0.1:8300')
    localStorage.setItem('pixel-agents-chattr-token', 'saved-token')

    renderHook(() => useChattrConnection())

    expect(MockAdapter).not.toHaveBeenCalled()
  })

  it('sends messages via adapter', () => {
    const { result } = renderHook(() => useChattrConnection())

    act(() => {
      result.current.handleConnect()
    })

    act(() => {
      result.current.handleSendMessage('hello')
    })

    expect(mockAdapterInstance.sendMessage).toHaveBeenCalledWith('hello')
  })
})
