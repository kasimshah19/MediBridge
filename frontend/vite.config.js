import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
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
