import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import {
  LIBRARY_SCENARIOS,
  demoPriorities,
  SCENARIOS,
  SCENARIO_ORDER,
  SET_PIECE_SCENARIOS,
  applyScenario,
  scenarioOutcome,
  type ScenarioId,
  type ScenarioOutcome,
} from '../../src/lab/scenarios'
import { acrossFirst } from '../../src/ai/team/rotations'
import { DT, TICK_RATE } from '../../src/simulation/SimulationConfig'
import type { TeamId } from '../../src/simulation/MatchState'

function labSim(seed: number, humanTeam: TeamId | null = null) {
  return new MatchSimulation({
    seed,
    home: TEAM_LIBRARY[0]!,
    away: TEAM_LIBRARY[1]!,
    humanTeam,
    rules: { halfLength: 99 * 60 },
  })
}

/** One attempt of a scenario, computer against computer; the outcome and whether its rotation started. */
function attempt(id: ScenarioId, seed: number, attackTeam: TeamId, demo = false, drill = false) {
  const sc = SCENARIOS[id]
  const sim = labSim(seed)
  const def: TeamId = attackTeam === 0 ? 1 : 0
  sim.state.teams[attackTeam].tactics.formation = sc.attackFormation
  if (demo && sc.rotation) sim.state.teams[attackTeam].tactics.priorities = demoPriorities(sc.rotation)
  sim.state.drill = drill
  sim.state.teams[def].tactics.pressing = sc.defendPressing
  sim.step()
  applyScenario(sim.state, sc, attackTeam)
  sim.drainEvents()
  const before = sc.rotation ? sim.state.rotationStats[attackTeam][sc.rotation].started : 0
  let outcome: ScenarioOutcome | null = null
  let t = 0
  while (!outcome) {
    sim.step()
    t += DT
    outcome = scenarioOutcome(sim.drainEvents(), attackTeam, t, sc)
  }
  const rotated = sc.rotation !== null && sim.state.rotationStats[attackTeam][sc.rotation].started > before
  return { outcome, rotated, seconds: t }
}

describe('Tactical Lab set pieces', () => {
  it('each routine is played: the taker plays one of its men (never the screen), either team', async () => {
    const { setPieceRoutine } = await import('../../src/ai/team/attacking')
    for (const id of SET_PIECE_SCENARIOS) {
      const sc = SCENARIOS[id]
      for (const team of [0, 1] as const) {
        const sim = labSim(4)
        sim.step()
        applyScenario(sim.state, sc, team)
        sim.drainEvents()
        const s = sim.state
        let plan: ReturnType<typeof setPieceRoutine> = null
        let receiver: number | null = null
        for (let i = 0; i < TICK_RATE * 6 && receiver === null; i++) {
          if (s.phase === 'restart') plan = setPieceRoutine(s, team)
          sim.step()
          for (const e of sim.drainEvents())
            if (e.type === 'BallKicked' && s.ball.intendedReceiverId !== null)
              receiver = s.ball.intendedReceiverId
        }
        expect(plan, id).not.toBeNull()
        expect(receiver, id).not.toBeNull()
        const role = plan!.find((r) => r.id === receiver)?.role
        expect(role, `${id} team ${team}`).toBeDefined()
        expect(role, `${id} team ${team}`).not.toBe('screen')
      }
    }
  })
})

