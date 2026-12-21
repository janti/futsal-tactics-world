import type { MatchEvent } from '../simulation/Events'
import { audioContext, output } from './audioContext'
import { renderApplause, renderBoo, renderCheer, renderMurmur, renderOoh, renderTension } from './crowdVoices'

/**
 * The match sounds (M8a), synthesised with Web Audio: no sound files, nothing to license. Ball kicks
 * and touches, the post, a save, the net, the referee's whistle and the crowd (a murmur, with an
 * excited layer swelling in as the ball nears a goal; a roar for a goal, louder for the home side; an
 * "ooh" for a near miss, applause for a save and a boo for a foul against the home side). Played from the match events,
 * never from the simulation itself, so the simulation stays deterministic and silent.
 */
export type SoundId =
  | 'kick'
  | 'touch'
  | 'bounce'
  | 'post'
  | 'boards'
  | 'catch'
  | 'parry'
  | 'tackle'
  | 'net'
  | 'whistle'
  | 'whistleLong'
  | 'cheer'
  | 'ooh'
  | 'boo'
  | 'applause'

export interface Cue {
  sound: SoundId
  /** Loudness 0..1. */
  gain: number
  /** Seconds after now (a hit the picture shows a little later than the simulation has it). */
  delay?: number
}

/**
 * The picture is drawn between the last two simulation ticks, so a contact is seen about one to two
 * ticks after the tick that has it: the post's ring waits as long (the user, 2026-12-12: it rang
 * before the ball reached the post).
 */
const POST_DELAY = 0.035

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))

/** A shot that goes out over the goal line within this many ticks is a near miss ("ooh"). */
const NEAR_MISS_TICKS = 90

/**
 * The sounds of one match event (pure: tested without audio). `crowd`: a match with spectators (not
 * the Tactical Lab's empty hall). `lastShotTick`: when the last shot was taken (a near miss). The home
 * side (team 0) has most of the hall behind it.
 */
export function cuesFor(e: MatchEvent, crowd: boolean, lastShotTick = -Infinity): Cue[] {
  switch (e.type) {
    case 'BallKicked':
      // A pass is about 6-18 m/s, a shot 18-30 m/s; a soft touch or a dribble barely sounds.
      return e.speed < 4
        ? [{ sound: 'touch', gain: 0.25 + e.speed * 0.05 }]
        : [{ sound: 'kick', gain: clamp01(0.3 + (e.speed - 4) / 26) }]
    case 'BallBounced':
      return e.speed > 2.5 ? [{ sound: 'bounce', gain: clamp01(e.speed / 12) }] : []
    case 'PostHit': {
      // (Quieter, the user 2026-12-12: was 0.4 + speed / 25.)
      const cues: Cue[] = [{ sound: 'post', gain: clamp01(0.22 + e.speed / 45), delay: POST_DELAY }]
      if (crowd && e.speed > 8) cues.push({ sound: 'ooh', gain: 0.8 })
      return cues
    }
    case 'WallHit':
      return e.speed > 3 ? [{ sound: 'boards', gain: clamp01(e.speed / 18) }] : []
    case 'Save': {
      const cues: Cue[] = [{ sound: e.caught ? 'catch' : 'parry', gain: 0.8 }]
      if (crowd) cues.push({ sound: 'ooh', gain: e.caught ? 0.45 : 0.7 }, { sound: 'applause', gain: 0.55 })
      return cues
    }
    case 'Tackle':
      return e.success ? [{ sound: 'tackle', gain: 0.6 }] : []
    case 'GoalScored':
      return [
        { sound: 'net', gain: 0.9 },
        { sound: 'whistleLong', gain: 0.8 },
        ...(crowd ? [{ sound: 'cheer' as const, gain: e.team === 0 ? 1 : 0.6 }] : []),
      ]
    case 'BallOut':
      return crowd &&
        (e.restart === 'goalClearance' || e.restart === 'corner') &&
        e.tick - lastShotTick <= NEAR_MISS_TICKS
        ? [{ sound: 'ooh', gain: 0.6 }]
        : []
    case 'Foul':
      // (The home fans boo the visitors' fouls, and grumble a little at their own side's.)
      return crowd
        ? [
            { sound: 'whistle', gain: 0.8 },
            { sound: 'boo', gain: e.team === 1 ? 0.8 : 0.3 },
          ]
        : [{ sound: 'whistle', gain: 0.8 }]
    case 'KeeperHoldTimeout':
    case 'KeeperBackPass':
    case 'RestartTimeout':
    case 'ClearanceRetaken':
      return [{ sound: 'whistle', gain: 0.8 }]
    default:
      return []
  }
}

