import type { SceneDef } from '../engine/types'

export const kitchen: SceneDef = {
  id: 'kitchen',
  build() { throw new Error('kitchen: not built yet') },
}
