import type { Vec2 } from '../core/math/vec2'
import type { ControlOptions } from './ControlOptions'
import type { TeamId } from './MatchState'
import type { TeamTactics } from './Tactics'

/**
 * Typed commands sent into the authoritative simulation. A recorded list of commands per tick
 * fully reproduces a match given the same seed (see tests/integration/determinism.test.ts).
 * Directions are already in simulation space (screen-relative mapping happens in the input layer).
 */
export type Command =
  /** `aimOnly`: turn to face `dir` without moving (keeper aiming a throw). */
  /**
   * `sprintAmount` / `soleAmount` (X1.4): how far the gamepad's RT / LT is pressed, 0..1; left out
   * (the keyboard, the AI) it is the full 1.
   */
  | {
      type: 'Move'
      dir: Vec2
      sprint: boolean
      sole: boolean
      aimOnly?: boolean
      sprintAmount?: number
      soleAmount?: number
    }
  /** Goalkeeper throw from the hands: direction and power (0..1) chosen by the player. */
  | { type: 'Throw'; dir: Vec2; power: number }
  /** `power` (0..1): manual passing only (hold the button for a harder pass). */
  /**
   * Pass along the floor (`power` 0..1 from how long the button was held), or with `chip` a lofted
   * ball whose height and length come from `power`.
   */
  /** `run`: the run button was held with it — the passer goes forward after the pass (give-and-go). */
  | { type: 'Pass'; dir: Vec2; through: boolean; power?: number; chip?: boolean; run?: boolean }
  /** `kind` (X1.8): a chip over the keeper (sole held) or a curled finesse shot (RB held). */
  | { type: 'Shoot'; dir: Vec2; power: number; kind?: ShotKind }
  | { type: 'Tackle' }
  | { type: 'SwitchPlayer'; dir: Vec2 }
  /**
   * A touch of his own on the ball (X1.5, the right stick flicked): pushed `dir` (forward, aside, back
   * past him); `dir` zero (L3 / R3) stops it dead.
   */
  | { type: 'Touch'; dir: Vec2 }
  /** The human on the ball calls the best-placed teammate into a run in behind (see calledRun.ts). */
  /** `dir` (X1.8 directed run, RB + right stick): the runner goes that way instead of in behind. */
  | { type: 'CallRun'; dir?: Vec2 }
  | { type: 'SetControlOptions'; options: Partial<ControlOptions> }
  /** Change a team's tactics during the match (formation, pressing). */
  | { type: 'SetTactics'; team: TeamId; tactics: Partial<TeamTactics> }
  /** A flying substitution: court slot `outId` walks off to the zone, bench player `inProfileId` comes on. */
  | { type: 'Substitute'; team: TeamId; outId: number; inProfileId: number }

/** The human's special shots (X1.8); none: the normal tap / driven shot. */
export type ShotKind = 'chip' | 'finesse'
