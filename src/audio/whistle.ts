/**
 * Referee's whistle, synthesised with Web Audio (a placeholder until the real sounds arrive): a
 * pea-whistle trill around 2.9 kHz with a little breath noise. End of a half: two blasts, the last
 * long; full time: three.
 */
let ctx: AudioContext | null = null

function context(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  ctx ??= new Ctor()
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

function blast(ac: AudioContext, start: number, length: number): void {
  const out = ac.createGain()
  out.gain.setValueAtTime(0, start)
  out.gain.linearRampToValueAtTime(0.12, start + 0.02)
  out.gain.setValueAtTime(0.12, start + length - 0.05)
  out.gain.linearRampToValueAtTime(0, start + length)
  out.connect(ac.destination)
  // The pea's trill: the pitch wobbles quickly.
  const tone = ac.createOscillator()
  tone.type = 'sine'
  tone.frequency.setValueAtTime(2900, start)
  const trill = ac.createOscillator()
  trill.frequency.setValueAtTime(32, start)
  const depth = ac.createGain()
  depth.gain.setValueAtTime(140, start)
  trill.connect(depth).connect(tone.frequency)
  tone.connect(out)
  // Breath: band-passed noise under the tone.
  const n = Math.ceil(ac.sampleRate * length)
  const buf = ac.createBuffer(1, n, ac.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < n; i++) data[i] = Math.random() * 2 - 1
  const noise = ac.createBufferSource()
  noise.buffer = buf
  const band = ac.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.setValueAtTime(3000, start)
  band.Q.setValueAtTime(3, start)
  const breath = ac.createGain()
  breath.gain.setValueAtTime(0.25, start)
  noise.connect(band).connect(breath).connect(out)
  for (const s of [tone, trill, noise]) {
    s.start(start)
    s.stop(start + length + 0.02)
  }
}

/** Whistle for the end of a half (`half`) or of the match (`full`). Silent where audio is unavailable. */
export function playWhistle(kind: 'half' | 'full'): void {
  const ac = context()
  if (!ac) return
  const blasts = kind === 'full' ? [0.28, 0.28, 1.0] : [0.3, 0.9]
  let t = ac.currentTime + 0.02
  for (const len of blasts) {
    blast(ac, t, len)
    t += len + 0.14
  }
}
