import { platform } from '../platform'
import { EXPERIMENT } from '../simulation/SimulationConfig'
import { defaultLineup, sanitizeLineup, type Lineup } from '../ai/team/lineups'
import type { ReplaySpeed, ReplayView } from '../app/Replay'
import type { MatchAnalysis } from '../app/matchAnalysis'
import { isArenaId, type ArenaId } from '../rendering/arenas'
import { setVolume as setAudioVolume } from '../audio/audioContext'
import {
  DEFAULT_SET_PIECES,
  DUTIES,
  FLYING_KEEPER_MODES,
  POWER_PLAY_DEFENCES,
  POWER_PLAY_SHAPES,
  type PowerPlayDefence,
  type PowerPlayShape,
  OUTFIELD_ROLES,
  PRESS_TRIGGER_KINDS,
  PRESS_TUNING_LIMIT,
  FORMATIONS,
  PRESSING_HEIGHTS,
  sanitizeSetPieces,
  sanitizeCustomRoutines,
  sanitizeCustomRotations,
  type FlyingKeeperMode,
  type Formation,
  type PressingHeight,
  type SetPieceChoice,
  type CustomShape,
  type CustomRoutines,
  type CustomRotations,
  type CustomRotation,
  type CustomRoutine,
  type DrawnRotationId,
  type DrawnRoutineId,
  type SituationId,
  type SetPieceKind,
  type PressTriggerId,
  type PressTuning,
  type Duty,
  type PositionInstructions,
} from '../simulation/Tactics'
import {
  DEFAULT_ROTATION_SETTINGS,
  sanitizeRotationSettings,
  type RotationKind,
  type RotationSettings,
} from '../ai/team/rotationLibrary'
import { TEAM_LIBRARY } from '../data/teams'
import { ROUTINE_SCENARIO, drawingScenario } from '../lab/drawings'
import {
  SCENARIOS,
  TRAINING_DRILLS,
  type ScenarioId,
  type ScenarioOutcome,
  type TrainingDrillId,
} from '../lab/scenarios'
import {
  defaultBindings,
  rebind,
  sanitizeBindings,
  type InputAction,
  type KeyBindings,
} from '../input/InputMapping'
import { isDifficulty, type Difficulty } from '../simulation/Difficulty'
import { create } from 'zustand'
import {
  CAMERA_PRESET_ORDER,
  sanitizeCustomCamera,
  type CameraPresetId,
  type CameraSettings,
} from '../camera/CameraSettings'
import { PLAYER_SCALE_OPTIONS } from '../rendering/PlayerRenderer'
import { isGraphicsPreset, type GraphicsPreset } from '../rendering/ThreeRenderer'
import type { Lang, TranslationKey } from '../localization/i18n'
import type { MatchPhase, PenaltyKind, PlayerRole, RestartType } from '../simulation/MatchState'
import { HALF_LENGTH_OPTIONS, type HalfLengthMinutes, type TeamStats } from '../simulation/MatchRules'
import {
  DEFAULT_CONTROL_OPTIONS,
  isDefensiveSwitchMode,
  type ControlOptions,
  isPassAssistMode,
} from '../simulation/ControlOptions'

/**
 * UI state only. Positions and other per-tick simulation data never live here; the game loop pushes
 * HUD values at ~10 Hz.
 */
/** A replay on screen (GameSession plays the clip; the overlay shows these and changes them). */
export interface ReplayUi {
  kind: 'goal' | 'manual'
  playing: boolean
  speed: ReplaySpeed
  view: ReplayView
  /** Position and end of the clip (ticks), reported by the game for the slider. */
  pos: number
  end: number
  /** A position asked for by the slider (ticks), taken by the game. */
  seek: number | null
}

export interface HudState {
  homeName: string
  awayName: string
  homeShort: string
  awayShort: string
  homeColor: string
  awayColor: string
  score: [number, number]
  clock: number
  phase: MatchPhase
  /** A direct free kick, a penalty and a DFKSAF show as their own kinds. */
  restartType: RestartType | 'directFreeKick' | PenaltyKind | null
  /** Accumulated fouls of each team in this half. */
  fouls: [number, number]
  /** Playing time left of each team's earliest sending-off (playing a man short), null: complete. */
  shortHanded: [number | null, number | null]
  half: 1 | 2
  controlledName: string | null
  controlledNumber: number | null
  controlledRole: string | null
  /** The controlled player's stamina, 0..1 (7.6). */
  controlledStamina: number | null
  /** The controlled player's shift stamina, 0..1. */
  controlledShift: number | null
  /** The opponent player on the ball (shown opposite the controlled player's card), else null. */
  opponentCarrier: { name: string; number: number; role: string; team: 0 | 1 } | null
  shotCharge: number
  /** Seconds left to take a ready kick-in or corner (four-second rule), else null. */
  restartCountdown: number | null
  /** Seconds the human keeper may still keep the ball (four-second rule), else null. */
  keeperCountdown: number | null
  /** Keeper has the ball in the hands (throw) rather than at the feet. */
  keeperHands: boolean
  /**
   * The four-second count running for either team (kick-in, corner, free kick, or a keeper with the
   * ball in his own half, e.g. a goal clearance): seconds used, which team, else null.
   */
  fourSeconds: { elapsed: number; team: 0 | 1; kind: 'restart' | 'clearance' | 'keeper' } | null
  /** Substitutions offered at the human team's own restart (keys N / M), else null. */
  quickSubs: QuickSubsView | null
}

export interface QuickSubPlayerView {
  number: number
  name: string
  stamina: number
  shift: number
}

export interface QuickSubsView {
  suggested: { out: QuickSubPlayerView; in: QuickSubPlayerView }[]
  /** Players in the whole-line change offered (0: not offered). */
  line: number
}

