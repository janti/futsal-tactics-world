/**
 * Original procedural semi-realistic low-poly futsal player.
 * Natural proportions (built for 1.78 m, scaled by height), slightly angular tapered geometry,
 * articulated hierarchy: root > pelvis > torso > neck > head, shoulders > upper arm > forearm > hand,
 * hips > thigh > shin > foot. Geometry is shared between all players; materials are shared per kit.
 * Roughly 1,600 triangles per player.
 */
import {
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  Vector2,
  type Material,
  BoxGeometry,
  Vector3,
} from 'three'
import { clamp, lerp } from '../core/math/scalar'
import { BALL, HANDS } from '../simulation/SimulationConfig'
import { BALL_VISUAL_SCALE } from './BallRenderer'
import { createNumberTexture } from './textures'

export interface KitMaterials {
  shirt: MeshStandardMaterial
  shorts: MeshStandardMaterial
  socks: MeshStandardMaterial
  shoes: MeshStandardMaterial
}

export interface Appearance {
  heightCm: number
  build: number // 0.9 slim .. 1.1 broad
  skin: MeshStandardMaterial
  hair: MeshStandardMaterial
  hairStyle: number
  kit: KitMaterials
  number: number
  numberColor: string
  goalkeeper: boolean
}

/**
 * Model proportions (metres) for a 1.78 m player at scale 1. Shared with tests so the model's real
 * size can be checked against the court and goals.
 */
/** Default visual scale (readability): visual size is independent of the physical collision radius. */
export const PLAYER_VISUAL_SCALE = 1.12

export const MODEL_DIMENSIONS = {
  hip: 0.88,
  thigh: 0.42,
  shin: 0.39,
  footHeight: 0.07,
  torsoOffset: 0.04,
  neck: 0.6,
  headCentre: 0.16,
  headTop: 0.105 * 1.08,
} as const

/** Standing height of the model at scale 1 (floor to top of the head). */
export function modelStandingHeight(): number {
  const d = MODEL_DIMENSIONS
  return d.hip + d.torsoOffset + d.neck + d.headCentre + d.headTop
}

/** Height of the sole of the foot above the floor when standing (should be 0). */
export function modelFootClearance(): number {
  const d = MODEL_DIMENSIONS
  return d.hip - d.thigh - d.shin - d.footHeight
}

/**
 * Gait key poses for one leg over a stride (phase 0..1, 0 = foot contact): thigh pitch (negative =
 * forward), knee bend (positive = heel back) and foot pitch (positive = toes down). Interpolated with a
 * cyclic Catmull-Rom spline so the motion is smooth. Running adds a real flight phase: push-off, the
 * heel folding up behind and a knee drive forward, instead of a stiff leg sliding back and forth.
 */
export type Key = [phase: number, thigh: number, knee: number, foot: number]
export const WALK_KEYS: Key[] = [
  [0.0, -0.32, 0.05, -0.1],
  [0.25, 0.0, 0.15, 0.0],
  [0.5, 0.3, 0.2, 0.35],
  [0.65, 0.1, 0.7, 0.15],
  [0.85, -0.28, 0.35, -0.1],
]
export const RUN_KEYS: Key[] = [
  [0.0, -0.3, 0.3, -0.1],
  [0.15, -0.08, 0.32, 0.0],
  [0.3, 0.24, 0.36, 0.35],
  [0.47, 0.02, 1.12, 0.25],
  [0.68, -0.58, 1.08, -0.05],
  [0.86, -0.45, 0.55, -0.18],
]

function catmull(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t
  const t3 = t2 * t
  return (
    0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  )
}

/** Sample a cyclic key table at `phase` (0..1). Returns [thigh, knee, foot]. */
export function sampleGait(keys: Key[], phase: number): [number, number, number] {
  const n = keys.length
  const ph = ((phase % 1) + 1) % 1
  let i = n - 1
  for (let k = 0; k < n; k++) if (keys[k]![0] <= ph) i = k
  const k1 = keys[i]!
  const k2 = keys[(i + 1) % n]!
  const k0 = keys[(i - 1 + n) % n]!
  const k3 = keys[(i + 2) % n]!
  const start = k1[0]
  const span = (k2[0] - start + 1) % 1 || 1
  const t = (((ph - start + 1) % 1) / span) as number
  return [
    catmull(k0[1], k1[1], k2[1], k3[1], t),
    catmull(k0[2], k1[2], k2[2], k3[2], t),
    catmull(k0[3], k1[3], k2[3], k3[3], t),
  ]
}