/** The same sound again within this time (s) is dropped: a fast Lab run or a scramble is not a din. */
const MIN_GAP: Partial<Record<SoundId, number>> = {
  touch: 0.08,
  bounce: 0.08,
  kick: 0.05,
  ooh: 1.2,
  cheer: 2,
  boo: 2,
  applause: 2,
}
const lastPlayed: Partial<Record<SoundId, number>> = {}

let noiseBuffer: AudioBuffer | null = null
/** Two seconds of white noise, made once (deterministic, no Math.random needed). */
function noise(ac: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ac.sampleRate) return noiseBuffer
  const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate)
  const d = buf.getChannelData(0)
  let x = 0x2f6b1d
  for (let i = 0; i < d.length; i++) {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    d[i] = ((x >>> 0) / 0xffffffff) * 2 - 1
  }
  noiseBuffer = buf
  return buf
}

/** A gain envelope: up to `peak` in `attack` s, then down to silence by `end` s. */
function envelope(ac: AudioContext, at: number, peak: number, attack: number, end: number): GainNode {
  const g = ac.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, at + end)
  return g
}

function noiseBurst(
  ac: AudioContext,
  dest: AudioNode,
  at: number,
  o: {
    type: BiquadFilterType
    freq: number
    q?: number
    peak: number
    attack: number
    end: number
    offset?: number
  },
): void {
  const src = ac.createBufferSource()
  src.buffer = noise(ac)
  const f = ac.createBiquadFilter()
  f.type = o.type
  f.frequency.setValueAtTime(o.freq, at)
  if (o.q) f.Q.setValueAtTime(o.q, at)
  src
    .connect(f)
    .connect(envelope(ac, at, o.peak, o.attack, o.end))
    .connect(dest)
  src.start(at, o.offset ?? 0)
  src.stop(at + o.end + 0.02)
}

function tone(
  ac: AudioContext,
  dest: AudioNode,
  at: number,
  o: { type: OscillatorType; from: number; to?: number; peak: number; attack: number; end: number },
): OscillatorNode {
  const osc = ac.createOscillator()
  osc.type = o.type
  osc.frequency.setValueAtTime(o.from, at)
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, at + o.end)
  osc.connect(envelope(ac, at, o.peak, o.attack, o.end)).connect(dest)
  osc.start(at)
  osc.stop(at + o.end + 0.02)
  return osc
}

/**
 * The ball in the net: the soft thump of the ball into the mesh, the nylon's swish as it stretches and
 * a short rattle of the net's hooks on the frame.
 */
function goalNet(ac: AudioContext, dest: AudioNode, at: number, g: number): void {
  tone(ac, dest, at, { type: 'sine', from: 115, to: 58, peak: 0.4 * g, attack: 0.004, end: 0.2 })
  noiseBurst(ac, dest, at, { type: 'lowpass', freq: 380, peak: 0.25 * g, attack: 0.003, end: 0.09 })
  // The swish: bright noise falling in pitch as the mesh gives.
  const src = ac.createBufferSource()
  src.buffer = noise(ac)
  const f = ac.createBiquadFilter()
  f.type = 'bandpass'
  f.Q.setValueAtTime(0.9, at)
  f.frequency.setValueAtTime(4200, at)
  f.frequency.exponentialRampToValueAtTime(1600, at + 0.28)
  src
    .connect(f)
    .connect(envelope(ac, at, 0.22 * g, 0.012, 0.32))
    .connect(dest)
  src.start(at, 0.7)
  src.stop(at + 0.34)
  // The rattle: a few small metallic ticks, fading.
  for (const [dt, freq, k] of [
    [0.03, 2350, 1],
    [0.075, 2780, 0.8],
    [0.12, 2120, 0.65],
    [0.19, 2560, 0.45],
    [0.27, 2300, 0.3],
  ] as const) {
    tone(ac, dest, at + dt, { type: 'triangle', from: freq, peak: 0.05 * k * g, attack: 0.001, end: 0.04 })
    noiseBurst(ac, dest, at + dt, {
      type: 'highpass',
      freq: 3500,
      peak: 0.06 * k * g,
      attack: 0.001,
      end: 0.015,
    })
  }
}

