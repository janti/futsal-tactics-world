import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Command } from '../../src/simulation/Commands'
import { InputManager } from '../../src/input/InputManager'
import { basisForOrientation } from '../../src/camera/ScreenToWorld'

function key(target: EventTarget, type: 'keydown' | 'keyup', code: string) {
  target.dispatchEvent(Object.assign(new Event(type), { code, repeat: false }))
}

describe('input manager', () => {
  const basis = basisForOrientation(1)

  it('a tap that goes down and up between two samples is not lost', () => {
    const target = new EventTarget()
    const input = new InputManager(target as unknown as Window)
    key(target, 'keydown', 'KeyZ')
    key(target, 'keyup', 'KeyZ')
    const cmds = input.sample(basis)
    expect(cmds.filter((c) => c.type === 'Pass')).toHaveLength(1)
    // ...and it fires only once.
    expect(input.sample(basis).some((c) => c.type === 'Pass')).toBe(false)
  })

  it('the run button alone calls a run (once, a moment later); with a pass the pass is a give-and-go', () => {
    const target = new EventTarget()
    const input = new InputManager(target as unknown as Window)
    key(target, 'keydown', 'KeyB')
    const alone = []
    for (let i = 0; i < 20; i++) alone.push(...input.sample(basis))
    key(target, 'keyup', 'KeyB')
    expect(alone.filter((c) => c.type === 'CallRun')).toHaveLength(1)
    // Run, then pass two ticks later: no called run, the pass carries the run.
    key(target, 'keydown', 'KeyB')
    const both = [...input.sample(basis), ...input.sample(basis)]
    key(target, 'keydown', 'KeyZ')
    key(target, 'keyup', 'KeyZ')
    for (let i = 0; i < 20; i++) both.push(...input.sample(basis))
    expect(both.some((c) => c.type === 'CallRun')).toBe(false)
    const pass = both.find((c) => c.type === 'Pass')
    expect(pass?.type === 'Pass' && pass.run).toBe(true)
  })

  it('a held key fires once, not every tick', () => {
    const target = new EventTarget()
    const input = new InputManager(target as unknown as Window)
    key(target, 'keydown', 'KeyV')
    let n = 0
    for (let i = 0; i < 10; i++) n += input.sample(basis).filter((c) => c.type === 'SwitchPlayer').length
    expect(n).toBe(1)
  })

  it('a very quick shoot tap still shoots (minimum power)', () => {
    const target = new EventTarget()
    const input = new InputManager(target as unknown as Window)
    key(target, 'keydown', 'KeyX')
    key(target, 'keyup', 'KeyX')
    const shot = input.sample(basis).find((c) => c.type === 'Shoot')
    expect(shot).toBeDefined()
    expect(input.sample(basis).some((c) => c.type === 'Shoot')).toBe(false)
  })

  it('the sole held while charging makes a chip, RB a finesse shot (no called run); alone a normal shot', () => {
    const shotWith = (mod: string | null) => {
      const target = new EventTarget()
      const input = new InputManager(target as unknown as Window)
      key(target, 'keydown', 'KeyX')
      const out: Command[] = []
      for (let i = 0; i < 10; i++) {
        if (i === 3 && mod) key(target, 'keydown', mod)
        out.push(...input.sample(basis))
      }
      key(target, 'keyup', 'KeyX')
      if (mod) key(target, 'keyup', mod)
      for (let i = 0; i < 40; i++) out.push(...input.sample(basis))
      const shots = out.filter((c) => c.type === 'Shoot')
      expect(shots).toHaveLength(1)
      expect(out.some((c) => c.type === 'CallRun')).toBe(false)
      const sh = shots[0]!
      return sh.type === 'Shoot' ? sh.kind : 'none'
    }
    expect(shotWith('Space')).toBe('chip')
    expect(shotWith('KeyB')).toBe('finesse')
    expect(shotWith(null)).toBeUndefined()
  })

  it('holding shoot charges and releases one shot with more power', () => {
    const target = new EventTarget()
    const input = new InputManager(target as unknown as Window)
    key(target, 'keydown', 'KeyX')
    const shots = []
    for (let i = 0; i < 20; i++) shots.push(...input.sample(basis).filter((c) => c.type === 'Shoot'))
    key(target, 'keyup', 'KeyX')
    shots.push(...input.sample(basis).filter((c) => c.type === 'Shoot'))
    expect(shots).toHaveLength(1)
    const s = shots[0]!
    expect(s.type === 'Shoot' && s.power).toBeGreaterThan(0.4)
  })

  it('movement is screen-relative: "up" is the attacking direction at the top of the screen', () => {
    const target = new EventTarget()
    const input = new InputManager(target as unknown as Window)
    key(target, 'keydown', 'ArrowUp')
    const move = input.sample(basis).find((c) => c.type === 'Move')
    expect(move?.type === 'Move' && move.dir.y).toBeCloseTo(1)
  })
})

