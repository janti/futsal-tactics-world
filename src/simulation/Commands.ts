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
  | { type: 'Move'; dir: Vec2; sprint: boolean; sole: boolean; aimOnly?: boolean }
  /** Goalkeeper throw from the hands: direction and power (0..1) chosen by the player. */
  | { type: 'Throw'; dir: Vec2; power: number }
  /** `power` (0..1): manual passing only (hold the button for a harder pass). */
  /**
   * Pass along the floor (`power` 0..1 from how long the button was held), or with `chip` a lofted
   * ball whose height and length come from `power`.
   */
  /** `run`: the run button was held with it — the passer goes forward after the pass (give-and-go). */
  | { type: 'Pass'; dir: Vec2; through: boolean; power?: number; chip?: boolean; run?: boolean }
  | { type: 'Shoot'; dir: Vec2; power: number }
  | { type: 'Tackle' }
  | { type: 'SwitchPlayer'; dir: Vec2 }
  /** The human on the ball calls the best-placed teammate into a run in behind (see calledRun.ts). */
  | { type: 'CallRun' }
  | { type: 'SetControlOptions'; options: Partial<ControlOptions> }
  /** Change a team's tactics during the match (formation, pressing). */
  | { type: 'SetTactics'; team: TeamId; tactics: Partial<TeamTactics> }
  /** A flying substitution: court slot `outId` walks off to the zone, bench player `inProfileId` comes on. */
  | { type: 'Substitute'; team: TeamId; outId: number; inProfileId: number }
  /** Ask for a time-out (granted at the team's next own restart); `cancel` withdraws the request. */
  | { type: 'TimeOut'; team: TeamId; cancel?: boolean }
  /** The team that called the time-out ends it early. */
  | { type: 'EndTimeOut'; team: TeamId }
