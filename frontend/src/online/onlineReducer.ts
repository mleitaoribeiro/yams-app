import type { ApiError } from '../api/client'
import type { LiveStatus } from '../api/live'
import { latestMove } from '../game/rules'
import type { GameResult, GameView } from '../game/types'
import { errorKey } from '../i18n/errors'
import type { Messages } from '../i18n/pt'
import type { Session } from '../session'

export interface OnlineState {
  session: Session | null
  view: GameView | null
  result: GameResult | null
  /** The latest move number (0 when none) the held result belongs to; null without a result. */
  resultFor: number | null
  pending: boolean
  error: { key: keyof Messages; params?: Record<string, string | number> } | null
  live: LiveStatus
  /** The stored game no longer exists on the server. */
  gone: boolean
  /** The game was cancelled: by this phone's own player (the host) or by the host on another phone. */
  cancelled: 'own' | 'host' | null
}

export type OnlineEvent =
  | { type: 'joined'; session: Session }
  /** `settles`: the reply to this phone's own command, which ends its pending state. */
  | { type: 'view'; view: GameView; settles?: boolean }
  /** This phone's own command worked, but its reply may be older than the view held. */
  | { type: 'settled' }
  /** `latest`: the latest move number of the view the result was asked for. */
  | { type: 'result'; result: GameResult; latest: number }
  | { type: 'pending' }
  /** `background`: a failure of something other than this phone's own command. */
  | { type: 'failed'; error: ApiError; background?: boolean }
  | { type: 'live'; status: LiveStatus }
  | { type: 'gone' }
  | { type: 'dismissError' }
  /** The player left the screen but stays in the game: same session, marked left. */
  | { type: 'exit'; session: Session }
  /** The player went back to the game they left. */
  | { type: 'resume'; session: Session }
  | { type: 'leave' }

export const initialOnlineState = (session: Session | null): OnlineState => ({
  session,
  view: null,
  result: null,
  resultFor: null,
  pending: false,
  error: null,
  live: 'connecting',
  gone: false,
  cancelled: null,
})

function toError(error: ApiError): NonNullable<OnlineState['error']> {
  const key = errorKey(error.code)
  if (error.code === 'INVALID_POINTS') {
    const { category, value } = error.details
    if (typeof category === 'string' && (typeof value === 'number' || typeof value === 'string')) {
      return { key, params: { category, value } }
    }
  }
  return { key }
}

export function onlineReducer(s: OnlineState, e: OnlineEvent): OnlineState {
  switch (e.type) {
    case 'joined':
    case 'exit':
    case 'resume':
      return { ...initialOnlineState(e.session) }
    case 'view': {
      // A late reply for a game this phone has left.
      if (s.session === null || e.view.id !== s.session.gameId) return s
      // A cancelled game is over for everyone: forget it, and remember why we are back on Home.
      if (e.view.status === 'CANCELLED') {
        return { ...initialOnlineState(null), cancelled: e.view.hostId === s.session.playerId ? 'own' : 'host' }
      }
      // A reopened game has no ranking. A finished one that changed keeps the old one until the next arrives.
      const finished = e.view.status === 'FINISHED'
      return {
        ...s,
        view: e.view,
        pending: e.settles === true ? false : s.pending,
        result: finished ? s.result : null,
        resultFor: finished ? s.resultFor : null,
      }
    }
    case 'settled':
      return { ...s, pending: false }
    case 'result':
      // A slow reply for an older state of the game must not replace a newer one.
      if (s.view?.status !== 'FINISHED' || latestMove(s.view) !== e.latest) return s
      return { ...s, result: e.result, resultFor: e.latest }
    case 'pending':
      return { ...s, pending: true, error: null }
    case 'failed':
      return { ...s, pending: e.background === true ? s.pending : false, error: toError(e.error) }
    case 'live':
      return { ...s, live: e.status }
    case 'gone':
      return { ...initialOnlineState(null), gone: true }
    case 'dismissError':
      return { ...s, error: null }
    case 'leave':
      return initialOnlineState(null)
  }
}
