# Chessplain design system

Status: **proposed, awaiting owner approval** (Task 11 gate). Once approved, record the approval date and any changes here before UI code starts.

Tokens live in `src/ui/tokens.css`. This file explains them. Mockups: `docs/mockups/index.html` (regenerate with `node docs/mockups/_src/build.mjs .`).

## Direction: the club hall

Chessplain looks like the place serious amateurs actually study: the club hall's roll-up vinyl board (tournament green and buff), white plastic Staunton pieces, and a scoresheet. It is a working tool, so the world lends only four things:

- **Palette.** Tournament green owns the shell (top bar, primary actions, focus, current move). Everything else is green-tinted neutral, never grey and never cream. Colour does jobs: grades, eval, state.
- **Type.** One workhorse grotesque, tabular figures everywhere, so notation and numbers sit in columns like a scoresheet.
- **Density.** Scoresheet density: 34px move rows, 52px game rows, tight groups, clear separation.
- **Signature move: the printed border is the instrument.** The board sits in a printed band like a roll-up board. The left band *is* the eval bar, the bottom band carries the files, the right band the ranks. Nothing floats next to the board; reading the eval means looking at the board's edge.

Refused: the category default (chess.com/lichess grey panels, glossy 3D buttons, celebration animations), decorative backgrounds, gradients, glass, upsell surfaces.

Theme choice: light and dark are both first-class. Light suits daytime study on a laptop; dark suits evening phone use right after a game. System preference by default, overridable in Settings.

## Copy

No taglines, helper text or eyebrow labels. Headings name the thing ("Review a game", "Recent players", "Continue"). Controls name their action ("Find games", "Copy report link", "Review moves 1–11"). Errors say what happened and offer the next action as a button, not a paragraph.

## Colour

Roles (light / dark):

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | #eef0ea | #0d1411 | page ground |
| `--surface` | #fbfcf9 | #131c18 | panels, inputs, sheet |
| `--surface-2` | #e4e8e0 | #1a2520 | hover, segmented track, zebra rows |
| `--surface-3` | #d9dfd5 | #223029 | switch off, drained tracks |
| `--line` / `--line-strong` | #d3d9cf / #b7c0b3 | #24322b / #34463d | hairlines / control borders |
| `--text` / `-2` / `-3` | #15211b / #46544c / #5f6c64 | #e7ebe1 / #a9b6ad / #8a978f | primary / secondary / tertiary (all ≥4.5:1 on bg) |
| `--accent` | #1d6b48 | #6fc495 | primary buttons, current move, tab indicator, graph cursor |
| `--accent-soft` | #d6e7dc | #1d3a2b | current-move fill |
| `--shell` | #173a2b | #0a110e | top bar |
| `--danger` | #b3362f | #f0776c | errors, lost games |
| `--warn` | #8a5a00 | #e9b949 | rate-limit countdown |

Selection, caret and focus ring use the accent family. Shadows are used only for the mobile sheet, popovers and the hovered list row.

## Type

Hanken Grotesk (variable, OFL-1.1), self-hosted with `@fontsource-variable/hanken-grotesk`; never loaded from Google at runtime (COEP `require-corp`). `font-feature-settings: "tnum"` globally.

| Token | Size | Use |
|---|---|---|
| `--text-xs` | 12 | coordinates, table headers, counts |
| `--text-sm` | 13 | secondary row text, segmented controls |
| `--text-md` | 14 | UI body, move list |
| `--text-lg` | 16 | coach line, inputs, grade label |
| `--text-xl` | 20 | result numerals, state headings |
| `--text-2xl` | 28 | page titles (username, "Review a game") |
| `--text-3xl` | 40 | mobile accuracy |
| `--text-4xl` | 56 | desktop accuracy |

Weights: 500 for labels, 600 for names and buttons, 700 for headings and figures. Display tracking −0.025em.

Notation: letters by default (`Bxd7+`); figurines as a setting, drawn from the active piece set rather than a symbol font.

## Spacing, radii, elevation

4px grid: 2, 4, 8, 12, 16, 20, 24, 32, 40, 56, 72. More space above a heading than below it.

Radii: 3 (glyph squares), 6 (buttons, inputs, rows), 10 (panels), 16 (sheet top corners), 4 (board band), pill (chips). The board squares themselves are square.

Elevation: flat surfaces with hairlines. `--shadow-1` for selected segments and the hovered row, `--shadow-2` for popovers, `--shadow-sheet` for the mobile sheet.

## Motion

Only where it helps study. All durations drop to 0 under `prefers-reduced-motion`.

| Moment | Duration | Easing | Notes |
|---|---|---|---|
| Piece moves between plies | 180ms | `--ease-move` | chessground animation; skipped when jumping more than one ply |
| Grade reveal (coach line, move list) | 220ms | `--ease-out` | glyph scales 0.6 to 1 and fades in once, when the grade arrives from the engine; never on revisits |
| Eval bar and graph cursor | 320ms | `--ease-out` | bar height tweens; graph cursor slides |
| Sheet detent change | 360ms | `--ease-sheet` | follows the finger while dragging |
| Hover / press | 80ms | — | colour only |

No entrance animations on pages, no confetti, no count-up on accuracy.

## Grades

Ten grades, each distinct by **silhouette** as well as colour, so they survive colour blindness and greyscale. Glyph ink is white on light theme fills, near-black on dark theme fills (dark fills are lighter for contrast).

