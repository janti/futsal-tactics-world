import { describe, expect, it } from 'vitest'
import {
  renderApplause,
  renderBoo,
  renderCheer,
  renderMurmur,
  renderOoh,
  renderTension,
} from '../../src/audio/crowdVoices'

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
    for (const [l, r] of [
      renderMurmur(sr),
      renderTension(sr),
      renderCheer(sr),
      renderOoh(sr),
      renderBoo(sr),
    ]) {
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

  it('the murmur and the excited layer loop without a jump at the seam', () => {
    for (const [l] of [renderMurmur(24000), renderTension(16000)])
      expect(Math.abs(l[l.length - 1]! - l[0]!)).toBeLessThan(0.2)
  })

  it('a goal: the hall erupts at once and then only dies away, with no beat in its colour', () => {
    const sr = 16000
    const [l] = renderCheer(sr)
    const rms = (from: number, to: number) => {
      let e = 0
      for (let i = Math.round(from * sr); i < to * sr; i++) e += l[i]! * l[i]!
      return Math.sqrt(e / ((to - from) * sr))
    }
    const full = rms(1, 3)
    expect(rms(0.4, 0.6)).toBeGreaterThan(full * 0.75)
    for (let t = 0.5; t < 3; t += 0.25) expect(rms(t, t + 0.25)).toBeGreaterThan(full * 0.8)
    for (let t = 3; t < 7; t += 0.5) expect(rms(t + 0.5, t + 1)).toBeLessThan(rms(t, t + 0.5) * 1.02)
    // The low "a" band against the "e" band every 50 ms (dB), and its swing once a second or so.
    // (The old cheer: over 4 dB.)
    const band = (start: number, f0: number, f1: number) => {
      let p = 0
      for (let f = f0; f <= f1; f += 20) {
        let re = 0
        let im = 0
        for (let i = 0; i < 800; i++) {
          re += l[start + i]! * Math.cos((2 * Math.PI * f * i) / sr)
          im += l[start + i]! * Math.sin((2 * Math.PI * f * i) / sr)
        }
        p += re * re + im * im
      }
      return p
    }
    const q: number[] = []
    for (let i = 0; i < 40; i++)
      q.push(10 * Math.log10(band(sr + i * 800, 650, 1100) / band(sr + i * 800, 1500, 2100)))
    const mean = q.reduce((a, b) => a + b, 0) / q.length
    for (const f of [1, 1.1, 1.5, 2]) {
      let re = 0
      let im = 0
      q.forEach((v, i) => {
        re += (v - mean) * Math.cos(2 * Math.PI * f * i * 0.05)
        im += (v - mean) * Math.sin(2 * Math.PI * f * i * 0.05)
      })
      expect((2 * Math.hypot(re, im)) / q.length).toBeLessThan(2)
    }
  })

  it('applause is finite and normalised', () => {
    const [l] = renderApplause(24000)
    expect(l.every((v) => Number.isFinite(v) && Math.abs(v) <= 0.9001)).toBe(true)
  })
})
