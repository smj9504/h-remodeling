import type { SceneDef } from '../engine/types'

export const exterior: SceneDef = {
  id: 'exterior',
  build() { throw new Error('exterior: not built yet') },
}
