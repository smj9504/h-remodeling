import type { SceneDef } from '../engine/types'

export const basement: SceneDef = {
  id: 'basement',
  build() { throw new Error('basement: not built yet') },
}
