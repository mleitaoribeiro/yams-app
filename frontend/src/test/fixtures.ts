import { vi } from 'vitest'
import type { GameActions } from '../game/actions'
import type { GameResult, GameView, Move, SheetView } from '../game/types'

const ANA = 'p-ana'
const BRUNO = 'p-bruno'
const CARLA = 'p-carla'

const players = [
  { id: ANA, name: 'Ana', hasPhone: true },
  { id: BRUNO, name: 'Bruno', hasPhone: true },
  { id: CARLA, name: 'Carla', hasPhone: true },
]

const emptySheet = (playerId: string): SheetView => ({
  playerId,
  boxes: {},
  extraYams: null,
  upperTotal: 0,
  bonus: 0,
  lowerTotal: 0,
  total: 0,
  owed: 0,
})

const base = { id: 'g-1', joinCode: 'K7Q2MX', hostId: ANA, moves: [] }

/** A history whose latest move is numbered `number`. */
export const movesUpTo = (number: number): Move[] => [
  { number, type: 'SCORED', playerId: ANA, enteredBy: ANA, category: 'CHANCE', points: 22 },
]

export function lobbyView(): GameView {
  return { ...base, status: 'LOBBY', players, currentPlayerId: null, sheets: [], lastAction: null, round: null }
}

export function inProgressView(overrides: Partial<GameView> = {}): GameView {
  return {
    ...base,
    status: 'IN_PROGRESS',
    players,
    currentPlayerId: ANA,
    sheets: players.map((p) => emptySheet(p.id)),
    lastAction: null,
    round: 1,
    ...overrides,
  }
}

/** `view` with one player's sheet changed. */
export function patchSheet(view: GameView, playerId: string, patch: Partial<SheetView>): GameView {
  return { ...view, sheets: view.sheets.map((s) => (s.playerId === playerId ? { ...s, ...patch } : s)) }
}

export function cancelledView(): GameView {
  return { ...base, status: 'CANCELLED', players, currentPlayerId: null, sheets: [], lastAction: null, round: null }
}

export function finishedView(): GameView {
  const sheets: SheetView[] = [
    { ...emptySheet(ANA), upperTotal: 70, bonus: 35, lowerTotal: 150, total: 255 },
    { ...emptySheet(BRUNO), upperTotal: 50, lowerTotal: 120, total: 170 },
    { ...emptySheet(CARLA), upperTotal: 40, lowerTotal: 100, total: 140 },
  ]
  return { ...base, status: 'FINISHED', players, currentPlayerId: null, sheets, lastAction: null, round: 13 }
}

/** Bruno wins; Ana and Carla tie for second. Totals are the sum of their parts. */
export function resultWithTie(): GameResult {
  const sheets: SheetView[] = [
    { ...emptySheet(ANA), upperTotal: 70, bonus: 35, lowerTotal: 125, total: 230 },
    { ...emptySheet(BRUNO), upperTotal: 80, bonus: 35, lowerTotal: 126, total: 241 },
    { ...emptySheet(CARLA), upperTotal: 55, lowerTotal: 175, total: 230 },
  ]
  return {
    standings: [
      { place: 1, playerId: BRUNO, name: 'Bruno', total: 241 },
      { place: 2, playerId: ANA, name: 'Ana', total: 230 },
      { place: 2, playerId: CARLA, name: 'Carla', total: 230 },
    ],
    sheets,
  }
}

/** Commands that succeed and change nothing. */
export const fakeActions = (overrides: Partial<GameActions> = {}): GameActions => ({
  score: vi.fn().mockResolvedValue(undefined),
  extraYams: vi.fn().mockResolvedValue(undefined),
  correct: vi.fn().mockResolvedValue(undefined),
  rewind: vi.fn().mockResolvedValue(undefined),
  reorder: vi.fn().mockResolvedValue(undefined),
  addPlayer: vi.fn().mockResolvedValue(undefined),
  removePlayer: vi.fn().mockResolvedValue(undefined),
  pending: false,
  ...overrides,
})

/** `view` with Bruno added by name instead of from his own phone. */
export const brunoWithoutPhone = (view: GameView): GameView => ({
  ...view,
  players: view.players.map((p) => (p.id === BRUNO ? { ...p, hasPhone: false } : p)),
})
