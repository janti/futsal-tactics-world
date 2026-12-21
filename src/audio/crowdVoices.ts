/**
 * The crowd rendered as many voices (M8a): each voice is a pulse train at its own pitch through two
 * vowel formants, so the sum sounds like people instead of filtered noise. Pure: rendered once into
 * stereo sample arrays (at a low sample rate: voices have little above 4 kHz) and played from buffers.
 */

/** A small seeded generator: the same crowd every time (no Math.random needed). */
function rng(seed: number): () => number {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return (s >>> 0) / 0x100000000
  }
}

/** Vowel formants F1, F2 (Hz): a, e, i, o, u and the neutral schwa. */
const VOWELS: readonly (readonly [number, number])[] = [
  [800, 1200],
  [500, 1800],
  [320, 2300],
  [480, 850],
  [330, 750],
  [550, 1500],
]

/** A two-pole resonator (one formant). */
class Resonator {
  private y1 = 0
  private y2 = 0
  private a1 = 0
  private a2 = 0
  private g = 0
  set(freq: number, bw: number, sr: number): void {
    const r = Math.exp((-Math.PI * bw) / sr)
    const w = (2 * Math.PI * freq) / sr
    this.a1 = 2 * r * Math.cos(w)
    this.a2 = -r * r
    // (Gain 1 at the formant itself, not at 0 Hz.)
    this.g = (1 - r) * Math.sqrt(1 - 2 * r * Math.cos(2 * w) + r * r)
  }
  step(x: number): number {
    const y = this.a1 * this.y1 + this.a2 * this.y2 + this.g * x
    this.y2 = this.y1
    this.y1 = y
    return y
  }
}

export interface VoiceShape {
  /** Pitch at time t (s) for a voice of base pitch f0. */
  pitch: (f0: number, t: number, voice: VoiceState) => number
  /** The voice's loudness at time t (s), 0..1, given its own random draw r (0..1). */
  level: (t: number, r: () => number, voice: VoiceState) => number
  /** Formants at time t: a vowel index or interpolated F1, F2. */
  vowel: (t: number, voice: VoiceState) => readonly [number, number]
}

/** Per-voice state the shapes may use (talking in syllables and phrases). */
export interface VoiceState {
  nextChange: number
  syllableStart: number
  syllableLength: number
  talking: boolean
  vowel: number
  /** The current syllable's pitch offset (intonation), as a factor around 1. */
  inflection: number
}

interface Options {
  seconds: number
  sampleRate: number
  voices: number
  pitch: [number, number]
  seed: number
  shape: VoiceShape
  /** Breathiness 0..1 (noise mixed into the source). */
  breath?: number
  /** How much of the voice is voiced (the pulse train), 0..1; the rest of the sound is the breath. */
  voicing?: number
}

