/**
 * Move and capture sounds, synthesised with WebAudio: a short wooden tick for
 * a move and a lower double knock for a capture. No audio files to ship or
 * license. Silently does nothing where audio is unavailable or not yet
 * unlocked by a user gesture.
 */

let ctx: AudioContext | null = null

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

/** One damped knock: a filtered noise burst plus a short sine body. */
function knock(c: AudioContext, at: number, freq: number, gain: number) {
  const len = Math.floor(c.sampleRate * 0.04)
  const buf = c.createBuffer(1, len, c.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4)
  const noise = c.createBufferSource()
  noise.buffer = buf
  const band = c.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = freq * 3
  band.Q.value = 1.2
  const ng = c.createGain()
  ng.gain.value = gain
  noise.connect(band).connect(ng).connect(c.destination)
  noise.start(at)

  const osc = c.createOscillator()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(freq, at)
  osc.frequency.exponentialRampToValueAtTime(freq * 0.6, at + 0.08)
  const og = c.createGain()
  og.gain.setValueAtTime(gain * 0.6, at)
  og.gain.exponentialRampToValueAtTime(0.0001, at + 0.09)
  osc.connect(og).connect(c.destination)
  osc.start(at)
  osc.stop(at + 0.1)
}

export function playSound(kind: 'move' | 'capture'): void {
  const c = audio()
  if (!c) return
  if (c.state === 'suspended') void c.resume().catch(() => {})
  if (c.state !== 'running' && c.state !== 'suspended') return
  try {
    const t = c.currentTime + 0.005
    if (kind === 'move') knock(c, t, 420, 0.35)
    else {
      knock(c, t, 300, 0.45)
      knock(c, t + 0.05, 260, 0.3)
    }
  } catch {
    /* audio graph refused: stay silent */
  }
}
