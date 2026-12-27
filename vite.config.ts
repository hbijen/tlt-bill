import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    outDir: 'dist/client',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;

          if (/\/node_modules\/(react|react-dom|react-router|react-router-dom|@remix-run\/router|scheduler)\//.test(id)) {
            return 'vendor-react';
          }
          if (id.includes('/node_modules/@tanstack/')) {
            return 'vendor-query';
          }
          if (id.includes('/node_modules/lucide-react/')) {
            return 'vendor-icons';
          }
          if (
            /\/node_modules\/(pdfkit|crypto-js|pako|png-js|jpeg-exif|browserify-zlib|buffer|base64-js|ieee754|stream-browserify|readable-stream|events|util)\//.test(
              id
            )
          ) {
            return 'pdf-pdfkit';
          }
          if (
            /\/node_modules\/(fontkit|@foliojs-fork|brotli|unicode-properties|unicode-trie|restructure|dfa|hyphen|bidi-js|linebreak|tiny-inflate|clone|deep-equal)\//.test(
              id
            )
          ) {
            return 'pdf-fontkit';
          }
          if (id.includes('/node_modules/yoga-layout/')) {
            return 'pdf-yoga';
          }
          if (/\/node_modules\/(@react-pdf\/reconciler|react-reconciler)\//.test(id)) {
            return 'pdf-reconciler';
          }
          if (
            /\/node_modules\/(@react-pdf\/|jay-peg|abs-svg-path|color-string|hsl-to-hex|queue)/.test(
              id
            )
          ) {
            return 'pdf-layout';
          }
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
      '/p': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
    },
  },
});
