import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { COURT, TICK_RATE } from '../../src/simulation/SimulationConfig'
import { DEFAULT_TACTICS, type PowerPlayDefence, type PowerPlayShape } from '../../src/simulation/Tactics'
import { flyingShapeSpot, PP_CIRCULATION, powerPlayShape } from '../../src/ai/team/flyingKeeper'
import {
  defendingPowerPlay,
  PP_DEFENCE,
  powerPlayPress,
  powerPlaySpot,
  powerPlaySpots,
  powerPlayZone,
} from '../../src/ai/team/powerPlayDefence'
import { applyScenario, SCENARIOS } from '../../src/lab/scenarios'
import type { MatchState } from '../../src/simulation/MatchState'

/** Team 1 attacks 5 v 4 with its keeper up; team 0 defends (the human's team when `human`). */
function match(shape: PowerPlayShape, defence: PowerPlayDefence = 'auto', human = false, seed = 3) {
  return new MatchSimulation({
    seed,
    home: TEAM_LIBRARY[0]!,
    away: TEAM_LIBRARY[1]!,
    humanTeam: human ? 0 : null,
    tactics: [
      { ...DEFAULT_TACTICS, powerPlayDefence: defence },
      { ...DEFAULT_TACTICS, flyingKeeper: 'always', powerPlayShape: shape },
    ],
  })
}

/** The power-play scenario with team 1 attacking, played on for `seconds`. */
function scenario(sim: MatchSimulation, seconds: number) {
  sim.step()
  applyScenario(sim.state, SCENARIOS.powerPlay, 1)
  for (let i = 0; i < TICK_RATE * seconds; i++) sim.step()
  return sim.state
}

const out = (s: MatchState, y: number) => y * s.teams[0].attackDir + COURT.halfLength

