import { playRumble, rumbleFor } from '../input/Vibration'
import { CAMERA_PRESET_ORDER, type CameraPresetId } from '../camera/CameraSettings'
import { TEAM_LIBRARY } from '../data/teams'
import { InputManager } from '../input/InputManager'
import { ThreeRenderer, graphicsFromUrl } from '../rendering/ThreeRenderer'
import { Radar } from '../rendering/Radar'
import { PITCH_GRID, pitchControl } from '../ai/spatial/PitchControl'
import type { MatchEvent } from '../simulation/Events'
import { MatchSimulation } from '../simulation/MatchSimulation'
import { copySnapshot, createSnapshot, writeSnapshot, type MatchSnapshot } from '../simulation/MatchSnapshot'
import { BREAK, DT, HANDS, MAX_FRAME_TIME, RESTART } from '../simulation/SimulationConfig'
import { playEndSignal, primeEndSignal } from '../audio/endSignal'
import { playEventSounds, primeCrowd, setCrowd, setCrowdSize, stopCrowd } from '../audio/matchSounds'
import { ReplayRecorder, type ReplayClip, type ReplayView } from './Replay'
import { MatchAnalysisRecorder } from './matchAnalysis'
import { ARENAS } from '../rendering/arenas'
import type { Command } from '../simulation/Commands'
import { opponentTactics } from '../ai/team/opponentTactics'
import { officialTime } from '../simulation/MatchRules'
import { rotationSummary } from './rotationSummary'
import { quickSubOffer, type QuickSubOffer } from './quickSubs'
import { playerRating } from './playerRating'
import { formatClock } from '../ui/formatClock'
import { useCareer } from '../ui/careerStore'
import {
  savedDrawing,
  useUi,
  type DrawingRef,
  type HudState,
  type LabState,
  type MatchResult,
  type QuickSubsView,
} from '../ui/store'
import { AIDebugOverlay, type DebugLabels } from '../rendering/AIDebugOverlay'
import { SCENARIOS, applyScenario, demoPriorities, scenarioOutcome } from '../lab/scenarios'
import { drawingAttempt, routineAttempt, routineOpponentSpots } from '../lab/drawings'
import { startLabSituation } from '../ai/team/rotations'
import { BUILT_IN_ROTATIONS } from '../ai/team/customRotations'
import {
  PATTERN_KINDS,
  type PatternKind,
  type RotationKind,
  type RotationSettings,
} from '../ai/team/rotationLibrary'
import { profileById, type PlayerProfile, type TeamId } from '../simulation/MatchState'
import {
  type SituationId,
  OUTFIELD_ROLES,
  mergeTactics,
  type PressingHeight,
  type TeamTactics,
} from '../simulation/Tactics'
import { DICTIONARIES, translate, type TranslationKey } from '../localization/i18n'

/** Tactical Lab: pause (ticks) between an attempt's outcome and the next start. */
const LAB_REPEAT_PAUSE_TICKS = Math.round(1.4 / DT)
/** Coach mode: the keys that set the pressing height. */
const COACH_PRESS_KEYS: Partial<Record<string, PressingHeight>> = {
  Digit1: 'low',
  Digit2: 'mid',
  Digit3: 'high',
}

/** Ticks the opponent carrier's card stays up after he releases the ball (0.6 s). */
const OPPONENT_CARD_HOLD_TICKS = Math.round(0.6 / DT)

function hex(n: number): string {
  return `#${n.toString(16).padStart(6, '0')}`
}

/** Debug/test hook (read-only views of the authoritative state). */
export interface DebugHook {
  getState: () => MatchSimulation['state']
  eventCounts: Record<string, number>
  frameTimeMs: number
  drawCalls: number
  /** Dev builds only: the live camera, for visual inspection (e.g. camera.zoom). */
  camera?: unknown
  /** Dev builds only: the 3D scene (e.g. to check the players' drawn size). */
  scene?: unknown
}

declare global {
  interface Window {
    __FTW__?: DebugHook
  }
}

/**
 * Fixed-timestep game loop: simulation at 60 Hz, rendering at display rate with interpolation
 * between the last two snapshots. Bounded catch-up after tab inactivity; auto-pause when hidden.
 */
export class GameSession {
  readonly sim: MatchSimulation
  private readonly renderer: ThreeRenderer
  private readonly input: InputManager
  private readonly prev: MatchSnapshot
  private readonly curr: MatchSnapshot
  private accumulator = 0
  /** End of a half or the match signalled (siren): its screen opens once the players have walked off. */
  private breakPending: 'half' | 'full' | null = null
  /** How loud the hall's crowd is (a school gym's handful is quiet). */
  private readonly crowdLoudness: number
  /** Shots, passes and possession for the half-time and full-time analysis. */
  private readonly analysis = new MatchAnalysisRecorder()
  /** The last seconds of play, for replays (presentation only). */
  private readonly recorder: ReplayRecorder
  /** The replay on screen and its view. */
  private replayClip: ReplayClip | null = null
  private replayView: ReplayView = 'tv'
  /** Time the finished goal replay has stood on its last frame (s). */
  private replayEndHold = 0
  /** The tick of a goal whose replay is due once the players have started celebrating. */
  private goalReplayTick: number | null = null
  private lastTime = -1
  private raf = 0
  private hudTimer = 0
  private disposed = false
  private readonly debug: DebugHook
  private unsubscribe: () => void
  /** Commands from the UI (e.g. settings changes), injected into the next simulation tick. */
  private pendingCommands: Command[] = []
  /** Substitutions offered at the human team's own restart (see `quickSubOffer`). */
  private quickOffer: QuickSubOffer | null = null
  private readonly radar: Radar
  /** Key 7: AI debug overlay over the main view (and pitch control on the radar). */
  private readonly aiOverlay: AIDebugOverlay
  /** The opponent player last on the ball (HUD card) and the tick he last had it. */
  private lastOpponentCarrier: number | null = null
  private lastOpponentCarrierTick = 0
  /** Tactical Lab: the team with the attacking situation, and the attempt in progress. */
  private readonly labAttackTeam: TeamId = 0
  /** Draws the computer opponent's tactics (a preset per half) for this match. */
  private readonly opponentPick = Math.floor(Math.random() * 1000)
  private labAttempt = {
    sc: SCENARIOS.twoOnKeeper,
    ticks: 0,
    done: false,
    doneTick: 0,
    rotStarted: 0,
    rotCompleted: 0,
  }