export interface QuickMatchSetup {
  homeIndex: number
  awayIndex: number
  halfMinutes: HalfLengthMinutes
  effectiveClock: boolean
  difficulty: Difficulty
  /** The hall the match is played in (looks only). */
  arena: ArenaId
  /** The human team's formation and pressing height. */
  formation: Formation
  pressing: PressingHeight
  /** The human team's set-piece routines (corner, kick-in, free kick). */
  setPieces: SetPieceChoice
  flyingKeeper: FlyingKeeperMode
  /** The human team's 5 v 4 shape with the flying keeper and its 4 v 5 zone against one. */
  powerPlayShape: PowerPlayShape
  powerPlayDefence: PowerPlayDefence
  /** The human team's rotation style, priorities and preset. */
  rotation: RotationSettings
  /** The human team's lines and substitution pairs (quick substitutions). */
  lineup: Lineup
  /** The human team's duty per outfield position (Tactical editor). */
  instructions: PositionInstructions
  /** The human team's own attacking positions (Tactical editor; null: the formation's template). */
  customShape: CustomShape | null
  /** The human team's pressing fine-tuning (Tactical editor; null: none). */
  pressTuning: PressTuning | null
  /** The player's own set-piece routines (Tactical Lab), picked in `setPieces` like the others. */
  customRoutines: CustomRoutines
  /** The player's own rotations (Tactical Lab), picked in `rotation.patterns` like the others. */
  customRotations: CustomRotations
  /** Spectator mode (M8): the computer plays both teams; the home team keeps these tactics. */
  spectate: boolean
  /** Coach mode (M8): the computer plays both teams, the user coaches the home team from the bench. */
  coach: boolean
  /** Coach mode: the assistant (the computer coach) makes the home team's substitutions. */
  coachAutoSubs: boolean
}

/** A goal as shown on the half-time and full-time screens (names resolved). */
export interface GoalLine {
  team: 0 | 1
  minute: string
  scorer: string | null
  assist: string | null
  ownGoal: boolean
}

/** A team's rotations in the match: totals and the most used moves. */
export interface RotationSummary {
  started: number
  completed: number
  /** Shots and goals during a move or just after it. */
  shots: number
  goals: number
  top: { kind: RotationKind; started: number; completed: number; goals: number }[]
}

export interface MatchResult {
  goals: GoalLine[]
  score: [number, number]
  names: [string, string]
  colors: [string, string]
  stats: [TeamStats, TeamStats]
  /** Shot map, pass network and possession per period (missing in old saved results). */
  analysis?: MatchAnalysis
  rotations: [RotationSummary, RotationSummary]
  /** Everybody who played, for the player statistics. */
  players: PlayerLine[]
}

/** One player's line in the player statistics (full time). */
export interface PlayerLine {
  team: 0 | 1
  number: number
  name: string
  role: PlayerRole
  /** Playing time on the shown (official) clock, seconds. */
  time: number
  goals: number
  assists: number
  shots: number
  passes: number
  passesCompleted: number
  plusMinus: number
  rating: number | null
}

/** The human team's squad for the substitutions panel (pause menu), pushed by GameSession. */
export interface SquadInfo {
  court: {
    id: number
    profileId: number
    number: number
    name: string
    role: PlayerRole
    status: 'on' | 'ordered' | 'leaving'
    stamina: number
    shift: number
  }[]
  bench: {
    profileId: number
    number: number
    name: string
    position: PlayerRole
    ordered: boolean
    stamina: number
    shift: number
  }[]
}

export interface Flash {
  key: TranslationKey
  vars?: Record<string, string | number>
  until: number
  /** Small info toast instead of the big centre flash. */
  info?: boolean
  /** A caution or a sending-off: shown as the referee's card with the text beside it. */
  card?: 'yellow' | 'red'
}

/** Tactical Lab mode: watch the computer, attack (you have the ball) or defend against it. */
export type LabMode = 'watch' | 'attack' | 'defend'

export interface LabResults {
  attempts: number
  outcomes: Record<ScenarioOutcome, number>
  /** Attempts in which the scenario's rotation was started / completed. */
  rotationStarted: number
  rotationCompleted: number
}

/** Tactical Lab (Milestone 6, stage 4): a scenario sandbox on the match screen. */
export interface LabState {
  scenario: ScenarioId
  mode: LabMode
  /** Simulation speed (1 = real time). */
  speed: number
  /** Start the scenario again automatically after each attempt. */
  autoRepeat: boolean
  /** The attacking team's formation and rotations, the defending team's pressing height. */
  formation: Formation
  rotations: boolean
  pressing: PressingHeight
  /** The attacking team's rotation style and priorities (kept across scenarios). */
  rotation: RotationSettings
  /** Demonstration: only the scenario's own move may be selected (teaching); off = normal selection. */
  demo: boolean
  /** Drill defence: computer defenders move and mark but do not win the ball (practise the move). */
  drill: boolean
  /** An own set-piece routine tried in place of the scenario's routine (null: the scenario's). */
  ownRoutine: RoutineRef | null
  /** A drawn rotation or situation tried (its spots, its opening pass; null: none). */
  ownRotation: DrawingRef | null
  /** Bumped to start the scenario again. */
  resetNonce: number
  results: LabResults
  /** Training mode (M8): the Lab with the training drills and a simple panel. */
  training: boolean
  /** Power-play scenario: the attackers' 5 v 4 shape and the defenders' 4 v 5 zone (kept across scenarios). */
  ppShape: PowerPlayShape
  ppDefence: PowerPlayDefence
}

