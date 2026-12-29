import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  addPlayer,
  ApiError,
  cancelGame,
  correct,
  createGame,
  extraYams,
  removePlayer,
  reorder,
  rewind,
  scoreBox,
} from './client'

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  vi.unstubAllGlobals()
})

const turn = { playerId: 'p-ana', catchUp: false, seen: 3 }

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

describe('REST client', () => {
  it('scoreBox posts the score with the player token', async () => {
    fetchMock.mockResolvedValue(json(200, { id: 'g-1' }))
    const result = await scoreBox('g-1', 'tok', turn, 'FULL_HOUSE', 25)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/v1/games/g-1/scores')
    expect(init.method).toBe('POST')
    expect(init.headers['X-Player-Token']).toBe('tok')
    expect(JSON.parse(init.body)).toEqual({
      playerId: 'p-ana',
      category: 'FULL_HOUSE',
      points: 25,
      catchUp: false,
      round: 3,
    })
    expect(result).toEqual({ id: 'g-1' })
  })

  const behind = { playerId: 'p-ana', catchUp: true, seen: 2 }
  it.each([
    [
      'a catch-up score',
      () => scoreBox('g-1', 'tok', behind, 'ONES', 3),
      'POST',
      '/scores',
      { playerId: 'p-ana', category: 'ONES', points: 3, catchUp: true, owed: 2 },
    ],
    [
      'an extra Yams on a turn',
      () => extraYams('g-1', 'tok', turn, 'CHANCE'),
      'POST',
      '/extra-yams',
      { playerId: 'p-ana', crossOut: 'CHANCE', catchUp: false, round: 3 },
    ],
    [
      'an extra Yams caught up',
      () => extraYams('g-1', 'tok', behind, 'CHANCE'),
      'POST',
      '/extra-yams',
      { playerId: 'p-ana', crossOut: 'CHANCE', catchUp: true, owed: 2 },
    ],
    [
      'a replacement',
      () => correct('g-1', 'tok', 'p-ana', 'ONES', 3, 4),
      'POST',
      '/corrections',
      { playerId: 'p-ana', category: 'ONES', seen: 3, points: 4 },
    ],
    [
      'a deletion, with its null points',
      () => correct('g-1', 'tok', 'p-ana', 'ONES', 3, null),
      'POST',
      '/corrections',
      { playerId: 'p-ana', category: 'ONES', seen: 3, points: null },
    ],
    ['a rewind', () => rewind('g-1', 'tok', 3, 5), 'POST', '/rewind', { to: 3, latest: 5 }],
    [
      'a new order',
      () => reorder('g-1', 'tok', ['b', 'a'], ['a', 'b']),
      'PUT',
      '/order',
      { playerIds: ['b', 'a'], seen: ['a', 'b'] },
    ],
    ['a new player', () => addPlayer('g-1', 'tok', 'Avó'), 'POST', '/players', { playerName: 'Avó' }],
    ['a removal', () => removePlayer('g-1', 'tok', 'p/x'), 'DELETE', '/players/p%2Fx', undefined],
  ])('sends %s', async (_, call, method, path, body) => {
    fetchMock.mockResolvedValue(json(200, {}))
    await call()
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(`/api/v1/games/g-1${path}`)
    expect(init.method).toBe(method)
    expect(init.headers['X-Player-Token']).toBe('tok')
    expect(init.body === undefined ? undefined : JSON.parse(init.body)).toEqual(body)
  })

  it('cancelGame posts to the cancel route with the player token', async () => {
    fetchMock.mockResolvedValue(json(200, { id: 'g-1', status: 'CANCELLED' }))
    const result = await cancelGame('g-1', 'tok')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/v1/games/g-1/cancel')
    expect(init.method).toBe('POST')
    expect(init.headers['X-Player-Token']).toBe('tok')
    expect(result).toEqual({ id: 'g-1', status: 'CANCELLED' })
  })

  it('turns an error body into an ApiError', async () => {
    fetchMock.mockResolvedValue(json(409, { code: 'STALE_TURN', details: {} }))
    const err = await scoreBox('g', 't', turn, 'ONES', 1).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).code).toBe('STALE_TURN')
    expect((err as ApiError).status).toBe(409)
  })

  it('maps a non-JSON failure to INTERNAL_ERROR', async () => {
    fetchMock.mockResolvedValue(new Response('<html>bad gateway</html>', { status: 502 }))
    const err = await scoreBox('g', 't', turn, 'ONES', 1).catch((e: unknown) => e)
    expect((err as ApiError).code).toBe('INTERNAL_ERROR')
    expect((err as ApiError).status).toBe(502)
  })

  it('maps a network failure to NETWORK', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const err = await scoreBox('g', 't', turn, 'ONES', 1).catch((e: unknown) => e)
    expect((err as ApiError).code).toBe('NETWORK')
    expect((err as ApiError).status).toBe(0)
  })

  it('createGame sends no token header', async () => {
    fetchMock.mockResolvedValue(json(201, { gameId: 'g' }))
    await createGame('Ana')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/v1/games')
    expect(init.body).toBe('{"playerName":"Ana"}')
    expect(init.headers['X-Player-Token']).toBeUndefined()
  })
})