  constructor(container: HTMLElement, seed: number) {
    const setup = useUi.getState().quickMatch
    const lab = useUi.getState().lab
    // Tactical Lab: the human attacks (team 0 has the situation), defends (team 1 has it) or watches.
    if (lab) this.labAttackTeam = lab.mode === 'defend' ? 1 : 0
    const defendTeam: TeamId = this.labAttackTeam === 0 ? 1 : 0
    const labTactics: [Partial<TeamTactics>, Partial<TeamTactics>] = [{}, {}]
    if (lab) {
      labTactics[this.labAttackTeam] = {
        formation: lab.formation,
        rotations: lab.rotations,
        ...labRotation(lab),
        ...labAttackPowerPlay(lab),
      }
      labTactics[defendTeam] = {
        pressing: lab.pressing,
        rotations: lab.rotations,
        powerPlayDefence: lab.ppDefence,
      }
    }
    const careerSquads = useCareer.getState().matchSquads()
    this.sim = new MatchSimulation({
      seed,
      home: TEAM_LIBRARY[setup.homeIndex] ?? TEAM_LIBRARY[0]!,
      away: TEAM_LIBRARY[setup.awayIndex] ?? TEAM_LIBRARY[1]!,
      // (Spectator and coach modes: the computer plays both teams.)
      humanTeam: lab ? (lab.mode === 'watch' ? null : 0) : setup.spectate || setup.coach ? null : 0,
      ...(!lab && setup.coach ? { coachTeam: { team: 0 as const, autoSubs: setup.coachAutoSubs } } : {}),
      // (A career match: both clubs' own players.)
      ...(!lab && careerSquads ? { squads: careerSquads } : {}),
      control: useUi.getState().controls,
      // The lab never reaches half-time.
      rules: lab
        ? { halfLength: 99 * 60, effectiveClock: true }
        : { halfLength: setup.halfMinutes * 60, effectiveClock: setup.effectiveClock },
      difficulty: setup.difficulty,
      tactics: lab
        ? labTactics
        : [
            {
              formation: setup.formation,
              pressing: setup.pressing,
              setPieces: setup.setPieces,
              flyingKeeper: setup.flyingKeeper,
              powerPlayShape: setup.powerPlayShape,
              powerPlayDefence: setup.powerPlayDefence,
              instructions: setup.instructions,
              customShape: setup.customShape ?? undefined,
              pressTuning: setup.pressTuning ?? undefined,
              customRoutines: setup.customRoutines,
              customRotations: setup.customRotations,
              ...setup.rotation,
            },
            opponentTactics(this.opponentPick, 1),
          ],
    })
    if (lab) this.sim.state.drill = labDrill(lab)
    // (No computer coach in the Lab: no substitutions or tactics changes in the drills.)
    if (lab) for (const c of this.sim.state.coach) c.off = true
    if (lab) this.startLabAttempt()
    this.renderer = new ThreeRenderer(
      container,
      this.sim.state,
      graphicsFromUrl(window.location.search, useUi.getState().graphics),
      // (The Tactical Lab trains in the town hall.)
      lab ? 'classic' : setup.arena,
    )
    this.crowdLoudness = Math.min(1.25, ARENAS[lab ? 'classic' : setup.arena].crowd)
    setCrowdSize(this.crowdLoudness)
    // (The crowd's voices are rendered now, while the match loads, not at the kick-off.)
    if (!lab) primeCrowd()
    this.radar = new Radar(container)
    this.aiOverlay = new AIDebugOverlay(container)
    this.input = new InputManager(window, useUi.getState().keyBindings)
    this.prev = createSnapshot(this.sim.state)
    this.curr = createSnapshot(this.sim.state)
    this.recorder = new ReplayRecorder(this.sim.state)

    const ui = useUi.getState()
    this.applyCamera()
    this.radar.setVisible(ui.showRadar)
    this.renderer.keepHumanAttackingUp = ui.keepAttackingUp
    this.renderer.setPlayerScale(ui.playerScale)
    const [home, away] = this.sim.state.teams
    this.radar.setTeamColors(hex(home.primaryColor), hex(away.primaryColor))
    this.aiOverlay.setTeamColors(hex(home.primaryColor), hex(away.primaryColor))
    this.aiOverlay.setVisible(ui.aiDebug)
    ui.setHud({
      homeName: home.name,
      awayName: away.name,
      homeShort: home.shortName,
      awayShort: away.shortName,
      homeColor: hex(home.primaryColor),
      awayColor: hex(away.primaryColor),
      score: [0, 0],
      clock: this.shownClock(),
      half: 1,
    })
    this.unsubscribe = useUi.subscribe((s, p) => {
      if (s.cameraPreset !== p.cameraPreset || s.customCamera !== p.customCamera) this.applyCamera()
      if (s.showRadar !== p.showRadar) this.radar.setVisible(s.showRadar)
      if (s.keepAttackingUp !== p.keepAttackingUp) this.renderer.keepHumanAttackingUp = s.keepAttackingUp
      if (s.playerScale !== p.playerScale) this.renderer.setPlayerScale(s.playerScale)
      if (s.paused !== p.paused) {
        this.input.reset()
        if (s.paused) this.pushSquad()
      }
      const req = s.subRequest
      const managed = this.managedTeam()
      if (req && req !== p.subRequest && managed !== null) {
        this.pendingCommands.push({ type: 'Substitute', team: managed, ...req })
        this.pushSquad()
      }
      const quick = s.quickSubRequest
      if (quick && quick !== p.quickSubRequest) this.takeQuickSubs(quick.kind)
      if (s.keyBindings !== p.keyBindings) this.input.setBindings(s.keyBindings)
      if (s.controls !== p.controls)
        this.pendingCommands.push({ type: 'SetControlOptions', options: s.controls })
      // Tactics changed in the pause menu (the Lab has its own tactics).
      const q = s.quickMatch
      if (
        !s.lab &&
        s.matchKey === p.matchKey &&
        (q.formation !== p.quickMatch.formation ||
          q.pressing !== p.quickMatch.pressing ||
          q.setPieces !== p.quickMatch.setPieces ||
          q.flyingKeeper !== p.quickMatch.flyingKeeper ||
          q.powerPlayShape !== p.quickMatch.powerPlayShape ||
          q.powerPlayDefence !== p.quickMatch.powerPlayDefence ||
          q.instructions !== p.quickMatch.instructions ||
          q.customShape !== p.quickMatch.customShape ||
          q.pressTuning !== p.quickMatch.pressTuning ||
          q.customRoutines !== p.quickMatch.customRoutines ||
          q.customRotations !== p.quickMatch.customRotations ||
          q.rotation !== p.quickMatch.rotation)
      )
        this.pendingCommands.push({
          type: 'SetTactics',
          team: 0,
          tactics: {
            formation: q.formation,
            pressing: q.pressing,
            setPieces: q.setPieces,
            flyingKeeper: q.flyingKeeper,
            powerPlayShape: q.powerPlayShape,
            powerPlayDefence: q.powerPlayDefence,
            instructions: q.instructions,
            customShape: q.customShape ?? undefined,
            pressTuning: q.pressTuning ?? undefined,
            customRoutines: q.customRoutines,
            customRotations: q.customRotations,
            // (A saved tactic taken into use in the pause menu brings its rotation settings too.)
            ...q.rotation,
          },
        })
      if (s.aiDebug !== p.aiDebug) this.aiOverlay.setVisible(s.aiDebug)
      if (s.lab && p.lab && s.matchKey === p.matchKey) this.labChanged(s.lab, p.lab)
    })
    if (lab) window.addEventListener('keydown', this.onLabKey)
    else {
      primeEndSignal()
      window.addEventListener('keydown', this.onSubKey)
    }

    this.debug = { getState: () => this.sim.state, eventCounts: {}, frameTimeMs: 0, drawCalls: 0 }
    if (import.meta.env.DEV) {
      this.debug.camera = this.renderer.cameraController.camera
      this.debug.scene = this.renderer.scene
    }
    window.__FTW__ = this.debug
    document.addEventListener('visibilitychange', this.onVisibility)
    this.raf = requestAnimationFrame(this.frame)
  }

