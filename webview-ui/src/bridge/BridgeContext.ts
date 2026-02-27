/**
 * React context for the MessageBridge.
 *
 * Avoids prop-drilling and lets any component send/receive host messages
 * without knowing whether the host is VS Code or standalone.
 */

import { createContext, useContext } from 'react'
import type { MessageBridge } from './MessageBridge.js'

const BridgeContext = createContext<MessageBridge | null>(null)

export const BridgeProvider = BridgeContext.Provider

export function useBridge(): MessageBridge {
  const bridge = useContext(BridgeContext)
  if (!bridge) throw new Error('useBridge() called outside <BridgeProvider>')
  return bridge
}
