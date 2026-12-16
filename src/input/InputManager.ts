import { clamp } from '../core/math/scalar'
import { clampLen, len, type Vec2 } from '../core/math/vec2'
import type { Command, ShotKind } from '../simulation/Commands'
import { DT, PASS, SHOT, THROW, CHIP } from '../simulation/SimulationConfig'
import { screenToSimDirection, type ScreenBasis } from '../camera/ScreenToWorld'
import {
  DEFAULT_GAMEPAD,
  DEFAULT_KEYBOARD,
  GAMEPAD_DEADZONE,
  TRIGGER_MIN,
  FLICK,
  type InputAction,
  type KeyBindings,
} from './InputMapping'

const ACTIONS = Object.keys(DEFAULT_KEYBOARD) as InputAction[]
/** A run press this close before a pass (ticks, 0.1 s) is taken as pressed together with it. */
const RUN_WITH_PASS_TICKS = 6

/**
 * Shot power for a press of `seconds`: a tap (up to SHOT.tapTime) is the placed shot; any longer press
 * is a driven shot that grows with the hold up to full power at SHOT.maxChargeTime. (A press up to a
 * quarter of a second used to give the tap's power too, so most shots came out the same.)
 */
export function shotPowerForHold(seconds: number): number {
  if (seconds <= SHOT.tapTime) return 0.3
  const k = clamp((seconds - SHOT.tapTime) / (SHOT.maxChargeTime - SHOT.tapTime), 0, 1)
  return SHOT.placedMaxPower + 0.01 + (1 - SHOT.placedMaxPower - 0.01) * k
}

/**
 * Collects keyboard and gamepad state and turns it into simulation commands once per fixed tick.
 * Movement is always relative to the visible screen orientation (via the camera basis).
 * Shot power is charged in simulation ticks so recorded command streams stay deterministic.
 */
export class InputManager {
  private readonly keys = new Set<string>()
  private readonly codeToAction = new Map<string, InputAction>()
  private held = new Set<InputAction>()
  private prevHeld = new Set<InputAction>()
  /** The right stick last tick out past `FLICK.out` (re-armed below `FLICK.back`), L3 / R3 held. */
  private flickOut = false
  private stopHeld = false
  /** This tick's own touch from the pad (X1.5): a screen direction, or zero for a stop. */
  private flickNow: Vec2 | null = null
  /**
   * Actions whose key went down since the last sample. A quick tap can go down and up between two
   * samples (low frame rates, fast fingers); latching keeps such taps from being lost.
   */
  private tapped = new Set<InputAction>()
  private shootTicks = 0
  /** A special shot asked for while the shot was charged (X1.8): sole held a chip, RB a finesse. */
  private shotMod: ShotKind | null = null
  /** RB is held after a directed run was called (X1.8): no plain run on top of it. */
  private runDirected = false
  /**
   * Throw mode: the controlled keeper holds the ball in the hands. Pass/shoot/through keys charge the
   * throw (hold for power, release to throw) and the direction keys aim instead of moving.
   */
  private throwMode = false
  private throwTicks = 0
  /** Manual passing: pass/through keys charge the pass power (hold, release to pass). */
  private passCharge = false
  private passTicks = 0
  private passThrough = false
  /**
   * The run button: alone it calls a teammate's run (`CallRun`), a short moment after the press so that
   * pressing it together with pass makes the pass a give-and-go instead (`Pass.run`: the passer runs).
   */
  private runPending = 0
  private runWithPass = false
  private lastMove: Vec2 = { x: 0, y: 0 }
  /** UI-level actions (pause, camera, help) pressed since the last poll. */
  private uiPresses: InputAction[] = []
  private readonly target: Window

  constructor(target: Window = window, bindings: KeyBindings = DEFAULT_KEYBOARD) {
    this.target = target
    this.setBindings(bindings)
    target.addEventListener('keydown', this.onKeyDown)
    target.addEventListener('keyup', this.onKeyUp)
    target.addEventListener('blur', this.onBlur)
  }

  /** Apply (re)bound keys; takes effect immediately. */
  setBindings(bindings: KeyBindings): void {
    this.codeToAction.clear()
    for (const action of ACTIONS)
      for (const code of bindings[action] ?? []) this.codeToAction.set(code, action)
    this.keys.clear()
  }

  dispose(): void {
    this.target.removeEventListener('keydown', this.onKeyDown)
    this.target.removeEventListener('keyup', this.onKeyUp)
    this.target.removeEventListener('blur', this.onBlur)
  }