/** Renders the voices into two channels, peak-normalised to 0.9. */
export function renderVoices(o: Options): [Float32Array, Float32Array] {
  const n = Math.round(o.seconds * o.sampleRate)
  const left = new Float32Array(n)
  const right = new Float32Array(n)
  const r = rng(o.seed)
  const breath = o.breath ?? 0.15
  const voicing = o.voicing ?? 1
  const CONTROL = 32 // samples between formant / level updates
  for (let v = 0; v < o.voices; v++) {
    const f0 = o.pitch[0] + r() * (o.pitch[1] - o.pitch[0])
    const pan = r()
    const gl = Math.cos((pan * Math.PI) / 2)
    const gr = Math.sin((pan * Math.PI) / 2)
    const f1 = new Resonator()
    const f2 = new Resonator()
    const state: VoiceState = {
      nextChange: r() * 0.5,
      syllableStart: 0,
      syllableLength: 0.2,
      talking: r() < 0.6,
      vowel: Math.floor(r() * VOWELS.length),
      inflection: 1,
    }
    const vibRate = 4 + r() * 3
    const vibDepth = 0.01 + r() * 0.02
    const loud = 0.6 + r() * 0.4
    // (Noise per sample against one pulse per period: scaled so breath stays under the voice.)
    const noiseAmp = breath * Math.sqrt(f0 / o.sampleRate)
    let phase = r()
    let pulse = 0
    let hp = 0
    let hpIn = 0
    let lvl = 0
    let lvlTarget = 0
    let pitchNow = f0
    // (Each speaker's own vocal tract: lower voices have lower formants.)
    const tract = 0.9 + 0.12 * ((f0 - o.pitch[0]) / Math.max(1, o.pitch[1] - o.pitch[0])) + 0.06 * (r() - 0.5)
    let fa = 0
    let fb = 0
    // Per-period jitter (pitch) and shimmer (loudness): a perfect pulse train is what sounds robotic.
    let jitter = 1
    let shimmer = 1
    let tilt = 0
    for (let i = 0; i < n; i++) {
      const t = i / o.sampleRate
      if (i % CONTROL === 0) {
        const [a, b] = o.shape.vowel(t, state)
        // (The formants glide from vowel to vowel instead of jumping.)
        if (fa === 0) {
          fa = a
          fb = b
        } else {
          fa += (a - fa) * 0.18
          fb += (b - fb) * 0.18
        }
        f1.set(fa * tract, 110, o.sampleRate)
        f2.set(fb * tract, 170, o.sampleRate)
        lvlTarget = o.shape.level(t, r, state) * loud
        pitchNow = o.shape.pitch(f0, t, state) * (1 + vibDepth * Math.sin(2 * Math.PI * vibRate * t + v))
      }
      // (Smoothed, so syllables start and end without clicks.)
      lvl += (lvlTarget - lvl) * 0.004
      phase += (pitchNow * jitter) / o.sampleRate
      // The glottal pulse's slope (a pulse then its undershoot): no DC, little rumble.
      let src = -pulse
      pulse = 0
      if (phase >= 1) {
        phase -= 1
        src += shimmer
        pulse = shimmer
        jitter = 1 + (r() - 0.5) * 0.045
        shimmer = 0.8 + r() * 0.4
      }
      // (A softer source: the buzz's top end rolled off, as in a real voice.)
      tilt += (src - tilt) * 0.55
      src = tilt * voicing + (r() * 2 - 1) * noiseAmp
      const raw = (f1.step(src) + f2.step(src) * 0.7) * lvl
      // (A gentle high-pass around 120 Hz takes the boom out.)
      hp = 0.97 * (hp + raw - hpIn)
      hpIn = raw
      const y = hp
      left[i]! += y * gl
      right[i]! += y * gr
    }
  }
  let peak = 0
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(left[i]!), Math.abs(right[i]!))
  const k = peak > 0 ? 0.9 / peak : 0
  for (let i = 0; i < n; i++) {
    left[i]! *= k
    right[i]! *= k
  }
  return [left, right]
}

/** Makes a buffer loop without a seam: the tail is faded into the head and cut off. */
export function loopable(ch: Float32Array, sampleRate: number, fade = 0.4): Float32Array {
  const f = Math.round(fade * sampleRate)
  const out = ch.slice(0, ch.length - f)
  for (let i = 0; i < f; i++) {
    const w = i / f
    out[i] = ch[i]! * w + ch[ch.length - f + i]! * (1 - w)
  }
  return out
}

/** Talking: syllables in phrases, each syllable a vowel. */
const talk: VoiceShape = {
  // Intonation: each syllable at its own height, falling a little as it is spoken.
  pitch: (f0, t, s) => {
    const p = Math.min(1, Math.max(0, (t - s.syllableStart) / s.syllableLength))
    return f0 * s.inflection * (1.04 - 0.08 * p) * (1 + 0.04 * Math.sin(t * 0.7 + f0))
  },
  vowel: (_t, s) => VOWELS[s.vowel]!,
  level: (t, r, s) => {
    if (t >= s.nextChange) {
      if (s.talking && r() < 0.15) {
        s.talking = false
        s.nextChange = t + 0.3 + r() * 1.2
      } else {
        s.talking = true
        s.syllableStart = t
        s.syllableLength = 0.08 + r() * r() * 0.35
        s.nextChange = t + s.syllableLength + r() * 0.08
        s.vowel = Math.floor(r() * VOWELS.length)
        s.inflection = 0.88 + r() * 0.24
      }
    }
    if (!s.talking) return 0
    const p = (t - s.syllableStart) / s.syllableLength
    return p < 0 || p > 1 ? 0 : Math.sin(Math.PI * p) * (0.5 + 0.5 * r())
  },
}

/**
 * A distant hall's walla under the voices: noise through two broad voice-band resonances, swelling and
 * ebbing slowly, so no single voice stands out.
 */
function addWalla(l: Float32Array, r: Float32Array, sampleRate: number, gain: number, seed: number): void {
  const rnd = rng(seed)
  for (const ch of [l, r]) {
    const a = new Resonator()
    const b = new Resonator()
    a.set(520, 500, sampleRate)
    b.set(1400, 900, sampleRate)
    const ph = rnd() * 6.28
    for (let i = 0; i < ch.length; i++) {
      const t = i / sampleRate
      const x = rnd() * 2 - 1
      const swell = 0.75 + 0.15 * Math.sin(t * 0.9 + ph) + 0.1 * Math.sin(t * 2.3 + ph * 2)
      ch[i]! += (a.step(x) + 0.6 * b.step(x)) * gain * swell
    }
  }
}

