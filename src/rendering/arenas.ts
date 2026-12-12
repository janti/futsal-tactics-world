/**
 * The halls a match can be played in (M8d). Presentation only: the court, its boards and the ball's
 * walls are the same everywhere (the simulation's ARENA), only the look and the stands change.
 */
export type ArenaId = 'classic' | 'arena' | 'school'
export const ARENA_IDS: readonly ArenaId[] = ['classic', 'arena', 'school']

export interface ArenaStyle {
  /** The court: parquet (tinted) or a synthetic sports floor of one colour. */
  floor: { kind: 'parquet'; tint: number } | { kind: 'synthetic'; color: number }
  surround: number
  hallFloor: number
  wall: number
  background: number
  /** Stands: tiers along the sides and behind the goals (0: none), seats, how full. */
  sideTiers: number
  endTiers: number
  /** Only one side has a stand (a school hall's bleachers). */
  oneSide: boolean
  tier: number
  seats: [number, number]
  crowd: number
  boards: { endBg: string; endFg: string; sideBg: string; sideFg: string }
}

export const ARENAS: Readonly<Record<ArenaId, ArenaStyle>> = {
  // The town's sports hall: honey parquet, blue surround, small stands.
  classic: {
    floor: { kind: 'parquet', tint: 0xffffff },
    surround: 0x2c5d8f,
    hallFloor: 0x1a2531,
    wall: 0x24303d,
    background: 0x141c25,
    sideTiers: 5,
    endTiers: 3,
    oneSide: false,
    tier: 0x4a5462,
    seats: [0x1f4f99, 0x9b2c25],
    crowd: 1,
    boards: { endBg: '#101923', endFg: '#e9bb48', sideBg: '#1c2938', sideFg: '#f2f5f8' },
  },
  // A league arena: blue synthetic court in an orange surround, tall full stands, dark hall.
  arena: {
    floor: { kind: 'synthetic', color: 0x2f6aa8 },
    surround: 0xd8722e,
    hallFloor: 0x121418,
    wall: 0x15181d,
    background: 0x0b0d10,
    sideTiers: 8,
    endTiers: 6,
    oneSide: false,
    tier: 0x30353d,
    seats: [0x3b3f47, 0x3b3f47],
    crowd: 1.35,
    boards: { endBg: '#0b0d10', endFg: '#3fd0c9', sideBg: '#0b0d10', sideFg: '#f2f5f8' },
  },
  // A school gym: warm parquet, green surround, bleachers on one side, a handful of spectators.
  school: {
    floor: { kind: 'parquet', tint: 0xfff1dc },
    surround: 0x3f7a52,
    hallFloor: 0x6d7378,
    wall: 0x9aa2a8,
    background: 0x5a6268,
    sideTiers: 3,
    endTiers: 0,
    oneSide: true,
    tier: 0x8a6a45,
    seats: [0x8a6a45, 0x8a6a45],
    crowd: 0.45,
    boards: { endBg: '#e9edf0', endFg: '#2d4a7a', sideBg: '#e9edf0', sideFg: '#2d4a7a' },
  },
}

export function isArenaId(v: unknown): v is ArenaId {
  return typeof v === 'string' && (ARENA_IDS as readonly string[]).includes(v)
}
