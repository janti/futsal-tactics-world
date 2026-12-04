import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { HANDS, TICK_RATE } from '../../src/simulation/SimulationConfig'

/** AI vs AI match in open play; team 1's keeper (id 5) defends the goal at y = +20. */
function openPlay(seed = 21) {
  const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: null })
  for (let i = 0; i < 900 && sim.state.phase !== 'play'; i++) sim.step()
  sim.state.phase = 'play'
  sim.state.restart = null
  return sim
}

/** Roll the ball gently to the keeper (id 5), last touched by `fromId`. */
function rollToKeeper(sim: MatchSimulation, fromId: number) {
  const s = sim.state
  const gk = sim.player(5)
  gk.pos = { x: 0, y: 18.5 }
  gk.vel = { x: 0, y: 0 }
  const from = sim.player(fromId)
  s.ball.ownerId = null
  s.ball.mode = 'free'
  s.ball.inHands = false
  s.ball.pos = { x: 0, y: 15.5 }
  s.ball.z = 0
  s.ball.vel = { x: 0, y: 5 }
  s.ball.lastTouchId = from.id
  s.ball.lastTouchTeam = from.team
  s.ball.lastKickerId = from.id // a deliberate kick (pass or shot)
  s.ball.intendedReceiverId = from.team === 1 ? 5 : null
  for (let i = 0; i < 90 && s.ball.ownerId !== 5; i++) sim.step()
  expect(s.ball.ownerId).toBe(5)
}

describe('goalkeeper hands and feet', () => {
  it('an opponent shot/ball gathered in the own penalty area is held in the hands', () => {
    const sim = openPlay()
    rollToKeeper(sim, 4) // last touched by an opponent (team 0 pivot)
    expect(sim.state.ball.inHands).toBe(true)
    expect(sim.state.ball.z).toBeCloseTo(HANDS.height)
  })

  it('opponents cannot win a ball held in the hands', () => {
    const sim = openPlay()
    rollToKeeper(sim, 4)
    const s = sim.state
    const gk = sim.player(5)
    const attacker = sim.player(4)
    for (let i = 0; i < TICK_RATE * 0.8; i++) {
      // The attacker stands right on the ball and tries to tackle.
      attacker.pos = { x: s.ball.pos.x, y: s.ball.pos.y - 0.3 }
      attacker.touchCooldown = 0
      attacker.tackleCooldown = 0
      sim.tackle(attacker)
      sim.step()
      if (s.ball.ownerId !== gk.id) break
    }
    // Still the keeper's (or already distributed by the keeper), never the attacker's.
    expect(s.ball.ownerId === gk.id || s.ball.lastTouchId === gk.id).toBe(true)
    expect(s.ball.lastTouchTeam).toBe(1)
  })

  it('a back pass from a teammate is played with the feet and can be challenged like an outfield player', () => {
    const sim = openPlay()
    rollToKeeper(sim, 6) // own fixo passes back
    const s = sim.state
    expect(s.ball.inHands).toBe(false)
    expect(s.ball.z).toBe(0)
    // A pressing opponent on the ball can win it.
    const gk = sim.player(5)
    const attacker = sim.player(4)
    attacker.profile.attributes.tackling = 99
    let won = false
    for (let i = 0; i < TICK_RATE * 2 && !won; i++) {
      if (s.ball.ownerId !== gk.id) break
      attacker.pos = { x: s.ball.pos.x, y: s.ball.pos.y - 0.25 }
      attacker.touchCooldown = 0
      sim.step()
      won = s.ball.lastTouchTeam === 0
    }
    expect(won).toBe(true)
  })

  it('outside the penalty area the keeper never uses the hands', () => {
    const sim = openPlay()
    const s = sim.state
    const gk = sim.player(5)
    gk.pos = { x: 0, y: 11 }
    gk.touchCooldown = 0
    for (const o of s.players) if (o.id !== 5 && o.role !== 'GK') o.pos = { x: o.id % 2 ? 9 : -9, y: 0 }
    s.ball.ownerId = null
    s.ball.mode = 'free'
    s.ball.pos = { x: 0, y: 10.5 }
    s.ball.vel = { x: 0, y: 1 }
    s.ball.lastTouchTeam = 0
    s.ball.lastTouchId = 4
    for (let i = 0; i < 90 && s.ball.ownerId !== 5; i++) {
      gk.pos = { x: 0, y: 11 }
      sim.step()
    }
    expect(s.ball.ownerId).toBe(5)
    expect(s.ball.inHands).toBe(false)
  })

  it('distribution from the hands releases the ball to a teammate', () => {
    const sim = openPlay()
    rollToKeeper(sim, 4)
    const s = sim.state
    let passed = false
    for (let i = 0; i < TICK_RATE * 3 && !passed; i++) {
      sim.step()
      passed = sim.drainEvents().some((e) => e.type === 'PassStarted' && e.playerId === 5)
    }
    expect(passed).toBe(true)
    expect(s.ball.inHands).toBe(false)
  })
})