export function emptyLabResults(): LabResults {
  return {
    attempts: 0,
    outcomes: { goal: 0, conceded: 0, saved: 0, out: 0, lost: 0, timeout: 0 },
    rotationStarted: 0,
    rotationCompleted: 0,
  }
}

/** An own set-piece routine, or the edited version of a library one. */
export interface RoutineRef {
  kind: SetPieceKind
  id: DrawnRoutineId
}
/** Which drawing: of a formation, or a situation. */
export type DrawingGroup = Formation | 'situations'
export interface DrawingRef {
  group: DrawingGroup
  id: DrawnRotationId | SituationId
}

/** The saved drawing (undefined: none; a library one is then the original). */
export function savedDrawing(all: CustomRotations, ref: DrawingRef): CustomRotation | undefined {
  return (all[ref.group] as Partial<Record<string, CustomRotation>> | undefined)?.[ref.id]
}

function labFor(id: ScenarioId, prev?: LabState): LabState {
  const sc = SCENARIOS[id]
  return {
    scenario: id,
    mode: prev?.mode ?? 'watch',
    speed: prev?.speed ?? 1,
    autoRepeat: prev?.autoRepeat ?? true,
    formation: sc.attackFormation,
    rotations: prev?.rotations ?? true,
    pressing: sc.defendPressing,
    rotation: prev?.rotation ?? sanitizeRotationSettings(DEFAULT_ROTATION_SETTINGS),
    demo: prev?.demo ?? true,
    drill: prev?.drill ?? true,
    ownRoutine: null,
    ownRotation: null,
    resetNonce: (prev?.resetNonce ?? 0) + 1,
    results: emptyLabResults(),
    training: prev?.training ?? false,
    ppShape: prev?.ppShape ?? '3-2',
    ppDefence: prev?.ppDefence ?? 'auto',
  }
}

export interface UiState {
  screen: 'title' | 'setup' | 'match' | 'tournament' | 'career'
  lang: Lang
  paused: boolean
  /** A replay on screen (M8b): the match is held while it plays. */
  replay: ReplayUi | null
  /** Show a replay after each goal (remembered). */
  autoReplay: boolean
  showHelp: boolean
  cameraPreset: CameraPresetId
  /** Player control preferences (persisted; applied to the running match immediately). */
  controls: ControlOptions
  /** Presentation: keep your team attacking up the screen in both halves. */
  keepAttackingUp: boolean
  /** Player visual size (1 = true size; larger values improve readability). */
  playerScale: number
  /** Sound volume 0..1 (0: muted). */
  volume: number
  /** Quick Match setup (persisted). */
  quickMatch: QuickMatchSetup
  /** Spectator mode: how fast the match runs (1 = real time; not persisted). */
  watchSpeed: number
  /** The player's own saved tactics (Tactical editor; persisted, `TACTIC_SLOT_COUNT` slots, null: empty). */
  tacticSlots: (SavedTactic | null)[]
  /** Keyboard bindings (persisted). */
  keyBindings: KeyBindings
  /** Camera Lab: the player's custom camera (persisted) and whether the lab panel is open. */
  customCamera: CameraSettings
  cameraLabOpen: boolean
  /** Radar / minimap on screen (persisted). */
  showRadar: boolean
  /** Controller vibration on (persisted; X1.8). */
  vibration: boolean
  /** Graphics quality (persisted; applied when a match starts). */
  graphics: GraphicsPreset
  /** Result of the finished match (end screen), or null. */
  result: MatchResult | null
  /** Half-time screen (the match waits for it), or null. */
  halftime: MatchResult | null
  /** Tactical Lab state while the lab is open (the match screen runs scenarios), else null. */
  lab: LabState | null
  /** The set-piece editor dialog (Tactical Lab) is open: the Lab waits behind it. */
  routineEditorOpen: boolean
  routineEditorItem: RoutineRef | null
  /** The rotation editor dialog (Tactical Lab) is open: the Lab waits behind it. */
  rotationEditorOpen: boolean
  rotationEditorItem: DrawingRef | null
  /** Key 7: AI debug overlay (intentions, marking, rotations; pitch control on the radar). */
  aiDebug: boolean
  matchKey: number
  hud: HudState
  flash: Flash | null
  squad: SquadInfo | null
  setSquad(squad: SquadInfo | null): void
  /** A substitution asked for in the pause menu; GameSession turns it into a `Substitute` command. */
  subRequest: { outId: number; inProfileId: number } | null
  requestSubstitution(outId: number, inProfileId: number): void
  /** Take the offered substitutions at a stoppage: the suggested ones or the whole line. */
  quickSubRequest: { kind: 'suggested' | 'line'; n: number } | null
  requestQuickSub(kind: 'suggested' | 'line'): void
  setLang(lang: Lang): void
  startMatch(): void
  restartMatch(): void
  quitToTitle(): void
  setPaused(p: boolean): void
  /** Opens a replay: `goal` after a goal, `manual` from the pause menu (back to it when closed). */
  startReplay(kind: ReplayUi['kind']): void
  updateReplay(patch: Partial<Omit<ReplayUi, 'kind'>>): void
  closeReplay(): void
  setAutoReplay(v: boolean): void
  toggleHelp(): void
  setCameraPreset(id: CameraPresetId): void
  setControls(c: Partial<ControlOptions>): void
  setKeepAttackingUp(v: boolean): void
  setPlayerScale(v: number): void
  setVolume(v: number): void
  setQuickMatch(q: Partial<QuickMatchSetup>): void
  setWatchSpeed(v: number): void
  /** Save the human team's current tactics into slot `i` under `name`. */
  saveTacticSlot(i: number, name: string): void
  /** Take the tactics of slot `i` into use (a running match gets them as `SetTactics`). */
  loadTacticSlot(i: number): void
  setCustomCamera(c: Partial<CameraSettings>): void
  toggleCameraLab(): void
  setShowRadar(v: boolean): void
  setVibration(v: boolean): void
  setGraphics(g: GraphicsPreset): void
  setKeyBinding(action: InputAction, code: string): void
  resetKeyBindings(): void
  openSetup(): void
  setResult(r: MatchResult | null): void
  setHalftime(r: MatchResult | null): void
  setHud(h: Partial<HudState>): void
  showFlash(f: Flash | null): void
  openLab(): void
  /** Training mode (M8): a drill against the keeper, no clock (the Lab without its tactics). */
  openTraining(drill?: TrainingDrillId): void
  /** Change Lab settings; a new scenario resets its tactics and results, a new mode rebuilds the match. */
  setLab(
    patch: Partial<
      Pick<
        LabState,
        | 'scenario'
        | 'mode'
        | 'speed'
        | 'ppShape'
        | 'ppDefence'
        | 'autoRepeat'
        | 'formation'
        | 'rotations'
        | 'pressing'
        | 'rotation'
        | 'demo'
        | 'drill'
      >
    >,
  ): void
  resetLabScenario(): void
  /** Open or close the editor (`item`: on this drawing). */
  setRoutineEditor(open: boolean, item?: RoutineRef): void
  setRotationEditor(open: boolean, item?: DrawingRef): void
  /** Store a drawing (null: remove it; a library one is the original again). */
  saveCustomRotation(ref: DrawingRef, rotation: CustomRotation | null): void
  /** Play an own rotation in the Lab (from its drawn spots) and close the editor. */
  tryOwnRotation(ref: DrawingRef): void
  /** Store an own routine (null: delete it). */
  saveCustomRoutine(kind: SetPieceKind, id: DrawnRoutineId, routine: CustomRoutine | null): void
  /** Play an own routine in the Lab (its set piece's scenario) and close the editor. */
  tryOwnRoutine(kind: SetPieceKind, id: DrawnRoutineId): void
  recordLabAttempt(outcome: ScenarioOutcome, rotationStarted: boolean, rotationCompleted: boolean): void
  clearLabResults(): void
  toggleAiDebug(): void
}

