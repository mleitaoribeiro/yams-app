import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { allowedPoints } from '../game/rules'
import { CATEGORIES, UPPER, type Category } from '../game/types'
import {
  catchUp,
  currentOf,
  errorOf,
  extraYams,
  game,
  must,
  play,
  playFull,
  statusOf,
} from '../test/offlineGame'
import { owed, sheetOf } from './board'
import { correctLocal, extraYamsLocal, scoreLocal } from './engine'
import { localResult, toView } from './view'

/** Two players with every box crossed out; p2 entered the last one. */
const finished = () => playFull(game('Ana', 'Rui'))

/** p1 alone, with a Yams and an extra Yams that crossed out Chance. */
const extraYamsGame = () => must(extraYams(play(game('Ana'), ['p1', 'YAMS', 50]), 'CHANCE'))

describe('corrections', () => {
  it('a score entered in the wrong box can be moved without using a turn', () => {
    const g = play(
      game('Ana', 'Rui', 'Eva'),
      ['p1', 'FOUR_OF_A_KIND', 18],
      ['p2', 'CHANCE', 10],
      ['p3', 'CHANCE', 11],
      ['p1', 'SIXES', 12],
    )
    const deleted = must(correctLocal(g, 'p1', 'FOUR_OF_A_KIND', 18, null))
    expect(currentOf(deleted)).toBe('p2')
    const moved = must(scoreLocal(deleted, catchUp('p1', 1), 'THREE_OF_A_KIND', 18))
    expect(sheetOf(moved.board, 'p1').boxes).toEqual({ THREE_OF_A_KIND: 18, SIXES: 12 })
    expect(currentOf(moved)).toBe('p2')
  })

  it('are moves recording both values and the board before', () => {
    const g = play(game('Ana', 'Rui'), ['p1', 'SIXES', 18])
    const after = must(correctLocal(g, 'p1', 'SIXES', 18, 12))
    const move = { number: 2, type: 'CORRECTED', playerId: 'p1', category: 'SIXES', before: 18, points: 12 }
    expect(after.moves.at(-1)).toEqual({ move, board: g.board })
    expect(toView(after).moves.at(-1)).toEqual({ ...move, enteredBy: 'p1' })
    expect(currentOf(after)).toBe('p2')
  })

  it('a delete is a move without points', () => {
    const g = play(game('Ana', 'Rui'), ['p1', 'SIXES', 18])
    expect(toView(must(correctLocal(g, 'p1', 'SIXES', 18, null))).moves.at(-1)).not.toHaveProperty('points')
  })

  it('are not described by lastAction', () => {
    const g = play(game('Ana', 'Rui'), ['p1', 'SIXES', 18])
    expect(toView(g).lastAction).not.toBeNull()
    expect(toView(must(correctLocal(g, 'p1', 'SIXES', 18, 12))).lastAction).toBeNull()
  })

  it('replacing a score updates the totals and the bonus', () => {
    const upper = UPPER.map((c, i): [string, Category, number] => ['p1', c, 3 * (i + 1)])
    const g = play(game('Ana'), ...upper)
    expect(toView(g).sheets[0].total).toBe(98)
    const sheet = toView(must(correctLocal(g, 'p1', 'THREES', 9, 6))).sheets[0]
    expect([sheet.bonus, sheet.total]).toEqual([0, 60])
  })

  it('seen with another value, or on an empty box, are stale', () => {
    const g = play(game('Ana', 'Rui'), ['p1', 'SIXES', 18])
    expect(errorOf(correctLocal(g, 'p1', 'SIXES', 12, 24))).toBe('STALE_TURN')
    expect(errorOf(correctLocal(g, 'p1', 'SIXES', 12, null))).toBe('STALE_TURN')
    expect(errorOf(correctLocal(g, 'p2', 'SIXES', 0, null))).toBe('STALE_TURN')
  })

  it('refuse a value the box does not accept', () => {
    const g = play(game('Ana', 'Rui'), ['p1', 'SIXES', 18])
    expect(errorOf(correctLocal(g, 'p1', 'SIXES', 18, 7))).toBe('INVALID_POINTS')
  })
})

