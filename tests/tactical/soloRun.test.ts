import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { TICK_RATE } from '../../src/simulation/SimulationConfig'
import type { PlayerAttributes } from '../../src/simulation/MatchState'
import { dist } from '../../src/core/math/vec2'

/**
 * X1.1 full-court solo-run benchmark (`docs/prompts/X1-advanced-gameplay.md`): the human's man gets the
 * ball 8 m inside his own half, the computer's team stands in its kick-off shape, and a scripted input
 * pattern runs at goal for at most `MAX_S` s. Measured per pattern and attribute profile; the numbers
 * are printed so the experimental ball model can be compared with this baseline. Limits are loose on
 * purpose until X1.7.
 */

const MAX_S = 12
const SEEDS = [1, 2, 3, 4, 5, 6]
/** The run counts as a chance once the ball is within this many m of the goal line it attacks. */
const CHANCE_DEPTH = 8

type Move = { dir: { x: number; y: number }; sprint: boolean; sole: boolean }
type Pattern = (t: number, ctx: { side: number; forward: number; nearest: { x: number; d: number } }) => Move

const PATTERNS: Record<string, Pattern> = {
  straight: () => ({ dir: { x: 0, y: 1 }, sprint: true, sole: false }),
  diagonal: (_t, c) => ({ dir: { x: 0.7 * c.side, y: 0.7 }, sprint: true, sole: false }),
  zigzag: (t) => ({
    dir: { x: Math.sin(t * Math.PI * 2) > 0 ? 0.7 : -0.7, y: 0.7 },
    sprint: true,
    sole: false,
  }),
  stopGo: (t) =>
    t % 1 < 0.6
      ? { dir: { x: 0, y: 1 }, sprint: true, sole: false }
      : { dir: { x: 0, y: 0 }, sprint: false, sole: false },
  closeControl: () => ({ dir: { x: 0, y: 0.6 }, sprint: false, sole: true }),
  // Away from the nearest opponent when he is close, sprinting only into space.
  evasive: (_t, c) => {
    const away = c.nearest.d < 4 ? -Math.sign(c.nearest.x || 1) : 0
    const x = 0.8 * away
    const y = Math.sqrt(1 - x * x)
    return { dir: { x, y }, sprint: c.nearest.d > 3, sole: false }
  },
}

const PROFILES: Record<string, Partial<PlayerAttributes>> = {
  elite: {
    dribbling: 92,
    ballControl: 92,
    soleControl: 92,
    firstTouch: 90,
    agility: 88,
    balance: 85,
    sprintSpeed: 78,
    acceleration: 82,
  },
  fast: {
    dribbling: 55,
    ballControl: 55,
    soleControl: 50,
    firstTouch: 55,
    agility: 75,
    balance: 65,
    sprintSpeed: 95,
    acceleration: 92,
  },
  weak: {
    dribbling: 40,
    ballControl: 40,
    soleControl: 40,
    firstTouch: 45,
    agility: 50,
    balance: 50,
    sprintSpeed: 60,
    acceleration: 60,
  },
}

type Outcome = 'chance' | 'lost' | 'foul' | 'stopped' | 'timeout'

