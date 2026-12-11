/**
 * Team tactics (Milestone 6). Part of the match state, so they are deterministic, can be changed by a
 * command during the match and are read by the AI every tick.
 */

import {
  DEFAULT_STYLE,
  MAX_PICKED_VARIATIONS,
  type PatternChoice,
  type RotationTweaks,
  type FamilyId,
  type FamilyPriority,
  type PresetId,
  type RotationStyle,
} from '../ai/team/rotationLibrary'

/**
 * Attacking formation (outfield players; the keeper is not counted):
 * - `3-1`: fixo at the back, two alas, a pivot up front (the classic diamond).
 * - `4-0`: four in a line across the court, no fixed pivot; the space in behind is attacked by runs.
 * - `2-2`: two at the back, two up front (a box).
 */
export type Formation = '3-1' | '4-0' | '2-2'

/**
 * How high the team defends:
 * - `low`: a low block round the own penalty area; the press starts only near goal.
 * - `mid`: the default mid-block; the press engages from about the halfway line.
 * - `high`: pressing high up the court, tight on the carrier everywhere.
 */
export type PressingHeight = 'low' | 'mid' | 'high'

/**
 * Set-piece routines (two basic ones per restart, from futsal coaching material):
 * - corner `triangle`: short man, pivot from the back post out to the front of the area, deep man;
 *   `mask`: a screen in front of the keeper, the short man as a decoy, the shooter coming to the edge of
 *   the area for a firm ball along the floor struck first time (no chips at corners).
 * - kick-in (attacking half) `short`: as the triangle; `screen`: a screen frees the runner inside.
 * - free kick (up to 16 m from goal, not shot directly) `square`: a square ball beside the ball struck
 *   first time; `backPost`: a screen and a runner to the back post.
 * The player picks which of them the team uses (empty: all, varied).
 */
export type CornerRoutine = 'triangle' | 'mask'
export type KickInRoutine = 'short' | 'screen'
export type FreeKickRoutine = 'square' | 'backPost'
/** The player's own routines of a set piece, drawn in the Tactical Lab (up to three per set piece). */
export type CustomRoutineId = 'own1' | 'own2' | 'own3'
export const CUSTOM_ROUTINE_IDS: readonly CustomRoutineId[] = ['own1', 'own2', 'own3']
export type SetPieceRoutineId = CornerRoutine | KickInRoutine | FreeKickRoutine | CustomRoutineId
/** The jobs in a routine (the taker's preference among them: restarts.ts `ROUTINE_PREF`). */
export type RoutineRole = 'short' | 'pivot' | 'deep' | 'screen' | 'runner'
export const ROUTINE_ROLES: readonly RoutineRole[] = ['short', 'runner', 'pivot', 'deep', 'screen']
/** A spot from the ball (m): `a` inward (towards the middle of the court), `b` back (away from the goal). */
export interface RoutineSpot {
  a: number
  b: number
}
/**
 * An own routine: three men, each from a start spot along up to three moves (`path`, one after the
 * other) once the taker has been ready `at` seconds, and the taker's own moves after he has played it
 * (`takerPath`, up to three; empty: he stays).
 */
export interface CustomRoutine {
  name: string
  slots: { role: RoutineRole; start: RoutineSpot; path: RoutineSpot[]; at: number }[]
  takerPath: RoutineSpot[]
}
/** Most moves of one man (and of the taker) in an own routine. */
export const ROUTINE_MAX_MOVES = 3
/** The running speed a routine move is timed with (m/s): the next move starts when this one is run. */
export const ROUTINE_MOVE_SPEED = 5
export type CustomRoutines = Partial<Record<SetPieceKind, Partial<Record<CustomRoutineId, CustomRoutine>>>>
/** Limits of an own routine: spots from the ball (m) and the start times (s). */
export const ROUTINE_LIMIT = { a: 19, bMin: -10, bMax: 16, at: 2.5, name: 24 } as const

