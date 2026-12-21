import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import type { Command } from '../../src/simulation/Commands'

/** Faults seen in the user's video of 2026-12-21 (Finland v Sweden). */
const team = (name: string, other: number) =>
  TEAM_LIBRARY.find((t) => t.name === name) ?? TEAM_LIBRARY[other]!

function openPlay(seed: number) {
  const sim = new MatchSimulation({
    seed,
    home: team('Finland', 0),
    away: team('Sweden', 1),
    humanTeam: 0,
  })
  const s = sim.state
  for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
  s.phase = 'play'
  s.restart = null
  s.ball.ownerId = null
  s.ball.mode = 'free'
  s.ball.inHands = false
  s.ball.z = 0
  s.ball.kickTime = s.time
  for (const p of s.players) p.vel = { x: 0, y: 0 }
  return { sim, s, dir: s.teams[0].attackDir }
}

/** The human pivot meets a pass 9-11 m out, the fixo 2 m off him, and takes it round at once. */
function quickTurn(seed: number, side: number, x0: number) {
  const { sim, s, dir } = openPlay(seed)
  for (const p of s.players)
    if (p.role !== 'GK') p.pos = p.team === 0 ? { x: -8, y: -dir * 3 } : { x: 7, y: dir * 3 }
  const piv = sim.player(4)
  const fixo = sim.player(6)
  piv.pos = { x: x0, y: dir * 11 }
  fixo.pos = { x: x0 * 0.8, y: dir * 13 }
  piv.facing = fixo.facing = (-dir * Math.PI) / 2
  const b = s.ball
  b.pos = { x: x0 + 2, y: dir * 3 }
  b.vel = { x: -2.2, y: dir * 8 }
  b.lastTouchId = 1
  b.lastTouchTeam = 0
  b.intendedReceiverId = 4
  s.possessionTeam = 0
  ;(sim as unknown as { setControlled(id: number): void }).setControlled(4)
  const gap = (q: { pos: { x: number; y: number } }) => Math.hypot(q.pos.x - piv.pos.x, q.pos.y - piv.pos.y)
  const toGoal = (q: { pos: { x: number; y: number } }) => Math.hypot(q.pos.x, q.pos.y - dir * 20)
  let got = -1
  let arrival = -1
  let close = 0
  let level = 0
  for (let i = 0; i < 260; i++) {
    let c: Command
    if (got < 0)
      c = {
        type: 'Move',
        dir: gap(b) < 1.6 ? { x: side, y: 0 } : { x: 0, y: -dir * 0.6 },
        sprint: false,
        sole: false,
      }
    else if (i - got < 12) c = { type: 'Move', dir: { x: side, y: 0 }, sprint: false, sole: false }
    else c = { type: 'Move', dir: { x: side * 0.35, y: dir }, sprint: true, sole: false }
    sim.step([c])
    if (got < 0 && b.ownerId === 4) got = i
    if (got < 0) continue
    if (b.ownerId === 4 && gap(fixo) < 1.6) {
      if (arrival < 0) arrival = Math.hypot(fixo.vel.x, fixo.vel.y)
      close++
      if (toGoal(fixo) > toGoal(piv) - 0.2) level++
    }
    if (s.phase !== 'play') return { end: 'out', arrival, close, level }
    if (b.ownerId !== 4 && b.ownerId !== null) return { end: 'lost', arrival, close, level }
    const beaten = s.players.every((q) => q.team === 0 || q.role === 'GK' || toGoal(q) > toGoal(piv) + 0.3)
    if (beaten && toGoal(piv) < 9 && gap(b) < 1.5) return { end: 'through', arrival, close, level }
  }
  return { end: 'held', arrival, close, level }
}

/** A firm ball back from their fixo to the keeper out of his area, past him to his side. */
function backPass(seed: number) {
  const { sim, s, dir } = openPlay(seed)
  const theirs = s.players.filter((p) => p.team === 1 && p.role !== 'GK')
  const ours = s.players.filter((p) => p.team === 0 && p.role !== 'GK')
  const gk = s.players.find((p) => p.team === 1 && p.role === 'GK')!
  const put = (q: { pos: { x: number; y: number } }, x: number, out: number) => {
    q.pos = { x, y: dir * (20 - out) }
  }
  put(gk, -2.2, 8 + (seed % 3))
  const spots = [
    [-4, 12.8],
    [-3, 21.5],
    [5, 24],
    [-7, 23],
  ] as const
  theirs.forEach((p, i) => put(p, spots[i]![0], spots[i]![1]))
  const marks = [
    [-1.8, 19.5],
    [-6, 20],
    [5, 25],
    [-3, 28],
  ] as const
  ours.forEach((p, i) => put(p, marks[i]![0], marks[i]![1]))
  const pace = 5 + (seed % 6)
  const to = { x: 1.6 + ((seed % 5) - 2) * 0.32, y: 4 }
  const l = Math.hypot(to.x, to.y)
  s.ball.pos = { x: -3.6, y: dir * 7.8 }
  s.ball.vel = { x: (to.x / l) * pace, y: ((dir * to.y) / l) * pace }
  s.ball.lastTouchId = theirs[0]!.id
  s.ball.lastTouchTeam = 1
  s.ball.intendedReceiverId = gk.id
  s.possessionTeam = 1
  ;(sim as unknown as { setControlled(id: number): void }).setControlled(ours[0]!.id)
  for (let i = 0; i < 180; i++) {
    sim.step([{ type: 'Move', dir: { x: 0, y: 0 }, sprint: false, sole: false }])
    if (s.ball.ownerId === gk.id) return 'taken'
    if (s.phase !== 'play') return 'over the line'
  }
  return 'loose'
}

