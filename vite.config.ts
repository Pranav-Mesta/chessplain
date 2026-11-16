import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const isolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

export default defineConfig({
  plugins: [react()],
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