  dispose(): void {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    document.removeEventListener('visibilitychange', this.onVisibility)
    window.removeEventListener('keydown', this.onLabKey)
    window.removeEventListener('keydown', this.onSubKey)
    this.unsubscribe()
    this.input.dispose()
    this.renderer.dispose()
    this.radar.dispose()
    this.aiOverlay.dispose()
    stopCrowd()
    if (window.__FTW__ === this.debug) delete window.__FTW__
  }

  private onVisibility = (): void => {
    if (document.hidden && useUi.getState().screen === 'match') useUi.getState().setPaused(true)
  }

  private frame = (now: number): void => {
    if (this.disposed) return
    this.raf = requestAnimationFrame(this.frame)
    const t0 = performance.now()
    const dt = this.lastTime < 0 ? DT : Math.min((now - this.lastTime) / 1000, MAX_FRAME_TIME)
    this.lastTime = now

    this.handleUiPresses()
    const ui = useUi.getState()
    // (The half-time screen holds the match until it is closed.)
    const held =
      ui.paused ||
      ui.halftime !== null ||
      ui.replay !== null ||
      (ui.lab !== null && (ui.routineEditorOpen || ui.rotationEditorOpen))
    if (!held) {
      // The Tactical Lab can run the simulation slower (or faster) than real time; a watched match faster.
      const speed = ui.lab
        ? ui.lab.speed
        : this.sim.state.humanTeam === null && !ui.quickMatch.coach
          ? ui.watchSpeed
          : 1
      this.accumulator += dt * speed
      while (
        this.accumulator >= DT &&
        useUi.getState().halftime === null &&
        useUi.getState().replay === null
      ) {
        this.input.setThrowMode(this.humanKeeperHolding())
        this.input.setPassCharge(this.humanOnBall())
        const commands = this.input.sample(this.renderer.cameraController.getBasis())
        if (this.pendingCommands.length) commands.push(...this.pendingCommands.splice(0))
        copySnapshot(this.curr, this.prev)
        this.sim.step(commands)
        writeSnapshot(this.sim.state, this.curr)
        this.recorder.record(this.curr)
        const events = this.sim.drainEvents()
        this.handleEvents(events)
        // (The Tactical Lab is an empty hall: the ball and the whistle, no crowd.)
        playEventSounds(events, !ui.lab)
        this.analysis.events(events, this.sim.state)
        this.analysis.tick(this.sim.state)
        if (ui.lab) this.labTick(events)
        this.accumulator -= DT
        // A goal's replay once the scorer has wheeled away (1.25 s), from 3 s before the goal.
        if (this.goalReplayTick !== null && this.sim.state.tick >= this.goalReplayTick + 75) {
          const goal = this.goalReplayTick
          this.goalReplayTick = null
          this.openReplay(this.recorder.indexOfTick(goal - 180), this.recorder.indexOfTick(goal + 60))
          useUi.getState().startReplay('goal')
        }
        // The end-of-time siren went: the break / result screen once the players have walked off the court
        // (checked every tick: the half-time screen stops the stepping before the second half starts).
        if (this.breakPending && this.sim.state.phaseTimer >= BREAK.walkOff) {
          if (this.breakPending === 'half') useUi.getState().setHalftime(this.summary())
          else useUi.getState().setResult(this.summary())
          this.breakPending = null
        }
      }
    }
    // The crowd murmurs, louder as the ball nears a goal; silent while the match is held (still
    // buzzing during a replay).
    const ballY = Math.abs(this.sim.state.ball.pos.y)
    const danger = Math.min(1, Math.max(0, (ballY - 8) / 10))
    setCrowd(
      (ui.lab ? 0 : ui.replay ? 0.5 : held ? 0 : 0.5 + 0.5 * danger) * this.crowdLoudness,
      ui.replay || held ? 0 : danger,
    )
    this.renderer.setCrowdExcitement(danger)
    const uiNow = useUi.getState()
    if (uiNow.replay) this.drawReplay(dt)
    else {
      if (this.replayClip) this.endReplay()
      const alpha = held ? 1 : this.accumulator / DT
      this.renderer.render(
        this.prev,
        this.curr,
        alpha,
        held ? 0 : dt,
        this.humanKeeperHolding() ? this.input.shotCharge : null,
      )
    }

    const cam = this.renderer.cameraController
    const range = cam.visibleRange()
    this.radar.draw(this.curr, {
      upSign: cam.upSign,
      orientation: cam.settings.orientation,
      visibleMinY: range.minY,
      visibleMaxY: range.maxY,
      ...(ui.aiDebug
        ? {
            pitchControl: { ...PITCH_GRID, team0: pitchControl(this.sim.state).team0 },
            phases: [this.sim.state.teamPhase[0], this.sim.state.teamPhase[1]] as [string, string],
          }
        : {}),
    })
    this.aiOverlay.draw(this.sim.state, cam.camera, this.debugLabels)

    this.hudTimer += dt
    if (this.hudTimer >= 0.1) {
      this.hudTimer = 0
      this.pushHud()
    }
    this.debug.frameTimeMs = performance.now() - t0
    this.debug.drawCalls = this.renderer.drawCalls
  }

