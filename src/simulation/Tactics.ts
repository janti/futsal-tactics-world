/**
 * Team tactics (Milestone 6). Part of the match state, so they are deterministic, can be changed by a
 * command during the match and are read by the AI every tick.
 */

import {
  DEFAULT_STYLE,
  MAX_PICKED_VARIATIONS,
  type PatternChoice,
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
export type SetPieceRoutineId = CornerRoutine | KickInRoutine | FreeKickRoutine
export type SetPieceKind = 'corner' | 'kickIn' | 'freeKick'
export const SET_PIECE_KINDS: readonly SetPieceKind[] = ['corner', 'kickIn', 'freeKick']
/** The routines picked per restart (empty: all of them, varied; older saves had one id or `auto`). */
export interface SetPieceChoice {
  corner: CornerRoutine[]
  kickIn: KickInRoutine[]
  freeKick: FreeKickRoutine[]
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
    corner: pickedOf(o.corner, SET_PIECE_ROUTINES.corner) as CornerRoutine[],
    kickIn: pickedOf(o.kickIn, SET_PIECE_ROUTINES.kickIn) as KickInRoutine[],
    freeKick: pickedOf(o.freeKick, SET_PIECE_ROUTINES.freeKick) as FreeKickRoutine[],
  }
}

/** The routines a team varies between at this restart (its picks; none picked: all). */
export function routinesFor(
  choice: SetPieceChoice | undefined,
  kind: SetPieceKind,
): readonly SetPieceRoutineId[] {
  const all = SET_PIECE_ROUTINES[kind]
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
