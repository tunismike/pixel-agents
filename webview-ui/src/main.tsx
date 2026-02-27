import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { BridgeProvider } from './bridge/BridgeContext.js'
import type { MessageBridge } from './bridge/MessageBridge.js'

// Detect environment: VS Code webview provides acquireVsCodeApi on the global
const isVsCode = typeof (globalThis as Record<string, unknown>).acquireVsCodeApi === 'function'

let bridge: MessageBridge

if (isVsCode) {
  // Dynamic import avoids calling acquireVsCodeApi at module scope in standalone
  const { createVsCodeBridge } = await import('./bridge/VsCodeBridge.js')
  bridge = createVsCodeBridge()
} else {
  const { createStandaloneBridge } = await import('./bridge/StandaloneBridge.js')
  bridge = createStandaloneBridge()
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BridgeProvider value={bridge}>
      <App />
    </BridgeProvider>
  </StrictMode>,
)
