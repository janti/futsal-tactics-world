import { describe, expect, it } from 'vitest'
import { situationPlans } from '../../src/ai/team/customRotations'
import { startLabSituation } from '../../src/ai/team/rotations'
import { TEAM_LIBRARY } from '../../src/data/teams'
import {
  ROTATION_TEMPLATES,
  drawingAttempt,
  routineAttempt,
  routineDrawing,
  routineOpponentSpots,
  routineOpponents,
  situationDrawing,
} from '../../src/lab/drawings'
import { SCENARIOS, applyScenario, demoPriorities } from '../../src/lab/scenarios'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import {
  OUTFIELD_ROLES,
  SITUATION_IDS,
  sanitizeCustomRotations,
  sanitizeCustomRoutines,
  type CustomRotation,
  type CustomRoutine,
  type TeamTactics,
} from '../../src/simulation/Tactics'

/** Tactical Lab: the built-in patterns edited (rotations, situations, set pieces). */

const SEEDS = [1, 2, 3, 4, 5, 6]

function lab(seed: number, tactics: Partial<TeamTactics>): MatchSimulation {
  const sim = new MatchSimulation({
    seed,
    home: TEAM_LIBRARY[0]!,
    away: TEAM_LIBRARY[1]!,
    humanTeam: null,
    rules: { halfLength: 99 * 60 },
    tactics: [tactics, {}],
  })
  sim.step()
  return sim
}

describe('edited built-in patterns: stored data', () => {
  it('every original loads as it is; a broken one is dropped', () => {
    for (const rot of Object.values(ROTATION_TEMPLATES)) {
      const kept = sanitizeCustomRotations({ '3-1': { own1: rot } })['3-1']?.own1
      expect(kept?.slots).toEqual(rot.slots)
      expect(kept?.passes).toEqual(rot.passes)
    }
    for (const id of SITUATION_IDS) {
      const rot = situationDrawing(id)
      const kept = sanitizeCustomRotations({ situations: { [id]: rot } }).situations?.[id]
      expect(kept?.slots, id).toEqual(rot.slots)
      expect(kept?.opponents, id).toEqual(rot.opponents)
    }
    const bad = sanitizeCustomRotations({
      '3-1': {
        baseEight: { ...ROTATION_TEMPLATES.baseEight, slots: [] },
        nonsense: ROTATION_TEMPLATES.baseEight,
      },
      situations: { twoVOne: { name: '' } },
    })
    expect(bad['3-1']?.baseEight).toBeUndefined()
    expect(Object.keys(bad['3-1'] ?? {})).not.toContain('nonsense')
    expect(bad.situations?.twoVOne).toBeUndefined()
  })

  it('an edited set piece keeps its passes and opponents', () => {
    const edited: CustomRoutine = {
      ...routineDrawing('corner', 'triangle'),
      passes: [1, 0],
      opponents: routineOpponents('corner'),
    }
    const kept = sanitizeCustomRoutines({ corner: { triangle: edited } }).corner?.triangle
    expect(kept?.passes).toEqual([1, 0])
    expect(kept?.opponents).toHaveLength(4)
  })
})

/** The Lab attempt of a drawn rotation or situation: how many drawn passes were played. */
function drawnAttempt(seed: number, group: '3-1' | 'situations', id: string, rot: CustomRotation) {
  const sim = lab(seed, {
    formation: '3-1',
    priorities: demoPriorities(group === 'situations' ? 'custom' : 'baseEight'),
    customRotations: { [group]: { [id]: rot } },
  })
  const s = sim.state
  s.drill = true
  applyScenario(s, drawingAttempt(group, id, rot), 0)
  const pid = (k: number) => s.players.find((p) => p.team === 0 && p.role === OUTFIELD_ROLES[k])!.id
  if (group === 'situations') startLabSituation(s, 0, 'twoVOne', rot)
  else s.labOpening = { from: pid(rot.trigger.from), to: pid(rot.trigger.to) }
  let played = 0
  for (let i = 0; i < 60 * 20; i++) {
    sim.step()
    const r = s.rotation[0]
    if (r?.customId === id) played = Math.max(played, r.passTotal! - r.passQueue!.length)
    if (i > 60 && !r && played) break
  }
  return { played, s }
}

describe('edited rotations', () => {
  it('the long figure-eight: every pass of the sequence is played in the Lab', () => {
    const rot = ROTATION_TEMPLATES.baseEight
    expect(rot.passes.length).toBeGreaterThanOrEqual(5)
    const full = SEEDS.filter((seed) => {
      const { played, s } = drawnAttempt(seed, '3-1', 'baseEight', rot)
      return played >= rot.passes.length - 1 || s.rotationStats[0].baseEight.completed > 0
    })
    expect(full.length).toBeGreaterThanOrEqual(SEEDS.length - 1)
  })

  it('in open play the edited version is played in place of the original, and counted as it', () => {
    const kinds = (customRotations: TeamTactics['customRotations']) => {
      let original = 0
      let drawn = 0
      for (const seed of SEEDS) {
        const sim = lab(seed, { formation: '3-1', priorities: demoPriorities('baseEight'), customRotations })
        applyScenario(sim.state, SCENARIOS.baseEight, 0)
        for (let i = 0; i < 60 * 8; i++) {
          sim.step()
          const r = sim.state.rotation[0]
          if (r?.kind === 'baseEight') original++
          if (r?.customId === 'baseEight') {
            drawn++
            expect(r.countAs).toBe('baseEight')
          }
        }
      }
      return { original, drawn }
    }
    const before = kinds(undefined)
    expect(before.original).toBeGreaterThan(0)
    expect(before.drawn).toBe(0)
    const after = kinds({ '3-1': { baseEight: ROTATION_TEMPLATES.baseEight } })
    expect(after.original).toBe(0)
    expect(after.drawn).toBeGreaterThan(0)
  })
})

