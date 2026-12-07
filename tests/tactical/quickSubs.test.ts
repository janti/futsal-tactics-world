import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { COURT, TIRED } from '../../src/simulation/SimulationConfig'
import type { MatchEvent } from '../../src/simulation/Events'
import type { Vec2 } from '../../src/core/math/vec2'
import { quickSubOffer } from '../../src/app/quickSubs'

type Restartable = { beginRestart(t: string, team: number, spot: Vec2): void }

function kickInMatch(type = 'kickIn', team = 0) {
  const sim = new MatchSimulation({ seed: 3, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
  for (let i = 0; i < 60 * 6 && sim.state.phase !== 'play'; i++) sim.step()
  const spot =
    type === 'goalClearance' ? { x: 0, y: -(COURT.halfLength - 1.2) } : { x: COURT.halfWidth, y: -4 }
  ;(sim as unknown as Restartable).beginRestart(type, team, spot)
  return sim
}

const outfield = (sim: MatchSimulation, team = 0) =>
  sim.state.players.filter((p) => p.team === team && p.role !== 'GK')

describe('substitutions at a stoppage', () => {
  it('offers the players with a red meter (shift or overall) at the own kick-in, always the whole line, nothing at the opponents’ restart', () => {
    const sim = kickInMatch()
    const fresh = quickSubOffer(sim.state, 0)!
    expect(fresh.suggested).toEqual([])
    expect(fresh.line).toHaveLength(4)
    const [a, b, c] = outfield(sim)
    a!.shift = TIRED.shift.red - 0.1
    b!.stamina = TIRED.stamina.red - 0.05
    // Yellow only: not offered while somebody is red.
    c!.shift = TIRED.shift.yellow - 0.05
    const offer = quickSubOffer(sim.state, 0)!
    expect(offer.suggested.map((o) => o.outId)).toEqual([a!.id, b!.id])
    // Substitutes are distinct and fresher.
    expect(new Set(offer.suggested.map((o) => o.inProfileId)).size).toBe(2)
    expect(quickSubOffer(sim.state, 1)).toBeNull()
    // An ordered one is not offered again.
    const first = offer.suggested[0]!
    expect(quickSubOffer(sim.state, 0, [{ team: 0, ...first }])!.suggested.map((o) => o.outId)).toEqual([
      b!.id,
    ])
  })

  it('offered whenever the team has the ball at a stoppage: kick-off, corner, free kick, goal clearance, keeper’s hands', () => {
    for (const type of ['kickoff', 'corner', 'freeKick', 'goalClearance']) {
      const sim = kickInMatch(type)
      const [, , c] = outfield(sim)
      // Nobody red: the most tired one, when a clearly fresher substitute is free.
      c!.shift = TIRED.shift.red + 0.05
      const offer = quickSubOffer(sim.state, 0)!
      expect(offer.line).toHaveLength(4)
      expect(offer.suggested.map((o) => o.outId)).toEqual([c!.id])
    }
    const sim = kickInMatch()
    const s = sim.state
    s.phase = 'play'
    s.restart = null
    const keeper = s.players.find((p) => p.team === 0 && p.role === 'GK')!
    s.ball.ownerId = keeper.id
    s.ball.inHands = true
    expect(quickSubOffer(s, 0)!.line).toHaveLength(4)
    // In open play too, whenever the team has the ball (the man on it goes off after his pass).
    s.ball.inHands = false
    s.ball.ownerId = outfield(sim)[0]!.id
    expect(quickSubOffer(s, 0)!.line).toHaveLength(4)
    s.ball.ownerId = outfield(sim, 1)[0]!.id
    expect(quickSubOffer(s, 0)).toBeNull()
  })

  it('a restart while the whole line is walking off: the substitutes come on and take it (no crash)', () => {
    const sim = kickInMatch()
    const s = sim.state
    s.phase = 'play'
    s.restart = null
    const keeper = s.players.find((p) => p.team === 0 && p.role === 'GK')!
    s.ball.ownerId = keeper.id
    s.ball.inHands = true
    const offer = quickSubOffer(s, 0)!
    sim.step(offer.line.map((o) => ({ type: 'Substitute' as const, team: 0 as const, ...o })))
    expect(outfield(sim).filter((p) => p.offCourt)).toHaveLength(4)
    ;(sim as unknown as Restartable).beginRestart('kickIn', 0, { x: COURT.halfWidth, y: -4 })
    expect(s.restart).not.toBeNull()
    const inIds = new Set(offer.line.map((o) => o.inProfileId))
    expect(outfield(sim).filter((p) => inIds.has(p.profile.id) && !p.offCourt)).toHaveLength(4)
    for (let i = 0; i < 60 * 3; i++) sim.step()
  })

  it('the opponents win the ball while the whole line is walking off: play goes on (no crash)', () => {
    const sim = kickInMatch()
    const s = sim.state
    s.phase = 'play'
    s.restart = null
    const keeper = s.players.find((p) => p.team === 0 && p.role === 'GK')!
    s.ball.ownerId = keeper.id
    s.ball.inHands = true
    const offer = quickSubOffer(s, 0)!
    sim.step(offer.line.map((o) => ({ type: 'Substitute' as const, team: 0 as const, ...o })))
    expect(outfield(sim).filter((p) => p.offCourt)).toHaveLength(4)
    const opp = outfield(sim, 1)[0]!
    Object.assign(s.ball, { inHands: false, ownerId: opp.id, mode: 'controlled', pos: { ...opp.pos } })
    s.possessionTeam = 1
    for (let i = 0; i < 60 * 10; i++) sim.step()
  })

  it('is offered while the opponents celebrate a goal against the team, not after its own goal', () => {
    const sim = kickInMatch()
    const s = sim.state
    s.phase = 'goal'
    s.restart = null
    s.ball.ownerId = null
    s.goals.push({ team: 1, scorerId: null, assistId: null, ownGoal: false } as (typeof s.goals)[number])
    expect(quickSubOffer(s, 0)!.line).toHaveLength(4)
    expect(quickSubOffer(s, 1)).toBeNull()
  })

  it('stays open while the taker is at the ball (the four seconds): he takes the kick and goes off after it', () => {
    const sim = kickInMatch()
    const s = sim.state
    for (let i = 0; i < 60 * 8 && !s.restart?.ready; i++) sim.step()
    expect(s.restart?.ready).toBe(true)
    const offer = quickSubOffer(s, 0)!
    expect(offer.line).toHaveLength(4)
    const taker = s.players[s.restart!.takerId]!
    const pair = offer.line.find((o) => o.outId === taker.id)!
    sim.step([{ type: 'Substitute', team: 0, ...pair }])
    expect(s.restart?.takerId).toBe(taker.id)
    expect(taker.leaving).toBeNull()
  })

  it('a free kick to a tired team: the taker holds back, and the four seconds start only at the ball', () => {
    const fresh = kickInMatch('freeKick')
    expect(fresh.state.restart!.wait).toBeUndefined()
    const sim = kickInMatch()
    const s = sim.state
    for (const p of outfield(sim)) p.shift = TIRED.shift.red - 0.05
    ;(sim as unknown as Restartable).beginRestart('freeKick', 0, { x: 3, y: -4 })
    const r = s.restart!
    expect(r.wait).toBeGreaterThan(1.5)
    const taker = s.players[r.takerId]!
    const start = { ...taker.pos }
    for (let i = 0; i < 60 * (r.wait! - 0.2); i++) sim.step()
    expect(Math.hypot(taker.pos.x - start.x, taker.pos.y - start.y)).toBeLessThan(0.5)
    expect(s.restart?.ready).toBe(false)
    for (let i = 0; i < 60 * 8 && !s.restart?.ready; i++) sim.step()
    expect(s.restart?.ready).toBe(true)
    expect(s.restart!.readyTimer).toBeLessThan(0.05)
  })

  it('a goal clearance does not wait for the substitutions: the keeper’s seconds run', () => {
    const sim = kickInMatch('goalClearance')
    const s = sim.state
    const far = outfield(sim).sort((a, b) => b.pos.y - a.pos.y)[0]!
    const sub = s.bench[0].find((e) => e.profile.position !== 'GK')!
    sim.step([{ type: 'Substitute', team: 0, outId: far.id, inProfileId: sub.profile.id }])
    let subbed = false
    for (let i = 0; i < 60 * 10 && s.phase === 'restart'; i++) {
      sim.step()
      if (sim.drainEvents().some((e) => e.type === 'Substitution')) subbed = true
    }
    expect(s.phase).toBe('play')
    // (He is still walking off when the keeper has picked the ball up.)
    expect(subbed).toBe(false)
    expect(far.leaving).toBe(sub.profile.id)
    expect(s.ball.inHands).toBe(true)
  })

  it('a tired taker hands the kick-in to the nearest team-mate; the four seconds wait for him at the ball', () => {
    const sim = kickInMatch()
    const s = sim.state
    const taker = s.players[s.restart!.takerId]!
    const sub = s.bench[0].find((e) => e.profile.position !== 'GK')!
    sim.step([{ type: 'Substitute', team: 0, outId: taker.id, inProfileId: sub.profile.id }])
    const next = s.restart!.takerId
    expect(next).not.toBe(taker.id)
    expect(s.players[next]!.role).not.toBe('GK')
    expect(s.controlledId).toBe(next)
    expect(taker.leaving).toBe(sub.profile.id)
    // Not taken while he walks off; the count starts only at the ball.
    let readyAt = -1
    let subAt = -1
    for (let i = 0; i < 60 * 12 && s.restart; i++) {
      sim.step()
      for (const e of sim.drainEvents()) if (e.type === 'Substitution' && subAt < 0) subAt = s.tick
      if (s.restart?.ready && readyAt < 0) {
        readyAt = s.tick
        expect(s.restart.readyTimer).toBeLessThan(0.05)
        break
      }
    }
    expect(subAt).toBeGreaterThan(0)
    expect(readyAt).toBeGreaterThanOrEqual(subAt)
  })

  it('a whole-line change at the own kick-in: all four come off and a substitute takes the kick-in', () => {
    const sim = kickInMatch()
    const s = sim.state
    for (const p of outfield(sim)) p.shift = 0.4
    const offer = quickSubOffer(s, 0)!
    expect(offer.line).toHaveLength(4)
    const before = outfield(sim).map((p) => p.profile.id)
    sim.step(offer.line.map((o) => ({ type: 'Substitute' as const, team: 0 as const, ...o })))
    const events: MatchEvent[] = []
    for (let i = 0; i < 60 * 15 && !s.restart?.ready; i++) {
      sim.step()
      events.push(...sim.drainEvents())
    }
    expect(events.filter((e) => e.type === 'Substitution')).toHaveLength(4)
    expect(s.restart?.ready).toBe(true)
    const after = outfield(sim).map((p) => p.profile.id)
    expect(after.some((id) => before.includes(id))).toBe(false)
    expect(s.controlledId).toBe(s.restart!.takerId)
    expect(outfield(sim).every((p) => p.stamina > 0.9 && p.shift > 0.9)).toBe(true)
  })
})

describe('substitution with the ball in play', () => {
  it('the man going off runs; the opponents press at once; at a stoppage he jogs', () => {
    const sim = new MatchSimulation({
      seed: 4,
      home: TEAM_LIBRARY[0]!,
      away: TEAM_LIBRARY[1]!,
      humanTeam: null,
    })
    const s = sim.state
    for (let i = 0; i < 60 * 30 && !(s.phase === 'play' && s.possessionTeam === 0); i++) sim.step()
    expect(s.phase).toBe('play')
    const out = s.players.find((p) => p.team === 0 && p.role !== 'GK' && p.id !== s.ball.ownerId)!
    const inProfileId = s.bench[0].find((b) => b.profile.position !== 'GK')!.profile.id
    sim.step([{ type: 'Substitute', team: 0, outId: out.id, inProfileId }])
    sim.step()
    expect(out.leaving).toBe(inProfileId)
    let live = 0
    let pressed = 0
    for (let i = 0; i < 60 * 3 && out.leaving !== null; i++) {
      expect(out.sprint).toBe(s.phase === 'play')
      if (s.phase === 'play' && s.possessionTeam === 0) {
        live++
        if (s.pressTrigger[1]?.kind === 'substitution') pressed++
      }
      sim.step()
    }
    expect(live).toBeGreaterThan(0)
    expect(pressed).toBeGreaterThan(live * 0.9)
  })
})