/** Shared geometries (created once). */
let G: ReturnType<typeof buildGeometries> | null = null

function taper(rTop: number, rBottom: number, length: number, radial = 8): BufferGeometry {
  const g = new CylinderGeometry(rTop, rBottom, length, radial, 1)
  g.translate(0, -length / 2, 0) // pivot at the top joint
  return g
}

function buildGeometries() {
  const torsoProfile = [
    [0.0, 0.0],
    [0.15, 0.0],
    [0.142, 0.1],
    [0.155, 0.22],
    [0.185, 0.36],
    [0.19, 0.45],
    [0.165, 0.53],
    [0.07, 0.58],
  ].map(([r, y]) => new Vector2(r, y))
  const torso = new LatheGeometry(torsoProfile, 12)
  torso.scale(1, 1.08, 0.62)
  const hipsProfile = [
    [0.0, -0.12],
    [0.12, -0.13],
    [0.162, -0.06],
    [0.158, 0.04],
    [0.0, 0.05],
  ].map(([r, y]) => new Vector2(r, y))
  const hips = new LatheGeometry(hipsProfile, 12)
  hips.scale(1, 1, 0.68)

  const head = new SphereGeometry(0.105, 12, 9)
  head.scale(0.88, 1.08, 1.0)
  const hairShort = new SphereGeometry(0.112, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.42)
  hairShort.scale(0.9, 1.06, 1.02)
  const hairLong = new SphereGeometry(0.115, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.58)
  hairLong.scale(0.92, 1.08, 1.04)
  hairLong.translate(0, 0, -0.008)
  const nose = new ConeGeometry(0.017, 0.04, 4)
  nose.rotateX(Math.PI / 2)
  const neck = taper(0.048, 0.055, 0.1)
  // (Arms slimmed 2026-12: 10 cm upper arms, 13 cm sleeves and 9 cm-wide gloves looked swollen,
  // above all stretched out in a keeper's dive or a fall.)
  const upperArm = taper(0.043, 0.035, 0.29)
  const sleeve = taper(0.054, 0.048, 0.13)
  const forearm = taper(0.035, 0.026, 0.25)
  const hand = new SphereGeometry(0.037, 6, 5)
  hand.scale(0.8, 1.15, 0.6)
  const glove = new SphereGeometry(0.048, 6, 5)
  glove.scale(0.8, 1.2, 0.6)
  const thigh = taper(0.088, 0.058, MODEL_DIMENSIONS.thigh)
  const shortsLeg = taper(0.104, 0.096, 0.2)
  const shin = taper(0.056, 0.038, MODEL_DIMENSIONS.shin)
  const foot = new BoxGeometry(0.095, 0.07, 0.26, 1, 1, 2)
  foot.translate(0, -0.035, 0.055)
  // Slightly tapered toe
  const pos = foot.attributes.position!
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i)
    if (z > 0.1) {
      pos.setX(i, pos.getX(i) * 0.75)
      pos.setY(i, pos.getY(i) * 0.85 - 0.004)
    }
  }
  foot.computeVertexNormals()
  const numberPlane = new PlaneGeometry(0.17, 0.17)
  numberPlane.rotateY(Math.PI)
  return {
    torso,
    hips,
    head,
    hairShort,
    hairLong,
    nose,
    neck,
    upperArm,
    sleeve,
    forearm,
    hand,
    glove,
    thigh,
    shortsLeg,
    shin,
    foot,
    numberPlane,
  }
}

export interface Limb {
  upper: Group
  lower: Group
  end: Group
}

