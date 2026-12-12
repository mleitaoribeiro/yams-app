import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../api/client'
import { FakeSocket } from '../test/fakeSocket'
import type { GameView } from '../game/types'
import { cancelledView, finishedView, inProgressView, lobbyView, resultWithTie } from '../test/fixtures'
import { useOnlineGame } from './useOnlineGame'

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
    undo: vi.fn(),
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

describe('useOnlineGame', () => {
  it('clears the session and reports gone when the game no longer exists', async () => {
    m.getGame.mockRejectedValue(new api.ApiError('UNKNOWN_GAME', 404))
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.gone).toBe(true))
    expect(localStorage.getItem('yams.session')).toBeNull()
    expect(result.current.state.session).toBeNull()
  })

  it('score sends the current player id', async () => {
    m.getGame.mockResolvedValue(inProgressView())
    m.scoreBox.mockResolvedValue(inProgressView({ currentPlayerId: 'p-bruno' }))
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    await act(() => result.current.actions.score('FULL_HOUSE', 25))
    expect(m.scoreBox).toHaveBeenCalledWith('g-1', 'tok', 'p-ana', 'FULL_HOUSE', 25)
    expect(result.current.state.view?.currentPlayerId).toBe('p-bruno')
    expect(result.current.state.pending).toBe(false)
  })

  it('undo sends the player of the last action', async () => {
    const last = { type: 'SCORED', playerId: 'p-bruno', enteredBy: 'p-ana', category: 'ONES', points: 3 } as const
    m.getGame.mockResolvedValue(inProgressView({ lastAction: last }))
    m.undo.mockResolvedValue(inProgressView())
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    await act(() => result.current.actions.undo())
    expect(m.undo).toHaveBeenCalledWith('g-1', 'tok', 'p-bruno')
  })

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

  it('STALE_TURN shows the message and refreshes the view once', async () => {
    m.getGame.mockResolvedValueOnce(inProgressView())
    m.scoreBox.mockRejectedValue(new api.ApiError('STALE_TURN', 409))
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    m.getGame.mockClear()
    m.getGame.mockResolvedValue(inProgressView({ currentPlayerId: 'p-bruno' }))
    await act(() => result.current.actions.score('ONES', 3))
    expect(result.current.state.error?.key).toBe('error.STALE_TURN')
    expect(m.getGame).toHaveBeenCalledTimes(1)
    expect(result.current.state.view?.currentPlayerId).toBe('p-bruno')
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

  it('extraYams sends the current player id', async () => {
    m.getGame.mockResolvedValue(inProgressView())
    m.extraYams.mockResolvedValue(inProgressView())
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    await act(() => result.current.actions.extraYams('CHANCE'))
    expect(m.extraYams).toHaveBeenCalledWith('g-1', 'tok', 'p-ana', 'CHANCE')
  })

  it('makes no call when the screen lacks what the command names', async () => {
    m.getGame.mockResolvedValue(lobbyView())
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    await act(async () => {
      await result.current.actions.score('ONES', 3)
      await result.current.actions.extraYams('CHANCE')
      await result.current.actions.undo()
    })
    expect(m.scoreBox).not.toHaveBeenCalled()
    expect(m.extraYams).not.toHaveBeenCalled()
    expect(m.undo).not.toHaveBeenCalled()
    expect(result.current.state.pending).toBe(false)
  })

  it('makes no call before any view has loaded', async () => {
    m.getGame.mockReturnValue(new Promise(() => {}))
    const { result } = renderHook(() => useOnlineGame())
    await act(() => result.current.actions.score('ONES', 3))
    expect(m.scoreBox).not.toHaveBeenCalled()
  })

  it('ignores a second command while one is pending', async () => {
    m.getGame.mockResolvedValue(inProgressView())
    let resolve: (v: GameView) => void = () => {}
    m.scoreBox.mockReturnValue(new Promise<GameView>((r) => (resolve = r)))
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    let first: Promise<void> = Promise.resolve()
    await act(async () => {
      first = result.current.actions.score('ONES', 3)
      await result.current.actions.score('TWOS', 4)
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
    act(() => void result.current.actions.score('ONES', 3))
    expect(result.current.state.pending).toBe(true)
    act(() => FakeSocket.instances[0]?.message(JSON.stringify(inProgressView())))
    expect(result.current.state.pending).toBe(true)
  })

  it('an unexpected rejection clears pending and shows a generic error', async () => {
    m.getGame.mockResolvedValue(inProgressView())
    m.scoreBox.mockRejectedValue(new TypeError('boom'))
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    await act(() => result.current.actions.score('ONES', 3))
    expect(result.current.state.pending).toBe(false)
    expect(result.current.state.error?.key).toBe('error.unknown')
  })

  it('a failed result fetch leaves pending alone', async () => {
    m.getGame.mockResolvedValue(inProgressView())
    m.getResult.mockRejectedValue(new api.ApiError('NETWORK', 0))
    m.scoreBox.mockReturnValue(new Promise<GameView>(() => {}))
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    act(() => void result.current.actions.score('ONES', 3))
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

  it('a gone code on the stale-turn refresh clears the session', async () => {
    m.getGame.mockResolvedValueOnce(inProgressView())
    m.scoreBox.mockRejectedValue(new api.ApiError('STALE_TURN', 409))
    const { result } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    m.getGame.mockRejectedValue(new api.ApiError('UNKNOWN_GAME', 404))
    await act(() => result.current.actions.score('ONES', 3))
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
    await act(() => result.current.actions.score('ONES', 3))
    await waitFor(() => expect(result.current.state.cancelled).toBe('host'))
    expect(localStorage.getItem('yams.session')).toBeNull()
    expect(result.current.state.error).toBeNull()
  })

  it('closes the socket on unmount', async () => {
    m.getGame.mockResolvedValue(inProgressView())
    const { result, unmount } = renderHook(() => useOnlineGame())
    await waitFor(() => expect(result.current.state.view).not.toBeNull())
    unmount()
    expect(FakeSocket.instances[0]?.closed).toBe(true)
  })
})
