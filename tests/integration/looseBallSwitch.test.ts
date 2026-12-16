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
  it('the keeper is never given on a loose ball: a ball got away, their stray pass, a clearance', () => {
    // (The user, 2026-12-16: only our pass to him and his restarts give the keeper; before this, the
    // keeper nearest a loose ball was given, and a deflection with their man through made him the
    // player's instead of the computer's saving.)
    const ours = { 0: { x: 0, y: 0.8 }, 1: { x: -6, y: 11 }, 2: { x: 7, y: 12 }, 3: { x: 2, y: 16 } }
    const cases: [Record<string, unknown>, string][] = [
      [{}, 'got away'],
      [{ lastKickerId: 7, intendedReceiverId: 8 }, 'their stray pass'],
      [{ lastKickerId: 5, intendedReceiverId: 6 }, 'their keeper clearance'],
    ]
    for (const mode of ['nearest', 'assisted'] as const)
      for (const [extra, what] of cases) {
        expect(loose(mode, { x: -3, y: 4 }, { x: 3, y: 0 }, ours, 3, extra), `${mode} ${what}`).not.toBe(0)
        // Rolling straight at him with none of ours in the way: still the computer's.
        expect(
          loose(mode, { x: 0, y: 10 }, { x: 0, y: -6 }, ours, 3, extra),
          `${mode} ${what} at him`,
        ).not.toBe(0)
      }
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

  it('their through ball in behind that our keeper gets to first outside his area gives him to sweep', () => {
    // (The user, 2026-12-16: the keeper comes out of his area to cut out a ball played in behind, and the
    // player takes him for it, `KEEPER_SWEEP`.)
    const ours = {
      0: { x: 0, y: 0.8 },
      1: { x: -7, y: 22 },
      2: { x: 7, y: 24 },
      3: { x: 2, y: 26 },
      4: { x: -9, y: 25 },
    }
    const through = { lastKickerId: 7, intendedReceiverId: 8 }
    for (const mode of ['nearest', 'assisted'] as const)
      expect(loose(mode, { x: 1, y: 14 }, { x: 0, y: -6 }, ours, 2, through), mode).toBe(0)
    // Their man close behind it: the keeper waits for it (the computer's).
    expect(
      loose('assisted', { x: 1, y: 14 }, { x: 0, y: -6 }, ours, 2, through, { 8: { x: 1, y: 13 } }),
    ).not.toBe(0)
    // Rolling away from goal, or ours played it: no sweep.
    expect(loose('assisted', { x: 1, y: 14 }, { x: 0, y: 6 }, ours, 2, through)).not.toBe(0)
    expect(
      loose('assisted', { x: 1, y: 14 }, { x: 0, y: -6 }, ours, 2, { lastTouchTeam: 0, lastTouchId: 2 }),
    ).not.toBe(0)
    // The manual setting leaves control where it is.
    expect(loose('manual', { x: 1, y: 14 }, { x: 0, y: -6 }, ours, 2, through)).toBe(2)
  })

  it('the computer keeper comes out of his area to cut out their through ball', () => {
    const sim = new MatchSimulation({
      seed: 3,
      home: TEAM_LIBRARY[0]!,
      away: TEAM_LIBRARY[1]!,
      humanTeam: null,
    })
    const s = sim.state
    sim.step()
    s.phase = 'play'
    s.restart = null
    const gy = -s.teams[0].attackDir * COURT.halfLength
    const up = -Math.sign(gy)
    const at = (x: number, d: number) => ({ x, y: gy + up * d })
    for (const p of s.players) {
      p.vel = { x: 0, y: 0 }
      if (p.team === 1 && p.role !== 'GK') p.pos = at((p.id % 2 ? 1 : -1) * 6, 24 + (p.id % 3))
      if (p.team === 0 && p.role !== 'GK') p.pos = at((p.id % 2 ? 1 : -1) * 8, 22 + (p.id % 3))
    }
    sim.player(0).pos = at(0, 0.8)
    Object.assign(s.ball, {
      ownerId: null,
      mode: 'free',
      pos: at(1, 15),
      vel: { x: 0, y: -6 * up },
      z: 0,
      lastTouchTeam: 1,
      lastTouchId: 7,
      lastKickerId: 7,
      intendedReceiverId: 8,
      isShot: false,
    })
    s.possessionTeam = 1
    let got: number | null = null
    for (let i = 0; i < 180 && got === null; i++) {
      sim.step()
      got = s.ball.ownerId
    }
    expect(got).toBe(0)
    // Met outside his area, not waited for on his line.
    expect(Math.abs(s.ball.pos.y - gy)).toBeGreaterThan(COURT.penaltyAreaRadius)
  })

  it('a hard chipped or through ball back to our keeper goes along the floor to his feet', () => {
    // (The user, 2026-12-16: hard ones flew over him or were led past him towards the goal.)
    for (const kind of ['chip', 'through', 'plain'] as const)
      for (const [from, x] of [
        [8, 0],
        [8, 3],
        [14, 3],
      ] as const) {
        const sim = new MatchSimulation({
          seed: 3,
          home: TEAM_LIBRARY[0]!,
          away: TEAM_LIBRARY[1]!,
          humanTeam: 0,
        })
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
        sim.player(1).pos = at(x, from)
        sim.player(2).pos = at(9, 26)
        sim.player(3).pos = at(-9, 26)
        sim.player(4).pos = at(6, 26)
        Object.assign(s.ball, {
          ownerId: 1,
          mode: 'controlled',
          pos: at(x, from - 0.4),
          vel: { x: 0, y: 0 },
          z: 0,
        })
        s.ball.lastTouchTeam = 0
        s.possessionTeam = 0
        s.controlledId = 1
        const dir = { x: -x / from, y: -up }
        for (let i = 0; i < 4 && s.ball.ownerId !== null; i++)
          sim.step([{ type: 'Pass', dir, through: kind === 'through', power: 1, chip: kind === 'chip' }])
        let zMax = 0
        for (let i = 0; i < 240 && s.ball.ownerId === null && s.phase === 'play'; i++) {
          sim.step()
          zMax = Math.max(zMax, s.ball.z)
        }
        expect(s.ball.ownerId, `${kind} from ${from} m, ${x} m wide`).toBe(0)
        expect(zMax, `${kind} from ${from} m`).toBeLessThan(0.3)
      }
  })

  it('a hard pass back to our keeper with the stick still held towards the goal is kept, not let in', () => {
    // (The user's video, 2026-12-16: the stick held from the pass walked the just-given keeper, or the
    // ball he had just got, into his own net; it is ignored until let go, `KEEPER_STALE_STICK`.)
    for (const hold of ['pass', 'goal'] as const)
      for (const [from, x] of [
        [12, 0],
        [10, -6],
        [8, -5],
      ] as const) {
        const sim = new MatchSimulation({
          seed: 3,
          home: TEAM_LIBRARY[0]!,
          away: TEAM_LIBRARY[1]!,
          humanTeam: 0,
        })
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
        sim.player(0).pos = at(0, 0.8)
        sim.player(1).pos = at(x, from)
        sim.player(2).pos = at(9, 26)
        sim.player(3).pos = at(-9, 26)
        sim.player(4).pos = at(6, 26)
        const l = Math.hypot(x, from)
        const dir = { x: -x / l, y: (-up * from) / l }
        Object.assign(s.ball, {
          ownerId: 1,
          mode: 'controlled',
          pos: { x: sim.player(1).pos.x + dir.x * 0.4, y: sim.player(1).pos.y + dir.y * 0.4 },
          vel: { x: 0, y: 0 },
          z: 0,
        })
        s.ball.lastTouchTeam = 0
        s.possessionTeam = 0
        s.controlledId = 1
        for (let i = 0; i < 4 && s.ball.ownerId !== null; i++)
          sim.step([{ type: 'Pass', dir, through: false, power: 1 }])
        const stick = hold === 'pass' ? dir : { x: 0, y: -up }
        for (let i = 0; i < 150 && s.phase === 'play'; i++)
          sim.step([{ type: 'Move', dir: stick, sprint: false, sole: false }])
        expect(s.score, `${hold} from ${from} m, ${x} m wide`).toEqual([0, 0])
        expect(s.ball.ownerId, `${hold} from ${from} m, ${x} m wide`).toBe(0)
      }
  })

  it("our keeper's first touch takes the pace off a hard pass back: it stays at his feet", () => {
    // (The user, 2026-12-16, seen in the running game: the keeper's feet did not cushion a team-mate's
    // ball, so with the X1 free ball it rolled on 12-15 m/s "his" past him into the net.)
    for (const [px, py] of [
      [-5, -11],
      [5, -11],
      [0, -9],
    ] as const) {
      const sim = new MatchSimulation({
        seed: 3,
        home: TEAM_LIBRARY[0]!,
        away: TEAM_LIBRARY[1]!,
        humanTeam: 0,
      })
      const s = sim.state
      for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
      sim.step([{ type: 'Pass', dir: { x: 1, y: 0 }, through: false }])
      for (let i = 0; i < 20; i++) sim.step()
      const gk = s.players.find((p) => p.team === 0 && p.role === 'GK')!
      const me = s.players.find((p) => p.team === 0 && p.role !== 'GK' && !p.offCourt)!
      for (const p of s.players) {
        p.vel = { x: 0, y: 0 }
        if (p.team === 1 && p.role !== 'GK') p.pos = { x: (p.id % 2 ? 1 : -1) * 8, y: 8 + (p.id % 3) }
        else if (p.team === 0 && p.role !== 'GK' && p !== me) p.pos = { x: (p.id % 2 ? 1 : -1) * 9, y: 2 }
      }
      gk.pos = { x: 0, y: -19 }
      me.pos = { x: px, y: py }
      Object.assign(s.ball, {
        ownerId: me.id,
        mode: 'controlled',
        pos: { x: px, y: py - 0.4 },
        vel: { x: 0, y: 0 },
        z: 0,
        lastTouchTeam: 0,
        lastTouchId: me.id,
        isShot: false,
        intendedReceiverId: null,
        keeperRetouchId: null,
      })
      s.possessionTeam = 0
      s.controlledId = me.id
      s.restart = null
      s.phase = 'play'
      const l = Math.hypot(px, 19 + py)
      const dir = { x: -px / l, y: (-19 - py) / l }
      for (let i = 0; i < 4 && s.ball.ownerId === me.id; i++)
        sim.step([{ type: 'Pass', dir, through: false, power: 1 }])
      let rel = 0
      let got = false
      for (let i = 0; i < 120 && s.phase === 'play'; i++) {
        sim.step([])
        if (s.ball.ownerId === gk.id) {
          got = true
          rel = Math.max(rel, Math.hypot(s.ball.vel.x - gk.vel.x, s.ball.vel.y - gk.vel.y))
        }
      }
      expect(got, `from ${px},${py}`).toBe(true)
      expect(rel, `from ${px},${py}`).toBeLessThan(2.5)
      expect(s.score).toEqual([0, 0])
    }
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

/**
 * Our outfield man (id 1) at `from` with the ball and our keeper (id 0) on his line, everyone else
 * far off; `ban` puts the keeper under the second-possession rule (he released it in his half and no
 * opponent has touched it since). Plays a hard assisted pass at him and steps on.
 */
function passBack(ban: boolean, from: { x: number; y: number }, stick: 'none' | 'pass') {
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
  sim.player(0).pos = at(0, 1.2)
  sim.player(1).pos = at(from.x, from.y)
  sim.player(2).pos = at(9, 26)
  sim.player(3).pos = at(-9, 26)
  sim.player(4).pos = at(6, 26)
  const l = Math.hypot(from.x, from.y)
  const dir = { x: -from.x / l, y: (-up * from.y) / l }
  Object.assign(s.ball, {
    ownerId: 1,
    mode: 'controlled',
    pos: { x: sim.player(1).pos.x + dir.x * 0.4, y: sim.player(1).pos.y + dir.y * 0.4 },
    vel: { x: 0, y: 0 },
    z: 0,
    lastTouchTeam: 0,
    lastTouchId: 1,
    keeperRetouchId: ban ? 0 : null,
  })
  s.possessionTeam = 0
  s.controlledId = 1
  sim.drainEvents()
  for (let i = 0; i < 4 && s.ball.ownerId !== null; i++)
    sim.step([{ type: 'Pass', dir, through: false, power: 1 }])
  const events: string[] = []
  for (let i = 0; i < 150 && s.phase === 'play' && s.ball.ownerId !== 0; i++) {
    sim.step(stick === 'pass' ? [{ type: 'Move', dir, sprint: false, sole: false }] : [])
    for (const e of sim.drainEvents()) events.push(e.type)
  }
  return { sim, s, events }
}

describe('the second-possession rule on a pass back (Law 12; the player has to know it)', () => {
  it('a keeper under the rule who plays our pass back gives them an indirect free kick, never a goal', () => {
    for (const from of [
      { x: 0, y: 12 },
      { x: -6, y: 12 },
      { x: -4, y: 10 },
    ])
      for (const stick of ['none', 'pass'] as const) {
        const { s, events } = passBack(true, from, stick)
        const what = `from ${from.x},${from.y}, stick ${stick}`
        expect(events, what).toContain('KeeperBackPass')
        expect(s.score, what).toEqual([0, 0])
        const r = s.restart as { type: string; team: number; direct?: boolean } | null
        expect(r?.type, what).toBe('freeKick')
        expect(r?.team, what).toBe(1)
        expect(r?.direct ?? false, what).toBe(false)
      }
  })

  it('without the rule (an opponent touched it, or he has not played it) the same pass is simply his', () => {
    for (const from of [
      { x: 0, y: 12 },
      { x: -6, y: 12 },
    ]) {
      const { s, events } = passBack(false, from, 'none')
      expect(events).not.toContain('KeeperBackPass')
      expect(s.ball.ownerId).toBe(0)
      expect(s.phase).toBe('play')
    }
  })

  it('his own release in his half sets the rule; an opponent touching the ball lifts it', () => {
    const { sim, s } = passBack(false, { x: 0, y: 12 }, 'none')
    expect(s.ball.ownerId).toBe(0)
    // He passes it out in his half: the rule is on.
    sim.pass(sim.player(0), { x: 1, y: 0 }, false, sim.player(1))
    expect(s.ball.keeperRetouchId).toBe(0)
    // One of theirs touches it: off again.
    for (let i = 0; i < 60 && s.ball.ownerId === null; i++) sim.step()
    const them = s.players.find((p) => p.team === 1 && p.role !== 'GK')!
    them.pos = { ...s.ball.pos }
    s.ball.vel = { x: 0, y: 0 }
    s.ball.ownerId = null
    s.ball.mode = 'free'
    for (let i = 0; i < 30 && s.ball.lastTouchTeam !== 1; i++) sim.step()
    expect(s.ball.lastTouchTeam).toBe(1)
    expect(s.ball.keeperRetouchId).toBe(null)
  })
})