  /** Overlay labels in the UI language (unknown codes are shown as they are). */
  private readonly debugLabels: DebugLabels = {
    label: (key) => {
      const k = `debug.${key}`
      return k in DICTIONARIES.en
        ? translate(useUi.getState().lang, k as TranslationKey)
        : key.split('.').pop()!
    },
  }

  // ------------------------------------------------------------------------------ Tactical Lab

  /** Place the scenario (again) and start counting a new attempt. */
  private startLabAttempt(): void {
    const lab = useUi.getState().lab
    if (!lab) return
    const s = this.sim.state
    const base = SCENARIOS[lab.scenario]
    // An own routine tried in the Lab: the scenario of its set piece with that routine, the attacking
    // team holding the player's own routines.
    const own = lab.ownRoutine
    const { customRoutines, customRotations } = useUi.getState().quickMatch
    let sc = own && base.setPiece ? { ...base, setPiece: { type: own.kind, routine: own.id } } : base
    // (Only the drawing being tried: a built-in scenario shows the original, not the edited version.)
    const routine = own ? customRoutines[own.kind]?.[own.id] : undefined
    if (routine) sc = routineAttempt(sc, routine)
    s.teams[this.labAttackTeam].tactics = {
      ...s.teams[this.labAttackTeam].tactics,
      customRoutines: own && routine ? { [own.kind]: { [own.id]: routine } } : undefined,
      customRotations: undefined,
    }
    // A drawn rotation or situation tried: everybody where it is drawn, the drawn passer on the ball; a
    // rotation's opening pass is played first, a situation starts at once.
    const ref = lab.ownRotation
    const rot = ref ? savedDrawing(customRotations, ref) : undefined
    if (ref && rot) {
      sc = drawingAttempt(ref.group, ref.id, rot)
      s.teams[this.labAttackTeam].tactics = {
        ...s.teams[this.labAttackTeam].tactics,
        formation: sc.attackFormation,
        customRotations: { [ref.group]: { [ref.id]: rot } },
        patterns: undefined,
      }
    }
    // (Training: the drill's start spots in turn, one per attempt.)
    applyScenario(s, sc, this.labAttackTeam, lab.results.attempts)
    s.labSpots = routine?.opponents ? routineOpponentSpots(s, this.labAttackTeam, sc) : null
    if (ref && rot) {
      const id = (k: number) =>
        s.players.find((p) => p.team === this.labAttackTeam && p.role === OUTFIELD_ROLES[k])!.id
      if (ref.group === 'situations') startLabSituation(s, this.labAttackTeam, ref.id as SituationId, rot)
      else s.labOpening = { from: id(rot.trigger.from), to: id(rot.trigger.to) }
    } else if (sc.rotation && sc.rotation !== 'custom') {
      // (A library rotation played as drawn starts with its first pass too: the carrier to its man.)
      const built = BUILT_IN_ROTATIONS[sc.attackFormation]?.[sc.rotation as PatternKind]
      const to =
        built &&
        s.players.find((p) => p.team === this.labAttackTeam && p.role === OUTFIELD_ROLES[built.trigger.to])
      const from = s.ball.ownerId
      if (to && from !== null && from !== to.id) s.labOpening = { from, to: to.id }
    }
    this.sim.drainEvents()
    const kind = ref ? drawingKind(ref) : sc.rotation
    const stats = kind ? s.rotationStats[this.labAttackTeam][kind] : null
    this.labAttempt = {
      sc,
      ticks: 0,
      done: false,
      doneTick: 0,
      rotStarted: stats?.started ?? 0,
      rotCompleted: stats?.completed ?? 0,
    }
    // No interpolation streak or camera sweep from where the last attempt ended.
    if (this.renderer) {
      writeSnapshot(s, this.curr)
      copySnapshot(this.curr, this.prev)
      this.renderer.snapCamera()
    }
  }

