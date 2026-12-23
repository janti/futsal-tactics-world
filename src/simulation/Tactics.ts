/**
 * Team tactics (Milestone 6). Part of the match state, so they are deterministic, can be changed by a
 * command during the match and are read by the AI every tick.
 */

import {
  DEFAULT_STYLE,
  FORMATION_PATTERNS,
  MAX_PICKED_VARIATIONS,
  type PatternChoice,
  type PatternKind,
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
  /**
   * Who the ball goes to, in turn: the taker's pass first, then on from man to man (slot numbers,
   * `ROUTINE_TAKER` the taker). Missing or empty: the taker plays the most open man.
   */
  passes?: number[]
  /** The Lab's defenders (spots from the ball, role order); matches do not use them. */
  opponents?: RoutineSpot[]
}
/** The taker's number in a routine's `passes`. */
export const ROUTINE_TAKER = 3
/** Most moves of one man (and of the taker) in an own routine. */
export const ROUTINE_MAX_MOVES = 3
/** The running speed a routine move is timed with (m/s): the next move starts when this one is run. */
export const ROUTINE_MOVE_SPEED = 5
/** An own routine's id, or a library routine's: the player's edited version, played in its place. */
export type DrawnRoutineId = SetPieceRoutineId
export type CustomRoutines = Partial<Record<SetPieceKind, Partial<Record<DrawnRoutineId, CustomRoutine>>>>
/** Limits of an own routine: spots from the ball (m) and the start times (s). */
export const ROUTINE_LIMIT = { a: 19, bMin: -12, bMax: 16, at: 2.5, name: 24, passes: 4 } as const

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
    for (const id of [...CUSTOM_ROUTINE_IDS, ...SET_PIECE_ROUTINES[kind]]) {
      const r = list[id] as Partial<CustomRoutine> | undefined
      if (!r || !Array.isArray(r.slots) || r.slots.length !== 3) continue
      const slots: CustomRoutine['slots'] = []
      for (const s of r.slots as unknown[]) {
        const q = (s ?? {}) as Partial<CustomRoutine['slots'][number]>
        const start = spot(q.start)
        // (An early draft had one target, `to`.)
        // (No moves: he stays at his start spot.)
        const path = moves(q.path ?? [(q as { to?: unknown }).to])
        const at = num(q.at, 0, ROUTINE_LIMIT.at)
        if (!start || at === null || !ROUTINE_ROLES.includes(q.role as RoutineRole)) break
        slots.push({ role: q.role as RoutineRole, start, path, at })
      }
      if (slots.length !== 3) continue
      const passes = passChain(r.passes, ROUTINE_TAKER, ROUTINE_LIMIT.passes)
      const opponents = Array.isArray(r.opponents) ? r.opponents.map(spot) : []
      ;(out[kind] ??= {})[id] = {
        name: typeof r.name === 'string' ? r.name.slice(0, ROUTINE_LIMIT.name) : '',
        slots,
        takerPath: moves(r.takerPath ?? [(r as { takerRun?: unknown }).takerRun]),
        ...(passes.length ? { passes } : {}),
        ...(opponents.length === 4 && opponents.every((q) => q !== null) ? { opponents } : {}),
      }
    }
  }
  return out
}
/** Saved passes made valid: each goes on from the man who has the ball to another of the four. */
function passChain(v: unknown, holder: number, max: number): number[] {
  const out: number[] = []
  for (const n of Array.isArray(v) ? v.slice(0, max) : []) {
    if (!Number.isInteger(n) || n < 0 || n > 3 || n === holder) break
    out.push(n)
    holder = n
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
/** Most moves of one man in a drawn rotation or situation. */
export const ROTATION_MAX_MOVES = 5
/** Limits of a drawn rotation's or situation's spots, start times and passes. */
export const ROTATION_LIMIT = { x: 9.5, dMin: 1, dMax: 38, at: 3, name: 24, passes: 7 } as const
/**
 * An own rotation: the four outfield men from their start spots (`slots`, the formation's spots), each
 * along up to `ROTATION_MAX_MOVES` moves once `at` seconds have gone; started by a pass from one slot to
 * another (`trigger`) in the rotation zone, then the ball goes on to the slots in `passes` in turn, each
 * once the man is at his last move and the lane is open. Spots are drawn for the trigger receiver's side
 * and mirrored for the other side, moved up or down the court with the receiver.
 *
 * A move with `after` waits until that many of `passes` have been played (the man holds the spot before
 * it): a long sequence, pass by pass. `opponents` (role order, null: left out) are where the Lab puts the
 * defenders.
 *
 * A drawn **situation** (`CustomRotations.situations`) has no starting pass: `trigger.from` = `trigger.to`
 * is the man on the ball, slots may be `out`, and in a match it starts when the play looks like it
 * (customRotations.ts `situationPlans`).
 */
export interface CustomRotation {
  name: string
  slots: { start: RotationSpot; path: DrawnMove[]; at: number; out?: boolean }[]
  trigger: { from: number; to: number }
  passes: number[]
  opponents?: (RotationSpot | null)[]
}
export interface DrawnMove extends RotationSpot {
  after?: number
}
/** An own rotation, or the player's edited version of a library rotation (played in its place). */
export type DrawnRotationId = CustomRotationId | PatternKind
/** The Lab's situations that can be edited (the same ids as its scenarios). */
export const SITUATION_IDS = [
  'breakaway',
  'twoOnKeeper',
  'twoVOne',
  'counter3v2',
  'buildUpPress',
  'pivotRotation',
  'overlap',
  'wallPass',
  'backPost',
  'wingClearance',
  'crossRun',
  'paralela',
  'thirdMan',
  'underlap',
  'pivotLayoff',
  'switchPlay',
  'wideOverload',
  'doubleCut',
  'oppositeMove',
  'diagonalRun',
  'isolation',
  'wingLift',
] as const
export type SituationId = (typeof SITUATION_IDS)[number]
export type CustomRotations = Partial<Record<Formation, Partial<Record<DrawnRotationId, CustomRotation>>>> & {
  situations?: Partial<Record<SituationId, CustomRotation>>
}

/** One saved / untrusted drawing made valid, or null (`situation`: the man on the ball is the trigger). */
function sanitizeDrawing(v: unknown, situation: boolean): CustomRotation | null {
  const r = v as Partial<CustomRotation> | null | undefined
  if (!r || !Array.isArray(r.slots) || r.slots.length !== 4 || !r.trigger) return null
  const num = (n: unknown, lo: number, hi: number) =>
    typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null
  const spot = (q: unknown): RotationSpot | null => {
    const o = (q ?? {}) as Partial<RotationSpot>
    const x = num(o.x, -ROTATION_LIMIT.x, ROTATION_LIMIT.x)
    const d = num(o.d, ROTATION_LIMIT.dMin, ROTATION_LIMIT.dMax)
    return x === null || d === null ? null : { x, d }
  }
  const slotNo = (n: unknown) =>
    Number.isInteger(n) && (n as number) >= 0 && (n as number) < 4 ? (n as number) : null
  const from = slotNo(r.trigger.from)
  const to = slotNo(r.trigger.to)
  if (from === null || to === null || (from === to) !== situation) return null
  const outs = r.slots.map((q, k) => situation && k !== to && (q as { out?: unknown } | null)?.out === true)
  const passes = passChain(r.passes, to, ROTATION_LIMIT.passes)
  const gone = passes.findIndex((k) => outs[k])
  if (gone >= 0) passes.length = gone
  const slots: CustomRotation['slots'] = []
  for (const [k, s] of (r.slots as unknown[]).entries()) {
    const q = (s ?? {}) as Partial<CustomRotation['slots'][number]>
    const start = spot(q.start)
    const at = num(q.at, 0, ROTATION_LIMIT.at)
    if (!start || at === null) return null
    const path: DrawnMove[] = []
    // (The moves are run in turn, so a move never waits for an earlier pass than the one before it.)
    let after = 0
    for (const m of (Array.isArray(q.path) ? q.path : []).slice(0, ROTATION_MAX_MOVES) as unknown[]) {
      const sp = spot(m)
      if (!sp) continue
      const a = (m as { after?: unknown }).after
      after = Math.max(after, Math.min(passes.length, Number.isInteger(a) ? (a as number) : 0))
      path.push(after > 0 ? { ...sp, after } : sp)
    }
    slots.push({ start, path, at, ...(outs[k] ? { out: true } : {}) })
  }
  const opp = Array.isArray(r.opponents) && r.opponents.length === 4 ? r.opponents.map(spot) : null
  return {
    name: typeof r.name === 'string' ? r.name.slice(0, ROTATION_LIMIT.name) : '',
    slots,
    trigger: { from, to },
    passes,
    ...(opp ? { opponents: opp } : {}),
  }
}

/** Saved / untrusted drawings made valid (four men, a trigger between two of them; else dropped). */
export function sanitizeCustomRotations(v: unknown): CustomRotations {
  const out: CustomRotations = {}
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, Record<string, unknown> | undefined>
  for (const f of FORMATIONS)
    for (const id of [...CUSTOM_ROTATION_IDS, ...FORMATION_PATTERNS[f]]) {
      const r = sanitizeDrawing(o[f]?.[id], false)
      if (r) (out[f] ??= {})[id] = r
    }
  for (const id of SITUATION_IDS) {
    const r = sanitizeDrawing(o.situations?.[id], true)
    if (r) (out.situations ??= {})[id] = r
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
  /** Our 5 v 4 shape with the flying keeper (missing: a computer team picks; the human's `3-2`). */
  powerPlayShape?: PowerPlayShape
  /** Our 4 v 5 zone against their flying keeper (missing: `auto`). See powerPlayDefence.ts. */
  powerPlayDefence?: PowerPlayDefence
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

/**
 * The 5 v 4 shape (flyingKeeper.ts): `3-2` (the "house": three across the back, the keeper on the left,
 * two by the posts) or `2-1-2` (the "dice": two back, one in the middle between the lines, two low).
 */
export type PowerPlayShape = '3-2' | '2-1-2'
export const POWER_PLAY_SHAPES: readonly PowerPlayShape[] = ['3-2', '2-1-2']

/**
 * The 4 v 5 zone (powerPlayDefence.ts): `diamond` 1-2-1, `box` 2-2, `auto` the box against a 2-1-2 (its
 * middle man is inside the box) and the diamond against a 3-2.
 */
export type PowerPlayDefence = 'auto' | 'diamond' | 'box'
export const POWER_PLAY_DEFENCES: readonly PowerPlayDefence[] = ['auto', 'diamond', 'box']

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
