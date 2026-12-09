import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { SCENARIOS, applyScenario, demoPriorities } from '../../src/lab/scenarios'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { receivePoint } from '../../src/ai/passing'
import { wingLiftOption } from '../../src/ai/team/rotations'
import { coveredBaseRunner, facingUp, manOnBack } from '../../src/ai/team/rotationSupport'
import type { Formation } from '../../src/simulation/Tactics'

function match(seed: number, formation: Formation = '3-1') {
  return new MatchSimulation({
    seed,
    home: TEAM_LIBRARY[0]!,
    away: TEAM_LIBRARY[1]!,
    humanTeam: null,
    tactics: [{ formation }, {}],
  })
}

/** Team 0's player `id` on the ball `d` metres from goal, facing his own goal, a man 1.2 m behind him. */
function backToGoal(id: number, d: number) {
  const sim = match(3)
  sim.step()
  const s = sim.state
  s.phase = 'play'
  s.restart = null
  const dir = s.teams[0].attackDir
  const at = (x: number, depth: number) => ({ x, y: dir * (20 - depth) })
  for (const p of s.players) if (p.role !== 'GK') p.pos = at(p.team === 0 ? -8 : 8, 24 + (p.id % 5))
  const p = s.players[id]!
  p.pos = at(0, d)
  p.facing = Math.atan2(-dir, 0)
  s.players[7]!.pos = at(0, d - 1.2)
  return { s, p, at, dir }
}

describe('back to goal with a man on his back', () => {
  it('is recognised for everybody but the pivot, and not when he faces the attack', () => {
    const own = backToGoal(1, 22)
    expect(manOnBack(own.s, own.p)?.id).toBe(7)
    own.p.facing = Math.atan2(own.dir, 0)
    expect(facingUp(own.s, own.p)).toBeCloseTo(1)
    expect(manOnBack(own.s, own.p)).toBeNull()
    // The most advanced man in the attacking half may turn.
    const pivot = backToGoal(4, 10)
    expect(manOnBack(pivot.s, pivot.p)).toBeNull()
    // Nobody close: he turns as he likes.
    const free = backToGoal(1, 22)
    free.s.players[7]!.pos = free.at(0, 17)
    expect(manOnBack(free.s, free.p)).toBeNull()
  })

  it('in play challenges start facing the attack', () => {
    let challenges = 0
    for (const seed of [1, 2, 3]) {
      const sim = match(seed)
      const s = sim.state
      let last = -1
      for (let i = 0; i < 60 * 240; i++) {
        sim.step()
        const o = s.ball.ownerId === null ? null : s.players[s.ball.ownerId]!
        const on = o && o.aiState === 'challenge' ? o.id : -1
        if (on !== -1 && on !== last) {
          challenges++
          // (The one exception: in the attacking half he may spin off the man on his back. The user,
          // 2026-12-07.)
          if (o!.aiDecision !== 'spin') expect(facingUp(s, o!)).toBeGreaterThan(0)
        }
        last = on
      }
    }
    expect(challenges).toBeGreaterThan(5)
  }, 60000)

  it('a pohjakasi runner is covered with an opponent within 3 m, free otherwise', () => {
    const { s, at } = backToGoal(3, 22)
    const runner = s.players[2]!
    runner.pos = at(0, 15)
    s.rotation[0] = {
      kind: 'baseEight',
      carrierId: 3,
      moves: [{ id: 2, job: 'run', target: at(0, 12) }],
    } as never
    s.players[7]!.pos = at(1.5, 14)
    expect(coveredBaseRunner(s, runner)).toBe(true)
    s.players[7]!.pos = at(6, 10)
    expect(coveredBaseRunner(s, runner)).toBe(false)
  })
})

