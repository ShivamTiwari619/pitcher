import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// In development the app runs on Vite and talks to the helper server
// (npm run dev:server, started with PITCHER_DEV=1) through this proxy.
export default defineConfig({
  plugins: [react()],
  // Relative asset paths, so the same build works from the helper and from a sub-path like /pitcher/.
  base: './',
  server: {
    port: 5179,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://127.0.0.1:4545', changeOrigin: true },
    },
  },
})
