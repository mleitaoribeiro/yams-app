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