/** The referee's pea whistle: a shrill tone trilled by the pea. */
function whistle(ac: AudioContext, dest: AudioNode, at: number, gain: number, length: number): void {
  const osc = ac.createOscillator()
  osc.type = 'square'
  osc.frequency.setValueAtTime(2950, at)
  const trill = ac.createOscillator()
  trill.frequency.setValueAtTime(28, at)
  const depth = ac.createGain()
  depth.gain.setValueAtTime(140, at)
  trill.connect(depth).connect(osc.frequency)
  const f = ac.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.setValueAtTime(3000, at)
  f.Q.setValueAtTime(3, at)
  const g = ac.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(0.12 * gain, at + 0.02)
  g.gain.setValueAtTime(0.12 * gain, at + length - 0.05)
  g.gain.exponentialRampToValueAtTime(0.0001, at + length)
  osc.connect(f).connect(g).connect(dest)
  for (const o of [osc, trill]) {
    o.start(at)
    o.stop(at + length + 0.02)
  }
}

/** Plays one sound now (nothing where audio is unavailable). */
export function playSound(c: Cue): void {
  const ac = audioContext()
  const dest = output()
  if (!ac || !dest || c.gain <= 0) return
  const now = ac.currentTime
  const gap = MIN_GAP[c.sound]
  if (gap !== undefined && now - (lastPlayed[c.sound] ?? -1) < gap) return
  lastPlayed[c.sound] = now
  const at = now + 0.005 + (c.delay ?? 0)
  const g = c.gain
  switch (c.sound) {
    case 'kick':
      // The boot on a futsal ball: a thump and a short leathery slap.
      tone(ac, dest, at, { type: 'sine', from: 150, to: 60, peak: 0.5 * g, attack: 0.004, end: 0.14 })
      noiseBurst(ac, dest, at, {
        type: 'bandpass',
        freq: 1500,
        q: 0.9,
        peak: 0.35 * g,
        attack: 0.002,
        end: 0.06,
      })
      break
    case 'touch':
      tone(ac, dest, at, { type: 'sine', from: 120, to: 70, peak: 0.25 * g, attack: 0.004, end: 0.08 })
      break
    case 'bounce':
      tone(ac, dest, at, { type: 'sine', from: 95, to: 55, peak: 0.35 * g, attack: 0.003, end: 0.12 })
      noiseBurst(ac, dest, at, { type: 'lowpass', freq: 700, peak: 0.12 * g, attack: 0.002, end: 0.05 })
      break
    case 'post':
      // An aluminium post rings: a few inharmonic partials and the hit.
      for (const [f, p, end] of [
        [523, 0.22, 0.9],
        [1347, 0.14, 0.6],
        [2211, 0.08, 0.4],
        [3330, 0.05, 0.25],
      ] as const)
        tone(ac, dest, at, { type: 'sine', from: f, peak: p * g, attack: 0.002, end })
      noiseBurst(ac, dest, at, { type: 'highpass', freq: 1800, peak: 0.2 * g, attack: 0.001, end: 0.04 })
      break
    case 'boards':
      noiseBurst(ac, dest, at, { type: 'lowpass', freq: 420, peak: 0.45 * g, attack: 0.003, end: 0.18 })
      tone(ac, dest, at, { type: 'sine', from: 80, to: 50, peak: 0.3 * g, attack: 0.003, end: 0.15 })
      break
    case 'catch':
      // Gloves closing on the ball: a sharp slap.
      noiseBurst(ac, dest, at, {
        type: 'bandpass',
        freq: 2200,
        q: 0.8,
        peak: 0.45 * g,
        attack: 0.001,
        end: 0.07,
      })
      tone(ac, dest, at, { type: 'sine', from: 140, to: 80, peak: 0.3 * g, attack: 0.003, end: 0.09 })
      break
    case 'parry':
      tone(ac, dest, at, { type: 'sine', from: 170, to: 70, peak: 0.45 * g, attack: 0.003, end: 0.13 })
      noiseBurst(ac, dest, at, { type: 'bandpass', freq: 1100, peak: 0.3 * g, attack: 0.002, end: 0.07 })
      break
    case 'tackle':
      noiseBurst(ac, dest, at, { type: 'lowpass', freq: 600, peak: 0.35 * g, attack: 0.004, end: 0.12 })
      break
    case 'net':
      goalNet(ac, dest, at + 0.05, g)
      break
    case 'whistle':
      whistle(ac, dest, at, g, 0.32)
      break
    case 'whistleLong':
      whistle(ac, dest, at + 0.25, g, 0.85)
      break
    case 'cheer':
      // The hall erupts: shouting voices and applause (rendered once, see crowdVoices.ts).
      // (0.48 -> 0.34 with the denser roar, which is still about 1.7 times as loud as the old one.)
      playCrowdBuffer(ac, dest, at, 'cheer', 0.34 * g * crowdSize)
      break
    case 'ooh':
      playCrowdBuffer(ac, dest, at, 'ooh', 0.45 * g * crowdSize)
      break
    case 'boo':
      playCrowdBuffer(ac, dest, at + 0.3, 'boo', 0.32 * g * crowdSize)
      break
    case 'applause':
      playCrowdBuffer(ac, dest, at + 0.25, 'applause', 0.22 * g * crowdSize)
      break
  }
}

