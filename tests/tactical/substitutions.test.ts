import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { COURT } from '../../src/simulation/SimulationConfig'
import type { MatchEvent } from '../../src/simulation/Events'

function match(seed = 3) {
  const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
  return sim
}

/** Run until `until` holds or `seconds` pass; the events seen. */
function run(sim: MatchSimulation, seconds: number, until: () => boolean = () => false) {
  const events: MatchEvent[] = []
  for (let i = 0; i < seconds * 60 && !until(); i++) {
    sim.step()
    events.push(...sim.drainEvents())
  }
  return events
}

describe('bench and flying substitutions', () => {
  it('each team has a bench of nine (a spare keeper), separate people with their own numbers', () => {
    const s = match().state
    for (const t of [0, 1] as const) {
      const bench = s.bench[t]
      expect(bench).toHaveLength(9)
      expect(bench.filter((b) => b.profile.position === 'GK')).toHaveLength(1)
      const numbers = [
        ...s.players.filter((p) => p.team === t),
        ...bench.map((b) => ({ profile: b.profile })),
      ].map((p) => p.profile.shirtNumber)
      expect(new Set(numbers).size).toBe(14)
    }
    const ids = [...s.players.map((p) => p.profile.id), ...s.bench.flat().map((b) => b.profile.id)]
    expect(new Set(ids).size).toBe(28)
  })

  it('the benches do not change the starting fives (their own random stream)', () => {
    const a = match(11).state.players.map((p) => p.profile.lastName + p.profile.attributes.passing)
    const b = match(11).state.players.map((p) => p.profile.lastName + p.profile.attributes.passing)
    expect(a).toEqual(b)
  })

  it('an ordered substitution: the player walks off to his zone, out of play, and the substitute comes on there', () => {
    const sim = match()
    const s = sim.state
    run(sim, 6, () => s.phase === 'play')
    const slot = s.players.find((p) => p.team === 0 && p.role === 'ALA_L')!
    const sub = s.bench[0].find((b) => b.profile.position !== 'GK')!
    const outProfile = slot.profile
    // (Not while he has the ball: the order waits.)
    s.ball.ownerId = null
    sim.step([{ type: 'Substitute', team: 0, outId: slot.id, inProfileId: sub.profile.id }])
    expect(slot.leaving).toBe(sub.profile.id)
    expect(slot.offCourt).toBe(true)
    let done: MatchEvent | undefined
    for (let i = 0; i < 60 * 15 && !done; i++) {
      sim.step()
      expect(s.ball.ownerId).not.toBe(slot.id)
      done = sim.drainEvents().find((e) => e.type === 'Substitution')
    }
    expect(done).toMatchObject({
      team: 0,
      playerId: slot.id,
      inProfileId: sub.profile.id,
      outProfileId: outProfile.id,
    })
    expect(slot.profile).toBe(sub.profile)
    expect(slot.offCourt).toBe(false)
    expect(s.bench[0].some((b) => b.profile === outProfile)).toBe(true)
    // At the zone: by the bench-side touch line, in the team's own half, 5-10 m from halfway.
    expect(slot.pos.x).toBeLessThan(-COURT.halfWidth + 1)
    const fromHalfway = -slot.pos.y * s.teams[0].attackDir
    expect(fromHalfway).toBeGreaterThan(5)
    expect(fromHalfway).toBeLessThan(10)
  })

  it('no substitution for a keeper or for a substitute already ordered; a carrier goes once he has passed', () => {
    const sim = match()
    const s = sim.state
    run(sim, 6, () => s.phase === 'play')
    const gk = s.players.find((p) => p.team === 0 && p.role === 'GK')!
    const [b1, b2] = s.bench[0].filter((b) => b.profile.position !== 'GK')
    sim.step([{ type: 'Substitute', team: 0, outId: gk.id, inProfileId: b1!.profile.id }])
    expect(s.substitutions).toHaveLength(0)
    expect(gk.leaving).toBeNull()
    // The carrier: ordered, not begun while he has the ball.
    const carrier = s.players.find((p) => p.team === 0 && p.role === 'FIXO')!
    s.ball.ownerId = carrier.id
    s.ball.mode = 'controlled'
    sim.step([{ type: 'Substitute', team: 0, outId: carrier.id, inProfileId: b2!.profile.id }])
    const other = s.players.find((p) => p.team === 0 && p.role === 'PIVOT')!
    sim.step([{ type: 'Substitute', team: 0, outId: other.id, inProfileId: b2!.profile.id }])
    expect(s.substitutions).toEqual([{ team: 0, outId: carrier.id, inProfileId: b2!.profile.id }])
    expect(carrier.leaving).toBeNull()
    s.ball.ownerId = null
    s.ball.mode = 'free'
    sim.step()
    expect(carrier.leaving).toBe(b2!.profile.id)
  })

  it('at half-time every ordered substitution is made at once', () => {
    const sim = match()
    const s = sim.state
    run(sim, 6, () => s.phase === 'play')
    const slot = s.players.find((p) => p.team === 0 && p.role === 'PIVOT')!
    const sub = s.bench[0].find((b) => b.profile.position === 'PIVOT')!
    s.rules.effectiveClock = false // (the human team's kick-off may still be pending)
    s.clock = 0.02
    run(sim, 2, () => s.phase === 'halftime')
    expect(s.phase).toBe('halftime')
    sim.step([{ type: 'Substitute', team: 0, outId: slot.id, inProfileId: sub.profile.id }])
    const events = run(sim, 30, () => s.half === 2)
    expect(s.half).toBe(2)
    expect(events.some((e) => e.type === 'Substitution')).toBe(true)
    expect(slot.profile).toBe(sub.profile)
  })
})
