import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { createSnapshot, writeSnapshot } from '../../src/simulation/MatchSnapshot'
import { ReplayRecorder } from '../../src/app/Replay'

function recorded(ticks: number, seconds = 2) {
  const sim = new MatchSimulation({
    seed: 3,
    home: TEAM_LIBRARY[0]!,
    away: TEAM_LIBRARY[1]!,
    humanTeam: null,
  })
  const snap = createSnapshot(sim.state)
  const rec = new ReplayRecorder(sim.state, seconds)
  for (let i = 0; i < ticks; i++) {
    sim.step()
    writeSnapshot(sim.state, snap)
    rec.record(snap)
  }
  return { sim, rec }
}

describe('replays', () => {
  it('keep only the last seconds, oldest first', () => {
    const { sim, rec } = recorded(300, 2)
    expect(rec.length).toBe(120)
    expect(rec.at(0).tick).toBe(sim.state.tick - 119)
    expect(rec.at(119).tick).toBe(sim.state.tick)
    expect(rec.indexOfTick(sim.state.tick - 10)).toBe(109)
  })

  it('a clip is frozen, plays at its speed, interpolates and stops at its end', () => {
    const { sim, rec } = recorded(100, 2)
    const clip = rec.clip(10, 69)
    const first = clip.frames[0]!.tick
    for (let i = 0; i < 30; i++) {
      sim.step()
      const s = createSnapshot(sim.state)
      rec.record(s)
    }
    expect(clip.frames[0]!.tick).toBe(first)
    expect(clip.end).toBe(59)
    clip.speed = 0.5
    clip.advance(0.5) // 0.5 s at half speed = 15 ticks
    expect(clip.pos).toBeCloseTo(15)
    clip.seek(20.25)
    const f = clip.frame()
    expect(f.curr.tick - f.prev.tick).toBe(1)
    expect(f.alpha).toBeCloseTo(0.25)
    clip.speed = 1
    clip.advance(10)
    expect(clip.ended).toBe(true)
    clip.playing = false
    clip.seek(0)
    clip.advance(1)
    expect(clip.pos).toBe(0)
  })
})