export class PlayerModel {
  readonly root = new Group()
  readonly pelvis = new Group()
  readonly torso = new Group()
  readonly head = new Group()
  readonly armL: Limb
  readonly armR: Limb
  readonly legL: Limb
  readonly legR: Limb
  private readonly numberMaterial: Material
  /** Animation state */
  stridePhase = 0
  private runBlend = 0
  private lean = 0
  private torsoTwist = 0
  private smoothSpeed = 0
  /** Stride length factor from the visual size (1 up to the default size). */
  private strideScale = 1
  /** Celebration clock; starts at a different point for each player. */
  private readonly cheerStart = Math.random()
  private cheer = 0
  private moveFwd = 1
  private moveSide = 0
  readonly goalkeeper: boolean
  private readonly baseScale: { x: number; y: number; z: number }

  constructor(a: Appearance) {
    G ??= buildGeometries()
    const g = G
    this.goalkeeper = a.goalkeeper
    const scale = a.heightCm / 178
    // The build widens only the torso and hips (below): a non-uniform scale of the whole model also
    // stretched every limb turned sideways or flat (dives, falls) by up to 10 %.
    this.baseScale = { x: scale, y: scale, z: scale }
    const build = a.build
    this.root.scale.set(this.baseScale.x, this.baseScale.y, this.baseScale.z)

    const mesh = (geo: BufferGeometry, mat: Material) => {
      const m = new Mesh(geo, mat)
      m.castShadow = true
      return m
    }

    // Pelvis at hip height
    this.pelvis.position.y = MODEL_DIMENSIONS.hip
    this.root.add(this.pelvis)
    const hipsM = mesh(g.hips, a.kit.shorts)
    hipsM.scale.set(build, 1, build)
    this.pelvis.add(hipsM)

    // Torso
    this.torso.position.y = 0.04
    this.pelvis.add(this.torso)
    const torsoM = mesh(g.torso, a.kit.shirt)
    torsoM.scale.set(build, 1, build)
    this.torso.add(torsoM)
    const numTex = createNumberTexture(a.number, a.numberColor)
    this.numberMaterial = new MeshStandardMaterial({
      map: numTex,
      transparent: true,
      roughness: 0.7,
      depthWrite: false,
    })
    const num = new Mesh(g.numberPlane, this.numberMaterial)
    num.position.set(0, 0.36, -0.118 * build)
    this.torso.add(num)

    // Neck + head
    const neck = new Group()
    neck.position.y = MODEL_DIMENSIONS.neck
    this.torso.add(neck)
    neck.add(mesh(g.neck, a.skin))
    this.head.position.y = MODEL_DIMENSIONS.headCentre
    neck.add(this.head)
    this.head.add(mesh(g.head, a.skin))
    const noseM = mesh(g.nose, a.skin)
    noseM.position.set(0, -0.005, 0.1)
    this.head.add(noseM)
    if (a.hairStyle !== 3) {
      const hair = mesh(a.hairStyle === 1 ? g.hairLong : g.hairShort, a.hair)
      hair.position.y = a.hairStyle === 2 ? 0.0 : 0.012
      if (a.hairStyle === 2) hair.scale.setScalar(0.97)
      this.head.add(hair)
    }

    // Arms
    const makeArm = (side: 1 | -1): Limb => {
      const upper = new Group()
      upper.position.set(side * 0.2 * build, 0.53, 0)
      this.torso.add(upper)
      upper.add(mesh(g.upperArm, a.goalkeeper ? a.kit.shirt : a.skin))
      upper.add(mesh(g.sleeve, a.kit.shirt))
      const lower = new Group()
      lower.position.y = -0.29
      upper.add(lower)
      lower.add(mesh(g.forearm, a.goalkeeper ? a.kit.shirt : a.skin))
      const end = new Group()
      end.position.y = -0.27
      lower.add(end)
      end.add(mesh(a.goalkeeper ? g.glove : g.hand, a.goalkeeper ? a.kit.shoes : a.skin))
      upper.rotation.z = side * 0.12
      return { upper, lower, end }
    }
    this.armL = makeArm(1)
    this.armR = makeArm(-1)

    // Legs
    const makeLeg = (side: 1 | -1): Limb => {
      const upper = new Group()
      upper.position.set(side * 0.095 * build, -0.04, 0)
      this.pelvis.add(upper)
      upper.add(mesh(g.thigh, a.skin))
      upper.add(mesh(g.shortsLeg, a.kit.shorts))
      const lower = new Group()
      lower.position.y = -MODEL_DIMENSIONS.thigh
      upper.add(lower)
      lower.add(mesh(g.shin, a.kit.socks))
      const end = new Group()
      end.position.y = -MODEL_DIMENSIONS.shin
      lower.add(end)
      end.add(mesh(g.foot, a.kit.shoes))
      return { upper, lower, end }
    }
    this.legL = makeLeg(1)
    this.legR = makeLeg(-1)
  }

