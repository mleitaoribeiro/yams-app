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

export interface Player {
  id: string
  name: string
  /** False for a player added by name, whose scores the others enter. */
  hasPhone: boolean
}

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
  /** How many boxes the player is behind, and so may fill outside their turn. */
  owed: number
}

/** One entry of the history; its number is never reused within a game. */
export type Move =
  | { number: number; type: 'SCORED'; playerId: string; enteredBy: string; category: Category; points: number }
  | { number: number; type: 'EXTRA_YAMS'; playerId: string; enteredBy: string; category: Category }
  | {
      number: number
      type: 'CORRECTED'
      playerId: string
      enteredBy: string
      category: Category
      before: number
      /** Absent when the box was emptied. */
      points?: number
    }

/** How a score is entered; `seen` is the round for a turn, the owed count for a catch-up. */
export interface Entry {
  playerId: string
  catchUp: boolean
  seen: number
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
  players: Player[]
  currentPlayerId?: string | null
  sheets: SheetView[]
  /** The latest move when it is a score or an extra Yams; null when it is a correction. */
  lastAction?: LastAction | null
  /** Null until the game starts, and once it is cancelled. */
  round: number | null
  /** Every move not undone, oldest first. */
  moves: Move[]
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
