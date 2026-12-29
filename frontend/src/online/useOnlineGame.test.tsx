import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../api/client'
import { FakeSocket } from '../test/fakeSocket'
import type { GameResult, GameView } from '../game/types'
import { cancelledView, finishedView, inProgressView, lobbyView, movesUpTo, resultWithTie } from '../test/fixtures'
import { useOnlineGame, type OnlineGame } from './useOnlineGame'

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>()
  return {
    ApiError: actual.ApiError,
    createGame: vi.fn(),
    joinGame: vi.fn(),
    getGame: vi.fn(),
    startGame: vi.fn(),
    cancelGame: vi.fn(),
    scoreBox: vi.fn(),
    extraYams: vi.fn(),
    correct: vi.fn(),
    rewind: vi.fn(),
    reorder: vi.fn(),
    addPlayer: vi.fn(),
    removePlayer: vi.fn(),
    getResult: vi.fn(),
  }
})

const m = vi.mocked(api)
const stored = { gameId: 'g-1', playerId: 'p-ana', playerToken: 'tok' }

beforeEach(() => {
  localStorage.clear()
  FakeSocket.reset()
  vi.stubGlobal('WebSocket', FakeSocket)
  vi.resetAllMocks()
  localStorage.setItem('yams.session', JSON.stringify(stored))
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const turn = { playerId: 'p-ana', catchUp: false, seen: 1 }

async function loaded(view: GameView) {
  m.getGame.mockResolvedValue(view)
  const hook = renderHook(() => useOnlineGame())
  await waitFor(() => expect(hook.result.current.state.view).not.toBeNull())
  return hook.result
}

describe('useOnlineGame', () => {
  it('clears the session and reports gone when the game no longer exists', async () => {
    m.getGame.mockRejectedValue(new api.ApiError('UNKNOWN_GAME', 404))
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.gone).toBe(true))
    expect(localStorage.getItem('yams.session')).toBeNull()
    expect(result.current.state.session).toBeNull()
  })

  // The screen moved on after the player acted: what they saw is still what is sent.
  it('sends what the screen showed, not the newest view', async () => {
    const newer = inProgressView({ currentPlayerId: 'p-bruno', round: 4, moves: movesUpTo(9) })
    const result = await loaded(newer)
    const behind = { playerId: 'p-carla', catchUp: true, seen: 2 }
    for (const call of [m.scoreBox, m.extraYams, m.correct, m.rewind, m.reorder]) call.mockResolvedValue(newer)
    await act(() => result.current.actions.score(turn, 'FULL_HOUSE', 25))
    await act(() => result.current.actions.extraYams(behind, 'CHANCE'))
    await act(() => result.current.actions.correct('p-ana', 'ONES', 3, null))
    await act(() => result.current.actions.rewind(3, 5))
    await act(() => result.current.actions.reorder(['p-bruno', 'p-ana'], ['p-ana', 'p-bruno']))
    expect(m.scoreBox).toHaveBeenCalledWith('g-1', 'tok', turn, 'FULL_HOUSE', 25)
    expect(m.extraYams).toHaveBeenCalledWith('g-1', 'tok', behind, 'CHANCE')
    expect(m.correct).toHaveBeenCalledWith('g-1', 'tok', 'p-ana', 'ONES', 3, null)
    expect(m.rewind).toHaveBeenCalledWith('g-1', 'tok', 3, 5)
    expect(m.reorder).toHaveBeenCalledWith('g-1', 'tok', ['p-bruno', 'p-ana'], ['p-ana', 'p-bruno'])
    expect(result.current.state.pending).toBe(false)
  })

  it('moves, adds and removes players in the waiting room', async () => {
    const result = await loaded(lobbyView())
    for (const call of [m.reorder, m.addPlayer, m.removePlayer]) call.mockResolvedValue(lobbyView())
    await act(() => result.current.actions.reorder(['p-bruno', 'p-ana'], ['p-ana', 'p-bruno']))
    await act(() => result.current.actions.addPlayer('Avó'))
    await act(() => result.current.actions.removePlayer('p-carla'))
    expect(m.reorder).toHaveBeenCalledTimes(1)
    expect(m.addPlayer).toHaveBeenCalledWith('g-1', 'tok', 'Avó')
    expect(m.removePlayer).toHaveBeenCalledWith('g-1', 'tok', 'p-carla')
  })

  it.each(['STALE_TURN', 'STALE_PLAYERS', 'PLAYER_NOT_REMOVABLE', 'CATEGORY_ALREADY_FILLED'])(
    '%s shows the message and reloads the game once',
    async (code) => {
      const result = await loaded(inProgressView())
      m.removePlayer.mockRejectedValue(new api.ApiError(code, 409))
      m.getGame.mockClear()
      m.getGame.mockResolvedValue(inProgressView({ currentPlayerId: 'p-bruno' }))
      await act(() => result.current.actions.removePlayer('p-carla'))
      expect(result.current.state.error?.key).toBe(`error.${code}`)
      expect(m.getGame).toHaveBeenCalledTimes(1)
      expect(result.current.state.view?.currentPlayerId).toBe('p-bruno')
      expect(result.current.state.session).not.toBeNull()
    },
  )

  it('fetches the result once when a pushed view is finished', async () => {
    m.getGame.mockResolvedValue(inProgressView())
    m.getResult.mockResolvedValue(resultWithTie())
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    act(() => {
      FakeSocket.instances[0]?.open()
      FakeSocket.instances[0]?.message(JSON.stringify(finishedView()))
    })
    await waitFor(() => expect(result.current.state.result).not.toBeNull())
    expect(m.getResult).toHaveBeenCalledTimes(1)
  })

  it('give-up check on NETWORK keeps the session', async () => {
    m.getGame.mockResolvedValue(inProgressView())
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    m.getGame.mockRejectedValue(new api.ApiError('NETWORK', 0))
    act(() => FakeSocket.instances[0]?.close())
    await waitFor(() => expect(m.getGame).toHaveBeenCalledTimes(2))
    await act(() => Promise.resolve())
    expect(result.current.state.gone).toBe(false)
    expect(localStorage.getItem('yams.session')).not.toBeNull()
  })

  it.each(['UNAUTHORIZED', 'UNKNOWN_PLAYER'])('give-up check on %s clears the session', async (code) => {
    m.getGame.mockResolvedValue(inProgressView())
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    m.getGame.mockRejectedValue(new api.ApiError(code, 401))
    act(() => FakeSocket.instances[0]?.close())
    await waitFor(() => expect(result.current.state.gone).toBe(true))
    expect(localStorage.getItem('yams.session')).toBeNull()
  })

  it('fetches the result again after a later finish and drops it when undone', async () => {
    m.getGame.mockResolvedValue(inProgressView())
    m.getResult.mockResolvedValue(resultWithTie())
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    const push = (v: unknown) => act(() => FakeSocket.instances[0]?.message(JSON.stringify(v)))
    push(finishedView())
    await waitFor(() => expect(result.current.state.result).not.toBeNull())
    push(inProgressView())
    await waitFor(() => expect(result.current.state.result).toBeNull())
    push(finishedView())
    await waitFor(() => expect(m.getResult).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(result.current.state.result).not.toBeNull())
  })

  it('ignores a second command while one is pending', async () => {
    m.getGame.mockResolvedValue(inProgressView())
    let resolve: (v: GameView) => void = () => {}
    m.scoreBox.mockReturnValue(new Promise<GameView>((r) => (resolve = r)))
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    let first: Promise<void> = Promise.resolve()
    await act(async () => {
      first = result.current.actions.score(turn, 'ONES', 3)
      await result.current.actions.score(turn, 'TWOS', 4)
    })
    expect(m.scoreBox).toHaveBeenCalledTimes(1)
    await act(async () => {
      resolve(inProgressView())
      await first
    })
    expect(result.current.state.pending).toBe(false)
  })

  it('a pushed view does not clear pending', async () => {
    m.getGame.mockResolvedValue(inProgressView())
    m.scoreBox.mockReturnValue(new Promise<GameView>(() => {}))
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    act(() => void result.current.actions.score(turn, 'ONES', 3))
    expect(result.current.state.pending).toBe(true)
    act(() => FakeSocket.instances[0]?.message(JSON.stringify(inProgressView())))
    expect(result.current.state.pending).toBe(true)
  })

  it('an unexpected rejection clears pending and shows a generic error', async () => {
    m.getGame.mockResolvedValue(inProgressView())
    m.scoreBox.mockRejectedValue(new TypeError('boom'))
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    await act(() => result.current.actions.score(turn, 'ONES', 3))
    expect(result.current.state.pending).toBe(false)
    expect(result.current.state.error?.key).toBe('error.unknown')
  })

  it('a failed result fetch leaves pending alone', async () => {
    m.getGame.mockResolvedValue(inProgressView())
    m.getResult.mockRejectedValue(new api.ApiError('NETWORK', 0))
    m.scoreBox.mockReturnValue(new Promise<GameView>(() => {}))
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    act(() => void result.current.actions.score(turn, 'ONES', 3))
    act(() => FakeSocket.instances[0]?.message(JSON.stringify(finishedView())))
    await waitFor(() => expect(m.getResult).toHaveBeenCalled())
    await waitFor(() => expect(result.current.state.error?.key).toBe('error.NETWORK'))
    expect(result.current.state.pending).toBe(true)
  })

  it('retries the result after a failed fetch, on reconnect and on a new pushed view', async () => {
    m.getGame.mockResolvedValue(finishedView())
    m.getResult.mockRejectedValueOnce(new api.ApiError('NETWORK', 0)).mockResolvedValue(resultWithTie())
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(m.getResult).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(result.current.state.error?.key).toBe('error.NETWORK'))
    expect(result.current.state.result).toBeNull()
    act(() => FakeSocket.instances[0]?.open())
    await waitFor(() => expect(result.current.state.result).not.toBeNull())
    expect(m.getResult).toHaveBeenCalledTimes(2)
  })

  it('retries the result when a new finished view is pushed', async () => {
    m.getGame.mockResolvedValue(finishedView())
    m.getResult.mockRejectedValueOnce(new api.ApiError('NETWORK', 0)).mockResolvedValue(resultWithTie())
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(m.getResult).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(result.current.state.error).not.toBeNull())
    act(() => FakeSocket.instances[0]?.message(JSON.stringify(finishedView())))
    await waitFor(() => expect(result.current.state.result).not.toBeNull())
    expect(m.getResult).toHaveBeenCalledTimes(2)
  })

  it('does not refetch a result it already holds', async () => {
    m.getGame.mockResolvedValue(finishedView())
    m.getResult.mockResolvedValue(resultWithTie())
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.result).not.toBeNull())
    act(() => {
      FakeSocket.instances[0]?.open()
      FakeSocket.instances[0]?.message(JSON.stringify(finishedView()))
    })
    expect(m.getResult).toHaveBeenCalledTimes(1)
  })

  describe('a finished game that changes', () => {
    const finishedAt = (latest: number) => inProgressView({ status: 'FINISHED', moves: movesUpTo(latest) })
    const newer = { ...resultWithTie(), standings: [] }
    const push = (v: GameView) => act(() => FakeSocket.instances[0]?.message(JSON.stringify(v)))

    async function ranked() {
      m.getResult.mockResolvedValueOnce(resultWithTie())
      const result = await loaded(finishedAt(5))
      await waitFor(() => expect(result.current.state.resultFor).toBe(5))
      return result
    }

    it('keeps the old ranking until the new one arrives', async () => {
      const result = await ranked()
      let resolve: (r: GameResult) => void = () => {}
      m.getResult.mockReturnValue(new Promise<GameResult>((r) => (resolve = r)))
      push(finishedAt(6))
      expect(m.getResult).toHaveBeenCalledTimes(2)
      expect(result.current.state.result).toEqual(resultWithTie())
      await act(async () => resolve(newer))
      expect(result.current.state.result).toEqual(newer)
      expect(result.current.state.resultFor).toBe(6)
    })

    it('tries again on reconnect and on a new view after a failed refetch', async () => {
      const result = await ranked()
      m.getResult.mockRejectedValue(new api.ApiError('NETWORK', 0))
      push(finishedAt(6))
      await waitFor(() => expect(result.current.state.error?.key).toBe('error.NETWORK'))
      expect(result.current.state.result).toEqual(resultWithTie())
      act(() => FakeSocket.instances[0]?.open())
      await waitFor(() => expect(m.getResult).toHaveBeenCalledTimes(3))
      m.getResult.mockResolvedValue(newer)
      push(finishedAt(6))
      await waitFor(() => expect(result.current.state.resultFor).toBe(6))
    })

    it('ignores a slow ranking of an older state', async () => {
      const result = await ranked()
      let resolveOld: (r: GameResult) => void = () => {}
      m.getResult.mockReturnValueOnce(new Promise<GameResult>((r) => (resolveOld = r))).mockResolvedValue(newer)
      push(finishedAt(6))
      push(finishedAt(7))
      await waitFor(() => expect(result.current.state.resultFor).toBe(7))
      await act(async () => resolveOld(resultWithTie()))
      expect(result.current.state.result).toEqual(newer)
      expect(result.current.state.resultFor).toBe(7)
    })
  })

  it('a gone code on the stale-turn refresh clears the session', async () => {
    m.getGame.mockResolvedValueOnce(inProgressView())
    m.scoreBox.mockRejectedValue(new api.ApiError('STALE_TURN', 409))
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    m.getGame.mockRejectedValue(new api.ApiError('UNKNOWN_GAME', 404))
    await act(() => result.current.actions.score(turn, 'ONES', 3))
    expect(result.current.state.gone).toBe(true)
    expect(localStorage.getItem('yams.session')).toBeNull()
  })

  it('a late getGame reply does not overwrite a newer pushed view', async () => {
    let resolve: (v: GameView) => void = () => {}
    m.getGame.mockReturnValue(new Promise<GameView>((r) => (resolve = r)))
    const { result } = renderHook(() => useOnlineGame())
    act(() => FakeSocket.instances[0]?.message(JSON.stringify(inProgressView({ currentPlayerId: 'p-bruno' }))))
    await act(async () => resolve(inProgressView({ currentPlayerId: 'p-ana' })))
    expect(result.current.state.view?.currentPlayerId).toBe('p-bruno')
  })

  it('a session change closes the old socket', async () => {
    m.getGame.mockResolvedValue(inProgressView())
    m.joinGame.mockResolvedValue({ gameId: 'g-2', joinCode: 'ABCDEF', playerId: 'p-x', playerToken: 't2' })
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    await act(() => result.current.join('ABCDEF', 'Xavier'))
    expect(FakeSocket.instances[0]?.closed).toBe(true)
    expect(FakeSocket.instances).toHaveLength(2)
  })

  it('create saves the session and opens the game; leave clears it and closes the socket', async () => {
    localStorage.clear()
    m.createGame.mockResolvedValue({ gameId: 'g-1', joinCode: 'K7Q2MX', playerId: 'p-ana', playerToken: 'tok' })
    m.getGame.mockResolvedValue(inProgressView())
    const { result } = renderHook(() => useOnlineGame())
    await act(() => result.current.create('Ana'))
    expect(JSON.parse(localStorage.getItem('yams.session') ?? 'null')).toEqual(stored)
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    const socket = FakeSocket.instances[0]
    act(() => result.current.leave())
    expect(localStorage.getItem('yams.session')).toBeNull()
    expect(result.current.state.session).toBeNull()
    expect(socket?.closed).toBe(true)
  })

  it('exit closes the socket but keeps the session, marked left with the join code', async () => {
    m.getGame.mockResolvedValue(inProgressView())
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    act(() => result.current.exit())
    expect(FakeSocket.instances[0]?.closed).toBe(true)
    expect(result.current.state.view).toBeNull()
    expect(result.current.state.session).toEqual({ ...stored, joinCode: 'K7Q2MX', left: true })
    expect(JSON.parse(localStorage.getItem('yams.session') ?? 'null')).toEqual({
      ...stored,
      joinCode: 'K7Q2MX',
      left: true,
    })
  })

  it('does not connect while the stored session is left, and resume connects and shows the game now', async () => {
    localStorage.setItem('yams.session', JSON.stringify({ ...stored, joinCode: 'K7Q2MX', left: true }))
    m.getGame.mockResolvedValue(inProgressView({ currentPlayerId: 'p-bruno' }))
    const { result } = renderHook(() => useOnlineGame())
    expect(result.current.state.session?.left).toBe(true)
    expect(m.getGame).not.toHaveBeenCalled()
    expect(FakeSocket.instances).toHaveLength(0)
    act(() => result.current.resume())
    await waitFor(() => expect(result.current.state.view?.currentPlayerId).toBe('p-bruno'))
    expect(FakeSocket.instances).toHaveLength(1)
    expect(JSON.parse(localStorage.getItem('yams.session') ?? 'null')).toEqual({ ...stored, joinCode: 'K7Q2MX' })
  })

  it('resuming a game that is gone clears the session', async () => {
    localStorage.setItem('yams.session', JSON.stringify({ ...stored, joinCode: 'K7Q2MX', left: true }))
    m.getGame.mockRejectedValue(new api.ApiError('UNKNOWN_GAME', 404))
    const { result } = renderHook(() => useOnlineGame())
    act(() => result.current.resume())
    await waitFor(() => expect(result.current.state.gone).toBe(true))
    expect(localStorage.getItem('yams.session')).toBeNull()
  })

  it('cancel sends the cancel, forgets the session and remembers the cancel as its own', async () => {
    m.getGame.mockResolvedValue(lobbyView())
    m.cancelGame.mockResolvedValue(cancelledView())
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    const socket = FakeSocket.instances[0]
    await act(() => result.current.cancel())
    expect(m.cancelGame).toHaveBeenCalledWith('g-1', 'tok')
    expect(localStorage.getItem('yams.session')).toBeNull()
    expect(result.current.state.session).toBeNull()
    expect(result.current.state.view).toBeNull()
    expect(result.current.state.cancelled).toBe('own')
    expect(socket?.closed).toBe(true)
  })

  it('a CANCELLED view pushed live forgets the session and remembers the host cancelled', async () => {
    localStorage.setItem('yams.session', JSON.stringify({ ...stored, playerId: 'p-bruno' }))
    m.getGame.mockResolvedValue(inProgressView())
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    const socket = FakeSocket.instances[0]
    act(() => {
      socket?.open()
      socket?.message(JSON.stringify(cancelledView()))
    })
    expect(result.current.state.cancelled).toBe('host')
    expect(result.current.state.session).toBeNull()
    expect(localStorage.getItem('yams.session')).toBeNull()
    expect(socket?.closed).toBe(true)
  })

  it('a CANCELLED view of another game does not touch the stored session', async () => {
    localStorage.setItem('yams.session', JSON.stringify({ ...stored, gameId: 'g-2' }))
    m.getGame.mockResolvedValue(inProgressView({ id: 'g-2' }))
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    act(() => {
      FakeSocket.instances[0]?.open()
      FakeSocket.instances[0]?.message(JSON.stringify(cancelledView()))
    })
    expect(result.current.state.session?.gameId).toBe('g-2')
    expect(result.current.state.cancelled).toBeNull()
    expect(JSON.parse(localStorage.getItem('yams.session') ?? 'null').gameId).toBe('g-2')
  })

  it('exit works before the game has loaded, without a join code', async () => {
    m.getGame.mockReturnValue(new Promise(() => {}))
    const { result } = renderHook(() => useOnlineGame())
    act(() => result.current.exit())
    expect(result.current.state.session).toEqual({ ...stored, left: true })
    expect(JSON.parse(localStorage.getItem('yams.session') ?? 'null')).toEqual({ ...stored, left: true })
  })

  it('resuming a game that was cancelled while away forgets it', async () => {
    localStorage.setItem('yams.session', JSON.stringify({ ...stored, playerId: 'p-bruno', joinCode: 'K7Q2MX', left: true }))
    m.getGame.mockResolvedValue(cancelledView())
    const { result } = renderHook(() => useOnlineGame())
    act(() => result.current.resume())
    await waitFor(() => expect(result.current.state.cancelled).toBe('host'))
    expect(localStorage.getItem('yams.session')).toBeNull()
  })

  it('a command refused with GAME_CANCELLED fetches the game, which is cancelled, and goes Home', async () => {
    m.getGame.mockResolvedValueOnce(inProgressView())
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    m.scoreBox.mockRejectedValue(new api.ApiError('GAME_CANCELLED', 409))
    m.getGame.mockResolvedValue({ ...cancelledView(), hostId: 'p-bruno' })
    await act(() => result.current.actions.score(turn, 'ONES', 3))
    await waitFor(() => expect(result.current.state.cancelled).toBe('host'))
    expect(localStorage.getItem('yams.session')).toBeNull()
    expect(result.current.state.error).toBeNull()
  })

  describe('commands and views that cross', () => {
    const at = (move: number, overrides: Partial<GameView> = {}) => inProgressView({ moves: movesUpTo(move), ...overrides })
    const shown = (result: { current: OnlineGame }) => result.current.state.view?.moves.at(-1)?.number
    const push = (v: GameView, socket = 0) =>
      act(() => FakeSocket.instances[socket]?.message(JSON.stringify(v)))
    const refused = (code = 'STALE_TURN') => new api.ApiError(code, 409)

    /** A call answered by hand. */
    function held<T>(mock: { mockReturnValueOnce(value: Promise<T>): unknown }) {
      let resolve: (value: T) => void = () => {}
      let reject: (e: unknown) => void = () => {}
      const reply = new Promise<T>((yes, no) => {
        resolve = yes
        reject = no
      })
      mock.mockReturnValueOnce(reply)
      return {
        resolve: (value: T) => act(async () => resolve(value)),
        reject: (e: unknown) => act(async () => reject(e)),
      }
    }
    const score = (result: { current: OnlineGame }) =>
      act(async () => void result.current.actions.score(turn, 'ONES', 3))

    async function inSecondGame(result: { current: OnlineGame }) {
      m.createGame.mockResolvedValue({ gameId: 'g-2', joinCode: 'ABCDEF', playerId: 'p-x', playerToken: 't2' })
      act(() => result.current.leave())
      await act(() => result.current.create('Ana'))
    }

    it('a reply older than the view on screen does not replace it, and the game is fetched', async () => {
      const result = await loaded(at(0))
      const reply = held(m.scoreBox)
      await score(result)
      push(at(2))
      expect(result.current.state.pending).toBe(true)
      m.getGame.mockClear()
      const reload = held(m.getGame)
      await reply.resolve(at(1))
      expect(shown(result)).toBe(2)
      expect(result.current.state.pending).toBe(false)
      expect(m.getGame).toHaveBeenCalledTimes(1)
      await reload.resolve(at(3))
      expect(shown(result)).toBe(3)
    })

    it('a view pushed during that fetch wins, and a failed fetch is not reported', async () => {
      const result = await loaded(at(0))
      for (const end of ['overtaken', 'failed']) {
        const reply = held(m.scoreBox)
        await score(result)
        push(at(2))
        const reload = held(m.getGame)
        await reply.resolve(at(1))
        push(at(4))
        await (end === 'failed' ? reload.reject(new api.ApiError('NETWORK', 0)) : reload.resolve(at(3)))
        expect(shown(result)).toBe(4)
        expect(result.current.state.error).toBeNull()
      }
    })

    it('a CANCELLED reply is applied even after a newer view', async () => {
      const result = await loaded(at(0))
      const reply = held(m.cancelGame)
      await act(async () => void result.current.cancel())
      push(at(1))
      await reply.resolve(cancelledView())
      expect(result.current.state.cancelled).toBe('own')
      expect(localStorage.getItem('yams.session')).toBeNull()
    })

    it('a CANCELLED reply is applied after leaving the screen', async () => {
      const result = await loaded(at(0))
      const reply = held(m.cancelGame)
      await act(async () => void result.current.cancel())
      act(() => result.current.exit())
      await reply.resolve(cancelledView())
      expect(result.current.state.cancelled).toBe('own')
      expect(localStorage.getItem('yams.session')).toBeNull()
    })

    it.each(['answers', 'fails'])('sends a command during the reload after a refusal, which then %s', async (end) => {
      const result = await loaded(at(0))
      m.scoreBox.mockRejectedValueOnce(refused())
      const reload = held(m.getGame)
      await score(result)
      expect(result.current.state.pending).toBe(false)
      const second = held(m.scoreBox)
      await score(result)
      expect(m.scoreBox).toHaveBeenCalledTimes(2)
      await (end === 'fails' ? reload.reject(new api.ApiError('NETWORK', 0)) : reload.resolve(at(1)))
      // The end of the first command is not the end of the second.
      expect(result.current.state.pending).toBe(true)
      await score(result)
      expect(m.scoreBox).toHaveBeenCalledTimes(2)
      m.getGame.mockResolvedValue(at(2))
      await second.resolve(at(2))
      expect(shown(result)).toBe(2)
      expect(result.current.state.pending).toBe(false)
    })

    it('the reload of an older refusal does not hide that of a newer one', async () => {
      const result = await loaded(at(0))
      m.scoreBox.mockRejectedValue(refused())
      const first = held(m.getGame)
      await score(result)
      const second = held(m.getGame)
      await score(result)
      await first.resolve(at(1))
      await second.resolve(at(2))
      expect(shown(result)).toBe(2)
    })

    it('a view pushed during the reload after a refusal wins', async () => {
      const result = await loaded(at(0))
      m.scoreBox.mockRejectedValueOnce(refused())
      const reload = held(m.getGame)
      await score(result)
      push(at(2))
      await reload.resolve(at(1))
      expect(shown(result)).toBe(2)
      expect(result.current.state.error?.key).toBe('error.STALE_TURN')
    })

    it('a reply for a game just left does not land in the next one', async () => {
      const result = await loaded(at(0))
      const reply = held(m.scoreBox)
      await score(result)
      const opening = held(m.getGame)
      await inSecondGame(result)
      await reply.resolve(at(1))
      expect(result.current.state.view).toBeNull()
      await opening.resolve(at(7, { id: 'g-2' }))
      expect(result.current.state.view?.id).toBe('g-2')
    })

    it('a command left behind neither holds back nor ends one in the next game', async () => {
      const result = await loaded(at(0))
      const old = held(m.scoreBox)
      await score(result)
      m.getGame.mockResolvedValue(at(0, { id: 'g-2' }))
      await inSecondGame(result)
      const next = held(m.scoreBox)
      await score(result)
      expect(m.scoreBox).toHaveBeenLastCalledWith('g-2', 't2', turn, 'ONES', 3)
      await old.reject(refused())
      expect(result.current.state.error).toBeNull()
      expect(result.current.state.pending).toBe(true)
      await next.resolve(at(1, { id: 'g-2' }))
      expect(result.current.state.pending).toBe(false)
      expect(shown(result)).toBe(1)
    })

    it('a game just left turning out to be gone does not forget the next one', async () => {
      const result = await loaded(at(0))
      m.scoreBox.mockRejectedValueOnce(refused())
      const reload = held(m.getGame)
      await score(result)
      m.getGame.mockResolvedValue(at(0, { id: 'g-2' }))
      await inSecondGame(result)
      await reload.reject(new api.ApiError('UNKNOWN_GAME', 404))
      expect(result.current.state.gone).toBe(false)
      expect(result.current.state.session?.gameId).toBe('g-2')
      expect(JSON.parse(localStorage.getItem('yams.session') ?? 'null').gameId).toBe('g-2')
    })

    it('a command sent before leaving the screen does not hold back one sent after coming back', async () => {
      const result = await loaded(at(0))
      const old = held(m.scoreBox)
      await score(result)
      act(() => result.current.exit())
      await act(async () => result.current.resume())
      const next = held(m.scoreBox)
      await score(result)
      expect(m.scoreBox).toHaveBeenCalledTimes(2)
      await old.resolve(at(1))
      expect(result.current.state.pending).toBe(true)
      await next.resolve(at(2))
      expect(shown(result)).toBe(2)
      expect(result.current.state.pending).toBe(false)
    })
  })

  it('closes the socket on unmount', async () => {
    m.getGame.mockResolvedValue(inProgressView())
    const { result, unmount } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    unmount()
    expect(FakeSocket.instances[0]?.closed).toBe(true)
  })
})
