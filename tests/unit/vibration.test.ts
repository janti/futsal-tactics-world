import { describe, expect, it } from 'vitest'
import { RUMBLE, rumbleFor } from '../../src/input/Vibration'

describe('controller vibration (X1.8)', () => {
  it('rumbles for his own man and the big moments, not for the others', () => {
    expect(
      rumbleFor({ type: 'PassStarted', tick: 1, playerId: 3, receiverId: 2, through: false }, 0, 3),
    ).toBe(RUMBLE.pass)
    expect(
      rumbleFor({ type: 'PassStarted', tick: 1, playerId: 2, receiverId: 3, through: false }, 0, 3),
    ).toBeNull()
    expect(rumbleFor({ type: 'Tackle', tick: 1, playerId: 3, success: true }, 0, 3)).toBe(RUMBLE.tackle)
    expect(rumbleFor({ type: 'PostHit', tick: 1, speed: 20 }, 0, 3)).toBe(RUMBLE.post)
    const goal = (team: 0 | 1) =>
      rumbleFor({ type: 'GoalScored', tick: 1, team, scorerId: null, score: [1, 0] }, 0, 3)
    expect(goal(0)).toBe(RUMBLE.goalFor)
    expect(goal(1)).toBe(RUMBLE.goalAgainst)
    expect(rumbleFor({ type: 'BallBounced', tick: 1, speed: 5 }, 0, 3)).toBeNull()
  })

  it('a harder shot rumbles harder; nothing with no human team', () => {
    const shot = (speed: number) =>
      rumbleFor({ type: 'ShotTaken', tick: 1, playerId: 3, team: 0, speed }, 0, 3)!
    expect(shot(28).strong).toBeGreaterThan(shot(12).strong)
    expect(shot(60).strong).toBeLessThanOrEqual(1)
    expect(rumbleFor({ type: 'PostHit', tick: 1, speed: 20 }, null, null)).toBeNull()
  })
})