/** The hall's murmur: a loop of many people talking. */
export function renderMurmur(sampleRate: number): [Float32Array, Float32Array] {
  // Heard from across a hall, talk is mostly its syllables' rhythm and vowel colour: the voices are
  // mostly breath (a clear pitched buzz is what sounds synthetic), many of them, in a long loop.
  const [l, r] = renderVoices({
    seconds: 11,
    sampleRate,
    voices: 72,
    pitch: [95, 240],
    seed: 11,
    shape: talk,
    breath: 1.4,
    voicing: 0.35,
  })
  addWalla(l, r, sampleRate, 0.2, 13)
  normalise(l, r)
  return [loopable(l, sampleRate), loopable(r, sampleRate)]
}

/** The loudness of a goal's roar at `t` s: up at once, held, then only ever falling. */
function cheerLevel(t: number, seconds: number): number {
  if (t < 0.35) return smooth01(t / 0.35)
  if (t < 3) return 1
  return Math.max(0, 1 - (t - 3) / (seconds - 3)) ** 1.5
}

const smooth01 = (u: number): number => u * u * (3 - 2 * u)

/**
 * A goal: the hall erupts in one shout and keeps roaring, then dies away into applause. Everybody
 * shouts "yeah" over and over in his own time, on a steady roar of the whole hall. (Until 2026-12-21 the
 * "a" and the "e" voices swelled in turn to one common beat: a wah-wah about once a second.)
 */
export function renderCheer(sampleRate: number): [Float32Array, Float32Array] {
  const seconds = 8
  const [l, r] = renderVoices({
    seconds,
    sampleRate,
    voices: 90,
    pitch: [150, 460],
    seed: 23,
    breath: 0.7,
    voicing: 0.8,
    shape: {
      // Each shout jumps up and sinks as the breath runs out.
      pitch: (f0, t, s) => {
        const u = Math.min(1, Math.max(0, (t - s.syllableStart) / s.syllableLength))
        return f0 * s.inflection * (u < 0.15 ? 0.9 + 0.2 * (u / 0.15) : 1.1 - 0.2 * ((u - 0.15) / 0.85))
      },
      // "Ye-aah": from e to an open a.
      vowel: (t, s) => {
        const k = Math.min(1, Math.max(0, (t - s.syllableStart) / 0.2))
        return [500 + 320 * k, 1800 - 500 * k]
      },
      level: (t, rnd, s) => {
        if (t >= s.nextChange) {
          // (The first shout is everybody's, within half a second; then each in his own time.)
          s.syllableStart = t
          s.syllableLength = 0.8 + rnd() * 1.4
          s.nextChange = t + s.syllableLength + 0.05 + rnd() * 0.3
          s.inflection = 0.92 + rnd() * 0.22
          s.talking = true
        } else if (s.syllableStart === 0) return 0
        const u = t - s.syllableStart
        if (u > s.syllableLength) return 0
        const shout = Math.min(1, u / 0.1) * Math.min(1, (s.syllableLength - u) / 0.35)
        return shout * cheerLevel(t, seconds)
      },
    },
  })
  addRoar(l, r, sampleRate, 0.9, seconds, 31)
  addApplause(l, r, sampleRate, 0.3, seconds, 0.5, 29)
  // (Rounded peaks: a packed hall is dense and steady, not spiky.)
  normalise(l, r)
  for (const ch of [l, r]) for (let i = 0; i < ch.length; i++) ch[i] = Math.tanh(ch[i]! * 1.8)
  normalise(l, r)
  return [l, r]
}

/** The whole hall's roar under a goal's shouts: noise through the voice bands, as steady as `cheerLevel`. */
function addRoar(
  l: Float32Array,
  r: Float32Array,
  sampleRate: number,
  gain: number,
  seconds: number,
  seed: number,
): void {
  const rnd = rng(seed)
  // Matched to the voices' loudness, so `gain` is the roar's share against them.
  let voices = 0
  for (let i = 0; i < l.length; i++) voices += l[i]! * l[i]! + r[i]! * r[i]!
  let noise = 0
  const out: Float32Array[] = []
  for (let c = 0; c < 2; c++) {
    const bands = [new Resonator(), new Resonator(), new Resonator()]
    bands[0]!.set(750, 500, sampleRate)
    bands[1]!.set(1300, 700, sampleRate)
    bands[2]!.set(2500, 1400, sampleRate)
    const ch = new Float32Array(l.length)
    for (let i = 0; i < ch.length; i++) {
      const x = rnd() * 2 - 1
      const y = bands[0]!.step(x) + 0.9 * bands[1]!.step(x) + 0.5 * bands[2]!.step(x)
      ch[i] = y * cheerLevel(i / sampleRate, seconds)
      noise += ch[i]! * ch[i]!
    }
    out.push(ch)
  }
  const k = gain * Math.sqrt(voices / Math.max(1e-9, noise))
  for (let i = 0; i < l.length; i++) {
    l[i]! += out[0]![i]! * k
    r[i]! += out[1]![i]! * k
  }
}

