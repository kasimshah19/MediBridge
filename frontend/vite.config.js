import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { execFileSync } from 'node:child_process';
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

function hiddenSourcemapsPlugin() {
  let outDir = 'dist';
  return {
    name: 'medibridge-hidden-sourcemaps',
    configResolved(resolved) {
      outDir = resolved.build?.outDir || 'dist';
    },
    closeBundle() {
      const absOut = path.resolve(process.cwd(), outDir);
      if (!fs.existsSync(absOut)) return;

      const mapStoreDir = path.resolve(process.cwd(), '.sourcemaps');
      fs.rmSync(mapStoreDir, { recursive: true, force: true });

      const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walk(full);
          } else if (entry.name.endsWith('.map')) {
            const rel = path.relative(absOut, full);
            const dest = path.join(mapStoreDir, rel);
            fs.mkdirSync(path.dirname(dest), { recursive: true });
            fs.renameSync(full, dest);
          }
        }
      };
      walk(absOut);

      // Optional zero-cost upload ONLY when SENTRY_AUTH_TOKEN + org/project are explicitly set
      if (
        process.env.SENTRY_AUTH_TOKEN &&
        process.env.SENTRY_ORG &&
        process.env.SENTRY_PROJECT &&
        fs.existsSync(mapStoreDir)
      ) {
        try {
          const release = CLIENT_APP_VERSION;
          execFileSync(
            'npx',
            [
              '--yes',
              '@sentry/cli',
              'sourcemaps',
              'upload',
              '--org',
              process.env.SENTRY_ORG,
              '--project',
              process.env.SENTRY_PROJECT,
              ...(release ? ['--release', release] : []),
              mapStoreDir,
            ],
            { stdio: 'inherit' }
          );
        } catch (err) {
          console.warn('⚠️ Optional Sentry sourcemap upload skipped/failed:', err.message);
        }
      }
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(CLIENT_APP_VERSION),
  },
  plugins: [
    react(),
    tailwindcss(),
    hiddenSourcemapsPlugin(),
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
        globIgnores: ['**/*.map', 'ocr/**', 'ocr-sw.js'],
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
    sourcemap: 'hidden',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          const normalized = id.replace(/\\/g, '/');
          if (
            normalized.includes('/node_modules/react/') ||
            normalized.includes('/node_modules/react-dom/') ||
            normalized.includes('/node_modules/react-router-dom/') ||
            normalized.includes('/node_modules/react-router/') ||
            normalized.includes('/node_modules/scheduler/') ||
            normalized.includes('/node_modules/clsx/') ||
            normalized.includes('/node_modules/tailwind-merge/') ||
            normalized.includes('/node_modules/react-is/') ||
            normalized.includes('/node_modules/prop-types/')
          ) {
            return 'react-vendor';
          }
          if (
            normalized.includes('/node_modules/recharts/') ||
            normalized.includes('/node_modules/d3-') ||
            normalized.includes('/node_modules/victory-vendor/') ||
            normalized.includes('/node_modules/recharts-scale/')
          ) {
            return 'charts';
          }
          if (
            normalized.includes('/node_modules/leaflet/') ||
            normalized.includes('/node_modules/react-leaflet/')
          ) {
            return 'leaflet-maps';
          }
          if (
            normalized.includes('/node_modules/@vis.gl/react-google-maps/') ||
            normalized.includes('/node_modules/@googlemaps/markerclusterer/')
          ) {
            return 'google-maps';
          }
          if (
            normalized.includes('/node_modules/framer-motion/') ||
            normalized.includes('/node_modules/motion-')
          ) {
            return 'motion';
          }
          if (
            normalized.includes('/node_modules/html5-qrcode/') ||
            normalized.includes('/node_modules/qrcode.react/')
          ) {
            return 'qr';
          }
          if (normalized.includes('/node_modules/tesseract.js/')) {
            return 'ocr';
          }
          if (normalized.includes('/node_modules/@sentry/')) {
            return 'sentry';
          }
          return undefined;
        },
      },
    },
  },
});
