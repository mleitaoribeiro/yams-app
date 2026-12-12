import { useCallback, useMemo, useRef, useState } from 'react'
import type { GameActions } from '../game/actions'
import { CATEGORIES, type Category, type GameResult, type GameView } from '../game/types'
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
  /** The box the refused command was about, for messages that name it. */
  errorCategory: Category | null
  dismissError(): void
  start(names: string[]): EngineError | null
  clear(): void
  saved: boolean
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

const isCategory = (v: unknown) => CATEGORIES.some((c) => c === v)

function isSheet(v: unknown): boolean {
  if (!isRecord(v) || !isRecord(v.boxes)) return false
  const boxesOk = Object.entries(v.boxes).every(([c, n]) => isCategory(c) && typeof n === 'number')
  return boxesOk && (v.extraYams === null || isCategory(v.extraYams))
}

function isSnapshot(v: unknown): boolean {
  if (!isRecord(v) || !Array.isArray(v.players) || v.players.length === 0) return false
  const { players, sheets, current } = v
  if (!isRecord(sheets) || typeof current !== 'number') return false
  if (!Number.isInteger(current) || current < 0 || current >= players.length) return false
  return players.every(
    (p: unknown) =>
      isRecord(p) &&
      typeof p.id === 'string' &&
      typeof p.name === 'string' &&
      Object.hasOwn(sheets, p.id) &&
      isSheet(sheets[p.id]),
  )
}

function isAction(v: unknown): boolean {
  if (!isRecord(v)) return false
  if (v.type === 'SCORED') return isCategory(v.category) && typeof v.points === 'number'
  return v.type === 'EXTRA_YAMS' && isCategory(v.crossOut)
}

function looksLikeGame(v: unknown): v is LocalGame {
  if (!isSnapshot(v) || !isRecord(v)) return false
  const { last } = v
  if (last === null) return true
  return isRecord(last) && typeof last.playerId === 'string' && isAction(last.action) && isSnapshot(last.before)
}

function load(): LocalGame | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw === null) return null
    const v: unknown = JSON.parse(raw)
    if (!looksLikeGame(v)) return null
    // Safety net: a save that still cannot be rendered is discarded rather than crashing every reload.
    toView(v)
    localResult(v)
    return v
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
      score: (category: Category, points: number) => apply((g) => scoreLocal(g, category, points), category),
      extraYams: (crossOut: Category) => apply((g) => extraYamsLocal(g, crossOut), crossOut),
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
    errorCategory,
    dismissError,
    start,
    clear,
    saved: game !== null,
  }
}
