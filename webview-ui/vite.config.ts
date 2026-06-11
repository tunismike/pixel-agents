import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5199,
    strictPort: true,
    proxy: {
      '/chattr-api': {
        target: 'http://127.0.0.1:8300',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/chattr-api/, ''),
      },
    },
  },
  build: {
    outDir: '../dist/webview',
    emptyOutDir: true,
  },
  base: './',
})
