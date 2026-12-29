import fc from 'fast-check'
import { expect, it } from 'vitest'
import { CATEGORIES } from '../game/types'
import { catchUp, emptyBoxes, game, latestMove, must, playFull, score } from '../test/offlineGame'
import { isComplete, owed, sheetOf } from './board'
import {
  addPlayerLocal,
  correctLocal,
  removePlayerLocal,
  reorderLocal,
  rewindLocal,
  scoreLocal,
  type LocalGame,
  type Outcome,
} from './engine'
import { loadGame } from './save'

/** Whatever a table does to a game, someone can always go on playing it to the end. */

type Operation = 'score' | 'catchUp' | 'replace' | 'delete' | 'rewind' | 'reorder' | 'add' | 'remove'

// Mostly scores, so that many games finish and are reopened. Removals are often skipped, since they need a
// player with no moves, so they are tried often.
const operation = fc.oneof(
  ...(
    [
      [16, 'score'],
      [6, 'catchUp'],
      [1, 'replace'],
      [1, 'delete'],
      [1, 'rewind'],
      [1, 'reorder'],
      [1, 'add'],
      [5, 'remove'],
    ] as [number, Operation][]
  ).map(([weight, op]) => ({ weight, arbitrary: fc.constant(op) })),
)

const steps = fc.array(fc.tuple(operation, fc.nat(10000)), { maxLength: 80, size: 'max' })
const size = fc.integer({ min: 1, max: 4 })

const isFinished = (g: LocalGame) => isComplete(g.board, g.players)

const corrections = (g: LocalGame, points: number | null): Outcome[] =>
  g.players.flatMap(({ id }) =>
    CATEGORIES.flatMap((box) => {
      const seen = sheetOf(g.board, id).boxes[box]
      return seen === undefined ? [] : [correctLocal(g, id, box, seen, points)]
    }),
  )

const rewinds = (g: LocalGame): Outcome[] => g.moves.map((m) => rewindLocal(g, m.move.number, latestMove(g)))

/** Every move of one player to another seat. */
function reorders(g: LocalGame): Outcome[] {
  const ids = g.players.map((p) => p.id)
  return ids.flatMap((id, from) =>
    ids.flatMap((_, seat) =>
      seat === from ? [] : [reorderLocal(g, ids.filter((other) => other !== id).toSpliced(seat, 0, id), ids)],
    ),
  )
}

/** Every way to carry out `op` now; empty when it is not allowed. */
function legal(g: LocalGame, op: Operation): Outcome[] {
  if (op === 'replace') return corrections(g, 0)
  if (op === 'delete') return corrections(g, null)
  if (op === 'rewind') return rewinds(g)
  if (isFinished(g)) return []
  switch (op) {
    case 'score':
      return emptyBoxes(g.board, g.board.turn.current).map((box) => score(g, box, 0))
    case 'catchUp':
      return g.players
        .filter((p) => owed(g.board, p.id) > 0)
        .flatMap((p) =>
          emptyBoxes(g.board, p.id).map((box) => scoreLocal(g, catchUp(p.id, owed(g.board, p.id)), box, 0)),
        )
    case 'reorder':
      return reorders(g)
    case 'add':
      return g.players.length < 20 ? [addPlayerLocal(g, `N${g.nextPlayer}`)] : []
    case 'remove':
      return g.players
        .filter((p) => g.players.length > 1 && !g.moves.some((m) => m.move.playerId === p.id))
        .map((p) => removePlayerLocal(g, p.id))
  }
}

function step(g: LocalGame, [op, pick]: [Operation, number]): LocalGame {
  const options = legal(g, op)
  return options.length === 0 ? g : must(options[pick % options.length])
}

const start = (n: number) => game(...Array.from({ length: n }, (_, i) => `P${i}`))

/** Finished, or with someone at the table to play who has an empty box. */
const isPlayable = (g: LocalGame): boolean =>
  isFinished(g) ||
  (g.players.some((p) => p.id === g.board.turn.current) && emptyBoxes(g.board, g.board.turn.current).length > 0)

it('after any operations, and any rewind from there, somebody can play and the game can be finished', () => {
  const seen = new Set<string>()
  fc.assert(
    fc.property(size, steps, (n, todo) => {
      let g = start(n)
      for (const next of todo) {
        const before = g
        g = step(g, next)
        if (g !== before) seen.add(next[0])
        expect(isPlayable(g)).toBe(true)
        expect(rewinds(g).every((back) => isPlayable(must(back)))).toBe(true)
      }
      // Whatever can be played can be saved and opened again.
      expect(loadGame(JSON.stringify(g))).toEqual(g)
      expect(isFinished(playFull(g))).toBe(true)
    }),
    { seed: 20261229 },
  )
  // The walk must really exercise every operation.
  expect(seen.size).toBe(8)
}, 30_000)

it('a reorder changes neither the sheets nor the current player', () => {
  const keys = fc.array(fc.nat(), { minLength: 20, maxLength: 20 })
  fc.assert(
    fc.property(size, steps, keys, (n, todo, sortKeys) => {
      const g = todo.reduce(step, start(n))
      if (isFinished(g)) return
      const ids = g.players.map((p) => p.id)
      const order = ids
        .map((id, i) => ({ id, key: sortKeys[i] }))
        .sort((x, y) => x.key - y.key)
        .map((p) => p.id)
      const next = must(reorderLocal(g, order, ids))
      expect(next.players.map((p) => p.id)).toEqual(order)
      expect({ ...next, players: g.players }).toEqual(g)
    }),
    { seed: 20261229 },
  )
}, 30_000)