let lastShotTick = -Infinity

/** The sounds of a tick's events. */
export function playEventSounds(events: readonly MatchEvent[], crowd: boolean): void {
  for (const e of events) {
    if (e.type === 'ShotTaken') lastShotTick = e.tick
    for (const c of cuesFor(e, crowd, lastShotTick)) playSound(c)
  }
}

/** How big the hall's crowd is (ARENAS[...].crowd): scales its reactions. */
let crowdSize = 1
export function setCrowdSize(size: number): void {
  crowdSize = Math.min(1.25, Math.max(0.2, size))
  lastShotTick = -Infinity
}

type CrowdClip = 'murmur' | 'tension' | 'cheer' | 'ooh' | 'boo' | 'applause'
/**
 * The crowd's clips are rendered at this rate: they are heard through the hall's 2.6 kHz low-pass, so
 * 16 kHz is plenty (the browser resamples).
 */
const CROWD_RATE = 16000
let crowdClips: Record<CrowdClip, AudioBuffer> | null = null
let rendered: Record<CrowdClip, [Float32Array, Float32Array]> | null = null
let hall: { input: GainNode; bright: GainNode } | null = null

/**
 * Renders the crowd's clips (about half a second to a second of work): call while a match loads, so
 * the kick-off does not stall. Needs no audio context; harmless to call again.
 */
export function primeCrowd(): void {
  if (rendered) return
  rendered = {
    murmur: renderMurmur(CROWD_RATE),
    tension: renderTension(CROWD_RATE),
    cheer: renderCheer(CROWD_RATE),
    ooh: renderOoh(CROWD_RATE),
    boo: renderBoo(CROWD_RATE),
    applause: renderApplause(CROWD_RATE),
  }
}

/** The crowd's clips as audio buffers (rendered first if `primeCrowd` was not called). */
function clips(ac: AudioContext): Record<CrowdClip, AudioBuffer> {
  if (crowdClips) return crowdClips
  primeCrowd()
  const buffers = {} as Record<CrowdClip, AudioBuffer>
  for (const [name, [l, r]] of Object.entries(rendered!) as [CrowdClip, [Float32Array, Float32Array]][]) {
    const b = ac.createBuffer(2, l.length, CROWD_RATE)
    b.copyToChannel(l as Float32Array<ArrayBuffer>, 0)
    b.copyToChannel(r as Float32Array<ArrayBuffer>, 1)
    buffers[name] = b
  }
  crowdClips = buffers
  return crowdClips
}

