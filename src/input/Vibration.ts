import type { MatchEvent } from '../simulation/Events'
import type { TeamId } from '../simulation/MatchState'

/** One rumble: how long (ms) and how hard the strong (low) and weak (high) motors run, 0..1. */
export interface Rumble {
  ms: number
  strong: number
  weak: number
}

/** What the human feels in the controller (X1.8): his own man's actions and the big moments. */
export const RUMBLE = {
  pass: { ms: 40, strong: 0, weak: 0.25 },
  shot: { ms: 120, strong: 0.55, weak: 0.4 },
  win: { ms: 70, strong: 0.35, weak: 0.2 },
  tackle: { ms: 90, strong: 0.5, weak: 0.3 },
  fouled: { ms: 160, strong: 0.7, weak: 0.4 },
  save: { ms: 150, strong: 0.7, weak: 0.4 },
  post: { ms: 160, strong: 0.45, weak: 0.8 },
  goalFor: { ms: 450, strong: 1, weak: 0.7 },
  goalAgainst: { ms: 250, strong: 0.35, weak: 0.1 },
} as const satisfies Record<string, Rumble>

/**
 * The rumble for one match event, as the human feels it (`controlledId`: his man; `humanTeam`: his
 * side), or null. Pure: the caller plays it.
 */
export function rumbleFor(
  e: MatchEvent,
  humanTeam: TeamId | null,
  controlledId: number | null,
): Rumble | null {
  if (humanTeam === null) return null
  const mine = (id: number | null) => id !== null && id === controlledId
  switch (e.type) {
    case 'PassStarted':
      return mine(e.playerId) ? RUMBLE.pass : null
    case 'ShotTaken':
      if (!mine(e.playerId)) return null
      // (Harder for a harder shot.)
      return { ...RUMBLE.shot, strong: Math.min(1, RUMBLE.shot.strong * (0.6 + e.speed / 40)) }
    case 'BallIntercepted':
      return mine(e.playerId) ? RUMBLE.win : null
    case 'Tackle':
      return mine(e.playerId) ? RUMBLE.tackle : null
    case 'Foul':
      return mine(e.fouledId) ? RUMBLE.fouled : null
    case 'Save':
      return mine(e.playerId) ? RUMBLE.save : null
    case 'PostHit':
      return RUMBLE.post
    case 'GoalScored':
      return e.team === humanTeam ? RUMBLE.goalFor : RUMBLE.goalAgainst
    default:
      return null
  }
}

interface Actuator {
  playEffect(type: 'dual-rumble', params: Record<string, number>): Promise<unknown>
}

/** Plays a rumble on every connected pad that has a vibration actuator (does nothing elsewhere). */
export function playRumble(r: Rumble): void {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return
  for (const pad of navigator.getGamepads()) {
    const act = (pad as unknown as { vibrationActuator?: Actuator | null } | null)?.vibrationActuator
    if (!act) continue
    act
      .playEffect('dual-rumble', {
        startDelay: 0,
        duration: r.ms,
        strongMagnitude: r.strong,
        weakMagnitude: r.weak,
      })
      .catch(() => {})
  }
}
