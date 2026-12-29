import { CATEGORIES, type Category, type Move } from '../game/types'

/** The boxes filled so far, and the one an extra Yams crossed out (ScoreSheet in core). */
export interface Sheet {
  boxes: Partial<Record<Category, number>>
  extraYams: Category | null
}

/** Everything a move changes, and so everything undoing it restores (Board and Turn in core). */
export interface Board {
  sheets: Record<string, Sheet>
  /** The current player is held by id, so that a change of seats cannot change whose turn it is. */
  turn: { round: number; played: string[]; current: string }
}

// A plain Omit of a union keeps only what all its members share; this one applies to each member.
type WithoutSender<M> = M extends Move ? Omit<M, 'enteredBy'> : never

/** A move and the board from before it. Offline there is no sender: everyone plays on this phone. */
export interface LocalMove {
  move: WithoutSender<Move>
  board: Board
}

/** Who sits at the table, in seat order. */
type Seats = readonly { id: string }[]

const EMPTY_SHEET: Sheet = { boxes: {}, extraYams: null }

/** The sheet of `p`; empty when `p` has none yet. */
export const sheetOf = (board: Board, p: string): Sheet => board.sheets[p] ?? EMPTY_SHEET

const filled = (sheet: Sheet) => CATEGORIES.filter((c) => sheet.boxes[c] !== undefined).length

const isFull = (board: Board, p: string) => filled(sheetOf(board, p)) === CATEGORIES.length

/** True once every listed player's sheet is full. */
export const isComplete = (board: Board, players: Seats): boolean => players.every((p) => isFull(board, p.id))

/** How many turns have gone by for `p`, this round's included once taken; never more than the boxes. */
export function turnsGone({ turn }: Board, p: string): number {
  return Math.min(CATEGORIES.length, turn.round - 1 + (turn.played.includes(p) ? 1 : 0))
}

/** How many boxes `p` is behind: turns gone by without a box filled for them. */
export const owed = (board: Board, p: string): number =>
  Math.max(0, turnsGone(board, p) - filled(sheetOf(board, p)))

export const withSheet = (board: Board, p: string, sheet: Sheet): Board => ({
  ...board,
  sheets: { ...board.sheets, [p]: sheet },
})

const withCurrent = (board: Board, current: string): Board => ({ ...board, turn: { ...board.turn, current } })

/** Records that `p` has taken their turn in this round. */
export function markPlayed(board: Board, p: string): Board {
  const { turn } = board
  return turn.played.includes(p) ? board : { ...board, turn: { ...turn, played: [...turn.played, p] } }
}

/**
 * Gives the turn to the first of `order` (the seats to try, nearest first) who has an empty box and has not
 * played this round. When there is none, a new round starts with the first who has an empty box. When every
 * sheet is full, which only a removal can lead to, the first of `order` is current, so that the turn is
 * never left with someone who is gone.
 */
export function passTurn(board: Board, order: string[]): Board {
  const open = order.filter((p) => !isFull(board, p))
  const next = open.find((p) => !board.turn.played.includes(p))
  if (next !== undefined) return withCurrent(board, next)
  if (open.length > 0) return { ...board, turn: { round: board.turn.round + 1, played: [], current: open[0] } }
  return order.length > 0 ? withCurrent(board, order[0]) : board
}

/** Every seat, starting with the one after `p` and ending with `p`'s own. */
export function seatsAfter(players: Seats, p: string): string[] {
  const ids = players.map((other) => other.id)
  const seat = ids.indexOf(p)
  return [...ids.slice(seat + 1), ...ids.slice(0, seat + 1)]
}

/** Passes the turn on, but only if the current player's sheet is full and another player's is not. */
export function settle(board: Board, players: Seats): Board {
  const { current } = board.turn
  return isFull(board, current) && !isComplete(board, players)
    ? passTurn(board, seatsAfter(players, current))
    : board
}

/**
 * Takes `p` out: their sheet goes and, if it was their turn, it passes on from their seat. `players` is the
 * table with `p` still at it.
 */
export function remove(board: Board, p: string, players: Seats): Board {
  const { [p]: _, ...sheets } = board.sheets
  const left: Board = { sheets, turn: { ...board.turn, played: board.turn.played.filter((id) => id !== p) } }
  if (board.turn.current !== p) return left
  return passTurn(
    left,
    seatsAfter(players, p).filter((id) => id !== p),
  )
}
