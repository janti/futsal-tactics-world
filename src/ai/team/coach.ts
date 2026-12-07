/**
 * AI coach (7.9): the computer team's bench. It uses the same commands as the human (`Substitute`,
 * `TimeOut`, `EndTimeOut`, `SetTactics`), so every rule that holds for the human holds for it.
 *
 * - Substitutions at the team's own ball (`ownBallStoppage`, the same moments the human is offered
 *   them): the whole line at a stoppage once its average shift is yellow, otherwise the red players
 *   (at a stoppage also the most tired one when a clearly fresher man is on the bench).
 * - Time-outs: behind in the last minutes, or after conceding two goals in a few minutes; the coach
 *   ends his own after `timeOutSeconds` (changing the line meanwhile).
 * - Tactics: behind late, the high press; ahead late, the low block; otherwise the pressing it started
 *   with. (The flying keeper when behind at the end: flyingKeeper.ts.)
 */
import type { Command } from '../../simulation/Commands'
import { officialTime } from '../../simulation/MatchRules'
import type { MatchState, TeamId } from '../../simulation/MatchState'
import { COURT, TIMEOUT, TIRED } from '../../simulation/SimulationConfig'
import { GAME_RULES } from '../../rules/RulesEdition'
import { dist } from '../../core/math/vec2'
import type { PressingHeight } from '../../simulation/Tactics'
import { ownBallStoppage, quickSubOffer } from './substitutions'

export const COACH = {
  /** Seconds between two substitution decisions of the same team. */
  subEvery: 3,
  /** At a restart, substitutions only in its first seconds, and only of men this near the zone (m). */
  restartWindow: 1.5,
  restartReach: 16,
  /** Whole line at a stoppage once the line's average shift is below this. */
  lineShift: TIRED.shift.yellow,
  /** Time-out when behind with at most this many official minutes left (second half). */
  timeOutBehindMinutes: 3,
  /** Time-out after conceding this many goals within `runMinutes` official minutes. */
  run: { goals: 2, minutes: 3 },
  /** The coach ends his own time-out after this many seconds. */
  timeOutSeconds: 15,
  /** Second half, official minutes left: behind, press high; ahead, sit deep. */
  chaseMinutes: 8,
  protectMinutes: 4,
} as const

/** The computer coach of `team`, kept between ticks (deterministic: from the state only). */
export interface CoachState {
  /** The pressing the team started with (restored when no late change applies). */
  basePressing: PressingHeight | null
  /** No substitution decision before this time (s). */
  nextSub: number
  /** The coach does nothing (rule tests that drive both teams by hand). */
  off?: boolean
}

export const newCoach = (): CoachState => ({ basePressing: null, nextSub: 0 })

/** This tick's commands of the computer coaches (none for the human team, none in the Lab). */
export function coachCommands(state: MatchState): Command[] {
  if (state.drill) return []
  const out: Command[] = []
  for (const team of [0, 1] as const) {
    if (team === state.humanTeam || state.coach[team].off) continue
    substitutions(state, team, out)
    timeOuts(state, team, out)
    tactics(state, team, out)
  }
  return out
}

/** Official seconds left in the half. */
const leftOfficial = (s: MatchState) => officialTime(s.clock, s.rules.halfLength)

function substitutions(s: MatchState, team: TeamId, out: Command[]): void {
  const c = s.coach[team]
  if (s.time < c.nextSub || !ownBallStoppage(s, team)) return
  // At a restart only right at its start (the walk off then fits in the restart's wait, no stall).
  if (s.phase === 'restart' && (s.restart?.timer ?? 0) > COACH.restartWindow) return
  // One change at a time: nothing ordered or under way for the team.
  if (s.substitutions.some((o) => o.team === team)) return
  if (s.players.some((p) => p.team === team && p.leaving !== null && !p.sentOff)) return
  const offer = quickSubOffer(s, team)
  if (!offer) return
  const court = s.players.filter((p) => p.team === team && p.role !== 'GK' && !p.offCourt)
  const avgShift = court.reduce((a, p) => a + p.shift, 0) / Math.max(1, court.length)
  // In open play only a man who is really done (a meter red); at a stoppage the line or the tired one.
  const stoppage = s.phase !== 'play'
  const tired = offer.suggested.filter((o) => {
    const p = s.players[o.outId]!
    return p.shift < TIRED.shift.red || p.stamina < TIRED.stamina.red
  })
  const pairs = stoppage
    ? offer.line.length && avgShift < COACH.lineShift
      ? offer.line
      : offer.suggested
    : tired
  // At a restart only men near the bench go (the team's restart waits for them; from the far end the
  // walk would hold it up): the others at the next chance.
  const z = GAME_RULES.court.substitutionZone
  const zone = { x: -COURT.halfWidth, y: -s.teams[team].attackDir * (z.fromHalfway + z.length / 2) }
  const go = stoppage ? pairs.filter((o) => dist(s.players[o.outId]!.pos, zone) <= COACH.restartReach) : pairs
  if (!go.length) return
  c.nextSub = s.time + COACH.subEvery
  for (const p of go) out.push({ type: 'Substitute', team, ...p })
}

function timeOuts(s: MatchState, team: TeamId, out: Command[]): void {
  const to = s.timeouts
  // His own time-out: the line is changed at once, then play goes on.
  if (to.active?.team === team) {
    if (TIMEOUT.seconds - to.active.remaining >= COACH.timeOutSeconds) out.push({ type: 'EndTimeOut', team })
    return
  }
  if (to.requested[team] || to.used[team] >= TIMEOUT.perHalf) return
  const other = team === 0 ? 1 : 0
  const behind = s.score[team] < s.score[other]
  const late = s.half === 2 && leftOfficial(s) <= COACH.timeOutBehindMinutes * 60
  // Two goals against in a few minutes: stop their run.
  const window = (COACH.run.minutes * 60 * s.rules.halfLength) / (20 * 60)
  const run = s.goals.filter((g) => g.team === other && g.at > s.playingTime - window).length
  if ((behind && late) || run >= COACH.run.goals) out.push({ type: 'TimeOut', team })
}

function tactics(s: MatchState, team: TeamId, out: Command[]): void {
  const c = s.coach[team]
  const t = s.teams[team].tactics
  c.basePressing ??= t.pressing
  const other = team === 0 ? 1 : 0
  const left = s.half === 2 ? leftOfficial(s) : Infinity
  const diff = s.score[team] - s.score[other]
  const want: PressingHeight =
    diff < 0 && left <= COACH.chaseMinutes * 60
      ? 'high'
      : diff > 0 && left <= COACH.protectMinutes * 60
        ? 'low'
        : c.basePressing
  if (t.pressing !== want) out.push({ type: 'SetTactics', team, tactics: { pressing: want } })
}
