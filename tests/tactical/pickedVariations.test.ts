import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import {
  FORMATION_PATTERNS,
  PATTERN_KINDS,
  patternPicked,
  sanitizePatternChoice,
  sanitizeRotationSettings,
  type PatternKind,
} from '../../src/ai/team/rotationLibrary'
import {
  SET_PIECE_ROUTINES,
  routinesFor,
  sanitizeSetPieces,
  type SetPieceRoutineId,
  type TeamTactics,
} from '../../src/simulation/Tactics'
import { sanitizeTacticSlot } from '../../src/ui/store'
import { TICK_RATE } from '../../src/simulation/SimulationConfig'

/** AI v AI: the pattern kinds team 0 starts and the set-piece routines it plays. */
function play(tactics: Partial<TeamTactics>, seed: number, seconds: number) {
  const sim = new MatchSimulation({
    seed,
    home: TEAM_LIBRARY[0]!,
    away: TEAM_LIBRARY[1]!,
    humanTeam: null,
    tactics: [tactics, {}],
  })
  const s = sim.state
  const patterns = new Set<string>()
  const routines = new Set<SetPieceRoutineId>()
  for (let i = 0; i < TICK_RATE * seconds; i++) {
    sim.step()
    const r = s.rotation[0]
    // (Counted as its kind also when played as drawn, e.g. the pohjakasi from the wing.)
    if (r && (PATTERN_KINDS as readonly string[]).includes(r.countAs)) patterns.add(r.countAs)
    if (s.restart?.team === 0 && s.restart.routine) routines.add(s.restart.routine)
  }
  return { patterns, routines }
}

describe('picked variations: the match AI uses only the picked rotations and set pieces', () => {
  it('only the picked rotations of the formation may start; combinations are not limited', () => {
    const t = { formation: '3-1' as const, patterns: { '3-1': ['threeCircle' as PatternKind] } }
    expect(patternPicked(t, 'threeCircle')).toBe(true)
    expect(patternPicked(t, 'baseEight')).toBe(false)
    expect(patternPicked(t, 'baseEightWing')).toBe(false)
    expect(patternPicked(t, 'wallPass')).toBe(true)
    // Picks of another formation do not limit this one; nothing picked: all.
    expect(patternPicked({ ...t, formation: '4-0' }, 'butterfly')).toBe(true)
    expect(patternPicked({ formation: '3-1' }, 'baseEight')).toBe(true)
    expect(patternPicked({ formation: '3-1', patterns: { '3-1': [] } }, 'baseEight')).toBe(true)
  })

  it('in matches the team plays only the picked rotation; with none picked it varies them', () => {
    const picked = play({ formation: '3-1', patterns: { '3-1': ['baseEightWing'] } }, 3, 240)
    expect([...picked.patterns]).toEqual(['baseEightWing'])
    const all = play({ formation: '3-1' }, 3, 240)
    expect(all.patterns.size).toBeGreaterThan(1)
  })

  it('set pieces: only the picked routines are played (none picked: all)', () => {
    expect(routinesFor({ corner: ['mask'], kickIn: [], freeKick: [] }, 'corner')).toEqual(['mask'])
    expect(routinesFor({ corner: ['mask'], kickIn: [], freeKick: [] }, 'kickIn')).toEqual(
      SET_PIECE_ROUTINES.kickIn,
    )
    expect(routinesFor(undefined, 'freeKick')).toEqual(SET_PIECE_ROUTINES.freeKick)
    // (Two matches, 2026-12-21: one in about six has no routine at all in 300 s. Three since 2026-12-22:
    // with the longer pohjakasi circulation seeds 5 and 6 both had none.)
    const setPieces: TeamTactics['setPieces'] = { corner: ['mask'], kickIn: ['screen'], freeKick: [] }
    const routines = new Set([5, 6, 7].flatMap((seed) => [...play({ setPieces }, seed, 300).routines]))
    expect(routines.size).toBeGreaterThan(0)
    for (const r of routines) expect(['mask', 'screen', 'square', 'backPost']).toContain(r)
  })
})

describe('picked variations: saved tactics', () => {
  it('old set-piece choices (one routine or auto) still load', () => {
    expect(sanitizeSetPieces({ corner: 'mask', kickIn: 'auto', freeKick: 'backPost' })).toEqual({
      corner: ['mask'],
      kickIn: [],
      freeKick: ['backPost'],
    })
    expect(sanitizeSetPieces(undefined)).toEqual({ corner: [], kickIn: [], freeKick: [] })
    expect(sanitizeSetPieces({ corner: ['mask', 'nope', 'triangle'] }).corner).toEqual(['triangle', 'mask'])
    // A match state built from an old choice plays that routine as before.
    expect(routinesFor({ corner: 'mask' } as never, 'corner')).toEqual(['mask'])
  })

  it('an old saved tactic loads with all rotations; picks are kept valid and at most three', () => {
    const old = sanitizeTacticSlot({
      name: 'Old',
      formation: '4-0',
      setPieces: { corner: 'triangle', kickIn: 'auto', freeKick: 'auto' },
      rotation: { preset: null, style: {}, priorities: { baseEight: 'off' } },
    })!
    expect(old.setPieces.corner).toEqual(['triangle'])
    expect(old.rotation.patterns).toBeUndefined()
    expect(old.rotation.priorities.baseEight).toBe('off')
    const all = FORMATION_PATTERNS['3-1']
    expect(sanitizePatternChoice({ '3-1': [...all], '4-0': ['baseEight', 'butterfly'], '2-2': 'x' })).toEqual(
      {
        '3-1': all.slice(0, 3),
        '4-0': ['butterfly'],
      },
    )
    expect(sanitizeRotationSettings({ patterns: { '2-2': ['parallelRotation'] } }).patterns).toEqual({
      '2-2': ['parallelRotation'],
    })
  })
})