describe('input manager: keeper throw mode', () => {
  const basis = basisForOrientation(1)

  it('holding a throw key aims (no movement) and releasing throws with charged power', () => {
    const target = new EventTarget()
    const input = new InputManager(target as unknown as Window)
    input.setThrowMode(true)
    key(target, 'keydown', 'ArrowRight')
    key(target, 'keydown', 'KeyZ')
    const during = input.sample(basis)
    const move = during.find((c) => c.type === 'Move')
    expect(move?.type === 'Move' && move.aimOnly).toBe(true)
    expect(during.some((c) => c.type === 'Pass' || c.type === 'Throw')).toBe(false)
    for (let i = 0; i < 20; i++) input.sample(basis)
    expect(input.shotCharge).toBeGreaterThan(0.3)
    key(target, 'keyup', 'KeyZ')
    const release = input.sample(basis)
    const t = release.find((c) => c.type === 'Throw')
    expect(t?.type === 'Throw' && t.power).toBeGreaterThan(0.3)
    expect(t?.type === 'Throw' && t.dir.x).toBeLessThan(-0.9) // screen right = sim -x
  })

  it('direction keys alone walk the keeper with the ball in his hands; holding a throw key aims', () => {
    const target = new EventTarget()
    const input = new InputManager(target as unknown as Window)
    input.setThrowMode(true)
    key(target, 'keydown', 'ArrowLeft')
    key(target, 'keydown', 'ShiftLeft')
    const move = input.sample(basis).find((c) => c.type === 'Move')
    expect(move?.type === 'Move' && !move.aimOnly).toBe(true)
    expect(move?.type === 'Move' && move.sprint).toBe(true)
    expect(move?.type === 'Move' && move.dir.x).toBeGreaterThan(0.9) // screen left = sim +x
  })

  it('a quick tap is a soft throw; no pass or shot commands in throw mode', () => {
    const target = new EventTarget()
    const input = new InputManager(target as unknown as Window)
    input.setThrowMode(true)
    key(target, 'keydown', 'KeyX')
    key(target, 'keyup', 'KeyX')
    const cmds = input.sample(basis)
    const t = cmds.find((c) => c.type === 'Throw')
    expect(t?.type === 'Throw' && t.power).toBeCloseTo(0.2)
    expect(cmds.some((c) => c.type === 'Shoot' || c.type === 'Pass')).toBe(false)
  })

  it('a shoot key still held after the throw does not charge a shot for the receiver', () => {
    const target = new EventTarget()
    const input = new InputManager(target as unknown as Window)
    input.setThrowMode(true)
    key(target, 'keydown', 'KeyX')
    for (let i = 0; i < 5; i++) input.sample(basis)
    input.setThrowMode(false)
    for (let i = 0; i < 10; i++) expect(input.sample(basis).some((c) => c.type === 'Shoot')).toBe(false)
    key(target, 'keyup', 'KeyX')
    expect(input.sample(basis).some((c) => c.type === 'Shoot')).toBe(false)
  })
})

describe('input manager: full-power shot', () => {
  it('holding shoot past full charge fires exactly one shot until the key is released', () => {
    const target = new EventTarget()
    const input = new InputManager(target as unknown as Window)
    key(target, 'keydown', 'KeyX')
    let shots = 0
    for (let i = 0; i < 200; i++)
      shots += input.sample(basisForOrientation(1)).filter((c) => c.type === 'Shoot').length
    key(target, 'keyup', 'KeyX')
    shots += input.sample(basisForOrientation(1)).filter((c) => c.type === 'Shoot').length
    expect(shots).toBe(1)
  })
})

