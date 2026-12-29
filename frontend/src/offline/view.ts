import {
  CATEGORIES,
  UPPER,
  type Category,
  type GameResult,
  type GameView,
  type LastAction,
  type Move,
  type SheetView,
} from '../game/types'
import { isComplete, owed, sheetOf, type Board, type LocalMove } from './board'
import type { LocalGame } from './engine'

const UPPER_BONUS_THRESHOLD = 63
const UPPER_BONUS_POINTS = 35
const EXTRA_YAMS_POINTS = 50

function sheetView(playerId: string, board: Board): SheetView {
  const sheet = sheetOf(board, playerId)
  const sum = (cs: readonly Category[]) => cs.reduce((acc, c) => acc + (sheet.boxes[c] ?? 0), 0)
  const upperTotal = sum(UPPER)
  // The bonus is 0 while pending and when missed, like ScoreSheet.bonus.
  const bonus = upperTotal >= UPPER_BONUS_THRESHOLD ? UPPER_BONUS_POINTS : 0
  const lowerTotal =
    sum(CATEGORIES.filter((c) => !UPPER.includes(c))) + (sheet.extraYams === null ? 0 : EXTRA_YAMS_POINTS)
  return {
    playerId,
    boxes: sheet.boxes,
    extraYams: sheet.extraYams === null ? null : { crossOut: sheet.extraYams },
    upperTotal,
    bonus,
    lowerTotal,
    total: upperTotal + bonus + lowerTotal,
    owed: owed(board, playerId),
  }
}

const moveView = ({ move }: LocalMove): Move => ({ ...move, enteredBy: move.playerId })

/** The latest move, unless there is none or it is a correction, which `lastAction` cannot describe. */
function lastView(last: Move | undefined): LastAction | null {
  if (last === undefined || last.type === 'CORRECTED') return null
  const { playerId, enteredBy, category } = last
  return last.type === 'SCORED'
    ? { type: 'SCORED', playerId, enteredBy, category, points: last.points }
    : { type: 'EXTRA_YAMS', playerId, enteredBy, crossOut: category }
}

/** The same snapshot shape the server sends; offline there is no host, so the first seat stands in. */
export function toView(g: LocalGame): GameView {
  const finished = isComplete(g.board, g.players)
  const moves = g.moves.map(moveView)
  return {
    id: 'local',
    joinCode: '',
    status: finished ? 'FINISHED' : 'IN_PROGRESS',
    hostId: g.players[0].id,
    players: g.players.map((p) => ({ ...p, hasPhone: false })),
    currentPlayerId: finished ? null : g.board.turn.current,
    sheets: g.players.map((p) => sheetView(p.id, g.board)),
    lastAction: lastView(moves.at(-1)),
    round: g.board.turn.round,
    moves,
  }
}

/** Final standings, best first; tied players share a place and the next place is skipped (Game.ranking). */
export function localResult(g: LocalGame): GameResult | null {
  if (!isComplete(g.board, g.players)) return null
  const sheets = toView(g).sheets
  const rows = g.players
    .map((p, i) => ({ playerId: p.id, name: p.name, total: sheets[i].total }))
    .sort((a, b) => b.total - a.total)
  return {
    standings: rows.map((r) => ({
      ...r,
      place: rows.findIndex((o) => o.total === r.total) + 1,
    })),
    sheets,
  }
}
