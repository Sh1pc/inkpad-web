import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: '/inkpad-web/',
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: { target: 'safari16' },
  worker: { format: 'es' },
  plugins: [
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/icon-180.png'],
      manifest: {
        name: 'Inkpad',
        short_name: 'Inkpad',
        description: 'Рукописные конспекты стилусом',
        lang: 'ru',
        display: 'standalone',
        orientation: 'any',
        background_color: '#111113',
        theme_color: '#111113',
        start_url: '/inkpad-web/',
        scope: '/inkpad-web/',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,png,svg,webmanifest}'] },
    }),
  ],
});
