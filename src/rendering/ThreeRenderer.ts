import { ACESFilmicToneMapping, Color, Fog, Scene, SRGBColorSpace, WebGLRenderer } from 'three'
import type { ReplayView } from '../app/Replay'
import { ARENAS, type ArenaId } from './arenas'
import type { Crowd } from './Crowd'
import { CameraController, focusFromSnapshot, presentationUpSign } from '../camera/CameraController'
import type { CameraPresetId, CameraSettings } from '../camera/CameraSettings'
import type { MatchSnapshot } from '../simulation/MatchSnapshot'
import type { MatchState, PlayerState } from '../simulation/MatchState'
import { BallRenderer } from './BallRenderer'
import { createCourt } from './CourtRenderer'
import { GoalRenderer } from './GoalRenderer'
import { createLighting, type ShadowQuality } from './LightingSystem'
import { PLAYER_VISUAL_SCALE, PlayerRenderer } from './PlayerRenderer'
import { createBlobTexture } from './textures'

export interface GraphicsOptions {
  maxPixelRatio: number
  shadows: ShadowQuality
  antialias: boolean
  crowdDensity: number
}

export const GRAPHICS_PRESETS = {
  low: { maxPixelRatio: 1, shadows: 'off', antialias: false, crowdDensity: 0.3 },
  medium: { maxPixelRatio: 1.5, shadows: 'low', antialias: true, crowdDensity: 0.7 },
  high: { maxPixelRatio: 2, shadows: 'high', antialias: true, crowdDensity: 1 },
} as const satisfies Record<string, GraphicsOptions>

export type GraphicsPreset = keyof typeof GRAPHICS_PRESETS
export const DEFAULT_GRAPHICS: GraphicsOptions = GRAPHICS_PRESETS.high

export const GRAPHICS_PRESET_ORDER: GraphicsPreset[] = ['low', 'medium', 'high']

export function isGraphicsPreset(v: unknown): v is GraphicsPreset {
  return v === 'low' || v === 'medium' || v === 'high'
}

/** Graphics options: the `?gfx=low|medium|high` URL parameter overrides the chosen setting. */
export function graphicsFromUrl(search: string, fallback: GraphicsPreset = 'high'): GraphicsOptions {
  const v = new URLSearchParams(search).get('gfx')
  return GRAPHICS_PRESETS[isGraphicsPreset(v) ? v : fallback]
}

/**
 * Owns the WebGL renderer, scene and camera. Reads interpolated snapshots only — it never writes
 * simulation state, and nothing in the simulation depends on it.
 */
export class ThreeRenderer {
  readonly renderer: WebGLRenderer
  readonly scene = new Scene()
  readonly cameraController: CameraController
  private playerScale = PLAYER_VISUAL_SCALE
  private readonly players: PlayerRenderer
  private readonly goals: GoalRenderer
  private readonly ball: BallRenderer
  private readonly humanTeam: 0 | 1 | null
  private readonly initialUpSign: 1 | -1
  /** Rotate the presentation at half-time so the human team keeps attacking upwards. */
  keepHumanAttackingUp = true
  private readonly container: HTMLElement
  private readonly resizeObserver: ResizeObserver
  private snapped = false
  /** The replays' left-to-right view (from above, as in play); the `tv` view uses the match camera. */
  private readonly replayCamera = new CameraController('horizontalTactical')
  private replayFresh = true
  /** The spectators (none in an empty hall). */
  private readonly crowd: Crowd | null

