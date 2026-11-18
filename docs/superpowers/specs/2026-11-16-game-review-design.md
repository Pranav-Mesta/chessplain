# Chessplain — Game Review (v1) Design

Date: 2026-11-16 · Status: draft for approval

## Intent

A free, public chess game review site that runs entirely in the browser. Anyone can load a Chess.com or Lichess game (or paste a PGN), have Stockfish grade every move, and study it. Feature parity with chessitup.com's review section, but with information architecture and end-to-end flows that actually work.

**Why:** chessitup's core flows are broken. You can't go back from a game to the player's game list, and when exploring a position, stepping back through moves fails. Buttons and keyboard both stop working. The fix is a correct navigation model at both levels (pages and moves), not cosmetics.

## Goals

- Load a game three ways from one input: username (Chess.com / Lichess), game link, pasted PGN.
- Browse a player's recent games with filters; return to the same scroll position.
- Review: in-browser Stockfish, per-move grades, accuracy per side, eval bar, eval graph, best-line arrows, key-moment jumping.
- Coach line: a one-sentence plain-English explanation of every move, matching chessitup's (see "Coach explanations").
- Review panel parity with chessitup: Review tab (move list with grade icons, "Top moves" toggle showing engine lines), Report tab (accuracy per side, grade-count table White vs Black, share report), Settings tab (depth, board themes, sound). Board controls: flip, sound, reset.
- Explore: play your own moves from any position as side lines; navigate them with buttons, keyboard and move list without ever losing the main game.
- Every screen has a URL. Back/forward/refresh/share work everywhere.
- Mobile-first quality on phones; strong desktop layout.
- Visual craft to a design-student bar: a deliberate design system, not default components.

## Non-goals (v1)

- Accounts, payments, premium depth tiers, ads.
- Analysis board, next-move calculator, puzzles, openings explorer, coordinate trainer, blog (later projects, in that rough order).
- Server-side engine or database.
- chessitup's upsell surfaces around the review: "View your stats", mistake drills, daily training, "free checkup", locked themes, ads.

## Anti-goals (failure even if it "works")

- Any state where Back, ←/→ or the move list stops responding or desyncs from the board.
- Playing a test move that silently overwrites the game.
- A blocking "analysing…" screen before the user can touch the board.
- Wordy UI: taglines, helper text, eyebrow labels. Hierarchy does the work.

## Constraints

- Static hosting only (Cloudflare Pages). All compute on the visitor's device.
- Licence: project is **GPL-3.0** and public on GitHub (required by chessground / Stockfish; owner agreed).
- Never copy AGPL or unknown-origin code. GPL-3.0-compatible code may be adapted with attribution.
- Multi-threaded Stockfish WASM needs `Cross-Origin-Opener-Policy: same-origin` + `Cross-Origin-Embedder-Policy: require-corp`; must fall back to single-threaded where unavailable.
- Third-party APIs (CORS-enabled, no keys): Chess.com PubAPI (`/pub/player/{u}/games/archives`, monthly archives), Lichess (`/api/games/user/{u}` NDJSON, `/game/export/{id}`). Both rate-limit; handle 429 gracefully.

## Prior art surveyed (2026-11-16)

| Project | Licence | Activity | Takeaway |
|---|---|---|---|
| lichess-org/chessground | GPL-3.0 | active | Board. Best-in-class drag, arrows, animation, mobile. **Use.** |
| niklasf/chessops | GPL-3.0 | active | Rules + PGN **with variation tree** + chessground helpers. **Use** (chess.js only parses mainlines). |
| nmrugg/stockfish.js | GPL-3.0 | active | Stockfish WASM with multi- and single-thread builds. **Use.** |
| lichess-org/stockfish-web | GPL-3.0 | active | Lichess's own builds; alternative if stockfish.js lags. |
| WintrCat/wintrchess | GPL-3.0 | active | Open game-review site with brilliant/critical/point-loss classifiers. **Compatible: may adapt classification logic with attribution.** |
| GuillaumeSD/Chesskit | AGPL-3.0 | active | Closest analogue (Next.js, react-chessboard, chess.js, Stockfish WASM). **Reference only, no code.** |
| lichess-org/chess-openings | CC0 | active | Opening names / ECO for "Book" moves. **Use.** |

