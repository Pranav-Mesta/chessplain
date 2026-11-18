/**
 * Move and capture sounds: Lichess's standard set (lichess-org/lila, public/sound/standard,
 * AGPLv3+), served from /sound. Each file is fetched and decoded once, on the first play.
 * Silently does nothing where audio is unavailable or not yet unlocked by a user gesture.
 */

type Kind = 'move' | 'capture'

const FILES: Record<Kind, string> = { move: '/sound/move.mp3', capture: '/sound/capture.mp3' }

let ctx: AudioContext | null = null
const buffers = new Map<Kind, Promise<AudioBuffer | null>>()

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

function load(c: AudioContext, kind: Kind): Promise<AudioBuffer | null> {
  let p = buffers.get(kind)
  if (!p) {
    p = fetch(FILES[kind])
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((data) => c.decodeAudioData(data))
      .catch(() => {
        buffers.delete(kind) // try again next time
        return null
      })
    buffers.set(kind, p)
  }
  return p
}

export function playSound(kind: Kind): void {
  const c = audio()
  if (!c) return
  if (c.state === 'suspended') void c.resume().catch(() => {})
  if (c.state === 'closed') return
  // Warm the other file too, so the first capture is not late.
  void load(c, kind === 'move' ? 'capture' : 'move')
  void load(c, kind).then((buf) => {
    if (!buf) return
    try {
      const src = c.createBufferSource()
      src.buffer = buf
      const g = c.createGain()
      g.gain.value = 0.8
      src.connect(g).connect(c.destination)
      src.start()
    } catch {
      /* audio graph refused: stay silent */
    }
  })
}