describe('after the ball into the pivot', () => {
  it('the passer and the nearest other player run up, one on each side', () => {
    let seen = 0
    let up = 0
    for (const seed of [1, 2, 3, 4]) {
      const sim = match(seed)
      const s = sim.state
      let w: { ids: number[]; from: number[]; t: number } | null = null
      let kick = -1
      for (let i = 0; i < 60 * 300; i++) {
        // (The passer: in a rare case a team-mate next to him takes the ball in the same tick.)
        const before = s.ball.lastTouchId
        sim.step()
        const dir = s.teams[0].attackDir
        const r = s.rotationTeam[0].pivotRuns
        if (r && r.kick !== kick) {
          kick = r.kick
          expect(r.ids.includes(s.ball.lastTouchId!) || r.ids.includes(before!)).toBe(true)
          // (With men off the court, walking off or sent off, there may be only one to run.)
          if (s.players.some((p) => p.team === 0 && (p.offCourt || p.sentOff))) continue
          expect(r.ids.length).toBe(2)
          const [a, b] = r.ids.map((id) => s.players[id]!)
          expect(Math.abs(a!.aiRunTarget.x - b!.aiRunTarget.x)).toBeGreaterThan(1.5)
          w = { ids: r.ids, from: r.ids.map((id) => s.players[id]!.pos.y * dir), t: s.time }
        }
        if (w && (s.possessionTeam !== 0 || s.phase !== 'play')) w = null
        if (w && s.time - w.t > 1.6) {
          seen++
          if (w.ids.every((id, k) => s.players[id]!.pos.y * dir - w!.from[k]! > 2)) up++
          w = null
        }
      }
    }
    expect(seen).toBeGreaterThanOrEqual(5)
    expect(up / seen).toBeGreaterThanOrEqual(0.7)
  }, 60000)

  it('the human pivot keeps the ball: the runner goes on into the free space, he does not stop there', () => {
    const sim = new MatchSimulation({ seed: 5, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
    sim.step()
    const s = sim.state
    s.phase = 'play'
    s.restart = null
    const dir = s.teams[0].attackDir
    const at = (x: number, depth: number) => ({ x, y: dir * (20 - depth) })
    const of = (team: number, role: string) => s.players.find((p) => p.team === team && p.role === role)!
    const [pivot, passer, ala, fixo] = ['PIVOT', 'ALA_R', 'ALA_L', 'FIXO'].map((r) => of(0, r))
    pivot!.pos = at(0, 9)
    passer!.pos = at(5, 17)
    ala!.pos = at(-4, 15)
    fixo!.pos = at(0, 24)
    // Their pivot on his back, a man level with him on the runner's side, the others far.
    of(1, 'FIXO').pos = at(0.3, 8)
    of(1, 'ALA_R').pos = at(-3, 9.5)
    of(1, 'ALA_L').pos = at(5, 14)
    of(1, 'PIVOT').pos = at(1, 20)
    for (const p of s.players) p.vel = { x: 0, y: 0 }
    s.ball.ownerId = passer!.id
    s.ball.pos = { ...passer!.pos }
    s.possessionTeam = 0
    s.controlledId = passer!.id
    sim.pass(passer!, { x: -5 * dir, y: 8 * dir }, false, pivot!)
    let got = false
    let ran = 0
    for (let i = 0; i < 60 * 4.5; i++) {
      sim.step() // the human pivot holds the ball and does nothing
      if (s.ball.ownerId === pivot!.id) got = true
      if (got && s.ball.ownerId !== pivot!.id) break
      if (s.rotationTeam[0].pivotRuns?.ids.includes(ala!.id)) ran++
    }
    expect(got).toBe(true)
    expect(ran).toBeGreaterThan(0)
    // Down to about the end-line zone, not standing level with the pivot behind his man.
    expect(20 - ala!.pos.y * dir).toBeLessThan(6)
    const space = Math.min(
      ...s.players
        .filter((p) => p.team === 1 && p.role !== 'GK')
        .map((p) => Math.hypot(p.pos.x - ala!.pos.x, p.pos.y - ala!.pos.y)),
    )
    expect(space).toBeGreaterThan(1.5)
  }, 30000)
})

describe('wing lift (4-0)', () => {
  it('the central man runs out to the wing, the ball is lifted to him and the far wing goes up', () => {
    const sc = SCENARIOS.wingLift
    let lifted = 0
    let received = 0
    for (let seed = 300; seed < 310; seed++) {
      const sim = match(seed, '4-0')
      const s = sim.state
      s.teams[0].tactics.priorities = demoPriorities(sc.rotation!)
      s.teams[1].tactics.pressing = sc.defendPressing
      s.drill = true
      sim.step()
      applyScenario(s, sc, 0)
      sim.drainEvents()
      const dir = s.teams[0].attackDir
      const far = s.players[2]!
      const start = far.pos.y * dir
      let height = 0
      let up = false
      for (let i = 0; i < 60 * 3 && !up; i++) {
        sim.step()
        height = Math.max(height, s.ball.z)
        for (const e of sim.drainEvents()) {
          if (e.type === 'PassStarted' && s.players[e.playerId]!.aiDecision === 'wingLift') {
            lifted++
            expect(e.receiverId).toBe(1)
          }
          if (e.type === 'PassCompleted' && s.players[e.playerId]!.aiDecision === 'wingLift') {
            received++
            up = true
            expect(height).toBeGreaterThan(1.5)
            expect(far.pos.y * dir - start).toBeGreaterThan(4)
            expect(s.players[1]!.pos.x * dir).toBeGreaterThan(5.5)
          }
        }
      }
    }
    expect(lifted).toBeGreaterThanOrEqual(8)
    expect(received).toBeGreaterThanOrEqual(7)
  })

  it('is not lifted into an opponent in the way of the rising ball or under its drop', () => {
    const { s, at } = backToGoal(3, 20)
    const p = s.players[3]!
    const runner = s.players[1]!
    const target = at(7.4, 12)
    p.pos = at(7.2, 20)
    runner.pos = at(6.5, 16)
    for (const o of s.players) if (o.team === 1 && o.role !== 'GK') o.pos = at(-8, 20 + (o.id % 5))
    s.rotation[0] = {
      kind: 'wingLift',
      carrierId: 3,
      started: s.time,
      moves: [{ id: 1, job: 'run', target }],
    } as never
    expect(wingLiftOption(s, p)?.runner.id).toBe(1)
    s.players[7]!.pos = at(7.2, 18.6) // right in front of him
    expect(wingLiftOption(s, p)).toBeNull()
    s.players[7]!.pos = at(7.2, 13.5) // under it
    expect(wingLiftOption(s, p)).toBeNull()
  })

  it('the receiver goes to where it comes down from the moment it is struck', () => {
    const { s, at } = backToGoal(3, 20)
    s.ball.landing = at(7.4, 12)
    s.ball.z = 0
    s.ball.vz = 7
    expect(receivePoint(s, s.players[1]!)).toEqual(at(7.4, 12))
  })
})
