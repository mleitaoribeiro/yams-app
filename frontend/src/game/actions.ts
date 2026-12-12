import type { Category } from './types'

/** What the game screens can do; implemented online (REST) and offline (local engine). */
export interface GameActions {
  score(category: Category, points: number): Promise<void>
  extraYams(crossOut: Category): Promise<void>
  undo(): Promise<void>
  /** True while a command is in flight: buttons stay disabled so nothing is sent twice. */
  pending: boolean
}
