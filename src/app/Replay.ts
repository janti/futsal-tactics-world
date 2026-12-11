import { copySnapshot, createSnapshot, type MatchSnapshot } from '../simulation/MatchSnapshot'
import type { MatchState } from '../simulation/MatchState'

/** Seconds of play kept for replays. */
export const REPLAY_SECONDS = 15
const TICK_RATE = 60

export type ReplaySpeed = 1 | 0.5 | 0.25
export const REPLAY_SPEEDS: readonly ReplaySpeed[] = [1, 0.5, 0.25]
/** From above, as in play: the match camera again, or the court left to right. */
export type ReplayView = 'tv' | 'horizontal'
export const REPLAY_VIEWS: readonly ReplayView[] = ['tv', 'horizontal']

/**
 * The last seconds of play as render snapshots (M8b), recorded every tick into a preallocated ring.
 * Presentation only: the simulation never reads it, so replays change nothing in a match.
 */
export class ReplayRecorder {
  private readonly ring: MatchSnapshot[]
  /** Next slot to write. */
  private head = 0
  /** Snapshots held (up to the ring's size). */
  private count = 0

  constructor(state: MatchState, seconds = REPLAY_SECONDS) {
    this.ring = Array.from({ length: Math.round(seconds * TICK_RATE) }, () => createSnapshot(state))
  }

  /** Keeps a copy of this tick's snapshot (a new player count, which never happens mid-match, restarts it). */
  record(snap: MatchSnapshot): void {
    const slot = this.ring[this.head]!
    if (slot.players.length !== snap.players.length) {
      this.count = 0
      return
    }
    copySnapshot(snap, slot)
    this.head = (this.head + 1) % this.ring.length
    this.count = Math.min(this.count + 1, this.ring.length)
  }

  get length(): number {
    return this.count
  }

  /** The i-th snapshot held, oldest first. */
  at(i: number): MatchSnapshot {
    const k = Math.min(Math.max(0, Math.floor(i)), this.count - 1)
    return this.ring[(this.head - this.count + k + this.ring.length) % this.ring.length]!
  }

  /** Index of the latest snapshot at or before `tick` (0 if older than all). */
  indexOfTick(tick: number): number {
    if (this.count === 0) return 0
    const first = this.at(0).tick
    return Math.min(this.count - 1, Math.max(0, tick - first))
  }

  /** A clip from index `from` to `to` (inclusive), frozen so recording on does not move it. */
  clip(from: number, to: number): ReplayClip {
    const a = Math.max(0, Math.min(from, this.count - 1))
    const b = Math.max(a, Math.min(to, this.count - 1))
    const frames: MatchSnapshot[] = []
    for (let i = a; i <= b; i++) {
      const src = this.at(i)
      const copy = cloneSnapshot(src)
      frames.push(copy)
    }
    return new ReplayClip(frames)
  }

  clear(): void {
    this.count = 0
  }
}

function cloneSnapshot(s: MatchSnapshot): MatchSnapshot {
  return {
    ...s,
    ball: { ...s.ball },
    players: s.players.map((p) => ({ ...p })),
    teamDirs: [s.teamDirs[0], s.teamDirs[1]],
  }
}

/** Playing a clip back: position in ticks, speed, pause, stepping. */
export class ReplayClip {
  /** Position in ticks from the clip's start (fractional between two snapshots). */
  pos = 0
  speed: ReplaySpeed = 1
  playing = true

  readonly frames: readonly MatchSnapshot[]

  constructor(frames: readonly MatchSnapshot[]) {
    this.frames = frames
  }

  /** Last position (ticks). */
  get end(): number {
    return Math.max(0, this.frames.length - 1)
  }

  get ended(): boolean {
    return this.pos >= this.end
  }

  /** Moves on by `dt` real seconds (nothing while paused); stops at the end. */
  advance(dt: number): void {
    if (!this.playing) return
    this.pos = Math.min(this.end, this.pos + dt * TICK_RATE * this.speed)
  }

  seek(pos: number): void {
    this.pos = Math.min(this.end, Math.max(0, pos))
  }

  /** The two snapshots around the position and how far between them (for the renderer). */
  frame(): { prev: MatchSnapshot; curr: MatchSnapshot; alpha: number } {
    const i = Math.min(Math.floor(this.pos), this.end)
    const j = Math.min(i + 1, this.end)
    return { prev: this.frames[i]!, curr: this.frames[j]!, alpha: j === i ? 1 : this.pos - i }
  }
}