## Approaches considered

1. **Static SPA, engine in browser (chosen).** Zero hosting cost at any scale; matches "free for anyone". Trade-off: analysis speed depends on the visitor's device.
2. **Server-side Stockfish.** Faster/deeper on weak phones, but every review costs server CPU. Conflicts with free-forever with no paid tier.
3. **Full-stack app with DB** (saved reviews, accounts). Unneeded for v1; shareable URLs cover sharing.

Board choice: chessground (GPL, most polished) over react-chessboard (MIT). Owner chose chessground.

## Information architecture & routes

```
/                                       Analysis board (home; added 2026-11-18)
/review                                 Load: single smart input + recent usernames
/:site/:username                        Game list (site = chesscom | lichess)
/review/lichess/:gameId                 Review a Lichess game
/review/chesscom/:username/:gameId      Review a Chess.com game (resolved via archives)
/review/pgn#<compressed PGN>            Review a pasted game (lz-string in hash, nothing stored)
```

Optional `?ply=` / move path in the URL so a shared link lands on a position. Move stepping uses `replaceState` (not history entries) so Back always leaves the page rather than undoing moves.

### Flow 1 — Load
One input auto-detects: username (with Chess.com / Lichess toggle), game URL from either site, or PGN text. Game URL and PGN go straight to review. Recent usernames as chips (localStorage).

### Flow 2 — Game list
Newest first; filters for time control and result; row = opponent, both ratings, result, opening, date. Infinite scroll by month. Scroll position and filters restored on Back.

### Flow 3 — Review
Board renders instantly and is navigable at once. Analysis runs in a Web Worker with visible progress; grades fill in as positions complete. Desktop:

```
┌──────────────┬─────────────────────────────────┐
│ eval │ board │  Accuracy  W 87 · B 72           │
│ bar  │       │  grade counts                    │
│      │       │  eval graph (click to jump)      │
│      │       │  move list + side lines          │
│      │       │  ◀ ▶  flip  next key moment      │
└──────────────┴─────────────────────────────────┘
```
Mobile: board on top, controls in a bottom thumb zone, panels as tabs/sheet.

### Flow 4 — Failure states
Username not found, no games, private/unavailable game, rate limited (retry with countdown), unparseable PGN, engine failed to start (fallback build). Each states what happened and offers the next action.

## Move navigation model (the critical part)