describe("faults in the user's video of 2026-12-21", () => {
  it('the fixo brakes and stays goal-side of a pivot who turns with his first touch', () => {
    const ends: Record<string, number> = {}
    let arrival = 0
    let n = 0
    let close = 0
    let level = 0
    for (const x0 of [-3, 0, 3])
      for (const side of [-1, 1])
        for (let seed = 1; seed <= 8; seed++) {
          const r = quickTurn(seed, side, x0)
          ends[r.end] = (ends[r.end] ?? 0) + 1
          if (r.arrival >= 0) {
            arrival += r.arrival
            n++
          }
          close += r.close
          level += r.level
        }
    // (Before: 5.2 m/s, level or beaten 47 % of the time, through 14 of 48; now 3.4, 19 % and 9.)
    expect(arrival / n).toBeLessThan(4.2)
    expect(level / close).toBeLessThan(0.3)
    expect(ends['through'] ?? 0).toBeLessThanOrEqual(12)
    // (A quick turn still beats him now and then.)
    expect(ends['through'] ?? 0).toBeGreaterThanOrEqual(2)
  }, 60000)

  it('the keeper takes a firm ball back to him, out of his area too', () => {
    const ends: Record<string, number> = {}
    for (let seed = 1; seed <= 60; seed++) {
      const r = backPass(seed)
      ends[r] = (ends[r] ?? 0) + 1
    }
    expect(ends['over the line'] ?? 0).toBe(0)
  }, 60000)
})

/** The human pivot runs through, two beaten defenders beside him on the same side. */
function beatenPair(seed: number) {
  const sim = new MatchSimulation({ seed, home: team('Finland', 0), away: team('Sweden', 1), humanTeam: 0 })
  const s = sim.state
  for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
  s.phase = 'play'
  s.restart = null
  const dir = s.teams[0].attackDir
  const mine = s.players.filter((p) => p.team === 0 && p.role !== 'GK'),
    opp = s.players.filter((p) => p.team === 1 && p.role !== 'GK')
  const h = mine[3]!
  const y0 = -dir * 2
  const side = seed % 2 ? 1 : -1
  mine.slice(0, 3).forEach((p, i) => {
    p.pos = { x: (i - 1) * 6, y: y0 - dir * (5 + i) }
  })
  opp.forEach((p, i) => {
    p.pos =
      i < 2
        ? { x: side * (2 + i * 0.9), y: y0 - dir * (0.3 + i * 0.8) }
        : { x: i === 2 ? -6 : 6, y: y0 - dir * 5 }
    p.vel = { x: 0, y: dir * 3 }
  })
  h.pos = { x: 0, y: y0 }
  h.vel = { x: 0, y: dir * 4 }
  h.facing = (dir * Math.PI) / 2
  const b = s.ball
  b.ownerId = h.id
  b.mode = 'controlled'
  b.inHands = false
  b.z = 0
  b.pos = { x: 0, y: y0 + dir * 0.4 }
  b.vel = { x: 0, y: dir * 5 }
  s.possessionTeam = 0
  ;(sim as unknown as { setControlled(id: number): void }).setControlled(h.id)
  let glued = 0,
    n = 0
  for (let i = 0; i < 150; i++) {
    sim.step([{ type: 'Move', dir: { x: 0, y: dir }, sprint: true, sole: false }])
    if (s.phase !== 'play') break
    if (b.ownerId !== h.id || h.pos.y * dir > 15) break
    if (i < 20) continue
    n++
    const near = [...opp].sort(
      (x, y) =>
        Math.hypot(x.pos.x - h.pos.x, x.pos.y - h.pos.y) - Math.hypot(y.pos.x - h.pos.x, y.pos.y - h.pos.y),
    )
    const [p, q] = near as [typeof h, typeof h]
    if (Math.hypot(p.pos.x - q.pos.x, p.pos.y - q.pos.y) < 1.3) glued++
  }
  return { n, glued }
}

it('two beaten defenders do not run shoulder to shoulder to the same spot', () => {
  let n = 0,
    glued = 0
  for (let i = 1; i <= 40; i++) {
    const r = beatenPair(i)
    n += r.n
    glued += r.glued
  }
  // (Before: 0.93 of the time.)
  expect(glued / n).toBeLessThan(0.5)
}, 60000)

it("the computer's men do not run along with their own carrier", () => {
  let spells = 0
  for (let seed = 1; seed <= 12; seed++) {
    const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: null })
    const s = sim.state
    let since = 0
    for (let i = 0; i < 60 * 150; i++) {
      sim.step()
      const o = s.phase === 'play' && s.ball.ownerId !== null ? s.players[s.ball.ownerId]! : null
      const mate =
        o &&
        o.role !== 'GK' &&
        s.players.some(
          (p) =>
            p.team === o.team &&
            p.id !== o.id &&
            p.role !== 'GK' &&
            !p.offCourt &&
            Math.hypot(p.pos.x - o.pos.x, p.pos.y - o.pos.y) < 2,
        )
      since = mate ? since + 1 : 0
      if (since === 45) spells++
    }
  }
  // (Spells of 0.75 s within 2 m of him in 30 minutes; before: 26.)
  expect(spells).toBeLessThanOrEqual(15)
}, 120000)
