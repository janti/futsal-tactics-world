/**
 * The Lab's built-in moves as drawings (`CustomRotation`): what the rotation editor opens when the player
 * edits a ready-made rotation or situation. A drawing is not the planner: the original goes on adapting
 * to the play until the player saves his own version of it (customRotations.ts).
 */
import { BUILT_IN_SITUATIONS } from '../ai/team/customRotations'
import type { MatchState, TeamId } from '../simulation/MatchState'
import { COURT } from '../simulation/SimulationConfig'
import type { Vec2 } from '../core/math/vec2'
import type { PatternKind } from '../ai/team/rotationLibrary'
import {
  OUTFIELD_ROLES,
  type CustomRotation,
  type CustomRoutine,
  type DrawnMove,
  type Formation,
  type RotationSpot,
  type RoutineRole,
  type RoutineSpot,
  type SetPieceKind,
  type SetPieceRoutineId,
  type SituationId,
} from '../simulation/Tactics'
import { SCENARIOS, type Scenario, type ScenarioId } from './scenarios'

/** A spot (across, from goal) and, for a move, the number of passes to wait for. */
type Pt = [number, number, number?]
const move = ([x, d, after]: Pt): DrawnMove => (after ? { x, d, after } : { x, d })
const slot = (start: Pt, path: Pt[] = [], at = 0) => ({
  start: { x: start[0], d: start[1] },
  path: path.map(move),
  at,
})
const rot = (
  slots: CustomRotation['slots'],
  from: number,
  to: number,
  passes: number[] = [],
  opponents?: RotationSpot[],
): CustomRotation => ({
  name: '',
  slots,
  trigger: { from, to },
  passes,
  ...(opponents ? { opponents } : {}),
})

/**
 * The library's rotations from the Lab scenario's spots, with the ball going to the right. Slots in role
 * order: fixo, left ala, right ala, pivot (x across, + right; d from the goal attacked).
 */
export const ROTATION_TEMPLATES: Readonly<Record<PatternKind, CustomRotation>> = {
  // Pohjakasi: whoever plays it to a wing goes up the middle and out past the receiver, who carries it
  // inside into his place; then the same to the other wing with the next man, each coming back down his
  // wing for the ball after his run. After two sides and back the ball goes into the pivot and the last
  // passer runs past him for it.
  baseEight: rot(
    [
      slot(
        [0, 27],
        [
          [0.6, 23],
          [7.8, 17],
          [7, 23, 1],
          [1, 23.5, 2],
        ],
      ),
      slot(
        [-7, 25],
        [
          [-0.8, 24, 1],
          [0.6, 20, 2],
          [7.8, 14, 2],
        ],
      ),
      slot(
        [7, 25],
        [
          [0.8, 24],
          [-0.6, 20, 1],
          [-7.8, 15, 1],
          [-7, 21, 2],
          [-3.5, 7, 4],
        ],
        0.3,
      ),
      slot([0, 12], [[-1.5, 11.5, 3]]),
    ],
    0,
    2,
    [1, 0, 2, 3, 2],
  ),
  // The wing plays it into the middle and runs diagonally up; the middle man switches it to the far
  // wing at once and moves across into the wing the runner left; the far wing carries inside and plays
  // it on to him.
  baseEightWing: rot(
    [slot([0, 27], [[7, 25]], 0.6), slot([-7, 25], [[-1, 24, 1]]), slot([7, 25], [[1.2, 15]]), slot([0, 12])],
    2,
    0,
    [1, 0],
  ),
  // The wing plays it back into the middle and goes up his wing; the middle man carries it towards
  // that wing, the far wing comes across behind the ball.
  threeCircle: rot(
    [
      slot([0, 27], [[3.2, 26]], 0.2),
      slot([-7, 24], [[0.5, 28]], 0.3),
      slot([7, 23], [[7.6, 14]]),
      slot([0, 12]),
    ],
    2,
    0,
    [2],
  ),
  // 4-0: a central player plays it to his wing, runs up the centre and back out to that wing; the
  // wing carries inside into his lane, the other central player drops a little.
  butterfly: rot(
    [
      slot(
        [2.5, 25],
        [
          [0.5, 15],
          [7.6, 15],
        ],
      ),
      slot([-8, 22]),
      slot([8, 22], [[2.2, 24.5]], 0.3),
      slot([-2.5, 25], [[-2.5, 26.5]], 0.3),
    ],
    0,
    2,
    [0],
  ),
  // 4-0: centre to centre; the ala on the passer's side goes deep between the lines, the passer out
  // to the wing.
  fourCircle: rot(
    [slot([2.5, 25], [[7.4, 24.5]], 0.3), slot([-8, 22]), slot([8, 22], [[2.4, 15]]), slot([-2.5, 25])],
    0,
    3,
    [2],
  ),
  // A central player plays it wide and cuts diagonally into the far half-space; the nearest man fills
  // the space he left.
  diagonalRotation: rot(
    [slot([2.5, 25], [[-1.8, 14]]), slot([-8, 22]), slot([8, 22]), slot([-2.5, 25], [[1.2, 25.5]], 0.3)],
    0,
    2,
    [0],
  ),
  // 2-2: the vertical ball up the same side; the passer goes on past the receiver, who comes inside
  // and short; the far side keeps a man behind.
  parallelRotation: rot(
    [
      slot([-4, 26], [[-2, 26]], 0.3),
      slot([-5, 14]),
      slot([5, 14], [[3, 14.5]], 0.2),
      slot([4, 26], [[7.8, 6]]),
    ],
    3,
    2,
    [3],
    // (The way up to the front man open, his marker behind him.)
    [
      { x: -3.5, d: 11.5 },
      { x: 5.5, d: 11.5 },
      { x: -5, d: 20 },
      { x: 0, d: 21 },
    ],
  ),
}

