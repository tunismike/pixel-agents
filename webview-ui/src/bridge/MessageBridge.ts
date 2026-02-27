/**
 * MessageBridge — abstraction over the VS Code webview ↔ extension messaging channel.
 *
 * In VS Code: wraps acquireVsCodeApi().postMessage + window 'message' events.
 * Standalone:  uses in-process dispatch (no VS Code required).
 */

export interface MessageBridge {
  /** Send a message from the webview to the host (extension or standalone runtime). */
  postMessage(msg: unknown): void

  /**
   * Register a handler for messages coming from the host.
   * Returns an unsubscribe function.
   */
  onMessage(handler: (msg: unknown) => void): () => void

  /**
   * Push a message to the office as if it came from the host.
   * Used by external adapters (e.g. AgentChattr) to drive character state.
   * Only available on bridges that support external injection (standalone).
   */
  injectMessage?(msg: unknown): void
}
