import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { KEEPER_MIN_CONTRAST, chooseKeeperKits, colorDistance } from '../../src/rendering/keeperKits'

describe('keeper kits', () => {
  it('each keeper shirt stands out from both outfield kits and the other keeper', () => {
    let worst = Infinity
    for (const a of TEAM_LIBRARY)
      for (const b of TEAM_LIBRARY) {
        if (a === b) continue
        const [k0, k1] = chooseKeeperKits([a, b])
        const outfield = [a.primaryColor, a.secondaryColor, b.primaryColor, b.secondaryColor]
        for (const k of [k0, k1]) for (const c of outfield) worst = Math.min(worst, colorDistance(k.shirt, c))
        worst = Math.min(worst, colorDistance(k0.shirt, k1.shirt))
      }
    // (Every pair of teams in the library: 40.6 at the worst, 2026-12-12.)
    expect(worst).toBeGreaterThanOrEqual(KEEPER_MIN_CONTRAST)
  })
})
