/**
 * useChattrConnection — manages AgentChattr WebSocket connection lifecycle,
 * chat messages, agent names, unread tracking, and auto-connect.
 *
 * Extracted from ChattrConnector to enable independent testing.
 */

import { useState, useEffect, useRef, useCallback } from 'react'
import { useBridge } from '../bridge/BridgeContext.js'
import { AgentChattrAdapter } from '../bridge/AgentChattrAdapter.js'
import type { ChatFeedMessage } from '../bridge/AgentChattrAdapter.js'
import { playDoneSound } from '../notificationSound.js'

const STORAGE_KEY_URL = 'pixel-agents-chattr-url'
const STORAGE_KEY_TOKEN = 'pixel-agents-chattr-token'
const STORAGE_KEY_AUTOCONNECT = 'pixel-agents-chattr-autoconnect'

const DEFAULT_HOST = '127.0.0.1'
const DEFAULT_PORT = '8300'

export type ConnState = 'disconnected' | 'connecting' | 'connected' | 'error'

/**
 * Fetch the session token from AgentChattr's HTML page.
 * AgentChattr injects `window.__SESSION_TOKEN__="..."` into its index.html,
 * so we can scrape it without manual copy-paste.
 *
 * In dev mode, uses the Vite proxy (/chattr-api) to avoid CORS.
 * In production (served by AgentChattr itself), fetches directly.
 */
async function fetchTokenFromServer(host: string): Promise<string | null> {
  try {
    // Use Vite proxy in dev to avoid CORS; direct fetch otherwise
    const url = import.meta.env.DEV ? '/chattr-api/' : `http://${host}/`
    const res = await fetch(url)
    if (!res.ok) return null
    const html = await res.text()
    const match = html.match(/__SESSION_TOKEN__\s*=\s*"([^"]+)"/)
    return match ? match[1] : null
  } catch {
    return null
  }
}