/** Saved / untrusted own routines made valid (a routine needs its three men; anything else is dropped). */
export function sanitizeCustomRoutines(v: unknown): CustomRoutines {
  const out: CustomRoutines = {}
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, Record<string, unknown> | undefined>
  const num = (n: unknown, lo: number, hi: number) =>
    typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null
  const spot = (s: unknown): RoutineSpot | null => {
    const q = (s ?? {}) as Partial<RoutineSpot>
    const a = num(q.a, -ROUTINE_LIMIT.a, ROUTINE_LIMIT.a)
    const b = num(q.b, ROUTINE_LIMIT.bMin, ROUTINE_LIMIT.bMax)
    return a === null || b === null ? null : { a, b }
  }
  const moves = (list: unknown): RoutineSpot[] =>
    (Array.isArray(list) ? list : [])
      .slice(0, ROUTINE_MAX_MOVES)
      .map(spot)
      .filter((s): s is RoutineSpot => s !== null)
  for (const kind of SET_PIECE_KINDS) {
    const list = o[kind]
    if (!list || typeof list !== 'object') continue
    for (const id of CUSTOM_ROUTINE_IDS) {
      const r = list[id] as Partial<CustomRoutine> | undefined
      if (!r || !Array.isArray(r.slots) || r.slots.length !== 3) continue
      const slots: CustomRoutine['slots'] = []
      for (const s of r.slots as unknown[]) {
        const q = (s ?? {}) as Partial<CustomRoutine['slots'][number]>
        const start = spot(q.start)
        // (An early draft had one target, `to`.)
        const path = moves(q.path ?? [(q as { to?: unknown }).to])
        const at = num(q.at, 0, ROUTINE_LIMIT.at)
        if (!start || !path.length || at === null || !ROUTINE_ROLES.includes(q.role as RoutineRole)) break
        slots.push({ role: q.role as RoutineRole, start, path, at })
      }
      if (slots.length !== 3) continue
      ;(out[kind] ??= {})[id] = {
        name: typeof r.name === 'string' ? r.name.slice(0, ROUTINE_LIMIT.name) : '',
        slots,
        takerPath: moves(r.takerPath ?? [(r as { takerRun?: unknown }).takerRun]),
      }
    }
  }
  return out
}
/** Own rotations (Tactical Lab, 7.10e3b): up to three per formation, picked like the others. */
export type CustomRotationId = 'own1' | 'own2' | 'own3'
export const CUSTOM_ROTATION_IDS: readonly CustomRotationId[] = ['own1', 'own2', 'own3']
/** A spot of an own rotation: across (m, + right looking at the goal attacked) and from that goal (m). */
export interface RotationSpot {
  x: number
  d: number
}
/** Limits of an own rotation's spots (the attacking half and a little beyond) and start times. */
export const ROTATION_LIMIT = { x: 9.5, dMin: 1, dMax: 30, at: 3, name: 24, passes: 3 } as const
/**
 * An own rotation: the four outfield men from their start spots (`slots`, the formation's spots), each
 * along up to `ROUTINE_MAX_MOVES` moves once `at` seconds have gone; started by a pass from one slot to
 * another (`trigger`) in the rotation zone, then the ball goes on to the slots in `passes` in turn, each
 * once the man is at his last move and the lane is open. Spots are drawn for the trigger receiver's side
 * and mirrored for the other side, moved up or down the court with the receiver.
 */
export interface CustomRotation {
  name: string
  slots: { start: RotationSpot; path: RotationSpot[]; at: number }[]
  trigger: { from: number; to: number }
  passes: number[]
}
export type CustomRotations = Partial<Record<Formation, Partial<Record<CustomRotationId, CustomRotation>>>>

