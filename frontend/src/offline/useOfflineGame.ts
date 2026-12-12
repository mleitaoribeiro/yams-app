import { useCallback, useMemo, useRef, useState } from 'react'
import type { GameActions } from '../game/actions'
import type { Category, GameResult, GameView } from '../game/types'
import {
  extraYamsLocal,
  localResult,
  newLocalGame,
  scoreLocal,
  toView,
  undoLocal,
  type EngineError,
  type LocalGame,
  type Outcome,
} from './engine'

const KEY = 'yams.offline'

export interface OfflineGame {
  view: GameView | null
  result: GameResult | null
  actions: GameActions
  /** The code of the last refused command, or null. */
  error: EngineError | null
  dismissError(): void
  start(names: string[]): EngineError | null
  clear(): void
  saved: boolean
}

function looksLikeGame(v: unknown): v is LocalGame {
  if (typeof v !== 'object' || v === null) return false
  const { players, sheets, current } = v as Record<string, unknown>
  return (
    Array.isArray(players) &&
    players.length > 0 &&
    typeof sheets === 'object' &&
    sheets !== null &&
    typeof current === 'number' &&
    Number.isInteger(current) &&
    current >= 0 &&
    current < players.length
  )
}

function load(): LocalGame | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw === null) return null
    const v: unknown = JSON.parse(raw)
    return looksLikeGame(v) ? v : null
  } catch {
    return null
  }
}

function persist(game: LocalGame | null): void {
  try {
    if (game === null) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, JSON.stringify(game))
  } catch {
    // Storage blocked or full: the game still works, it just won't survive a reload.
  }
}

/** Offline game on one phone: the local engine plus a save in localStorage after every change. */
export function useOfflineGame(): OfflineGame {
  const [game, setGame] = useState<LocalGame | null>(load)
  const [error, setError] = useState<EngineError | null>(null)
  // Always the latest game, so two quick commands never act on a stale one.
  const latest = useRef(game)

  const replace = useCallback((next: LocalGame | null) => {
    latest.current = next
    persist(next)
    setGame(next)
  }, [])

  const apply = useCallback(
    (run: (g: LocalGame) => Outcome): Promise<void> => {
      const g = latest.current
      if (g === null) return Promise.resolve()
      const outcome = run(g)
      if (outcome.ok) {
        setError(null)
        replace(outcome.game)
      } else {
        setError(outcome.error)
      }
      return Promise.resolve()
    },
    [replace],
  )

  const actions = useMemo<GameActions>(
    () => ({
      score: (category: Category, points: number) => apply((g) => scoreLocal(g, category, points)),
      extraYams: (crossOut: Category) => apply((g) => extraYamsLocal(g, crossOut)),
      undo: () => apply(undoLocal),
      pending: false,
    }),
    [apply],
  )

  const start = useCallback(
    (names: string[]): EngineError | null => {
      const outcome = newLocalGame(names)
      if (!outcome.ok) return outcome.error
      setError(null)
      replace(outcome.game)
      return null
    },
    [replace],
  )

  const clear = useCallback(() => {
    setError(null)
    replace(null)
  }, [replace])

  const dismissError = useCallback(() => setError(null), [])

  return {
    view: game === null ? null : toView(game),
    result: game === null ? null : localResult(game),
    actions,
    error,
    dismissError,
    start,
    clear,
    saved: game !== null,
  }
}
