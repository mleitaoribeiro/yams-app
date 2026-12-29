import { isAllowed } from '../game/rules'
import type { Category, Entry } from '../game/types'
import {
  isComplete,
  markPlayed,
  owed,
  passTurn,
  remove,
  seatsAfter,
  settle,
  sheetOf,
  withSheet,
  type Board,
  type LocalMove,
  type Sheet,
} from './board'

/** The most players a game holds (Game.MaxPlayers in core). */
const MAX_PLAYERS = 20
const MAX_NAME_LENGTH = 20

export type EngineError =
  | 'INVALID_PLAYER_NAME'
  | 'NAME_TAKEN'
  | 'GAME_FULL'
  | 'INVALID_POINTS'
  | 'CATEGORY_ALREADY_FILLED'
  | 'EXTRA_YAMS_NOT_ALLOWED'
  | 'CORRECTION_NOT_ALLOWED'
  | 'GAME_FINISHED'
  | 'NOTHING_TO_UNDO'
  | 'STALE_TURN'
  | 'STALE_PLAYERS'
  | 'PLAYER_NOT_REMOVABLE'

export type Outcome = { ok: true; game: LocalGame } | { ok: false; error: EngineError }

interface LocalPlayer {
  id: string
  name: string
}

/**
 * A whole offline game as a plain, JSON-serialisable object: a port of Play in core, with its rules and the
 * order of its checks. There is no sender, hence no `UNKNOWN_PLAYER`.
 */
export interface LocalGame {
  version: 2
  /** In seat order. */
  players: LocalPlayer[]
  board: Board
  /** Every move not undone, oldest first. */
  moves: LocalMove[]
  /** The number the next move gets; never reused, even after a rewind. */
  nextMove: number
  /** The next player gets the id `p${nextPlayer}`; never reused, even after a removal. */
  nextPlayer: number
}

const done = (game: LocalGame): Outcome => ({ ok: true, game })
const fail = (error: EngineError): Outcome => ({ ok: false, error })

const isControl = (ch: string) => {
  const code = ch.codePointAt(0) ?? 0
  return code <= 0x1f || (code >= 0x7f && code <= 0x9f)
}

/** A trimmed name of 1-20 characters without control characters (PlayerName.parse). */
const isValidName = (name: string) =>
  name.length > 0 && name.length <= MAX_NAME_LENGTH && ![...name].some((ch) => isControl(ch))

/** Names are unique ignoring case (PlayerName.sameAs). */
const hasRepeats = (names: string[]) => new Set(names.map((n) => n.toLowerCase())).size !== names.length

/** What is wrong with the trimmed `names` of a whole table, if anything. */
function tableError(names: string[]): EngineError | null {
  if (names.length === 0 || !names.every(isValidName)) return 'INVALID_PLAYER_NAME'
  if (hasRepeats(names)) return 'NAME_TAKEN'
  return names.length > MAX_PLAYERS ? 'GAME_FULL' : null
}

/** A game about to be played: round 1, the first seat to play, every sheet empty. */
export function newLocalGame(names: string[]): Outcome {
  const trimmed = names.map((n) => n.trim())
  const error = tableError(trimmed)
  if (error !== null) return fail(error)
  const players = trimmed.map((name, i) => ({ id: `p${i + 1}`, name }))
  const sheets = Object.fromEntries(players.map((p) => [p.id, { boxes: {}, extraYams: null }]))
  const board: Board = { sheets, turn: { round: 1, played: [], current: players[0].id } }
  return done({ version: 2, players, board, moves: [], nextMove: 1, nextPlayer: players.length + 1 })
}

const isFinished = (g: LocalGame) => isComplete(g.board, g.players)

const isSeated = (g: LocalGame, p: string) => g.players.some((other) => other.id === p)

function logged(g: LocalGame, move: LocalMove['move'], board: Board): Outcome {
  return done({ ...g, board, moves: [...g.moves, { move, board: g.board }], nextMove: g.nextMove + 1 })
}

function isDue(board: Board, { playerId, catchUp, seen }: Entry): boolean {
  if (!catchUp) return board.turn.current === playerId && board.turn.round === seen
  const behind = owed(board, playerId)
  return behind > 0 && behind === seen
}

function endTurn(g: LocalGame, filled: Board, p: string): Board {
  const taken = markPlayed(filled, p)
  return isComplete(taken, g.players) ? taken : passTurn(taken, seatsAfter(g.players, p))
}

/** What a score and an extra Yams share: who may enter one now, and what happens to the turn (Play.enter). */
function enter(
  g: LocalGame,
  entry: Entry,
  change: (s: Sheet) => { move: LocalMove['move']; sheet: Sheet } | EngineError,
): Outcome {
  const { playerId } = entry
  if (isFinished(g)) return fail('GAME_FINISHED')
  if (!isSeated(g, playerId)) return fail('STALE_PLAYERS')
  if (!isDue(g.board, entry)) return fail('STALE_TURN')
  const result = change(sheetOf(g.board, playerId))
  if (typeof result === 'string') return fail(result)
  const filled = withSheet(g.board, playerId, result.sheet)
  return logged(g, result.move, entry.catchUp ? settle(filled, g.players) : endTurn(g, filled, playerId))
}

/** Enters points in an empty box, as a turn, which passes, or as a catch-up, which does not (Game.score). */
export function scoreLocal(g: LocalGame, entry: Entry, category: Category, points: number): Outcome {
  return enter(g, entry, (sheet) => {
    if (!isAllowed(category, points)) return 'INVALID_POINTS'
    if (sheet.boxes[category] !== undefined) return 'CATEGORY_ALREADY_FILLED'
    return {
      move: { number: g.nextMove, type: 'SCORED', playerId: entry.playerId, category, points },
      sheet: { ...sheet, boxes: { ...sheet.boxes, [category]: points } },
    }
  })
}

