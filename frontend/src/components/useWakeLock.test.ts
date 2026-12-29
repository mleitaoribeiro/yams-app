import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useWakeLock } from './useWakeLock'

afterEach(() => {
  Reflect.deleteProperty(navigator, 'wakeLock')
  vi.restoreAllMocks()
})

function fakeLock() {
  const lock = {
    released: false,
    release: vi.fn(async () => {
      lock.released = true
    }),
  }
  return lock
}

/** Installs a `navigator.wakeLock` that grants a new lock per request, and returns what it granted. */
function fakeWakeLock() {
  const locks: ReturnType<typeof fakeLock>[] = []
  const request = vi.fn(async (_type: string) => {
    const lock = fakeLock()
    locks.push(lock)
    return lock
  })
  install(request)
  const held = () => locks.filter((lock) => !lock.released).length
  return { request, locks, held }
}

const install = (request: (type: string) => Promise<unknown>) =>
  Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })

const setVisibility = (state: DocumentVisibilityState) => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state)
  return act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

async function mount(active = true, reactStrictMode = false) {
  const hook = renderHook((on: boolean) => useWakeLock(on), { initialProps: active, reactStrictMode })
  await act(async () => {})
  return hook
}

describe('useWakeLock', () => {
  it('asks for a screen lock on mount', async () => {
    const { request, held } = fakeWakeLock()
    await mount()
    expect(request).toHaveBeenCalledExactlyOnceWith('screen')
    expect(held()).toBe(1)
  })

  it('does not ask while inactive', async () => {
    const { request } = fakeWakeLock()
    await mount(false)
    await setVisibility('visible')
    expect(request).not.toHaveBeenCalled()
  })

  it('asks again when the page is visible again, after the phone released the lock', async () => {
    const { request, locks, held } = fakeWakeLock()
    await mount()
    await locks[0]!.release()
    await setVisibility('hidden')
    expect(request).toHaveBeenCalledTimes(1)
    await setVisibility('visible')
    expect(request).toHaveBeenCalledTimes(2)
    expect(held()).toBe(1)
  })

  it('keeps the lock it already holds', async () => {
    const { request } = fakeWakeLock()
    await mount()
    await setVisibility('visible')
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('does not ask on mount while the page is hidden', async () => {
    const { request } = fakeWakeLock()
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    await mount()
    expect(request).not.toHaveBeenCalled()
  })

  it.each([
    ['unmounted', (hook: Awaited<ReturnType<typeof mount>>) => hook.unmount()],
    ['no longer active', (hook: Awaited<ReturnType<typeof mount>>) => hook.rerender(false)],
  ])('releases the lock and stops asking once %s', async (_, stop) => {
    const { request, held } = fakeWakeLock()
    const hook = await mount()
    await act(async () => stop(hook))
    expect(held()).toBe(0)
    await setVisibility('visible')
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('releases at once a lock granted after unmount', async () => {
    const lock = fakeLock()
    let grant: () => void = () => {}
    install(() => new Promise((resolve) => (grant = () => resolve(lock))))
    const hook = await mount()
    hook.unmount()
    await act(async () => grant())
    expect(lock.release).toHaveBeenCalledTimes(1)
  })

  it('has one request on the way at a time', async () => {
    const request = vi.fn(() => new Promise<never>(() => {}))
    install(request)
    await mount()
    await setVisibility('visible')
    expect(request).toHaveBeenCalledTimes(1)
  })

  it.each(['released by the phone', 'refused'])(
    'asks once more when the page came back during a request that ends up %s',
    async (end) => {
      const settle: (() => void)[] = []
      const request = vi.fn(
        () =>
          new Promise((resolve, reject) => {
            settle.push(() => (end === 'refused' ? reject(new Error('hidden')) : resolve({ ...fakeLock(), released: true })))
          }),
      )
      install(request)
      await mount()
      await setVisibility('hidden')
      await setVisibility('visible')
      expect(request).toHaveBeenCalledTimes(1)
      await act(async () => settle[0]!())
      expect(request).toHaveBeenCalledTimes(2)
      await act(async () => settle[1]!())
      expect(request).toHaveBeenCalledTimes(2)
    },
  )

  it('does not ask once more after unmount', async () => {
    let refuse: () => void = () => {}
    const request = vi.fn(() => new Promise((_, reject) => (refuse = () => reject(new Error('hidden')))))
    install(request)
    const hook = await mount()
    await setVisibility('visible')
    hook.unmount()
    await act(async () => refuse())
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('leaks no lock when StrictMode mounts twice', async () => {
    const { held } = fakeWakeLock()
    const hook = await mount(true, true)
    expect(held()).toBe(1)
    await act(async () => hook.unmount())
    expect(held()).toBe(0)
  })

  it('stays silent after a refusal, and asks again only when the page is visible again', async () => {
    const request = vi.fn().mockRejectedValue(new DOMException('low battery', 'NotAllowedError'))
    install(request)
    await mount()
    expect(request).toHaveBeenCalledTimes(1)
    await setVisibility('visible')
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('does nothing on a phone without wake locks', async () => {
    expect('wakeLock' in navigator).toBe(false)
    const hook = await mount()
    await setVisibility('visible')
    hook.unmount()
  })
})
