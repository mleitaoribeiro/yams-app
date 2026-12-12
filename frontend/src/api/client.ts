import type { Category, GameResult, GameView, Joined } from '../game/types'

/** A failed API call. Network failures use `code: 'NETWORK'` and `status: 0`. */
export class ApiError extends Error {
  code: string
  status: number
  details: Record<string, unknown>

  constructor(code: string, status: number, details: Record<string, unknown> = {}) {
    super(code)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.details = details
  }
}

const BASE = '/api/v1'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function parseBody(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    return undefined
  }
}

async function request<T>(method: string, path: string, token?: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token !== undefined) headers['X-Player-Token'] = token

  let response: Response
  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError('NETWORK', 0)
  }

  const data = await parseBody(response)
  if (!response.ok) {
    if (isRecord(data) && typeof data.code === 'string') {
      throw new ApiError(data.code, response.status, isRecord(data.details) ? data.details : {})
    }
    throw new ApiError('INTERNAL_ERROR', response.status)
  }
  if (data === undefined) throw new ApiError('INTERNAL_ERROR', response.status)
  return data as T
}

const game = (gameId: string) => `/games/${encodeURIComponent(gameId)}`

export const createGame = (playerName: string) =>
  request<Joined>('POST', '/games', undefined, { playerName })

export const joinGame = (joinCode: string, playerName: string) =>
  request<Joined>('POST', '/games/join', undefined, { joinCode, playerName })

export const getGame = (gameId: string, token: string) => request<GameView>('GET', game(gameId), token)

export const startGame = (gameId: string, token: string) =>
  request<GameView>('POST', `${game(gameId)}/start`, token)

export const cancelGame = (gameId: string, token: string) =>
  request<GameView>('POST', `${game(gameId)}/cancel`, token)

export const scoreBox = (gameId: string, token: string, playerId: string, category: Category, points: number) =>
  request<GameView>('POST', `${game(gameId)}/scores`, token, { playerId, category, points })

export const extraYams = (gameId: string, token: string, playerId: string, crossOut: Category) =>
  request<GameView>('POST', `${game(gameId)}/extra-yams`, token, { playerId, crossOut })

export const undo = (gameId: string, token: string, playerId: string) =>
  request<GameView>('POST', `${game(gameId)}/undo`, token, { playerId })

export const getResult = (gameId: string, token: string) =>
  request<GameResult>('GET', `${game(gameId)}/result`, token)
