import type { Category, Entry } from './types'

/**
 * What the game screens can do; implemented online (REST) and offline (local engine). Everything "seen" is
 * what the screen showed when the player acted, and is passed on unchanged, so that a command from an out of
 * date screen is refused instead of overwriting someone else's.
 */
export interface GameActions {
  score(entry: Entry, category: Category, points: number): Promise<void>
  extraYams(entry: Entry, crossOut: Category): Promise<void>
  /** `seen` is the value in the box; `points` null empties it. */
  correct(playerId: string, category: Category, seen: number, points: number | null): Promise<void>
  /** Undoes the move numbered `to` and every later one; `latest` is the newest move on the screen. */
  rewind(to: number, latest: number): Promise<void>
  /** `seen` is the order on the screen. */
  reorder(playerIds: string[], seen: string[]): Promise<void>
  addPlayer(name: string): Promise<void>
  removePlayer(playerId: string): Promise<void>
  /** True while a command is in flight: buttons stay disabled so nothing is sent twice. */
  pending: boolean
}