/** Saved / untrusted own rotations made valid (four men, a trigger between two of them; else dropped). */
export function sanitizeCustomRotations(v: unknown): CustomRotations {
  const out: CustomRotations = {}
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, Record<string, unknown> | undefined>
  const num = (n: unknown, lo: number, hi: number) =>
    typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null
  const spot = (s: unknown): RotationSpot | null => {
    const q = (s ?? {}) as Partial<RotationSpot>
    const x = num(q.x, -ROTATION_LIMIT.x, ROTATION_LIMIT.x)
    const d = num(q.d, ROTATION_LIMIT.dMin, ROTATION_LIMIT.dMax)
    return x === null || d === null ? null : { x, d }
  }
  const slotNo = (n: unknown) =>
    Number.isInteger(n) && (n as number) >= 0 && (n as number) < 4 ? (n as number) : null
  for (const f of FORMATIONS) {
    const list = o[f]
    if (!list || typeof list !== 'object') continue
    for (const id of CUSTOM_ROTATION_IDS) {
      const r = list[id] as Partial<CustomRotation> | undefined
      if (!r || !Array.isArray(r.slots) || r.slots.length !== 4 || !r.trigger) continue
      const slots: CustomRotation['slots'] = []
      for (const s of r.slots as unknown[]) {
        const q = (s ?? {}) as Partial<CustomRotation['slots'][number]>
        const start = spot(q.start)
        const at = num(q.at, 0, ROTATION_LIMIT.at)
        if (!start || at === null) break
        const path = (Array.isArray(q.path) ? q.path : [])
          .slice(0, ROUTINE_MAX_MOVES)
          .map(spot)
          .filter((m): m is RotationSpot => m !== null)
        slots.push({ start, path, at })
      }
      const from = slotNo(r.trigger.from)
      const to = slotNo(r.trigger.to)
      if (slots.length !== 4 || from === null || to === null || from === to) continue
      // Each pass goes on from the man who has the ball, to somebody else.
      const passes: number[] = []
      let holder = to
      for (const n of Array.isArray(r.passes) ? r.passes.slice(0, ROTATION_LIMIT.passes) : []) {
        const k = slotNo(n)
        if (k === null || k === holder) break
        passes.push(k)
        holder = k
      }
      ;(out[f] ??= {})[id] = {
        name: typeof r.name === 'string' ? r.name.slice(0, ROTATION_LIMIT.name) : '',
        slots,
        trigger: { from, to },
        passes,
      }
    }
  }
  return out
}

export type SetPieceKind = 'corner' | 'kickIn' | 'freeKick'
export const SET_PIECE_KINDS: readonly SetPieceKind[] = ['corner', 'kickIn', 'freeKick']
/** The routines picked per restart (empty: all of them, varied; older saves had one id or `auto`). */
export interface SetPieceChoice {
  corner: (CornerRoutine | CustomRoutineId)[]
  kickIn: (KickInRoutine | CustomRoutineId)[]
  freeKick: (FreeKickRoutine | CustomRoutineId)[]
}
export const SET_PIECE_ROUTINES = {
  corner: ['triangle', 'mask'],
  kickIn: ['short', 'screen'],
  freeKick: ['square', 'backPost'],
} as const satisfies Record<SetPieceKind, readonly SetPieceRoutineId[]>
export const DEFAULT_SET_PIECES: SetPieceChoice = { corner: [], kickIn: [], freeKick: [] }

/** One restart's picks as a valid list in library order (an old single id or `auto` is read too). */
function pickedOf(v: unknown, all: readonly string[]): string[] {
  const ids = Array.isArray(v) ? v : typeof v === 'string' ? [v] : []
  return all.filter((r) => ids.includes(r)).slice(0, MAX_PICKED_VARIATIONS)
}

/** Saved / untrusted set-piece picks made valid. */
export function sanitizeSetPieces(v: unknown): SetPieceChoice {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  return {
    corner: pickedOf(o.corner, [
      ...SET_PIECE_ROUTINES.corner,
      ...CUSTOM_ROUTINE_IDS,
    ]) as SetPieceChoice['corner'],
    kickIn: pickedOf(o.kickIn, [
      ...SET_PIECE_ROUTINES.kickIn,
      ...CUSTOM_ROUTINE_IDS,
    ]) as SetPieceChoice['kickIn'],
    freeKick: pickedOf(o.freeKick, [
      ...SET_PIECE_ROUTINES.freeKick,
      ...CUSTOM_ROUTINE_IDS,
    ]) as SetPieceChoice['freeKick'],
  }
}

