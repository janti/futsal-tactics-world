/**
 * The timekeeper's acoustic signal that ends a half or the match in futsal (a horn / siren from the
 * timekeepers' table, not the referee's whistle), synthesised with Web Audio as a placeholder until the
 * real sounds arrive: one long, loud horn of a few detuned sawtooth voices, slightly band-limited.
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

/**
 * Wakes the audio up ahead of time (at the start of a match and on the first key or click), so the siren
 * sounds on the very tick time runs out instead of after the browser has started its audio.
 */
export function primeEndSignal(): void {
  if (typeof window === 'undefined') return
  context()
  const wake = (): void => {
    context()
    window.removeEventListener('keydown', wake)
    window.removeEventListener('pointerdown', wake)
  }
  window.addEventListener('keydown', wake)
  window.addEventListener('pointerdown', wake)
}

/** Length of the signal (s). */
export const END_SIGNAL_LENGTH = 1.6

/** The end-of-time siren (the same for a half and for the match). Silent where audio is unavailable. */
export function playEndSignal(): void {
  const ac = context()
  if (!ac) return
  const start = ac.currentTime + 0.02
  const end = start + END_SIGNAL_LENGTH
  const out = ac.createGain()
  out.gain.setValueAtTime(0, start)
  out.gain.linearRampToValueAtTime(0.09, start + 0.04)
  out.gain.setValueAtTime(0.09, end - 0.12)
  out.gain.linearRampToValueAtTime(0, end)
  // A horn's body: low-passed, with a resonance around its formant.
  const tone = ac.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.setValueAtTime(2400, start)
  tone.Q.setValueAtTime(1.2, start)
  tone.connect(out).connect(ac.destination)
  for (const [f, g] of [
    [440, 0.5],
    [443, 0.5],
    [554, 0.35],
    [557, 0.35],
  ] as const) {
    const osc = ac.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(f, start)
    const v = ac.createGain()
    v.gain.setValueAtTime(g, start)
    osc.connect(v).connect(tone)
    osc.start(start)
    osc.stop(end + 0.02)
  }
}