/** The moves (by slot, from the scenario's spots), when each man goes, and the passes of a situation. */
interface SituationMoves {
  paths: Partial<Record<0 | 1 | 2 | 3, Pt[]>>
  at?: Partial<Record<0 | 1 | 2 | 3, number>>
  passes: number[]
}

/** What the built-in situations are for, drawn (slots: 0 fixo, 1 left ala, 2 right ala, 3 pivot). */
const SITUATION_MOVES: Readonly<Record<Exclude<SituationId, 'twoVOne'>, SituationMoves>> = {
  breakaway: { paths: { 3: [[0.8, 8]] }, passes: [] },
  twoOnKeeper: { paths: { 2: [[2.2, 7]], 3: [[-1.7, 3]] }, passes: [3] },
  // The ball wide to the right and the passer on to the back post, the third man through the middle.
  counter3v2: {
    paths: {
      1: [
        [-1.5, 18],
        [-1.7, 3, 1],
      ],
      2: [[7, 13]],
      3: [[1, 9]],
    },
    passes: [2, 1],
  },
  buildUpPress: { paths: { 1: [[-6.5, 18, 1]], 3: [[4, 24]] }, passes: [2, 3, 1] },
  pivotRotation: { paths: { 3: [[-1, 13]], 2: [[1.5, 5]] }, at: { 2: 0.5 }, passes: [3, 2] },
  overlap: {
    paths: {
      2: [[5, 16.5]],
      0: [
        [8.6, 19],
        [8, 13],
      ],
    },
    passes: [0],
  },
  wallPass: { paths: { 0: [[2.5, 12, 1]] }, passes: [2, 0] },
  backPost: { paths: { 1: [[-1.6, 2.6]], 3: [[2.5, 11]] }, passes: [1] },
  wingClearance: { paths: { 2: [[3, 10]], 1: [[7.5, 17]] }, at: { 1: 0.5 }, passes: [1] },
  crossRun: { paths: { 1: [[4, 7]], 3: [[-4.5, 8]] }, at: { 3: 0.4 }, passes: [1] },
  paralela: { paths: { 0: [[7.6, 8.5]] }, passes: [0] },
  thirdMan: { paths: { 1: [[1.5, 8]] }, at: { 1: 0.4 }, passes: [2, 1] },
  underlap: { paths: { 0: [[3.5, 10]] }, passes: [0] },
  pivotLayoff: { paths: { 2: [[2.8, 10]], 1: [[-1.7, 3]] }, passes: [2, 1] },
  switchPlay: { paths: {}, passes: [0, 1] },
  wideOverload: { paths: { 3: [[4, 9]], 0: [[2.5, 18]] }, passes: [3, 0] },
  doubleCut: { paths: { 3: [[3.5, 5]], 1: [[-1.7, 4]] }, at: { 1: 0.4 }, passes: [1] },
  oppositeMove: { paths: { 3: [[-2.5, 17]], 1: [[1.5, 6]] }, passes: [1] },
  diagonalRun: { paths: { 1: [[2, 9]] }, passes: [1] },
  isolation: { paths: { 2: [[2.5, 7]], 3: [[-3, 6]], 1: [[-6, 10]] }, passes: [] },
  wingLift: { paths: { 0: [[8.2, 10]], 1: [[-2, 5]] }, passes: [0] },
}

