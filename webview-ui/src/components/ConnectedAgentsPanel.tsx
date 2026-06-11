import { useState } from 'react'
import type { AgentMetaInfo } from '../hooks/useExtensionMessages.js'
import { useBridge } from '../bridge/BridgeContext.js'
import { AddAgentPanel } from './AddAgentPanel.js'

interface ConnectedAgentsPanelProps {
  agents: number[]
  agentMetas: Record<number, AgentMetaInfo>
  agentStatuses: Record<number, string>
  onFocusAgent: (id: number) => void
}

const panelStyle: React.CSSProperties = {
  position: 'absolute',
  top: 10,
  left: 10,
  zIndex: 'var(--pixel-controls-z)',
  display: 'flex',
  flexDirection: 'column',
  background: 'var(--pixel-bg)',
  border: '2px solid var(--pixel-border)',
  borderRadius: 0,
  boxShadow: 'var(--pixel-shadow)',
  minWidth: 160,
  maxWidth: 220,
  overflow: 'hidden',
}

const headerStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: '4px 8px',
  cursor: 'pointer',
  borderBottom: '1px solid var(--pixel-border)',
  userSelect: 'none',
}

const agentRowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  padding: '4px 8px',
  cursor: 'pointer',
  borderBottom: '1px solid rgba(74,74,106,0.3)',
}

export function ConnectedAgentsPanel({
  agents,
  agentMetas,
  agentStatuses,
  onFocusAgent,
}: ConnectedAgentsPanelProps) {
  const bridge = useBridge()
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [hoveredId, setHoveredId] = useState<number | null>(null)
  const [showAddAgent, setShowAddAgent] = useState(false)

  // Only show if in standalone mode (bridge.injectMessage exists = AgentChattr connected)
  const isStandalone = !!bridge.injectMessage
  const agentsWithMeta = agents.filter((id) => agentMetas[id])
  if (agentsWithMeta.length === 0 && !isStandalone) return null

  return (
    <div style={panelStyle}>
      <div style={headerStyle}>
        <span
          style={{ fontSize: '20px', color: 'var(--vscode-foreground, rgba(255,255,255,0.8))', flex: 1, cursor: 'pointer' }}
          onClick={() => setIsCollapsed((v) => !v)}
        >
          Agents ({agentsWithMeta.length})
        </span>
        {isStandalone && (
          <span
            onClick={() => setShowAddAgent(true)}
            title="Add agent"
            style={{
              fontSize: '20px',
              color: 'var(--pixel-green)',
              cursor: 'pointer',
              padding: '0 4px',
              lineHeight: 1,
            }}
          >
            +
          </span>
        )}
        <span
          style={{ fontSize: '18px', color: 'var(--pixel-text-dim, rgba(255,255,255,0.5))', cursor: 'pointer' }}
          onClick={() => setIsCollapsed((v) => !v)}
        >
          {isCollapsed ? '\u25B6' : '\u25BC'}
        </span>
      </div>

      {!isCollapsed && (
        <div style={{ maxHeight: 300, overflowY: 'auto' }}>
          {agentsWithMeta.map((id) => {
            const meta = agentMetas[id]
            const status = agentStatuses[id] ?? 'active'
            const isHovered = hoveredId === id
            const accentColor = meta.color

            return (
              <div
                key={id}
                style={{
                  ...agentRowStyle,
                  background: isHovered ? 'rgba(90,140,255,0.15)' : 'transparent',
                  borderLeft: accentColor ? `3px solid ${accentColor}` : '3px solid transparent',
                }}
                onClick={() => onFocusAgent(id)}
                onMouseEnter={() => setHoveredId(id)}
                onMouseLeave={() => setHoveredId(null)}
              >
                {/* Status dot */}
                <span
                  className={status === 'active' ? 'pixel-agents-pulse' : undefined}
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    flexShrink: 0,
                    background: status === 'waiting'
                      ? 'var(--pixel-status-permission)'
                      : status === 'active'
                        ? 'var(--pixel-status-active)'
                        : 'var(--pixel-green)',
                  }}
                />
                {/* Agent name */}
                <span
                  style={{
                    fontSize: '18px',
                    color: 'var(--vscode-foreground, rgba(255,255,255,0.8))',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    flex: 1,
                  }}
                >
                  {meta.label}
                </span>
                {/* Agent/Human badge */}
                <span
                  style={{
                    fontSize: '14px',
                    color: 'var(--pixel-text-dim, rgba(255,255,255,0.4))',
                    flexShrink: 0,
                  }}
                >
                  {meta.isAgent ? 'AI' : '\u{1F464}'}
                </span>
              </div>
            )
          })}
        </div>
      )}
      {showAddAgent && (
        <AddAgentPanel onClose={() => setShowAddAgent(false)} />
      )}
    </div>
  )
}
