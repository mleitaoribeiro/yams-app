import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { CATEGORIES } from '../game/types'
import { catchUp, crossed, currentOf, emptyBoxes, errorOf, gameAt, must, statusOf, turnEntry, undo } from '../test/offlineGame'
import { owed, sheetOf } from './board'
import { extraYamsLocal, scoreLocal } from './engine'

/** Round 5 with `current` to play: p1 and p2 have 4 boxes, p3 none. */
const round5 = (current: string) =>
  gameAt({ round: 5, played: [], current }, { p1: crossed(4), p2: crossed(4), p3: crossed(0) })

describe('catching up', () => {
  it('fills a box and does not pass the turn', () => {
    const after = must(scoreLocal(round5('p1'), catchUp('p3', 4), 'CHANCE', 20))
    expect(sheetOf(after.board, 'p3').boxes.CHANCE).toBe(20)
    expect(after.board.turn).toEqual({ round: 5, played: [], current: 'p1' })
    expect(owed(after.board, 'p3')).toBe(3)
  })

  it('is a move that can be undone', () => {
    const before = round5('p1')
    const after = must(scoreLocal(before, catchUp('p3', 4), 'CHANCE', 20))
    expect(must(undo(after))).toEqual({ ...before, nextMove: 2 })
  })

  it("still does not pass the turn when it has become that player's turn", () => {
    const after = must(scoreLocal(round5('p3'), catchUp('p3', 4), 'CHANCE', 20))
    expect(currentOf(after)).toBe('p3')
    expect(owed(after.board, 'p3')).toBe(3)
  })

  it('is refused for a player who owes nothing', () => {
    expect(errorOf(scoreLocal(round5('p1'), catchUp('p2', 0), 'CHANCE', 20))).toBe('STALE_TURN')
  })

  it('seen with another count is stale', () => {
    expect(errorOf(scoreLocal(round5('p1'), catchUp('p3', 3), 'CHANCE', 20))).toBe('STALE_TURN')
  })

  it('can be an extra Yams', () => {
    const g = gameAt({ round: 5, played: [], current: 'p1' }, {
      p1: crossed(4),
      p3: { boxes: { YAMS: 50 }, extraYams: null },
    })
    const after = must(extraYamsLocal(g, catchUp('p3', 3), 'CHANCE'))
    expect(sheetOf(after.board, 'p3').extraYams).toBe('CHANCE')
    expect(currentOf(after)).toBe('p1')
    expect(owed(after.board, 'p3')).toBe(2)
  })

  it("passes the turn when it fills the current player's last box", () => {
    const g = gameAt({ round: 14, played: [], current: 'p3' }, { p1: crossed(11), p3: crossed(12) })
    expect(currentOf(must(scoreLocal(g, catchUp('p3', 1), 'CHANCE', 20)))).toBe('p1')
  })

  it('finishes the game with its last box, without moving the turn', () => {
    const g = gameAt({ round: 14, played: [], current: 'p3' }, { p1: crossed(13), p3: crossed(12) })
    const after = must(scoreLocal(g, catchUp('p3', 1), 'CHANCE', 20))
    expect(statusOf(after)).toBe('FINISHED')
    expect(after.board.turn).toEqual({ round: 14, played: [], current: 'p3' })
  })
})

describe('a turn', () => {
  it('passes even when the player owes boxes', () => {
    const g = round5('p3')
    const after = must(scoreLocal(g, turnEntry(g), 'CHANCE', 20))
    expect(currentOf(after)).toBe('p1')
    expect(owed(after.board, 'p3')).toBe(4)
  })

  it('from an earlier round is stale', () => {
    const entry = { playerId: 'p1', catchUp: false, seen: 4 }
    expect(errorOf(scoreLocal(round5('p1'), entry, 'CHANCE', 20))).toBe('STALE_TURN')
  })

  it('can come several times in a row to a late player alone at the end, once per round', () => {
    const alone = gameAt({ round: 14, played: [], current: 'p3' }, {
      p1: crossed(13),
      p2: crossed(13),
      p3: crossed(4),
    })
    const after = must(scoreLocal(alone, turnEntry(alone), 'CHANCE', 20))
    expect(currentOf(after)).toBe('p3')
    expect(errorOf(scoreLocal(after, turnEntry(alone), 'YAMS', 50))).toBe('STALE_TURN')
  })
})

describe('refusals', () => {
  it('scoring for someone who is not in the game is STALE_PLAYERS', () => {
    for (const entry of [{ playerId: 'p9', catchUp: false, seen: 5 }, catchUp('p9', 4)]) {
      expect(errorOf(scoreLocal(round5('p1'), entry, 'CHANCE', 20))).toBe('STALE_PLAYERS')
      expect(errorOf(extraYamsLocal(round5('p1'), entry, 'CHANCE'))).toBe('STALE_PLAYERS')
    }
  })

  it('a stale entry is reported before invalid points', () => {
    expect(errorOf(scoreLocal(round5('p1'), catchUp('p2', 0), 'CHANCE', 99))).toBe('STALE_TURN')
  })
})

it('outside their turn, exactly the players who owe can score', () => {
  const filled = fc.integer({ min: 0, max: CATEGORIES.length - 1 })
  fc.assert(
    fc.property(fc.integer({ min: 1, max: CATEGORIES.length }), filled, filled, (round, of1, of2) => {
      const g = gameAt({ round, played: [], current: 'p1' }, { p1: crossed(of1), p2: crossed(of2) })
      const box = emptyBoxes(g.board, 'p2')[0]
      expect(scoreLocal(g, catchUp('p2', owed(g.board, 'p2')), box, 0).ok).toBe(round - 1 > of2)
      expect(errorOf(scoreLocal(g, { playerId: 'p2', catchUp: false, seen: round }, box, 0))).toBe('STALE_TURN')
    }),
    { seed: 20261229 },
  )
})