  /**
   * Procedural animation. `speed` is the actual ground speed so stride frequency matches movement
   * (reduces foot sliding). Actions override parts of the pose with short, responsive blends.
   */
  animate(dt: number, p: AnimationInput): void {
    // Smoothed speed: the rendered speed is noisy frame to frame; filtering it keeps the gait fluid.
    this.smoothSpeed = lerp(this.smoothSpeed, p.speed, 1 - Math.exp(-dt * 12))
    const speed = this.smoothSpeed
    // Metres per full stride cycle. Longer legs (a player size above the default) take longer strides,
    // so the feet do not slide on the floor; the default and smaller sizes keep the tuned stride.
    const cycle = (1.15 + 0.22 * speed) * this.strideScale
    // Travel direction relative to the body: forwards strides normally, backwards plays the stride in
    // reverse (backpedal) and sideways turns the swing into short side-steps instead of the legs
    // "running on the spot".
    this.moveFwd = lerp(this.moveFwd, Math.cos(p.moveOff), 1 - Math.exp(-dt * 10))
    this.moveSide = lerp(this.moveSide, Math.sin(p.moveOff), 1 - Math.exp(-dt * 10))
    const dirSign = this.moveFwd < -0.25 ? -1 : 1
    const sagittal = Math.max(Math.abs(this.moveFwd), 0.22)
    this.stridePhase =
      (this.stridePhase + dirSign * (speed / cycle) * Math.PI * 2 * dt + Math.PI * 4) % (Math.PI * 2)
    const targetRun = clamp(speed / 7, 0, 1)
    this.runBlend = lerp(this.runBlend, targetRun, 1 - Math.exp(-dt * 10))
    const moving = clamp(speed / 0.6, 0, 1)
    const rb = this.runBlend
    const ph = this.stridePhase

    // Locomotion: keyframed gait (walk -> run blend), smooth spline interpolation.
    const phase = ph / (Math.PI * 2)
    const idleKnee = this.goalkeeper ? 0.55 : 0.12
    const legPose = (legPhase: number): [number, number, number] => {
      const w = sampleGait(WALK_KEYS, legPhase)
      const r = sampleGait(RUN_KEYS, legPhase)
      const thigh = lerp(w[0], r[0], rb)
      const knee = lerp(w[1], r[1], rb)
      const foot = lerp(w[2], r[2], rb)
      // Blend towards the standing pose at low speed; sideways travel shortens the forward swing.
      return [
        lerp(-idleKnee * 0.6, thigh * sagittal, moving),
        lerp(idleKnee, knee * (0.45 + 0.55 * sagittal), moving),
        lerp(0, foot * sagittal, moving),
      ]
    }
    const [tl, kl, fl] = legPose(phase)
    const [tr, kr, fr] = legPose(phase + 0.5)
    // Side-steps: the legs open and close sideways in time with the stride.
    const sideSwing = this.moveSide * 0.22 * moving * Math.sin(ph)
    this.legL.upper.rotation.set(tl, 0, Math.max(0, sideSwing))
    this.legL.lower.rotation.set(kl, 0, 0)
    this.legL.end.rotation.set(fl, 0, 0)
    this.legR.upper.rotation.set(tr, 0, Math.min(0, sideSwing))
    this.legR.lower.rotation.set(kr, 0, 0)
    this.legR.end.rotation.set(fr, 0, 0)

    // Arms swing with the opposite leg, elbows bent (more when running), no wide "pole" swings.
    const armScale = (0.55 + 0.35 * rb) * moving
    const armL = tr * armScale
    const armR = tl * armScale
    this.armL.upper.rotation.x = armL
    this.armR.upper.rotation.x = armR
    const elbowBase = -(0.35 + 1.0 * rb) * moving - (this.goalkeeper ? 0.9 : 0.15) * (1 - moving)
    this.armL.lower.rotation.x = elbowBase - 0.35 * Math.max(0, -armL)
    this.armR.lower.rotation.x = elbowBase - 0.35 * Math.max(0, -armR)
    const armOut = this.goalkeeper ? 0.55 * (1 - moving) + 0.15 : 0.1
    this.armL.upper.rotation.z = armOut
    this.armR.upper.rotation.z = -armOut

    const targetLean =
      (0.05 + 0.16 * rb * (p.sprint ? 1.2 : 1)) * moving + (this.goalkeeper ? 0.28 : 0.02) * (1 - moving)
    this.lean = lerp(this.lean, targetLean, 1 - Math.exp(-dt * 8))
    this.torso.rotation.x = this.lean
    // Hips and shoulders counter-rotate a little with each stride.
    const twist = Math.sin(ph) * (0.05 + 0.1 * rb) * moving
    this.pelvis.rotation.y = -twist
    this.torsoTwist = twist * 1.8
    this.torso.rotation.y = this.torsoTwist
    // Vertical bounce: lowest in mid-stance, highest in flight (twice per stride).
    const bounce = 0.5 + 0.5 * Math.cos(4 * Math.PI * (phase - 0.15))
    this.pelvis.position.y =
      MODEL_DIMENSIONS.hip -
      (0.012 + 0.035 * rb) * bounce * moving -
      0.02 * rb * moving -
      (1 - moving) * (this.goalkeeper ? 0.1 : 0.015)
    this.head.rotation.x = -this.lean * 0.6

    // Ball skills
    if (p.sole) {
      this.legR.upper.rotation.x = -0.45
      this.legR.lower.rotation.x = 0.35
      this.legR.end.rotation.x = -0.35
      this.legL.lower.rotation.x = Math.max(this.legL.lower.rotation.x, 0.25)
    }

    // Actions
    const t = p.actionTime
    this.pelvis.rotation.x = 0
    switch (p.action) {
      case 'fall': {
        // Fouled hard: he goes down forward onto his hands and knees, stays there a moment and gets
        // back up. (The user, 2026-12-09: stretched out flat, arms over his head, he covered 2 m of
        // floor and looked far too big next to the men standing; on all fours he covers about 1.3 m.)
        // (Times as in the simulation's FALL.fallDuration, 1.8 s.)
        const w =
          t < 0.35 ? Math.sin((t / 0.35) * Math.PI * 0.5) : t < 1.15 ? 1 : Math.max(0, 1 - (t - 1.15) / 0.6)
        this.pelvis.rotation.x = 1.3 * w
        this.pelvis.position.y = lerp(this.pelvis.position.y, 0.5, w)
        this.torso.rotation.x = 0.05 * w
        this.head.rotation.x = -0.7 * w
        // Hands on the floor under his shoulders, elbows a little bent.
        this.armL.upper.rotation.set(-1.25 * w, 0, 0.12 * w)
        this.armR.upper.rotation.set(-1.25 * w, 0, -0.12 * w)
        this.armL.lower.rotation.x = -0.45 * w
        this.armR.lower.rotation.x = -0.45 * w
        // Knees on the floor under his hips, shins back along it.
        this.legL.upper.rotation.x = -1.15 * w
        this.legR.upper.rotation.x = -1.05 * w
        this.legL.lower.rotation.x = 1.6 * w
        this.legR.lower.rotation.x = 1.55 * w
        break
      }
      case 'stumble': {
        // Knocked off balance: he lurches forward, arms out to the sides, a quick catch step.
        const k = clamp(t / 0.7, 0, 1)
        const w = Math.sin(k * Math.PI)
        this.torso.rotation.x = this.lean + 0.45 * w
        this.pelvis.position.y -= 0.08 * w
        this.head.rotation.x = -0.3 * w
        this.armL.upper.rotation.set(-0.5 * w, 0, 0.1 + 1.0 * w)
        this.armR.upper.rotation.set(-0.3 * w, 0, -0.1 - 1.1 * w)
        this.legL.upper.rotation.x = -0.7 * w
        this.legL.lower.rotation.x = 0.5 * w
        break
      }
      case 'pass':
      case 'shot': {
        const power = p.action === 'shot' ? 1 : 0.6
        const dur = 0.35
        const k = clamp(t / dur, 0, 1)
        // Wind-up (0..0.25), strike (0.25..0.55), follow-through.
        const leg = p.leftFooted ? this.legL : this.legR
        const other = p.leftFooted ? this.legR : this.legL
        let thigh: number
        let knee: number
        if (k < 0.25) {
          const u = k / 0.25
          thigh = lerp(0, 0.7 * power, u)
          knee = lerp(0.2, 1.4, u)
        } else if (k < 0.55) {
          const u = (k - 0.25) / 0.3
          thigh = lerp(0.7 * power, -1.0 * power, u)
          knee = lerp(1.4, 0.05, u)
        } else {
          const u = (k - 0.55) / 0.45
          thigh = lerp(-1.0 * power, 0, u)
          knee = lerp(0.05, 0.2, u)
        }
        leg.upper.rotation.x = thigh
        leg.lower.rotation.x = knee
        other.lower.rotation.x = 0.3
        other.upper.rotation.x = 0.1
        this.torso.rotation.x = 0.12 + 0.12 * power * Math.sin(k * Math.PI)
        this.armL.upper.rotation.z = 0.5
        this.armR.upper.rotation.z = -0.5
        break
      }
      case 'throw': {
        // Goalkeeper throw: the throwing arm swings from behind the body over/through to the front.
        const k = clamp(t / 0.35, 0, 1)
        const arm = p.leftFooted ? this.armL : this.armR
        const other = p.leftFooted ? this.armR : this.armL
        const side = p.leftFooted ? 1 : -1
        arm.upper.rotation.x =
          k < 0.35 ? lerp(-0.6, 1.1, k / 0.35) : lerp(1.1, -2.1, Math.min(1, (k - 0.35) / 0.45))
        arm.upper.rotation.z = side * 0.25
        arm.lower.rotation.x = -0.35
        other.upper.rotation.x = -1.0
        other.lower.rotation.x = -0.4
        this.torso.rotation.y = side * 0.35 * Math.sin(k * Math.PI)
        this.torso.rotation.x = 0.1 + 0.15 * Math.sin(k * Math.PI)
        break
      }
      case 'tackle': {
        const k = clamp(t / 0.3, 0, 1)
        const w = Math.sin(k * Math.PI)
        this.legR.upper.rotation.x = -1.1 * w
        this.legR.lower.rotation.x = 0.1
        this.legL.lower.rotation.x = 0.9 * w
        this.pelvis.position.y -= 0.15 * w
        this.torso.rotation.x = 0.35 * w
        break
      }
      case 'save': {
        // +1 = the model's left (+x), -1 = its right (never anything else: a missing value would turn
        // every limb transform into NaN and the model would vanish, leaving only its shadow).
        const side = p.saveSide < 0 ? -1 : 1
        const near = side > 0 ? this.armL : this.armR
        const far = side > 0 ? this.armR : this.armL
        if (p.saveDive) {
          // Dive towards the corner: the whole body tips over to the side, low, arms reaching out,
          // then he gets back up.
          // (The save is decided as the ball reaches him: the stretch is there within about 0.08 s,
          // not a quarter of a second after the ball has gone by.)
          const k = clamp(t / 0.9, 0, 1)
          const w = k < 0.09 ? Math.sin((k / 0.09) * Math.PI * 0.5) : k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4
          // A compact side dive: the body tips about 37 degrees towards the ball and drops, the hands
          // go out together towards the ball with the elbows bent, and the knees stay bent under him
          // (no stretched-out "superman" figure).
          // (Hands at about head height, elbows bent: the figure from feet to gloves stays about as long
          // as the player is tall. Arms straight over the head made him look far too big for the goal.)
          // Caught and held: a smaller lean with the upper body coming back upright over the hips and
          // the gloves gathering the ball in front of him. (The user, 2026-12-11: the full dive lean
          // with the ball held looked a little too far sideways.)
          const held = p.holding
          this.pelvis.rotation.z = -side * (held ? 0.36 : 0.65) * w
          this.pelvis.position.x = side * (held ? 0.13 : 0.22) * w
          this.pelvis.position.y = lerp(this.pelvis.position.y, held ? 0.76 : 0.68, w)
          this.torso.rotation.z = (held ? side * 0.12 : -side * 0.1) * w
          // (Arms less far out, the user 2026-12-09: from above the dive still looked far too big.)
          near.upper.rotation.x = -0.75 * w
          near.upper.rotation.z = side * (0.15 + (held ? 0.3 : 0.6) * w)
          near.lower.rotation.x = -1.7 * w
          far.upper.rotation.x = -1.0 * w
          far.upper.rotation.z = side * (held ? 0.3 : 0.5) * w
          far.lower.rotation.x = -1.7 * w
          const push = side > 0 ? this.legR : this.legL
          const lead = side > 0 ? this.legL : this.legR
          push.upper.rotation.set(-0.35 * w, 0, -side * 0.05 * w)
          push.lower.rotation.x = 1.1 * w
          lead.upper.rotation.set(-0.85 * w, 0, side * 0.1 * w)
          lead.lower.rotation.x = 1.45 * w
        } else {
          // Standing save: knees bent, a short step to the ball and the near arm sweeping out to the
          // side to steer the ball wide; the body stays upright.
          // (Arm out within about 0.07 s of the attempt: the ball is at him then.)
          const k = clamp(t / 0.55, 0, 1)
          const w = Math.sin(Math.min(1, k * 8) * Math.PI * 0.5) * (1 - Math.max(0, k - 0.65) / 0.35)
          // (Elbow bent, the arm not straight out at shoulder height: the user, 2026-12-09, it looked
          // stretched.)
          near.upper.rotation.z = side * (0.25 + 0.85 * w)
          near.upper.rotation.x = -0.7 * w
          near.lower.rotation.x = -0.25 - 0.55 * w
          // The other hand comes across to the ball too (both hands push it wide).
          far.upper.rotation.x = -1.1 * w
          far.upper.rotation.z = side * 0.75 * w
          this.torso.rotation.z = -side * 0.22 * w
          this.pelvis.position.x = side * 0.16 * w
          this.pelvis.position.y -= 0.1 * w
          const step = side > 0 ? this.legL : this.legR
          step.upper.rotation.z = side * 0.3 * w
        }
        break
      }
      default:
        this.torso.rotation.z = 0
    }
    if (p.action !== 'save') {
      this.torso.rotation.z = 0
      this.pelvis.rotation.z = 0
      this.pelvis.position.x = 0
    }
    if (p.action !== 'throw') this.torso.rotation.y = this.torsoTwist
    if (p.celebrating) {
      // Arms up and small hops, each at his own beat.
      this.cheer += dt
      const hop = Math.abs(Math.sin(this.cheer * 6.5))
      this.armL.upper.rotation.set(-2.7 - 0.25 * hop, 0, 0.35)
      this.armR.upper.rotation.set(-2.7 - 0.25 * hop, 0, -0.35)
      this.armL.lower.rotation.x = -0.3
      this.armR.lower.rotation.x = -0.3
      this.pelvis.position.y += 0.12 * hop
      this.head.rotation.x = -0.2
    } else this.cheer = this.cheerStart
    // During a dive the arms keep the dive pose even when he holds the ball (the ball is drawn between
    // the gloves instead); reaching for a ball at standing height from a tipped body stretched the arms.
    const diving = p.action === 'save' && p.saveDive && p.actionTime < 0.9
    if (p.holding && !diving && p.action !== 'pass' && p.action !== 'shot' && p.action !== 'throw') {
      // Ball held in both hands: the hands are placed on either side of the ball (simple two-bone IK).
      this.torso.rotation.x = 0
      const sx = this.root.scale.x
      const sy = this.root.scale.y
      const sz = this.root.scale.z
      const ballR = BALL.radius * BALL_VISUAL_SCALE
      // Ball centre in root space (the simulation carries it at HANDS.forward / HANDS.height + radius).
      const by = (HANDS.height + ballR) / sy
      const bz = HANDS.forward / sz
      const torsoY = this.pelvis.position.y + this.torso.position.y
      const hx = (ballR + 0.035) / sx
      this.reachArm(this.armL, 1, hx, by - torsoY, bz)
      this.reachArm(this.armR, -1, -hx, by - torsoY, bz)
    }
  }

