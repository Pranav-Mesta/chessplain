# Chessplain Game Review v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A free, static, in-browser chess game review site: load a Chess.com/Lichess/PGN game, grade every move with Stockfish, explain each move in one sentence, and navigate pages and moves without ever breaking.

**Architecture:** Vite + React SPA, no server. Pure, tested TypeScript core (`src/core/`: tree, math, grading, coach, data clients) under a thin React UI (`src/ui/`). One Zustand store is the single source of truth for the current game, cursor and analysis; the URL mirrors it. Stockfish runs in a Web Worker.

**Tech Stack:** Node 24, Vite 8, React 19, TypeScript strict, React Router 8, Zustand 5, chessground 9, chessops 0.15, stockfish 19 (npm), idb 8, lz-string 1.5, Vitest 5, Playwright 1.65.

**Spec:** `docs/superpowers/specs/2026-11-16-game-review-design.md`

## Global Constraints

- Licence GPL-3.0; `LICENSE` file at root. No AGPL (Chesskit) or unknown-origin code. Adapted WintrChess code carries a header comment crediting `WintrCat/wintrchess` (GPL-3.0).
- Static hosting only (Cloudflare Pages). `public/_headers` sends `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`.
- Engine: `stockfish-19-lite.js` when `crossOriginIsolated`, else `stockfish-19-lite-single.js`. Default depth 16 multi-threaded, 12 single-threaded. MultiPV 2.
- Win% = `50 + 50*(2/(1+exp(-0.00368208*cp)) - 1)`. Move accuracy = `103.1668*exp(-0.04354*Δwin) - 3.1669`, clamped 0–100.
- Grade thresholds on win% lost: Best (engine top move), Excellent < 2, Good < 5, Inaccuracy < 10, Mistake < 20, Blunder ≥ 20 (Chess.com's bands; was 3/5/9/22 before 2026-11-18). Great: next-best loses ≥ 10. Brilliant, Miss, Book per spec.
- Routes: `/`, `/:site/:username`, `/review/lichess/:gameId`, `/review/chesscom/:username/:gameId`, `/review/pgn#<lz>`. Move stepping uses `replaceState`.
- Copy: no taglines, helper text or eyebrow labels (owner's standing rule).
- UI work (Tasks 12–14) is blocked until the owner approves the art direction and mockups from Task 11.
- Commits: no Claude co-author trailer (owner's standing rule).

## Review Focus

1. **PGNs beyond the happy path:** headers only with no moves, existing variations and comments, `[SetUp "1"][FEN ...]` start positions, and `{[%clk]}` annotations. Each should load, navigate and analyse. Pinned in Task 3 tests.
2. **Navigating or leaving mid-analysis:** stepping moves, playing side lines or pressing Back while the report runs must neither freeze nor corrupt the report. Leaving stops the worker, and returning resumes from cache. Pinned in Task 7 and Task 13 e2e.
3. **Promotions, castling and en passant played on the board:** a promotion picker appears, and the side line records the correct SAN. Pinned in Task 3 (`addMove`) and Task 13 e2e.
4. **Chess.com players whose current month is empty**, and usernames with mixed case or whitespace: the archives walk back month by month, and input is trimmed and lowercased. Pinned in Task 8.
5. **Non-standard games in a player's list** (Chess960, daily games, abandoned games with no moves): variants are shown but marked unsupported, and games with no moves aren't clickable. Pinned in Task 8 and Task 12.

---

## File Structure

```
AGENTS.md                         architecture, commands, conventions for humans + agents
LICENSE                           GPL-3.0
public/_headers                   COOP/COEP
public/engine/                    stockfish lite + lite-single (copied by scripts/copy-engine.mjs)
scripts/copy-engine.mjs           postinstall copy from node_modules/stockfish/bin
scripts/build-openings.mjs        lichess chess-openings TSV -> src/core/book/openings.json
src/core/math/winchance.ts        win%, accuracy, game accuracy
src/core/tree/tree.ts             move tree (ids, paths, add/delete, navigation)
src/core/tree/pgn.ts              PGN <-> tree via chessops
src/core/engine/uci.ts            UCI line parsing (pure)
src/core/engine/engine.ts         Worker-backed EngineClient
src/core/book/book.ts             isBook(fen), openingName(fen)
src/core/grade/grade.ts           classify one move
src/core/grade/brilliant.ts       sacrifice detection (adapted from WintrChess)
src/core/coach/motifs.ts          motif detection from position + PV
src/core/coach/explain.ts         one-sentence templates
src/core/report/analyse.ts        full-game pipeline -> GameReport
src/core/report/cache.ts          IndexedDB cache
src/core/data/detect.ts           classify input: username | url | pgn
src/core/data/chesscom.ts         archives + games
src/core/data/lichess.ts          user games NDJSON + single export
src/core/data/types.ts            GameSummary, LoadedGame
src/state/review.ts               Zustand store (single source of truth)
src/state/url.ts                  store <-> URL sync, share links
src/ui/...                        built in Tasks 12–14 from DESIGN.md
tests/fixtures/                   PGNs (opera, immortal, evergreen, edge cases), API fixtures
e2e/                              Playwright specs
```

---

### Task 1: Scaffold, licence, engine assets, agent docs

**Files:** Create `package.json`, `vite.config.ts`, `tsconfig.json`, `vitest.config.ts`, `playwright.config.ts`, `index.html`, `src/main.tsx`, `src/App.tsx`, `LICENSE`, `AGENTS.md`, `public/_headers`, `scripts/copy-engine.mjs`, `.gitignore`. Test: `src/smoke.test.ts`.

**Interfaces:** Produces npm scripts `dev`, `build`, `test` (vitest run), `test:slow` (vitest run with `SLOW=1`), `e2e` (playwright), `postinstall` (copy-engine).

- [ ] **Step 1:** `npm create vite@latest . -- --template react-ts`, then install the stack's exact versions as dependencies and devDependencies. Turn on `strict`, `noUncheckedIndexedAccess`.
- [ ] **Step 2:** `scripts/copy-engine.mjs` copies `stockfish-19-lite{,-single}.{js,wasm}` from `node_modules/stockfish/bin` to `public/engine/`; add `public/engine/` to `.gitignore`. Vite dev server sets the same COOP/COEP headers as `public/_headers` (`server.headers` and `preview.headers`).
- [ ] **Step 3:** Write `src/smoke.test.ts`: `expect(1+1).toBe(2)`. Run `npm test` → PASS. Run `npm run build` → exits 0, and `dist/engine/stockfish-19-lite-single.wasm` exists.
- [ ] **Step 4:** `AGENTS.md`: purpose, folder map (as above), "core is pure and tested, ui is thin", store rule ("only `src/state/review.ts` owns the cursor"), commands, licence rule, copy rule. Fetch the GPL-3.0 text into `LICENSE`.
- [ ] **Step 5:** Commit `chore: scaffold vite react app with engine assets`.

### Task 2: Win chance and accuracy

**Files:** Create `src/core/math/winchance.ts`; Test `src/core/math/winchance.test.ts`.

**Interfaces:** Produces
- `type Score = { cp: number } | { mate: number }` (from side-to-move's view as the engine reports it)
- `winPercent(score: Score, pov: 'white'|'black', sideToMove: 'white'|'black'): number`. Mate maps to 100/0.
- `moveAccuracy(winBefore: number, winAfter: number): number` (both from mover's POV)
- `gameAccuracy(winsWhitePov: number[], color: 'white'|'black'): number` (Lichess blend: windowed volatility-weighted mean averaged with harmonic mean of move accuracies; window = clamp(n/10, 2, 8))

- [ ] **Step 1: Failing tests:** `winPercent({cp:0},'white','white')` = 50. `{cp:100}` ≈ 59.1 (±0.1). `{cp:-100}` from white POV with white to move ≈ 40.9. `{mate:3}` = 100, `{mate:-2}` = 0. Black POV flips. `moveAccuracy(60,60)` ≈ 100 (clamped). `moveAccuracy(60,40)` ≈ 40.1 (±0.5). `gameAccuracy` of a game with no losses ≈ 100, and it is never NaN for 0 or 1 moves (returns 100).
- [ ] **Step 2:** Run `npx vitest run src/core/math` → FAIL.
- [ ] **Step 3:** Implement using the Global Constraints formulas.
- [ ] **Step 4:** Run → PASS. Commit `feat(core): win chance and accuracy`.

### Task 3: Move tree and PGN

**Files:** Create `src/core/tree/tree.ts`, `src/core/tree/pgn.ts`; Test `src/core/tree/tree.test.ts`, `src/core/tree/pgn.test.ts`; Fixtures `tests/fixtures/pgn/{opera,immortal,evergreen,variations,fen-start,clocks,headers-only}.pgn`.

**Interfaces:** Produces
```ts
type NodeId = string                       // root = ''
interface MoveNode { id: NodeId; parent: NodeId|null; children: NodeId[]; ply: number;
  san: string; uci: string; fen: string; mainline: boolean; userAdded: boolean }
interface GameTree { nodes: Record<NodeId, MoveNode>; rootFen: string; headers: Record<string,string> }
type Path = NodeId[]                        // root..current
parsePgn(text: string): GameTree            // throws PgnError with message on failure
toPgn(tree: GameTree): string
mainline(tree): MoveNode[]
addMove(tree, at: NodeId, uci: string): { tree: GameTree; id: NodeId }  // reuses existing child if same uci
deleteLine(tree, id: NodeId): GameTree       // only userAdded nodes; returns tree unchanged otherwise
nav.back(tree,id) / nav.forward(tree,id) / nav.siblingNext(tree,id) / nav.siblingPrev(tree,id) / nav.start() / nav.end(tree,id): NodeId
pathFromUcis(tree, ucis: string[]): NodeId | null
ucisTo(tree, id): string[]
```
Node ids are deterministic: the parent id + `/` + uci, so the same line always gets the same id (stable for URLs and IndexedDB).

- [ ] **Step 1: Failing tests:**
  - Opera PGN → mainline length 33, last SAN `Rd8#`, and `headers.White` = `Morphy`.
  - `variations.pgn` keeps its side lines with `mainline:false`.
  - `fen-start.pgn` → `rootFen` = the header FEN.
  - `clocks.pgn` parses, with the comments ignored.
  - `headers-only.pgn` → 0 moves, no throw.
  - Garbage text → throws `PgnError`.
  - `addMove` at the ply-10 node with a different uci creates a child with `userAdded:true, mainline:false`, and the mainline is unchanged. The same uci twice returns the same id.
  - Promotion `e7e8q` → SAN contains `=Q`. Castling `e1g1` → `O-O`. En passant is recorded as a capture.
  - `nav.forward` from a node inside a side line stays in that side line, and `nav.back` from its first move returns the branch point.
  - `deleteLine` on a mainline node is a no-op.
  - `pathFromUcis(ucisTo(id))` round-trips.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement with `chessops/pgn` (`parsePgn`, `startingPosition`, `makeSanAndPlay`) and `chessops/fen`. The tree is immutable: return new objects.
- [ ] **Step 4:** Run → PASS. Commit `feat(core): move tree with side lines and PGN io`.

### Task 4: Engine client

**Files:** Create `src/core/engine/uci.ts`, `src/core/engine/engine.ts`; Test `src/core/engine/uci.test.ts`, `src/core/engine/engine.slow.test.ts`.

**Interfaces:** Produces
```ts
interface EngineLine { multipv: number; depth: number; score: Score; pv: string[] /* uci */ }
parseInfo(line: string): EngineLine | null
interface EngineClient { analyse(fen: string, opts: { depth: number; multipv: number },
  onUpdate?: (lines: EngineLine[]) => void): Promise<EngineLine[]>; stop(): void; dispose(): void;
  readonly flavor: 'lite' | 'lite-single'; readonly defaultDepth: 16 | 12 }
createEngine(): EngineClient              // browser: Worker('/engine/...'); picks flavor by crossOriginIsolated
createNodeEngine(): EngineClient          // tests only: require('stockfish')('lite-single')
```
Requests are serialised: a new `analyse` call sends `stop` and the previous promise resolves with its last lines. `multipv` lines come back sorted by the multipv index.

- [ ] **Step 1: Failing tests:** `parseInfo('info depth 12 seldepth 18 multipv 2 score cp -35 nodes 1 pv e7e5 g1f3')` → `{multipv:2, depth:12, score:{cp:-35}, pv:['e7e5','g1f3']}`. `score mate -3` → `{mate:-3}`. `info string ...` → null. Lines carrying `lowerbound`/`upperbound` → null. Slow test (only when `SLOW=1`): the node engine at depth 10 on a mate-in-1 FEN returns `{mate:1}` and the mating uci first.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** `npm test` and `SLOW=1 npx vitest run src/core/engine` → PASS.
- [ ] **Step 5:** Commit `feat(core): uci parser and stockfish client`.

### Task 5: Opening book

**Files:** Create `scripts/build-openings.mjs`, `src/core/book/openings.json` (generated, committed), `src/core/book/book.ts`; Test `src/core/book/book.test.ts`.

**Interfaces:** Produces `isBook(fen: string): boolean`, `openingName(fen: string): { eco: string; name: string } | null`. Keys are EPD (FEN without the move counters).

- [ ] **Step 1:** The script downloads `a.tsv`–`e.tsv` from `lichess-org/chess-openings` (CC0), plays each line with chessops, and writes `{ [epd]: [eco, name] }`. Add a CC0 attribution line to AGENTS.md.
- [ ] **Step 2: Failing tests:** The position after `1.e4 e5 2.Nf3 Nc6 3.Bb5` → name contains `Ruy Lopez`. `isBook` of Opera after `2...d6` is true. A middlegame FEN → false.
- [ ] **Step 3:** Implement. **Step 4:** PASS. Commit `feat(core): opening book from lichess chess-openings`.

### Task 6: Move grading

**Files:** Create `src/core/grade/grade.ts`, `src/core/grade/brilliant.ts`; Test `src/core/grade/grade.test.ts`.

**Interfaces:** Produces
```ts
type Grade = 'brilliant'|'great'|'best'|'excellent'|'good'|'inaccuracy'|'mistake'|'blunder'|'miss'|'book'
interface MoveContext { fenBefore: string; uci: string; mover: 'white'|'black';
  before: EngineLine[] /* multipv 2 at fenBefore */; after: EngineLine[] /* at fenAfter */;
  prevGrade: Grade | null /* opponent's previous move */; prevBestWin: number | null }
interface Graded { grade: Grade; winLoss: number; winBefore: number; winAfter: number; bestUci: string }
classify(ctx: MoveContext): Graded
isSacrifice(fenBefore: string, uci: string, pvAfter: string[]): boolean   // brilliant.ts
```
Order: book → best/brilliant/great → threshold grades → miss override. **Brilliant:** the move is the engine's best or within Excellent, `isSacrifice`, and the mover is not already winning by more than 97%. **Great:** the move is best and the second multipv line loses ≥ 10 win% versus the first. **Miss:** the opponent's previous move was a mistake or blunder, this move isn't best, and it lost ≥ 5 win% of the opportunity (`prevBestWin − winAfter`).

- [ ] **Step 1: Failing tests (synthetic EngineLines):** a played best move with a 2-line gap of 3% → `best`; with a gap of 12% → `great`. Loss of 2.9 → excellent, 4.9 → good, 8.9 → inaccuracy, 21.9 → mistake, 22 → blunder. A book position → `book` regardless of eval. Opera `10.Nxb5` (real FENs, PV showing the material regained later) → `isSacrifice` true and grade `brilliant`. A capture of an undefended piece → `isSacrifice` false. A miss scenario per the definition → `miss`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement; read WintrChess `shared/src/lib/reporter/classification/brilliant.ts` for the sacrifice heuristic, adapt it to chessops, and credit it in the header. **Step 4:** PASS. Commit `feat(core): move grading`.

### Task 7: Full-game report pipeline and cache

**Files:** Create `src/core/report/analyse.ts`, `src/core/report/cache.ts`; Test `src/core/report/analyse.test.ts` (fake engine), `src/core/report/opera.slow.test.ts`.

**Interfaces:** Consumes Tasks 2–6. Produces
```ts
interface PlyReport extends Graded { id: NodeId; explanation: string; lines: EngineLine[] }
interface GameReport { gameKey: string; depth: number; plies: Record<NodeId, PlyReport>;
  accuracy: { white: number; black: number }; counts: Record<'white'|'black', Record<Grade, number>>;
  evals: number[] /* white win% per mainline ply, for graph + bar */; complete: boolean }
analyseGame(tree: GameTree, engine: EngineClient, opts: { depth: number; gameKey: string;
  signal: AbortSignal; onProgress: (r: GameReport, done: number, total: number) => void }): Promise<GameReport>
cache.get(gameKey, depth): Promise<GameReport|undefined>; cache.put(r): Promise<void>
cache.getLines(gameKey): Promise<GameTree|undefined>; cache.putLines(gameKey, tree): Promise<void>  // user side lines
```
Each mainline position is analysed once (its `after` lines are the next position's `before`). `onProgress` fires after every position with a partial report. An abort resolves with `complete:false`, and the partial report is cached so a resume skips the finished plies. `explanation` comes from Task 9's `explain`. Until Task 9 lands, use the stub `''`, then wire it up in Task 9.

- [ ] **Step 1: Failing tests (fake engine with scripted lines):**
  - `onProgress` count = positions.
  - An abort halfway → `complete:false`, and a resumed run calls the engine only for the remaining positions.
  - Accuracy and counts sum to the number of plies per side.
  - `evals.length` = plies + 1.
  - Slow test with the node engine at depth 14, Opera Game: White accuracy > Black accuracy. `15.Bxd7+` is not `mistake`/`blunder`. `17.Rd8#` is `best`.
- [ ] **Step 2–4:** FAIL → implement (`idb`, DB `chessplain`, stores `reports`, `lines`) → PASS. Commit `feat(core): game report pipeline with resumable cache`.

### Task 7a: Game rating estimate

**Files:** Create `scripts/calibrate-rating.mjs`, `src/core/report/rating-table.json` (generated, committed), `src/core/report/rating.ts`; Test `src/core/report/rating.test.ts`. Modify `src/core/report/analyse.ts` (GameReport gains `rating: { white: number | null; black: number | null }`).

**Interfaces:** Produces `type TimeClass = 'bullet'|'blitz'|'rapid'|'classical'`, `timeClassFromHeaders(headers: Record<string,string>): TimeClass` (TimeControl `base+inc` → estimated duration `base + 40*inc`: <180 bullet, <480 blitz, <1500 rapid, else classical; missing → rapid), `estimateRating(accuracy: number, timeClass: TimeClass, movesBySide: number): number | null` (null when movesBySide < 10; rounded to nearest 50; clamped to the table's range).

- [ ] **Step 1:** The script streams one recent monthly standard file from database.lichess.org (`.pgn.zst`, decoded with a streaming zstd decoder pinned as a devDependency). It keeps only games with `[%eval]` on every move and a time control. It stops after 40,000 qualifying games. For each player it computes `gameAccuracy` from the evals using `winPercent`, then buckets accuracy into 2-point bins per time class and records the median rating per bin. It drops bins with fewer than 50 samples and forces the curve to be monotone non-decreasing. The output is `{ source, games, tables: { [tc]: [accuracy, rating][] } }`. Add `npm run build:rating`. Record the source month and count in AGENTS.md (CC0 attribution).
- [ ] **Step 2: Failing tests** (against a small fixed table injected for the unit tests, plus one sanity test on the real table):
  - Interpolation between bins.
  - Clamping at both ends.
  - Rounding to the nearest 50.
  - `movesBySide` 9 → null.
  - `timeClassFromHeaders({TimeControl:'180+2'})` → blitz, `'600+0'` → rapid, `'60+0'` → bullet, and missing → rapid.
  - Real table: blitz accuracy 95 gives a higher estimate than accuracy 70, and every curve is monotone.
- [ ] **Step 3:** Implement. `analyseGame` fills `report.rating` once `complete`.
- [ ] **Step 4:** PASS (`npm test`, `npx tsc -b`). Commit `feat(core): game rating estimate calibrated on lichess data`.

### Task 8: Data clients and input detection

**Files:** Create `src/core/data/{types,detect,chesscom,lichess}.ts`; Tests alongside; Fixtures `tests/fixtures/api/`.

**Interfaces:** Produces
```ts
interface GameSummary { site: 'chesscom'|'lichess'; id: string; url: string; white: Player; black: Player;
  result: '1-0'|'0-1'|'1/2-1/2'|'*'; timeClass: 'bullet'|'blitz'|'rapid'|'classical'|'daily';
  variant: 'standard'|string; endTime: number; opening?: string; hasMoves: boolean; pgn: string }
interface Player { name: string; rating?: number }
type Detected = { kind: 'username'; value: string } | { kind: 'lichessGame'; id: string }
  | { kind: 'chesscomGame'; id: string } | { kind: 'pgn'; text: string } | { kind: 'empty' }
detect(input: string): Detected
class DataError extends Error { code: 'not_found'|'rate_limited'|'network'|'unsupported'; retryAfter?: number }
chesscom.listGames(username: string, cursor?: string): Promise<{ games: GameSummary[]; next?: string }>
  // cursor = archive URL; walks back past empty months
chesscom.findGame(username: string, id: string): Promise<GameSummary>
lichess.listGames(username: string, until?: number): Promise<{ games: GameSummary[]; next?: number }>  // max 50, pgnInJson
lichess.getGame(id: string): Promise<GameSummary>
```
Usernames are trimmed and lowercased. A 404 maps to `not_found`, and a 429 maps to `rate_limited` with `retryAfter` (header, or a default of 60).

- [ ] **Step 1: Failing tests (mocked `fetch` with fixtures):**
  - `detect`:
    - `'  Hikaru '` → username `hikaru`
    - `https://lichess.org/abcdEFGH` and `https://lichess.org/abcdEFGH/black` → lichessGame `abcdEFGH`
    - `https://www.chess.com/game/live/123456` → chesscomGame `123456`
    - text starting with `[Event` or `1.` → pgn
    - empty → empty
  - `chesscom.listGames` with the current month empty → it returns the previous month's games newest first.
  - A Chess960 game → `variant:'chess960'`.
  - An abandoned game with no moves → `hasMoves:false`.
  - A 404 → `DataError('not_found')`, and a 429 with `Retry-After: 30` → `retryAfter:30`.
  - The Lichess NDJSON fixture → parsed summaries with `next` set to the oldest `createdAt − 1`.
- [ ] **Step 2–4:** FAIL → implement → PASS. Commit `feat(core): chess.com and lichess clients`.

> **Risk note (spec):** Chess.com game links carry no username. `detect` returns `chesscomGame`. The load page then asks for the player's username and calls `findGame`. There are no unofficial endpoints.

### Task 9: Coach explanations

**Files:** Create `src/core/coach/motifs.ts`, `src/core/coach/explain.ts`; Test `src/core/coach/explain.test.ts`, `src/core/coach/golden.slow.test.ts`. Modify `src/core/report/analyse.ts` to call `explain`.

**Interfaces:** Produces
```ts
type Motif = { kind: 'checkmate' } | { kind: 'mateIn'; n: number; line: string[] /* san */ }
  | { kind: 'onlyLegal' } | { kind: 'sacrifice'; piece: Role; square: string }
  | { kind: 'defends'; piece: Role; square: string } | { kind: 'pin'; pinned: Role; pinnedSq: string; behind: Role; behindSq: string }
  | { kind: 'develops' } | { kind: 'losesMaterial'; piece: Role; square: string; by: string /* san */ }
detectMotifs(ctx: MoveContext, graded: Graded): Motif[]   // ordered by priority
explain(ctx: MoveContext, graded: Graded, bestSan: string): string
```
The sentence shape is grade phrase + one primary motif + the alternative when the move isn't best (see the spec's "Coach explanations"). Each grade has 2–3 phrase variants, picked deterministically by `ply % n`. **Hard rule:** `losesMaterial` is only emitted when `winLoss ≥ 5` and playing out the `after` PV for 4 plies leaves the mover down material compared with the best line. `sacrifice` and `losesMaterial` never both appear.

- [ ] **Step 1: Failing tests:**
  - Mate move → `…delivering checkmate.`
  - A forced mate → contains `mate in 2 —` followed by the SAN line.
  - A single legal move → `The only legal move in the position.`
  - A pin → contains `tying down the knight on f3 to the queen on d1`.
  - A hanging-piece blunder → contains `lets the opponent win the bishop on` and `was better`.
  - The same text for the same input (deterministic).
  - **Golden slow test** (node engine at depth 14):
    - Opera `15.Bxd7+` → contains `sacrific`, and doesn't contain `lets the opponent win` or `Mistake`.
    - Opera `10.Nxb5` → starts with a brilliant phrase.
    - Immortal and Evergreen → no explanation contradicts its grade (losesMaterial only on inaccuracy, mistake, blunder or miss).
- [ ] **Step 2–4:** FAIL → implement → PASS (`npm test` and `npm run test:slow`). Commit `feat(core): coach explanations`.

### Task 10: Review store and URL sync

**Files:** Create `src/state/review.ts`, `src/state/url.ts`; Test `src/state/review.test.ts`, `src/state/url.test.ts`.

**Interfaces:** Consumes Tasks 3, 4, 7. Produces
```ts
interface ReviewState { source: { kind: 'lichess'|'chesscom'|'pgn'; key: string } | null; tree: GameTree | null;
  cursor: NodeId; report: GameReport | null; progress: { done: number; total: number } | null;
  live: EngineLine[] /* for cursor */; orientation: 'white'|'black'; showTopMoves: boolean;
  settings: { depth: number; sound: boolean; boardTheme: string; pieceSet: string } }
actions: load(tree, source), go(id), back(), forward(), next sibling/prev sibling, start(), end(),
  play(uci) /* addMove + go */, deleteLine(id), backToGame(), nextKeyMoment(), prevKeyMoment(),
  flip(), toggleTopMoves(), setSetting(k,v), startAnalysis(), stopAnalysis(), reset()
shareUrl(state): string
cursorFromUrl(tree, search: string): NodeId   // ?line=e2e4,e7e5,...
```
Key moments are mainline plies graded brilliant, great, inaccuracy, mistake, blunder or miss. `nextKeyMoment` jumps to the next one after the cursor's mainline ply, wrapping off. Live analysis of the cursor reuses the report's lines when available, and otherwise asks the engine. Live analysis pauses while the full report runs, and the report's cached lines serve analysed plies. `url.ts` writes `?line=` with `history.replaceState` on cursor change and never pushes. Settings persist to localStorage (try/catch).

- [ ] **Step 1: Failing tests:**
  - After `load`, the cursor is the root. `forward` ×3 then `back` → ply 2.
  - `play` a new move mid-game → the cursor is in the side line and the mainline is unchanged. `forward` at the side line's end is a no-op. `backToGame` → returns to the branch point on the mainline.
  - `nextKeyMoment` skips non-key plies.
  - `deleteLine` while the cursor is inside that line → the cursor moves to the branch point.
  - `cursorFromUrl` with an invalid line → root.
  - `shareUrl` for a PGN source contains `#` with lz-string data that decodes to the PGN.
  - A spy on `history.pushState` is never called during navigation.
- [ ] **Step 2–4:** FAIL → implement → PASS. Commit `feat(state): review store with url sync`.

### Task 11: Art direction, DESIGN.md, mockups — OWNER GATE

**Files:** Create `DESIGN.md`, `src/ui/tokens.css`, `docs/mockups/*.html`.

- [ ] **Step 0: Reference survey (owner's list).**
  - **Pattern galleries:** layers.to, 60fps.design, saaspo.com, screenlane.com, mobbin.com, insposite.com, amicro.dev, designeer.xyz, inspora.design. For each of our screens (load, list, review, report, settings, failure states, mobile sheet), collect 2–3 strong references. Note the specific element taken from each (input pattern, list row density, tab/sheet behaviour, motion), with a link, in `docs/design-references.md`. Mobbin needs the owner's sign-in in the browser pane, so ask, and skip it if they decline.
  - **Component sources:** 21st.dev, magicui.design and uiverse.io are MIT, so code may be adapted with the notice kept. 21st.dev components are per author, so check each one's licence. **reactbits.dev is MIT + Commons Clause, which conflicts with our GPL-3.0 repo, so it's inspiration only: re-implement, never copy.**
  - Pick restraint over effects: motion and flourish only where they help study (move transitions, grade reveal, eval changes). No decorative backgrounds.
- [ ] **Step 1:** Run the `impeccable` skill: art direction for Chessplain (a calm, focused study tool, dark and light), then write a DESIGN.md token system: colour, type scale, spacing, radii, motion, grade colours and icons (10 grades, distinct by shape as well as colour), eval bar and graph styling, and board themes (at least 6, all free).
- [ ] **Step 2:** Make static HTML mockups (desktop and 375px mobile) for Load, Game list, Review (Review, Report and Settings tabs), and the failure states. Publish them as an Artifact for the owner.
- [ ] **Step 3: STOP.** Get the owner's approval or changes. Record the approved version in DESIGN.md. Commit `docs: art direction, design system, mockups`.

### Task 12: App shell, Load page, Game list page

**Files:** Create `src/ui/app/{Router,Shell}.tsx`, `src/ui/load/LoadPage.tsx`, `src/ui/games/{GameListPage,GameRow,Filters}.tsx`, `src/ui/feedback/{ErrorState,Empty}.tsx`; components per DESIGN.md. Test: `e2e/load-and-list.spec.ts` (Playwright with `page.route` fixtures from Task 8).

**Interfaces:** Consumes `detect`, `chesscom.*`, `lichess.*`, `parsePgn`, store `load`.

- [ ] **Step 1: Failing e2e:**
  - Type a username and switch to Lichess → URL `/lichess/<name>`, and rows render.
  - Paste the Opera PGN → URL starts `/review/pgn#`.
  - Paste a lichess URL → `/review/lichess/<id>`.
  - Unknown user → the not-found state with a retry/edit action.
  - 429 → a rate-limited state with a countdown.
  - Recent usernames appear as chips after a visit.
  - Filters (time class, result) narrow the rows. Scrolling to the bottom loads the next month.
  - Chess960 rows show as unsupported and can't be opened. Rows with no moves are disabled.
  - Open a game, then press browser Back → the list shows with the same filters and scroll position (`expect(scrollY)` within 4px).
- [ ] **Step 2–4:** FAIL → implement to DESIGN.md → PASS. Commit `feat(ui): load and game list`.

### Task 13: Review page

**Files:** Create `src/ui/review/{ReviewPage,BoardView,EvalBar,CoachLine,MoveList,EvalGraph,Controls,ReportTab,SettingsTab,TopMoves,PromotionPicker}.tsx`, `src/ui/review/useKeys.ts`, `src/ui/review/sound.ts`. Test: `e2e/review.spec.ts`.

**Interfaces:** Consumes the store (Task 10), `GameReport`, chessground (`chessground/assets/chessground.base.css` plus theme CSS from tokens), `chessops/compat` `chessgroundDests`.

The board renders immediately, and `startAnalysis` runs on mount (when the report is cached it's instant). Best-move arrow for the cursor via chessground `drawable.autoShapes`. The eval graph is a hand-built SVG of `report.evals`; clicking it calls `go` to that ply. The tabs Review, Report and Settings live in the sidebar on desktop and in a bottom sheet with tabs on mobile, with controls in the bottom thumb zone. Keys: ←/→, ↑/↓ for siblings, Home/End, `f` to flip, `n` and `p` for key moments. Unmounting calls `stopAnalysis`.

- [ ] **Step 1: Failing e2e** (real engine, Opera PGN, depth set low via settings for speed):
  - The board is visible before analysis completes, and the progress indicator advances.
  - ArrowRight ×5 → the move list highlights ply 5 and the board FEN matches. ArrowLeft returns. The same works with the on-screen buttons. Clicking a move jumps.
  - Drag a different move at ply 6 → a side line appears and the mainline is unchanged. ArrowLeft and ArrowRight walk the side line. "Back to game" returns. Delete removes it.
  - Promotion drag → the picker appears, and choosing a knight records `=N`.
  - Reload while in a side line → the same position and the side line are still present.
  - When the report completes: the Report tab shows accuracy and game rating for both sides (the real rating sits beside the estimate when the game has one) and the grade-count table, the coach line text for `15.Bxd7+` contains `sacrific`, and `n` jumps to the first key moment.
  - Clicking the eval graph jumps.
  - Share report copies a URL that reopens on the same position.
  - Navigating with Back mid-analysis leaves the page with one Back press, and no console errors appear.
  - At a 375px viewport there's no horizontal scroll, and the controls are within the bottom 120px.
- [ ] **Step 2–4:** FAIL → implement to DESIGN.md → PASS. Commit `feat(ui): review page`.

### Task 14: Deploy readiness and whole-flow check

**Files:** Modify `AGENTS.md`, `README.md` (create). Test `e2e/end-to-end.spec.ts`.

- [ ] **Step 1: Failing e2e** run against `vite preview` (production build, COOP/COEP headers on). The full journey is username → list → review → Back → another game → Back → home, all through history alone. `crossOriginIsolated` is true and the engine flavor is `lite`.
- [ ] **Step 2:** Fix whatever it surfaces. Run `npm test`, `npm run test:slow` and `npm run e2e` → all PASS. `npm run build` → bundle with no warnings above 500 kB except the engine.
- [ ] **Step 3:** README: what the site is, local dev, Cloudflare Pages settings (build `npm run build`, output `dist`), and licence and credits (Stockfish, stockfish.js, chessground, chessops, WintrChess, lichess chess-openings). Commit `chore: deploy readiness`.