  /** Current shot or throw charge 0..1 (for the HUD power bar and the aim arrow). */
  get shotCharge(): number {
    if (this.throwTicks > 0) return clamp((this.throwTicks * DT) / THROW.maxChargeTime, 0, 1)
    if (this.passTicks > 0)
      return clamp((this.passTicks * DT) / (this.passThrough ? CHIP.chargeTime : PASS.chargeTime), 0, 1)
    return this.shootTicks > 0 ? clamp((this.shootTicks * DT) / SHOT.maxChargeTime, 0, 1) : 0
  }

  /** True while a throw is being charged. */
  get charging(): boolean {
    return this.throwTicks > 0
  }

  /** Switch throw mode on while the controlled keeper holds the ball in the hands. */
  setThrowMode(on: boolean): void {
    if (on === this.throwMode) return
    this.throwMode = on
    this.throwTicks = 0
    // A shoot key still held from the throw must not start charging a shot for the receiver.
    this.shootTicks = !on && this.held.has('shoot') ? -1 : 0
  }

  /**
   * Charged passing on/off: while the controlled player has the ball (or it is on its way to him) the
   * pass and chip keys charge power and play on release; otherwise the pass key tackles at once.
   */
  setPassCharge(on: boolean): void {
    if (on === this.passCharge) return
    this.passCharge = on
    // Switching on keeps a charge already started (pressed just before the ball arrived).
    if (!on) this.passTicks = 0
  }

  /** Pop UI actions (pause / camera / help) that were pressed. */
  takeUiPresses(): InputAction[] {
    const p = this.uiPresses
    this.uiPresses = []
    return p
  }

  /** Clear stale input when play stops or the game pauses. */
  reset(): void {
    this.shootTicks = 0
    this.shotMod = null
    this.throwTicks = 0
    this.passTicks = 0
    this.runPending = 0
    this.runWithPass = false
    this.held.clear()
    this.prevHeld.clear()
    this.tapped.clear()
  }

  /** Sample once per simulation tick. */
  sample(basis: ScreenBasis): Command[] {
    this.prevHeld = this.held
    this.held = new Set<InputAction>()
    for (const code of this.keys) {
      const a = this.codeToAction.get(code)
      if (a) this.held.add(a)
    }
    const stick = this.pollGamepad(this.held)

    let sx = (this.held.has('right') ? 1 : 0) - (this.held.has('left') ? 1 : 0)
    let sy = (this.held.has('up') ? 1 : 0) - (this.held.has('down') ? 1 : 0)
    if (len(stick) > 0) {
      sx = stick.x
      sy = stick.y
    }
    const screen = clampLen({ x: sx, y: sy }, 1)
    const dir = screenToSimDirection(screen, basis)
    this.lastMove = dir

    if (this.throwMode) return this.sampleThrow(dir)

    const commands: Command[] = [{ type: 'Move', dir, ...this.moveFlags() }]
    // RB held and the right stick pushed out: a run that way (X1.8), not a touch; RB released alone
    // then calls nothing more.
    if (this.flickNow && len(this.flickNow) > 0 && this.held.has('run')) {
      commands.push({ type: 'CallRun', dir: screenToSimDirection(this.flickNow, basis) })
      this.flickNow = null
      this.runPending = 0
      this.runDirected = true
    }
    // His own touch (X1.5): the right stick flicked out pushes the ball that way, L3 / R3 stops it.
    if (this.flickNow) {
      const f = this.flickNow
      commands.push({ type: 'Touch', dir: len(f) > 0 ? screenToSimDirection(f, basis) : { x: 0, y: 0 } })
      this.flickNow = null
    }
    if (this.passCharge) this.sampleChargedPass(dir, commands)
    else {
      // Without the ball: the pass key tackles (or plays a one-touch pass) at once.
      if (this.pressed('pass')) commands.push({ type: 'Pass', dir, through: false })
      if (this.pressed('through')) commands.push({ type: 'Pass', dir, through: false, chip: true, power: 0 })
    }
    if (this.pressed('switch')) commands.push({ type: 'SwitchPlayer', dir })
    this.sampleRun(commands)

    // Shooting: hold to charge, release to shoot; full charge fires automatically. The sole (LT) or
    // RB held at any time during the charge makes it a chip or a finesse shot (X1.8).
    if (this.held.has('shoot') || this.tapped.has('shoot')) {
      if (this.held.has('sole')) this.shotMod = 'chip'
      else if (this.held.has('run') && this.shotMod === null) this.shotMod = 'finesse'
    }
    const mod = this.shotMod ? { kind: this.shotMod } : {}
    if (this.held.has('shoot')) {
      // shootTicks < 0: the key is still held after a shot/throw; wait for release.
      if (this.shootTicks >= 0) {
        this.shootTicks++
        if (this.shootTicks * DT >= SHOT.maxChargeTime) {
          commands.push({ type: 'Shoot', dir, power: 1, ...mod })
          this.shootTicks = -1
          this.shotMod = null
        }
      }
    } else if (this.shootTicks > 0) {
      const power = shotPowerForHold(this.shootTicks * DT)
      commands.push({ type: 'Shoot', dir: this.lastMove, power, ...mod })
      this.shootTicks = 0
      this.shotMod = null
    } else {
      // A tap that was released before any sample saw it held is a quick shot.
      if (this.shootTicks === 0 && this.tapped.has('shoot'))
        commands.push({ type: 'Shoot', dir, power: 0.3, ...mod })
      this.shootTicks = 0
      this.shotMod = null
    }
    this.tapped.clear()
    return commands
  }

