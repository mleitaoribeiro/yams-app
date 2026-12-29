import { act, renderHook } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { useOfflineGame } from './useOfflineGame'

beforeEach(() => localStorage.clear())

test('start, score and save; a fresh hook loads the save', async () => {
  const { result } = renderHook(() => useOfflineGame())
  expect(result.current.saved).toBe(false)
  act(() => {
    expect(result.current.start(['Ana', 'Bruno'])).toBeNull()
  })
  await act(() => result.current.actions.score('CHANCE', 20))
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
  await act(() => result.current.actions.score('CHANCE', 3))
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
  await act(() => result.current.actions.score('CHANCE', 3))
  expect(result.current.errorCategory).toBe('CHANCE')
})

test('undo can be repeated back to the start, and has nothing left to undo there', async () => {
  const { result } = renderHook(() => useOfflineGame())
  act(() => void result.current.start(['Ana', 'Bruno']))
  await act(() => result.current.actions.score('CHANCE', 20))
  await act(() => result.current.actions.score('ONES', 3))
  await act(() => result.current.actions.undo())
  expect(result.current.view?.currentPlayerId).toBe('p2')
  await act(() => result.current.actions.undo())
  expect(result.current.view?.currentPlayerId).toBe('p1')
  expect(result.current.view?.moves).toEqual([])
  expect(result.current.error).toBeNull()
  await act(() => result.current.actions.undo())
  expect(result.current.error).toBe('NOTHING_TO_UNDO')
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
  await act(() => result.current.actions.score('ONES', 3))
  const again = renderHook(() => useOfflineGame())
  expect(again.result.current.view).toMatchObject({ currentPlayerId: 'p1', round: 2 })
})
