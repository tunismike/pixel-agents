import { useState, useRef, useEffect, useCallback } from 'react'
import type { ChatFeedMessage } from '../bridge/AgentChattrAdapter.js'

/** Max messages kept in the feed */
const MAX_FEED_MESSAGES = 200

export interface ChatPanelHandle {
  appendMention: (name: string) => void
}

interface ChatPanelProps {
  messages: ChatFeedMessage[]
  onSend: (text: string) => void
  agentNames: string[]
  isConnected: boolean
  /** Ref populated with handle for external triggers (click-to-mention) */
  handleRef?: React.MutableRefObject<ChatPanelHandle | null>
  /** Number of unread messages (shown as badge when collapsed) */
  unreadCount?: number
  /** Called when the panel opens/closes */
  onOpenChange?: (open: boolean) => void
}

const panelStyle: React.CSSProperties = {
  position: 'absolute',
  top: 44,
  right: 10,
  bottom: 60,
  zIndex: 'var(--pixel-controls-z)',
  display: 'flex',
  flexDirection: 'column',
  background: 'var(--pixel-bg)',
  border: '2px solid var(--pixel-border)',
  borderRadius: 0,
  boxShadow: 'var(--pixel-shadow)',
  width: 300,
  overflow: 'hidden',
}

const headerStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: '4px 8px',
  borderBottom: '1px solid var(--pixel-border)',
  cursor: 'pointer',
  userSelect: 'none',
  flexShrink: 0,
}

const feedStyle: React.CSSProperties = {
  flex: 1,
  overflowY: 'auto',
  padding: '4px 0',
  fontSize: '16px',
}

const inputBarStyle: React.CSSProperties = {
  display: 'flex',
  gap: 4,
  padding: '4px 6px',
  borderTop: '1px solid var(--pixel-border)',
  flexShrink: 0,
}

