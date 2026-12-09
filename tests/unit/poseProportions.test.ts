import { describe, expect, it, vi } from 'vitest'
import { Box3, MeshStandardMaterial } from 'three'
vi.mock('../../src/rendering/textures', () => ({ createNumberTexture: () => null }))
import { PlayerModel } from '../../src/rendering/PlayerModel'

/** The model's bounding box (true size, scale 1) after `t` s of `action`. */
function pose(goalkeeper: boolean, action: string, t: number, saveDive = false) {
  const m = () => new MeshStandardMaterial()
  const model = new PlayerModel({
    heightCm: 178,
    build: 1,
    skin: m(),
    hair: m(),
    hairStyle: 0,
    kit: { shirt: m(), shorts: m(), socks: m(), shoes: m() },
    number: 7,
    numberColor: '#fff',
    goalkeeper,
  })
  model.setVisualScale(1)
  for (let k = 0; k <= 10; k++)
    model.animate(1 / 60, {
      speed: 0,
      moveOff: 0,
      saveDive,
      sprint: false,
      sole: false,
      action,
      actionTime: (t * k) / 10,
      leftFooted: false,
      saveSide: 1,
      holding: false,
    })
  model.root.updateMatrixWorld(true)
  const b = new Box3().setFromObject(model.root)
  return { width: b.max.x - b.min.x, height: b.max.y - b.min.y, length: b.max.z - b.min.z, floor: b.min.y }
}

describe('poses seen from above (the user, 2026-12-09: falls and dives looked far too big)', () => {
  it('a fouled player down on the floor covers no more than about 1.6 x 0.7 m and stays above it', () => {
    const f = pose(false, 'fall', 0.8)
    // (Stretched out flat with his arms over his head he covered 2.0 x 0.9 m.)
    expect(f.length).toBeLessThan(1.65)
    expect(f.width).toBeLessThan(0.7)
    expect(f.floor).toBeGreaterThan(-0.08)
  })

  it("the keeper's dive is narrower than he is tall, his standing save reaches under a metre across", () => {
    const standing = pose(true, 'none', 0.1)
    const dive = pose(true, 'save', 0.3, true)
    // (Was 1.62 m across; 1.12 m in a standing save, the arm straight out at shoulder height.)
    expect(dive.width).toBeLessThan(standing.height * 0.78)
    expect(dive.floor).toBeGreaterThan(-0.12)
    expect(pose(true, 'save', 0.2).width).toBeLessThan(1.02)
  })
})
