import { isAllowed } from '../game/rules'
import {
  CATEGORIES,
  UPPER,
  type Category,
  type GameResult,
  type GameView,
  type LastAction,
  type SheetView,
} from '../game/types'

/** The most players a game holds (Game.MaxPlayers in core). */
const MAX_PLAYERS = 20
const MAX_NAME_LENGTH = 20
const UPPER_BONUS_THRESHOLD = 63
const UPPER_BONUS_POINTS = 35
const EXTRA_YAMS_POINTS = 50

export type EngineError =
  | 'INVALID_PLAYER_NAME'
  | 'NAME_TAKEN'
  | 'GAME_FULL'
  | 'INVALID_POINTS'
  | 'CATEGORY_ALREADY_FILLED'
  | 'EXTRA_YAMS_NOT_ALLOWED'
  | 'GAME_FINISHED'
  | 'NOTHING_TO_UNDO'

export type Outcome = { ok: true; game: LocalGame } | { ok: false; error: EngineError }

interface Sheet {
  boxes: Partial<Record<Category, number>>
  extraYams: Category | null
}

/** The game without its undo information (what `before` holds). */
interface Snapshot {
  players: { id: string; name: string }[]
  sheets: Record<string, Sheet>
  current: number
}

type Action =
  | { type: 'SCORED'; category: Category; points: number }
  | { type: 'EXTRA_YAMS'; crossOut: Category }

/**
 * A whole offline game as a plain, JSON-serialisable object. `last` keeps the state before the most
 * recent action so it can be undone; the restored state has no `last`, so undo is one level deep
 * (Game.undo in core).
 */
export interface LocalGame extends Snapshot {
  last: { action: Action; playerId: string; before: Snapshot } | null
}

const isControl = (ch: string) => {
  const code = ch.codePointAt(0) ?? 0
  return code <= 0x1f || (code >= 0x7f && code <= 0x9f)
}

const fail = (error: EngineError): Outcome => ({ ok: false, error })

/** Trims and checks names like PlayerName.parse (1-20 chars, no control characters) and Game.join. */
export function newLocalGame(names: string[]): Outcome {
  if (names.length === 0) return fail('INVALID_PLAYER_NAME')
  const trimmed = names.map((n) => n.trim())
  for (const n of trimmed) {
    if (n.length === 0 || n.length > MAX_NAME_LENGTH || [...n].some((ch) => isControl(ch)))
      return fail('INVALID_PLAYER_NAME')
  }
  // Names are unique ignoring case (PlayerName.sameAs).
  if (new Set(trimmed.map((n) => n.toLowerCase())).size !== trimmed.length) return fail('NAME_TAKEN')
  if (trimmed.length > MAX_PLAYERS) return fail('GAME_FULL')
  const players = trimmed.map((name, i) => ({ id: `p${i + 1}`, name }))
  const sheets = Object.fromEntries(players.map((p) => [p.id, { boxes: {}, extraYams: null }]))
  return { ok: true, game: { players, sheets, current: 0, last: null } }
}

const isComplete = (s: Sheet) => CATEGORIES.every((c) => s.boxes[c] !== undefined)

function isFinished(g: Snapshot): boolean {
  return g.players.every((p) => isComplete(g.sheets[p.id]))
}

/**
 * Shared flow of Game.act: finished check, then the sheet change, then the turn passes or the game
 * finishes. Every player here exists, so `UnknownPlayer`/`StaleTurn` cannot happen.
 */
function act(g: LocalGame, change: (s: Sheet) => { action: Action; sheet: Sheet } | EngineError): Outcome {
  if (isFinished(g)) return fail('GAME_FINISHED')
  const player = g.players[g.current]
  const result = change(g.sheets[player.id])
  if (typeof result === 'string') return fail(result)
  const before: Snapshot = {
    players: g.players,
    sheets: g.sheets,
    current: g.current,
  }
  const sheets = { ...g.sheets, [player.id]: result.sheet }
  // Every action fills exactly one box, so everyone takes 13 actions and no sheet completes early.
  const current = (g.current + 1) % g.players.length
  return {
    ok: true,
    game: {
      players: g.players,
      sheets,
      current,
      last: { action: result.action, playerId: player.id, before },
    },
  }
}

/** Points are validated before the box is checked (Game.score: Points.validate, then fill). */
export function scoreLocal(g: LocalGame, category: Category, points: number): Outcome {
  return act(g, (sheet) => {
    if (!isAllowed(category, points)) return 'INVALID_POINTS'
    if (sheet.boxes[category] !== undefined) return 'CATEGORY_ALREADY_FILLED'
    return {
      action: { type: 'SCORED', category, points },
      sheet: { ...sheet, boxes: { ...sheet.boxes, [category]: points } },
    }
  })
}

/**
 * +50 and `crossOut` set to 0; needs Yams = 50, unused extra Yams, and an empty box other than Yams
 * (ScoreSheet.applyExtraYams).
 */
export function extraYamsLocal(g: LocalGame, crossOut: Category): Outcome {
  return act(g, (sheet) => {
    const allowed =
      sheet.boxes.YAMS === 50 &&
      sheet.extraYams === null &&
      crossOut !== 'YAMS' &&
      sheet.boxes[crossOut] === undefined
    if (!allowed) return 'EXTRA_YAMS_NOT_ALLOWED'
    return {
      action: { type: 'EXTRA_YAMS', crossOut },
      sheet: { boxes: { ...sheet.boxes, [crossOut]: 0 }, extraYams: crossOut },
    }
  })
}

/** Reverts the most recent action, also when the game has finished (Game.undo). */
export function undoLocal(g: LocalGame): Outcome {
  if (g.last === null) return fail('NOTHING_TO_UNDO')
  return { ok: true, game: { ...g.last.before, last: null } }
}

function sheetView(playerId: string, sheet: Sheet): SheetView {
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
  }
}

function lastView(last: NonNullable<LocalGame['last']>): LastAction {
  const { action, playerId } = last
  return action.type === 'SCORED'
    ? {
        type: 'SCORED',
        playerId,
        enteredBy: playerId,
        category: action.category,
        points: action.points,
      }
    : {
        type: 'EXTRA_YAMS',
        playerId,
        enteredBy: playerId,
        crossOut: action.crossOut,
      }
}

/** The same snapshot shape the server sends; the first player is the host. */
export function toView(g: LocalGame): GameView {
  const finished = isFinished(g)
  return {
    id: 'local',
    joinCode: '',
    status: finished ? 'FINISHED' : 'IN_PROGRESS',
    hostId: g.players[0].id,
    players: g.players,
    currentPlayerId: finished ? null : g.players[g.current].id,
    sheets: g.players.map((p) => sheetView(p.id, g.sheets[p.id])),
    lastAction: g.last === null ? null : lastView(g.last),
  }
}

/** Final standings, best first; tied players share a place and the next place is skipped (Game.ranking). */
export function localResult(g: LocalGame): GameResult | null {
  if (!isFinished(g)) return null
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
