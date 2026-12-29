import { CATEGORIES, type Category } from '../game/types'
import { isComplete, type Board, type LocalMove, type Sheet } from './board'
import type { LocalGame } from './engine'
import { localResult, toView } from './view'

/** The board as saved before the move history: `current` is a seat, not a player. */
interface OldBoard {
  players: LocalGame['players']
  sheets: Record<string, Sheet>
  current: number
}

/** A whole game as saved before the move history, with the one move it could undo. */
interface OldGame extends OldBoard {
  last: {
    action:
      | { type: 'SCORED'; category: Category; points: number }
      | { type: 'EXTRA_YAMS'; crossOut: Category }
    playerId: string
    before: OldBoard
  } | null
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

const isCategory = (v: unknown) => CATEGORIES.some((c) => c === v)

/** Rounds, move numbers and player numbers all count from 1. */
const isCount = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 1

const isPlayer = (v: unknown): v is { id: string; name: string } =>
  isRecord(v) && typeof v.id === 'string' && typeof v.name === 'string'

function isSheet(v: unknown): boolean {
  if (!isRecord(v) || !isRecord(v.boxes)) return false
  const boxesOk = Object.entries(v.boxes).every(([c, n]) => isCategory(c) && typeof n === 'number')
  return boxesOk && (v.extraYams === null || isCategory(v.extraYams))
}

function isOldBoard(v: unknown): boolean {
  if (!isRecord(v) || !Array.isArray(v.players) || v.players.length === 0) return false
  const { players, sheets, current } = v
  if (!isRecord(sheets) || typeof current !== 'number') return false
  if (!Number.isInteger(current) || current < 0 || current >= players.length) return false
  return players.every((p: unknown) => isPlayer(p) && Object.hasOwn(sheets, p.id) && isSheet(sheets[p.id]))
}

function isOldAction(v: unknown): boolean {
  if (!isRecord(v)) return false
  if (v.type === 'SCORED') return isCategory(v.category) && typeof v.points === 'number'
  return v.type === 'EXTRA_YAMS' && isCategory(v.crossOut)
}

function isOldGame(v: unknown): v is OldGame {
  if (!isOldBoard(v) || !isRecord(v)) return false
  const { last } = v
  if (last === null) return true
  return isRecord(last) && typeof last.playerId === 'string' && isOldAction(last.action) && isOldBoard(last.before)
}

/** `ids` are the players in the game. A sheet may be missing: a player added late has none until they score. */
function isBoard(v: unknown, ids: unknown[]): boolean {
  if (!isRecord(v) || !isRecord(v.sheets) || !isRecord(v.turn)) return false
  const { round, played, current } = v.turn
  if (!isCount(round) || !ids.includes(current)) return false
  const playedOk = Array.isArray(played) && played.every((p) => ids.includes(p))
  return playedOk && Object.values(v.sheets).every(isSheet)
}

function isMove(v: unknown, ids: unknown[]): boolean {
  if (!isRecord(v) || !isCount(v.number) || !ids.includes(v.playerId) || !isCategory(v.category)) return false
  switch (v.type) {
    case 'SCORED':
      return typeof v.points === 'number'
    case 'EXTRA_YAMS':
      return true
    case 'CORRECTED':
      // No points means the box was emptied.
      return typeof v.before === 'number' && (v.points === undefined || typeof v.points === 'number')
    default:
      return false
  }
}

function isGame(v: unknown): v is LocalGame {
  if (!isRecord(v) || v.version !== 2 || !Array.isArray(v.players) || !Array.isArray(v.moves)) return false
  if (v.players.length === 0 || !v.players.every(isPlayer)) return false
  const ids = v.players.map((p) => p.id)
  return (
    isBoard(v.board, ids) &&
    v.moves.every((m: unknown) => isRecord(m) && isMove(m.move, ids) && isBoard(m.board, ids)) &&
    isCount(v.nextMove) &&
    isCount(v.nextPlayer)
  )
}

/**
 * The rotation used to be strict, so whoever sits before the current player has played this round, and the
 * current player has a box filled for every round before it.
 */
function convertBoard({ players, sheets, current }: OldBoard): Board {
  const ids = players.map((p) => p.id)
  const board = (round: number, played: string[], id: string): Board => ({
    sheets,
    turn: { round, played, current: id },
  })
  const finished = board(CATEGORIES.length, ids, ids[ids.length - 1])
  if (isComplete(finished, players)) return finished
  return board(Object.keys(sheets[ids[current]].boxes).length + 1, ids.slice(0, current), ids[current])
}

function convertLast({ action, playerId, before }: NonNullable<OldGame['last']>): LocalMove {
  const move: LocalMove['move'] =
    action.type === 'SCORED'
      ? { number: 1, type: 'SCORED', playerId, category: action.category, points: action.points }
      : { number: 1, type: 'EXTRA_YAMS', playerId, category: action.crossOut }
  return { move, board: convertBoard(before) }
}

function convert(old: OldGame): LocalGame {
  const moves = old.last === null ? [] : [convertLast(old.last)]
  return {
    version: 2,
    players: old.players,
    board: convertBoard(old),
    moves,
    nextMove: moves.length + 1,
    // The previous version numbered the players p1, p2... and could not remove any.
    nextPlayer: old.players.length + 1,
  }
}

/** The saved game, converted if the previous version saved it; null when there is none or it is broken. */
export function loadGame(raw: string | null): LocalGame | null {
  if (raw === null) return null
  try {
    const saved: unknown = JSON.parse(raw)
    const game = isGame(saved) ? saved : isOldGame(saved) ? convert(saved) : null
    if (game === null) return null
    // Safety net: a save that still cannot be rendered is discarded rather than crashing every reload.
    toView(game)
    localResult(game)
    return game
  } catch {
    return null
  }
}
