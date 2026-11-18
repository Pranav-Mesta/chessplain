import { useEffect, useMemo, useRef, useState } from 'react'
import { INITIAL_FEN } from 'chessops/fen'
import { useNavigate } from 'react-router'
import { playableFen } from '../../core/tree/setup'
import { ROOT, emptyTree } from '../../core/tree/tree'
import type { Source } from '../../state/review'
import { cursorToSearch, fenFromSearch, goToLine, lineFromSearch, shareUrl, syncUrl, writeCursor } from '../../state/url'
import { Shell } from '../app/Shell'
import { Icon } from '../icons/Icon'
import { BoardEditor } from './BoardEditor'
import { BoardView } from './BoardView'
import { gameInfo } from './model'
import { Panel, PlayerStrip, copyText, useMoveSounds } from './ReviewPage'
import { boardTheme } from '../settings/boards'
import { useKeys } from './useKeys'
import { review, useReview } from './useReview'
import './review.css'

const SOURCE: Source = { kind: 'analysis', key: 'board' }

/**
 * The free board: play both sides from the starting position, or any position set up in the board
 * editor, with live engine lines. The position lives in ?fen= and the moves in ?line=, so a
 * refresh or a shared link lands on the same position, and opening the page afresh starts a
 * fresh board.
 */
export function AnalysisPage() {
  const [ready, setReady] = useState(false)
  const settings = useReview((s) => s.settings)
  const engine = useReview((s) => s.engineFlavor)
  const orientation = useReview((s) => s.orientation)
  const info = useMemo(() => gameInfo({}), [])
  const [toast, setToast] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const navigate = useNavigate()
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useKeys(review.getState(), undefined, !editing)
  useMoveSounds()

  useEffect(() => {
    let live = true
    let unsync: (() => void) | null = null
    void (async () => {
      const fen = fenFromSearch(window.location.search)
      await review.getState().load(emptyTree((fen && playableFen(fen)) ?? INITIAL_FEN), SOURCE)
      if (!live) return
      goToLine(review, lineFromSearch(window.location.search))
      writeCursor(review.getState(), window.history)
      unsync = syncUrl(review, window.history)
      setReady(true)
    })()
    return () => {
      live = false
      unsync?.()
      review.getState().reset()
      if (toastTimer.current) clearTimeout(toastTimer.current)
    }
  }, [])

  const onCopy = async () => {
    const ok = await copyText(shareUrl(review.getState(), window.location.origin))
    setToast(ok ? 'Link copied' : 'Couldn’t copy the link')
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 2200)
  }
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  /** Analyse the edited position: a fresh board (a new history entry, so Back returns here). */
  const analyse = (fen: string) => navigate({ pathname: '/', search: cursorToSearch(emptyTree(fen), ROOT, true) })
  const editFen = () => {
    const s = review.getState()
    return s.tree?.nodes[s.cursor]?.fen ?? INITIAL_FEN
  }

  const actions = editing ? null : (
    <>
      <button type="button" className="tb-btn" aria-label="Edit position" title="Edit position" onClick={() => setEditing(true)}>
        <Icon name="edit" />
      </button>
      <button type="button" className="tb-btn" aria-label="Flip board" onClick={() => review.getState().flip()}>
        <Icon name="flip" />
      </button>
      <button
        type="button"
        className="tb-btn only-d"
        aria-label={settings.sound ? 'Mute sounds' : 'Turn sounds on'}
        aria-pressed={settings.sound}
        onClick={() => review.getState().setSetting('sound', !settings.sound)}
      >
        <Icon name={settings.sound ? 'sound' : 'mute'} />
      </button>
      <button type="button" className="tb-btn only-d" aria-label="Copy link" onClick={() => void onCopy()}>
        <Icon name="link" />
      </button>
    </>
  )

  return (
    <Shell
      docTitle="Analysis"
      heading={<span className="tb-title">Analysis</span>}
      actions={actions}
      busy={!ready}
    >
      <h1 className="visually-hidden">{editing ? 'Board editor' : 'Analysis board'}</h1>
      {editing && (
        <div data-board={boardTheme(settings.boardTheme)}>
          <BoardEditor fen={editFen()} orientation={orientation} onDone={analyse} onCancel={() => setEditing(false)} />
        </div>
      )}
      <div hidden={editing} className="rv" data-board={boardTheme(settings.boardTheme)} data-engine={engine ?? undefined}>
        <div className="rv-board">
          <PlayerStrip color={orientation === 'white' ? 'black' : 'white'} info={info} />
          {ready ? (
            <BoardView />
          ) : (
            <div className="board board-skel" aria-hidden="true">
              <div className="band-eval" />
              <div className="squares">
                <div className="cg-host skel-squares" />
              </div>
            </div>
          )}
          <PlayerStrip color={orientation} info={info} />
        </div>
        {ready && (
          <Panel
            mode="analysis"
            info={info}
            onCopy={() => void onCopy()}
            onShare={
              canShare
                ? () => void navigator.share({ title: 'Analysis', url: shareUrl(review.getState(), window.location.origin) }).catch(() => {})
                : null
            }
          />
        )}
      </div>
      <div className={`toast${toast ? ' on' : ''}`} role="status" aria-live="polite">
        {toast && (
          <>
            <Icon name="check" size={18} /> {toast}
          </>
        )}
      </div>
    </Shell>
  )
}
