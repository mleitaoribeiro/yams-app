import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, cancelGame, createGame, scoreBox } from './client'

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  vi.unstubAllGlobals()
})

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

describe('REST client', () => {
  it('scoreBox posts the score with the player token', async () => {
    fetchMock.mockResolvedValue(json(200, { id: 'g-1' }))
    const result = await scoreBox('g-1', 'tok', 'p-ana', 'FULL_HOUSE', 25)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/v1/games/g-1/scores')
    expect(init.method).toBe('POST')
    expect(init.headers['X-Player-Token']).toBe('tok')
    expect(init.body).toBe('{"playerId":"p-ana","category":"FULL_HOUSE","points":25}')
    expect(result).toEqual({ id: 'g-1' })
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
    const err = await scoreBox('g', 't', 'p', 'ONES', 1).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).code).toBe('STALE_TURN')
    expect((err as ApiError).status).toBe(409)
  })

  it('maps a non-JSON failure to INTERNAL_ERROR', async () => {
    fetchMock.mockResolvedValue(new Response('<html>bad gateway</html>', { status: 502 }))
    const err = await scoreBox('g', 't', 'p', 'ONES', 1).catch((e: unknown) => e)
    expect((err as ApiError).code).toBe('INTERNAL_ERROR')
    expect((err as ApiError).status).toBe(502)
  })

  it('maps a network failure to NETWORK', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const err = await scoreBox('g', 't', 'p', 'ONES', 1).catch((e: unknown) => e)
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
