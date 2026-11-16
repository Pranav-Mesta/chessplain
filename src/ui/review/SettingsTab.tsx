import { useCallback, useEffect, useRef, useState } from 'react'
import { MIN_DEPTH } from '../../core/report/analyse'
import { setTheme, useTheme, type ThemeChoice } from '../app/theme'
import { Switch } from './TopMoves'
import { review, useReview } from './useReview'

export const BOARD_THEMES = ['club', 'walnut', 'slate', 'ink', 'coral', 'night'] as const
export const boardTheme = (v: string) => ((BOARD_THEMES as readonly string[]).includes(v) ? v : 'club')

export const DEPTH_MIN = MIN_DEPTH
export const DEPTH_MAX = 20

/** Re-runs the report at a new depth once the slider settles; a pending change is applied on unmount. */
function useDepth(): [number, (v: number) => void] {
  const depth = useReview((s) => s.settings.depth)
  const [local, setLocal] = useState(depth)
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; value: number } | null>(null)
  useEffect(() => setLocal(depth), [depth])
  const apply = useCallback((v: number) => {
    const s = review.getState()
    if (s.settings.depth === v) return
    s.setSetting('depth', v)
    s.stopAnalysis()
    void s.startAnalysis()
  }, [])
  useEffect(
    () => () => {
      const p = pending.current
      if (!p) return
      clearTimeout(p.timer)
      pending.current = null
      apply(p.value)
    },
    [apply],
  )
  const set = (v: number) => {
    setLocal(v)
    if (pending.current) clearTimeout(pending.current.timer)
    const timer = setTimeout(() => {
      pending.current = null
      apply(v)
    }, 400)
    pending.current = { timer, value: v }
  }
  return [local, set]
}

/** Engine, board and display settings; every choice is saved by the store. */
export function SettingsTab() {
  const [depth, setDepth] = useDepth()
  const settings = useReview((s) => s.settings)
  const showTop = useReview((s) => s.showTopMoves)
  const [theme] = useTheme()
  const board = boardTheme(settings.boardTheme)
  const s = review.getState()

  return (
    <div className="set">
      <h3>Engine</h3>
      <div className="srow">
        <label htmlFor="depth">Depth</label>
        <div className="depth">
          <input
            id="depth"
            type="range"
            min={DEPTH_MIN}
            max={DEPTH_MAX}
            step={1}
            value={depth}
            style={{ ['--fill' as string]: `${((depth - DEPTH_MIN) / (DEPTH_MAX - DEPTH_MIN)) * 100}%` }}
            onChange={(e) => setDepth(Number(e.target.value))}
          />
          <output htmlFor="depth">{depth}</output>
        </div>
      </div>
      <div className="srow">
        <span id="top-lbl">Top moves</span>
        <Switch checked={showTop} label="Top moves" onChange={s.toggleTopMoves} />
      </div>

      <h3 id="board-h">Board</h3>
      <div className="themes" role="radiogroup" aria-labelledby="board-h">
        {BOARD_THEMES.map((b) => (
          <button
            key={b}
            type="button"
            className="theme"
            data-board={b}
            role="radio"
            aria-checked={board === b}
            onClick={() => s.setSetting('boardTheme', b)}
          >
            <span className="mini" aria-hidden="true">
              {Array.from({ length: 8 }, (_, i) => (
                <i key={i} />
              ))}
            </span>
            {b[0]!.toUpperCase() + b.slice(1)}
          </button>
        ))}
      </div>

      <h3>Display</h3>
      <div className="srow">
        <span id="theme-lbl">Theme</span>
        <div className="seg" role="group" aria-labelledby="theme-lbl">
          {(['system', 'light', 'dark'] as ThemeChoice[]).map((t) => (
            <button key={t} type="button" aria-pressed={theme === t} onClick={() => setTheme(t)}>
              {t[0]!.toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>
      </div>
      <div className="srow">
        <span>Sound</span>
        <Switch checked={settings.sound} label="Sound" onChange={() => s.setSetting('sound', !settings.sound)} />
      </div>
    </div>
  )
}
