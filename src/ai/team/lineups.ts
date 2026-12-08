import type { TeamId } from '../../simulation/MatchState'

/**
 * The human team's line-ups (kentälliset) and substitution pairs (vaihtoparit), by profile id: three
 * lines of four outfield players, slots in position order (fixo, left ala, right ala, pivot). A column
 * is a substitution pair (with three lines in use, a group of three going round): a tired player is
 * replaced by the next line's player in his column. `count` lines take part in line changes; the
 * players of an unused third line are reserves for the pause-menu substitutions.
 */
export interface Lineup {
  count: 2 | 3
  lines: number[][]
}

export const LINE_SLOTS = 4
export const LINE_COUNT = 3

/**
 * Profile ids are stable for every team and seed: the starting five are 0-4 (team 1: 5-9; the keeper
 * first) and the bench 10 + team * 9 + i (the spare keeper first), so a line-up is saved by id.
 */
export function defaultLineup(team: TeamId = 0): Lineup {
  const court = [1, 2, 3, 4].map((i) => team * 5 + i)
  const bench = (from: number) => [0, 1, 2, 3].map((i) => 10 + team * 9 + from + i)
  return { count: 2, lines: [court, bench(1), bench(5)] }
}

/** A saved line-up if it still holds every outfield player of the team exactly once, else the default. */
export function sanitizeLineup(v: unknown, team: TeamId = 0): Lineup {
  const d = defaultLineup(team)
  const o = (v ?? {}) as Partial<Lineup>
  const lines = o.lines
  const ok =
    Array.isArray(lines) &&
    lines.length === LINE_COUNT &&
    lines.every((l) => Array.isArray(l) && l.length === LINE_SLOTS) &&
    [...lines.flat()].sort((a, b) => a - b).join() === [...d.lines.flat()].sort((a, b) => a - b).join()
  return ok
    ? { count: o.count === 3 ? 3 : 2, lines: lines.map((l) => [...l]) }
    : { ...d, count: o.count === 3 ? 3 : 2 }
}

/** Put `profileId` at a line slot; the player there takes his old place (the line-up stays complete). */
export function placeInLineup(l: Lineup, line: number, slot: number, profileId: number): Lineup {
  const lines = l.lines.map((x) => [...x])
  const old = lines[line]![slot]!
  for (const x of lines) {
    const k = x.indexOf(profileId)
    if (k >= 0) x[k] = old
  }
  lines[line]![slot] = profileId
  return { ...l, lines }
}

/** Line and slot (column) of a player, or null when he is not in the line-up. */
export function lineupSpot(l: Lineup, profileId: number): { line: number; slot: number } | null {
  for (let line = 0; line < l.lines.length; line++) {
    const slot = l.lines[line]!.indexOf(profileId)
    if (slot >= 0) return { line, slot }
  }
  return null
}

/**
 * The substitution partners of a player in the order they come on: the next lines' players in his
 * column, going round the lines in use (a reserve line's player hands over to line 1's).
 */
export function pairPartners(l: Lineup, profileId: number): number[] {
  const at = lineupSpot(l, profileId)
  if (!at) return []
  const out: number[] = []
  const start = at.line < l.count ? at.line : -1
  for (let k = 1; k <= l.count; k++) {
    const line = (start + k + l.count) % l.count
    if (line !== at.line) out.push(l.lines[line]![at.slot]!)
  }
  return out
}

/**
 * The line to bring on: after the line in use with most players on the court (ties: the earlier),
 * line 1 when none of them is.
 */
export function nextLine(l: Lineup, courtProfileIds: readonly number[]): number {
  let cur = -1
  let most = 0
  for (let line = 0; line < l.count; line++) {
    const n = l.lines[line]!.filter((id) => courtProfileIds.includes(id)).length
    if (n > most) {
      most = n
      cur = line
    }
  }
  return cur < 0 ? 0 : (cur + 1) % l.count
}
