import { describe, expect, it } from 'vitest'
import { emptyRotationStats } from '../../src/ai/team/rotationState'
import { ROTATION_KINDS } from '../../src/ai/team/rotationLibrary'
import { rotationSummary } from '../../src/app/rotationSummary'
import { DICTIONARIES } from '../../src/localization/i18n'

describe('rotation statistics on the full-time screen', () => {
  it('no moves: zeros and an empty list', () => {
    expect(rotationSummary(emptyRotationStats())).toEqual({
      started: 0,
      completed: 0,
      shots: 0,
      goals: 0,
      top: [],
    })
  })

  it('totals over every team move, the four most used listed, individual movements left out', () => {
    const s = emptyRotationStats()
    Object.assign(s.baseEight, { started: 9, completed: 6, shotsAfter: 3, goalsAfter: 1 })
    Object.assign(s.overlap, { started: 2, completed: 1 })
    Object.assign(s.wallPass, { started: 2, completed: 1, shotsAfter: 1, goalsAfter: 1 })
    Object.assign(s.paralela, { started: 4, completed: 2 })
    Object.assign(s.pisada, { started: 1 })
    Object.assign(s.vCut, { started: 50, completed: 40, shotsAfter: 5, goalsAfter: 2 })
    const r = rotationSummary(s)
    expect(r).toMatchObject({ started: 18, completed: 10, shots: 4, goals: 2 })
    expect(r.top.map((m) => m.kind)).toEqual(['baseEight', 'paralela', 'wallPass', 'overlap'])
    expect(r.top[0]).toEqual({ kind: 'baseEight', started: 9, completed: 6, goals: 1 })
  })

  it('every move has a name in both languages', () => {
    for (const k of ROTATION_KINDS)
      for (const d of [DICTIONARIES.en, DICTIONARIES.fi]) expect(d).toHaveProperty([`debug.rotation.${k}`])
  })
})