| Grade | Shape | Mark | Light | Dark |
|---|---|---|---|---|
| Brilliant | diamond | !! | #128a86 | #1fb3ad |
| Great | circle | ! | #2f6fc4 | #4f8fe6 |
| Best | five-point star | — | #3d8a2c | #5aae45 |
| Excellent | hexagon | chevron up | #6f9a2a | #93b93c |
| Good | ring (hollow circle) | check | #6d7d70 | #8a998d |
| Book | bookmark | — | #8a6a45 | #a8845a |
| Inaccuracy | triangle, point up | ?! | #a67b00 | #d8a514 |
| Mistake | rounded square | ? | #d0661c | #e97d2e |
| Blunder | octagon | ?? | #c43a33 | #e5544b |
| Miss | triangle, point down | × | #b23d78 | #d0569a |

Glyphs are SVG (20px grid), shown at 13 (graph), 16 (move list), 18 (tables), 22–26 (coach line). The grade name is always available as `aria-label`.

## Eval bar and graph

- **Bar:** lives in the board's left band (inset 22% each side). White's share fills from the bottom in `--eval-white`; the rest is `--eval-black`. Height = win% (Lichess formula), not raw centipawns, so ±3 and ±8 don't look equally decisive. The numeric eval is printed in the band (desktop, 11px) and in the coach chip (all sizes). Flips with the board.
- **Graph:** SVG, win% on y, ply on x. White area `--graph-white` over `--graph-black`, 1.5px line, dashed 50% midline, accent cursor with a dot at the current ply. Key moments (brilliant, great, inaccuracy, mistake, blunder, miss) are pinned on the line as 13px glyphs. Click or drag anywhere to jump. Heights: 84 (desktop panel), 72 (report), 44 (mobile sheet).
- Eval chips (`+7.4`) use the eval colours: white chip when White is better, black chip when Black is.

## Board themes

All six are our own flat colours (no images, nothing to license). Each defines light square, dark square, band and coordinate colour.

| Theme | Light | Dark | Band |
|---|---|---|---|
| Club (default) | #e8e4cf | #5e8566 | #263d2e |
| Walnut | #ecd7b4 | #a9784e | #4f3523 |
| Slate | #dde3ea | #778ba1 | #333f4d |
| Ink (high contrast) | #f5f5f1 | #a3a39c | #1b1b19 |
| Coral | #f3e4dc | #c47d6a | #5e3127 |
| Night | #8e98ab | #4b5468 | #1d212a |

Last move: translucent yellow overlay. Check: radial red under the king. Arrows: green for the best move, blue for the second line.

Piece sets: **cburnett** (default; Colin M.L. Burnett, GPLv2+, shipped in chessground), **merida** (GPLv2+), **maestro** (CC BY-SA 4.0, one-way compatible with GPLv3). Verify each set's licence file when importing. Avoid sets marked NC.

## Components

| Component | Notes |
|---|---|
| Top bar | 52px, `--shell`. Wordmark (home), then context: breadcrumb back to the game list, or the game title. Actions right: flip, sound, copy link, theme. |
| Smart input | 60px (56 mobile). Search icon, value, inline Chess.com / Lichess segmented control (under the field on mobile). Grows into a PGN box when a PGN is pasted. |
| Segmented control | Track `--surface-2`, selected segment `--surface` + shadow-1. Used for site, filters, depth, theme, mobile tabs. |
| Tabs | Desktop panel: text tabs with a 2px accent underline. Mobile: segmented control at the top of the sheet. |
| Chip | 32px pill; recent players. |
| Game row | 52px desktop grid (result numeral, opponent + rating, your rating, opening, time, moves, date, chevron); 2-line 64px on mobile. Results print as 1 / 0 / ½ in accent / danger / secondary. Months are sticky headers. |
| Coach block | Grade glyph, grade name in grade colour, move, eval chip; one sentence below at 16px. |
| Scoresheet | Numbered rows, White and Black columns, zebra fill, grade glyph right-aligned in each cell. Current move: accent-soft fill + 1.5px accent ring. |
| Top moves | Switch; up to 3 lines, each an eval chip + bold first move + continuation. |
| Controls | Desktop: start, prev, next, end, then "Next key moment" at the right of the panel foot. Mobile: the same in a 64px thumb bar, Next as the primary green button. |
| Report | Two accuracy columns (number, "Accuracy", game rating), eval graph, grade table White vs Black (zeros dimmed), Copy report link + Share. |
| Settings | Grouped rows (Engine, Board, Display) with segmented controls, board swatches, piece sets, switches. |
| State block | Heading, one line, optional draining progress line, action buttons. Used for rate limits and empty results. |
| Inline error | Danger-coloured icon + one line under the field; recovery actions as buttons below. |

## Layout

**Desktop (≥1024):** board column (player strip, bordered board, player strip) and a 432px panel side by side, centred, 32px gap. The panel holds tabs; its foot always holds the move controls, so Report and Settings never strand the user without navigation. Keyboard: ←/→, ↑/↓ (lines), Home/End.

**Mobile (<768):** top bar with back, title, flip, overflow. Board full width (12px band). The panel becomes a bottom sheet with three detents: peek (coach line + move strip + mini graph), half, full (Report and Settings open at full, board still peeking above). The **thumb bar stays pinned at the bottom of every detent** with prev/next as the largest targets (48px, Next filled). Swiping the board left/right also steps moves.

**Tablet (768–1023):** board on top, panel below as a normal scrolling region (no sheet).

## Failure states

Each says what happened and offers the next step:

- User not found: inline error under the field; buttons to search the other site and, when one exists, the closest recent player.
- No games: state block with the filters still visible and "Clear filters".
- Rate limited: keep what loaded; state block with countdown, a draining line and "Retry now".
- Bad PGN: highlight the offending token in place; "Review moves 1–N" for the legal part, "Edit PGN".
- Private / unavailable game, engine failed: state block in the panel; the engine case falls back to the single-threaded build automatically and only reports if that also fails.