describe('corrections with an extra Yams', () => {
  it('deleting the cross-out takes away its 50, and it can be entered again', () => {
    const deleted = must(correctLocal(extraYamsGame(), 'p1', 'CHANCE', 0, null))
    expect(toView(deleted).sheets[0]).toMatchObject({ total: 50, extraYams: null })
    const again = must(extraYamsLocal(deleted, catchUp('p1', 1), 'SIXES'))
    expect(toView(again).sheets[0].total).toBe(100)
  })

  it('deleting another box keeps the extra Yams', () => {
    const g = play(extraYamsGame(), ['p1', 'SIXES', 18])
    expect(sheetOf(must(correctLocal(g, 'p1', 'SIXES', 18, null)).board, 'p1').extraYams).toBe('CHANCE')
  })

  it('the cross-out cannot be replaced', () => {
    expect(errorOf(correctLocal(extraYamsGame(), 'p1', 'CHANCE', 0, 20))).toBe('CORRECTION_NOT_ALLOWED')
  })

  it('the Yams box cannot be replaced or deleted', () => {
    for (const points of [0, 50, null])
      expect(errorOf(correctLocal(extraYamsGame(), 'p1', 'YAMS', 50, points))).toBe('CORRECTION_NOT_ALLOWED')
  })

  it('a refusal reports the player, then the value seen, the box and the points', () => {
    const g = extraYamsGame()
    expect(errorOf(correctLocal(g, 'p9', 'SIXES', 0, null))).toBe('STALE_PLAYERS')
    expect(errorOf(correctLocal(g, 'p1', 'CHANCE', 5, 99))).toBe('STALE_TURN')
    expect(errorOf(correctLocal(g, 'p1', 'CHANCE', 0, 99))).toBe('CORRECTION_NOT_ALLOWED')
  })
})

describe('corrections on a finished game', () => {
  it('a replacement keeps it finished with a new ranking', () => {
    const after = must(correctLocal(finished(), 'p2', 'CHANCE', 0, 20))
    expect(localResult(after)?.standings.map((s) => [s.playerId, s.place, s.total])).toEqual([
      ['p2', 1, 20],
      ['p1', 2, 0],
    ])
  })

  it("a delete reopens it on that player's turn", () => {
    for (const p of ['p1', 'p2']) {
      const after = must(correctLocal(finished(), p, 'CHANCE', 0, null))
      expect(currentOf(after)).toBe(p)
      expect(owed(after.board, p)).toBe(1)
    }
  })

  it('two deletes can both be refilled and finish it', () => {
    for (const [first, second] of [['p1', 'p2'], ['p2', 'p1']]) {
      const one = must(correctLocal(finished(), first, 'CHANCE', 0, null))
      const two = must(correctLocal(one, second, 'ONES', 0, null))
      expect(currentOf(two)).toBe(first)
      const refilled = play(two, [first, 'CHANCE', 20])
      expect(currentOf(refilled)).toBe(second)
      expect(statusOf(play(refilled, [second, 'ONES', 3]))).toBe('FINISHED')
    }
  })

  it('after two deletes, the player who is not current can refill first', () => {
    const one = must(correctLocal(playFull(game('Ana', 'Rui', 'Eva')), 'p1', 'CHANCE', 0, null))
    const two = must(correctLocal(one, 'p2', 'ONES', 0, null))
    expect(currentOf(two)).toBe('p1')
    const caughtUp = must(scoreLocal(two, catchUp('p2', 1), 'ONES', 3))
    expect(currentOf(caughtUp)).toBe('p1')
    const done = play(caughtUp, ['p1', 'CHANCE', 20])
    expect(statusOf(done)).toBe('FINISHED')
    expect(currentOf(done)).toBeNull()
  })
})

it('deleting a box then entering the same value gives the same sheet', () => {
  const entry = fc
    .constantFrom(...CATEGORIES)
    .chain((c) => fc.constantFrom(...allowedPoints(c)).map((points): [Category, number] => [c, points]))
  const entries = fc.uniqueArray(entry, { minLength: 1, selector: ([c]) => c })
  fc.assert(
    fc.property(entries, fc.nat(), (scores, pick) => {
      const g = play(game('Ana'), ...scores.map(([c, points]): [string, Category, number] => ['p1', c, points]))
      const [box, points] = scores[pick % scores.length]
      const deleted = must(correctLocal(g, 'p1', box, points, null))
      const refilled = must(scoreLocal(deleted, catchUp('p1', 1), box, points))
      expect(sheetOf(refilled.board, 'p1')).toEqual(sheetOf(g.board, 'p1'))
    }),
    { seed: 20261229 },
  )
})
