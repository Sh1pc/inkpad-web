import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/** Fonts pdf.js needs for PDFs that do not embed theirs; shipped so it works offline. */
function pdfFonts(): Plugin {
  const dir = 'node_modules/pdfjs-dist/standard_fonts';
  return {
    name: 'pdfjs-fonts',
    generateBundle() {
      for (const name of readdirSync(dir))
        this.emitFile({ type: 'asset', fileName: `pdfjs/standard_fonts/${name}`, source: readFileSync(`${dir}/${name}`) });
    },
  };
}

export default defineConfig({
  base: '/inkpad-web/',
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: { target: 'safari16' },
  worker: { format: 'es' },
  plugins: [
    pdfFonts(),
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
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,png,svg,webmanifest,pfb,ttf}'],
        // android/latest.json is read by the Android app's updater: it must always come from the network.
        globIgnores: ['android/**'],
        navigateFallbackDenylist: [/\/android\//],
      },
    }),
  ],
});
