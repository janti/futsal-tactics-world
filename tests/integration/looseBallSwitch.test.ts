import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { COURT } from '../../src/simulation/SimulationConfig'

/** Open play, a loose ball at `ball` rolling with `vel`; our players (team 0) and theirs placed far off. */
function loose(
  mode: 'nearest' | 'assisted' | 'manual',
  ball: { x: number; y: number },
  vel: { x: number; y: number },
  ours: Record<number, { x: number; y: number }>,
  controlled: number,
  ballExtra: Record<string, unknown> = {},
  theirs: Record<number, { x: number; y: number }> = {},
) {
  const sim = new MatchSimulation({
    seed: 3,
    home: TEAM_LIBRARY[0]!,
    away: TEAM_LIBRARY[1]!,
    humanTeam: 0,
    control: { defensiveSwitch: mode },
  })
  const s = sim.state
  sim.step()
  s.phase = 'play'
  s.restart = null
  // Our goal at y = gy; `d` m up the court from it.
  const gy = -s.teams[0].attackDir * COURT.halfLength
  const up = -Math.sign(gy)
  const at = (p: { x: number; y: number }) => ({ x: p.x, y: gy + up * p.y })
  for (const p of s.players) {
    p.vel = { x: 0, y: 0 }
    if (p.team === 1 && p.role !== 'GK') p.pos = at({ x: (p.id % 2 ? 1 : -1) * 9, y: 30 + (p.id % 3) })
  }
  for (const [id, pos] of Object.entries(ours)) sim.player(Number(id)).pos = at(pos)
  for (const [id, pos] of Object.entries(theirs)) sim.player(Number(id)).pos = at(pos)
  Object.assign(s.ball, {
    ownerId: null,
    mode: 'free',
    pos: at(ball),
    vel: { x: vel.x, y: vel.y * up },
    z: 0,
    lastTouchTeam: 1,
    lastTouchId: 7,
    lastKickerId: null,
    intendedReceiverId: null,
    isShot: false,
    ...ballExtra,
  })
  s.possessionTeam = 1
  s.controlledId = controlled
  s.autoSwitchHold = 0
  s.autoSwitchCooldown = 0
  sim.step()
  return s.controlledId
}

