import { describe, expect, it } from 'vitest'
import { cuesFor, playEventSounds, setCrowd, stopCrowd } from '../../src/audio/matchSounds'
import type { MatchEvent } from '../../src/simulation/Events'

const sounds = (e: MatchEvent, crowd = true) => cuesFor(e, crowd).map((c) => c.sound)

describe('match sounds', () => {
  it('a shot is louder than a pass, a soft touch is only a touch', () => {
    const kick = (speed: number) => cuesFor({ type: 'BallKicked', tick: 0, playerId: 1, speed }, true)[0]!
    expect(kick(2).sound).toBe('touch')
    expect(kick(10).sound).toBe('kick')
    expect(kick(26).gain).toBeGreaterThan(kick(10).gain)
    expect(kick(40).gain).toBeLessThanOrEqual(1)
  })

  it('a goal: the net, the whistle and the cheer, but no crowd in the Lab', () => {
    const goal: MatchEvent = { type: 'GoalScored', tick: 0, team: 0, scorerId: 1, score: [1, 0] }
    expect(sounds(goal)).toEqual(['net', 'whistleLong', 'cheer'])
    expect(sounds(goal, false)).toEqual(['net', 'whistleLong'])
  })

  it('a save is caught or parried; a foul is whistled; quiet events make no sound', () => {
    expect(sounds({ type: 'Save', tick: 0, playerId: 1, caught: true })[0]).toBe('catch')
    expect(sounds({ type: 'Save', tick: 0, playerId: 1, caught: false }, false)).toEqual(['parry'])
    expect(sounds({ type: 'BallBounced', tick: 0, speed: 1 })).toEqual([])
    expect(sounds({ type: 'PassCompleted', tick: 0, playerId: 1, receiverId: 2 })).toEqual([])
  })

  it("the crowd: a louder roar for the home side, applause for a save, a boo for the visitors' foul, an ooh for a near miss", () => {
    const roar = (team: 0 | 1) =>
      cuesFor({ type: 'GoalScored', tick: 0, team, scorerId: 1, score: [1, 0] }, true).find(
        (c) => c.sound === 'cheer',
      )!
    expect(roar(0).gain).toBeGreaterThan(roar(1).gain)
    expect(sounds({ type: 'Save', tick: 0, playerId: 1, caught: false })).toContain('applause')
    const foul = (team: 0 | 1) =>
      cuesFor(
        { type: 'Foul', tick: 0, offenderId: 1, fouledId: 2, team, spot: { x: 0, y: 0 }, count: 1 },
        true,
      )
    expect(foul(1).find((c) => c.sound === 'boo')!.gain).toBeGreaterThan(
      foul(0).find((c) => c.sound === 'boo')!.gain,
    )
    expect(
      cuesFor(
        { type: 'Foul', tick: 0, offenderId: 1, fouledId: 2, team: 1, spot: { x: 0, y: 0 }, count: 1 },
        false,
      ).map((c) => c.sound),
    ).toEqual(['whistle'])
    const out = (tick: number, last: number) =>
      cuesFor(
        { type: 'BallOut', tick, restart: 'goalClearance', team: 0, spot: { x: 0, y: 20 } },
        true,
        last,
      ).map((c) => c.sound)
    expect(out(100, 40)).toEqual(['ooh'])
    expect(out(400, 40)).toEqual([])
    expect(out(100, -Infinity)).toEqual([])
  })

  it('the post rings a little after the hit (the picture is a tick or two behind) and not too loud', () => {
    const post = cuesFor({ type: 'PostHit', tick: 0, speed: 20 }, false)[0]!
    expect(post.sound).toBe('post')
    expect(post.delay).toBeGreaterThan(0.015)
    expect(post.delay).toBeLessThan(0.06)
    expect(post.gain).toBeLessThan(0.7)
  })

  it('play nothing and do not throw where there is no audio (tests, servers)', () => {
    expect(() => {
      playEventSounds([{ type: 'PostHit', tick: 0, speed: 20 }], true)
      setCrowd(0.8, 0.5)
      stopCrowd()
    }).not.toThrow()
  })
})
