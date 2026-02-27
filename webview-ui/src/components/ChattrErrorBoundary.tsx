/**
 * ChattrErrorBoundary — catches render errors in AgentChattr UI components.
 *
 * Prevents a crash in the chat panel or connected agents list from
 * taking down the entire pixel office. Shows a dismissible error pill.
 */

import { Component } from 'react'
import type { ReactNode, ErrorInfo } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  errorMessage: string | null
}

export class ChattrErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, errorMessage: null }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error.message }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ChattrErrorBoundary] Caught error:', error, info.componentStack)
  }

  handleDismiss = () => {
    this.setState({ hasError: false, errorMessage: null })
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            position: 'absolute',
            top: 10,
            right: 10,
            zIndex: 50,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '4px 10px',
            fontSize: '18px',
            color: '#ff6b6b',
            background: 'var(--pixel-bg)',
            border: '2px solid #ff6b6b',
            borderRadius: 0,
            boxShadow: 'var(--pixel-shadow)',
          }}
        >
          <span style={{ fontSize: '16px' }}>Chat error: {this.state.errorMessage ?? 'Unknown'}</span>
          <button
            onClick={this.handleDismiss}
            style={{
              background: 'none',
              border: 'none',
              color: '#ff6b6b',
              cursor: 'pointer',
              padding: '0 4px',
              fontSize: '20px',
              lineHeight: 1,
            }}
            title="Dismiss and retry"
          >
            ×
          </button>
        </div>
      )
    }

    return this.props.children
  }
}
