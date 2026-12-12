import type { GameView } from '../game/types'

export type LiveStatus = 'connecting' | 'open' | 'down'

export interface LiveOptions {
  gameId: string
  token: string
  onView(view: GameView): void
  onStatus(status: LiveStatus): void
  /** Called after failed connection attempts and on return to the page: the caller checks the game still exists. */
  onGiveUpCheck(): void
  makeSocket?: (url: string) => WebSocket
  location?: Pick<Location, 'protocol' | 'host'>
}

const FirstDelayMs = 1000
const MaxDelayMs = 10000

/**
 * Opens the live WebSocket and keeps it alive: reconnects with a growing delay, and reconnects at
 * once when the page becomes visible again (a phone that slept loses its socket silently).
 */
export function connectLive(opts: LiveOptions): { close(): void } {
  const loc = opts.location ?? window.location
  const makeSocket = opts.makeSocket ?? ((url: string) => new WebSocket(url))
  const scheme = loc.protocol === 'https:' ? 'wss' : 'ws'
  const url = `${scheme}://${loc.host}/api/v1/games/${opts.gameId}/live?token=${encodeURIComponent(opts.token)}`

  let socket: WebSocket | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let delay = FirstDelayMs
  let intentionallyClosed = false
  let isOpen = false

  const detach = (s: WebSocket) => {
    s.onopen = null
    s.onmessage = null
    s.onclose = null
    s.onerror = null
  }

  const connect = () => {
    timer = undefined
    opts.onStatus('connecting')
    const s = makeSocket(url)
    socket = s
    s.onopen = () => {
      isOpen = true
      delay = FirstDelayMs
      opts.onStatus('open')
    }
    s.onmessage = (event: MessageEvent<string>) => {
      try {
        opts.onView(JSON.parse(event.data) as GameView)
      } catch {
        // Not JSON: ignore the frame rather than crash the connection.
      }
    }
    s.onclose = () => {
      if (intentionallyClosed || socket !== s) return
      isOpen = false
      opts.onStatus('down')
      opts.onGiveUpCheck()
      timer = setTimeout(connect, delay)
      delay = Math.min(delay * 2, MaxDelayMs)
    }
  }

  const onVisibility = () => {
    if (document.visibilityState !== 'visible' || intentionallyClosed || isOpen) return
    if (timer !== undefined) clearTimeout(timer)
    if (socket) {
      detach(socket)
      socket.close()
    }
    connect()
    opts.onGiveUpCheck()
  }

  document.addEventListener('visibilitychange', onVisibility)
  connect()

  return {
    close() {
      intentionallyClosed = true
      document.removeEventListener('visibilitychange', onVisibility)
      if (timer !== undefined) clearTimeout(timer)
      if (socket) {
        detach(socket)
        socket.close()
      }
    },
  }
}
