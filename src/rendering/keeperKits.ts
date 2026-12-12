/**
 * Goalkeeper kits: each keeper's shirt must stand out clearly from both outfield kits and from the
 * other keeper's shirt. Picked per match from a fixed list (no randomness): the first candidate that
 * is far enough from every other kit colour, or failing that the one furthest from them.
 */

export interface KeeperKit {
  shirt: number
  shorts: number
  socks: number
  /** Shirt number colour (CSS). */
  number: string
}

/** Candidate keeper kits, the preferred (classic) ones first. */
export const KEEPER_KIT_CANDIDATES: readonly KeeperKit[] = [
  { shirt: 0xe9bb48, shorts: 0x1a1a1a, socks: 0xe9bb48, number: '#101923' }, // yellow
  { shirt: 0x2fbf71, shorts: 0x1a1a1a, socks: 0x2fbf71, number: '#101923' }, // green
  { shirt: 0xff7a1a, shorts: 0x1a1a1a, socks: 0xff7a1a, number: '#101923' }, // orange
  { shirt: 0xff4fa3, shorts: 0x1a1a1a, socks: 0xff4fa3, number: '#101923' }, // pink
  { shirt: 0x22c7d6, shorts: 0x1a1a1a, socks: 0x22c7d6, number: '#101923' }, // cyan
  { shirt: 0xb6e61e, shorts: 0x1a1a1a, socks: 0xb6e61e, number: '#101923' }, // lime
  { shirt: 0x7b3fe4, shorts: 0x1a1a1a, socks: 0x7b3fe4, number: '#f2f5f8' }, // purple
  { shirt: 0x9aa0a6, shorts: 0x1a1a1a, socks: 0x9aa0a6, number: '#101923' }, // grey
  { shirt: 0x1a1a1a, shorts: 0x1a1a1a, socks: 0x1a1a1a, number: '#f2f5f8' }, // black
]

/** A keeper shirt at least this far (CIE76 ΔE) from every other kit colour counts as clearly different. */
export const KEEPER_MIN_CONTRAST = 40

function lab(c: number): [number, number, number] {
  const lin = (v: number) => {
    const s = v / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  const r = lin((c >> 16) & 255)
  const g = lin((c >> 8) & 255)
  const b = lin(c & 255)
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047
  const y = r * 0.2126 + g * 0.7152 + b * 0.0722
  const z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))]
}

/** Perceptual colour difference (CIE76 ΔE). */
export function colorDistance(a: number, b: number): number {
  const [l1, a1, b1] = lab(a)
  const [l2, a2, b2] = lab(b)
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2)
}

function pick(avoid: readonly number[], exclude: KeeperKit | null): KeeperKit {
  let best = KEEPER_KIT_CANDIDATES[0]!
  let bestD = -Infinity
  for (const k of KEEPER_KIT_CANDIDATES) {
    if (k === exclude) continue
    const d = Math.min(...avoid.map((c) => colorDistance(k.shirt, c)))
    if (d >= KEEPER_MIN_CONTRAST) return k
    if (d > bestD) {
      bestD = d
      best = k
    }
  }
  return best
}

/**
 * The two keepers' kits for a match between kits `[shirt, shorts]` of team 0 and team 1: each
 * keeper shirt away from both outfield shirts and shorts and from the other keeper's shirt.
 */
export function chooseKeeperKits(
  teams: readonly { primaryColor: number; secondaryColor: number }[],
): [KeeperKit, KeeperKit] {
  const outfield = teams.flatMap((t) => [t.primaryColor, t.secondaryColor])
  const first = pick(outfield, null)
  const second = pick([...outfield, first.shirt], first)
  return [first, second]
}