/** The routines a team varies between at this restart (its picks; none picked: all). */
export function routinesFor(
  choice: SetPieceChoice | undefined,
  kind: SetPieceKind,
  custom?: CustomRoutines,
): readonly SetPieceRoutineId[] {
  // The own routines the team has (defined); with nothing picked they are varied in with the rest.
  const own = CUSTOM_ROUTINE_IDS.filter((id) => custom?.[kind]?.[id])
  const all: readonly SetPieceRoutineId[] = [...SET_PIECE_ROUTINES[kind], ...own]
  const picked = pickedOf(choice?.[kind], all) as SetPieceRoutineId[]
  return picked.length ? picked : all
}

export interface TeamTactics {
  formation: Formation
  pressing: PressingHeight
  /** Attacking rotations and off-ball movement library on or off (off: the basic tactical AI). */
  rotations: boolean
  /** Rotation settings 0-100 (see RotationStyle). */
  style: RotationStyle
  /** Per movement family priority (missing = normal). */
  priorities: Partial<Record<FamilyId, FamilyPriority>>
  /** The preset the settings came from (null: custom). */
  preset: PresetId | null
  /** The rotations picked for matches per formation (missing or empty: all of the formation's). */
  patterns?: PatternChoice
  /** The player's tweaks of the library's rotations (missing: none). */
  tweaks?: RotationTweaks
  /** Set-piece routines picked (missing or empty: all, varied). */
  setPieces?: SetPieceChoice
  /** Flying goalkeeper, 5 v 4 (missing: `off`; a computer team uses `trailing` then). See flyingKeeper.ts. */
  flyingKeeper?: FlyingKeeperMode
  /** Instructions per outfield position (the man playing it in attack follows it; missing: `normal`). */
  instructions?: PositionInstructions
  /** The player's own attacking positions drawn in the editor for one formation (used when it is played). */
  customShape?: CustomShape
  /** The player's fine-tuning of the pressing height (Tactical editor; missing: none). */
  pressTuning?: PressTuning
  /** The player's own set-piece routines (Tactical Lab), picked like the others in `setPieces`. */
  customRoutines?: CustomRoutines
  /** The player's own rotations (Tactical Lab), picked like the others in `patterns`. */
  customRotations?: CustomRotations
}

/** The pressing triggers (`src/ai/team/pressing.ts`); the same ids as `PressTriggerKind`. */
export const PRESS_TRIGGER_KINDS = [
  'backPass',
  'backToGoal',
  'poorTouch',
  'touchline',
  'substitution',
] as const
export type PressTriggerId = (typeof PRESS_TRIGGER_KINDS)[number]

/**
 * Fine-tuning on top of the pressing height: `line` moves the top of the block and the last man up
 * (+) or down (-), `engage` the distance from the own goal where the presser goes in tight (metres);
 * `off` lists the triggers the team does not jump on.
 */
export interface PressTuning {
  line: number
  engage: number
  off: PressTriggerId[]
}
export const PRESS_TUNING_LIMIT = { line: 4, engage: 6 } as const

/** Top of the defensive block (team-relative depth) with the fine-tuning. */
export function blockTopOf(t: Pick<TeamTactics, 'pressing' | 'pressTuning'>): number {
  return Math.min(0.9, Math.max(0.3, PRESSING.blockTop[t.pressing] + (t.pressTuning?.line ?? 0) / 40))
}
/** Highest point of the last man (team-relative depth) with the fine-tuning. */
export function lastManTopOf(t: Pick<TeamTactics, 'pressing' | 'pressTuning'>): number {
  return Math.min(0.7, Math.max(0.2, PRESSING.lastManTop[t.pressing] + (t.pressTuning?.line ?? 0) / 40))
}