  constructor(
    container: HTMLElement,
    state: MatchState,
    options: GraphicsOptions = DEFAULT_GRAPHICS,
    arena: ArenaId = 'classic',
  ) {
    this.container = container
    this.renderer = new WebGLRenderer({ antialias: options.antialias, powerPreference: 'high-performance' })
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.0
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, options.maxPixelRatio))
    this.renderer.domElement.setAttribute('data-testid', 'game-canvas')
    container.appendChild(this.renderer.domElement)

    const style = ARENAS[arena]
    this.scene.background = new Color(style.background)
    this.scene.fog = new Fog(style.background, 140, 220)
    this.scene.add(createLighting(this.renderer, options.shadows))
    const court = createCourt(this.renderer, options.crowdDensity, style)
    this.crowd = (court.userData.crowd as Crowd | undefined) ?? null
    this.scene.add(court)
    this.goals = new GoalRenderer()
    this.scene.add(this.goals.group)
    const blob = createBlobTexture()
    this.players = new PlayerRenderer(state, blob)
    this.scene.add(this.players.group)
    this.ball = new BallRenderer(blob)
    this.scene.add(this.ball.group)

    this.cameraController = new CameraController('verticalSmart')
    this.humanTeam = state.humanTeam
    this.initialUpSign = state.humanTeam !== null ? state.teams[state.humanTeam].attackDir : 1
    this.cameraController.upSign = this.initialUpSign

    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(container)
    this.resize()
  }

  /** Player visual size multiplier (1 = true size). Collision sizes are unaffected. */
  /** A substitute took court slot `p.id`: draw him. */
  replacePlayer(p: PlayerState): void {
    this.players.replacePlayer(p)
  }

  setPlayerScale(k: number): void {
    this.playerScale = k
    this.applyPlayerScale()
  }

  setCameraPreset(id: CameraPresetId): void {
    this.cameraController.setPreset(id)
    this.applyPlayerScale()
  }

  setCameraSettings(settings: CameraSettings): void {
    this.cameraController.setSettings(settings)
    this.applyPlayerScale()
  }

  /**
   * Sizes above the default: the horizontal views enlarge the players; the vertical views look almost
   * straight down, where a taller player hardly shows, so they keep the default size and bring the
   * camera closer instead (130 % = 1.3 times closer).
   */
  private applyPlayerScale(): void {
    const k = this.playerScale
    const vertical = this.cameraController.settings.orientation === 'vertical'
    this.players.setVisualScale(vertical ? Math.min(k, PLAYER_VISUAL_SCALE) : k)
    this.cameraController.zoom = vertical ? verticalZoom(k) : 1
  }

  resize(): void {
    const w = Math.max(1, this.container.clientWidth)
    const h = Math.max(1, this.container.clientHeight)
    this.renderer.setSize(w, h, false)
    this.renderer.domElement.style.width = '100%'
    this.renderer.domElement.style.height = '100%'
    this.cameraController.setAspect(w / h)
    this.replayCamera.setAspect(w / h)
  }

  /** `throwAim`: throw charge 0..1 while the human keeper holds the ball in the hands, else null. */
  render(
    prev: MatchSnapshot,
    curr: MatchSnapshot,
    alpha: number,
    dt: number,
    throwAim: number | null = null,
  ): void {
    this.players.update(prev, curr, alpha, dt, throwAim)
    this.crowd?.update(dt)
    this.ball.update(prev, curr, alpha)
    const bc = this.ball.center
    this.goals.update(bc.x, bc.y, bc.z, dt)
    this.ball.offset(this.goals.ballOffset)
    // A ball caught in a dive is drawn between the keeper's gloves.
    const held = this.players.diveHoldPosition(curr)
    if (held) this.ball.center.copy(held)
    const focus = focusFromSnapshot(curr, curr.teamDirs)
    const up = presentationUpSign(
      this.humanTeam,
      curr.teamDirs,
      this.keepHumanAttackingUp,
      this.initialUpSign,
    )
    if (up !== this.cameraController.upSign) {
      // Ends changed (half-time) or the setting changed: rotate the view during the stoppage.
      this.cameraController.upSign = up
      this.snapped = false
    }
    if (!this.snapped) {
      this.cameraController.snap(focus)
      this.snapped = true
    } else {
      this.cameraController.update(focus, dt)
    }
    this.renderer.render(this.scene, this.cameraController.camera)
  }

  /**
   * A replay frame (M8b): the snapshots drawn as in play, from above: the match camera again (`tv`) or
   * the court left to right (`horizontal`). `dt`: the replay's own time step (slow motion is smaller).
   */
  renderReplay(prev: MatchSnapshot, curr: MatchSnapshot, alpha: number, dt: number, view: ReplayView): void {
    this.players.update(prev, curr, alpha, dt, null)
    this.crowd?.update(dt)
    this.ball.update(prev, curr, alpha)
    const bc = this.ball.center
    this.goals.update(bc.x, bc.y, bc.z, dt)
    this.ball.offset(this.goals.ballOffset)
    const held = this.players.diveHoldPosition(curr)
    if (held) this.ball.center.copy(held)
    const cam = view === 'tv' ? this.cameraController : this.replayCamera
    cam.upSign = this.cameraController.upSign
    const focus = focusFromSnapshot(curr, curr.teamDirs)
    if (this.replayFresh) cam.snap(focus)
    else cam.update(focus, dt)
    this.replayFresh = false
    this.renderer.render(this.scene, cam.camera)
  }

  /** A goal: the scoring team's fans get up and jump. */
  crowdCelebrate(team: 0 | 1): void {
    this.crowd?.celebrate(team)
  }

  /** How restless the spectators are, 0..1 (the ball near a goal). */
  setCrowdExcitement(level: number): void {
    if (this.crowd) this.crowd.excitement = level
  }

  /** The next replay frame starts its camera afresh (a new replay or another view). */
  resetReplayCamera(): void {
    this.replayFresh = true
  }

  /** Jump the camera straight to the play on the next frame (no sweep), e.g. a new lab attempt. */
  snapCamera(): void {
    this.snapped = false
  }

  get drawCalls(): number {
    return this.renderer.info.render.calls
  }

  dispose(): void {
    this.resizeObserver.disconnect()
    this.players.dispose()
    this.scene.traverse((o) => {
      const mesh = o as {
        geometry?: { dispose(): void }
        material?: { dispose(): void } | { dispose(): void }[]
      }
      mesh.geometry?.dispose()
      const m = mesh.material
      if (Array.isArray(m)) m.forEach((x) => x.dispose())
      else m?.dispose()
    })
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}

/** Vertical views: how much closer the camera comes for a player size above the default. */
export function verticalZoom(playerScale: number): number {
  return 1 + (Math.max(0, playerScale - PLAYER_VISUAL_SCALE) / (1.3 - PLAYER_VISUAL_SCALE)) * 0.3
}