const LANG_KEY = 'ftw.lang'
const CAMERA_KEY = 'ftw.camera'
const CONTROLS_KEY = 'ftw.controls'
const PRESENTATION_KEY = 'ftw.keepAttackingUp'
const AUTO_REPLAY_KEY = 'ftw.autoReplay'
const PLAYER_SCALE_KEY = 'ftw.playerScale'
const VOLUME_KEY = 'ftw.volume'
const KEYS_KEY = 'ftw.keys'
const CUSTOM_CAMERA_KEY = 'ftw.customCamera'
const RADAR_KEY = 'ftw.radar'
const VIBRATION_KEY = 'ftw.vibration'
const GRAPHICS_KEY = 'ftw.graphics'

function loadCustomCamera(): CameraSettings {
  try {
    const raw = platform.storage.get(CUSTOM_CAMERA_KEY)
    if (raw) return sanitizeCustomCamera(JSON.parse(raw))
  } catch {
    /* storage unavailable or invalid JSON */
  }
  return sanitizeCustomCamera(null)
}

function loadVibration(): boolean {
  try {
    return EXPERIMENT.vibration && platform.storage.get(VIBRATION_KEY) !== 'false'
  } catch {
    return EXPERIMENT.vibration
  }
}

function loadRadar(): boolean {
  try {
    return platform.storage.get(RADAR_KEY) !== 'false'
  } catch {
    return true
  }
}

function loadGraphics(): GraphicsPreset {
  try {
    const v = platform.storage.get(GRAPHICS_KEY)
    if (isGraphicsPreset(v)) return v
  } catch {
    /* storage unavailable */
  }
  return 'high'
}

function loadKeyBindings(): KeyBindings {
  try {
    const raw = platform.storage.get(KEYS_KEY)
    if (raw) return sanitizeBindings(JSON.parse(raw))
  } catch {
    /* storage unavailable or invalid JSON */
  }
  return defaultBindings()
}

function loadVolume(): number {
  let v = 0.8
  try {
    const raw = platform.storage.get(VOLUME_KEY)
    const n = raw === null ? NaN : Number(raw)
    if (Number.isFinite(n)) v = Math.min(1, Math.max(0, n))
  } catch {
    /* default */
  }
  setAudioVolume(v)
  return v
}

function loadPlayerScale(): number {
  try {
    const v = Number(platform.storage.get(PLAYER_SCALE_KEY))
    if ((PLAYER_SCALE_OPTIONS as readonly number[]).includes(v)) return v
  } catch {
    /* default */
  }
  return 1.12
}
const QUICK_KEY = 'ftw.quickMatch'
/** A match's seed is this plus `matchKey` (App), so the setup screen can name the next match's squad. */
export const MATCH_SEED_BASE = 20261124

const DEFAULT_QUICK: QuickMatchSetup = {
  homeIndex: 0,
  awayIndex: 1,
  halfMinutes: 3,
  effectiveClock: true,
  difficulty: 'normal',
  arena: 'classic',
  formation: '3-1',
  pressing: 'mid',
  setPieces: { ...DEFAULT_SET_PIECES },
  flyingKeeper: 'off',
  powerPlayShape: '3-2',
  powerPlayDefence: 'auto',
  rotation: sanitizeRotationSettings(DEFAULT_ROTATION_SETTINGS),
  lineup: defaultLineup(),
  instructions: {},
  customShape: null,
  pressTuning: null,
  customRoutines: {},
  customRotations: {},
  spectate: false,
  coach: false,
  coachAutoSubs: true,
}

