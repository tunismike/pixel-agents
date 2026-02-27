/**
 * VS Code MessageBridge implementation.
 *
 * Wraps the standard acquireVsCodeApi() postMessage channel.
 * Drop-in replacement for the old `vscodeApi.ts` export.
 */

import type { MessageBridge } from './MessageBridge.js'

declare function acquireVsCodeApi(): { postMessage(msg: unknown): void }

export function createVsCodeBridge(): MessageBridge {
  const vscodeApi = acquireVsCodeApi()

  return {
    postMessage(msg: unknown): void {
      vscodeApi.postMessage(msg)
    },

    onMessage(handler: (msg: unknown) => void): () => void {
      const wrapped = (e: MessageEvent) => handler(e.data)
      window.addEventListener('message', wrapped)
      return () => window.removeEventListener('message', wrapped)
    },
  }
}
