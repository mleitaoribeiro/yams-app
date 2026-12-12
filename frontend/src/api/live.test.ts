import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeSocket, makeFakeSocket } from '../test/fakeSocket'
import { inProgressView } from '../test/fixtures'
import { connectLive, type LiveStatus } from './live'

const handles: { close(): void }[] = []
const location = { protocol: 'https:', host: 'yams.example' }

function setup() {
  const onView = vi.fn()
  const statuses: LiveStatus[] = []
  const onGiveUpCheck = vi.fn()
  const handle = connectLive({
    gameId: 'g-1',
    token: 'a+b',
    onView,
    onStatus: (s) => statuses.push(s),
    onGiveUpCheck,
    makeSocket: makeFakeSocket,
    location,
  })
  handles.push(handle)
  return { onView, statuses, onGiveUpCheck, handle }
}

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('connectLive', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    FakeSocket.reset()
  })
  afterEach(() => {
    handles.splice(0).forEach((h) => h.close())
    vi.useRealTimers()
  })

  it('builds a wss URL with the encoded token', () => {
    setup()
    expect(FakeSocket.instances[0]?.url).toBe('wss://yams.example/api/v1/games/g-1/live?token=a%2Bb')
  })

  it('uses ws for http pages', () => {
    const h = connectLive({
      gameId: 'g',
      token: 't',
      onView: vi.fn(),
      onStatus: vi.fn(),
      onGiveUpCheck: vi.fn(),
      makeSocket: makeFakeSocket,
      location: { protocol: 'http:', host: 'localhost:5173' },
    })
    handles.push(h)
    expect(FakeSocket.instances[0]?.url).toBe('ws://localhost:5173/api/v1/games/g/live?token=t')
  })

  it('delivers parsed views, ignores junk frames, and reports connecting then open', () => {
    const { onView, statuses } = setup()
    const socket = FakeSocket.instances[0]!
    expect(statuses).toEqual(['connecting'])
    socket.open()
    socket.message('not json')
    socket.message(JSON.stringify(inProgressView()))
    expect(statuses).toEqual(['connecting', 'open'])
    expect(onView).toHaveBeenCalledTimes(1)
    expect(onView).toHaveBeenCalledWith(inProgressView())
  })

  it('reconnects with doubling delays and checks the game after each failed attempt', () => {
    const { statuses, onGiveUpCheck } = setup()
    FakeSocket.instances[0]!.close()
    expect(statuses.at(-1)).toBe('down')
    expect(onGiveUpCheck).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(999)
    expect(FakeSocket.instances).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(FakeSocket.instances).toHaveLength(2)
    expect(statuses.at(-1)).toBe('connecting')

    FakeSocket.instances[1]!.close()
    expect(onGiveUpCheck).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(1999)
    expect(FakeSocket.instances).toHaveLength(2)
    vi.advanceTimersByTime(1)
    expect(FakeSocket.instances).toHaveLength(3)
  })

  it('caps the delay at 10 seconds', () => {
    setup()
    for (const delay of [1000, 2000, 4000, 8000, 10000, 10000]) {
      const n = FakeSocket.instances.length
      FakeSocket.instances[n - 1]!.close()
      vi.advanceTimersByTime(delay)
      expect(FakeSocket.instances).toHaveLength(n + 1)
    }
  })

  it('resets the delay after a successful open', () => {
    setup()
    FakeSocket.instances[0]!.close()
    vi.advanceTimersByTime(1000)
    FakeSocket.instances[1]!.open()
    FakeSocket.instances[1]!.close()
    vi.advanceTimersByTime(1000)
    expect(FakeSocket.instances).toHaveLength(3)
  })

  it('reconnects at once when the page becomes visible while not open', () => {
    const { onGiveUpCheck } = setup()
    FakeSocket.instances[0]!.close()
    onGiveUpCheck.mockClear()
    setVisibility('visible')
    expect(FakeSocket.instances).toHaveLength(2)
    expect(onGiveUpCheck).toHaveBeenCalledTimes(1)
    // the pending timer must not create a third socket
    vi.advanceTimersByTime(20000)
    expect(FakeSocket.instances).toHaveLength(2)
  })

  it('does nothing on visibility when the socket is open', () => {
    const { onGiveUpCheck } = setup()
    FakeSocket.instances[0]!.open()
    setVisibility('visible')
    expect(FakeSocket.instances).toHaveLength(1)
    expect(onGiveUpCheck).not.toHaveBeenCalled()
  })

  it('stops reconnecting after close()', () => {
    const { handle } = setup()
    FakeSocket.instances[0]!.close()
    handle.close()
    vi.advanceTimersByTime(20000)
    setVisibility('visible')
    expect(FakeSocket.instances).toHaveLength(1)
  })

  it('close() closes an open socket without reporting down or reconnecting', () => {
    const { handle, statuses } = setup()
    FakeSocket.instances[0]!.open()
    handle.close()
    expect(FakeSocket.instances[0]!.closed).toBe(true)
    expect(statuses).toEqual(['connecting', 'open'])
    vi.advanceTimersByTime(20000)
    expect(FakeSocket.instances).toHaveLength(1)
  })
})