/**
 * +50 and `crossOut` set to 0; needs Yams = 50, unused extra Yams, and an empty box other than Yams
 * (ScoreSheet.applyExtraYams).
 */
export function extraYamsLocal(g: LocalGame, entry: Entry, crossOut: Category): Outcome {
  return enter(g, entry, (sheet) => {
    const allowed =
      sheet.boxes.YAMS === 50 &&
      sheet.extraYams === null &&
      crossOut !== 'YAMS' &&
      sheet.boxes[crossOut] === undefined
    if (!allowed) return 'EXTRA_YAMS_NOT_ALLOWED'
    return {
      move: { number: g.nextMove, type: 'EXTRA_YAMS', playerId: entry.playerId, category: crossOut },
      sheet: { boxes: { ...sheet.boxes, [crossOut]: 0 }, extraYams: crossOut },
    }
  })
}

/**
 * The box an extra Yams crossed out can only be emptied, and the Yams box cannot change while there is an
 * extra Yams, which depends on it (ScoreSheet.correctable).
 */
function isCorrectable({ extraYams }: Sheet, category: Category, deleting: boolean): boolean {
  if (extraYams === null) return true
  return category !== 'YAMS' && (category !== extraYams || deleting)
}

function corrected(sheet: Sheet, category: Category, points: number | null): Sheet {
  if (points !== null) return { ...sheet, boxes: { ...sheet.boxes, [category]: points } }
  const { [category]: _, ...boxes } = sheet.boxes
  // Emptying the box the extra Yams crossed out takes the extra Yams back.
  return { boxes, extraYams: sheet.extraYams === category ? null : sheet.extraYams }
}

/**
 * Replaces the points in a filled box, or empties it when `points` is null, also when the game has finished;
 * a deletion then reopens it. `seen` is the value on the screen (Game.correct).
 */
export function correctLocal(
  g: LocalGame,
  playerId: string,
  category: Category,
  seen: number,
  points: number | null,
): Outcome {
  if (!isSeated(g, playerId)) return fail('STALE_PLAYERS')
  const sheet = sheetOf(g.board, playerId)
  if (sheet.boxes[category] !== seen) return fail('STALE_TURN')
  if (!isCorrectable(sheet, category, points === null)) return fail('CORRECTION_NOT_ALLOWED')
  if (points !== null && !isAllowed(category, points)) return fail('INVALID_POINTS')
  const move = { number: g.nextMove, type: 'CORRECTED', playerId, category, before: seen } as const
  const next = withSheet(g.board, playerId, corrected(sheet, category, points))
  return logged(g, points === null ? move : { ...move, points }, settle(next, g.players))
}

/**
 * Reverts the move numbered `to` and every later one, also when the game has finished; `latest` is the most
 * recent move on the screen. The players stay as they are now, so the turn is settled again (Game.rewind).
 */
export function rewindLocal(g: LocalGame, to: number, latest: number): Outcome {
  const last = g.moves.at(-1)
  if (last === undefined) return fail('NOTHING_TO_UNDO')
  const index = g.moves.findIndex(({ move }) => move.number === to)
  if (last.move.number !== latest || index === -1) return fail('STALE_TURN')
  return done({ ...g, board: settle(g.moves[index].board, g.players), moves: g.moves.slice(0, index) })
}

/** Seats the players in `order`; `seen` is the order on the screen. Moves no turn and no score (Game.reorder). */
export function reorderLocal(g: LocalGame, order: string[], seen: string[]): Outcome {
  if (isFinished(g)) return fail('GAME_FINISHED')
  const upToDate = seen.length === g.players.length && g.players.every((p, i) => p.id === seen[i])
  const players = order.flatMap((id) => g.players.find((p) => p.id === id) ?? [])
  const samePlayers = order.length === g.players.length && new Set(players).size === g.players.length
  return upToDate && samePlayers ? done({ ...g, players }) : fail('STALE_PLAYERS')
}

/** Adds a player in the last seat, who owes a box for every round gone by (Game.addPlayer). */
export function addPlayerLocal(g: LocalGame, name: string): Outcome {
  const trimmed = name.trim()
  // The server refuses a bad name before it looks at the game.
  if (!isValidName(trimmed)) return fail('INVALID_PLAYER_NAME')
  if (isFinished(g)) return fail('GAME_FINISHED')
  const error = tableError([...g.players.map((p) => p.name), trimmed])
  if (error !== null) return fail(error)
  const players = [...g.players, { id: `p${g.nextPlayer}`, name: trimmed }]
  return done({ ...g, players, nextPlayer: g.nextPlayer + 1 })
}

/** Removes a player who has no move in the history and is not the last one left (Game.removePlayer). */
export function removePlayerLocal(g: LocalGame, playerId: string): Outcome {
  if (isFinished(g)) return fail('GAME_FINISHED')
  if (!isSeated(g, playerId)) return fail('STALE_PLAYERS')
  if (g.players.length === 1 || g.moves.some(({ move }) => move.playerId === playerId))
    return fail('PLAYER_NOT_REMOVABLE')
  return done({
    ...g,
    players: g.players.filter((p) => p.id !== playerId),
    board: remove(g.board, playerId, g.players),
    // The boards to rewind to must not name them either: a restored turn could be theirs.
    moves: g.moves.map((m) => ({ ...m, board: remove(m.board, playerId, g.players) })),
  })
}