/**
 * Where the crowd's sounds go: muffled by distance and with the sports hall's reverberation (a
 * synthetic, decaying impulse response), mixed with the direct sound.
 */
function hallInput(ac: AudioContext, dest: AudioNode, bright = false): GainNode {
  if (hall) return bright ? hall.bright : hall.input
  const input = ac.createGain()
  const tone = ac.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.value = 2600
  tone.Q.value = 0.5
  input.connect(tone)
  const dry = ac.createGain()
  dry.gain.value = 0.75
  tone.connect(dry).connect(dest)
  const verb = ac.createConvolver()
  const len = Math.round(ac.sampleRate * 1.6)
  const ir = ac.createBuffer(2, len, ac.sampleRate)
  const n = noise(ac).getChannelData(0)
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c)
    for (let i = 0; i < len; i++)
      d[i] = n[(i * 7 + c * 9973) % n.length]! * Math.exp((-i / ac.sampleRate) * 4)
  }
  verb.buffer = ir
  const wet = ac.createGain()
  wet.gain.value = 0.35
  tone.connect(verb).connect(wet).connect(dest)
  // A goal's roar is not muffled as much: everybody is on his feet, shouting at the court.
  const brightIn = ac.createGain()
  const open = ac.createBiquadFilter()
  open.type = 'lowpass'
  open.frequency.value = 5000
  open.Q.value = 0.5
  brightIn.connect(open)
  open.connect(dry)
  open.connect(verb)
  hall = { input, bright: brightIn }
  return bright ? brightIn : input
}

function playCrowdBuffer(ac: AudioContext, dest: AudioNode, at: number, clip: CrowdClip, gain: number): void {
  const src = ac.createBufferSource()
  src.buffer = clips(ac)[clip]
  const g = ac.createGain()
  g.gain.value = gain
  src.connect(g).connect(hallInput(ac, dest, clip === 'cheer'))
  src.start(at)
}

interface Loop {
  src: AudioBufferSourceNode
  gain: GainNode
  level: number
}
let murmur: { calm: Loop; tense: Loop } | null = null

function startLoop(ac: AudioContext, dest: AudioNode, buffer: AudioBuffer): Loop {
  const src = ac.createBufferSource()
  src.buffer = buffer
  src.loop = true
  const gain = ac.createGain()
  gain.gain.value = 0
  src.connect(gain).connect(hallInput(ac, dest))
  src.start()
  return { src, gain, level: -1 }
}

function follow(ac: AudioContext, loop: Loop, level: number, max: number): void {
  if (Math.abs(level - loop.level) < 0.02) return
  loop.level = level
  loop.gain.gain.setTargetAtTime(max * level, ac.currentTime, 0.4)
}

/**
 * The crowd: `level` 0 (silent) .. 1 (a full hall) for the murmur, `tension` 0..1 for the excited
 * layer that swells in over it as an attack nears a goal. Call every frame; both follow smoothly. They
 * start at the first call with a level above zero and stop with `stopCrowd`.
 */
export function setCrowd(level: number, tension = 0): void {
  const ac = audioContext()
  const dest = output()
  if (!ac || !dest) return
  if (!murmur) {
    if (level <= 0) return
    const c = clips(ac)
    murmur = { calm: startLoop(ac, dest, c.murmur), tense: startLoop(ac, dest, c.tension) }
  }
  const l = clamp01(level)
  // (The excited voices take over from the murmur, so the hall gets louder and brighter, not muddier.)
  const k = clamp01(tension) ** 1.3
  follow(ac, murmur.calm, l * (1 - 0.35 * k), 0.11)
  follow(ac, murmur.tense, l * k, 0.13)
}

export function stopCrowd(): void {
  if (!murmur) return
  for (const loop of [murmur.calm, murmur.tense]) {
    try {
      loop.src.stop()
    } catch {
      /* already stopped */
    }
    loop.src.disconnect()
  }
  murmur = null
}
