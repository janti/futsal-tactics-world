import { ROTATION_KINDS, type MovementKind } from '../ai/team/rotationLibrary'
import type { RotationStats } from '../ai/team/rotationState'
import type { RotationSummary } from '../ui/store'

/** Moves listed per team on the full-time screen. */
const TOP_MOVES = 4

/**
 * A team's rotation statistics for the full-time screen: totals and the most used moves. Individual
 * movements (V-cut, between the lines) are not team moves and are left out.
 */
export function rotationSummary(stats: Readonly<Record<MovementKind, RotationStats>>): RotationSummary {
  const out: RotationSummary = { started: 0, completed: 0, shots: 0, goals: 0, top: [] }
  for (const kind of ROTATION_KINDS) {
    const s = stats[kind]
    out.started += s.started
    out.completed += s.completed
    out.shots += s.shotsAfter
    out.goals += s.goalsAfter
    if (s.started > 0) out.top.push({ kind, started: s.started, completed: s.completed, goals: s.goalsAfter })
  }
  // (A stable sort: equal moves stay in the order of the library.)
  out.top.sort((a, b) => b.started - a.started || b.goals - a.goals || b.completed - a.completed)
  out.top.length = Math.min(out.top.length, TOP_MOVES)
  return out
}
