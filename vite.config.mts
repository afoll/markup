import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import electron from 'vite-plugin-electron'
import { cpSync, createReadStream, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Tesseract loads its own classic worker, WASM module and dictionary. Keep
// the same local URLs in development and in the offline desktop package.
const ocrAssets = new Map([
  ['worker.min.js', 'node_modules/tesseract.js/dist/worker.min.js'],
  ['tesseract-core-lstm.wasm.js', 'node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js'],
  ['eng.traineddata.gz', 'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'],
])

export default defineConfig({
  base: './',
  server: { host: '127.0.0.1' },
  plugins: [
    react(),
    electron([
      {
        // Main process entry file
        entry: 'electron/main/main.ts',
        onstart(options) {
          // Allow test harnesses to run the dev server and launch
          // Electron themselves (e.g. via Playwright _electron)
          if (!process.env.VITE_SKIP_ELECTRON_LAUNCH) {
            options.startup()
          }
        },
        vite: {
          build: {
            outDir: 'dist-electron/main',
            rollupOptions: {
              external: ['node:sqlite']
            }
          }
        }
      },
      {
        // Preload script
        entry: 'electron/preload/preload.ts',
        onstart(options) {
          if (!process.env.VITE_SKIP_ELECTRON_LAUNCH) options.reload()
        },
        vite: {
          build: {
            outDir: 'dist-electron/preload'
          }
        }
      }
    ]),
    {
      name: 'reader-resources',
      configureServer(server) {
        server.middlewares.use('/ocr', (request, response, next) => {
          const file = ocrAssets.get(request.url?.slice(1) ?? '')
          if (!file) return next()
          response.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : 'application/gzip')
          createReadStream(file).on('error', next).pipe(response)
        })
      },
      writeBundle() {
        mkdirSync('dist/ocr', { recursive: true })
        for (const [name, file] of ocrAssets) cpSync(file, 'dist/ocr/' + name)
        for (const dir of ['cmaps', 'standard_fonts', 'wasm']) {
          cpSync(`node_modules/pdfjs-dist/${dir}`, `dist/${dir}`, { recursive: true })
        }
      },
    },
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  build: {
    outDir: 'dist',
    rollupOptions: {
      output: { manualChunks: { pdfjs: ['pdfjs-dist'] } }
    },
    target: 'esnext'
  }
})