/** Saved pressing fine-tuning: numbers within the limits, known triggers; all neutral is none. */
export function sanitizePressTuning(v: unknown): PressTuning | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Partial<PressTuning>
  const num = (n: unknown, lim: number) =>
    typeof n === 'number' && Number.isFinite(n) ? Math.max(-lim, Math.min(lim, Math.round(n))) : 0
  const off = Array.isArray(o.off)
    ? PRESS_TRIGGER_KINDS.filter((k) => (o.off as unknown[]).includes(k))
    : ([] as PressTriggerId[])
  const t = {
    line: num(o.line, PRESS_TUNING_LIMIT.line),
    engage: num(o.engage, PRESS_TUNING_LIMIT.engage),
    off,
  }
  return t.line === 0 && t.engage === 0 && off.length === 0 ? null : t
}

/** Editor limits of a custom spot (team-relative): inside the court, out of the own goal area. */
export const CUSTOM_SPOT = { lateral: 0.92, minDepth: 0.15, maxDepth: 0.93 } as const

/** A saved custom shape: a known formation and in-range spots; anything else is no custom shape. */
export function sanitizeCustomShape(v: unknown): CustomShape | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Partial<CustomShape>
  if (!FORMATIONS.includes(o.formation as Formation) || !o.spots || typeof o.spots !== 'object') return null
  const spots: CustomShape['spots'] = {}
  for (const r of OUTFIELD_ROLES) {
    const s = (o.spots as Record<string, unknown>)[r] as { lateral?: unknown; depth?: unknown } | undefined
    if (!s || typeof s.lateral !== 'number' || typeof s.depth !== 'number') continue
    if (!Number.isFinite(s.lateral) || !Number.isFinite(s.depth)) continue
    spots[r] = {
      lateral: Math.max(-CUSTOM_SPOT.lateral, Math.min(CUSTOM_SPOT.lateral, s.lateral)),
      depth: Math.max(CUSTOM_SPOT.minDepth, Math.min(CUSTOM_SPOT.maxDepth, s.depth)),
    }
  }
  return Object.keys(spots).length ? { formation: o.formation as Formation, spots } : null
}

/** Saved position instructions: known positions with a known duty other than `normal`. */
export function sanitizeInstructions(v: unknown): PositionInstructions {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const out: PositionInstructions = {}
  for (const r of OUTFIELD_ROLES) {
    const d = o[r]
    if (DUTIES.includes(d as Duty) && d !== 'normal') out[r] = d as Duty
  }
  return out
}

function loadQuickMatch(teamCount = TEAM_LIBRARY.length): QuickMatchSetup {
  try {
    const raw = platform.storage.get(QUICK_KEY)
    if (raw) {
      const v = JSON.parse(raw) as Partial<QuickMatchSetup>
      const idx = (n: unknown, d: number) => (typeof n === 'number' && n >= 0 && n < teamCount ? n : d)
      const q: QuickMatchSetup = {
        homeIndex: idx(v.homeIndex, 0),
        awayIndex: idx(v.awayIndex, 1),
        halfMinutes: HALF_LENGTH_OPTIONS.includes(v.halfMinutes as HalfLengthMinutes)
          ? (v.halfMinutes as HalfLengthMinutes)
          : 3,
        effectiveClock: typeof v.effectiveClock === 'boolean' ? v.effectiveClock : true,
        difficulty: isDifficulty(v.difficulty) ? v.difficulty : 'normal',
        arena: isArenaId(v.arena) ? v.arena : 'classic',
        formation: FORMATIONS.includes(v.formation as Formation) ? (v.formation as Formation) : '3-1',
        pressing: PRESSING_HEIGHTS.includes(v.pressing as PressingHeight)
          ? (v.pressing as PressingHeight)
          : 'mid',
        setPieces: sanitizeSetPieces(v.setPieces),
        flyingKeeper: FLYING_KEEPER_MODES.includes(v.flyingKeeper as FlyingKeeperMode)
          ? (v.flyingKeeper as FlyingKeeperMode)
          : 'off',
        powerPlayShape: POWER_PLAY_SHAPES.includes(v.powerPlayShape as PowerPlayShape)
          ? (v.powerPlayShape as PowerPlayShape)
          : '3-2',
        powerPlayDefence: POWER_PLAY_DEFENCES.includes(v.powerPlayDefence as PowerPlayDefence)
          ? (v.powerPlayDefence as PowerPlayDefence)
          : 'auto',
        rotation: sanitizeRotationSettings(v.rotation),
        lineup: sanitizeLineup(v.lineup),
        instructions: sanitizeInstructions(v.instructions),
        customShape: sanitizeCustomShape(v.customShape),
        pressTuning: sanitizePressTuning(v.pressTuning),
        customRoutines: sanitizeCustomRoutines(v.customRoutines),
        customRotations: sanitizeCustomRotations(v.customRotations),
        spectate: v.spectate === true,
        coach: v.coach === true && v.spectate !== true,
        coachAutoSubs: v.coachAutoSubs !== false,
      }
      if (q.homeIndex === q.awayIndex) q.awayIndex = (q.homeIndex + 1) % teamCount
      return q
    }
  } catch {
    /* use defaults */
  }
  return {
    ...DEFAULT_QUICK,
    setPieces: { ...DEFAULT_SET_PIECES },
    rotation: sanitizeRotationSettings(DEFAULT_ROTATION_SETTINGS),
    instructions: {},
    customShape: null,
    pressTuning: null,
    customRoutines: {},
    customRotations: {},
  }
}

const TACTIC_SLOTS_KEY = 'ftw.tacticSlots'
export const TACTIC_SLOT_COUNT = 3
export const TACTIC_NAME_MAX = 24