  /** Per tick in the lab: detect the attempt's outcome, record it, start again after a pause. */
  private labTick(events: MatchEvent[]): void {
    const ui = useUi.getState()
    const lab = ui.lab!
    const a = this.labAttempt
    a.ticks++
    if (!a.done) {
      const sc = a.sc
      const outcome = scenarioOutcome(events, this.labAttackTeam, a.ticks * DT, sc)
      if (outcome) {
        a.done = true
        a.doneTick = a.ticks
        const kind = lab.ownRotation ? drawingKind(lab.ownRotation) : sc.rotation
        const stats = kind ? this.sim.state.rotationStats[this.labAttackTeam][kind] : null
        ui.recordLabAttempt(
          outcome,
          stats !== null && stats.started > a.rotStarted,
          stats !== null && stats.completed > a.rotCompleted,
        )
        ui.showFlash({
          key: 'tlab.outcome',
          vars: { outcome: `outcome.${outcome}` },
          until: performance.now() + 1400,
          info: true,
        })
      }
    } else if (lab.autoRepeat && a.ticks - a.doneTick > LAB_REPEAT_PAUSE_TICKS) this.startLabAttempt()
  }

  /** Lab settings changed in the panel: start again, or change the tactics of the running attempt. */
  private labChanged(lab: LabState, prev: LabState): void {
    const attack = this.labAttackTeam
    const defend: TeamId = attack === 0 ? 1 : 0
    if (
      lab.formation !== prev.formation ||
      lab.rotations !== prev.rotations ||
      lab.rotation !== prev.rotation ||
      lab.demo !== prev.demo ||
      lab.scenario !== prev.scenario ||
      lab.ppShape !== prev.ppShape
    )
      this.pendingCommands.push({
        type: 'SetTactics',
        team: attack,
        tactics: {
          formation: lab.formation,
          rotations: lab.rotations,
          ...labRotation(lab),
          ...labAttackPowerPlay(lab),
        },
      })
    if (
      lab.pressing !== prev.pressing ||
      lab.rotations !== prev.rotations ||
      lab.ppDefence !== prev.ppDefence
    )
      this.pendingCommands.push({
        type: 'SetTactics',
        team: defend,
        tactics: { pressing: lab.pressing, rotations: lab.rotations, powerPlayDefence: lab.ppDefence },
      })
    if (lab.drill !== prev.drill || lab.scenario !== prev.scenario) this.sim.state.drill = labDrill(lab)
    if (lab.resetNonce !== prev.resetNonce) {
      // A new scenario brings its own tactics: apply them before placing it.
      this.sim.state.teams[attack].tactics = mergeTactics(this.sim.state.teams[attack].tactics, {
        formation: lab.formation,
        rotations: lab.rotations,
        ...labRotation(lab),
        ...labAttackPowerPlay(lab),
      })
      this.sim.state.teams[defend].tactics = {
        ...this.sim.state.teams[defend].tactics,
        pressing: lab.pressing,
        rotations: lab.rotations,
        powerPlayDefence: lab.ppDefence,
      }
      this.startLabAttempt()
    }
  }

  /** R starts the lab scenario again (not while typing in a panel field). */
  private onLabKey = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName
    if (e.code !== 'KeyR' || e.repeat || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return
    useUi.getState().resetLabScenario()
  }

