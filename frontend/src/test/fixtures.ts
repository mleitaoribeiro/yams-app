import type { GameResult, GameView, SheetView } from '../game/types'

const ANA = 'p-ana'
const BRUNO = 'p-bruno'
const CARLA = 'p-carla'

const players = [
  { id: ANA, name: 'Ana' },
  { id: BRUNO, name: 'Bruno' },
  { id: CARLA, name: 'Carla' },
]

const emptySheet = (playerId: string): SheetView => ({
  playerId,
  boxes: {},
  extraYams: null,
  upperTotal: 0,
  bonus: 0,
  lowerTotal: 0,
  total: 0,
})

const base = { id: 'g-1', joinCode: 'K7Q2MX', hostId: ANA }

export function lobbyView(): GameView {
  return { ...base, status: 'LOBBY', players, currentPlayerId: null, sheets: [], lastAction: null }
}

export function inProgressView(overrides: Partial<GameView> = {}): GameView {
  return {
    ...base,
    status: 'IN_PROGRESS',
    players,
    currentPlayerId: ANA,
    sheets: players.map((p) => emptySheet(p.id)),
    lastAction: null,
    ...overrides,
  }
}

export function finishedView(): GameView {
  const sheets: SheetView[] = [
    { ...emptySheet(ANA), upperTotal: 70, bonus: 35, lowerTotal: 150, total: 255 },
    { ...emptySheet(BRUNO), upperTotal: 50, lowerTotal: 120, total: 170 },
    { ...emptySheet(CARLA), upperTotal: 40, lowerTotal: 100, total: 140 },
  ]
  return { ...base, status: 'FINISHED', players, currentPlayerId: null, sheets, lastAction: null }
}

/** Ana and Bruno tie for first. */
export function resultWithTie(): GameResult {
  const sheets: SheetView[] = [
    { ...emptySheet(ANA), total: 200 },
    { ...emptySheet(BRUNO), total: 200 },
    { ...emptySheet(CARLA), total: 150 },
  ]
  return {
    standings: [
      { place: 1, playerId: ANA, name: 'Ana', total: 200 },
      { place: 1, playerId: BRUNO, name: 'Bruno', total: 200 },
      { place: 3, playerId: CARLA, name: 'Carla', total: 150 },
    ],
    sheets,
  }
}
