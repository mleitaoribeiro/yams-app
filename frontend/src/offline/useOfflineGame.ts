import { useCallback, useMemo, useRef, useState } from 'react'
import type { GameActions } from '../game/actions'
import type { Category, Entry, GameResult, GameView } from '../game/types'
import {
  addPlayerLocal,
  correctLocal,
  extraYamsLocal,
  newLocalGame,
  removePlayerLocal,
  reorderLocal,
  rewindLocal,
  scoreLocal,
  type EngineError,
  type LocalGame,
  type Outcome,
} from './engine'
import { loadGame } from './save'
import { localResult, toView } from './view'

const KEY = 'yams.offline'

export interface OfflineGame {
  view: GameView | null
  result: GameResult | null
  actions: GameActions
  /** The code of the last refused command, or null. */
  error: EngineError | null
  /** The box the refused command was about, for messages that name it. */
  errorCategory: Category | null
  dismissError(): void
  start(names: string[]): EngineError | null
  clear(): void
  saved: boolean
}

function load(): LocalGame | null {
  try {
    return loadGame(localStorage.getItem(KEY))
  } catch {
    // Storage blocked: play without a save.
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
  const [errorCategory, setErrorCategory] = useState<Category | null>(null)
  // Always the latest game, so two quick commands never act on a stale one.
  const latest = useRef(game)

  const replace = useCallback((next: LocalGame | null) => {
    latest.current = next
    persist(next)
    setGame(next)
  }, [])

  const apply = useCallback(
    (run: (g: LocalGame) => Outcome, category: Category | null = null): Promise<void> => {
      const g = latest.current
      if (g === null) return Promise.resolve()
      const outcome = run(g)
      if (outcome.ok) {
        setError(null)
        replace(outcome.game)
      } else {
        setError(outcome.error)
        setErrorCategory(category)
      }
      return Promise.resolve()
    },
    [replace],
  )

  const actions = useMemo<GameActions>(
    () => ({
      score: (entry: Entry, category: Category, points: number) =>
        apply((g) => scoreLocal(g, entry, category, points), category),
      extraYams: (entry: Entry, crossOut: Category) =>
        apply((g) => extraYamsLocal(g, entry, crossOut), crossOut),
      correct: (playerId: string, category: Category, seen: number, points: number | null) =>
        apply((g) => correctLocal(g, playerId, category, seen, points), category),
      rewind: (to: number, latest: number) => apply((g) => rewindLocal(g, to, latest)),
      reorder: (playerIds: string[], seen: string[]) => apply((g) => reorderLocal(g, playerIds, seen)),
      addPlayer: (name: string) => apply((g) => addPlayerLocal(g, name)),
      removePlayer: (playerId: string) => apply((g) => removePlayerLocal(g, playerId)),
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
    errorCategory,
    dismissError,
    start,
    clear,
    saved: game !== null,
  }
}
