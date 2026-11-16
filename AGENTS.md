# Chessplain

Free, static, in-browser chess game review. Stockfish runs in a Web Worker; no server, no accounts. Licence: GPL-3.0.

## Folder map

- `src/core/` pure logic (PGN, analysis, classification). No React, no DOM.
- `src/engine/` Stockfish worker wrapper.
- `src/state/` zustand stores.
- `src/ui/` React components.
- `src/storage/` IndexedDB and share-link codecs.
- `public/engine/` Stockfish binaries, copied on `npm install`, git-ignored.
- `e2e/` Playwright tests.

## Rules

- Core is pure and tested; UI is thin.
- Only `src/state/review.ts` owns the cursor.
- Hosting is static (Cloudflare Pages) with COOP/COEP headers (`public/_headers`, mirrored in the Vite dev/preview servers). Under `require-corp`, load no cross-origin fonts, images or scripts. Fonts are self-hosted.
- Every dependency and asset must be GPL-3.0 compatible.
- Copy: concise, no fluff.

## Commands

- `npm run dev` dev server
- `npm run build` typecheck and build
- `npm test` unit tests
- `npm run test:slow` unit tests including slow engine tests (`SLOW=1`)
- `npm run e2e` Playwright (needs `npx playwright install chromium`)
