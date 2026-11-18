import { MIN_DEPTH } from '../../core/report/analyse'
import { setTheme, useTheme, type ThemeChoice } from '../app/theme'
import { Shell } from '../app/Shell'
import { Icon } from '../icons/Icon'
import { playSound } from '../review/sound'
import { review, useReview } from '../review/useReview'
import { BOARD_THEMES, boardTheme } from './boards'
import './settings.css'

export const DEPTH_MIN = MIN_DEPTH
export const DEPTH_MAX = 20

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1)

/** Reviews opened afterwards analyse at this depth; a finished review at another depth is rerun. */
function Depth() {
  const depth = useReview((s) => s.settings.depth)
  return (
    <div className="depth">
      <input
        id="depth"
        type="range"
        min={DEPTH_MIN}
        max={DEPTH_MAX}
        step={1}
        value={depth}
        style={{ ['--fill' as string]: `${((depth - DEPTH_MIN) / (DEPTH_MAX - DEPTH_MIN)) * 100}%` }}
        onChange={(e) => review.getState().setSetting('depth', Number(e.target.value))}
      />
      <output htmlFor="depth">{depth}</output>
    </div>
  )
}

export function SettingsPage() {
  const settings = useReview((s) => s.settings)
  const [theme] = useTheme()
  const board = boardTheme(settings.boardTheme)
  const set = review.getState().setSetting

  return (
    <Shell docTitle="Settings">
      <div className="settings">
        <h1>Settings</h1>

        <section aria-labelledby="s-look">
          <h2 id="s-look">Appearance</h2>
          <div className="scard">
            <div className="srow">
              <span id="theme-lbl">Theme</span>
              <div className="seg" role="group" aria-labelledby="theme-lbl">
                {(['system', 'light', 'dark'] as ThemeChoice[]).map((t) => (
                  <button key={t} type="button" aria-pressed={theme === t} onClick={() => setTheme(t)}>
                    {cap(t)}
                  </button>
                ))}
              </div>
            </div>
            <div className="srow srow-stack">
              <span id="board-lbl">Board</span>
              <div className="boards" role="radiogroup" aria-labelledby="board-lbl">
                {BOARD_THEMES.map((b) => (
                  <button
                    key={b}
                    type="button"
                    className="board-opt"
                    data-board={b}
                    role="radio"
                    aria-checked={board === b}
                    onClick={() => set('boardTheme', b)}
                  >
                    <span className="mini" aria-hidden="true">
                      {Array.from({ length: 16 }, (_, i) => (
                        <i key={i} />
                      ))}
                    </span>
                    {cap(b)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="s-sound">
          <h2 id="s-sound">Sound</h2>
          <div className="scard">
            <div className="srow">
              <span id="sound-lbl">Move sounds</span>
              <button
                type="button"
                className="sw"
                role="switch"
                aria-checked={settings.sound}
                aria-labelledby="sound-lbl"
                onClick={() => set('sound', !settings.sound)}
              />
            </div>
            <div className="srow">
              <span id="preview-lbl">Preview</span>
              <div className="previews" role="group" aria-labelledby="preview-lbl">
                <button type="button" className="btn btn-sm" onClick={() => playSound('move')}>
                  <Icon name="play" size={16} /> Move
                </button>
                <button type="button" className="btn btn-sm" onClick={() => playSound('capture')}>
                  <Icon name="play" size={16} /> Capture
                </button>
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="s-engine">
          <h2 id="s-engine">Engine</h2>
          <div className="scard">
            <div className="srow">
              <label htmlFor="depth">Depth</label>
              <Depth />
            </div>
          </div>
        </section>
      </div>
    </Shell>
  )
}