describe('edited situations', () => {
  it('2 v 1: the ball goes across to the man at the back post', () => {
    let post = 0
    const seeds = [...SEEDS, 7, 8, 9, 10]
    for (const seed of seeds) {
      const sim = lab(seed, {})
      applyScenario(sim.state, SCENARIOS.twoVOne, 0)
      const s = sim.state
      const first = s.ball.ownerId
      const goalY = s.teams[0].attackDir * 20
      for (let i = 0; i < 60 * 6; i++) {
        sim.step()
        const o = s.ball.ownerId === null ? null : s.players[s.ball.ownerId]!
        if (o && o.team === 0 && o.id !== first && Math.abs(goalY - o.pos.y) < 6) {
          post++
          break
        }
      }
    }
    expect(post).toBeGreaterThanOrEqual(5)
  })

  it('starts when the play looks like the drawing; not with other numbers, a marker on him or when reset', () => {
    const edited: CustomRotation = { ...situationDrawing('twoVOne'), passes: [] }
    const sim = lab(1, { customRotations: { situations: { twoVOne: edited } } })
    const s = sim.state
    applyScenario(s, SCENARIOS.twoVOne, 0)
    const plans = () => situationPlans(s, 0, s.rotationTeam[0])
    expect(plans()[0]?.customId).toBe('twoVOne')
    expect(plans()[0]?.passQueue).toEqual([])
    // Back to the original: the built-in 2 v 1 with its pass across.
    const own = s.teams[0].tactics
    s.teams[0].tactics = { ...own, customRotations: undefined }
    expect(plans()[0]?.passQueue).toHaveLength(1)
    // A marker right on the carrier is a duel, not this move.
    const carrier = s.players[s.ball.ownerId!]!
    const dir = s.teams[0].attackDir
    const defender = s.players
      .filter((p) => p.team === 1 && p.role !== 'GK' && !p.offCourt)
      .sort((a, b) => (b.pos.y - a.pos.y) * dir)[0]!
    const was = { ...defender.pos }
    defender.pos = { x: carrier.pos.x, y: carrier.pos.y + dir * 2 }
    expect(plans()).toHaveLength(0)
    // A second defender ahead: no longer 2 v 1, the live AI plays on.
    defender.pos = was
    s.teams[0].tactics = own
    const second = s.players.find((p) => p.team === 1 && p.role !== 'GK' && p.id !== defender.id)!
    second.offCourt = false
    second.pos = { x: 5, y: was.y }
    expect(plans()).toHaveLength(0)
  })
})

describe('edited set pieces', () => {
  it('the ball goes to the chosen man first and on along the drawn passes; opponents stand as drawn', () => {
    let first = 0
    let second = 0
    for (const seed of SEEDS) {
      const spots = routineOpponents('corner').map((o) => ({ a: o.a, b: o.b }))
      spots[3] = { a: 9, b: 9 }
      const edited: CustomRoutine = {
        ...routineDrawing('corner', 'triangle'),
        passes: [0, 2],
        opponents: spots,
      }
      const sim = lab(seed, {
        customRoutines: { corner: { triangle: edited } },
        setPieces: { corner: ['triangle'], kickIn: [], freeKick: [] },
      })
      const s = sim.state
      s.drill = true
      const sc = routineAttempt(
        { ...SCENARIOS.cornerTriangle, setPiece: { type: 'corner', routine: 'triangle' } },
        edited,
      )
      applyScenario(s, sc, 0)
      s.labSpots = routineOpponentSpots(s, 0, sc)
      const ids: number[] = []
      let men: number[] = []
      for (let i = 0; i < 60 * 9; i++) {
        if (s.restart?.routineIds) {
          men = [...s.restart.routineIds] as number[]
          if (s.restart.readyTimer > 1)
            for (const [id, at] of Object.entries(s.labSpots ?? {}))
              expect(Math.hypot(s.players[+id]!.pos.x - at.x, s.players[+id]!.pos.y - at.y)).toBeLessThan(1.5)
        }
        sim.step()
        const o = s.ball.ownerId
        if (s.phase === 'play' && o !== null && ids.at(-1) !== o) ids.push(o)
      }
      const got = ids.filter((id) => men.includes(id))
      if (got[0] === men[0]) first++
      if (got[1] === men[2]) second++
    }
    expect(first).toBeGreaterThanOrEqual(SEEDS.length - 1)
    expect(second).toBeGreaterThanOrEqual(SEEDS.length - 2)
  })
})