describe('a ball in the keeper hands faces the court; no goal straight from a throw', () => {
  /** Run until the ball is dead (goal, restart) or `ticks` pass. */
  const untilDead = (sim: MatchSimulation, ticks = 120) => {
    for (let i = 0; i < ticks && sim.state.phase === 'play'; i++) sim.step()
  }

  it('a keeper facing his own goal turns to the court as he gathers the ball', () => {
    const sim = openPlay()
    const s = sim.state
    const gk = sim.player(5)
    // A ball dropping to him from behind (off his own post, say): he faces his goal as it arrives.
    gk.pos = { x: 0, y: 17 }
    gk.vel = { x: 0, y: 0 }
    s.ball.ownerId = null
    s.ball.mode = 'free'
    s.ball.pos = { x: 0, y: 19 }
    s.ball.z = 0
    s.ball.vel = { x: 0, y: -3 }
    s.ball.lastTouchId = 4
    s.ball.lastTouchTeam = 0
    s.ball.lastKickerId = 4
    for (let i = 0; i < 60 && s.ball.ownerId !== 5; i++) {
      gk.facing = Math.PI / 2
      gk.faceTarget = null
      sim.step()
    }
    expect(s.ball.ownerId).toBe(5)
    expect(s.ball.inHands).toBe(true)
    expect(gk.facing).toBeCloseTo(-Math.PI / 2)
  })

  it('thrown straight into his own goal: no goal, a corner to the opponents', () => {
    const sim = openPlay()
    rollToKeeper(sim, 4)
    const s = sim.state
    const score = [...s.score]
    sim.throwBall(sim.player(5), { x: 0.25, y: 1 }, 0.35)
    expect(s.ball.thrownBy).toBe(5)
    untilDead(sim)
    expect(s.score).toEqual(score)
    expect(s.restart?.type).toBe('corner')
    expect(s.restart?.team).toBe(0)
  })

  it("thrown straight into the opponents' goal: no goal, a goal clearance to them", () => {
    const sim = openPlay()
    const s = sim.state
    const gk = sim.player(5)
    gk.pos = { x: 0, y: -16 }
    sim.player(0).pos = { x: 9, y: -12 } // their keeper out of the way
    s.ball.ownerId = 5
    s.ball.mode = 'controlled'
    s.ball.inHands = true
    s.ball.pos = { x: 0, y: -16.4 }
    const score = [...s.score]
    sim.throwBall(gk, { x: 0, y: -1 }, 0.3) // bowled along the floor
    untilDead(sim)
    expect(s.score).toEqual(score)
    expect(s.restart?.type).toBe('goalClearance')
    expect(s.restart?.team).toBe(0)
  })

  it('touched by anybody else on the way, it counts', () => {
    const sim = openPlay()
    rollToKeeper(sim, 4)
    const s = sim.state
    sim.throwBall(sim.player(5), { x: 0.25, y: 1 }, 0.35)
    for (const p of s.players) if (p.id !== 5) p.pos = { x: -9, y: 0 } // nobody near
    s.ball.lastTouchId = 6 // a teammate's touch on the way
    s.ball.lastTouchTeam = 1
    untilDead(sim)
    expect(s.phase).toBe('goal')
    expect(s.score[0]).toBe(1)
  })

  it('a human keeper on the ball near his goal: a direction held back at it is not carried out', () => {
    // Control has just switched to him from a defender running back towards his own goal.
    for (const kind of ['shoot', 'pass', 'move'] as const) {
      const sim = new MatchSimulation({
        seed: 21,
        home: TEAM_LIBRARY[0]!,
        away: TEAM_LIBRARY[1]!,
        humanTeam: 1,
      })
      for (let i = 0; i < 900 && sim.state.phase !== 'play'; i++) sim.step()
      sim.state.phase = 'play'
      sim.state.restart = null
      rollToKeeper(sim, 6) // a team-mate's kick: at his feet
      const s = sim.state
      expect(s.ball.inHands).toBe(false)
      expect(s.controlledId).toBe(5)
      const back = { x: 0.1, y: 1 } // towards his own goal at y = +20
      const move = { type: 'Move' as const, dir: back, sprint: false, sole: false }
      if (kind === 'shoot') sim.step([move, { type: 'Shoot', dir: back, power: 1 }])
      if (kind === 'pass') sim.step([move, { type: 'Pass', dir: back, through: false }])
      const y0 = sim.player(5).pos.y
      for (let i = 0; i < TICK_RATE * 1.5 && s.phase === 'play'; i++) sim.step([move])
      expect(s.score[0], kind).toBe(0)
      if (kind === 'move') expect(sim.player(5).pos.y, kind).toBeLessThan(y0 + 0.2)
      else expect(s.ball.lastTouchId === 5 ? s.ball.pos.y : 0, kind).toBeLessThan(18)
    }
  })
})
