/**
 * The game's one Web Audio context and its master volume (the settings' sound volume). Every sound goes
 * through `output()`, so the volume and mute apply to all of them. Silent where audio is unavailable
 * (tests, old browsers): callers get null and play nothing.
 */
let ctx: AudioContext | null = null
let master: GainNode | null = null
let volume = 0.8

export function audioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  ctx ??= new Ctor()
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

/** Where the sounds go: the master volume in front of the speakers (null: no audio). */
export function output(): GainNode | null {
  const ac = audioContext()
  if (!ac) return null
  if (!master) {
    master = ac.createGain()
    master.gain.value = volume
    master.connect(ac.destination)
  }
  return master
}

/** The master volume 0..1 (0: muted). */
export function setVolume(v: number): void {
  volume = Math.min(1, Math.max(0, v))
  if (master && ctx) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.02)
}

export function getVolume(): number {
  return volume
}

/**
 * Wakes the audio up ahead of time (at the start of a match and on the first key or click): browsers
 * start audio only after the player has done something, and a sound should play on its very tick.
 */
export function primeAudio(): void {
  if (typeof window === 'undefined') return
  audioContext()
  const wake = (): void => {
    audioContext()
    window.removeEventListener('keydown', wake)
    window.removeEventListener('pointerdown', wake)
  }
  window.addEventListener('keydown', wake)
  window.addEventListener('pointerdown', wake)
}