  /**
   * Charged passing: hold the pass key for a firmer ground pass, or the chip key (the old through-pass
   * key) for a higher, longer chip; release to play it, a full charge plays it at once. A quick tap
   * is the softest pass / the smallest chip (just over a leg).
   */
  private sampleChargedPass(dir: Vec2, commands: Command[]): void {
    const holdPass = this.held.has('pass')
    const holdChip = this.held.has('through')
    if (holdPass || holdChip) {
      if (this.passTicks < 0) return // still held after a full-power pass
      this.passTicks++
      this.passThrough = holdChip && !holdPass
      const full = this.passThrough ? CHIP.chargeTime : PASS.chargeTime
      if (this.passTicks * DT >= full) {
        commands.push({ type: 'Pass', dir, through: false, power: 1, chip: this.passThrough })
        this.passTicks = -1
      }
      return
    }
    if (this.passTicks > 0) {
      const full = this.passThrough ? CHIP.chargeTime : PASS.chargeTime
      // The first ticks of a press count as a tap (power 0).
      const power = clamp((this.passTicks * DT - 0.06) / (full - 0.06), 0, 1)
      commands.push({ type: 'Pass', dir, through: false, power, chip: this.passThrough })
    } else if (this.passTicks === 0 && (this.tapped.has('pass') || this.tapped.has('through'))) {
      commands.push({ type: 'Pass', dir, through: false, power: 0, chip: this.tapped.has('through') })
    }
    this.passTicks = 0
  }

  /** See `runPending`: a lone run press calls a run; with a pass (pressed together or held) the passer runs. */
  private sampleRun(commands: Command[]): void {
    const passing = this.held.has('pass') || this.held.has('through')
    const runNow = this.held.has('run') || this.tapped.has('run')
    const pass = commands.find((c): c is Extract<Command, { type: 'Pass' }> => c.type === 'Pass')
    // (RB with the shot key held is the finesse shot, X1.8, not a called run.)
    if ((this.held.has('shoot') || this.tapped.has('shoot')) && !pass) {
      this.runPending = 0
      return
    }
    if (!this.held.has('run')) this.runDirected = false
    if (this.pressed('run') && !passing && !pass && !this.runDirected) this.runPending = RUN_WITH_PASS_TICKS
    if (runNow && (passing || pass)) this.runWithPass = true
    if (passing && this.runPending > 0) {
      this.runWithPass = true
      this.runPending = 0
    }
    if (pass) {
      if (this.runWithPass || this.runPending > 0 || runNow) pass.run = true
      this.runWithPass = false
      this.runPending = 0
    } else if (this.runPending > 0 && --this.runPending === 0) commands.push({ type: 'CallRun' })
    if (!passing && !runNow && this.runPending === 0 && !pass) this.runWithPass = false
  }

  /** Keeper throw: hold pass/shoot/through to charge, aim with the direction keys, release to throw. */
  private sampleThrow(dir: Vec2): Command[] {
    const throwKeys: InputAction[] = ['pass', 'shoot', 'through']
    const holding = throwKeys.some((a) => this.held.has(a))
    const tapped = throwKeys.some((a) => this.tapped.has(a))
    const commands: Command[] = []
    if (holding) {
      this.throwTicks++
      commands.push({ type: 'Move', dir, sprint: false, sole: false, aimOnly: true })
      if (this.throwTicks * DT >= THROW.maxChargeTime) {
        commands.push({ type: 'Throw', dir, power: 1 })
        this.throwTicks = 0
      }
    } else {
      // Not charging: the keeper may walk with the ball in his hands inside his penalty area
      // (after a save and at goal clearances). While charging a throw the keys only aim.
      commands.push({
        type: 'Move',
        dir,
        sprint: this.held.has('sprint'),
        sole: false,
        ...(this.triggers.sprint !== null && !this.keyHeld('sprint')
          ? { sprintAmount: this.triggers.sprint }
          : {}),
      })
      if (this.throwTicks > 0) {
        commands.push({
          type: 'Throw',
          dir,
          power: clamp((this.throwTicks * DT) / THROW.maxChargeTime, 0.2, 1),
        })
      } else if (tapped) {
        // A tap released before any sample saw it held: a soft throw.
        commands.push({ type: 'Throw', dir, power: 0.2 })
      }
      this.throwTicks = 0
    }
    if (this.pressed('switch')) commands.push({ type: 'SwitchPlayer', dir })
    this.tapped.clear()
    return commands
  }