function soloRun(seed: number, pattern: Pattern, profile: Partial<PlayerAttributes>) {
  const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
  sim.step()
  const s = sim.state
  s.phase = 'play'
  s.restart = null
  const dir = s.teams[0].attackDir
  const depthOf = (y: number) => 20 - dir * y
  const h = s.players.find((p) => p.team === 0 && p.role !== 'GK')!
  h.profile = { ...h.profile, attributes: { ...h.profile.attributes, ...profile } }
  h.pos = { x: 0, y: dir * (20 - 28) }
  h.vel = { x: 0, y: 0 }
  h.facing = Math.atan2(dir, 0)
  s.controlledId = h.id
  const b = s.ball
  b.ownerId = h.id
  b.mode = 'controlled'
  b.pos = { x: h.pos.x, y: h.pos.y + dir * 0.35 }
  b.vel = { x: 0, y: 0 }
  b.z = 0
  b.vz = 0
  b.lastTouchTeam = 0
  b.lastTouchId = h.id
  s.possessionTeam = 0
  sim.drainEvents()

  const defenders = s.players.filter((p) => p.team === 1 && p.role !== 'GK')
  const ahead = () => defenders.filter((d) => depthOf(d.pos.y) < depthOf(h.pos.y)).length
  const aheadAtStart = ahead()
  const startDepth = depthOf(b.pos.y)
  let minDepth = startDepth
  let sepSum = 0
  let sepTicks = 0
  let exposedTicks = 0
  let fouled = false
  let outcome: Outcome = 'timeout'
  let ticks = 0
  let side = 1
  for (; ticks < TICK_RATE * MAX_S; ticks++) {
    if (Math.abs(h.pos.x) > 6) side = -Math.sign(h.pos.x)
    let nearest = { x: 0, d: Infinity }
    for (const d of defenders) {
      const dd = dist(d.pos, h.pos)
      if (dd < nearest.d) nearest = { x: d.pos.x - h.pos.x, d: dd }
    }
    const m = pattern(ticks / TICK_RATE, { side, forward: dir, nearest })
    sim.step([{ type: 'Move', dir: { x: m.dir.x, y: m.dir.y * dir }, sprint: m.sprint, sole: m.sole }])
    for (const e of sim.drainEvents()) if (e.type === 'Foul' && e.team === 1) fouled = true
    if (s.phase !== 'play') {
      outcome = fouled ? 'foul' : 'stopped'
      break
    }
    const owner = b.ownerId === null ? null : s.players.find((p) => p.id === b.ownerId)!
    if (
      (owner && owner.team === 1) ||
      (!owner && (b.lastTouchTeam as number | null) === 1) ||
      (s.possessionTeam as number | null) === 1
    ) {
      outcome = 'lost'
      break
    }
    const sep = dist(b.pos, h.pos)
    sepSum += sep
    sepTicks++
    if (sep > 1) exposedTicks++
    minDepth = Math.min(minDepth, depthOf(b.pos.y))
    if (depthOf(b.pos.y) <= CHANCE_DEPTH && b.lastTouchTeam === 0) {
      outcome = 'chance'
      break
    }
  }
  return {
    outcome,
    progress: startDepth - minDepth,
    passed: Math.max(0, aheadAtStart - ahead()),
    time: ticks / TICK_RATE,
    sep: sepTicks ? sepSum / sepTicks : 0,
    exposed: sepTicks ? exposedTicks / sepTicks : 0,
  }
}

describe('X1.1 full-court solo-run benchmark', () => {
  it('records progress, defenders passed, losses and ball separation per input pattern and profile', () => {
    const rows: string[] = []
    let runs = 0
    for (const [pName, profile] of Object.entries(PROFILES)) {
      for (const [name, pattern] of Object.entries(PATTERNS)) {
        const r = SEEDS.map((seed) => soloRun(seed, pattern, profile))
        runs += r.length
        const n = r.length
        const mean = (f: (x: (typeof r)[number]) => number) => r.reduce((a, x) => a + f(x), 0) / n
        const chances = r.filter((x) => x.outcome === 'chance')
        rows.push(
          [
            pName.padEnd(6),
            name.padEnd(12),
            `chance ${chances.length}/${n}`,
            `lost ${r.filter((x) => x.outcome === 'lost').length}`,
            `foul ${r.filter((x) => x.outcome === 'foul').length}`,
            `out ${r.filter((x) => x.outcome === 'stopped').length}`,
            `prog ${mean((x) => x.progress).toFixed(1)}m`,
            `passed ${mean((x) => x.passed).toFixed(1)}`,
            `tBox ${chances.length ? (chances.reduce((a, x) => a + x.time, 0) / chances.length).toFixed(1) : '-'}s`,
            `sep ${mean((x) => x.sep).toFixed(2)}m`,
            `exp ${(mean((x) => x.exposed) * 100).toFixed(0)}%`,
          ].join('  '),
        )
        for (const x of r) expect(Number.isFinite(x.progress)).toBe(true)
      }
    }
    console.log('\n' + rows.join('\n'))
    expect(runs).toBe(Object.keys(PROFILES).length * Object.keys(PATTERNS).length * SEEDS.length)
  }, 120_000)
})