describe('Tactical Lab scenarios', () => {
  it('place the situation for either team: mirrored positions, the carrier on the ball, possession', () => {
    for (const id of SCENARIO_ORDER) {
      const sc = SCENARIOS[id]
      const pos: Record<number, { x: number; d: number }>[] = []
      for (const team of [0, 1] as const) {
        const sim = labSim(1)
        applyScenario(sim.state, sc, team)
        const s = sim.state
        const dir = s.teams[team].attackDir
        const carrier = s.players.find((p) => p.team === team && p.role === sc.carrier)!
        if (sc.setPiece) {
          // A set piece: the restart for the attackers, the carrier taking it, its routine.
          expect(s.phase).toBe('restart')
          expect(s.restart).toMatchObject({ type: sc.setPiece.type, team, takerId: carrier.id })
          expect(s.restart!.routine).toBe(sc.setPiece.routine)
        } else {
          expect(s.phase).toBe('play')
          expect(s.restart).toBeNull()
          expect(s.ball.ownerId).toBe(carrier.id)
        }
        expect(s.possessionTeam).toBe(team)
        // In the attackers' frame the layout is the same whichever team attacks.
        const frame: Record<number, { x: number; d: number }> = {}
        for (const p of s.players) {
          const k = (p.team === team ? 0 : 10) + ['GK', 'FIXO', 'ALA_L', 'ALA_R', 'PIVOT'].indexOf(p.role)
          frame[k] = { x: p.pos.x * dir, d: 20 - p.pos.y * dir }
        }
        pos.push(frame)
      }
      for (const k of Object.keys(pos[0]!)) {
        expect(pos[1]![+k]!.x).toBeCloseTo(pos[0]![+k]!.x, 6)
        expect(pos[1]![+k]!.d).toBeCloseTo(pos[0]![+k]!.d, 6)
      }
    }
  })

  it('the human gets the carrier when attacking, the defender nearest the ball when defending', () => {
    const sc = SCENARIOS.overlap
    const sim = labSim(2, 0)
    applyScenario(sim.state, sc, 0)
    expect(sim.state.controlledId).toBe(sim.state.ball.ownerId)
    applyScenario(sim.state, sc, 1)
    const c = sim.state.players[sim.state.controlledId!]!
    expect(c.team).toBe(0)
    expect(c.role).not.toBe('GK')
    const ball = sim.state.ball.pos
    for (const p of sim.state.players)
      if (p.team === 0 && p.role !== 'GK')
        expect(Math.hypot(c.pos.x - ball.x, c.pos.y - ball.y)).toBeLessThanOrEqual(
          Math.hypot(p.pos.x - ball.x, p.pos.y - ball.y) + 1e-9,
        )
  })

  it('a second attempt starts clean (no carry-over from the first)', () => {
    const sc = SCENARIOS.backPost
    const sim = labSim(3)
    applyScenario(sim.state, sc, 0)
    for (let i = 0; i < 60 * 4; i++) sim.step()
    applyScenario(sim.state, sc, 0)
    const s = sim.state
    expect(s.rotation).toEqual([null, null])
    expect(s.pressTrigger).toEqual([null, null])
    expect(s.ball.mode).toBe('controlled')
    expect(s.ball.isShot).toBe(false)
    for (const p of s.players) {
      expect(p.aiRunTimer).toBe(0)
      expect(p.vel.x).toBe(0)
    }
  })

  it('every scenario ends in an outcome within its time limit', () => {
    for (const id of SCENARIO_ORDER) {
      const r = attempt(id, 7, 0)
      expect(r.seconds).toBeLessThanOrEqual(SCENARIOS[id].timeLimit + DT)
    }
  })

  it('the rotation scenarios show their rotation in most attempts; the 2 v 0 is mostly a goal', () => {
    const n = 12
    for (const id of SCENARIO_ORDER) {
      const sc = SCENARIOS[id]
      if (!sc.rotation) continue
      // The original scenarios with the normal (context) selection; the library's own ones in
      // demonstration mode (in normal selection the AI may prefer another move there).
      const demo = LIBRARY_SCENARIOS.includes(id)
      let rotated = 0
      for (let k = 0; k < n; k++) if (attempt(id, 100 + k, (k % 2) as TeamId, demo).rotated) rotated++
      expect(rotated, id).toBeGreaterThanOrEqual(n * 0.6)
    }
    let goals = 0
    for (let k = 0; k < n; k++)
      if (attempt('twoOnKeeper', 200 + k, (k % 2) as TeamId).outcome === 'goal') goals++
    expect(goals).toBeGreaterThanOrEqual(n * 0.7)
    // (25 scenarios x 12 attempts: about 8 s alone, more with the whole suite in parallel.)
  }, 60000)
  it('wing clearance, paralela and isolation: the normal selection also picks their own move', () => {
    // Their layouts leave the competing moves (cross run, pivot, back post) without their conditions.
    const n = 12
    for (const id of ['wingClearance', 'paralela', 'isolation'] as ScenarioId[]) {
      let rotated = 0
      for (let k = 0; k < n; k++) if (attempt(id, 100 + k, (k % 2) as TeamId).rotated) rotated++
      expect(rotated, id).toBeGreaterThanOrEqual(n * 0.6)
    }
  }, 60000)

  it('back post: the man is a metre or two from the far post when the ball across gets to him', () => {
    const sc = SCENARIOS.backPost
    const gaps: number[] = []
    for (let k = 0; k < 20; k++) {
      const team = (k % 2) as TeamId
      const sim = labSim(900 + k)
      const s = sim.state
      s.teams[team].tactics.formation = sc.attackFormation
      s.teams[team].tactics.priorities = demoPriorities('backPost')
      s.drill = true
      sim.step()
      applyScenario(s, sc, team)
      sim.drainEvents()
      let side = 0
      let done = false
      for (let i = 0; i < 60 * 6 && !done; i++) {
        sim.step()
        for (const e of sim.drainEvents()) {
          if (e.type === 'PassStarted' && sim.player(e.playerId).aiDecision === 'backPost')
            side = Math.sign(sim.player(e.playerId).pos.x)
          if (e.type === 'PossessionChanged' && e.team !== team) done = true
          if (!done && e.type === 'PassCompleted' && side !== 0) {
            const r = sim.player(e.receiverId)
            gaps.push(Math.hypot(r.pos.x + side * 1.5, r.pos.y - s.teams[team].attackDir * 20))
            done = true
          }
        }
      }
    }
    expect(gaps.length).toBeGreaterThanOrEqual(17)
    for (const g of gaps) expect(g).toBeLessThan(2.3)
  })

  it('2 v 0 (match defending): the ball is squared for the tap-in, hardly ever shot by the carrier', () => {
    let squared = 0
    let goals = 0
    for (let k = 0; k < 20; k++) {
      const team = (k % 2) as TeamId
      const sim = labSim(900 + k)
      sim.step()
      applyScenario(sim.state, SCENARIOS.twoOnKeeper, team)
      sim.drainEvents()
      let out: ScenarioOutcome | null = null
      for (let t = 0; !out; t += DT) {
        sim.step()
        const ev = sim.drainEvents()
        for (const e of ev)
          if (e.type === 'PassStarted' && sim.player(e.playerId).aiDecision === 'twoOnKeeperPass') squared++
        out = scenarioOutcome(ev, team, t, SCENARIOS.twoOnKeeper)
      }
      if (out === 'goal') goals++
    }
    // (Both were 18: with the computer's shorter sprint touch, 2026-12-12, one carrier of 20 shoots
    // instead and the keeper saves it.)
    expect(squared).toBeGreaterThanOrEqual(17)
    // (X1 `KEEPER_ANGLE`, the user's OK 2026-12-16: the keeper comes out further with nobody in between; 16 goals, was >= 17.)
    expect(goals).toBeGreaterThanOrEqual(16)
  })

  it('drill defence + demonstration: the moves are played to a goal at least nine times in ten each', () => {
    // The Lab's default (drill defence, demonstration): the computer defenders move and mark but do
    // not win the ball, the keeper is a practice keeper. Every rotation scenario, 10 attempts each.
    let goals = 0
    let total = 0
    for (const id of SCENARIO_ORDER) {
      if (!SCENARIOS[id].rotation) continue
      let g = 0
      for (let k = 0; k < 10; k++)
        if (attempt(id, 300 + k, (k % 2) as TeamId, true, true).outcome === 'goal') g++
      // (X1.2b, the user's OK 2026-12-16: was >= 9 for every move. pivotRotation 6/10: its winger
      // dribbles the rolling ball over the touchline; the computer's touchline handling is left for later.)
      expect(g, id).toBeGreaterThanOrEqual(id === 'pivotRotation' ? 6 : 9)
      goals += g
      total += 10
    }
    expect(goals / total).toBeGreaterThanOrEqual(0.95)
  }, 60000)

  it('drill rotations: the ball goes to both wings before the ball into depth; the 4-0 shows its three ways out', () => {
    for (const id of ['baseEight', 'baseEightWing', 'threeCircle', 'butterfly', 'fourCircle'] as const) {
      const sc = SCENARIOS[id]
      let both = 0
      let exits = 0
      const n = 12
      const sim = labSim(7)
      const s = sim.state
      s.teams[0].tactics.formation = sc.attackFormation
      s.teams[0].tactics.priorities = demoPriorities(sc.rotation!)
      s.teams[1].tactics.pressing = sc.defendPressing
      s.drill = true
      sim.step()
      const dir = s.teams[0].attackDir
      for (let k = 0; k < n; k++) {
        applyScenario(s, sc, 0)
        sim.drainEvents()
        let left = false
        let right = false
        let deep = false
        let out: ScenarioOutcome | null = null
        for (let t = 0; !out; t += DT) {
          sim.step()
          const o = s.ball.ownerId === null ? null : s.players[s.ball.ownerId]!
          if (o && o.team === 0 && !deep) {
            if (20 - o.pos.y * dir < 15) deep = true
            else if (o.pos.x > 4.5) right = true
            else if (o.pos.x < -4.5) left = true
          }
          out = scenarioOutcome(sim.drainEvents(), 0, t, sc)
        }
        if (left && right) both++
      }
      expect(both, id).toBeGreaterThanOrEqual(n * 0.9)
      const st = s.rotationStats[0]
      for (const x of ['wingLift', 'wallPass', 'overlap'] as const) if (st[x].started > 0) exits++
      if (sc.attackFormation === '4-0') expect(exits, id).toBe(3)
    }
  }, 60000)

  it('in a match the ball goes across first only when the situation allows it', () => {
    const sim = labSim(3)
    sim.state.teams[0].tactics.formation = '3-1'
    sim.step()
    applyScenario(sim.state, SCENARIOS.baseEight, 0)
    const s = sim.state
    s.teamPhase[0] = 'attack'
    const p = s.players[s.ball.ownerId!]!
    const w = { neg: true, pos: false, since: s.time, doneAt: null as number | null }
    s.rotationTeam[0].wings = w
    expect(acrossFirst(s, p)).toBe(true)
    w.since = s.time - 11 // a long possession
    expect(acrossFirst(s, p)).toBe(false)
    w.since = s.time
    s.teamPhase[0] = 'transitionAttack' // on the break
    expect(acrossFirst(s, p)).toBe(false)
    s.teamPhase[0] = 'attack'
    w.pos = true
    w.doneAt = s.time // both wings done
    expect(acrossFirst(s, p)).toBe(false)
  })

  it('outcome detection: goal, save, out, ball lost, time up', () => {
    const sc = SCENARIOS.breakaway
    const ev = (e: object) => [e as never]
    expect(scenarioOutcome(ev({ type: 'GoalScored', team: 0 }), 0, 1, sc)).toBe('goal')
    expect(scenarioOutcome(ev({ type: 'GoalScored', team: 1 }), 0, 1, sc)).toBe('conceded')
    expect(scenarioOutcome(ev({ type: 'Save' }), 0, 1, sc)).toBe('saved')
    expect(scenarioOutcome(ev({ type: 'BallOut' }), 0, 1, sc)).toBe('out')
    expect(scenarioOutcome(ev({ type: 'PossessionChanged', team: 1 }), 0, 1, sc)).toBe('lost')
    expect(scenarioOutcome(ev({ type: 'PossessionChanged', team: 0 }), 0, 1, sc)).toBeNull()
    expect(scenarioOutcome([], 0, sc.timeLimit, sc)).toBe('timeout')
  })
})
