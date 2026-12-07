import { TIRED } from '../simulation/SimulationConfig'

/** A stamina meter's colour class: '' (fresh), 'yellow' (tiring) or 'red' (substitute him). */
export function staminaLevel(value: number, kind: 'stamina' | 'shift'): '' | 'yellow' | 'red' {
  const t = TIRED[kind]
  return value < t.red ? 'red' : value < t.yellow ? 'yellow' : ''
}