  private pressed(a: InputAction): boolean {
    return (this.held.has(a) && !this.prevHeld.has(a)) || this.tapped.has(a)
  }

  /** How far the gamepad's sprint / sole triggers are pressed this tick (X1.4); null: not from a pad. */
  private triggers: { sprint: number | null; sole: number | null } = { sprint: null, sole: null }

  /** The Move command's sprint and sole, with the analog trigger amounts when they come from a pad. */
  private moveFlags(): { sprint: boolean; sole: boolean; sprintAmount?: number; soleAmount?: number } {
    let sprint = this.held.has('sprint')
    let sole = this.held.has('sole')
    const r = sprint && !this.keyHeld('sprint') ? this.triggers.sprint : null
    const l = sole && !this.keyHeld('sole') ? this.triggers.sole : null
    // Both triggers: the sole wins unless RT is pressed at least half way (X1.4).
    if (sprint && sole && r !== null && l !== null) {
      if (r >= 0.5) sole = false
      else sprint = false
    }
    return {
      sprint,
      sole,
      ...(r !== null ? { sprintAmount: r } : {}),
      ...(l !== null ? { soleAmount: l } : {}),
    }
  }

  private keyHeld(a: InputAction): boolean {
    for (const code of this.keys) if (this.codeToAction.get(code) === a) return true
    return false
  }

  private pollGamepad(held: Set<InputAction>): Vec2 {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : []
    this.triggers = { sprint: null, sole: null }
    this.flickNow = null
    for (const pad of pads) {
      if (!pad) continue
      // The analog triggers: their travel past a small dead zone, at least `TRIGGER_MIN` once pressed.
      for (const action of ['sprint', 'sole'] as const) {
        const b = DEFAULT_GAMEPAD[action]?.[0]
        const btn = b === undefined ? undefined : pad.buttons[b]
        if (btn?.pressed) this.triggers[action] = clamp((btn.value - 0.05) / 0.85, TRIGGER_MIN, 1)
      }
      for (const [action, buttons] of Object.entries(DEFAULT_GAMEPAD) as [InputAction, number[]][]) {
        if (buttons.some((b) => pad.buttons[b]?.pressed)) held.add(action)
      }
      // The right stick flicked out (from near the middle) and L3 / R3 (X1.5).
      const rx = pad.axes[2] ?? 0
      const ry = -(pad.axes[3] ?? 0)
      const rm = Math.hypot(rx, ry)
      if (!this.flickOut && rm > FLICK.out) this.flickNow = { x: rx / rm, y: ry / rm }
      this.flickOut = rm > FLICK.back && (this.flickOut || rm > FLICK.out)
      const stop = FLICK.stopButtons.some((b) => pad.buttons[b]?.pressed)
      if (stop && !this.stopHeld) this.flickNow = { x: 0, y: 0 }
      this.stopHeld = stop
      const x = pad.axes[0] ?? 0
      const y = -(pad.axes[1] ?? 0)
      const m = Math.hypot(x, y)
      if (m > GAMEPAD_DEADZONE) {
        const scaled = (m - GAMEPAD_DEADZONE) / (1 - GAMEPAD_DEADZONE)
        return { x: (x / m) * Math.min(1, scaled), y: (y / m) * Math.min(1, scaled) }
      }
      return { x: 0, y: 0 }
    }
    return { x: 0, y: 0 }
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const action = this.codeToAction.get(e.code)
    if (!action) return
    // Leave keyboard navigation of menu form controls (settings selects, Camera Lab sliders) alone —
    // except the pause and Camera Lab keys, which must still close their panel when a control has
    // the focus.
    if (isFormControl(e.target) && action !== 'pause' && action !== 'cameraLab') return
    // Keep arrows/space from scrolling and F5 from reloading during play.
    e.preventDefault()
    if (
      !e.repeat &&
      (action === 'pause' ||
        action === 'camera' ||
        action === 'cameraLab' ||
        action === 'aiDebug' ||
        action === 'help')
    )
      this.uiPresses.push(action)
    if (!e.repeat) this.tapped.add(action)
    this.keys.add(e.code)
  }

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code)
  }

  private onBlur = (): void => {
    this.keys.clear()
  }
}

function isFormControl(t: EventTarget | null): boolean {
  const tag = (t as { tagName?: string } | null)?.tagName
  return tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA'
}