/**
 * The crowd on the edge of its seats (an attack near a goal): a brighter, more voiced, faster babble
 * with calls on open vowels, looped and faded in over the murmur as the danger grows.
 */
export function renderTension(sampleRate: number): [Float32Array, Float32Array] {
  const [l, r] = renderVoices({
    seconds: 8,
    sampleRate,
    voices: 44,
    pitch: [140, 340],
    seed: 41,
    breath: 0.9,
    voicing: 0.65,
    shape: {
      ...talk,
      pitch: (f0, t, s) => talk.pitch(f0, t, s) * 1.08,
      vowel: (_t, s) => VOWELS[s.vowel % 3 === 2 ? 5 : s.vowel % 2]!,
      level: (t, r, s) => Math.min(1, talk.level(t, r, s) * 1.3),
    },
  })
  addWalla(l, r, sampleRate, 0.25, 43)
  normalise(l, r)
  return [loopable(l, sampleRate), loopable(r, sampleRate)]
}

/** A foul against the home side: a low, falling "boo" from the stands. */
export function renderBoo(sampleRate: number): [Float32Array, Float32Array] {
  return renderVoices({
    seconds: 2.2,
    sampleRate,
    voices: 40,
    pitch: [85, 210],
    seed: 53,
    breath: 0.5,
    shape: {
      pitch: (f0, t) => f0 * (1 - 0.1 * Math.min(1, t / 2)),
      vowel: () => [330, 720],
      level: (t, _r, s) => {
        const start = s.nextChange * 0.35
        if (t < start) return 0
        const u = t - start
        return u < 0.35 ? (u / 0.35) ** 2 : Math.max(0, 1 - (u - 0.35) / 1.5)
      },
    },
  })
}

/** A good save: a short burst of applause. */
export function renderApplause(sampleRate: number): [Float32Array, Float32Array] {
  const n = Math.round(2.4 * sampleRate)
  const l = new Float32Array(n)
  const r = new Float32Array(n)
  addApplause(l, r, sampleRate, 0, 2.4, 1, 61)
  normalise(l, r)
  return [l, r]
}

/** A near miss: a falling "ooh" from the whole hall. */
export function renderOoh(sampleRate: number): [Float32Array, Float32Array] {
  const seconds = 1.6
  return renderVoices({
    seconds,
    sampleRate,
    voices: 40,
    pitch: [150, 330],
    seed: 37,
    breath: 0.3,
    shape: {
      pitch: (f0, t) => f0 * (t < 0.3 ? 1 + 0.15 * (t / 0.3) : 1.15 - 0.3 * Math.min(1, (t - 0.3) / 1.2)),
      vowel: (t) => {
        const k = Math.min(1, t / 1.2)
        return [330 + 150 * k, 750 + 100 * k]
      },
      level: (t, _r, s) => {
        const start = s.nextChange * 0.4
        if (t < start) return 0
        const u = t - start
        return u < 0.3 ? (u / 0.3) ** 2 : Math.max(0, 1 - (u - 0.3) / 1.1)
      },
    },
  })
}

/** Many hands clapping: short bright noise clicks at random moments, fading out. */
function addApplause(
  l: Float32Array,
  r: Float32Array,
  sampleRate: number,
  from: number,
  to: number,
  gain: number,
  seed: number,
): void {
  const rnd = rng(seed)
  const claps = Math.round((to - from) * 260)
  const len = Math.round(0.012 * sampleRate)
  for (let c = 0; c < claps; c++) {
    const t = from + rnd() * (to - from)
    const fade = Math.max(0, 1 - (t - from) / (to - from))
    // (The applause builds up over half a second too.)
    const g = gain * Math.min(1, (t - from) / 0.6) * fade * (0.4 + 0.6 * rnd())
    const pan = rnd()
    const start = Math.round(t * sampleRate)
    let prev = 0
    for (let i = 0; i < len && start + i < l.length; i++) {
      // (A crude high-pass: a clap is bright.)
      const x = rnd() * 2 - 1
      const y = (x - prev) * 0.5
      prev = x
      const v = y * g * Math.exp(-i / (len * 0.3))
      l[start + i]! += v * (1 - pan)
      r[start + i]! += v * pan
    }
  }
}

function normalise(l: Float32Array, r: Float32Array): void {
  let peak = 0
  for (let i = 0; i < l.length; i++) peak = Math.max(peak, Math.abs(l[i]!), Math.abs(r[i]!))
  const k = peak > 0 ? 0.9 / peak : 0
  for (let i = 0; i < l.length; i++) {
    l[i]! *= k
    r[i]! *= k
  }
}