  /**
   * Point an arm so its hand reaches a target given in torso space. Two-bone IK in the arm's pitch
   * plane: the elbow bends downwards/outwards, as when holding a ball.
   */
  private reachArm(limb: Limb, side: 1 | -1, tx: number, ty: number, tz: number): void {
    const a = 0.29 // upper arm
    const b = 0.27 // forearm to the centre of the hand
    const dx = tx - side * 0.2
    const dy = ty - 0.53
    const dz = tz
    const L = clamp(Math.hypot(dx, dy, dz), 0.08, a + b - 0.001)
    const ux = dx / L
    const uy = dy / L
    const uz = dz / L
    const elbow = Math.PI - Math.acos(clamp((a * a + b * b - L * L) / (2 * a * b), -1, 1))
    const alpha = Math.acos(clamp((a * a + L * L - b * b) / (2 * a * L), -1, 1))
    const roll = Math.asin(clamp(ux, -1, 1))
    const pitch = Math.atan2(-uz, -uy)
    limb.upper.rotation.set(pitch + alpha, 0, roll)
    limb.lower.rotation.set(-elbow, 0, 0)
    limb.end.rotation.set(0, 0, 0)
  }

  /** World position between the two hands (for drawing a ball held during a dive). */
  handsCentre(out: Vector3): Vector3 {
    this.root.updateMatrixWorld(true)
    this.armL.end.getWorldPosition(out)
    const r = this.armR.end.getWorldPosition(new Vector3())
    return out.add(r).multiplyScalar(0.5)
  }

