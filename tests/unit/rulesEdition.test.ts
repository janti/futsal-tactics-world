import { describe, expect, it } from 'vitest'
import {
  FIFA_FUTSAL_2025_26,
  GAME_DEVIATIONS,
  GAME_RULES,
  OFFICIAL_RULES,
  RULES_EDITIONS,
} from '../../src/rules/RulesEdition'
import { COURT, HANDS, RESTART } from '../../src/simulation/SimulationConfig'
import { OFFICIAL_HALF } from '../../src/simulation/MatchRules'

/** Paths (a.b.c) whose values differ between two plain objects. */
function differences(a: unknown, b: unknown, path = ''): string[] {
  if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)])
    return [...keys].flatMap((k) =>
      differences(
        (a as Record<string, unknown>)[k],
        (b as Record<string, unknown>)[k],
        path ? `${path}.${k}` : k,
      ),
    )
  }
  return a === b ? [] : [path]
}

describe('rules editions', () => {
  it('the game follows the 2025-26 Laws, the edition in force in 2026', () => {
    expect(OFFICIAL_RULES).toBe(FIFA_FUTSAL_2025_26)
    expect(RULES_EDITIONS[0]).toBe(FIFA_FUTSAL_2025_26)
    expect(FIFA_FUTSAL_2025_26.effectiveFrom).toBe('2025-09-05')
  })

  it('the game rules differ from the edition only where a deviation is listed', () => {
    const diff = differences(OFFICIAL_RULES, GAME_RULES).filter((p) => p !== 'id')
    expect(diff.sort()).toEqual(GAME_DEVIATIONS.map((d) => d.path).sort())
  })

  it('the simulation constants come from the game rules (behaviour unchanged)', () => {
    const law1 = GAME_RULES.court
    expect(COURT.goalWidth).toBe(law1.goalWidth)
    expect(COURT.goalHeight).toBe(law1.goalHeight)
    expect(COURT.postSize).toBe(law1.lineWidth)
    expect(COURT.centerCircleRadius).toBe(law1.centreCircleRadius)
    expect(COURT.penaltyAreaRadius).toBe(law1.penaltyAreaRadius)
    expect(COURT.penaltyMark).toBe(law1.penaltyMark)
    expect(COURT.secondPenaltyMark).toBe(law1.secondPenaltyMark)
    expect(COURT.cornerArcRadius).toBe(law1.cornerArcRadius)
    // The court the game uses is an international size.
    expect(COURT.length).toBeGreaterThanOrEqual(law1.lengthRange[0])
    expect(COURT.length).toBeLessThanOrEqual(law1.lengthRange[1])
    expect(COURT.width).toBeGreaterThanOrEqual(law1.widthRange[0])
    expect(COURT.width).toBeLessThanOrEqual(law1.widthRange[1])
    // The values the game played with before the rules module.
    expect([RESTART.opponentDistance, RESTART.kickTimeLimit, HANDS.holdLimit]).toEqual([4, 4, 4])
    expect([COURT.goalWidth, COURT.goalHalfWidth, COURT.goalHeight, COURT.postSize]).toEqual([
      3, 1.5, 2, 0.08,
    ])
    expect(OFFICIAL_HALF).toBe(20 * 60)
  })
})
