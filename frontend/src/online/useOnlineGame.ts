import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react'
import * as api from '../api/client'
import { connectLive } from '../api/live'
import type { GameActions } from '../game/actions'
import type { Category, GameView, Joined } from '../game/types'
import { clearSession, loadSession, saveSession, type Session } from '../session'
import { initialOnlineState, onlineReducer, type OnlineState } from './onlineReducer'

const GONE_CODES = ['UNKNOWN_GAME', 'UNKNOWN_PLAYER', 'UNAUTHORIZED']

export interface OnlineGame {
  state: OnlineState
  create(name: string): Promise<void>
  join(code: string, name: string): Promise<void>
  start(): Promise<void>
  actions: GameActions
  leave(): void
  dismissError(): void
}

/** Online game: the server snapshot is the only truth; REST replies and socket pushes replace it. */
export function useOnlineGame(): OnlineGame {
  const [state, dispatch] = useReducer(onlineReducer, undefined, () => initialOnlineState(loadSession()))
  const stateRef = useRef(state)
  useEffect(() => {
    stateRef.current = state
  })

  const { session } = state
  const gameId = session?.gameId
  const playerId = session?.playerId
  const playerToken = session?.playerToken

  // Open the game like a reload does: fetch the snapshot, then keep it live.
  useEffect(() => {
    if (gameId === undefined || playerId === undefined || playerToken === undefined) return
    let active = true
    const check = async () => {
      try {
        const view = await api.getGame(gameId, playerToken)
        if (active) dispatch({ type: 'view', view })
      } catch (e) {
        if (!active || !(e instanceof api.ApiError)) return
        if (GONE_CODES.includes(e.code)) {
          clearSession()
          dispatch({ type: 'gone' })
        }
        // NETWORK or a server hiccup: still offline, the live connection keeps retrying.
      }
    }
    void check()
    const handle = connectLive({
      gameId,
      token: playerToken,
      onView: (view) => {
        if (active) dispatch({ type: 'view', view })
      },
      onStatus: (status) => {
        if (active) dispatch({ type: 'live', status })
      },
      onGiveUpCheck: () => void check(),
    })
    return () => {
      active = false
      handle.close()
    }
  }, [gameId, playerId, playerToken])

  // Fetch the result each time the game becomes finished.
  const isFinished = state.view?.status === 'FINISHED'
  useEffect(() => {
    if (!isFinished || gameId === undefined || playerToken === undefined) return
    let active = true
    api
      .getResult(gameId, playerToken)
      .then((result) => {
        if (active) dispatch({ type: 'result', result })
      })
      .catch((e: unknown) => {
        if (active && e instanceof api.ApiError) dispatch({ type: 'failed', error: e })
      })
    return () => {
      active = false
    }
  }, [isFinished, gameId, playerToken])

  const run = useCallback(async (call: (s: Session) => Promise<GameView>) => {
    const s = stateRef.current.session
    if (s === null) return
    dispatch({ type: 'pending' })
    try {
      dispatch({ type: 'view', view: await call(s) })
    } catch (e) {
      if (!(e instanceof api.ApiError)) throw e
      dispatch({ type: 'failed', error: e })
      if (e.code === 'STALE_TURN') {
        try {
          dispatch({ type: 'view', view: await api.getGame(s.gameId, s.playerToken) })
        } catch (e2) {
          if (e2 instanceof api.ApiError) dispatch({ type: 'failed', error: e2 })
        }
      }
    }
  }, [])

  const enter = useCallback(async (call: () => Promise<Joined>) => {
    dispatch({ type: 'pending' })
    try {
      const joined = await call()
      const next = { gameId: joined.gameId, playerId: joined.playerId, playerToken: joined.playerToken }
      saveSession(next)
      dispatch({ type: 'joined', session: next })
    } catch (e) {
      if (!(e instanceof api.ApiError)) throw e
      dispatch({ type: 'failed', error: e })
    }
  }, [])

  const create = useCallback((name: string) => enter(() => api.createGame(name)), [enter])
  const join = useCallback((code: string, name: string) => enter(() => api.joinGame(code, name)), [enter])
  const start = useCallback(() => run((s) => api.startGame(s.gameId, s.playerToken)), [run])

  const actions = useMemo<GameActions>(
    () => ({
      pending: state.pending,
      score: (category: Category, points: number) =>
        run((s) => {
          const current = stateRef.current.view?.currentPlayerId
          return api.scoreBox(s.gameId, s.playerToken, current ?? s.playerId, category, points)
        }),
      extraYams: (crossOut: Category) =>
        run((s) => {
          const current = stateRef.current.view?.currentPlayerId
          return api.extraYams(s.gameId, s.playerToken, current ?? s.playerId, crossOut)
        }),
      undo: () =>
        run((s) => {
          const last = stateRef.current.view?.lastAction?.playerId
          return api.undo(s.gameId, s.playerToken, last ?? s.playerId)
        }),
    }),
    [state.pending, run],
  )

  const leave = useCallback(() => {
    clearSession()
    dispatch({ type: 'leave' })
  }, [])
  const dismissError = useCallback(() => dispatch({ type: 'dismissError' }), [])

  return { state, create, join, start, actions, leave, dismissError }
}
