export type Category =
  | 'ONES'
  | 'TWOS'
  | 'THREES'
  | 'FOURS'
  | 'FIVES'
  | 'SIXES'
  | 'THREE_OF_A_KIND'
  | 'FOUR_OF_A_KIND'
  | 'FULL_HOUSE'
  | 'SMALL_STRAIGHT'
  | 'LARGE_STRAIGHT'
  | 'YAMS'
  | 'CHANCE'

/** Every box, in score-sheet order. */
export const CATEGORIES: readonly Category[] = [
  'ONES',
  'TWOS',
  'THREES',
  'FOURS',
  'FIVES',
  'SIXES',
  'THREE_OF_A_KIND',
  'FOUR_OF_A_KIND',
  'FULL_HOUSE',
  'SMALL_STRAIGHT',
  'LARGE_STRAIGHT',
  'YAMS',
  'CHANCE',
]

/** The upper section (ONES to SIXES). */
export const UPPER: readonly Category[] = CATEGORIES.slice(0, 6)

export type GameStatus = 'LOBBY' | 'IN_PROGRESS' | 'FINISHED' | 'CANCELLED'

/** One player's column; `boxes` holds only the filled boxes. */
export interface SheetView {
  playerId: string
  boxes: Partial<Record<Category, number>>
  extraYams: { crossOut: Category } | null
  upperTotal: number
  bonus: number
  lowerTotal: number
  total: number
}

export type LastAction =
  | { type: 'SCORED'; playerId: string; enteredBy: string; category: Category; points: number }
  | { type: 'EXTRA_YAMS'; playerId: string; enteredBy: string; crossOut: Category }

/** The backend's full game snapshot. */
export interface GameView {
  id: string
  joinCode: string
  status: GameStatus
  hostId: string
  players: { id: string; name: string }[]
  currentPlayerId?: string | null
  sheets: SheetView[]
  lastAction?: LastAction | null
}

export interface Standing {
  place: number
  playerId: string
  name: string
  total: number
}

export interface GameResult {
  standings: Standing[]
  sheets: SheetView[]
}

/** What creating or joining a game returns. */
export interface Joined {
  gameId: string
  joinCode: string
  playerId: string
  playerToken: string
}
