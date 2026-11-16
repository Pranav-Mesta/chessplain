# Design references

Survey of the owner's galleries, 2026-11-16/17, for Task 11. Most galleries are JavaScript apps or block automated fetches, so many entries were found by title only. Each one names the element taken, not a look to copy. Items marked *(title only)* need a visual check by the owner.

Access: 60fps.design, pageflows.com (screenlane.com now redirects there), layers.to, designeer.xyz, inspora.design, insposite.com, magicui.design and reactbits.dev were readable. **saaspo.com** was blocked by the fetcher, **amicro.dev** returned 429, **uiverse.io** returned 403. **mobbin.com** needs the owner's sign-in and is pending.

## Licences

| Source | Licence | Use |
|---|---|---|
| magicui.design | MIT | code may be adapted; keep the notice |
| uiverse.io | MIT | code may be adapted; keep the notice |
| 21st.dev | per author | check each component's licence before adapting |
| reactbits.dev | MIT + Commons Clause | **inspiration only; never copy code** (conflicts with our GPL-3.0) |
| Galleries (60fps, pageflows, layers, …) | screenshots of others' products | inspiration only |

Nothing has been adapted yet. The mockups are original code.

## Load

| Reference | Element taken |
|---|---|
| [pageflows: Searching & Finding (web)](https://pageflows.com/web/flows/searching-finding/) | One field that accepts several kinds of query, with the result type resolved as you type; we resolve username / game link / PGN and switch the button label ("Find games" / "Review"). |
| [layers.to: CRM Search](https://layers.to/layers/cmwgx67p1000cn40k7ix1fcwi-crm-search) *(title only)* | Command-palette style input: large, single focus, scope switch inside the field; our inline Chess.com / Lichess segmented control. |
| [60fps: Input filter](https://60fps.design/shots/filter/input) | Inputs that change shape for their content; the field growing into a PGN box on paste. |

## Game list

| Reference | Element taken |
|---|---|
| [pageflows: Filtering & Sorting (web)](https://pageflows.com/web/flows/filtering-sorting/) | Filters as always-visible segmented controls above the list, result count at the right, filters survive Back. |
| [60fps: Apple Sports FIFA group stage timeline](https://60fps.design/shots/apple-sports-fifa-group-stage-timeline-interaction) | Sticky time-group headers (our month headers) over dense result rows. |
| [designeer: Agent inbox component](https://designeer.xyz/finds/flohoeller-2110693194384163100) *(title only)* | Inbox-density rows: one line per item on desktop, two on mobile, the primary name bold and metadata muted. |

## Review (board, coach line, move list, graph)

| Reference | Element taken |
|---|---|
| [60fps: Duolingo chess, play with player](https://60fps.design/shots/duolingo-chess-play-with-player-interaction) | Calm, single-message feedback next to the board after each move; our one-sentence coach line with one glyph, no modal. |
| [60fps: X stock graph](https://60fps.design/shots/x-stock-graph-interaction) | Scrubbing a line chart with a cursor that snaps to data points; our eval graph cursor and drag-to-jump. |
| [60fps: Harvee tab switch graph morph](https://60fps.design/shots/harvee-tab-switch-graph-morph-interaction) | The graph tweens rather than redraws when data changes; eval line updates as grades stream in. |

## Report tab

| Reference | Element taken |
|---|---|
| [60fps: Revolut number of transactions](https://60fps.design/shots/revolut-number-of-transactions-interaction) | Big tabular numeral with a quiet label beneath; accuracy 82 / 66. (We do **not** take the count-up.) |
| [designeer: Stacked bars by Lorenzo Cabra](https://designeer.xyz/finds/cabralorenzo-2111060860508483671) *(title only)* | Two-series comparison kept to one shared axis; White vs Black columns in the grade table. |
| [magicui: Number Ticker](https://magicui.design/docs/components/number-ticker) (MIT) | Candidate for the eval chip value change only, if motion tests well; not for accuracy. |

## Settings tab

| Reference | Element taken |
|---|---|
| [pageflows: Settings & Customizing (web)](https://pageflows.com/web/flows/settings-customizing/) | Grouped rows, label left and control right, changes apply instantly with no Save button. |
| [inspora: Day/night toggle](https://inspora.design/posts/day-night-toggle) *(title only)* | Theme as a three-way control (System / Light / Dark) rather than a toggle that hides "System". |
| [60fps: Sudoku sound effect slider](https://60fps.design/shots/sudoku-sound-effect-slider-interaction) | Previewing a setting as you change it; board and piece swatches show the real squares. |

## Failure states

| Reference | Element taken |
|---|---|
| [pageflows: Feedback & State Indicators (web)](https://pageflows.com/web/elements/feedback-state-indicators/) | Inline errors under the field that caused them, with the fix as a button. |
| [60fps: Fold spaces empty state](https://60fps.design/shots/fold-spaces-empty-state-animation) | Empty and error states that keep the page's frame (header, filters) and only replace the content region. |
| [60fps: Loading filter](https://60fps.design/shots/filter/loading) | A draining line instead of a spinner for a known wait; our rate-limit countdown. |

## Mobile sheet

| Reference | Element taken |
|---|---|
| [60fps: Plasma duo-style bottom sheet](https://60fps.design/shots/plasma-duo-style-bottom-sheet-open-interaction) | Sheet over persistent content with a grabber and detents; the board stays visible above. |
| [60fps: Recollect Pro bottom sheet to page](https://60fps.design/shots/recollect-pro-bottom-sheet-to-page-interaction) | Sheet expands into a full page (Report/Settings at full detent) without losing the controls. |
| [60fps: CRED Money bottom bar navigation](https://60fps.design/shots/cred-money-internal-navigation-bottom-bar-interaction) | Primary actions pinned in the bottom thumb zone; our prev/next bar stays put at every detent. |
| [pageflows: Bottom sheet (iOS)](https://pageflows.com/ios/elements/bottom-sheet/) | Platform sheet conventions: grabber, rounded top, drag-to-dismiss, scrim only at full detent. |

## Not used

- insposite.com lists other galleries and portfolios (Awwwards, Siteinspire, Emil Kowalski); nothing screen-specific.
- reactbits.dev categories (text animations, backgrounds) are decorative; nothing taken.
- magicui backgrounds, beams and shimmer buttons: decorative, refused by the art direction.
