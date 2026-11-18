# Chessplain

Free chess game review in the browser. Load a Chess.com or Lichess username, a game link or a PGN; Stockfish runs in a Web Worker on your device and grades every move, with an evaluation graph, key moments and a game rating. There is no server and no account.

## Develop

```
npm install            # also copies the Stockfish binaries to public/engine
npm run dev            # dev server with the COOP/COEP headers the engine needs
npm test               # unit tests
npm run test:slow      # unit tests including the real engine
npm run build          # typecheck and production build to dist/
npm run preview        # serve dist/ with the same headers
npx playwright install chromium
npm run e2e            # builds, serves a preview and runs the browser tests
```

Node 24 is used in development.

## Deploy (Cloudflare Pages)

- Build command: `npm run build`
- Build output directory: `dist`
- Environment variable: `NODE_VERSION=24`

`public/_headers` sends Cross-Origin-Opener-Policy and Cross-Origin-Embedder-Policy on every path, which makes the page cross-origin isolated so the multi-threaded engine can run, and sets long cache lifetimes for `/assets/*` and `/engine/*`. Pages serves `index.html` for unknown paths when there is no top-level `404.html`, so no `_redirects` file is needed.

## Licence

GPL-3.0. See `LICENSE`.

## Credits

- [Stockfish](https://stockfishchess.org) (GPL-3.0), run through [nmrugg/stockfish.js](https://github.com/nmrugg/stockfish.js).
- [lichess-org/chessground](https://github.com/lichess-org/chessground) (GPL-3.0) for the board, with the cburnett piece set by Colin M.L. Burnett (GPLv2+).
- [niklasf/chessops](https://github.com/niklasf/chessops) (GPL-3.0) for rules, PGN and FEN.
- [WintrCat/wintrchess](https://github.com/WintrCat/wintrchess) for the move classification ideas.
- [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0) for opening names.
- [Lichess](https://github.com/lichess-org/lila) for the move and capture sounds (`public/sound/`, from its standard set), AGPLv3+.
- [Not Boring Icons](https://www.notboringicons.com) for the UI icons (`src/ui/icons/nbi-icons.*`), included with the rights holder's permission. They are not covered by this project's GPL-3.0 licence; ask Not Boring Icons before reusing them elsewhere.
- The [Lichess open database](https://database.lichess.org) (CC0), used to calibrate the game rating table.
- [Hanken Grotesk](https://github.com/marcologous/hanken-grotesk) (SIL OFL 1.1), self-hosted through Fontsource.