export function ChatPanel({ messages, onSend, agentNames, isConnected, handleRef, unreadCount = 0, onOpenChange }: ChatPanelProps) {
  const [isOpen, setIsOpen] = useState(true)
  const [inputText, setInputText] = useState('')
  const [showMentions, setShowMentions] = useState(false)
  const [mentionFilter, setMentionFilter] = useState('')
  const feedRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const shouldAutoScroll = useRef(true)

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    if (feedRef.current && shouldAutoScroll.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight
    }
  }, [messages.length])

  // Track whether user has scrolled up
  const handleFeedScroll = useCallback(() => {
    const el = feedRef.current
    if (!el) return
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 30
    shouldAutoScroll.current = atBottom
  }, [])

  const handleSend = useCallback(() => {
    const text = inputText.trim()
    if (!text) return
    onSend(text)
    setInputText('')
    shouldAutoScroll.current = true
  }, [inputText, onSend])

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }, [handleSend])

  // @mention autocomplete
  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value
    setInputText(val)

    // Check for @mention trigger
    const cursorPos = e.target.selectionStart ?? val.length
    const textBeforeCursor = val.slice(0, cursorPos)
    const atMatch = textBeforeCursor.match(/@(\w*)$/)
    if (atMatch) {
      setShowMentions(true)
      setMentionFilter(atMatch[1].toLowerCase())
    } else {
      setShowMentions(false)
    }
  }, [])

  const insertMention = useCallback((name: string) => {
    const cursorPos = inputRef.current?.selectionStart ?? inputText.length
    const textBeforeCursor = inputText.slice(0, cursorPos)
    const atIdx = textBeforeCursor.lastIndexOf('@')
    if (atIdx >= 0) {
      const newText = inputText.slice(0, atIdx) + '@' + name + ' ' + inputText.slice(cursorPos)
      setInputText(newText)
    }
    setShowMentions(false)
    inputRef.current?.focus()
  }, [inputText])

  /** Insert @mention from external trigger (e.g. clicking a character) */
  const appendMention = useCallback((name: string) => {
    setInputText((prev) => {
      const prefix = prev.length > 0 && !prev.endsWith(' ') ? prev + ' ' : prev
      return prefix + '@' + name + ' '
    })
    setIsOpen(true)
    inputRef.current?.focus()
  }, [])

  // Expose handle for parent components (click-to-mention from canvas)
  useEffect(() => {
    if (handleRef) {
      handleRef.current = { appendMention }
    }
    return () => {
      if (handleRef) handleRef.current = null
    }
  }, [handleRef, appendMention])

  const filteredAgents = agentNames.filter((n) =>
    n.toLowerCase().startsWith(mentionFilter)
  )

  if (!isConnected) return null

  return (
    <div style={panelStyle}>
      {/* Header */}
      <div style={headerStyle} onClick={() => {
        const next = !isOpen
        setIsOpen(next)
        onOpenChange?.(next)
      }}>
        <span style={{ fontSize: '20px', color: 'var(--vscode-foreground, rgba(255,255,255,0.8))', display: 'flex', alignItems: 'center', gap: 6 }}>
          Chat
          {!isOpen && unreadCount > 0 && (
            <span style={{
              background: 'var(--pixel-accent)',
              color: '#fff',
              fontSize: '13px',
              fontWeight: 'bold',
              padding: '0 5px',
              borderRadius: 8,
              minWidth: 18,
              textAlign: 'center',
              lineHeight: '18px',
            }}>
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </span>
        <span style={{ fontSize: '14px', color: 'var(--pixel-text-dim, rgba(255,255,255,0.4))' }}>
          {messages.length} msgs {isOpen ? '\u25BC' : '\u25B6'}
        </span>
      </div>

      {isOpen && (
        <>
          {/* Message feed */}
          <div ref={feedRef} style={feedStyle} onScroll={handleFeedScroll}>
            {messages.length === 0 && (
              <div style={{ padding: '8px', color: 'var(--pixel-text-dim, rgba(255,255,255,0.4))', textAlign: 'center', fontSize: '16px' }}>
                No messages yet
              </div>
            )}
            {messages.map((msg) => (
              <ChatMessageRow key={msg.id} msg={msg} />
            ))}
          </div>

          {/* Input bar */}
          <div style={{ position: 'relative' }}>
            {/* @mention autocomplete dropdown */}
            {showMentions && filteredAgents.length > 0 && (
              <div
                style={{
                  position: 'absolute',
                  bottom: '100%',
                  left: 6,
                  right: 6,
                  background: 'var(--pixel-bg)',
                  border: '2px solid var(--pixel-border)',
                  borderRadius: 0,
                  boxShadow: 'var(--pixel-shadow)',
                  maxHeight: 120,
                  overflowY: 'auto',
                }}
              >
                {filteredAgents.map((name) => (
                  <div
                    key={name}
                    onClick={() => insertMention(name)}
                    style={{
                      padding: '3px 8px',
                      fontSize: '16px',
                      cursor: 'pointer',
                      color: 'var(--vscode-foreground, rgba(255,255,255,0.8))',
                    }}
                    onMouseEnter={(e) => {
                      (e.currentTarget as HTMLElement).style.background = 'rgba(90,140,255,0.2)'
                    }}
                    onMouseLeave={(e) => {
                      (e.currentTarget as HTMLElement).style.background = 'transparent'
                    }}
                  >
                    @{name}
                  </div>
                ))}
              </div>
            )}

            <div style={inputBarStyle}>
              <input
                ref={inputRef}
                type="text"
                value={inputText}
                onChange={handleInputChange}
                onKeyDown={handleKeyDown}
                placeholder="Type a message..."
                style={{
                  flex: 1,
                  background: 'rgba(255,255,255,0.08)',
                  border: '1px solid var(--pixel-border)',
                  borderRadius: 0,
                  padding: '4px 8px',
                  fontSize: '18px',
                  color: 'var(--vscode-foreground, rgba(255,255,255,0.8))',
                  outline: 'none',
                }}
              />
              <button
                onClick={handleSend}
                disabled={!inputText.trim()}
                style={{
                  padding: '4px 10px',
                  fontSize: '18px',
                  background: inputText.trim()
                    ? 'var(--pixel-accent)'
                    : 'var(--pixel-btn-bg)',
                  color: inputText.trim() ? '#fff' : 'var(--pixel-text-dim, rgba(255,255,255,0.4))',
                  border: '2px solid transparent',
                  borderRadius: 0,
                  cursor: inputText.trim() ? 'pointer' : 'default',
                }}
              >
                Send
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

/** Single message row in the feed */
function ChatMessageRow({ msg }: { msg: ChatFeedMessage }) {
  if (msg.msgType === 'join' || msg.msgType === 'leave') {
    return (
      <div style={{ padding: '1px 8px', fontSize: '14px', color: 'var(--pixel-text-dim, rgba(255,255,255,0.35))' }}>
        <em>{msg.sender} {msg.msgType === 'join' ? 'joined' : 'left'}</em>
      </div>
    )
  }

  return (
    <div style={{ padding: '2px 8px', lineHeight: 1.3 }}>
      <span style={{ fontSize: '14px', color: 'var(--pixel-text-dim, rgba(255,255,255,0.35))', marginRight: 4 }}>
        {msg.time}
      </span>
      <span
        style={{
          fontWeight: 'bold',
          color: msg.color ?? 'var(--pixel-accent)',
          fontSize: '16px',
        }}
      >
        {msg.sender}
      </span>
      <span style={{ color: 'var(--vscode-foreground, rgba(255,255,255,0.8))', fontSize: '16px', marginLeft: 4 }}>
        {msg.text}
      </span>
    </div>
  )
}