export function useChattrConnection() {
  const bridge = useBridge()
  const adapterRef = useRef<AgentChattrAdapter | null>(null)
  const [connState, setConnState] = useState<ConnState>('disconnected')
  const [connError, setConnError] = useState<string | null>(null)
  const [showPanel, setShowPanel] = useState(false)
  const [chatMessages, setChatMessages] = useState<ChatFeedMessage[]>([])
  const [agentNames, setAgentNames] = useState<string[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  /** Track if the chat panel is open (to decide whether to increment unread) */
  const chatPanelOpenRef = useRef(true)
  const [host, setHost] = useState(() => {
    try {
      const url = localStorage.getItem(STORAGE_KEY_URL)
      if (url) {
        const parsed = new URL(url)
        return parsed.hostname + (parsed.port ? ':' + parsed.port : '')
      }
    } catch { /* ignore */ }
    return `${DEFAULT_HOST}:${DEFAULT_PORT}`
  })
  const [token, setToken] = useState(() => localStorage.getItem(STORAGE_KEY_TOKEN) ?? '')
  /** Tracks consecutive failed connection attempts */
  const failCountRef = useRef(0)

  const handleConnect = useCallback(() => {
    if (!bridge.injectMessage) {
      console.warn('[useChattrConnection] Bridge does not support injectMessage')
      return
    }
    // Build WS URL
    const wsUrl = `ws://${host}/ws?token=${encodeURIComponent(token)}`

    // Save for next session
    localStorage.setItem(STORAGE_KEY_URL, `ws://${host}`)
    localStorage.setItem(STORAGE_KEY_TOKEN, token)

    // Dispose previous adapter
    if (adapterRef.current) {
      adapterRef.current.disconnect()
    }

    const adapter = new AgentChattrAdapter({
      wsUrl,
      bridge,
      onConnectionChange: (connected) => {
        if (connected) {
          setConnState('connected')
          setConnError(null)
          failCountRef.current = 0
          // Update agent names for @mention autocomplete (slight delay for registry to arrive)
          setTimeout(() => setAgentNames(adapter.getAgentNames()), 500)
        } else {
          failCountRef.current++
          if (failCountRef.current >= 3) {
            // After 3 failed attempts, show error state instead of silent reconnect
            setConnState('error')
            setConnError(`Unable to reach ${host}`)
          } else {
            setConnState('connecting')
          }
        }
      },
      onChatMessage: (msg) => {
        setChatMessages((prev) => {
          const next = [...prev, msg]
          return next.length > 200 ? next.slice(-200) : next
        })
        // Refresh agent names in case new agents appeared
        setAgentNames(adapter.getAgentNames())
        // Play sound for agent messages (not join/leave/system)
        if (msg.msgType === 'chat') {
          playDoneSound()
          // Track unread if chat panel is collapsed
          if (!chatPanelOpenRef.current) {
            setUnreadCount((n) => n + 1)
          }
        }
      },
    })

    adapterRef.current = adapter
    setConnState('connecting')
    setConnError(null)
    failCountRef.current = 0
    setShowPanel(false)
    setChatMessages([])
    setUnreadCount(0)
    localStorage.setItem(STORAGE_KEY_AUTOCONNECT, 'true')
    adapter.connect()
  }, [bridge, host, token])

  const handleDisconnect = useCallback(() => {
    if (adapterRef.current) {
      adapterRef.current.disconnect()
      adapterRef.current = null
    }
    setConnState('disconnected')
    setConnError(null)
    failCountRef.current = 0
    setChatMessages([])
    setAgentNames([])
    setUnreadCount(0)
    localStorage.removeItem(STORAGE_KEY_AUTOCONNECT)
  }, [])

  const handleSendMessage = useCallback((text: string) => {
    adapterRef.current?.sendMessage(text)
  }, [])

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      adapterRef.current?.disconnect()
    }
  }, [])

  /** Auto-fetch token from AgentChattr and connect in one step. */
  const handleAutoConnect = useCallback(async () => {
    if (!bridge.injectMessage) return
    setConnState('connecting')
    const freshToken = await fetchTokenFromServer(host)
    if (freshToken) {
      setToken(freshToken)
      // handleConnect uses the token state, but setState is async.
      // Build the adapter directly with the fresh token.
      localStorage.setItem(STORAGE_KEY_URL, `ws://${host}`)
      localStorage.setItem(STORAGE_KEY_TOKEN, freshToken)

      if (adapterRef.current) adapterRef.current.disconnect()

      const wsUrl = `ws://${host}/ws?token=${encodeURIComponent(freshToken)}`
      const adapter = new AgentChattrAdapter({
        wsUrl,
        bridge,
        onConnectionChange: (connected) => {
          if (connected) {
            setConnState('connected')
            setConnError(null)
            failCountRef.current = 0
            setTimeout(() => setAgentNames(adapter.getAgentNames()), 500)
          } else {
            failCountRef.current++
            if (failCountRef.current >= 3) {
              setConnState('error')
              setConnError(`Unable to reach ${host}`)
            } else {
              setConnState('connecting')
            }
          }
        },
        onChatMessage: (msg) => {
          setChatMessages((prev) => {
            const next = [...prev, msg]
            return next.length > 200 ? next.slice(-200) : next
          })
          setAgentNames(adapter.getAgentNames())
          if (msg.msgType === 'chat') {
            playDoneSound()
            if (!chatPanelOpenRef.current) setUnreadCount((n) => n + 1)
          }
        },
      })
      adapterRef.current = adapter
      setConnError(null)
      failCountRef.current = 0
      setShowPanel(false)
      setChatMessages([])
      setUnreadCount(0)
      localStorage.setItem(STORAGE_KEY_AUTOCONNECT, 'true')
      adapter.connect()
    } else {
      // Could not fetch token — fall back to manual entry
      setConnState('disconnected')
      setShowPanel(true)
    }
  }, [bridge, host])

  // Auto-connect on page load if previously connected
  const autoConnectAttempted = useRef(false)
  useEffect(() => {
    if (autoConnectAttempted.current) return
    autoConnectAttempted.current = true
    if (!bridge.injectMessage) return
    const shouldAutoConnect = localStorage.getItem(STORAGE_KEY_AUTOCONNECT) === 'true'
    const savedHost = localStorage.getItem(STORAGE_KEY_URL)
    if (shouldAutoConnect && savedHost) {
      // Fetch fresh token from server instead of using stale saved token
      handleAutoConnect()
    }
  }, [bridge, handleAutoConnect])

  /** Whether the bridge supports connection (standalone mode) */
  const canConnect = !!bridge.injectMessage

  return {
    connState,
    connError,
    showPanel,
    setShowPanel,
    chatMessages,
    agentNames,
    unreadCount,
    setUnreadCount,
    chatPanelOpenRef,
    host,
    setHost,
    token,
    setToken,
    handleConnect,
    handleAutoConnect,
    handleDisconnect,
    handleSendMessage,
    canConnect,
  }
}