/** Team-relative spots (lateral -1..1 left to right, depth 0..1 own goal to theirs) per outfield position. */
export interface CustomShape {
  formation: Formation
  spots: Partial<Record<OutfieldRole, { lateral: number; depth: number }>>
}

/**
 * A position's attacking duty (Tactical editor):
 * - `stayBack`: no runs in behind, no follow-ups or back-post runs, his support spot 3 m deeper.
 * - `getForward`: runs in behind with one man behind the ball (else two) and sooner again, 2 m higher.
 * Rotation moves still use him as the move needs.
 */
export type Duty = 'stayBack' | 'normal' | 'getForward'
export const DUTIES: readonly Duty[] = ['stayBack', 'normal', 'getForward']
export type OutfieldRole = 'FIXO' | 'ALA_L' | 'ALA_R' | 'PIVOT'
export const OUTFIELD_ROLES: readonly OutfieldRole[] = ['FIXO', 'ALA_L', 'ALA_R', 'PIVOT']
export type PositionInstructions = Partial<Record<OutfieldRole, Duty>>

/** Shift of a position's support spot towards the opponents' goal by duty (m). */
export const DUTY_SHIFT: Record<Duty, number> = { stayBack: -3, normal: 0, getForward: 2 }

/**
 * Flying goalkeeper: the own keeper goes up as a fifth outfield player while the team has the ball.
 * `trailing`: only when behind in the last minutes of the second half (FLYING_KEEPER.trailingMinutes).
 */
export type FlyingKeeperMode = 'off' | 'trailing' | 'always'
export const FLYING_KEEPER_MODES: readonly FlyingKeeperMode[] = ['off', 'trailing', 'always']

export const FORMATIONS: readonly Formation[] = ['3-1', '4-0', '2-2']
export const PRESSING_HEIGHTS: readonly PressingHeight[] = ['low', 'mid', 'high']

export const DEFAULT_TACTICS: TeamTactics = {
  formation: '3-1',
  pressing: 'mid',
  rotations: true,
  style: { ...DEFAULT_STYLE },
  priorities: {},
  preset: null,
  setPieces: { ...DEFAULT_SET_PIECES },
}

/** Merge a partial tactics change (style values merge key by key; priorities replace). */
export function mergeTactics(base: TeamTactics, change: Partial<TeamTactics>): TeamTactics {
  return {
    ...base,
    ...change,
    style: { ...base.style, ...change.style },
    priorities: change.priorities ? { ...change.priorities } : { ...base.priorities },
    setPieces: { ...DEFAULT_SET_PIECES, ...base.setPieces, ...change.setPieces },
    ...(change.instructions || base.instructions
      ? { instructions: { ...(change.instructions ?? base.instructions) } }
      : {}),
  }
}

/** Pressing parameters per height. */
export const PRESSING = {
  /**
   * The carrier is pressed tightly (engaged) within this distance of the defending team's goal;
   * further out the presser stands off on the inside.
   */
  // (Was low 15, mid 22: the carrier had too much time.)
  engageDistance: { low: 18, mid: 25, high: 40 },
  /** Further out the presser stands off this far (m), on the inside: the middle stays closed. */
  standOff: { low: 2.8, mid: 1.6, high: 1.6 },
  /** Highest point of the defensive block (top of the diamond), as team-relative depth 0..1. */
  blockTop: { low: 0.42, mid: 0.68, high: 0.82 },
  /** The last man of the diamond stays at most this high (a high press takes him up with it). */
  lastManTop: { low: 0.26, mid: 0.34, high: 0.62 },
  /** Lowest point of the top of the block. */
  blockFloor: { low: 0.2, mid: 0.2, high: 0.3 },
  /** How far behind the ball the top of the block sits (team-relative depth): a high press sits closer. */
  blockGap: { low: 0.12, mid: 0.1, high: 0.04 },
} as const satisfies Record<string, Record<PressingHeight, number>>
