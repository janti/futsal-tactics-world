import { describe, expect, it } from 'vitest'
import { BoxGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, Vector3 } from 'three'
import { Crowd, type Spectator } from '../../src/rendering/Crowd'
import { ARENAS, ARENA_IDS, isArenaId } from '../../src/rendering/arenas'

function heights(mesh: InstancedMesh): number[] {
  const m = new Matrix4()
  const p = new Vector3()
  return Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, m)
    return p.setFromMatrixPosition(m).y
  })
}

describe('crowd and arenas', () => {
  it('after a goal the scoring team’s fans jump, the others hardly move', () => {
    const people: Spectator[] = Array.from({ length: 40 }, (_, i) => ({
      x: i,
      y: 1,
      z: 0,
      k: 1,
      team: (i % 2) as 0 | 1,
      phase: i * 0.7,
    }))
    const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), people.length)
    const crowd = new Crowd(mesh, people)
    crowd.update(0.1)
    crowd.celebrate(1)
    let fans = 0
    let others = 0
    for (let f = 0; f < 60; f++) {
      crowd.update(1 / 60)
      const h = heights(mesh)
      h.forEach((y, i) => {
        if (people[i]!.team === 1) fans = Math.max(fans, y - 1)
        else others = Math.max(others, y - 1)
      })
    }
    expect(fans).toBeGreaterThan(0.2)
    expect(others).toBeLessThan(0.06)
    // Five seconds later they have sat down again.
    for (let f = 0; f < 60 * 6; f++) crowd.update(1 / 60)
    expect(Math.max(...heights(mesh).map((y) => y - 1))).toBeLessThan(0.05)
  })

  it('every arena is known by its id', () => {
    for (const id of ARENA_IDS) expect(ARENAS[id].crowd).toBeGreaterThan(0)
    expect(isArenaId('school')).toBe(true)
    expect(isArenaId('stadium')).toBe(false)
  })
})
