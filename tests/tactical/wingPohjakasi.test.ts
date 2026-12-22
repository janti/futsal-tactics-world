import { describe, expect, it } from 'vitest'
import { customRotationPassTarget, drawnMarkerBehind } from '../../src/ai/team/customRotations'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { SCENARIOS, applyScenario } from '../../src/lab/scenarios'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import type { MatchState } from '../../src/simulation/MatchState'

/** Pohjakasi from the wing, played as drawn (the user, 2026-12-22; BUILT_IN_ROTATIONS). */
function labAttempt(seed: number, drill: boolean) {
  const sim = new MatchSimulation({
    seed,
    home: TEAM_LIBRARY[0]!,
    away: TEAM_LIBRARY[1]!,
    humanTeam: null,
    rules: { halfLength: 99 * 60 },
    tactics: [{ formation: '3-1' }, {}],
  })
  sim.state.drill = drill
  sim.step()
  applyScenario(sim.state, SCENARIOS.baseEightWing, 0)
  const s = sim.state
  const role = (r: string) => s.players.find((p) => p.team === 0 && p.role === r)!
  // (As the Lab starts it: the wing's first pass to the fixo.)
  s.labOpening = { from: s.ball.ownerId!, to: role('FIXO').id }
  return { sim, s, role }
}

describe('pohjakasi from the wing', () => {
  it('Lab drill: the ball goes round and up the line into the pivot; the fixo follows his pass', () => {
    let pivot = 0
    let followed = 0
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { sim, s, role } = labAttempt(seed, true)
      const fixo = role('FIXO')
      const dir = s.teams[0].attackDir
      let fixoAtPass = 0
      for (let i = 0; i < 60 * 14; i++) {
        sim.step()
        const o = s.ball.ownerId
        if (o === role('PIVOT').id && !fixoAtPass) {
          pivot++
          fixoAtPass = fixo.pos.y * dir
        }
        if (fixoAtPass && fixo.pos.y * dir > fixoAtPass + 3) {
          followed++
          break
        }
      }
    }
    expect(pivot).toBeGreaterThanOrEqual(5)
    expect(followed).toBeGreaterThanOrEqual(4)
  })

  it('the man in the middle with an opponent tight behind him plays it on at once, without turning', () => {
    // (Reached in the drill, then checked as in a match.)
    const { sim, s, role } = labAttempt(1, true)
    // Run until the starter in the middle has the ball (the third pass of the move: from the far wing).
    let mid: MatchState['players'][number] | null = null
    for (let i = 0; i < 60 * 8 && !mid; i++) {
      sim.step()
      const r = s.rotation[0]
      if (r?.customId === 'baseEightWing' && r.passQueue?.length === 2 && s.ball.ownerId === r.carrierId)
        mid = s.players[r.carrierId]!
    }
    expect(mid).not.toBeNull()
    if (!mid) return
    s.drill = false
    const dir = s.teams[0].attackDir
    const marker = s.players.find((p) => p.team === 1 && p.role !== 'GK')!
    marker.pos = { x: mid.pos.x, y: mid.pos.y + dir * 1 }
    expect(drawnMarkerBehind(s, mid)?.id).toBe(marker.id)
    // The fixo need not be at his spot yet: the ball goes to him now (if the lane is open).
    const to = customRotationPassTarget(s, mid)
    expect(to === null || to.id === role('FIXO').id).toBe(true)
    marker.pos = { x: mid.pos.x, y: mid.pos.y - dir * 1.5 }
    expect(drawnMarkerBehind(s, mid)).toBeNull()
  })
})