/** A saved tactic: the human team's tactics settings under a name of the player's own. */
export type SavedTactic = { name: string } & Pick<
  QuickMatchSetup,
  | 'formation'
  | 'pressing'
  | 'setPieces'
  | 'flyingKeeper'
  | 'powerPlayShape'
  | 'powerPlayDefence'
  | 'rotation'
  | 'instructions'
  | 'customShape'
  | 'pressTuning'
  | 'customRoutines'
  | 'customRotations'
>

/** One stored slot; anything malformed falls back to the defaults, a non-object is an empty slot. */
export function sanitizeTacticSlot(v: unknown): SavedTactic | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Partial<SavedTactic>
  return {
    name: typeof o.name === 'string' ? o.name.slice(0, TACTIC_NAME_MAX) : '',
    formation: FORMATIONS.includes(o.formation as Formation) ? (o.formation as Formation) : '3-1',
    pressing: PRESSING_HEIGHTS.includes(o.pressing as PressingHeight)
      ? (o.pressing as PressingHeight)
      : 'mid',
    setPieces: sanitizeSetPieces(o.setPieces),
    flyingKeeper: FLYING_KEEPER_MODES.includes(o.flyingKeeper as FlyingKeeperMode)
      ? (o.flyingKeeper as FlyingKeeperMode)
      : 'off',
    powerPlayShape: POWER_PLAY_SHAPES.includes(o.powerPlayShape as PowerPlayShape)
      ? (o.powerPlayShape as PowerPlayShape)
      : '3-2',
    powerPlayDefence: POWER_PLAY_DEFENCES.includes(o.powerPlayDefence as PowerPlayDefence)
      ? (o.powerPlayDefence as PowerPlayDefence)
      : 'auto',
    rotation: sanitizeRotationSettings(o.rotation),
    instructions: sanitizeInstructions(o.instructions),
    customShape: sanitizeCustomShape(o.customShape),
    pressTuning: sanitizePressTuning(o.pressTuning),
    customRoutines: sanitizeCustomRoutines(o.customRoutines),
    customRotations: sanitizeCustomRotations(o.customRotations),
  }
}

function loadTacticSlots(): (SavedTactic | null)[] {
  let raw: unknown = null
  try {
    raw = JSON.parse(platform.storage.get(TACTIC_SLOTS_KEY) ?? 'null')
  } catch {
    /* empty slots */
  }
  const list = Array.isArray(raw) ? raw : []
  return Array.from({ length: TACTIC_SLOT_COUNT }, (_, i) => sanitizeTacticSlot(list[i]))
}

function loadFlag(key: string, fallback: boolean): boolean {
  try {
    const v = platform.storage.get(key)
    return v === null ? fallback : v !== 'false'
  } catch {
    return fallback
  }
}

function loadKeepAttackingUp(): boolean {
  try {
    return platform.storage.get(PRESENTATION_KEY) !== 'false'
  } catch {
    return true
  }
}

function save(key: string, value: string): void {
  try {
    platform.storage.set(key, value)
  } catch {
    /* ignore */
  }
}

function loadControls(): ControlOptions {
  try {
    const raw = platform.storage.get(CONTROLS_KEY)
    if (raw) {
      const v = JSON.parse(raw) as Partial<ControlOptions>
      return {
        ...DEFAULT_CONTROL_OPTIONS,
        ...(isDefensiveSwitchMode(v.defensiveSwitch) ? { defensiveSwitch: v.defensiveSwitch } : {}),
        ...(isPassAssistMode(v.passAssist) ? { passAssist: v.passAssist } : {}),
        ...(typeof v.goalCelebration === 'boolean' ? { goalCelebration: v.goalCelebration } : {}),
      }
    }
  } catch {
    /* storage unavailable or invalid JSON: use defaults */
  }
  return { ...DEFAULT_CONTROL_OPTIONS }
}

function loadLang(): Lang {
  try {
    const v = platform.storage.get(LANG_KEY)
    if (v === 'fi' || v === 'en') return v
    return navigator.language?.toLowerCase().startsWith('fi') ? 'fi' : 'en'
  } catch {
    return 'en'
  }
}

function loadCamera(): CameraPresetId {
  try {
    const v = platform.storage.get(CAMERA_KEY)
    if ((CAMERA_PRESET_ORDER as (string | null)[]).includes(v)) return v as CameraPresetId
  } catch {
    /* storage unavailable */
  }
  return 'verticalSmart'
}

