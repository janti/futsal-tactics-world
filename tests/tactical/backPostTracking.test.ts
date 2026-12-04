import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { createInitialState } from '../../src/simulation/MatchSimulation'
import { backPostThreat, markingPosition } from '../../src/ai/team/defending'
import { dist } from '../../src/core/math/vec2'
import type { MatchState } from '../../src/simulation/MatchState'

/** Team 1 attacks team 0's goal: its carrier out wide near goal, a teammate at the far post. */
function scene(carrierX: number): { s: MatchState; goalY: number; dir: number } {
  const s = createInitialState({ seed: 7, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: null })
  s.phase = 'play'
  s.restart = null
  s.possessionTeam = 1
  const dir = s.teams[0].attackDir
  const goalY = -dir * 20
  const out = s.players.filter((p) => p.role !== 'GK')
  const att = out.filter((p) => p.team === 1)
  const def = out.filter((p) => p.team === 0)
  att.forEach((p, i) => (p.pos = { x: -6 + i * 2, y: goalY + dir * 14 }))
  def.forEach((p, i) => (p.pos = { x: -5 + i * 2, y: goalY + dir * 9 }))
  const c = att[0]!
  c.pos = { x: carrierX, y: goalY + dir * 8 }
  s.ball.ownerId = c.id
  s.ball.mode = 'controlled'
  s.ball.pos = { ...c.pos }
  const post = att[1]!
  post.pos = { x: -Math.sign(carrierX) * 1.9, y: goalY + dir * 1.6 }
  return { s, goalY, dir }
}

describe('back-post tracking', () => {
  it('the man at the far post is marked from the ball side, on the line of the ball across', () => {
    const { s, dir } = scene(6)
    const c = s.players[s.ball.ownerId!]!
    const post = s.players.find(
      (p) => p.team === 1 && p.role !== 'GK' && p.id !== c.id && Math.abs(p.pos.x) < 2,
    )!
    const spot = backPostThreat(s, 0, post)!
    expect(spot).not.toBeNull()
    // Between him and the ball (about 0.9 m from him), a touch goal-side, not in the net.
    expect(dist(spot, post.pos)).toBeGreaterThan(0.7)
    expect(dist(spot, post.pos)).toBeLessThan(1.1)
    expect(dist(spot, c.pos)).toBeLessThan(dist(post.pos, c.pos))
    expect(spot.y * dir).toBeGreaterThan(-20)
    // His marker goes there.
    let markers = 0
    for (const d of s.players.filter((p) => p.team === 0 && p.role !== 'GK')) {
      const m = markingPosition(s, d, [null, null])
      if (d.aiMarkId !== post.id) continue
      markers++
      expect(dist(m, spot)).toBeLessThan(1e-9)
    }
    expect(markers).toBe(1)
  })

  it('not with the ball in the middle, nor for a man on the ball side or far from the post', () => {
    const { s } = scene(6)
    const c = s.players[s.ball.ownerId!]!
    const post = s.players.find(
      (p) => p.team === 1 && p.role !== 'GK' && p.id !== c.id && Math.abs(p.pos.x) < 2,
    )!
    const far = s.players.find((p) => p.team === 1 && p.role !== 'GK' && p.id !== c.id && p.id !== post.id)!
    far.vel = { x: 0, y: 0 }
    expect(backPostThreat(s, 0, far)).toBeNull()
    post.pos = { x: 2.5, y: post.pos.y }
    expect(backPostThreat(s, 0, post)).toBeNull()
    const mid = scene(1)
    const p2 = mid.s.players.find(
      (p) => p.team === 1 && p.role !== 'GK' && Math.abs(p.pos.x) < 2 && p.id !== mid.s.ball.ownerId,
    )!
    expect(backPostThreat(mid.s, 0, p2)).toBeNull()
  })
})
