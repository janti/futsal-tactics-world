import { describe, expect, it } from 'vitest'
import { BENCH_ROLES, NATIONAL_QUALITY, TEAM_LIBRARY, teamDisplayName } from '../../src/data/teams'
import { NAME_POOLS, namePoolFor } from '../../src/data/namePools'
import { generatePlayer } from '../../src/data/playerGenerator'
import { applyRosterPlayer, pickBench, pickStartingFive, roleFromPosition } from '../../src/data/localRosters'
import { SeededRandom } from '../../src/core/random/SeededRandom'

describe('team library', () => {
  it('has clubs and men and women national teams, Finland included, with unique ids', () => {
    const ids = TEAM_LIBRARY.map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(TEAM_LIBRARY.filter((t) => t.category === 'men').length).toBeGreaterThanOrEqual(6)
    expect(TEAM_LIBRARY.filter((t) => t.category === 'women').length).toBeGreaterThanOrEqual(5)
    expect(ids).toContain('FIN-M')
    expect(ids).toContain('FIN-W')
    // The first four are the original clubs (saved Quick Match choices keep pointing at them).
    expect(TEAM_LIBRARY.slice(0, 4).every((t) => t.category === 'club')).toBe(true)
    for (const t of TEAM_LIBRARY) if (t.category !== 'club') expect(namePoolFor(t.nation)).toBeDefined()
  })

  it('has the top 30 men and top 30 women by ranking, quality falling with rank within a modest spread', () => {
    for (const category of ['men', 'women'] as const) {
      const teams = TEAM_LIBRARY.filter((t) => t.category === category)
      expect(teams).toHaveLength(30)
      expect(teams.map((t) => t.rank)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1))
      expect(new Set(teams.map((t) => t.nation)).size).toBe(30)
      for (let i = 1; i < teams.length; i++)
        expect(teams[i]!.quality).toBeLessThanOrEqual(teams[i - 1]!.quality)
      const q = teams.map((t) => t.quality)
      expect(Math.max(...q)).toBe(NATIONAL_QUALITY[category].best)
      expect(Math.min(...q)).toBe(NATIONAL_QUALITY[category].last)
      // Top futsal nations all: the best and the 30th differ by 8-14 quality points.
      expect(Math.max(...q) - Math.min(...q)).toBeGreaterThanOrEqual(8)
      expect(Math.max(...q) - Math.min(...q)).toBeLessThanOrEqual(14)
      // Clubs stay below every national team.
      const clubs = TEAM_LIBRARY.filter((t) => t.category === 'club').map((t) => t.quality)
      expect(Math.min(...q)).toBeGreaterThan(Math.max(...clubs))
      for (const t of teams) {
        expect(t.id).toBe(`${t.nation}-${category === 'men' ? 'M' : 'W'}`)
        expect(teamDisplayName(t, 'en')).toBeTruthy()
        expect(teamDisplayName(t, 'fi')).toBeTruthy()
      }
    }
  })

  it('every name pool has enough distinct names', () => {
    for (const pool of Object.values(NAME_POOLS)) {
      expect(new Set(pool.male).size).toBeGreaterThanOrEqual(10)
      expect(new Set(pool.female).size).toBeGreaterThanOrEqual(10)
      expect(new Set(pool.surnames).size).toBeGreaterThanOrEqual(10)
    }
  })

  it('national teams get fictional names from their nation pool; women players are generated as women', () => {
    const rng = new SeededRandom(9)
    const pool = NAME_POOLS.BRA!
    for (let i = 0; i < 20; i++) {
      const p = generatePlayer(rng, i, 'ALA_L', 7, 70, { nation: 'BRA', women: true })
      expect(pool.female).toContain(p.firstName)
      expect(pool.surnames).toContain(p.lastName)
      expect(p.nationality).toBe('BRA')
      expect(p.heightCm).toBeLessThanOrEqual(186)
    }
  })
})

describe('local rosters (format and selection; the files themselves are git-ignored)', () => {
  it('maps source positions to game roles', () => {
    expect(roleFromPosition('GK')).toBe('GK')
    expect(roleFromPosition('DF')).toBe('FIXO')
    expect(roleFromPosition('Winger')).toBe('ALA')
    expect(roleFromPosition('MF')).toBe('ALA')
    expect(roleFromPosition('FW')).toBe('PIVOT')
    expect(roleFromPosition('Pivot')).toBe('PIVOT')
    expect(roleFromPosition('FP')).toBeNull()
  })

  it('picks a starting five by role, filling the rest in list order (a keeper only in goal)', () => {
    const five = pickStartingFive([
      { name: 'Keeper One', position: 'GK' },
      { name: 'Keeper Two', position: 'GK' },
      { name: 'Field A', position: 'FP' },
      { name: 'Pivot P', position: 'FW' },
      { name: 'Field B', position: 'FP' },
      { name: 'Field C', position: 'FP' },
    ])
    expect(five.map((p) => p?.name)).toEqual(['Keeper One', 'Field A', 'Field B', 'Field C', 'Pivot P'])
  })

  it('fills the bench by position: spare keepers only in the keeper slot (before: list order)', () => {
    const rest = [
      { name: 'Keeper Two', position: 'GK' },
      { name: 'Keeper Three', position: 'GK' },
      { name: 'Back', position: 'DF' },
      { name: 'Wide', position: 'MF' },
      { name: 'Front', position: 'FW' },
    ]
    const bench = pickBench(rest, BENCH_ROLES)
    expect(bench[0]?.name).toBe('Keeper Two')
    for (let i = 1; i < bench.length; i++) expect(String(bench[i]?.name)).not.toMatch(/Keeper/)
    expect(bench.filter(Boolean)).toHaveLength(4)
  })

  it('primaryPosition wins over the source position', () => {
    const five = pickStartingFive([
      { name: 'Keeper', position: 'GK' },
      { name: 'Listed Forward', position: 'FW', primaryPosition: 'Fixo' },
      { name: 'Real Pivot', position: 'DF', primaryPosition: 'Pivot' },
    ])
    expect(five[1]?.name).toBe('Listed Forward')
    expect(five[4]?.name).toBe('Real Pivot')
  })

  it('a real name and number replace the generated ones (single names allowed)', () => {
    const p = generatePlayer(new SeededRandom(1), 0, 'GK', 1, 70)
    applyRosterPlayer(p, { name: 'Somebody Real', number: 12 })
    expect([p.firstName, p.lastName, p.shirtNumber]).toEqual(['Somebody', 'Real', 12])
    applyRosterPlayer(p, { name: 'Mononym' })
    expect([p.firstName, p.lastName]).toEqual(['', 'Mononym'])
  })
})
