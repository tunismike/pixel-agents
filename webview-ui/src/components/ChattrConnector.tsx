/**
 * ChattrConnector — connection bar for AgentChattr integration.
 *
 * Shows a small status indicator in the top-right corner:
 *   - Disconnected: clickable "Connect to AgentChattr" button
 *   - Connected: green dot + "AgentChattr" label
 *   - Reconnecting: yellow pulsing dot
 *
 * All connection logic lives in useChattrConnection.
 */

import { useChattrConnection } from '../hooks/useChattrConnection.js'
import { ChatPanel } from './ChatPanel.js'
import type { ChatPanelHandle } from './ChatPanel.js'

interface ChattrConnectorProps {
  /** Ref for external code to trigger @mentions */
  chatHandleRef?: React.MutableRefObject<ChatPanelHandle | null>
}

export function ChattrConnector({ chatHandleRef }: ChattrConnectorProps = {}) {
  const {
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
  } = useChattrConnection()

  // Don't render in VS Code mode (no injectMessage)
  if (!canConnect) return null

  return (
    <>
      {/* Status pill — top right */}
      <div
        style={{
          position: 'absolute',
          top: 10,
          right: 10,
          zIndex: 50,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
        }}
      >
        {connState === 'disconnected' && (
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              onClick={handleAutoConnect}
              style={{
                padding: '4px 10px',
                fontSize: '20px',
                color: 'rgba(255, 255, 255, 0.7)',
                background: 'var(--pixel-bg)',
                border: '2px solid var(--pixel-border)',
                borderRadius: 0,
                cursor: 'pointer',
                boxShadow: 'var(--pixel-shadow)',
              }}
              title="Auto-connect (fetches token automatically)"
            >
              Connect AgentChattr
            </button>
            <button
              onClick={() => setShowPanel(!showPanel)}
              style={{
                padding: '4px 10px',
                fontSize: '20px',
                color: 'rgba(255, 255, 255, 0.5)',
                background: 'var(--pixel-bg)',
                border: '2px solid var(--pixel-border)',
                borderRadius: 0,
                cursor: 'pointer',
                boxShadow: 'var(--pixel-shadow)',
              }}
              title="Manual connection (enter host and token)"
            >
              ⚙
            </button>
          </div>
        )}

        {connState === 'connecting' && (
          <div
            style={{
              padding: '4px 10px',
              fontSize: '20px',
              color: '#cca700',
              background: 'var(--pixel-bg)',
              border: '2px solid var(--pixel-border)',
              borderRadius: 0,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              boxShadow: 'var(--pixel-shadow)',
            }}
          >
            <span
              className="pixel-agents-pulse"
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: '#cca700',
                display: 'inline-block',
              }}
            />
            Connecting...
            <button
              onClick={handleDisconnect}
              style={{
                background: 'none',
                border: 'none',
                color: '#cca700',
                cursor: 'pointer',
                padding: '0 4px',
                fontSize: '20px',
                lineHeight: 1,
              }}
              title="Cancel"
            >
              ×
            </button>
          </div>
        )}

        {connState === 'error' && (
          <div
            style={{
              padding: '4px 10px',
              fontSize: '18px',
              color: '#ff6b6b',
              background: 'var(--pixel-bg)',
              border: '2px solid #ff6b6b',
              borderRadius: 0,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              boxShadow: 'var(--pixel-shadow)',
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: '#ff6b6b',
                display: 'inline-block',
              }}
            />
            <span>{connError ?? 'Connection failed'}</span>
            <button
              onClick={handleConnect}
              style={{
                background: 'none',
                border: '1px solid #ff6b6b',
                borderRadius: 0,
                color: '#ff6b6b',
                cursor: 'pointer',
                padding: '1px 6px',
                fontSize: '16px',
                marginLeft: 2,
              }}
            >
              Retry
            </button>
            <button
              onClick={handleDisconnect}
              style={{
                background: 'none',
                border: 'none',
                color: '#ff6b6b',
                cursor: 'pointer',
                padding: '0 4px',
                fontSize: '20px',
                lineHeight: 1,
              }}
              title="Dismiss"
            >
              ×
            </button>
          </div>
        )}

        {connState === 'connected' && (
          <div
            onClick={handleDisconnect}
            title="Click to disconnect"
            style={{
              padding: '4px 10px',
              fontSize: '20px',
              color: 'var(--pixel-green)',
              background: 'var(--pixel-bg)',
              border: '2px solid var(--pixel-border)',
              borderRadius: 0,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              cursor: 'pointer',
              boxShadow: 'var(--pixel-shadow)',
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: 'var(--pixel-green)',
                display: 'inline-block',
              }}
            />
            AgentChattr
          </div>
        )}
      </div>

      {/* Connection panel */}
      {showPanel && (
        <>
          <div
            onClick={() => setShowPanel(false)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0,0,0,0.4)',
              zIndex: 59,
            }}
          />
          <div
            style={{
              position: 'fixed',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              zIndex: 60,
              background: 'var(--pixel-bg)',
              border: '2px solid var(--pixel-border)',
              padding: 16,
              minWidth: 320,
              boxShadow: 'var(--pixel-shadow)',
              borderRadius: 0,
            }}
          >
            <div style={{ fontSize: '24px', color: '#fff', marginBottom: 12 }}>
              Connect to AgentChattr
            </div>

            <label style={{ fontSize: '20px', color: 'rgba(255,255,255,0.7)', display: 'block', marginBottom: 4 }}>
              Host:Port
            </label>
            <input
              type="text"
              value={host}
              onChange={(e) => setHost(e.target.value)}
              placeholder="127.0.0.1:8300"
              style={{
                width: '100%',
                padding: '6px 8px',
                fontSize: '20px',
                background: 'rgba(255,255,255,0.08)',
                color: '#fff',
                border: '2px solid var(--pixel-border)',
                borderRadius: 0,
                marginBottom: 10,
                boxSizing: 'border-box',
              }}
            />

            <label style={{ fontSize: '20px', color: 'rgba(255,255,255,0.7)', display: 'block', marginBottom: 4 }}>
              Session Token
            </label>
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Paste token from AgentChattr"
              style={{
                width: '100%',
                padding: '6px 8px',
                fontSize: '20px',
                background: 'rgba(255,255,255,0.08)',
                color: '#fff',
                border: '2px solid var(--pixel-border)',
                borderRadius: 0,
                marginBottom: 16,
                boxSizing: 'border-box',
              }}
            />

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button
                onClick={() => setShowPanel(false)}
                style={{
                  padding: '5px 12px',
                  fontSize: '22px',
                  color: 'rgba(255,255,255,0.7)',
                  background: 'var(--pixel-btn-bg)',
                  border: '2px solid transparent',
                  borderRadius: 0,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleConnect}
                disabled={!host}
                style={{
                  padding: '5px 12px',
                  fontSize: '22px',
                  color: 'rgba(200,255,220,0.95)',
                  background: 'rgba(90,200,140,0.15)',
                  border: '2px solid var(--pixel-green)',
                  borderRadius: 0,
                  cursor: host ? 'pointer' : 'default',
                  opacity: host ? 1 : 0.4,
                }}
              >
                Connect
              </button>
            </div>

            <div style={{ fontSize: '16px', color: 'rgba(255,255,255,0.4)', marginTop: 12 }}>
              Find the token in AgentChattr's terminal output on startup.
            </div>
          </div>
        </>
      )}

      {/* Chat panel — shown when connected */}
      <ChatPanel
        messages={chatMessages}
        onSend={handleSendMessage}
        agentNames={agentNames}
        isConnected={connState === 'connected'}
        handleRef={chatHandleRef}
        unreadCount={unreadCount}
        onOpenChange={(open) => {
          chatPanelOpenRef.current = open
          if (open) setUnreadCount(0)
        }}
      />
    </>
  )
}
