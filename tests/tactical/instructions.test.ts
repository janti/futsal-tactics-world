import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { OUTFIELD_ROLES, type Duty } from '../../src/simulation/Tactics'
import { diamondAnchor, dynamicAnchor } from '../../src/ai/positioning/Formation'
import { DEFAULT_TACTICS } from '../../src/simulation/Tactics'
import { pressEngageDistance } from '../../src/ai/common'
import { attackingRole } from '../../src/ai/team/roles'

/** AI vs AI, every outfield position of the home team on one duty: depth with the ball and run time. */
function play(duty: Duty, seed: number) {
  const instructions = Object.fromEntries(OUTFIELD_ROLES.map((r) => [r, duty]))
  const sim = new MatchSimulation({
    seed,
    home: TEAM_LIBRARY[0]!,
    away: TEAM_LIBRARY[1]!,
    humanTeam: null,
    tactics: [{ instructions }, {}],
  })
  const s = sim.state
  let depth = 0
  let samples = 0
  let runs = 0
  for (let i = 0; i < 60 * 90; i++) {
    sim.step()
    if (s.phase !== 'play' || s.possessionTeam !== 0 || i % 6 !== 0) continue
    const dir = s.teams[0].attackDir
    for (const p of s.players) {
      if (p.team !== 0 || p.role === 'GK' || p.id === s.ball.ownerId) continue
      depth += p.pos.y * dir
      samples++
      if (p.aiState === 'run') runs++
    }
  }
  return { depth: depth / Math.max(1, samples), runs: runs / Math.max(1, samples) }
}

describe('pressing fine-tuning (Tactical editor)', () => {
  it('moves the block and the press distance; a trigger switched off is never jumped on', () => {
    const ball = { x: 0, y: 16 } // (their build-up: the top of the block is reached)
    const base = { ...DEFAULT_TACTICS, pressing: 'mid' as const }
    const up = { ...base, pressTuning: { line: 4, engage: 0, off: [] } }
    const top = (t: typeof base) => diamondAnchor('PIVOT', 1, ball, t).y
    expect(top(up) - top(base)).toBeGreaterThan(1.5)

    const kinds = (off: boolean) => {
      const sim = new MatchSimulation({
        seed: 6,
        home: TEAM_LIBRARY[0]!,
        away: TEAM_LIBRARY[1]!,
        humanTeam: null,
        tactics: [off ? { pressTuning: { line: 0, engage: 5, off: ['backPass', 'poorTouch'] } } : {}, {}],
      })
      const seen = new Set<string>()
      let engage = 0
      for (let i = 0; i < 60 * 90; i++) {
        sim.step()
        const t = sim.state.pressTrigger[0]
        if (t) seen.add(t.kind)
        if (i === 10) engage = pressEngageDistance(sim.state, 0)
      }
      return { seen, engage }
    }
    const plain = kinds(false)
    const tuned = kinds(true)
    expect(plain.seen.has('backPass') || plain.seen.has('poorTouch')).toBe(true)
    expect(tuned.seen.has('backPass')).toBe(false)
    expect(tuned.seen.has('poorTouch')).toBe(false)
    expect(tuned.engage - plain.engage).toBe(5)
  }, 60000)
})

describe('custom shape (Tactical editor)', () => {
  it('the drawn spot replaces the template in attack for its formation only, never in defence', () => {
    const custom = { formation: '3-1' as const, spots: { PIVOT: { lateral: -0.6, depth: 0.6 } } }
    const ball = { x: 0, y: 0 }
    const plain = dynamicAnchor('PIVOT', 'attack', 1, ball, '3-1')
    const own = dynamicAnchor('PIVOT', 'attack', 1, ball, '3-1', custom)
    expect(Math.hypot(own.x - plain.x, own.y - plain.y)).toBeGreaterThan(4)
    expect(dynamicAnchor('PIVOT', 'attack', 1, ball, '2-2', custom)).toEqual(
      dynamicAnchor('PIVOT', 'attack', 1, ball, '2-2'),
    )
    expect(dynamicAnchor('PIVOT', 'defend', 1, ball, '3-1', custom)).toEqual(
      dynamicAnchor('PIVOT', 'defend', 1, ball, '3-1'),
    )
    expect(dynamicAnchor('FIXO', 'attack', 1, ball, '3-1', custom)).toEqual(
      dynamicAnchor('FIXO', 'attack', 1, ball, '3-1'),
    )
  })

  it('in play the man in the position goes towards his drawn spot', () => {
    // (Three seeds, 2026-12-09: one minute of one match swung with any change elsewhere, e.g. the
    // quicker computer passes; the comparison is the same.)
    const run = (custom: boolean) => [5, 6, 7].reduce((a, seed) => a + runSeed(custom, seed), 0) / 3
    const runSeed = (custom: boolean, seed: number) => {
      const sim = new MatchSimulation({
        seed,
        home: TEAM_LIBRARY[0]!,
        away: TEAM_LIBRARY[1]!,
        humanTeam: null,
        tactics: [
          custom
            ? { customShape: { formation: '3-1', spots: { PIVOT: { lateral: -0.8, depth: 0.55 } } } }
            : {},
          {},
        ],
      })
      const s = sim.state
      let lat = 0
      let n = 0
      for (let i = 0; i < 60 * 60; i++) {
        sim.step()
        if (s.phase !== 'play' || s.possessionTeam !== 0 || i % 6 !== 0) continue
        // Lateral of the man in the pivot position (team-relative; left is negative).
        // (Was the team's leftmost man: with the pivot now out on the ball side of the court when the
        // ball is on a wing, 2026-12-09, that no longer told the drawn spot apart.)
        const dir = s.teams[0].attackDir
        const pivot = s.players.find(
          (p) => p.team === 0 && p.role !== 'GK' && attackingRole(s, p) === 'PIVOT',
        )
        if (!pivot) continue
        lat += -dir * pivot.pos.x
        n++
      }
      return lat / Math.max(1, n)
    }
    // (Team-relative left is -x when attacking +y.) The pivot drawn out on the left: he plays further left.
    expect(run(true)).toBeLessThan(run(false))
  }, 60000)
})

describe('position instructions (Tactical editor)', () => {
  it('stay back plays deeper and runs less than get forward', () => {
    const r = { stayBack: { depth: 0, runs: 0 }, getForward: { depth: 0, runs: 0 } }
    for (const duty of ['stayBack', 'getForward'] as const)
      for (const seed of [3, 4, 5, 6, 7, 8, 9, 10]) {
        const m = play(duty, seed)
        r[duty].depth += m.depth / 8
        r[duty].runs += m.runs / 8
      }
    // (Eight matches since 2026-12-21, the limits as before: with two the gap swung between 0.2 and 3 m.)
    // Measured 2026-12-09 (seeds 3, 4, 90 s each): depth with the ball -1.6 / -0.2 m, share of time on a
    // run 0.3 % / 25 % (the rest of the shape comes from the width, showing and rotation spots).
    expect(r.getForward.depth - r.stayBack.depth).toBeGreaterThan(1)
    expect(r.stayBack.runs).toBeLessThan(0.05)
    expect(r.getForward.runs).toBeGreaterThan(0.15)
  }, 200000)
})