- Game is a **tree** (chessops PGN nodes). Current position = path from root.
- ← parent, → first child (continues a side line if you are in one), ↑/↓ cycle sibling lines, Home/End. On-screen buttons mirror keys. Click any move to jump.
- Playing a move that differs from the existing child creates a new side line; never replaces mainline.
- "Back to game" one click; side lines deletable. No promotion (builder's call): the report, accuracy and cache always describe the moves actually played.
- Persistence (builder's call): side lines are saved per game in IndexedDB, so a refresh restores them. A shared link encodes only the move path to the current position (UCI moves in the URL), so the recipient lands on the exact position without receiving the sharer's other side lines.
- Engine evaluates whatever node is current, including side lines (live analysis separate from the full-game report).
- Single source of truth (store) drives board, list, eval bar, graph and URL; no component keeps its own cursor. Covered by unit tests on the tree and Playwright e2e on keyboard/button/back behaviour.

## Grading & accuracy

- Win% from centipawns (Lichess formula): `50 + 50·(2/(1+e^(−0.00368208·cp)) − 1)`.
- Grade by win% lost vs engine best, using Chess.com's published expected-points bands (changed from chessitup's 3/5/9/22 on 2026-11-18 at the owner's request): Best (top move), Excellent < 2%, Good < 5%, Inaccuracy < 10%, Mistake < 20%, Blunder ≥ 20%. Chess.com's rating-dependent win curve is private, so the Lichess curve stands in for it.
- Great: only move — next-best loses ≥ 10% win chance and leaves the mover under 60%. This also covers Chess.com's other great moves, losing → equal and equal → winning. Brilliant: sound sacrifice (adapt WintrChess logic). Miss: opponent erred and the reply failed to punish. Book: position in opening dataset.
- Move accuracy `103.1668·e^(−0.04354·Δwin%) − 3.1669`, game accuracy = Lichess blend of volatility-weighted mean and harmonic mean.
- Default depth 16 with multi-threaded Stockfish, 12 on the single-threaded fallback (builder's call: aims for a 40-move game in roughly a minute on a mid-range phone), tunable in settings. MultiPV 2 for "great/only move" detection. Grades stream in with visible progress; no two-pass re-grading in v1.

## Process gates

- The owner (Pranav) approves the art direction and mockups before any UI code. Plan phases accordingly: engine, move tree, grading, data clients and tests first; UI after mockup approval.

## Game rating (added 2026-11-16 at owner's request)

After a review, the Report tab shows each player's **game rating**, an estimate of the rating that player performed at in this game, like Chess.com's review. Chess.com's formula is private, so Chessplain uses its own estimate, calibrated on real data:

- **Calibration (offline, build time):** stream eval-annotated standard games from the Lichess open database (CC0, database.lichess.org). Compute each player's accuracy with our own `gameAccuracy`, then fit rating against accuracy per time class (bullet, blitz, rapid, classical). The fit is a monotone curve of median rating per accuracy bucket, stored as a small JSON table with the source month and sample size recorded.
- **Runtime:** `estimateRating(accuracy, timeClass)` interpolates the table. Games with fewer than 10 moves per side show no estimate. For pasted PGNs with no time control, rapid is the default.
- It shows for every reviewed game. When the PGN or site has the player's real rating, it sits beside the estimate.
- Known limit: accuracy predicts rating only loosely. Ours, like Chess.com's, is a single-game performance estimate and is shown as a rounded number (nearest 50).

## Coach explanations

Observed on chessitup (2026-11-16, Opera Game): a "BETA" line above the board gives one sentence per move, built from templates. The pattern is grade phrase + what the move does + the better move when it isn't best. Examples of the kinds of output:

- grade phrase variants ("Best play", "A strong choice", "Reasonable", "An inaccuracy —", "Mistake —", "A missed opportunity —")
- motif: sacrificing / offering up a piece, defending a piece under attack, pin ("tying down the knight on f3 to the queen"), developing
- consequence: "this lets the opponent win the {piece} on {square} with {move}"
- forcing: "forcing mate in N — {line}", "delivering checkmate", "the only legal move"
- alternative: "{better move} would have been stronger / was better"

Chessplain does the same: deterministic templates (no AI model), with motifs detected from the position (chessops) plus the engine's principal variation.

**Their bug to avoid:** chessitup calls Morphy's winning sacrifice 15.Bxd7+ a "Mistake — lets the opponent win the bishop". The material-loss template fired on a sound sacrifice, and at depth 12 the engine didn't see the follow-up. Rule: a "lets the opponent win X" consequence is only claimed when the engine's PV actually nets that material and the move lost win%. A sacrifice the engine approves is described as a sacrifice. Grade and explanation must never contradict each other. Golden tests against famous games (Opera Game, Immortal, Evergreen) lock this in.
## Stack (owner handed over the how)

- Vite + React + TypeScript (strict), React Router, Zustand for the review store.
- chessground, chessops, stockfish.js in a Web Worker, chess-openings TSV.
- Eval graph: hand-built SVG (no chart lib).
- IndexedDB cache of finished analyses keyed by game id + depth; revisits are instant.
- Vitest (tree, grading, accuracy, parsers) + Playwright (end-to-end flows, keyboard, Back).
- Cloudflare Pages with `_headers` for COOP/COEP.
- Design: art direction + DESIGN.md token system via the impeccable skill; visual mockups approved before UI code.
- DX/AX: AGENTS.md describing architecture, store, commands and conventions; typed API clients; small modules.

## Left to the builder

- Exact component breakdown, store shape, worker message protocol.
- Light/dark theming details and board/piece theme selection (within the design system).
- Settings scope beyond depth, sound, board flip, piece set.

## Open risks

- Chess.com game links carry no username; resolving them needs an unofficial endpoint that may block CORS. Fallback: ask for the username once, or accept PGN.
- Brilliant detection is heuristic; expect tuning against real games.
