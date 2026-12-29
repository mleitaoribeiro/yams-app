import { CATEGORIES, type Category, type Entry } from '../game/types'
import { sheetOf, type Board, type Sheet } from '../offline/board'
import {
  extraYamsLocal,
  newLocalGame,
  rewindLocal,
  scoreLocal,
  type LocalGame,
  type Outcome,
} from '../offline/engine'
import { toView } from '../offline/view'

export function must(o: Outcome): LocalGame {
  if (!o.ok) throw new Error(`unexpected ${o.error}`)
  return o.game
}

export function errorOf(o: Outcome): string {
  if (o.ok) throw new Error('expected an error')
  return o.error
}

/** A new game; the players get the ids p1, p2... */
export const game = (...names: string[]): LocalGame => must(newLocalGame(names))

/** An entry for whoever is current, as an up-to-date screen sends it. */
export const turnEntry = (g: LocalGame): Entry => ({
  playerId: g.board.turn.current,
  catchUp: false,
  seen: g.board.turn.round,
})

export const catchUp = (playerId: string, seen: number): Entry => ({ playerId, catchUp: true, seen })

/** Scores for whoever is current. */
export const score = (g: LocalGame, category: Category, points: number): Outcome =>
  scoreLocal(g, turnEntry(g), category, points)

/** An extra Yams for whoever is current. */
export const extraYams = (g: LocalGame, crossOut: Category): Outcome => extraYamsLocal(g, turnEntry(g), crossOut)

export const latestMove = (g: LocalGame): number => g.moves.at(-1)?.move.number ?? 0

/** Rewinds only the latest move. */
export const undo = (g: LocalGame): Outcome => rewindLocal(g, latestMove(g), latestMove(g))

/** Scores each box in turn, checking that it is that player's turn. */
export function play(g: LocalGame, ...scores: [playerId: string, category: Category, points: number][]): LocalGame {
  return scores.reduce(
    (cur, [playerId, category, points]) => must(scoreLocal(cur, { ...turnEntry(cur), playerId }, category, points)),
    g,
  )
}

export const emptyBoxes = (board: Board, playerId: string): Category[] =>
  CATEGORIES.filter((c) => sheetOf(board, playerId).boxes[c] === undefined)

/** Whoever is current crosses out their first empty box, `times` times. */
export function crossOut(g: LocalGame, times: number): LocalGame {
  let cur = g
  for (let i = 0; i < times; i++) cur = must(score(cur, emptyBoxes(cur.board, cur.board.turn.current)[0], 0))
  return cur
}

export const statusOf = (g: LocalGame) => toView(g).status

export const currentOf = (g: LocalGame) => toView(g).currentPlayerId

/** Crosses out boxes in turn until the game is finished. */
export function playFull(g: LocalGame): LocalGame {
  let cur = g
  // More turns than any table has boxes, so a game that never ends fails instead of hanging.
  for (let i = 0; i <= 20 * CATEGORIES.length; i++) {
    if (statusOf(cur) === 'FINISHED') return cur
    cur = crossOut(cur, 1)
  }
  throw new Error('the game never finishes')
}

/** A sheet with its first `n` boxes crossed out. */
export const crossed = (n: number): Sheet => ({
  boxes: Object.fromEntries(CATEGORIES.slice(0, n).map((c) => [c, 0])),
  extraYams: null,
})

/** A game without moves standing at `turn`, one player per sheet. */
export function gameAt(turn: Board['turn'], sheets: Record<string, Sheet>): LocalGame {
  const players = Object.keys(sheets).map((id) => ({ id, name: id.toUpperCase() }))
  return { version: 2, players, board: { sheets, turn }, moves: [], nextMove: 1, nextPlayer: players.length + 1 }
}
