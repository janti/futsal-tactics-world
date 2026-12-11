import type { PatternKind } from '../../ai/team/rotationLibrary'
import type { CustomRotation } from '../../simulation/Tactics'

type Pt = [number, number]
const slot = (start: Pt, path: Pt[] = [], at = 0) => ({
  start: { x: start[0], d: start[1] },
  path: path.map(([x, d]) => ({ x, d })),
  at,
})
const rot = (
  slots: CustomRotation['slots'],
  from: number,
  to: number,
  passes: number[] = [],
): CustomRotation => ({
  name: '',
  slots,
  trigger: { from, to },
  passes,
})

/**
 * The library's rotations drawn as own rotations (the rotation editor's "copy as a base"): the moves
 * their planners make from the Lab scenario's spots, with the ball going to the right. Slots in role
 * order: fixo, left ala, right ala, pivot (x across, + right; d from the goal attacked). A copy is a
 * drawing: it no longer adapts to the play the way the planner does.
 */
export const ROTATION_TEMPLATES: Readonly<Record<PatternKind, CustomRotation>> = {
  // The middle man plays it to the wing, goes up the middle and out past him; the wing carries inside.
  baseEight: rot(
    [
      slot(
        [0, 27],
        [
          [0.6, 23],
          [7.8, 17],
        ],
      ),
      slot([-7, 25]),
      slot([7, 25], [[0.8, 23.5]], 0.3),
      slot([0, 12]),
    ],
    0,
    2,
  ),
  // The wing plays it into the middle and runs diagonally up; the middle man switches it to the far
  // wing at once and moves across into the wing the runner left.
  baseEightWing: rot(
    [slot([0, 27], [[7, 25]], 0.6), slot([-7, 25]), slot([7, 25], [[1.2, 15]]), slot([0, 12])],
    2,
    0,
    [1],
  ),
  // The wing plays it back into the middle and goes up his wing; the middle man carries it towards
  // that wing, the far wing comes across behind the ball.
  threeCircle: rot(
    [
      slot([0, 27], [[3.2, 26]], 0.2),
      slot([-7, 25], [[0.5, 28]], 0.3),
      slot([7, 25], [[7.6, 15]]),
      slot([0, 12]),
    ],
    2,
    0,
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
  ),
  // 4-0: centre to centre; the ala on the passer's side goes deep between the lines, the passer out
  // to the wing.
  fourCircle: rot(
    [slot([2.5, 25], [[7.4, 24.5]], 0.3), slot([-8, 22]), slot([8, 22], [[2.4, 15]]), slot([-2.5, 25])],
    0,
    3,
  ),
  // A central player plays it wide and cuts diagonally into the far half-space; the nearest man fills
  // the space he left.
  diagonalRotation: rot(
    [slot([2.5, 25], [[-1.8, 14]]), slot([-8, 22]), slot([8, 22]), slot([-2.5, 25], [[1.2, 25.5]], 0.3)],
    0,
    2,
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
  ),
}
