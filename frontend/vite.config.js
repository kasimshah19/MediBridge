import fs from 'node:fs';
import process from 'node:process';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const clientCommit =
  process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || '';
const CLIENT_APP_VERSION =
  process.env.VITE_APP_VERSION ||
  (clientCommit ? `${pkg.version}+${String(clientCommit).slice(0, 7)}` : pkg.version);

// https://vite.dev/config/
export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(CLIENT_APP_VERSION),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        name: 'MediBridge',
        short_name: 'MediBridge',
        description:
          'Medicine donation, licensed pharmacist verification, and charity redistribution platform.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        theme_color: '#0D9488',
        background_color: '#F0FDFA',
        lang: 'en',
        categories: ['medical', 'health'],
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: '/icons/icon-monochrome-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'monochrome',
          },
        ],
        shortcuts: [
          {
            name: 'Donate medicines',
            short_name: 'Donate',
            description: 'Submit sealed surplus medicines for pharmacist verification',
            url: '/donor/donate',
            icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Scan handover QR',
            short_name: 'Scan QR',
            description: 'Scan a donor handover QR code to confirm medicine receipt',
            url: '/ngo/handover/scan',
            icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Verify a medicine',
            short_name: 'Verify',
            description: 'Verify a MediBridge digital QR passport',
            url: '/verify',
            icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
          },
        ],
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff,woff2,json}'],
        globIgnores: ['ocr/**', 'ocr-sw.js'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  server: {
    port: 5173,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          charts: ['recharts'],
          'leaflet-maps': ['leaflet', 'react-leaflet'],
          'google-maps': ['@vis.gl/react-google-maps', '@googlemaps/markerclusterer'],
          motion: ['framer-motion'],
          qr: ['html5-qrcode', 'qrcode.react'],
          ocr: ['tesseract.js'],
        },
      },
    },
  },
});