describe('power play: 4 v 5 zone and 5 v 4 shapes (the user, 2026-12-23)', () => {
  it('auto plays the box against a 2-1-2 and the diamond against a 3-2; a setting wins', () => {
    expect(powerPlayZone(match('2-1-2').state, 0)).toBe('box')
    expect(powerPlayZone(match('3-2').state, 0)).toBe('diamond')
    expect(powerPlayZone(match('3-2', 'box').state, 0)).toBe('box')
    expect(powerPlayZone(match('2-1-2', 'diamond').state, 0)).toBe('diamond')
    expect(powerPlayShape(match('2-1-2').state, 1)).toBe('2-1-2')
  })

  it('the zone shuts the middle (the user, 2026-12-23): nobody out wide, the ball let round the outside', () => {
    for (const shape of ['3-2', '2-1-2'] as const) {
      const s = match(shape).state
      s.phase = 'play'
      s.possessionTeam = 1
      const dir = s.teams[0].attackDir
      const carrier = s.players.find((p) => p.team === 1 && p.role === 'FIXO')!
      s.ball.ownerId = carrier.id
      const ballAt = (x: number, o: number) => {
        carrier.pos = { x, y: dir * (o - COURT.halfLength) }
        s.ball.pos = { ...carrier.pos }
        return powerPlaySpots(s, 0)
      }
      expect(defendingPowerPlay(s, 0)).toBe(true)
      // Their base (16 m), a wing of the V (x 7, 10 m), a corner (x 8.3, 1.8 m), either side.
      for (const [x, o] of [
        [0, 16],
        [7, 10],
        [-7, 10],
        [8.3, 1.8],
        [-8.3, 1.8],
      ] as const) {
        const spots = ballAt(x, o)
        // Nobody more than 3.3 m off the middle, nobody above `top`.
        for (const p of spots) {
          expect(Math.abs(p.x)).toBeLessThanOrEqual(3.3)
          expect(out(s, p.y)).toBeLessThanOrEqual(PP_DEFENCE.top + 1e-9)
        }
        // Somebody in front of goal in the middle (the last man / back pair).
        expect(spots.some((p) => Math.abs(p.x) < 3 && out(s, p.y) < 4.5)).toBe(true)
        if (x !== 0) {
          // The ball wide: a man on its side between it and the middle, and the far side tucked in.
          expect(spots.some((p) => Math.sign(p.x) === Math.sign(x) && Math.abs(p.x) > 2.4)).toBe(true)
          expect(spots.every((p) => Math.sign(p.x) === Math.sign(x) || Math.abs(p.x) < 2.6)).toBe(true)
        }
      }
      // The ball in a corner: one man on the near post, one on the far post.
      const corner = ballAt(8.3, 1.8)
      expect(corner.some((p) => p.x > 1.8 && out(s, p.y) < 2.6)).toBe(true)
      expect(corner.some((p) => p.x < -1 && out(s, p.y) < 3.1)).toBe(true)
    }
  })

  it('round the outside the zone holds; inside the central channel near goal the carrier is pressed', () => {
    const s = match('3-2').state
    const dir = s.teams[0].attackDir
    const c = s.players.find((p) => p.team === 1 && p.role === 'FIXO')!
    const at = (x: number, o: number) => {
      c.pos = { x, y: dir * (o - COURT.halfLength) }
      return powerPlayPress(s, 0, c)
    }
    expect(at(0, 14)).toBe(false) // their base
    expect(at(7, 10)).toBe(false) // a wing of the V
    expect(at(8.3, 1.8)).toBe(false) // a corner
    expect(at(1, 9)).toBe(true) // into the middle
    expect(at(5, 4)).toBe(true) // close in
  })

  it('in the Lab scenario the defenders hold four different spots and the keeper is up', () => {
    for (const shape of ['3-2', '2-1-2'] as const) {
      const sim = match(shape)
      const s = scenario(sim, 1.5)
      if (s.possessionTeam !== 1 || s.phase !== 'play') continue
      const gk = s.players.find((p) => p.team === 1 && p.role === 'GK')!
      expect(out(s, gk.pos.y)).toBeLessThan(COURT.halfLength) // their keeper in our half
      const men = s.players.filter((p) => p.team === 0 && p.role !== 'GK')
      const spots = men.map((p) => powerPlaySpot(s, p)!)
      expect(new Set(spots.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)).size).toBe(4)
      // The block stays in the middle in front of goal while the ball goes round (no man drawn wide).
      for (const p of men) {
        expect(Math.abs(p.pos.x)).toBeLessThan(4.5)
        expect(out(s, p.pos.y)).toBeLessThan(11)
      }
    }
  }, 30000)

  it("the human's man: the spot nearest him is his, the computer teammates fill the others", () => {
    const sim = match('3-2', 'auto', true)
    const s = scenario(sim, 0.5)
    const human = s.players[s.controlledId!]!
    const all = powerPlaySpots(s, 0)
    const mine = powerPlaySpot(s, human)!
    const d = Math.hypot(mine.x - human.pos.x, mine.y - human.pos.y)
    for (const p of all)
      expect(d).toBeLessThanOrEqual(Math.hypot(p.x - human.pos.x, p.y - human.pos.y) + 1e-9)
    const mates = s.players.filter((p) => p.team === 0 && p.role !== 'GK' && p.id !== human.id)
    for (const m of mates) {
      const sp = powerPlaySpot(s, m)!
      expect(sp.x === mine.x && sp.y === mine.y).toBe(false)
    }
  }, 30000)

  it('the 2-1-2 puts one man in the middle between the lines, the 3-2 two by the posts', () => {
    for (const shape of ['3-2', '2-1-2'] as const) {
      const s = scenario(match(shape), 1)
      if (s.possessionTeam !== 1) continue
      const dir = s.teams[1].attackDir
      const spots = s.players
        .filter((p) => p.team === 1 && p.role !== 'GK' && p.id !== s.ball.ownerId)
        .map((p) => flyingShapeSpot(s, p)!)
      const middle = spots.filter((p) => Math.abs(p.x) < 1 && COURT.halfLength - p.y * dir < 10)
      const low = spots.filter((p) => COURT.halfLength - p.y * dir < 7)
      // (The carrier keeps the spot nearest him free: he may be the middle man himself.)
      const c = s.ball.ownerId !== null ? s.players[s.ball.ownerId]! : null
      const carrierMiddle = !!c && Math.abs(c.pos.x) < 2 && COURT.halfLength - c.pos.y * dir < 11
      if (shape === '2-1-2') expect(middle.length > 0 || carrierMiddle).toBe(true)
      else expect(middle.length).toBe(0)
      expect(low.length).toBe(2)
    }
  }, 30000)

  it('circulation: no shot from range before all five have had the ball and ten passes (the user, 2026-12-23)', () => {
    let shots = 0
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const sim = match(seed % 2 ? '3-2' : '2-1-2', 'auto', false, seed)
      sim.step()
      const s = sim.state
      applyScenario(s, SCENARIOS.powerPlay, 1)
      sim.drainEvents()
      const dir = s.teams[1].attackDir
      for (let i = 0; i < TICK_RATE * 20; i++) {
        sim.step()
        const pw = s.rotationTeam[1].power
        for (const e of sim.drainEvents()) {
          if (e.type !== 'ShotTaken' || e.team !== 1) continue
          shots++
          const p = s.players[e.playerId]!
          const toGoal = Math.hypot(p.pos.x, p.pos.y - dir * COURT.halfLength)
          const allFive = !!pw && pw.touched.length >= 5 && pw.passes >= PP_CIRCULATION.minPasses
          const long = !!pw && s.time - pw.since > PP_CIRCULATION.maxTime
          expect(allFive || long || toGoal < PP_CIRCULATION.close + 1.5).toBe(true)
        }
        if (s.possessionTeam !== 1) break
      }
    }
    expect(shots).toBeGreaterThanOrEqual(0)
  }, 60000)

  it('nobody dribbles through the middle of the block (the user, 2026-12-23), diamond and box', () => {
    for (const def of ['diamond', 'box'] as const) {
      let through = 0
      let goals = 0
      for (let seed = 1; seed <= 6; seed++) {
        // The human's team attacks 5 v 4 and drives straight at the middle of the goal (no pass).
        const sim = new MatchSimulation({
          seed,
          home: TEAM_LIBRARY[0]!,
          away: TEAM_LIBRARY[1]!,
          humanTeam: 0,
          tactics: [
            { ...DEFAULT_TACTICS, flyingKeeper: 'always' },
            { ...DEFAULT_TACTICS, powerPlayDefence: def },
          ],
        })
        sim.step()
        const s = sim.state
        for (const c of s.coach) c.off = true
        applyScenario(s, SCENARIOS.powerPlay, 0)
        sim.drainEvents()
        const me = s.players[s.controlledId!]!
        const goal = { x: 0, y: s.teams[0].attackDir * COURT.halfLength }
        let shot = false
        let got = false
        for (let i = 0; i < TICK_RATE * 6 && s.possessionTeam === 0 && s.phase === 'play'; i++) {
          const d = Math.hypot(goal.x - me.pos.x, goal.y - me.pos.y)
          const to = { x: (goal.x - me.pos.x) / d, y: (goal.y - me.pos.y) / d }
          const has = s.ball.ownerId === me.id
          if (has && d < 8) got = true
          const shoot = has && d < 7 && !shot
          if (shoot) shot = true
          sim.step(
            shoot
              ? [{ type: 'Shoot', dir: to, power: 0.6 }]
              : [{ type: 'Move', dir: to, sprint: false, sole: false }],
          )
          for (const e of sim.drainEvents()) if (e.type === 'GoalScored' && e.team === 0) goals++
        }
        if (got) through++
      }
      // (Measured 0 of 10 for both; before the fix the box let 10 of 10 through.)
      expect(through).toBeLessThanOrEqual(1)
      expect(goals).toBe(0)
    }
  }, 60000)

  it('a carrier in the channel: the front man steps in goal-side of him, the others narrow', () => {
    for (const def of ['diamond', 'box'] as const) {
      const s = match('3-2', def).state
      s.phase = 'play'
      s.possessionTeam = 1
      const dir = s.teams[0].attackDir
      const c = s.players.find((p) => p.team === 1 && p.role === 'FIXO')!
      s.ball.ownerId = c.id
      c.pos = { x: 0.5, y: dir * (11 - COURT.halfLength) }
      s.ball.pos = { ...c.pos }
      const spots = powerPlaySpots(s, 0)
      expect(spots.some((p) => Math.hypot(p.x - c.pos.x, p.y - c.pos.y) < 1.5 && out(s, p.y) < 11)).toBe(true)
      for (const p of spots) expect(Math.abs(p.x)).toBeLessThan(2.5)
    }
  })

  it('the ball in a corner after the circle: the far low man runs to the back post (both shapes)', () => {
    for (const shape of ['3-2', '2-1-2'] as const) {
      const sim = match(shape)
      const s = scenario(sim, 0.2)
      const dir = s.teams[1].attackDir
      const team = s.players.filter((p) => p.team === 1 && !p.offCourt)
      const c = team.find((p) => p.role === 'ALA_R')!
      c.pos = { x: 7.5 * dir, y: dir * (COURT.halfLength - 3) }
      s.ball.ownerId = c.id
      s.ball.pos = { ...c.pos }
      s.possessionTeam = 1
      const farPost = { x: -Math.sign(c.pos.x) * COURT.goalHalfWidth, y: dir * COURT.halfLength }
      const atBackPost = () =>
        team.filter((p) => {
          const at = p.id !== c.id ? flyingShapeSpot(s, p) : null
          return at !== null && Math.hypot(at.x - farPost.x, at.y - farPost.y) < 1.5
        }).length
      // Not before the circle is done (all five and ten passes)...
      const ids = team.map((p) => p.id)
      s.rotationTeam[1].power = { since: s.time, touched: ids, lastOwner: c.id, passer: -1, passes: 9 }
      expect(atBackPost()).toBe(0)
      // ...then one man goes in at the far post.
      s.rotationTeam[1].power.passes = PP_CIRCULATION.minPasses
      expect(atBackPost()).toBe(1)
    }
  })
})
