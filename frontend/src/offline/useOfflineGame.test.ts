import { act, renderHook } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { useOfflineGame } from './useOfflineGame'

beforeEach(() => localStorage.clear())

const turn = (playerId: string, round = 1) => ({ playerId, catchUp: false, seen: round })

test('start, score and save; a fresh hook loads the save', async () => {
  const { result } = renderHook(() => useOfflineGame())
  expect(result.current.saved).toBe(false)
  act(() => {
    expect(result.current.start(['Ana', 'Bruno'])).toBeNull()
  })
  await act(() => result.current.actions.score(turn('p1'), 'CHANCE', 20))
  expect(result.current.view?.currentPlayerId).toBe('p2')
  expect(localStorage.getItem('yams.offline')).toContain('"Bruno"')

  const again = renderHook(() => useOfflineGame())
  expect(again.result.current.saved).toBe(true)
  expect(again.result.current.view?.currentPlayerId).toBe('p2')
})

test('start returns the engine error and keeps no game', () => {
  const { result } = renderHook(() => useOfflineGame())
  act(() => {
    expect(result.current.start(['Ana', 'ana'])).toBe('NAME_TAKEN')
  })
  expect(result.current.saved).toBe(false)
})

test('a refused command sets the error; clear removes the save', async () => {
  const { result } = renderHook(() => useOfflineGame())
  act(() => void result.current.start(['Ana']))
  await act(() => result.current.actions.score(turn('p1'), 'CHANCE', 3))
  expect(result.current.error).toBe('INVALID_POINTS')
  act(() => result.current.clear())
  expect(localStorage.getItem('yams.offline')).toBeNull()
  expect(result.current.view).toBeNull()
})

test('a corrupt save is ignored and blocked storage does not crash', () => {
  localStorage.setItem('yams.offline', '{"players":[]}')
  expect(renderHook(() => useOfflineGame()).result.current.saved).toBe(false)
  const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked')
  })
  const { result } = renderHook(() => useOfflineGame())
  act(() => void result.current.start(['Ana']))
  expect(result.current.saved).toBe(true)
  set.mockRestore()
})

test('a save that parses but cannot be rendered is discarded', () => {
  localStorage.setItem('yams.offline', '{"players":[{"id":"p1","name":"A"}],"sheets":{},"current":0}')
  expect(renderHook(() => useOfflineGame()).result.current.saved).toBe(false)
})

test('a save that is not JSON is discarded', () => {
  localStorage.setItem('yams.offline', 'not json{')
  expect(renderHook(() => useOfflineGame()).result.current.saved).toBe(false)
})

test('a throwing getItem does not crash', () => {
  const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked')
  })
  expect(renderHook(() => useOfflineGame()).result.current.saved).toBe(false)
  get.mockRestore()
})

test('a refused score remembers its box for the message', async () => {
  const { result } = renderHook(() => useOfflineGame())
  act(() => void result.current.start(['Ana']))
  await act(() => result.current.actions.score(turn('p1'), 'CHANCE', 3))
  expect(result.current.errorCategory).toBe('CHANCE')
})

test('rewinds any number of moves, and has nothing left to undo at the start', async () => {
  const { result } = renderHook(() => useOfflineGame())
  act(() => void result.current.start(['Ana', 'Bruno']))
  await act(() => result.current.actions.score(turn('p1'), 'CHANCE', 20))
  await act(() => result.current.actions.score(turn('p2'), 'ONES', 3))
  await act(() => result.current.actions.rewind(1, 2))
  expect(result.current.view?.currentPlayerId).toBe('p1')
  expect(result.current.view?.moves).toEqual([])
  expect(result.current.error).toBeNull()
  await act(() => result.current.actions.rewind(1, 2))
  expect(result.current.error).toBe('NOTHING_TO_UNDO')
})

test('refuses what an out of date screen saw', async () => {
  const { result } = renderHook(() => useOfflineGame())
  act(() => void result.current.start(['Ana']))
  await act(() => result.current.actions.score(turn('p1'), 'CHANCE', 20))
  await act(() => result.current.actions.score(turn('p1'), 'ONES', 3))
  expect(result.current.error).toBe('STALE_TURN')
  expect(result.current.view?.moves).toHaveLength(1)
})

test('corrects a box, then catches it up', async () => {
  const { result } = renderHook(() => useOfflineGame())
  act(() => void result.current.start(['Ana', 'Bruno']))
  await act(() => result.current.actions.score(turn('p1'), 'CHANCE', 20))
  await act(() => result.current.actions.correct('p1', 'CHANCE', 20, 21))
  expect(result.current.view?.sheets[0]?.boxes.CHANCE).toBe(21)
  await act(() => result.current.actions.correct('p1', 'CHANCE', 21, null))
  await act(() => result.current.actions.score({ playerId: 'p1', catchUp: true, seen: 1 }, 'ONES', 3))
  expect(result.current.view?.sheets[0]?.boxes).toEqual({ ONES: 3 })
  expect(result.current.view?.currentPlayerId).toBe('p2')
  await act(() => result.current.actions.correct('p1', 'ONES', 3, 7))
  expect(result.current.error).toBe('INVALID_POINTS')
  expect(result.current.errorCategory).toBe('ONES')
})

test('adds, moves and removes players, keeping the change saved', async () => {
  const { result } = renderHook(() => useOfflineGame())
  act(() => void result.current.start(['Ana', 'Bruno']))
  await act(() => result.current.actions.addPlayer('Avó'))
  await act(() => result.current.actions.reorder(['p3', 'p1', 'p2'], ['p1', 'p2', 'p3']))
  await act(() => result.current.actions.removePlayer('p2'))
  const again = renderHook(() => useOfflineGame())
  expect(again.result.current.view?.players.map((p) => p.name)).toEqual(['Avó', 'Ana'])
  await act(() => result.current.actions.reorder(['p1', 'p3'], ['p1', 'p3']))
  expect(result.current.error).toBe('STALE_PLAYERS')
})

test('a game saved by the previous version opens and goes on', async () => {
  const sheets = {
    p1: { boxes: { CHANCE: 20 }, extraYams: null },
    p2: { boxes: {}, extraYams: null },
  }
  const players = [
    { id: 'p1', name: 'Ana' },
    { id: 'p2', name: 'Bruno' },
  ]
  localStorage.setItem('yams.offline', JSON.stringify({ players, sheets, current: 1, last: null }))
  const { result } = renderHook(() => useOfflineGame())
  expect(result.current.view?.currentPlayerId).toBe('p2')
  await act(() => result.current.actions.score(turn('p2'), 'ONES', 3))
  const again = renderHook(() => useOfflineGame())
  expect(again.result.current.view).toMatchObject({ currentPlayerId: 'p1', round: 2 })
})
