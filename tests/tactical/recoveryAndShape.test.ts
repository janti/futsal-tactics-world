import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { defensiveRole, markingPosition, pickHelper, steadyDefence } from '../../src/ai/BasicAI'
import { attackShape } from '../../src/ai/team/roles'
import { opponentTactics } from '../../src/ai/team/opponentTactics'
import { FAMILIES, FAMILY_IDS } from '../../src/ai/team/rotationLibrary'
import { SCENARIOS, applyScenario } from '../../src/lab/scenarios'
import { maxSpeedFor } from '../../src/physics/PlayerPhysics'
import { OFFICIAL_HALF, officialTime } from '../../src/simulation/MatchRules'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import type { TeamId } from '../../src/simulation/MatchState'

/** Open play, team 0 attacks +`dir`, everybody out of the way; player 3 has the ball. */
function open(seed: number, humanTeam: TeamId | null = 0) {
  const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam })
  const s = sim.state
  for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
  s.phase = 'play'
  s.restart = null
  const dir = s.teams[0].attackDir
  for (const p of s.players)
    if (p.role !== 'GK') {
      p.pos = { x: p.team === 1 ? 9 : -9, y: -dir * (17 - p.id * 0.5) }
      p.vel = { x: 0, y: 0 }
    }
  const c = sim.player(3)
  c.pos = { x: 1, y: -dir * 2 }
  c.vel = { x: 0, y: dir * 4 }
  c.facing = Math.atan2(dir, 0)
  s.ball.ownerId = 3
  s.ball.mode = 'controlled'
  s.ball.pos = { x: 1, y: c.pos.y + dir * 0.4 }
  s.possessionTeam = 0
  if (humanTeam !== null) (sim as unknown as { setControlled(id: number): void }).setControlled(3)
  return { sim, s, dir, c }
}

describe('the man on the ball and the one he has passed', () => {
  it('sprinting with the ball is clearly slower than without it', () => {
    const { sim } = open(1)
    const p = sim.player(3)
    p.sprint = true
    expect(maxSpeedFor(p, true) / maxSpeedFor(p, false)).toBeLessThan(0.9)
    expect(maxSpeedFor(p, true)).toBeGreaterThan(5)
  })

  it('a defender a metre behind a sprinting carrier gets back between him and the goal', () => {
    let back = 0
    for (let k = 0; k < 60; k++) {
      const { sim, dir, c } = open(k + 1)
      const d = sim.player(8)
      d.pos = { x: 0.6, y: -dir * 3 }
      d.vel = { x: 0, y: dir * 4 }
      for (let i = 0; i < 180; i++) {
        sim.step([{ type: 'Move', dir: { x: 0, y: dir }, sprint: true, sole: false }])
        if ((d.pos.y - c.pos.y) * dir > 0.2) {
          back++
          break
        }
      }
    }
    // (Was 8 of the first 10 seeds, lucky ones: 35 of 60 then, 31 of 60 now that the sprinting human keeps
    // the ball on his line and so runs a little faster, 2026-12-21.)
    expect(back).toBeGreaterThanOrEqual(26)
  })

  it('with the way to goal open another defender leaves his man and comes across', () => {
    const { sim, s, dir, c } = open(2, null)
    c.pos = { x: 0, y: dir * 6 }
    c.vel = { x: 0, y: dir * 5 }
    s.ball.pos = { x: 0, y: dir * 6.4 }
    sim.player(8).pos = { x: 0, y: dir * 4.5 } // beaten
    sim.player(6).pos = { x: 5, y: dir * 11 } // with his man
    sim.player(2).pos = { x: 5.8, y: dir * 10 }
    sim.player(7).pos = { x: -7, y: dir * 8 }
    expect(pickHelper(s, 1, 8)).toBe(6)
    // Somebody in the way already: the men stay marked.
    sim.player(7).pos = { x: 0, y: dir * 11 }
    sim.player(8).pos = { x: 0, y: dir * 7.5 }
    expect(pickHelper(s, 1, 8)).toBeNull()
  })
})

describe('the last man keeps his place', () => {
  it('a mid block does not let him follow a man up the court; a high press does', () => {
    const at = (pressing: 'mid' | 'high') => {
      const { sim, s, dir, c } = open(3, null)
      s.teams[1].tactics.pressing = pressing
      // (Not in one of the spells in which he follows further up all the same.)
      while (pressing === 'mid' && !steadyDefence(s, 1)) s.tick += 60
      c.pos = { x: -5, y: -dir * 6 }
      s.ball.pos = { x: -5, y: -dir * 5.6 }
      const last = sim.player(6)
      last.pos = { x: 0, y: dir * 8 }
      sim.player(7).pos = { x: -6, y: dir * 1 }
      sim.player(8).pos = { x: 6, y: dir * 1 }
      sim.player(9).pos = { x: 0, y: -dir * 2 }
      sim.player(1).pos = { x: 0, y: -dir * 1 }
      sim.player(2).pos = { x: 6, y: -dir * 4 }
      sim.player(4).pos = { x: -1, y: -dir * 3 }
      expect(defensiveRole(s, last)).toBe('FIXO')
      const spot = markingPosition(s, last, [])
      return 20 - spot.y * dir // distance from his own goal line
    }
    expect(at('mid')).toBeLessThan(15.5)
    expect(at('high')).toBeGreaterThan(at('mid'))
  })

  it('when their keeper starts the attack everybody has his own place again', () => {
    const { sim, s, dir } = open(4, null)
    sim.player(6).pos = { x: 5, y: -dir * 8 } // the fixo is up the court
    sim.player(9).pos = { x: 0, y: dir * 14 } // the pivot is the deepest
    s.tick += 120
    expect(defensiveRole(s, sim.player(9))).toBe('FIXO')
    sim.player(0).pos = { x: 0, y: -dir * 18 }
    s.ball.ownerId = 0
    for (const id of [6, 7, 8, 9]) expect(defensiveRole(s, sim.player(id))).toBe(sim.player(id).role)
  })
})

