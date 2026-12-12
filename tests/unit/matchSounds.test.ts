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
      setCrowd(0.8)
      stopCrowd()
    }).not.toThrow()
  })
})
