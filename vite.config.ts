import react from '@vitejs/plugin-react'
import { defineConfig, type Connect, type Plugin } from 'vite'

const isolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

/**
 * The isolation headers on every response, 304s included. Vite's `headers` option skips the
 * 304 a revalidated file gets, and WebKit then refuses a cached Stockfish worker under
 * require-corp ("Worker load was blocked by Cross-Origin-Embedder-Policy"), so engines fell back
 * to the single-threaded build in Safari.
 */
function isolation(): Plugin {
  const set: Connect.NextHandleFunction = (_req, res, next) => {
    for (const [k, v] of Object.entries(isolationHeaders)) res.setHeader(k, v)
    next()
  }
  return {
    name: 'chessplain-isolation',
    configureServer: (server) => void server.middlewares.use(set),
    configurePreviewServer: (server) => void server.middlewares.use(set),
  }
}

export default defineConfig({
  plugins: [react(), isolation()],
  server: { headers: isolationHeaders },
  preview: { headers: isolationHeaders },
  build: {
    // The opening book is about 700 kB of data. It lives in its own chunk, fetched only with the review page.
    chunkSizeWarningLimit: 800,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'opening-book', test: /core[\/]book[\/]openings\.json/ },
            { name: 'chessground', test: /node_modules[\/]chessground/ },
          ],
        },
      },
    },
  },
})