  /** N takes the suggested substitutions at a stoppage, M changes the whole line. */
  private onSubKey = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName
    if (e.repeat || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || useUi.getState().paused)
      return
    if (e.code === 'KeyN') useUi.getState().requestQuickSub('suggested')
    if (e.code === 'KeyM') useUi.getState().requestQuickSub('line')
    // Coach mode: 1 / 2 / 3 set the pressing low / mid / high (the tactics subscription sends it).
    const press = COACH_PRESS_KEYS[e.code]
    if (press && this.sim.state.coach[0].subsOnly) useUi.getState().setQuickMatch({ pressing: press })
  }

  /** The team whose substitutions the user makes: the human's, or the coached one (coach mode). */
  private managedTeam(): TeamId | null {
    const s = this.sim.state
    return s.humanTeam ?? (s.coach[0].subsOnly ? 0 : null)
  }

  /** Order the offered substitutions (they start at once: the restart waits for them). */
  private takeQuickSubs(kind: 'suggested' | 'line'): void {
    const team = this.sim.state.humanTeam
    const offer = this.quickOffer
    if (team === null || !offer) return
    for (const o of kind === 'line' ? offer.line : offer.suggested)
      this.pendingCommands.push({ type: 'Substitute', team, ...o })
    this.quickOffer = null
  }

  /** The offer for the HUD (recomputed every frame; nothing while paused or in the Lab). */
  private quickSubsView(): QuickSubsView | null {
    const s = this.sim.state
    const ui = useUi.getState()
    const pending = this.pendingCommands.flatMap((c) =>
      c.type === 'Substitute' ? [{ team: c.team, outId: c.outId, inProfileId: c.inProfileId }] : [],
    )
    this.quickOffer =
      s.humanTeam === null || ui.lab ? null : quickSubOffer(s, s.humanTeam, pending, ui.quickMatch.lineup)
    const offer = this.quickOffer
    if (!offer || s.humanTeam === null) return null
    const bench = s.bench[s.humanTeam]
    const view = (name: PlayerProfile, x: { stamina: number; shift: number }) => ({
      number: name.shirtNumber,
      name: [name.firstName, name.lastName].filter(Boolean).join(' '),
      stamina: Math.round(x.stamina * 100) / 100,
      shift: Math.round(x.shift * 100) / 100,
    })
    return {
      suggested: offer.suggested.map((o) => {
        const p = this.sim.player(o.outId)
        const e = bench.find((b) => b.profile.id === o.inProfileId)!
        return { out: view(p.profile, p), in: view(e.profile, e) }
      }),
      line: offer.line.length,
    }
  }

  /** Camera preset, or the Camera Lab's custom settings. */
  private applyCamera(): void {
    const ui = useUi.getState()
    if (ui.cameraPreset === 'custom') this.renderer.setCameraSettings(ui.customCamera)
    else this.renderer.setCameraPreset(ui.cameraPreset)
  }

  /** The human-controlled keeper has the ball (hands or feet) in the own half: four-second rule. */
  private humanKeeperOnBall(): boolean {
    const s = this.sim.state
    if (s.controlledId === null || s.ball.ownerId !== s.controlledId) return false
    const p = this.sim.player(s.controlledId)
    return p.role === 'GK' && s.teams[p.team].attackDir * p.pos.y <= 0
  }

  /**
   * The controlled player has the ball at his feet, or it is on its way to him: the pass and chip
   * keys charge power (otherwise the pass key tackles at once).
   */
  private humanOnBall(): boolean {
    const s = this.sim.state
    const id = s.controlledId
    if (id === null || s.ball.inHands) return false
    if (s.ball.ownerId === id) return true
    return s.ball.ownerId === null && s.ball.intendedReceiverId === id
  }

  /** The human-controlled keeper holds the ball in the hands (throw mode). */
  private humanKeeperHolding(): boolean {
    const s = this.sim.state
    return s.controlledId !== null && s.ball.inHands && s.ball.ownerId === s.controlledId
  }

  private handleUiPresses(): void {
    const ui = useUi.getState()
    for (const a of this.input.takeUiPresses()) {
      if (a === 'pause' && ui.replay) ui.closeReplay()
      else if (a === 'pause' && ui.halftime) ui.setHalftime(null)
      else if (a === 'pause') ui.setPaused(!ui.paused)
      else if (a === 'help') ui.toggleHelp()
      else if (a === 'cameraLab') ui.toggleCameraLab()
      else if (a === 'aiDebug') ui.toggleAiDebug()
      else if (a === 'camera') {
        const i = CAMERA_PRESET_ORDER.indexOf(ui.cameraPreset)
        const next: CameraPresetId = CAMERA_PRESET_ORDER[(i + 1) % CAMERA_PRESET_ORDER.length]!
        ui.setCameraPreset(next)
        ui.showFlash({
          key: 'hud.camera',
          vars: { name: `camera.${next}` },
          until: performance.now() + 1500,
          info: true,
        })
      }
    }
  }

  /** A replay of the recorded snapshots `from`..`to`. */
  private openReplay(from: number, to: number): void {
    const clip = this.recorder.clip(from, to)
    this.replayClip = clip
    this.replayEndHold = 0
    this.renderer.resetReplayCamera()
    this.input.reset()
  }

  /** One frame of the replay on screen; the overlay's controls are read from the store. */
  private drawReplay(dt: number): void {
    const ui = useUi.getState()
    const r = ui.replay!
    // (From the pause menu: the whole recording, starting 12 s from its end.)
    if (!this.replayClip) {
      if (this.recorder.length < 2) {
        ui.closeReplay()
        return
      }
      this.openReplay(0, this.recorder.length - 1)
      this.replayClip!.seek(this.replayClip!.end - 12 * 60)
    }
    const clip = this.replayClip!
    if (r.seek !== null) {
      clip.seek(r.seek)
      ui.updateReplay({ seek: null })
    }
    clip.speed = r.speed
    clip.playing = r.playing
    if (r.view !== this.replayView) {
      this.replayView = r.view
      this.renderer.resetReplayCamera()
    }
    clip.advance(dt)
    const f = clip.frame()
    this.renderer.renderReplay(f.prev, f.curr, f.alpha, r.playing ? dt * r.speed : 0, r.view)
    if (Math.abs(r.pos - clip.pos) >= 3 || r.end !== clip.end || (clip.ended && r.pos !== clip.pos))
      ui.updateReplay({ pos: clip.pos, end: clip.end })
    if (!clip.ended) return
    // A goal's replay closes by itself a moment after its end; one from the pause menu waits.
    if (r.kind === 'goal') {
      this.replayEndHold += dt
      if (this.replayEndHold > 0.8) ui.closeReplay()
    } else if (r.playing) ui.updateReplay({ playing: false })
  }

  /** Back to the match after a replay. */
  private endReplay(): void {
    this.replayClip = null
    this.renderer.snapCamera()
    this.input.reset()
  }

  private handleEvents(events: MatchEvent[]): void {
    const ui = useUi.getState()
    for (const e of events) {
      this.debug.eventCounts[e.type] = (this.debug.eventCounts[e.type] ?? 0) + 1
      if (ui.vibration) {
        const r = rumbleFor(e, this.sim.state.humanTeam, this.sim.state.controlledId)
        if (r) playRumble(r)
      }
      if (e.type === 'GoalScored') {
        const scorer = e.scorerId !== null ? this.sim.player(e.scorerId).profile : null
        ui.showFlash(
          scorer
            ? {
                key: 'hud.goalBy',
                vars: {
                  name: scorer.firstName ? `${scorer.firstName[0]}. ${scorer.lastName}` : scorer.lastName,
                },
                until: performance.now() + 2400,
              }
            : { key: 'hud.goal', until: performance.now() + 2400 },
        )
        ui.setHud({ score: [e.score[0], e.score[1]] })
        if (!ui.lab && ui.autoReplay) this.goalReplayTick = e.tick
        this.renderer.crowdCelebrate(e.team)
      } else if (e.type === 'HalfTime') {
        this.input.reset()
        playEndSignal()
        this.breakPending = 'half'
      } else if (e.type === 'SecondHalfStarted') {
        if (!ui.lab)
          this.pendingCommands.push({
            type: 'SetTactics',
            team: 1,
            tactics: opponentTactics(this.opponentPick, 2),
          })
        ui.showFlash({ key: 'hud.secondHalf', until: performance.now() + 1500, info: true })
      } else if (e.type === 'MatchFinished') {
        this.input.reset()
        playEndSignal()
        this.breakPending = 'full'
      } else if (e.type === 'Foul') {
        const p = this.sim.player(e.offenderId).profile
        const name = [p.firstName, p.lastName].filter(Boolean).join(' ')
        if (e.card)
          ui.showFlash({
            key: e.secondYellow ? 'hud.secondYellow' : e.card === 'red' ? 'hud.redCard' : 'hud.yellowCard',
            vars: { name },
            until: performance.now() + 3200,
            card: e.card,
          })
        else ui.showFlash({ key: 'hud.foul', until: performance.now() + 1500, info: true })
      } else if (e.type === 'PlayerReturned') {
        this.renderer.replacePlayer(this.sim.player(e.playerId))
        ui.showFlash({ key: 'hud.playerReturned', until: performance.now() + 1800, info: true })
      } else if (e.type === 'Substitution') {
        const p = this.sim.player(e.playerId)
        this.renderer.replacePlayer(p)
        if (e.team === this.sim.state.humanTeam) {
          const out = profileById(this.sim.state, e.outProfileId)
          ui.showFlash({
            key: 'hud.substitution',
            vars: { in: p.profile.lastName, out: out?.lastName ?? '' },
            until: performance.now() + 2000,
            info: true,
          })
        }
      } else if (e.type === 'KeeperHoldTimeout') {
        ui.showFlash({ key: 'hud.keeperHoldTimeout', until: performance.now() + 1800, info: true })
      } else if (e.type === 'KeeperBackPass') {
        ui.showFlash({ key: 'hud.keeperBackPass', until: performance.now() + 1800, info: true })
      } else if (e.type === 'ClearanceRetaken') {
        ui.showFlash({ key: 'hud.clearanceRetaken', until: performance.now() + 1800, info: true })
      } else if (e.type === 'RestartTimeout' && e.team === this.sim.state.humanTeam) {
        ui.showFlash({ key: 'hud.restartTimeout', until: performance.now() + 1800, info: true })
      }
    }
  }

  /** Score, goals and statistics so far (half-time and full-time screens). */
  private summary(): MatchResult {
    const s = this.sim.state
    // (The person, not the court slot: a substitute may have taken the slot since.)
    const name = (id: number | null, profileId?: number | null) => {
      if (id === null) return null
      const p = (profileId != null ? profileById(s, profileId) : null) ?? this.sim.player(id).profile
      return p.firstName ? `${p.firstName[0]}. ${p.lastName}` : p.lastName
    }
    return {
      score: [s.score[0], s.score[1]],
      names: [s.teams[0].name, s.teams[1].name],
      colors: [hex(s.teams[0].primaryColor), hex(s.teams[1].primaryColor)],
      stats: [{ ...s.stats[0] }, { ...s.stats[1] }],
      analysis: this.analysis.result(),
      rotations: [rotationSummary(s.rotationStats[0]), rotationSummary(s.rotationStats[1])],
      players: Object.entries(s.playerStats).flatMap(([id, st]) => {
        const p = profileById(s, Number(id))
        if (!p || st.seconds <= 0) return []
        return [
          {
            team: st.team,
            number: p.shirtNumber,
            name: p.firstName ? `${p.firstName[0]}. ${p.lastName}` : p.lastName,
            role: p.position,
            time: Math.round(officialTime(st.seconds, s.rules.halfLength)),
            goals: st.goals,
            assists: st.assists,
            shots: st.shots,
            passes: st.passes,
            passesCompleted: st.passesCompleted,
            plusMinus: st.plusMinus,
            rating: playerRating(st),
          },
        ]
      }),
      goals: s.goals.map((g) => ({
        team: g.team,
        minute: formatClock(Math.floor(officialTime(g.at, s.rules.halfLength))),
        scorer: name(g.scorerId, g.scorerProfileId),
        assist: name(g.assistId, g.assistProfileId),
        ownGoal: g.ownGoal,
      })),
    }
  }

  /** The clock on screen: official 20-minute halves scaled to the real length (the Lab: as it is). */
  private shownClock(): number {
    const s = this.sim.state
    return useUi.getState().lab ? s.clock : officialTime(s.clock, s.rules.halfLength)
  }

  /** The human team's court players and bench for the substitutions panel. */
  private pushSquad(): void {
    const s = this.sim.state
    const team = this.managedTeam()
    if (team === null) {
      useUi.getState().setSquad(null)
      return
    }
    const asked = this.pendingCommands.filter((c) => c.type === 'Substitute')
    const orders = [...s.substitutions, ...asked]
    const name = (p: PlayerProfile) => [p.firstName, p.lastName].filter(Boolean).join(' ')
    useUi.getState().setSquad({
      court: s.players
        .filter((p) => p.team === team && p.role !== 'GK' && !p.sentOff)
        .map((p) => ({
          id: p.id,
          profileId: p.profile.id,
          number: p.profile.shirtNumber,
          name: name(p.profile),
          role: p.role,
          status: p.leaving !== null ? 'leaving' : orders.some((o) => o.outId === p.id) ? 'ordered' : 'on',
          stamina: p.stamina,
          shift: p.shift,
        })),
      bench: s.bench[team]
        .filter((e) => e.profile.position !== 'GK')
        .map((e) => ({
          profileId: e.profile.id,
          number: e.profile.shirtNumber,
          name: name(e.profile),
          position: e.profile.position,
          ordered:
            orders.some((o) => o.inProfileId === e.profile.id) ||
            s.players.some((p) => p.leaving === e.profile.id),
          stamina: e.stamina,
          shift: e.shift,
        })),
    })
  }

  private pushHud(): void {
    const s = this.sim.state
    const c = s.controlledId !== null ? this.sim.player(s.controlledId) : null
    useUi.getState().setHud({
      clock: this.shownClock(),
      half: s.half,
      phase: s.phase,
      restartType: s.restart?.kick ?? (s.restart?.direct ? 'directFreeKick' : (s.restart?.type ?? null)),
      fouls: [s.accumulatedFouls[0], s.accumulatedFouls[1]],
      // (Shown in official time, like the match clock.)
      shortHanded: [0, 1].map((t) => {
        const h = s.shortHanded.find((x) => x.team === t)
        return h ? officialTime(h.remaining, s.rules.halfLength) : null
      }) as [number | null, number | null],
      score: [s.score[0], s.score[1]],
      controlledName: c ? [c.profile.firstName, c.profile.lastName].filter(Boolean).join(' ') : null,
      controlledNumber: c ? c.profile.shirtNumber : null,
      controlledRole: c ? c.role : null,
      controlledStamina: c ? Math.round(c.stamina * 100) / 100 : null,
      controlledShift: c ? Math.round(c.shift * 100) / 100 : null,
      opponentCarrier: this.opponentCarrier(),
      shotCharge: this.input.shotCharge,
      keeperCountdown: this.humanKeeperOnBall()
        ? Math.max(0, HANDS.holdLimit - this.sim.state.ball.handsTimer)
        : null,
      keeperHands: this.humanKeeperHolding(),
      restartCountdown:
        s.restart?.ready &&
        !s.restart.kick &&
        (s.restart.type === 'kickIn' || s.restart.type === 'corner' || s.restart.type === 'freeKick')
          ? Math.max(0, RESTART.kickTimeLimit - s.restart.readyTimer)
          : null,
      fourSeconds: this.fourSecondCount(),
      quickSubs: this.quickSubsView(),
    })
  }

  /**
   * The opponent player on the ball. Kept briefly after he releases it (a pass, a shot) so the card
   * does not flicker between touches.
   */
  private opponentCarrier(): HudState['opponentCarrier'] {
    const s = this.sim.state
    const owner = s.ball.ownerId !== null ? this.sim.player(s.ball.ownerId) : null
    if (owner && s.humanTeam !== null && owner.team !== s.humanTeam) {
      this.lastOpponentCarrier = owner.id
      this.lastOpponentCarrierTick = s.tick
    } else if (
      owner ||
      s.phase !== 'play' ||
      this.lastOpponentCarrier === null ||
      s.tick - this.lastOpponentCarrierTick > OPPONENT_CARD_HOLD_TICKS
    )
      this.lastOpponentCarrier = null
    if (this.lastOpponentCarrier === null) return null
    const p = this.sim.player(this.lastOpponentCarrier)
    return {
      name: [p.profile.firstName, p.profile.lastName].filter(Boolean).join(' '),
      number: p.profile.shirtNumber,
      role: p.role,
      team: p.team,
    }
  }

  /** The four-second count in progress for either team (restart kick or keeper in his own half). */
  private fourSecondCount(): HudState['fourSeconds'] {
    const s = this.sim.state
    const r = s.restart
    if (
      s.phase === 'restart' &&
      r?.ready &&
      !r.kick &&
      (r.type === 'kickIn' || r.type === 'corner' || r.type === 'freeKick')
    )
      return { elapsed: r.readyTimer, team: r.team, kind: 'restart' }
    if (s.phase !== 'play' || s.ball.ownerId === null) return null
    const owner = this.sim.player(s.ball.ownerId)
    if (owner.role !== 'GK' || s.teams[owner.team].attackDir * owner.pos.y > 0) return null
    const clearance = s.clearance !== null && s.clearance.team === owner.team
    return { elapsed: s.ball.handsTimer, team: owner.team, kind: clearance ? 'clearance' : 'keeper' }
  }
}

