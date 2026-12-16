import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { TICK_RATE } from '../../src/simulation/SimulationConfig'
import { dist } from '../../src/core/math/vec2'

/** The human (team 0) on the ball at `depth` m from the goal he attacks, facing `facingUp` or his own goal. */
function humanOnBall(seed: number, depth: number, facingUp: boolean) {
  const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
  sim.step()
  const s = sim.state
  s.phase = 'play'
  s.restart = null
  const dir = s.teams[0].attackDir
  const at = (x: number, d: number) => ({ x, y: dir * (20 - d) })
  for (const p of s.players) {
    p.vel = { x: 0, y: 0 }
    if (p.role !== 'GK') p.pos = at((p.id % 5) * 3 - 6, p.team === 0 ? depth + 6 : depth - 8)
  }
  const h = s.players.find((p) => p.team === 0 && p.role !== 'GK')!
  h.pos = at(0, depth)
  h.facing = Math.atan2(facingUp ? dir : -dir, 0)
  s.controlledId = h.id
  s.ball.ownerId = h.id
  s.ball.mode = 'controlled'
  s.ball.pos = { ...h.pos }
  s.ball.vel = { x: 0, y: 0 }
  s.ball.z = 0
  s.ball.lastTouchTeam = 0
  s.ball.lastTouchId = h.id
  s.possessionTeam = 0
  sim.drainEvents()
  return { sim, s, h }
}

describe('press on the human carrier', () => {
  it('standing still with the ball: the computer comes and wins it (before: never in 10 s)', () => {
    let won = 0
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { sim, s, h } = humanOnBall(seed, 28, true)
      for (let i = 0; i < TICK_RATE * 4 && s.ball.ownerId === h.id; i++) {
        h.facing = Math.atan2(s.teams[0].attackDir, 0)
        sim.step([{ type: 'Move', dir: { x: 0, y: 0 }, sprint: false, sole: false }])
      }
      if (s.ball.ownerId !== h.id) won++
    }
    expect(won).toBeGreaterThanOrEqual(5)
  })

  it('back turned in his attacking half: a defender goes onto his back and stabs round him (before: never)', () => {
    let won = 0
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const { sim, s, h } = humanOnBall(seed, 12, false)
      let closest = Infinity
      for (let i = 0; i < TICK_RATE * 5 && s.ball.ownerId === h.id; i++) {
        // (He shields, slowly moving across, still facing his own goal; not on the sole: that is surfing.)
        h.facing = Math.atan2(-s.teams[0].attackDir, 0)
        sim.step([{ type: 'Move', dir: { x: 0.3, y: 0 }, sprint: false, sole: false }])
        for (const o of s.players)
          if (o.team === 1 && o.role !== 'GK') closest = Math.min(closest, dist(o.pos, h.pos))
      }
      expect(closest).toBeLessThan(1.0)
      if (s.ball.ownerId !== h.id) won++
    }
    // (Off the sole his back is no shield: the upper limit went with the sole, which is surfing now.)
    expect(won).toBeGreaterThanOrEqual(6)
  })

  it('surfing on the sole: the computer goes in, a foul more often than not, now and then a caution', () => {
    let fouls = 0
    let cautions = 0
    for (let seed = 1; seed <= 12; seed++) {
      const { sim, s, h } = humanOnBall(seed, 20, true)
      for (let i = 0; i < TICK_RATE * 6 && s.ball.ownerId === h.id && s.phase === 'play'; i++) {
        sim.step([{ type: 'Move', dir: { x: Math.sin(i / 40), y: 0 }, sprint: false, sole: true }])
        for (const e of sim.drainEvents())
          if (e.type === 'Foul' && e.team === 1) {
            fouls++
            if (e.card) cautions++
          }
      }
    }
    // (X1.2b, the user's OK 2026-12-16: a limit of the glued ball, the independent ball measured 5; was >= 6.)
    expect(fouls).toBeGreaterThanOrEqual(5)
    expect(cautions).toBeGreaterThanOrEqual(1)
    expect(cautions).toBeLessThan(fouls)
  })

  it('sprinting across with the ball: harder to get past, now and then a foul (before: 7 past, 3 fouls)', () => {
    const r = { past: 0, lost: 0, foul: 0, card: 0, kept: 0 }
    for (let seed = 1; seed <= 30; seed++) {
      const { sim, s, h } = humanOnBall(seed, 15, true)
      const dir = s.teams[0].attackDir
      for (const p of s.players)
        if (p.team === 1 && p.role !== 'GK') p.pos = { x: (p.id % 5) * 3 - 6, y: dir * 9 }
      h.pos = { x: -6, y: dir * 5 }
      s.ball.pos = { ...h.pos }
      let out: keyof typeof r = 'kept'
      let side = 1
      for (let i = 0; i < TICK_RATE * 6 && s.phase === 'play' && out === 'kept'; i++) {
        if (s.ball.ownerId !== h.id) out = 'lost'
        else if (20 - h.pos.y * dir < 7) out = 'past'
        else {
          if (Math.abs(h.pos.x) > 6) side = -Math.sign(h.pos.x)
          // Across and back at a sprint, every 1.5 s a cut up towards goal for 0.6 s.
          const cut = i % 90 > 54
          sim.step([
            {
              type: 'Move',
              dir: cut ? { x: side * 0.5, y: dir } : { x: side, y: 0 },
              sprint: true,
              sole: false,
            },
          ])
          for (const e of sim.drainEvents())
            if (e.type === 'Foul' && e.team === 1) {
              out = 'foul'
              if (e.card) r.card++
            }
        }
      }
      r[out]++
    }
    // (Cautions are rare here: `sprintCaution` and the card rules' own.)
    // (Since 2026-12-13 a turn of 90° or more at a sprint loses the ball, `SPRINT_TURN.breakAngle`, the
    // user: he loses it on the turn before the defender gets to him; 0 past, 28 lost, 2 fouls of 30.
    // Was past <= 6 and fouls >= 4, then >= 3; the foul limit loosened to >= 1, said to the user.)
    expect(r.past).toBeLessThanOrEqual(2)
    expect(r.foul).toBeGreaterThanOrEqual(1)
    expect(r.card).toBeLessThan(r.foul)
  })
})
