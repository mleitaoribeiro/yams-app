import { useEffect } from 'react'

/** Keeps the screen on while `active`. Silent where the phone cannot or will not: it locks as usual. */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    // The DOM types say it always exists; older phones and plain http addresses do not have it.
    const wakeLock = (navigator as { wakeLock?: WakeLock }).wakeLock
    if (!active || wakeLock === undefined) return
    let mounted = true
    let asking = false
    // The page became visible during a request, which may have failed because it was hidden.
    let missed = false
    let lock: WakeLockSentinel | undefined

    const ask = async () => {
      const holds = lock !== undefined && !lock.released
      if (!mounted || holds || document.visibilityState !== 'visible') return
      if (asking) {
        missed = true
        return
      }
      asking = true
      try {
        const granted = await wakeLock.request('screen')
        // Granted after the sheet was left: nothing else would ever release it.
        if (mounted) lock = granted
        else await granted.release()
      } catch {
        // Refused (battery saver, say). Asked again only when the page next becomes visible.
      } finally {
        asking = false
      }
      if (missed) {
        missed = false
        void ask()
      }
    }
    // The phone releases the lock whenever the page is hidden.
    const onVisibilityChange = () => void ask()
    document.addEventListener('visibilitychange', onVisibilityChange)
    void ask()

    return () => {
      mounted = false
      document.removeEventListener('visibilitychange', onVisibilityChange)
      void lock?.release()
    }
  }, [active])
}
