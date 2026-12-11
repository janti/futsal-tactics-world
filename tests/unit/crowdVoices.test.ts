import { describe, expect, it } from 'vitest'
import { renderCheer, renderMurmur, renderOoh } from '../../src/audio/crowdVoices'

/** Share of the energy below 150 Hz (a rumble, not voices), from a coarse DFT of the mid channel. */
function lowShare(x: Float32Array, sr: number): number {
  const n = 4096
  const start = Math.floor(x.length / 3)
  let low = 0
  let all = 0
  for (let k = 1; k < n / 2; k += 2) {
    let re = 0
    let im = 0
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * k * i) / n
      re += x[start + i]! * Math.cos(a)
      im -= x[start + i]! * Math.sin(a)
    }
    const p = re * re + im * im
    all += p
    if ((k * sr) / n < 150) low += p
  }
  return low / all
}

describe('crowd voices', () => {
  it('render the murmur, the cheer and the ooh: finite, within range, voices not rumble', () => {
    const sr = 24000
    for (const [l, r] of [renderMurmur(sr), renderCheer(sr), renderOoh(sr)]) {
      let peak = 0
      for (let i = 0; i < l.length; i++) {
        expect(Number.isFinite(l[i]!) && Number.isFinite(r[i]!)).toBe(true)
        peak = Math.max(peak, Math.abs(l[i]!), Math.abs(r[i]!))
      }
      expect(peak).toBeGreaterThan(0.5)
      expect(peak).toBeLessThanOrEqual(0.9001)
      expect(lowShare(l, sr)).toBeLessThan(0.1)
    }
  })

  it('the murmur loops without a jump at the seam', () => {
    const [l] = renderMurmur(24000)
    expect(Math.abs(l[l.length - 1]! - l[0]!)).toBeLessThan(0.2)
  })
})
