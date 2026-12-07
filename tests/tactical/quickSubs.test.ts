import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { COURT, SUBSTITUTION } from '../../src/simulation/SimulationConfig'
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
  it('offers the tired players at the own kick-in, nothing while the team is fresh or at the opponents’ restart', () => {
    const sim = kickInMatch()
    expect(quickSubOffer(sim.state, 0)).toBeNull()
    const [a, b] = outfield(sim)
    a!.stamina = 0.5
    b!.stamina = 0.7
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

  it('at a goal clearance only clearly tired players are offered, and no whole line', () => {
    const sim = kickInMatch('goalClearance')
    const [a, b] = outfield(sim)
    a!.stamina = 0.5
    b!.stamina = 0.7
    for (const p of outfield(sim)) if (p !== a && p !== b) p.stamina = 0.7
    const offer = quickSubOffer(sim.state, 0)!
    expect(offer.suggested.map((o) => o.outId)).toEqual([a!.id])
    expect(offer.line).toEqual([])
    expect(SUBSTITUTION.suggestOther).toBeLessThan(0.7)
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
    for (const p of outfield(sim)) p.stamina = 0.6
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
    expect(outfield(sim).every((p) => p.stamina > 0.9)).toBe(true)
  })
})