const spotOf = (s: { x: number; d: number }): RotationSpot => ({ x: s.x, d: s.d })

/** The defenders of a scenario as a drawing's opponents (role order, null: out of the drill). */
export function scenarioOpponents(id: ScenarioId): (RotationSpot | null)[] {
  const sc = SCENARIOS[id]
  return OUTFIELD_ROLES.map((r) => (sc.parked?.defenders.includes(r) ? null : spotOf(sc.defenders[r])))
}

/** A built-in situation as a drawing. */
export function situationDrawing(id: SituationId): CustomRotation {
  // (The 2 v 1 is played as drawn already.)
  if (id === 'twoVOne') return BUILT_IN_SITUATIONS[id]!
  const sc = SCENARIOS[id]
  const mv = SITUATION_MOVES[id]
  const ball = OUTFIELD_ROLES.indexOf(sc.carrier)
  return {
    name: '',
    slots: OUTFIELD_ROLES.map((r, k) => ({
      start: spotOf(sc.attackers[r]),
      path: (mv.paths[k as 0] ?? []).map(move),
      at: mv.at?.[k as 0] ?? 0,
      ...(sc.parked?.attackers.includes(r) ? { out: true } : {}),
    })),
    trigger: { from: ball, to: ball },
    passes: [...mv.passes],
    opponents: scenarioOpponents(id),
  }
}

/** The Lab scenario a drawn rotation is tried in: its defenders; the attackers stand where it is drawn. */
export const OWN_ROTATION_SCENARIO: Record<Formation, ScenarioId> = {
  '3-1': 'baseEight',
  '4-0': 'butterfly',
  '2-2': 'baseEight',
}

/** The scenario a drawing is tried in (`group`: its formation, or a situation). */
export function drawingScenario(group: Formation | 'situations', id: string): ScenarioId {
  return id in SCENARIOS ? (id as ScenarioId) : OWN_ROTATION_SCENARIO[group as Formation]
}

/** The Lab attempt of a drawing: the men and the opponents where they are drawn. */
export function drawingAttempt(
  group: Formation | 'situations',
  id: string,
  drawing: CustomRotation,
): Scenario {
  const base = SCENARIOS[drawingScenario(group, id)]
  const attackers = {} as Scenario['attackers']
  const defenders = { ...base.defenders }
  const parked: NonNullable<Scenario['parked']> = { attackers: [], defenders: [] }
  OUTFIELD_ROLES.forEach((role, k) => {
    const s = drawing.slots[k]!
    // (A situation goes on at the pace it has; a rotation starts from standing.)
    attackers[role] =
      group === 'situations' ? { ...base.attackers[role], ...s.start } : { ...s.start, run: 0 }
    if (s.out) parked.attackers.push(role)
    const o = drawing.opponents?.[k]
    if (o) defenders[role] = { ...base.defenders[role], ...o }
    else if (o === null) parked.defenders.push(role)
  })
  return {
    ...base,
    attackers,
    defenders,
    carrier: OUTFIELD_ROLES[drawing.trigger.from]!,
    attackFormation: group === 'situations' ? base.attackFormation : group,
    rotation: 'custom',
    // (A long sequence needs its time.)
    timeLimit: Math.max(base.timeLimit, 6 + drawing.passes.length * 3),
    ...(parked.attackers.length || parked.defenders.length ? { parked } : { parked: undefined }),
    variants: undefined,
  }
}

// --------------------------------------------------------------------------- set pieces

/** Where the ball is in the set-piece editor and the Lab (x across, d from goal; the scenarios' spots). */
export const ROUTINE_BALL: Record<SetPieceKind, { x: number; d: number }> = {
  corner: { x: 9.85, d: 0.15 },
  kickIn: { x: 10, d: 9 },
  freeKick: { x: 4, d: 12 },
}

/** A library routine's man: his job, start spot, when he goes and where to (null: he stays). */
type Man = [RoutineRole, RoutineSpot, number, RoutineSpot | null]

