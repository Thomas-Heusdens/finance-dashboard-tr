import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Only files from the app's own site may load. The one other address is GitHub's, to send the watchlist after a tap. Added to the built app, because Vite's dev server needs more.
const CSP = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "font-src 'self'", "img-src 'self' data:",
  "connect-src 'self' https://api.github.com", "manifest-src 'self'", "worker-src 'self'", "base-uri 'none'", "form-action 'none'",
].join('; ');

export default defineConfig({
  base: './',
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: { assetsInlineLimit: 0, license: { fileName: 'licences/code.txt' } },
  plugins: [react(), VitePWA({
    registerType: 'autoUpdate',
    injectRegister: 'script-defer',
    includeAssets: ['icon.svg'],
    workbox: {
      globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
      // The app keeps the prices it needs itself. Never store the big price files.
      globIgnores: ['prices/**'],
      navigateFallbackDenylist: [/\/prices\//, /\/licences\//],
      cleanupOutdatedCaches: true,
      // A new version is used the next time the app opens, instead of waiting forever.
      skipWaiting: true,
      clientsClaim: true,
    },
    manifest: {
      name: 'Finance dashboard', short_name: 'Finance', description: 'What your investments have really done. Independent project, not affiliated with Trade Republic.',
      display: 'standalone', start_url: './', scope: './', background_color: '#fbfcfd', theme_color: '#fbfcfd', categories: ['finance'],
      icons: [
        { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
  }), {
    name: 'csp',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
  }],
});
