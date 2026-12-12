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
  /** Host only: cancels the game for everyone. */
  cancel(): Promise<void>
  actions: GameActions
  /** Forgets the stored game for good. */
  leave(): void
  /** Leaves the screen, keeping the stored game so the player can come back. */
  exit(): void
  /** Goes back to the stored game they left. */
  resume(): void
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
  const left = session?.left === true

  // Counts applied views. A GET started before a newer view arrived must not overwrite it.
  const viewSeq = useRef(0)
  const busy = useRef(false)

  const applyView = useCallback((view: GameView, settles = false) => {
    viewSeq.current += 1
    // A cancelled game is over for everyone: forget it here; the reducer sends us Home.
    if (view.status === 'CANCELLED' && view.id === stateRef.current.session?.gameId) clearSession()
    dispatch({ type: 'view', view, settles })
  }, [])

  const goneIfMissing = useCallback((e: unknown): boolean => {
    if (e instanceof api.ApiError && GONE_CODES.includes(e.code)) {
      clearSession()
      dispatch({ type: 'gone' })
      return true
    }
    return false
  }, [])

  // Open the game like a reload does: fetch the snapshot, then keep it live.
  useEffect(() => {
    if (gameId === undefined || playerId === undefined || playerToken === undefined || left) return
    let active = true
    const check = async () => {
      const started = viewSeq.current
      try {
        const view = await api.getGame(gameId, playerToken)
        if (active && viewSeq.current === started) applyView(view)
      } catch (e) {
        // NETWORK or a server hiccup: still offline, the live connection keeps retrying.
        if (active) goneIfMissing(e)
      }
    }
    void check()
    const handle = connectLive({
      gameId,
      token: playerToken,
      onView: (view) => {
        if (active) applyView(view)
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
  }, [gameId, playerId, playerToken, left, applyView, goneIfMissing])

  // Fetch the result while the game is finished and none is held. A failed fetch is tried again on
  // reconnect (`live` goes back to 'open') and on every new pushed view (`view` is a new object).
  const view = state.view
  const isFinished = view?.status === 'FINISHED'
  const hasResult = state.result !== null
  const { live } = state
  useEffect(() => {
    if (!isFinished || hasResult || gameId === undefined || playerToken === undefined) return
    let active = true
    api
      .getResult(gameId, playerToken)
      .then((result) => {
        if (active) dispatch({ type: 'result', result })
      })
      .catch((e: unknown) => {
        if (active && e instanceof api.ApiError) dispatch({ type: 'failed', error: e, background: true })
      })
    return () => {
      active = false
    }
  }, [isFinished, hasResult, gameId, playerToken, live, view])

  const failure = (e: unknown): api.ApiError => (e instanceof api.ApiError ? e : new api.ApiError('UNKNOWN', 0))

  // One command at a time; `busy` is a ref so two calls in the same tick cannot both send.
  const run = useCallback(
    async (call: (s: Session) => Promise<GameView>) => {
      const s = stateRef.current.session
      if (s === null || busy.current) return
      busy.current = true
      dispatch({ type: 'pending' })
      try {
        applyView(await call(s), true)
      } catch (e) {
        const error = failure(e)
        dispatch({ type: 'failed', error })
        // The screen is out of date: either the turn moved on, or the host cancelled the game meanwhile.
        if (error.code === 'STALE_TURN' || error.code === 'GAME_CANCELLED') {
          const started = viewSeq.current
          try {
            const view = await api.getGame(s.gameId, s.playerToken)
            if (viewSeq.current === started) applyView(view)
          } catch (e2) {
            if (!goneIfMissing(e2)) dispatch({ type: 'failed', error: failure(e2) })
          }
        }
      } finally {
        busy.current = false
      }
    },
    [applyView, goneIfMissing],
  )

  const enter = useCallback(async (call: () => Promise<Joined>) => {
    dispatch({ type: 'pending' })
    try {
      const joined = await call()
      const next = { gameId: joined.gameId, playerId: joined.playerId, playerToken: joined.playerToken }
      saveSession(next)
      dispatch({ type: 'joined', session: next })
    } catch (e) {
      dispatch({ type: 'failed', error: failure(e) })
    }
  }, [])

  const create = useCallback((name: string) => enter(() => api.createGame(name)), [enter])
  const join = useCallback((code: string, name: string) => enter(() => api.joinGame(code, name)), [enter])
  const start = useCallback(() => run((s) => api.startGame(s.gameId, s.playerToken)), [run])
  const cancel = useCallback(() => run((s) => api.cancelGame(s.gameId, s.playerToken)), [run])

  // Commands name what this phone sees, so the server can refuse a stale screen (STALE_TURN).
  // Without that on screen there is nothing to name: do nothing.
  const actions = useMemo<GameActions>(
    () => ({
      pending: state.pending,
      score: async (category: Category, points: number) => {
        const current = stateRef.current.view?.currentPlayerId
        if (current == null) return
        await run((s) => api.scoreBox(s.gameId, s.playerToken, current, category, points))
      },
      extraYams: async (crossOut: Category) => {
        const current = stateRef.current.view?.currentPlayerId
        if (current == null) return
        await run((s) => api.extraYams(s.gameId, s.playerToken, current, crossOut))
      },
      undo: async () => {
        const last = stateRef.current.view?.lastAction?.playerId
        if (last == null) return
        await run((s) => api.undo(s.gameId, s.playerToken, last))
      },
    }),
    [state.pending, run],
  )

  const leave = useCallback(() => {
    clearSession()
    dispatch({ type: 'leave' })
  }, [])

  // The server is not told: the player stays in the game, and anyone can still score on their turn.
  const exit = useCallback(() => {
    const { session: s, view: v } = stateRef.current
    if (s === null) return
    // Without a view yet (still loading) the code may be unknown; Home then says just "Voltar ao jogo".
    const joinCode = v?.joinCode ?? s.joinCode
    const next: Session = { ...s, left: true }
    if (joinCode !== undefined) next.joinCode = joinCode
    saveSession(next)
    dispatch({ type: 'exit', session: next })
  }, [])
  const resume = useCallback(() => {
    const s = stateRef.current.session
    if (s === null) return
    const next: Session = { gameId: s.gameId, playerId: s.playerId, playerToken: s.playerToken }
    if (s.joinCode !== undefined) next.joinCode = s.joinCode
    saveSession(next)
    dispatch({ type: 'resume', session: next })
  }, [])
  const dismissError = useCallback(() => dispatch({ type: 'dismissError' }), [])

  return { state, create, join, start, cancel, actions, leave, exit, resume, dismissError }
}