describe('the official clock', () => {
  it('a half of any real length shows as twenty minutes', () => {
    expect(officialTime(180, 180)).toBe(OFFICIAL_HALF)
    expect(officialTime(90, 180)).toBe(600)
    // A goal a minute into the second half of 3 min halves: 26:40 on the official clock.
    expect(officialTime(240, 180)).toBe(1600)
  })
})

describe("the Lab's moves in matches", () => {
  it('the computer opponent plays every formation and switches off hardly anything', () => {
    const formations = new Set<string>()
    for (let pick = 0; pick < 12; pick++) {
      const [a, b] = [opponentTactics(pick, 1), opponentTactics(pick, 2)]
      formations.add(a.formation!)
      expect(a.rotations).toBe(true)
      expect(a.preset).not.toBe(b.preset)
    }
    expect([...formations].sort()).toEqual(['2-2', '3-1', '4-0'])
    for (const f of FAMILY_IDS) {
      const played = Array.from({ length: 6 }, (_, k) => opponentTactics(k, 1)).some(
        (t) => t.priorities?.[f] !== 'off' && FAMILIES[f].formations[t.formation!] > 0,
      )
      expect(played, f).toBe(true)
    }
  })

  it("the human player's pass to a side starts the rotation round him", () => {
    for (const id of ['baseEight', 'butterfly'] as const) {
      const sc = SCENARIOS[id]
      const sim = new MatchSimulation({
        seed: 3,
        home: TEAM_LIBRARY[0]!,
        away: TEAM_LIBRARY[1]!,
        humanTeam: 0,
        tactics: [{ formation: sc.attackFormation }, {}],
      })
      const s = sim.state
      sim.step()
      applyScenario(s, sc, 0)
      for (let i = 0; i < 20; i++) sim.step()
      sim.step([{ type: 'Pass', dir: { x: s.teams[0].attackDir, y: 0 }, through: false }])
      sim.step()
      expect(s.rotation[0]?.kind).toBe(id)
      expect(s.rotation[0]!.moves.some((m) => m.job === 'run')).toBe(true)
      expect(s.rotation[0]!.moves.some((m) => m.id === s.controlledId)).toBe(false)
    }
  })
})

describe('the 4-0 near goal', () => {
  it('is flat in the build-up and sends a man up front nearer than 22 m', () => {
    const { s, dir } = open(6, null)
    s.teams[0].tactics.formation = '4-0'
    s.ball.pos = { x: 0, y: -dir * 5 }
    expect(attackShape(s, 0)).toBe('4-0')
    s.ball.pos = { x: 0, y: dir * 2 }
    expect(attackShape(s, 0)).toBe('3-1')
    // The other formations stay as they are.
    s.teams[0].tactics.formation = '2-2'
    expect(attackShape(s, 0)).toBe('2-2')
  })

  it('with the ball nearer than 17 m there is mostly somebody ahead of it', () => {
    let n = 0
    let ahead = 0
    for (let seed = 1; seed <= 8; seed++) {
      const sim = new MatchSimulation({
        seed,
        home: TEAM_LIBRARY[0]!,
        away: TEAM_LIBRARY[1]!,
        humanTeam: null,
        tactics: [{ formation: '4-0' }, {}],
      })
      const s = sim.state
      for (let i = 0; i < 60 * 300; i++) {
        sim.step()
        const o = s.ball.ownerId === null ? null : s.players[s.ball.ownerId]!
        const dir = s.teams[0].attackDir
        if (i % 6 || !o || o.team !== 0 || o.role === 'GK' || s.phase !== 'play' || o.pos.y * dir < 3)
          continue
        n++
        if (s.players.some((p) => p.team === 0 && p.role !== 'GK' && (p.pos.y - o.pos.y) * dir > 1)) ahead++
      }
    }
    expect(n).toBeGreaterThan(100)
    // (X1.2b, the user's OK 2026-12-16: was > 0.55; the independent ball measured 0.54, it flips.)
    expect(ahead / n).toBeGreaterThan(0.5) // (was 0.49)
  }, 60000)
})