/** The kind a drawing is played and counted as: an edited library rotation that rotation, else an own one. */
function drawingKind(ref: DrawingRef): RotationKind {
  return PATTERN_KINDS.includes(ref.id as PatternKind) ? (ref.id as PatternKind) : 'custom'
}

/** The Lab's rotation settings; in demonstration mode only the scenario's own move may be chosen. */
/**
 * The drill defence (computer defenders do not win the ball) is off in the power-play scenario: the 4 v 5
 * block is what is tried there (the user, 2026-12-23: a carrier went through its middle to score).
 */
function labDrill(lab: LabState): boolean {
  return lab.drill && !(SCENARIOS[lab.scenario].powerPlay && !lab.ownRotation)
}

/** The Lab's attacking team: its flying keeper up only in the power-play scenario, in the Lab's shape. */
function labAttackPowerPlay(lab: LabState): Partial<TeamTactics> {
  return {
    flyingKeeper: SCENARIOS[lab.scenario].powerPlay && !lab.ownRotation ? 'always' : 'off',
    powerPlayShape: lab.ppShape,
  }
}

function labRotation(lab: LabState): RotationSettings {
  const kind = lab.ownRotation ? drawingKind(lab.ownRotation) : SCENARIOS[lab.scenario].rotation
  // (The Lab's attacking team plays the library rotations with the player's tweaks of them.)
  const tweaks = useUi.getState().quickMatch.rotation.tweaks
  const base = { ...lab.rotation, tweaks }
  const settings = lab.ownRotation ? { ...base, patterns: undefined } : base
  return lab.demo && kind ? { ...settings, priorities: demoPriorities(kind) } : settings
}