describe('switching on a loose ball (nearest and assisted)', () => {
  it('the keeper nearest a loose ball gets it: a ball got away, their stray pass, a clearance', () => {
    // (The user, 2026-12-16: the keeper was never chosen unless the ball rolled straight at him.)
    const ours = { 0: { x: 0, y: 0.8 }, 1: { x: -6, y: 11 }, 2: { x: 7, y: 12 }, 3: { x: 2, y: 16 } }
    const cases: [Record<string, unknown>, string][] = [
      [{}, 'got away'],
      [{ lastKickerId: 7, intendedReceiverId: 8 }, 'their stray pass'],
      [{ lastKickerId: 5, intendedReceiverId: 6 }, 'their keeper clearance'],
    ]
    for (const mode of ['nearest', 'assisted'] as const)
      for (const [extra, what] of cases)
        // Rolling across the area, not at him.
        expect(loose(mode, { x: -3, y: 4 }, { x: 3, y: 0 }, ours, 3, extra), `${mode} ${what}`).toBe(0)
  })

  it("a ball off their man with one of theirs through stays the computer keeper's", () => {
    // (The user, 2026-12-16: a pass of theirs bounced loose, their man ran on to it, and the keeper
    // was suddenly the player's instead of the computer's coming out to save.)
    const ours = { 0: { x: 0, y: 0.8 }, 1: { x: -6, y: 14 }, 2: { x: 7, y: 15 }, 3: { x: 2, y: 18 } }
    for (const mode of ['nearest', 'assisted'] as const)
      for (const [extra, what] of [
        [{}, 'deflected'],
        [{ lastKickerId: 7, intendedReceiverId: 8 }, 'their pass'],
      ] as [Record<string, unknown>, string][]) {
        // Rolling into our area, their 7 two metres behind it.
        const theirs = { 7: { x: -1, y: 9 } }
        const id = loose(mode, { x: -1, y: 7 }, { x: 0.5, y: -3 }, ours, 3, extra, theirs)
        expect(id, `${mode} ${what}`).not.toBe(0)
        // The keeper already in his hands is given back to the computer.
        expect(
          loose(mode, { x: -1, y: 7 }, { x: 0.5, y: -3 }, ours, 0, extra, theirs),
          `${mode} ${what} back`,
        ).not.toBe(0)
      }
  })

  it('their pass one of theirs gets to first is left alone', () => {
    const ours = { 0: { x: 0, y: 0.8 }, 1: { x: -6, y: 11 }, 2: { x: 7, y: 12 }, 3: { x: 2, y: 16 } }
    // (Their 8 stands at (-9, 32), just past where it rolls.)
    for (const mode of ['nearest', 'assisted'] as const)
      expect(
        loose(mode, { x: -6, y: 31 }, { x: -3, y: 0 }, ours, 3, { lastKickerId: 7, intendedReceiverId: 8 }),
      ).toBe(3)
  })

  it('of two of ours near a loose ball, the nearer one gets it', () => {
    for (const mode of ['nearest', 'assisted'] as const) {
      const ours = {
        0: { x: 0, y: 0.5 },
        1: { x: 1, y: 9 },
        2: { x: 4, y: 14 },
        3: { x: -8, y: 20 },
        4: { x: 9, y: 25 },
      }
      expect(loose(mode, { x: 1.5, y: 11 }, { x: 0, y: 0.5 }, ours, 2)).toBe(1)
    }
  })

  it('a ball rolling to our keeper with none of ours in its way gives him; one of ours in its way keeps him', () => {
    const ours = {
      0: { x: 0, y: 0.5 },
      1: { x: 6, y: 8 },
      2: { x: -6, y: 12 },
      3: { x: 8, y: 20 },
      4: { x: -9, y: 25 },
    }
    for (const mode of ['nearest', 'assisted'] as const)
      expect(loose(mode, { x: 0, y: 10 }, { x: 0, y: -6 }, ours, 2)).toBe(0)
    const blocked = { ...ours, 1: { x: 0.4, y: 5 } }
    expect(loose('assisted', { x: 0, y: 10 }, { x: 0, y: -6 }, blocked, 2)).toBe(1)
  })

  it('the manual setting does not switch on a loose ball', () => {
    const ours = {
      0: { x: 0, y: 0.5 },
      1: { x: 6, y: 8 },
      2: { x: -6, y: 12 },
      3: { x: 8, y: 20 },
      4: { x: -9, y: 25 },
    }
    expect(loose('manual', { x: 0, y: 10 }, { x: 0, y: -6 }, ours, 2)).toBe(2)
  })

  it('a pass back to our keeper gives him shortly before the ball is there, not at the kick', () => {
    const sim = new MatchSimulation({ seed: 3, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
    const s = sim.state
    sim.step()
    s.phase = 'play'
    s.restart = null
    const gy = -s.teams[0].attackDir * COURT.halfLength
    const up = -Math.sign(gy)
    const at = (x: number, d: number) => ({ x, y: gy + up * d })
    for (const p of s.players) {
      p.vel = { x: 0, y: 0 }
      if (p.team === 1 && p.role !== 'GK') p.pos = at((p.id % 2 ? 1 : -1) * 9, 30 + (p.id % 3))
    }
    sim.player(0).pos = at(0, 1)
    const c = sim.player(1)
    c.pos = at(0, 14)
    for (const [id, x] of [
      [2, 9],
      [3, -9],
      [4, 6],
    ] as const)
      sim.player(id).pos = at(x, 26)
    Object.assign(s.ball, { ownerId: 1, mode: 'controlled', pos: at(0, 13.6), vel: { x: 0, y: 0 }, z: 0 })
    s.ball.lastTouchTeam = 0
    s.possessionTeam = 0
    s.controlledId = 1
    sim.step([{ type: 'Pass', dir: { x: 0, y: -up }, through: false }])
    for (let i = 0; i < 3 && s.ball.ownerId !== null; i++)
      sim.step([{ type: 'Pass', dir: { x: 0, y: -up }, through: false }])
    expect(s.ball.intendedReceiverId).toBe(0)
    // (Not at the kick: the stick still held from the pass would walk him off his line.)
    expect(s.controlledId).toBe(1)
    let gap = -1
    for (let i = 0; i < 120 && s.ball.ownerId === null; i++) {
      sim.step([{ type: 'Move', dir: { x: 0, y: -up }, sprint: false, sole: false }])
      if (gap < 0 && s.controlledId === 0)
        gap = Math.hypot(s.ball.pos.x - sim.player(0).pos.x, s.ball.pos.y - sim.player(0).pos.y)
    }
    // Given before it gets to him, with time to step to it (and not so early he walks off his line).
    expect(gap).toBeGreaterThan(1.5)
    expect(s.ball.ownerId).toBe(0)
  })
})
