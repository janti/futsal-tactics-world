import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'

/** The human sprints 2.5 s up an empty court; after a second he turns `turn` rad (to `side`). */
function run(seed: number, turn: number, side: number) {
  const home = TEAM_LIBRARY.find((t) => t.name === 'Finland') ?? TEAM_LIBRARY[0]!
  const sim = new MatchSimulation({ seed, home, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
  const s = sim.state
  for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
  s.phase = 'play'
  s.restart = null
  const dir = s.teams[0].attackDir
  for (const p of s.players) {
    p.vel = { x: 0, y: 0 }
    if (p.role !== 'GK') p.pos = { x: -8.5 * side, y: -dir * (11 + p.id * 0.7) }
  }
  const h = sim.player(4)
  h.pos = { x: -3 * side, y: -dir * 8 }
  h.facing = (dir * Math.PI) / 2
  const b = s.ball
  b.ownerId = 4
  b.mode = 'controlled'
  b.inHands = false
  b.z = 0
  b.pos = { x: h.pos.x, y: h.pos.y + dir * 0.4 }
  b.vel = { x: 0, y: 0 }
  s.possessionTeam = 0
  ;(sim as unknown as { setControlled(id: number): void }).setControlled(4)
  let away = 0
  let longest = 0
  for (let i = 0; i < 150; i++) {
    const a = i < 60 ? 0 : turn * side
    sim.step([{ type: 'Move', dir: { x: Math.sin(a), y: Math.cos(a) * dir }, sprint: true, sole: false }])
    if (b.ownerId !== 4) return { kept: false, longest }
    away = Math.hypot(b.pos.x - h.pos.x, b.pos.y - h.pos.y) > 0.95 ? away + 1 / 60 : 0
    longest = Math.max(longest, away)
  }
  return { kept: true, longest }
}

describe('sprinting with the ball (the user, video 2026-12-21)', () => {
  const lost = (turn: number) => {
    let n = 0
    let long = 0
    for (let seed = 1; seed <= 20; seed++)
      for (const side of [-1, 1]) {
        const r = run(seed, turn, side)
        if (!r.kept) n++
        if (r.longest > 0.5) long++
      }
    return { n, long }
  }

  it('a straight run or a slight turn keeps the ball; a sharp one at full pace does not always', () => {
    const [straight, slight, half, diagonal, sharp] = [0, 0.35, 0.7, Math.PI / 4, 1.4].map(lost)
    // (Of 40 runs each; before: 0, 9, 9 and 18 lost.)
    expect(straight!.n + straight!.long).toBeLessThanOrEqual(1)
    expect(slight!.n + slight!.long).toBeLessThanOrEqual(2)
    expect(half!.n + half!.long).toBeLessThanOrEqual(3)
    expect(diagonal!.n + diagonal!.long).toBeLessThanOrEqual(5)
    // (A cut at full pace mostly comes off now, by ball control: 22 lost before the third video.)
    expect(sharp!.n).toBeGreaterThan(0)
    expect(sharp!.n).toBeLessThan(12)
  }, 60000)
})
