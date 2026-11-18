import { createElement, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Chessground } from 'chessground'
import type { Api } from 'chessground/api'
import type { Key, Piece, Role } from 'chessground/types'
import { INITIAL_FEN, parseFen } from 'chessops/fen'
import {
  EMPTY_PLACEMENT,
  castlingAvailable,
  editorFen,
  editorFromFen,
  setupProblem,
  type Castle,
  type EditorState,
} from '../../core/tree/setup'
import { Icon } from '../icons/Icon'
import './editor.css'

type Color = 'white' | 'black'
/** What a click on the board does: move pieces (drag), remove them, or put down a piece. */
type Tool = 'pointer' | 'trash' | `${Color} ${Role}`

const ROLES: Role[] = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn']
const NAMES: Record<Role, string> = { king: 'king', queen: 'queen', rook: 'rook', bishop: 'bishop', knight: 'knight', pawn: 'pawn' }
const FILES = 'abcdefgh'
const CASTLE_LABEL: Record<Castle, string> = { K: 'O-O', Q: 'O-O-O', k: 'O-O', q: 'O-O-O' }

const pieceOf = (tool: Tool): Piece | null => {
  if (tool === 'pointer' || tool === 'trash') return null
  const [color, role] = tool.split(' ') as [Color, Role]
  return { color, role }
}
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1)

function point(e: MouseEvent | TouchEvent): [number, number] | null {
  if ('touches' in e) {
    const t = e.touches[0] ?? e.changedTouches[0]
    return t ? [t.clientX, t.clientY] : null
  }
  return [e.clientX, e.clientY]
}

/**
 * Board editor: drag pieces around or off the board, drag new ones in from the trays, or pick a
 * tray piece (or the bin) and click squares. Side to move, castling and the FEN sit beside it.
 */
