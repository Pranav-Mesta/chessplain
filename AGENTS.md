# Chessplain

Free, static, in-browser chess game review. Stockfish runs in a Web Worker; no server, no accounts. Licence: GPL-3.0.

## Folder map

- `AGENTS.md`, `README.md`, `LICENSE`
- `public/_headers` COOP/COEP headers and long cache for `/assets/*` and `/engine/*`. No `_redirects`: Pages serves the SPA when there is no `404.html`
- `public/engine/` Stockfish binaries, copied by `scripts/copy-engine.mjs`, git-ignored
- `scripts/copy-engine.mjs`, `scripts/build-openings.mjs` (Task 5), `scripts/calibrate-rating.mjs`
- `src/core/math`, `src/core/tree`, `src/core/engine`, `src/core/book`, `src/core/grade`, `src/core/coach`, `src/core/report`, `src/core/data`
- `src/state/review.ts`, `src/state/url.ts`
- `src/ui/app` (router, shell, theme), `src/ui/load` (load page, recent players, `chessplain:reviews` Continue index), `src/ui/games` (list + cached list store), `src/ui/feedback`, `src/ui/review` (lazy-loaded review page: chessground board, panel tabs, keys; components read the store through `useReview` and keep no cursor), `AnalysisPage.tsx` (`/`, the home screen and free board: same store with an `analysis` source, no report, nothing saved, moves live in `?line=` and a set-up position in `?fen=` (spaces as `_`); old `/analysis` links redirect), `BoardEditor.tsx` (the analysis board's position editor; its rules live in `src/core/tree/setup.ts`). `src/ui/settings` (`/settings`, lazy-loaded: theme, board, sound, depth; board theme names live in `boards.ts`). The shell's side nav lists Analysis then Review (`/review` is the load page), with Settings at its foot, `src/ui/icons`
- `tests/fixtures/`
- `e2e/` Playwright tests; `end-to-end.spec.ts` runs the whole journey on the production build (`vite preview`)

## Rules

- Core is pure and tested; UI is thin.
- Only `src/state/review.ts` owns the cursor.
- Engine: use `stockfish-19-lite.js` when `crossOriginIsolated`, else `stockfish-19-lite-single.js`; when the multi-threaded build fails to start or crashes, `FallbackEngine` reruns on the single-threaded one for the rest of the session. Default depth is 16 multi-threaded and 12 single-threaded. Searches run on one thread with a 64 MB hash: at a fixed depth, extra WebAssembly threads are slower, not faster (measured in `workerEngine`). Above depth 10, a review first sweeps the whole game at depth 10 (`QUICK_DEPTH`), so the full report shows within a second or two, then refines each position at full depth on several engines at once (`analysisEngines` in `src/state/review.ts`: one per two cores, at most five, each taking the next position; two on phones and tablets, three when they report 6 GB or more, since each engine costs about 150–190 MB); `refined` counts the full-depth prefix and resume continues from it.
- Hosting is static (Cloudflare Pages) with COOP/COEP headers (`public/_headers`, mirrored in the Vite dev/preview servers by a middleware so 304s carry them too: WebKit refuses a revalidated worker without them). Under `require-corp`, load no cross-origin fonts, images or scripts. Fonts are self-hosted.
- The depth setting never goes below 10 (`MIN_DEPTH` in `src/core/report/analyse.ts`); the review root carries `data-engine` with the engine flavour.
- Vite splits chessground and the opening book into their own chunks; the shell and load route must not import them (the analysis board at `/` loads them lazily). The book chunk (about 730 kB) is the one allowed above 500 kB.
- Every dependency and asset must be GPL-3.0 compatible, except the Not Boring Icons UI icons (see Attribution).
- Copy: No taglines, helper text or eyebrow labels; hierarchy does the work.

## Commands

- `npm run dev` dev server
- `npm run build` typecheck and build (no `_redirects`; chunk limit set in `vite.config.ts`)
- `npm test` unit tests
- `npm run test:slow` unit tests including slow engine tests (`SLOW=1`)
- `npm run e2e` Playwright (needs `npx playwright install chromium`); builds and serves a fresh preview each run, `E2E_REUSE_SERVER=1` reuses a running one
- `npm run build:openings` regenerates `src/core/book/openings.json`
- `npm run build:icons` regenerates `src/ui/icons/nbi-icons.ts` and `nbi-icons.css` from Not Boring Icons (needs `NBI_API_KEY` in the environment; never commit the key). Add an icon by mapping a name in `scripts/fetch-icons.mjs`
- `npm run build:rating` regenerates `src/core/report/rating-table.json` (streams about 60 MB of Lichess data, roughly 20 minutes; the server throttles each connection; caches samples in git-ignored `.cache/`, `npm run build:rating -- --refit` refits from the cache)

## Attribution

- Opening book data: lichess-org/chess-openings (CC0), pinned at commit `3ba6b20d31b2e6125cb0e6a2e792f400717d9d39`.
- Move and capture sounds (`public/sound/move.mp3`, `capture.mp3`): Lichess's standard set, lichess-org/lila `public/sound/standard`, AGPLv3+ (combinable with GPL-3.0 under section 13 of each). Never Chess.com's sounds: they are proprietary.
- UI icons: Not Boring Icons (notboringicons.com), animated set, included with the rights holder's permission (owner's ruling, 2026-11-18); not GPL-3.0. Use only these for UI icons, never hand-drawn SVGs or another set. The grade badges and the logo are our own artwork.
- Game rating table (`src/core/report/rating-table.json`): calibrated from the Lichess open database (CC0), https://database.lichess.org/standard/lichess_db_standard_rated_YYYY-MM.pgn.zst, months 2026-07 to 2026-10, 20,000 eval-annotated games, 5,000 per month (the first part of each month's file, streamed and aborted).