  /**
   * Seated, at rest (a substitute on the bench, an official at the table): the pelvis down at seat
   * height, thighs forward, shins down, hands on the knees. For figures that are not animated.
   */
  sit(): void {
    this.pelvis.position.y = MODEL_DIMENSIONS.hip - MODEL_DIMENSIONS.thigh
    for (const leg of [this.legL, this.legR]) {
      leg.upper.rotation.set(-Math.PI / 2, 0, 0)
      leg.lower.rotation.set(Math.PI / 2, 0, 0)
    }
    for (const arm of [this.armL, this.armR]) {
      arm.upper.rotation.x = -0.45
      arm.lower.rotation.x = -0.9
    }
  }

  /** Visual size multiplier on top of the player's real height (1 = true size). */
  setVisualScale(k: number): void {
    // The keeper stands in front of a 2 m goal: enlarging him as much as the outfield players makes
    // him look too big for it, so he gets half of the enlargement.
    if (this.goalkeeper) k = 1 + (k - 1) * 0.5
    this.strideScale = Math.max(1, k / PLAYER_VISUAL_SCALE)
    this.root.scale.set(this.baseScale.x * k, this.baseScale.y * k, this.baseScale.z * k)
  }

  dispose(): void {
    this.numberMaterial.dispose()
    const m = this.numberMaterial as MeshStandardMaterial
    m.map?.dispose()
  }
}

export interface AnimationInput {
  speed: number
  /** Direction of travel relative to the facing (radians, 0 = forwards, ±PI = backwards). */
  moveOff: number
  /** Goalkeeper save is a dive (else a standing parry). */
  saveDive: boolean
  celebrating?: boolean
  sprint: boolean
  sole: boolean
  action: string
  actionTime: number
  leftFooted: boolean
  saveSide: number
  /** Goalkeeper holding the ball in the hands. */
  holding: boolean
}