export function BoardEditor({
  fen,
  orientation: startOrientation,
  onDone,
  onCancel,
}: {
  fen: string
  orientation: Color
  onDone: (fen: string) => void
  onCancel: () => void
}) {
  const [state, setState] = useState<EditorState>(() => editorFromFen(fen))
  const [orientation, setOrientation] = useState<Color>(startOrientation)
  const [tool, setTool] = useState<Tool>('pointer')
  const [fenDraft, setFenDraft] = useState<string | null>(null)
  const host = useRef<HTMLDivElement>(null)
  const trays = useRef<HTMLDivElement>(null)
  const api = useRef<Api | null>(null)
  const toolRef = useRef(tool)
  useEffect(() => {
    toolRef.current = tool
  })

  const full = editorFen(state)
  const problem = setupProblem(full)
  const available = castlingAvailable(state.placement)

  const readBoard = () => {
    const a = api.current
    if (!a) return
    const placement = a.getFen()
    setState((s) => (s.placement === placement ? s : { ...s, placement }))
    setFenDraft(null)
  }
  const readRef = useRef(readBoard)
  useEffect(() => {
    readRef.current = readBoard
  })

  useLayoutEffect(() => {
    const el = host.current
    if (!el) return
    const a = Chessground(el, {
      fen: state.placement,
      orientation,
      coordinates: false,
      autoCastle: false,
      animation: { enabled: false },
      highlight: { lastMove: false, check: false },
      movable: { free: true, color: 'both', showDests: false },
      premovable: { enabled: false },
      draggable: { enabled: true, showGhost: true, deleteOnDropOff: true },
      selectable: { enabled: true },
      drawable: { enabled: false },
      events: { change: () => readRef.current() },
    })
    api.current = a

    // With a tray piece or the bin picked, a press on the board paints instead of dragging.
    const paint = (e: MouseEvent | TouchEvent) => {
      const t = toolRef.current
      if (t === 'pointer') return
      const at = point(e)
      const key = at && a.getKeyAtDomPos(at)
      if (!key) return
      e.preventDefault()
      e.stopPropagation()
      const piece = pieceOf(t)
      const here = a.state.pieces.get(key)
      const same = piece && here && here.role === piece.role && here.color === piece.color
      a.setPieces(new Map<Key, Piece | undefined>([[key, piece && !same ? piece : undefined]]))
      readRef.current()
    }
    el.addEventListener('mousedown', paint, { capture: true })
    el.addEventListener('touchstart', paint, { capture: true, passive: false })
    return () => {
      el.removeEventListener('mousedown', paint, { capture: true })
      el.removeEventListener('touchstart', paint, { capture: true })
      a.destroy()
      api.current = null
    }
    // The board is built once; state changes reach it through the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const a = api.current
    if (a && a.getFen() !== state.placement) a.set({ fen: state.placement })
  }, [state.placement])
  useEffect(() => {
    api.current?.set({ orientation })
  }, [orientation])

  // Tray pieces: press and drag one onto the board; a tap (no drag) picks it as the tool instead.
  useEffect(() => {
    const el = trays.current
    if (!el) return
    const down = (e: MouseEvent | TouchEvent) => {
      const btn = (e.target as Element).closest<HTMLElement>('[data-piece]')
      const a = api.current
      if (!btn || !a || ('button' in e && e.button !== 0)) return
      const [color, role] = btn.dataset.piece!.split(' ') as [Color, Role]
      a.dragNewPiece({ color, role }, e, true)
      if ('touches' in e) {
        e.preventDefault()
        const start = point(e)
        const end = (u: TouchEvent) => {
          const p = point(u)
          if (start && p && Math.hypot(p[0] - start[0], p[1] - start[1]) < 8) {
            const id = `${color} ${role}` as Tool
            setTool((t) => (t === id ? 'pointer' : id))
          }
        }
        document.addEventListener('touchend', end, { once: true })
      }
    }
    el.addEventListener('mousedown', down)
    el.addEventListener('touchstart', down, { passive: false })
    return () => {
      el.removeEventListener('mousedown', down)
      el.removeEventListener('touchstart', down)
    }
  }, [])

  const setPlacement = (placement: string) => {
    setState((s) => ({ ...s, placement }))
    setFenDraft(null)
  }
  /** Typing a FEN applies it as soon as it parses; the field keeps the text until it loses focus. */
  const onFen = (text: string) => {
    setFenDraft(text)
    if (parseFen(text.trim()).isOk) setState(editorFromFen(text))
  }
  const toggleCastle = (c: Castle) =>
    setState((s) => ({ ...s, castling: s.castling.includes(c) ? s.castling.filter((x) => x !== c) : [...s.castling, c] }))
  const pick = (t: Tool) => setTool((cur) => (cur === t && t !== 'pointer' ? 'pointer' : t))

  const tray = (color: Color) => (
    <div className="tray" role="toolbar" aria-label={`${cap(color)} pieces`}>
      <button
        type="button"
        className="tray-tool"
        aria-label="Move pieces"
        aria-pressed={tool === 'pointer'}
        title="Move pieces"
        onClick={() => pick('pointer')}
      >
        <Icon name="pointer" />
      </button>
      {ROLES.map((role) => {
        const id = `${color} ${role}` as Tool
        return (
          <button
            key={role}
            type="button"
            className="tray-piece cg-wrap"
            data-piece={id}
            aria-label={`${cap(color)} ${NAMES[role]}`}
            aria-pressed={tool === id}
            onClick={(e) => {
              // A mouse press already started a drag; the click that follows it picks the tool.
              e.preventDefault()
              pick(id)
            }}
          >
            {createElement('piece', { className: `${role} ${color}` })}
          </button>
        )
      })}
      <button
        type="button"
        className="tray-tool"
        aria-label="Remove pieces"
        aria-pressed={tool === 'trash'}
        title="Remove pieces"
        onClick={() => pick('trash')}
      >
        <Icon name="trash" />
      </button>
    </div>
  )

  const files = orientation === 'white' ? FILES : [...FILES].reverse().join('')
  const ranks = orientation === 'white' ? '87654321' : '12345678'
  const top: Color = orientation === 'white' ? 'black' : 'white'

  return (
    <div className="rv ed">
      <div className="rv-board ed-board" ref={trays}>
        {tray(top)}
        <div
          className="board"
          data-testid="editor-board"
          data-placement={state.placement}
          data-orientation={orientation}
          data-tool={tool}
          role="group"
          aria-label="Board"
        >
          <div className="band-eval ed-band" aria-hidden="true" />
          <div className="squares">
            <div ref={host} className="cg-host" />
          </div>
          <div className="band-ranks" aria-hidden="true">
            {[...ranks].map((r) => (
              <span key={r}>{r}</span>
            ))}
          </div>
          <div className="band-files" aria-hidden="true">
            {[...files].map((f) => (
              <span key={f}>{f}</span>
            ))}
          </div>
        </div>
        {tray(orientation)}
      </div>

      <section className="panel ed-panel" aria-labelledby="ed-h">
        <div className="ed-body">
          <h2 id="ed-h">Board editor</h2>
          <div className="ed-actions">
            <button type="button" className="btn btn-sm" onClick={() => setState(editorFromFen(INITIAL_FEN))}>
              Starting position
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setPlacement(EMPTY_PLACEMENT)}>
              Clear board
            </button>
            <button
              type="button"
              className="btn btn-sm ed-icon"
              aria-label="Flip board"
              title="Flip board"
              onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
            >
              <Icon name="flip" size={18} />
            </button>
          </div>

          <div className="ed-row">
            <span id="ed-turn">To move</span>
            <div className="seg" role="group" aria-labelledby="ed-turn">
              {(['white', 'black'] as Color[]).map((c) => (
                <button key={c} type="button" aria-pressed={state.turn === c} onClick={() => setState((s) => ({ ...s, turn: c }))}>
                  {cap(c)}
                </button>
              ))}
            </div>
          </div>

          <fieldset className="ed-castling">
            <legend>Castling</legend>
            {(['white', 'black'] as Color[]).map((c) => (
              <div key={c} className="ed-castle-row">
                <span>{cap(c)}</span>
                {(c === 'white' ? (['K', 'Q'] as Castle[]) : (['k', 'q'] as Castle[])).map((k) => (
                  <label key={k} className="ed-check" data-off={!available.has(k) || undefined}>
                    <input
                      type="checkbox"
                      checked={state.castling.includes(k) && available.has(k)}
                      disabled={!available.has(k)}
                      onChange={() => toggleCastle(k)}
                      aria-label={`${cap(c)} ${k.toLowerCase() === 'k' ? 'kingside' : 'queenside'} castling`}
                    />
                    {CASTLE_LABEL[k]}
                  </label>
                ))}
              </div>
            ))}
          </fieldset>

          <label className="ed-fen">
            <span>FEN</span>
            <input
              type="text"
              spellCheck={false}
              autoComplete="off"
              value={fenDraft ?? full}
              onChange={(e) => onFen(e.target.value)}
              onBlur={() => setFenDraft(null)}
              onFocus={(e) => e.currentTarget.select()}
            />
          </label>

          {problem && (
            <p className="ed-problem" role="alert">
              <Icon name="alert" size={16} /> {problem}
            </p>
          )}
        </div>
        <div className="ed-foot">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={!!problem} onClick={() => !problem && onDone(full)}>
            Analyse
          </button>
        </div>
      </section>
    </div>
  )
}
