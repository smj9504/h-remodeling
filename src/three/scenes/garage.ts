import type { SceneDef } from '../engine/types'

export const garage: SceneDef = {
  id: 'garage',
  build() { throw new Error('garage: not built yet') },
}
