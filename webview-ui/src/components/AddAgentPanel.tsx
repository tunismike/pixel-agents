/**
 * AddAgentPanel — modal for adding a new agent instance.
 *
 * Fetches available agent templates from AgentChattr, shows which
 * CLIs are installed, and lets the user pick a type + working directory.
 */

import { useState, useEffect } from 'react'

interface AgentTemplate {
  label: string
  color: string
  installed: boolean
}

interface AddAgentPanelProps {
  onClose: () => void
}

/** Use Vite proxy in dev, direct in production */
function chattrUrl(path: string): string {
  return import.meta.env.DEV ? `/chattr-api${path}` : path
}

export function AddAgentPanel({ onClose }: AddAgentPanelProps) {
  const [templates, setTemplates] = useState<Record<string, AgentTemplate>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedType, setSelectedType] = useState<string | null>(null)
  const [cwd, setCwd] = useState('')
  const [spawning, setSpawning] = useState(false)

  useEffect(() => {
    fetch(chattrUrl('/api/agent-templates'))
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json()
      })
      .then((data) => {
        setTemplates(data)
        setLoading(false)
      })
      .catch((err) => {
        setError(err.message)
        setLoading(false)
      })
  }, [])

  const handleAdd = async () => {
    if (!selectedType) return
    setSpawning(true)
    setError(null)

    try {
      const res = await fetch(chattrUrl('/api/agents'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: selectedType,
          cwd: cwd || '.',
        }),
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || `HTTP ${res.status}`)
      }

      const result = await res.json()
      console.log('[AddAgentPanel] Agent added:', result)
      onClose()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to add agent')
      setSpawning(false)
    }
  }

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.4)',
          zIndex: 59,
        }}
      />

      {/* Modal */}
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
          minWidth: 340,
          boxShadow: 'var(--pixel-shadow)',
          borderRadius: 0,
        }}
      >
        <div style={{ fontSize: '24px', color: '#fff', marginBottom: 12 }}>
          Add Agent
        </div>

        {loading && (
          <div style={{ fontSize: '18px', color: 'rgba(255,255,255,0.5)', padding: '20px 0' }}>
            Loading templates...
          </div>
        )}

        {error && (
          <div style={{ fontSize: '16px', color: '#ff6b6b', marginBottom: 10 }}>
            {error}
          </div>
        )}

        {!loading && (
          <>
            {/* Agent type selection */}
            <div style={{ fontSize: '18px', color: 'rgba(255,255,255,0.6)', marginBottom: 8 }}>
              Select agent type:
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
              {Object.entries(templates).map(([key, tmpl]) => {
                const isSelected = selectedType === key
                return (
                  <div
                    key={key}
                    onClick={tmpl.installed ? () => setSelectedType(key) : undefined}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 10px',
                      border: isSelected
                        ? `2px solid ${tmpl.color}`
                        : '2px solid var(--pixel-border)',
                      background: isSelected
                        ? `${tmpl.color}22`
                        : 'rgba(255,255,255,0.04)',
                      cursor: tmpl.installed ? 'pointer' : 'default',
                      opacity: tmpl.installed ? 1 : 0.4,
                      borderRadius: 0,
                    }}
                  >
                    {/* Color dot */}
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        background: tmpl.color,
                        flexShrink: 0,
                      }}
                    />
                    <span style={{ fontSize: '20px', color: '#fff', flex: 1 }}>
                      {tmpl.label}
                    </span>
                    {!tmpl.installed && (
                      <span style={{ fontSize: '14px', color: 'rgba(255,255,255,0.4)' }}>
                        not installed
                      </span>
                    )}
                    {tmpl.installed && isSelected && (
                      <span style={{ fontSize: '16px', color: tmpl.color }}>
                        ✓
                      </span>
                    )}
                  </div>
                )
              })}
            </div>

            {/* Working directory */}
            <label
              style={{
                fontSize: '18px',
                color: 'rgba(255,255,255,0.6)',
                display: 'block',
                marginBottom: 4,
              }}
            >
              Working directory (optional):
            </label>
            <input
              type="text"
              value={cwd}
              onChange={(e) => setCwd(e.target.value)}
              placeholder="/path/to/project"
              style={{
                width: '100%',
                padding: '6px 8px',
                fontSize: '18px',
                background: 'rgba(255,255,255,0.08)',
                color: '#fff',
                border: '2px solid var(--pixel-border)',
                borderRadius: 0,
                marginBottom: 14,
                boxSizing: 'border-box',
              }}
            />

            {/* Buttons */}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button
                onClick={onClose}
                style={{
                  padding: '5px 12px',
                  fontSize: '20px',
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
                onClick={handleAdd}
                disabled={!selectedType || spawning}
                style={{
                  padding: '5px 12px',
                  fontSize: '20px',
                  color: selectedType
                    ? 'rgba(200,255,220,0.95)'
                    : 'rgba(255,255,255,0.4)',
                  background: selectedType
                    ? 'rgba(90,200,140,0.15)'
                    : 'transparent',
                  border: selectedType
                    ? '2px solid var(--pixel-green)'
                    : '2px solid var(--pixel-border)',
                  borderRadius: 0,
                  cursor: selectedType && !spawning ? 'pointer' : 'default',
                  opacity: selectedType && !spawning ? 1 : 0.5,
                }}
              >
                {spawning ? 'Starting...' : 'Add Agent'}
              </button>
            </div>
          </>
        )}
      </div>
    </>
  )
}
