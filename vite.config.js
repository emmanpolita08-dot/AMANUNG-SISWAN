import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        // Large scanner engines are fetched on demand, not precached.
        globIgnores: ['resources/**', 'tessdata/**'],
      },
      manifest: {
        name: 'Amanung Siswan - Kapampangan Dictionary',
        short_name: 'AmanungSiswan',
        description: 'Collaborative Kapampangan Vocabulary Builder & Audio Archive',
        theme_color: '#0b1120',
        background_color: '#0b1120',
        display: 'standalone',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png'
          }
        ]
      }
    })
  ]
});