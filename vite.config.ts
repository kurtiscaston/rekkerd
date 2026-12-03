import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Spotify no longer accepts "localhost" redirect URIs, so the dev server
// binds to the loopback IP. Register http://127.0.0.1:5173/ as a redirect URI.
export default defineConfig({
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
})