describe('input manager: analog triggers (X1.4)', () => {
  const basis = basisForOrientation(1)
  function pad(rt: number, lt: number) {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
    buttons[7] = { pressed: rt > 0.05, value: rt }
    buttons[6] = { pressed: lt > 0.05, value: lt }
    vi.stubGlobal('navigator', { getGamepads: () => [{ buttons, axes: [0, -1, 0, 0] }] })
  }
  function move(input: InputManager) {
    return input.sample(basis).find((c) => c.type === 'Move') as Extract<Command, { type: 'Move' }>
  }
  afterEach(() => vi.unstubAllGlobals())

  it('RT and LT give how far they are pressed; the keyboard stays full', () => {
    const target = new EventTarget()
    const input = new InputManager(target as unknown as Window)
    pad(0.5, 0)
    const half = move(input)
    expect(half.sprint).toBe(true)
    expect(half.sprintAmount).toBeGreaterThan(0.4)
    expect(half.sprintAmount).toBeLessThan(0.6)
    pad(1, 0)
    expect(move(input).sprintAmount).toBe(1)
    pad(0, 0.3)
    const sole = move(input)
    expect(sole.sole).toBe(true)
    expect(sole.soleAmount).toBeLessThan(0.4)
    pad(0, 0)
    key(target, 'keydown', 'ShiftLeft')
    const keys = move(input)
    expect(keys.sprint).toBe(true)
    expect(keys.sprintAmount).toBeUndefined()
  })

  it('both triggers: the sole wins unless RT is pressed at least half way', () => {
    const input = new InputManager(new EventTarget() as unknown as Window)
    pad(0.3, 1)
    const a = move(input)
    expect([a.sprint, a.sole]).toEqual([false, true])
    pad(0.9, 1)
    const b = move(input)
    expect([b.sprint, b.sole]).toEqual([true, false])
  })
})

describe('input manager: right stick touches (X1.5)', () => {
  const basis = basisForOrientation(1)
  function pad(rx: number, ry: number, l3 = false, rb = false) {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
    buttons[10] = { pressed: l3, value: l3 ? 1 : 0 }
    buttons[5] = { pressed: rb, value: rb ? 1 : 0 }
    vi.stubGlobal('navigator', { getGamepads: () => [{ buttons, axes: [0, 0, rx, ry] }] })
  }
  const touches = (input: InputManager) =>
    input.sample(basis).filter((c) => c.type === 'Touch') as Extract<Command, { type: 'Touch' }>[]
  afterEach(() => vi.unstubAllGlobals())

  it('one flick out is one touch, again only after the stick comes back; L3 is a stop', () => {
    const input = new InputManager(new EventTarget() as unknown as Window)
    pad(0, 0)
    expect(touches(input)).toHaveLength(0)
    pad(0, -1)
    const t = touches(input)
    expect(t).toHaveLength(1)
    expect(Math.hypot(t[0]!.dir.x, t[0]!.dir.y)).toBeCloseTo(1)
    pad(0, -0.9)
    expect(touches(input)).toHaveLength(0)
    pad(0.1, 0)
    expect(touches(input)).toHaveLength(0)
    pad(1, 0)
    expect(touches(input)).toHaveLength(1)
    pad(0, 0, true)
    const stop = touches(input)
    expect(stop).toHaveLength(1)
    expect(stop[0]!.dir).toEqual({ x: 0, y: 0 })
    expect(touches(input)).toHaveLength(0)
  })
  it('RB held and the right stick pushed out calls a run that way (X1.8), not a touch', () => {
    const input = new InputManager(new EventTarget() as unknown as Window)
    pad(0, 0, false, true)
    const out: Command[] = []
    for (let i = 0; i < 3; i++) out.push(...input.sample(basis))
    pad(1, 0, false, true)
    out.push(...input.sample(basis))
    pad(0, 0, false, false)
    for (let i = 0; i < 20; i++) out.push(...input.sample(basis))
    expect(out.some((c) => c.type === 'Touch')).toBe(false)
    const calls = out.filter((c) => c.type === 'CallRun') as Extract<Command, { type: 'CallRun' }>[]
    // (The plain call of the press itself may come first; the pointed one re-aims it.)
    const pointed = calls.filter((c) => c.dir)
    expect(pointed).toHaveLength(1)
    expect(Math.hypot(pointed[0]!.dir!.x, pointed[0]!.dir!.y)).toBeCloseTo(1)
    expect(calls.length).toBeLessThanOrEqual(2)
  })
})