/** A library routine as a drawing (the spots of attacking.ts `routineSlots`, from the ball). */
export function routineDrawing(kind: SetPieceKind, id: SetPieceRoutineId): CustomRoutine {
  const ball = ROUTINE_BALL[kind]
  const at = (a: number, b: number): RoutineSpot => ({ a, b })
  const g = (x: number, d: number): RoutineSpot => ({
    a: Math.round((ball.x - x) * 10) / 10,
    b: Math.round((d - ball.d) * 10) / 10,
  })
  const halfway = g(-1.5, 21)
  const men: Man[] =
    id === 'mask'
      ? [
          ['runner', g(-1, 12.5), 0.9, g(3.5, 10.5)],
          ['screen', g(-1.5, 2), 0.6, g(0.4, 2)],
          ['short', at(5.5, 4.5), 0.5, at(2.6, 1.8)],
        ]
      : id === 'backPost'
        ? [
            ['runner', at(3.5, 1), 0.7, g(-1.3, 1.8)],
            ['screen', g(1, 5), 0.4, g(0.3, 4)],
            ['deep', at(1.5, 6), 0, null],
          ]
        : id === 'screen'
          ? [
              ['runner', at(6, 5), 0.7, at(3.2, -2.5)],
              ['screen', at(3.5, 1.5), 0.3, at(4.4, 1)],
              ['deep', halfway, 1.3, at(3.5, 7)],
            ]
          : id === 'square'
            ? [
                ['short', at(3.2, 0.6), 0.6, at(2.6, -0.2)],
                ['pivot', g(-1.2, 2), 0, null],
                ['deep', at(1.5, 6), 0, null],
              ]
            : [
                ['short', at(5.5, 4.5), 0.5, at(2.6, 1.8)],
                ['pivot', g(-1.6, 1.3), 0.9, g(1, 5.5)],
                ['deep', kind === 'corner' ? g(-1.5, 11) : halfway, 1.3, at(3.5, 7)],
              ]
  return {
    name: '',
    slots: men.map(([role, start, t, to]) => ({ role, start, path: to ? [to] : [], at: t })),
    takerPath: [],
  }
}

/** The Lab scenario a routine of a set piece is tried in. */
export const ROUTINE_SCENARIO: Record<SetPieceKind, ScenarioId> = {
  corner: 'cornerTriangle',
  kickIn: 'kickInShort',
  freeKick: 'freeKickSquare',
}

/** The set piece a Lab scenario shows (null: not a set piece). */
export function scenarioRoutine(id: ScenarioId): { kind: SetPieceKind; id: SetPieceRoutineId } | null {
  const sp = SCENARIOS[id].setPiece
  return sp ? { kind: sp.type, id: sp.routine } : null
}

/** The defenders of a set piece's scenario, from the ball. */
export function routineOpponents(kind: SetPieceKind): RoutineSpot[] {
  const ball = ROUTINE_BALL[kind]
  const sc = SCENARIOS[ROUTINE_SCENARIO[kind]]
  return OUTFIELD_ROLES.map((r) => ({ a: ball.x - sc.defenders[r].x, b: sc.defenders[r].d - ball.d }))
}

/** The Lab attempt of a routine: the scenario with the opponents where they are drawn. */
export function routineAttempt(sc: Scenario, routine: CustomRoutine): Scenario {
  if (!routine.opponents || !sc.setPiece) return sc
  const ball = ROUTINE_BALL[sc.setPiece.type]
  const defenders = { ...sc.defenders }
  OUTFIELD_ROLES.forEach((r, k) => {
    const o = routine.opponents![k]!
    defenders[r] = { x: ball.x - o.a, d: ball.d + o.b }
  })
  return { ...sc, defenders }
}

/** ... and where they hold until the ball is played (`MatchState.labSpots`). */
export function routineOpponentSpots(
  state: MatchState,
  attackTeam: TeamId,
  sc: Scenario,
): Record<number, Vec2> {
  const dir = state.teams[attackTeam].attackDir
  const out: Record<number, Vec2> = {}
  for (const p of state.players) {
    if (p.team === attackTeam || p.role === 'GK') continue
    const s = sc.defenders[p.role]
    out[p.id] = { x: s.x * dir, y: dir * (COURT.halfLength - s.d) }
  }
  return out
}
