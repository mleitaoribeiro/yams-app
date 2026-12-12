/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // 'prompt' never reloads the page by itself: a new service worker waits until every
      // tab is closed, so an update lands on the next visit and never interrupts a game.
      registerType: 'prompt',
      workbox: {
        navigateFallbackDenylist: [/^\/api\//],
        globPatterns: ['**/*.{js,css,html,png,svg,webmanifest}'],
        globIgnores: ['icons/icon-maskable.svg'],
      },
      manifest: {
        name: 'Yams',
        lang: 'pt',
        short_name: 'Yams',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        theme_color: '#10141f',
        background_color: '#10141f',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: { '/api': { target: 'http://localhost:8080', ws: true } },
  },
  test: { environment: 'jsdom', setupFiles: './src/test/setup.ts', globals: true },
})