export const useUi = create<UiState>((set, get) => ({
  screen: 'title',
  lang: loadLang(),
  paused: false,
  replay: null,
  autoReplay: loadFlag(AUTO_REPLAY_KEY, true),
  showHelp: false,
  cameraPreset: loadCamera(),
  controls: loadControls(),
  keepAttackingUp: loadKeepAttackingUp(),
  playerScale: loadPlayerScale(),
  volume: loadVolume(),
  quickMatch: loadQuickMatch(),
  watchSpeed: 1,
  tacticSlots: loadTacticSlots(),
  keyBindings: loadKeyBindings(),
  customCamera: loadCustomCamera(),
  cameraLabOpen: false,
  showRadar: loadRadar(),
  vibration: loadVibration(),
  graphics: loadGraphics(),
  result: null,
  halftime: null,
  lab: null,
  routineEditorOpen: false,
  routineEditorItem: null,
  rotationEditorOpen: false,
  rotationEditorItem: null,
  aiDebug: false,
  matchKey: 0,
  hud: {
    homeName: '',
    awayName: '',
    homeShort: '',
    awayShort: '',
    homeColor: '#1f5fbf',
    awayColor: '#d23a2f',
    score: [0, 0],
    clock: 0,
    phase: 'restart',
    restartType: null,
    fouls: [0, 0],
    shortHanded: [null, null],
    half: 1,
    controlledName: null,
    controlledNumber: null,
    controlledRole: null,
    controlledStamina: null,
    controlledShift: null,
    opponentCarrier: null,
    shotCharge: 0,
    restartCountdown: null,
    keeperCountdown: null,
    keeperHands: false,
    fourSeconds: null,
    quickSubs: null,
  },
  flash: null,
  setLang: (lang) => {
    try {
      platform.storage.set(LANG_KEY, lang)
    } catch {
      /* ignore */
    }
    set({ lang })
  },
  startMatch: () =>
    set((s) => ({
      screen: 'match',
      paused: false,
      matchKey: s.matchKey + 1,
      flash: null,
      result: null,
      halftime: null,
      replay: null,
      lab: null,
    })),
  restartMatch: () =>
    set((s) => ({
      paused: false,
      matchKey: s.matchKey + 1,
      flash: null,
      result: null,
      halftime: null,
      replay: null,
    })),
  quitToTitle: () =>
    set({
      screen: 'title',
      paused: false,
      flash: null,
      result: null,
      halftime: null,
      replay: null,
      cameraLabOpen: false,
      lab: null,
    }),
  setPaused: (paused) => set({ paused }),
  startReplay: (kind) =>
    set({
      paused: false,
      replay: {
        kind,
        playing: true,
        speed: kind === 'goal' ? 0.5 : 1,
        view: 'tv',
        pos: 0,
        end: 0,
        seek: null,
      },
    }),
  updateReplay: (patch) => set((s) => (s.replay ? { replay: { ...s.replay, ...patch } } : {})),
  closeReplay: () => set((s) => ({ replay: null, paused: s.replay?.kind === 'manual' })),
  setAutoReplay: (autoReplay) => {
    save(AUTO_REPLAY_KEY, String(autoReplay))
    set({ autoReplay })
  },
  toggleHelp: () => set((s) => ({ showHelp: !s.showHelp })),
  setCameraPreset: (cameraPreset) => {
    try {
      platform.storage.set(CAMERA_KEY, cameraPreset)
    } catch {
      /* ignore */
    }
    set({ cameraPreset })
  },
  setControls: (c) =>
    set((s) => {
      const controls = { ...s.controls, ...c }
      try {
        platform.storage.set(CONTROLS_KEY, JSON.stringify(controls))
      } catch {
        /* ignore */
      }
      return { controls }
    }),
  setVolume: (v) => {
    const volume = Math.round(Math.min(1, Math.max(0, v)) * 20) / 20
    save(VOLUME_KEY, String(volume))
    setAudioVolume(volume)
    set({ volume })
  },
  setPlayerScale: (playerScale) => {
    save(PLAYER_SCALE_KEY, String(playerScale))
    set({ playerScale })
  },
  setKeepAttackingUp: (keepAttackingUp) => {
    save(PRESENTATION_KEY, String(keepAttackingUp))
    set({ keepAttackingUp })
  },
  setQuickMatch: (q) =>
    set((s) => {
      const quickMatch = { ...s.quickMatch, ...q }
      save(QUICK_KEY, JSON.stringify(quickMatch))
      return { quickMatch }
    }),
  saveTacticSlot: (i, name) =>
    set((s) => {
      if (i < 0 || i >= TACTIC_SLOT_COUNT) return {}
      const q = s.quickMatch
      const tacticSlots = [...s.tacticSlots]
      tacticSlots[i] = {
        name: name.trim().slice(0, TACTIC_NAME_MAX),
        formation: q.formation,
        pressing: q.pressing,
        setPieces: sanitizeSetPieces(q.setPieces),
        flyingKeeper: q.flyingKeeper,
        powerPlayShape: q.powerPlayShape,
        powerPlayDefence: q.powerPlayDefence,
        rotation: sanitizeRotationSettings(q.rotation),
        instructions: { ...q.instructions },
        customShape: sanitizeCustomShape(q.customShape),
        pressTuning: sanitizePressTuning(q.pressTuning),
        customRoutines: sanitizeCustomRoutines(q.customRoutines),
        customRotations: sanitizeCustomRotations(q.customRotations),
      }
      save(TACTIC_SLOTS_KEY, JSON.stringify(tacticSlots))
      return { tacticSlots }
    }),
  loadTacticSlot: (i) => {
    const slot = get().tacticSlots[i]
    if (!slot) return
    const { name: _name, ...tactics } = slot
    get().setQuickMatch({
      ...tactics,
      setPieces: sanitizeSetPieces(tactics.setPieces),
      instructions: { ...tactics.instructions },
    })
  },
  setCustomCamera: (c) =>
    set((s) => {
      const customCamera = sanitizeCustomCamera({ ...s.customCamera, ...c })
      save(CUSTOM_CAMERA_KEY, JSON.stringify(customCamera))
      return { customCamera }
    }),
  toggleCameraLab: () => set((s) => ({ cameraLabOpen: !s.cameraLabOpen })),
  setWatchSpeed: (watchSpeed) => set({ watchSpeed }),
  setShowRadar: (showRadar) => {
    save(RADAR_KEY, String(showRadar))
    set({ showRadar })
  },
  setVibration: (vibration) => {
    save(VIBRATION_KEY, String(vibration))
    set({ vibration })
  },
  setGraphics: (graphics) => {
    save(GRAPHICS_KEY, graphics)
    set({ graphics })
  },
  setKeyBinding: (action, code) =>
    set((s) => {
      const keyBindings = rebind(s.keyBindings, action, code)
      save(KEYS_KEY, JSON.stringify(keyBindings))
      return { keyBindings }
    }),
  resetKeyBindings: () => {
    save(KEYS_KEY, JSON.stringify(defaultBindings()))
    set({ keyBindings: defaultBindings() })
  },
  openSetup: () => set({ screen: 'setup', paused: false, flash: null, result: null, halftime: null }),
  setResult: (result) => set({ result }),
  setHalftime: (halftime) => set({ halftime }),
  setHud: (h) => set((s) => ({ hud: { ...s.hud, ...h } })),
  showFlash: (flash) => set({ flash }),
  squad: null,
  setSquad: (squad) => set({ squad }),
  subRequest: null,
  requestSubstitution: (outId, inProfileId) => set({ subRequest: { outId, inProfileId } }),
  quickSubRequest: null,
  requestQuickSub: (kind) => set((s) => ({ quickSubRequest: { kind, n: (s.quickSubRequest?.n ?? 0) + 1 } })),
  openLab: () =>
    set((s) => ({
      screen: 'match',
      paused: false,
      matchKey: s.matchKey + 1,
      flash: null,
      result: null,
      halftime: null,
      replay: null,
      cameraLabOpen: false,
      lab: s.lab && !s.lab.training ? labFor(s.lab.scenario, s.lab) : labFor('twoOnKeeper'),
    })),
  openTraining: (drill = 'shooting') =>
    set((s) => {
      const d = TRAINING_DRILLS.find((x) => x.id === drill) ?? TRAINING_DRILLS[0]!
      const mode: LabMode = d.defend ? 'defend' : 'attack'
      const lab: LabState = {
        ...labFor(d.scenario),
        mode,
        drill: false,
        demo: false,
        rotations: false,
        autoRepeat: true,
        training: true,
      }
      // (Another side for the human: the match is rebuilt; otherwise the drill starts again in place.)
      const rebuild = !s.lab || s.lab.mode !== mode || s.screen !== 'match'
      return {
        screen: 'match',
        paused: false,
        matchKey: rebuild ? s.matchKey + 1 : s.matchKey,
        flash: null,
        result: null,
        halftime: null,
        replay: null,
        cameraLabOpen: false,
        lab: rebuild ? lab : { ...lab, resetNonce: s.lab!.resetNonce + 1 },
      }
    }),
  setLab: (patch) =>
    set((s) => {
      if (!s.lab) return {}
      if (patch.scenario && (patch.scenario !== s.lab.scenario || s.lab.ownRoutine || s.lab.ownRotation)) {
        // A new scenario: its own tactics, fresh results, started at once.
        return {
          lab: { ...labFor(patch.scenario, s.lab), ...omit(patch, 'scenario', 'formation', 'pressing') },
        }
      }
      const lab = { ...s.lab, ...patch }
      // A different mode changes who the human controls: the match is rebuilt with the new setup.
      if (patch.mode && patch.mode !== s.lab.mode)
        return { lab: { ...lab, results: emptyLabResults() }, matchKey: s.matchKey + 1 }
      return { lab }
    }),
  setRoutineEditor: (routineEditorOpen, routineEditorItem) =>
    set({ routineEditorOpen, routineEditorItem: routineEditorItem ?? null }),
  saveCustomRoutine: (kind, id, routine) => {
    const cur = get().quickMatch.customRoutines
    const list = { ...cur[kind] }
    if (routine) list[id] = routine
    else delete list[id]
    get().setQuickMatch({ customRoutines: sanitizeCustomRoutines({ ...cur, [kind]: list }) })
  },
  tryOwnRoutine: (kind, id) =>
    set((s) =>
      s.lab
        ? {
            lab: { ...labFor(ROUTINE_SCENARIO[kind], s.lab), ownRoutine: { kind, id } },
            routineEditorOpen: false,
          }
        : {},
    ),
  setRotationEditor: (rotationEditorOpen, rotationEditorItem) =>
    set({ rotationEditorOpen, rotationEditorItem: rotationEditorItem ?? null }),
  saveCustomRotation: ({ group, id }, rotation) => {
    const cur = get().quickMatch.customRotations
    const list = { ...cur[group] } as Record<string, CustomRotation>
    if (rotation) list[id] = rotation
    else delete list[id]
    get().setQuickMatch({ customRotations: sanitizeCustomRotations({ ...cur, [group]: list }) })
  },
  tryOwnRotation: ({ group, id }) =>
    set((s) =>
      s.lab
        ? {
            lab: {
              ...labFor(drawingScenario(group, id), s.lab),
              ...(group === 'situations' ? {} : { formation: group }),
              demo: true,
              ownRotation: { group, id },
            },
            rotationEditorOpen: false,
          }
        : {},
    ),
  resetLabScenario: () => set((s) => (s.lab ? { lab: { ...s.lab, resetNonce: s.lab.resetNonce + 1 } } : {})),
  recordLabAttempt: (outcome, started, completed) =>
    set((s) => {
      if (!s.lab) return {}
      const r = s.lab.results
      return {
        lab: {
          ...s.lab,
          results: {
            attempts: r.attempts + 1,
            outcomes: { ...r.outcomes, [outcome]: r.outcomes[outcome] + 1 },
            rotationStarted: r.rotationStarted + (started ? 1 : 0),
            rotationCompleted: r.rotationCompleted + (completed ? 1 : 0),
          },
        },
      }
    }),
  clearLabResults: () => set((s) => (s.lab ? { lab: { ...s.lab, results: emptyLabResults() } } : {})),
  toggleAiDebug: () => set((s) => ({ aiDebug: !s.aiDebug })),
}))

function omit<T extends object, K extends keyof T>(o: T, ...keys: K[]): Omit<T, K> {
  const out = { ...o }
  for (const k of keys) delete out[k]
  return out
}
