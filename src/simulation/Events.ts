import type { Vec2 } from '../core/math/vec2'
import type { CardKind, PenaltyKind, RestartType, TeamId } from './MatchState'

export type MatchEvent =
  | { type: 'RotationStarted'; tick: number; team: TeamId; kind: string; instance: number; score: number }
  | { type: 'RotationOpportunity'; tick: number; team: TeamId; kind: string; instance: number }
  | {
      type: 'RotationEnded'
      tick: number
      team: TeamId
      kind: string
      instance: number
      completed: boolean
      reason: string
    }
  | { type: 'RunCalled'; tick: number; playerId: number }
  | { type: 'PassStarted'; tick: number; playerId: number; receiverId: number | null; through: boolean }
  | { type: 'PassCompleted'; tick: number; playerId: number; receiverId: number }
  | { type: 'BallIntercepted'; tick: number; playerId: number; team: TeamId }
  | { type: 'ShotTaken'; tick: number; playerId: number; team: TeamId; speed: number }
  | { type: 'Save'; tick: number; playerId: number; caught: boolean }
  | { type: 'PostHit'; tick: number; speed: number }
  | { type: 'WallHit'; tick: number; speed: number }
  | { type: 'BallKicked'; tick: number; playerId: number; speed: number }
  | { type: 'BallBounced'; tick: number; speed: number }
  | { type: 'Tackle'; tick: number; playerId: number; success: boolean }
  | { type: 'GoalScored'; tick: number; team: TeamId; scorerId: number | null; score: [number, number] }
  | { type: 'BallOut'; tick: number; restart: RestartType; team: TeamId; spot: Vec2 }
  /** A foul by `offenderId` (of `team`) on `fouledId`: a direct free kick to the other team at `spot`. */
  | {
      type: 'Foul'
      tick: number
      offenderId: number
      fouledId: number
      team: TeamId
      spot: Vec2
      /** The offending team's accumulated fouls in this half, this one included. */
      count: number
      kick?: PenaltyKind
      /** A caution or a sending-off for the foul (a second caution is `red` with `secondYellow`). */
      card?: CardKind
      secondYellow?: boolean
    }
  /** A sent-off player's team is complete again (2 minutes played or a goal against it). */
  | { type: 'PlayerReturned'; tick: number; playerId: number; team: TeamId }
  /** Court slot `playerId` now holds `inProfileId`; `outProfileId` went to the bench. */
  | {
      type: 'Substitution'
      tick: number
      team: TeamId
      playerId: number
      inProfileId: number
      outProfileId: number
    }
  | { type: 'PossessionChanged'; tick: number; team: TeamId | null }
  | { type: 'PlayerSwitched'; tick: number; playerId: number }
  | { type: 'PlayResumed'; tick: number }
  | { type: 'HalfTime'; tick: number; score: [number, number] }
  | { type: 'SecondHalfStarted'; tick: number }
  | { type: 'TimeOutStarted'; tick: number; team: TeamId }
  | { type: 'TimeOutEnded'; tick: number; team: TeamId }
  | { type: 'MatchFinished'; tick: number; score: [number, number] }
  | { type: 'KeeperThrow'; tick: number; playerId: number; power: number; receiverId: number | null }
  /** The human keeper held the ball too long; the AI distributes it instead. */
  | { type: 'KeeperHoldTimeout'; tick: number; playerId: number }
  /** The keeper played the ball again in his half after a team-mate's pass (second possession). */
  | { type: 'KeeperBackPass'; tick: number; playerId: number }
  /** A kick-in or corner was not taken within four seconds; the restart goes to the opponents. */
  | { type: 'RestartTimeout'; tick: number; restart: RestartType; team: TeamId }
  /** Goal clearance retaken: the ball was touched before it had left the penalty area. */
  | { type: 'ClearanceRetaken'; tick: number; team: TeamId; playerId: number }
