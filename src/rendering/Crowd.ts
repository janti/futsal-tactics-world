import { Matrix4, Vector3, type InstancedMesh } from 'three'
import type { TeamId } from '../simulation/MatchState'

/** One spectator: where he sits, his height, whose fan he is and his own rhythm. */
export interface Spectator {
  x: number
  y: number
  z: number
  k: number
  team: TeamId
  phase: number
  /** Turned about the vertical (rad) to face the court. */
  turn?: number
}

/** How long a goal is celebrated in the stands (s). */
const CHEER_TIME = 5

/**
 * The spectators come alive (M8d): a slow sway, more restless when the ball nears a goal, and the
 * scoring team's fans on their feet jumping after a goal (the others barely move). Presentation only.
 */
export class Crowd {
  private readonly m = new Matrix4()
  private readonly v = new Vector3()
  private time = 0
  private cheer: { team: TeamId; at: number } | null = null
  /** 0 (calm) .. 1 (on the edge of their seats), set every frame. */
  excitement = 0

  private readonly mesh: InstancedMesh
  private readonly people: readonly Spectator[]

  constructor(mesh: InstancedMesh, people: readonly Spectator[]) {
    this.mesh = mesh
    this.people = people
  }

  /** A goal: the scoring team's fans get up. */
  celebrate(team: TeamId): void {
    this.cheer = { team, at: this.time }
  }

  update(dt: number): void {
    this.time += dt
    const t = this.time
    const since = this.cheer ? t - this.cheer.at : Infinity
    const cheering = since < CHEER_TIME
    // (Strong at first, dying away.)
    const fade = cheering ? Math.min(1, since / 0.3) * (1 - since / CHEER_TIME) : 0
    const restless = 0.012 + 0.03 * this.excitement
    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i]!
      let dy = restless * Math.sin(t * (1.2 + this.excitement * 2) + p.phase)
      let stand = 1
      if (cheering) {
        if (p.team === this.cheer!.team) {
          dy += 0.3 * fade * Math.abs(Math.sin(t * 8.5 + p.phase * 3))
          stand = 1 + 0.14 * Math.min(1, fade * 3)
        } else dy += 0.02 * fade * Math.sin(t * 3 + p.phase)
      }
      // (Seen from above a jump shows as the spectator coming nearer: a little bigger.)
      const size = p.k * stand * (1 + Math.max(0, dy) * 0.6)
      this.m.makeRotationY(p.turn ?? 0)
      this.m.scale(this.v.set(size, size, size))
      this.m.setPosition(p.x, p.y + dy + 0.42 * p.k * (stand - 1), p.z)
      this.mesh.setMatrixAt(i, this.m)
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }
}
