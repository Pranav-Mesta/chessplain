/**
 * Move and capture sounds: a wooden piece set down on a board, synthesised once into an
 * AudioBuffer (no audio files to ship or license).
 *
 * The model is modal: a contact click (about a millisecond of bright noise) excites a few
 * damped resonances. The piece rings high and short, the board answers with a soft low thud.
 * A capture is two strikes: the piece knocking the captured one, then landing. Each play nudges
 * pitch and level so a run of moves does not sound mechanical. Silently does nothing where
 * audio is unavailable or not yet unlocked by a user gesture.
 */

type Kind = 'move' | 'capture'
/** [frequency Hz, decay time constant s, amplitude] */
type Mode = [number, number, number]

let ctx: AudioContext | null = null
const buffers = new Map<Kind, AudioBuffer>()

function audio(): AudioContext | null {
  if (ctx) return ctx
  const AC = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AC) return null
  try {
    ctx = new AC()
  } catch {
    return null
  }
  return ctx
}

/** Boxwood on a vinyl-over-wood board: a hard piece ring over a short, damped board thud. */
const PIECE: Mode[] = [
  [1040, 0.026, 0.55],
  [1730, 0.018, 0.34],
  [2610, 0.011, 0.2],
  [3870, 0.006, 0.1],
]
const BOARD: Mode[] = [
  [168, 0.034, 0.5],
  [312, 0.022, 0.26],
  [590, 0.016, 0.16],
]

/** Adds one strike at `at` seconds into `out`. `pitch` scales every mode, `level` the whole strike. */
function strike(out: Float32Array, rate: number, at: number, modes: Mode[], pitch: number, level: number, click: number) {
  const start = Math.floor(at * rate)
  const len = Math.min(out.length - start, Math.floor(0.16 * rate))
  // Contact: a millisecond of noise, differentiated so it is bright rather than hissy.
  let prev = 0
  for (let i = 0; i < Math.floor(0.0012 * rate) && i < len; i++) {
    const n = Math.random() * 2 - 1
    out[start + i]! += (n - prev) * click * level * Math.exp(-i / (0.00035 * rate))
    prev = n
  }
  for (const [f, tau, amp] of modes) {
    const w = (2 * Math.PI * f * pitch * (0.985 + Math.random() * 0.03)) / rate
    const phase = Math.random() * Math.PI
    for (let i = 0; i < len; i++) {
      const t = i / rate
      // 0.6 ms attack so the resonances bloom out of the click instead of stepping in.
      const attack = Math.min(1, t / 0.0006)
      out[start + i]! += Math.sin(w * i + phase) * amp * level * attack * Math.exp(-t / tau)
    }
  }
}

function render(c: AudioContext, kind: Kind): AudioBuffer {
  const rate = c.sampleRate
  const buf = c.createBuffer(1, Math.floor(0.24 * rate), rate)
  const out = buf.getChannelData(0)
  if (kind === 'move') {
    strike(out, rate, 0, [...PIECE, ...BOARD], 1, 1, 0.5)
  } else {
    // The capturing piece knocks the captured one (higher, no board), then lands.
    strike(out, rate, 0, PIECE, 1.18, 0.75, 0.6)
    strike(out, rate, 0.052, [...PIECE, ...BOARD.map(([f, t, a]): Mode => [f, t * 1.2, a * 1.25])], 0.94, 1, 0.45)
  }
  // Gentle one-pole low-pass to take the edge off, then normalise.
  let y = 0
  let peak = 0
  for (let i = 0; i < out.length; i++) {
    y += 0.55 * (out[i]! - y)
    out[i] = y
    peak = Math.max(peak, Math.abs(y))
  }
  if (peak > 0) for (let i = 0; i < out.length; i++) out[i]! *= 0.9 / peak
  return buf
}

export function playSound(kind: Kind): void {
  const c = audio()
  if (!c) return
  if (c.state === 'suspended') void c.resume().catch(() => {})
  if (c.state !== 'running' && c.state !== 'suspended') return
  try {
    let buf = buffers.get(kind)
    if (!buf) {
      buf = render(c, kind)
      buffers.set(kind, buf)
    }
    const src = c.createBufferSource()
    src.buffer = buf
    src.playbackRate.value = 0.97 + Math.random() * 0.06
    const g = c.createGain()
    g.gain.value = 0.42 * (0.9 + Math.random() * 0.1)
    src.connect(g).connect(c.destination)
    src.start(c.currentTime + 0.003)
  } catch {
    /* audio graph refused: stay silent */
  }
}
