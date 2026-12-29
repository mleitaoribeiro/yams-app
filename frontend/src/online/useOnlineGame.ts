import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react'
import * as api from '../api/client'
import { connectLive } from '../api/live'
import type { GameActions } from '../game/actions'
import { latestMove } from '../game/rules'
import type { Category, Entry, GameView, Joined } from '../game/types'
import { clearSession, loadSession, saveSession, type Session } from '../session'
import { initialOnlineState, onlineReducer, type OnlineState } from './onlineReducer'

const GONE_CODES = ['UNKNOWN_GAME', 'UNKNOWN_PLAYER', 'UNAUTHORIZED']
// A command refused with one of these came from an out of date screen (or a game the host cancelled).
const RELOAD_CODES = [
  'STALE_TURN',
  'STALE_PLAYERS',
  'PLAYER_NOT_REMOVABLE',
  'CATEGORY_ALREADY_FILLED',
  'GAME_CANCELLED',
]

const failure = (e: unknown): api.ApiError => (e instanceof api.ApiError ? e : new api.ApiError('UNKNOWN', 0))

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

  // Counts applied views and reloads. A reply asked for before a newer view arrived must not overwrite it.
  const viewSeq = useRef(0)
  // The session whose command is on its way. Every create, join, leave and return makes a new session, so
  // a command left behind neither holds back nor ends one sent since.
  const inFlight = useRef<Session | null>(null)
  const isOpen = useCallback((s: Session) => stateRef.current.session === s, [])

  const applyView = useCallback((view: GameView, settles = false) => {
    // A reply for a game left meanwhile; counting it would also drop the first view of the next game.
    if (view.id !== stateRef.current.session?.gameId) return
    viewSeq.current += 1
    // A cancelled game is over for everyone: forget it here; the reducer sends us Home.
    if (view.status === 'CANCELLED') clearSession()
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

  // Fetch the result while the game is finished and the one held is missing or older than the latest move.
  // A failed fetch is tried again on reconnect (`live` goes back to 'open') and on every new pushed view
  // (`view` is a new object).
  const view = state.view
  const isFinished = view?.status === 'FINISHED'
  const latest = view === null ? 0 : latestMove(view)
  const isCurrent = state.resultFor === latest
  const { live } = state
  useEffect(() => {
    if (!isFinished || isCurrent || gameId === undefined || playerToken === undefined) return
    let active = true
    api
      .getResult(gameId, playerToken)
      .then((result) => {
        if (active) dispatch({ type: 'result', result, latest })
      })
      .catch((e: unknown) => {
        if (active && e instanceof api.ApiError) dispatch({ type: 'failed', error: e, background: true })
      })
    return () => {
      active = false
    }
  }, [isFinished, isCurrent, latest, gameId, playerToken, live, view])

  // Fetches the game anew; returns the failure, if it still matters. Only the newest reload counts.
  const reload = useCallback(
    async (s: Session): Promise<api.ApiError | null> => {
      viewSeq.current += 1
      const started = viewSeq.current
      try {
        const view = await api.getGame(s.gameId, s.playerToken)
        if (isOpen(s) && viewSeq.current === started) applyView(view)
        return null
      } catch (e) {
        return !isOpen(s) || goneIfMissing(e) ? null : failure(e)
      }
    },
    [applyView, goneIfMissing, isOpen],
  )

  // One command at a time; `inFlight` is a ref so two calls in the same tick cannot both send. It is released
  // together with `pending`, before any reload, so a button that looks enabled always sends.
  const run = useCallback(
    async (call: (s: Session) => Promise<GameView>) => {
      const s = stateRef.current.session
      if (s === null || inFlight.current === s) return
      inFlight.current = s
      const started = viewSeq.current
      dispatch({ type: 'pending' })
      const release = () => {
        if (inFlight.current === s) inFlight.current = null
      }
      try {
        const view = await call(s)
        release()
        // Nothing comes after a cancel, so that reply is never out of date.
        if (view.status === 'CANCELLED' || (isOpen(s) && viewSeq.current === started)) {
          applyView(view, true)
        } else if (isOpen(s)) {
          // A view arrived meanwhile, and nothing tells which of the two is newer. The command worked, so
          // its caller need not wait for the reload, nor hear that it failed: live updates go on.
          dispatch({ type: 'settled' })
          void reload(s)
        }
      } catch (e) {
        release()
        if (!isOpen(s)) return
        const error = failure(e)
        dispatch({ type: 'failed', error })
        if (!RELOAD_CODES.includes(error.code)) return
        const failed = await reload(s)
        // In the background: another command may be on its way by now.
        if (failed !== null) dispatch({ type: 'failed', error: failed, background: true })
      }
    },
    [applyView, isOpen, reload],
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

  const actions = useMemo<GameActions>(
    () => ({
      pending: state.pending,
      score: (entry: Entry, category: Category, points: number) =>
        run((s) => api.scoreBox(s.gameId, s.playerToken, entry, category, points)),
      extraYams: (entry: Entry, crossOut: Category) =>
        run((s) => api.extraYams(s.gameId, s.playerToken, entry, crossOut)),
      correct: (playerId: string, category: Category, seen: number, points: number | null) =>
        run((s) => api.correct(s.gameId, s.playerToken, playerId, category, seen, points)),
      rewind: (to: number, latest: number) => run((s) => api.rewind(s.gameId, s.playerToken, to, latest)),
      reorder: (playerIds: string[], seen: string[]) =>
        run((s) => api.reorder(s.gameId, s.playerToken, playerIds, seen)),
      addPlayer: (name: string) => run((s) => api.addPlayer(s.gameId, s.playerToken, name)),
      removePlayer: (playerId: string) => run((s) => api.removePlayer(s.gameId, s.playerToken, playerId)),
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
