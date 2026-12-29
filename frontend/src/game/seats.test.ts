import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { brunoWithoutPhone, inProgressView, movesUpTo } from '../test/fixtures'
import { canRemove, moveAfter, step } from './seats'

const ids = ['a', 'b', 'c']

describe('step', () => {
  it.each([
    ['a', 1, ['b', 'a', 'c']],
    ['b', -1, ['b', 'a', 'c']],
    ['b', 1, ['a', 'c', 'b']],
    ['c', -1, ['a', 'c', 'b']],
    ['a', -1, ids],
    ['c', 1, ids],
  ] as const)('moves %s by %i', (id, by, expected) => {
    expect(step(ids, id, by)).toEqual(expected)
  })
})

describe('moveAfter', () => {
  it.each([
    ['a', 'c', ['b', 'c', 'a']],
    ['a', 'b', ['b', 'a', 'c']],
    ['c', null, ['c', 'a', 'b']],
    ['c', 'a', ['a', 'c', 'b']],
    ['a', null, ids],
    ['b', 'b', ids],
  ] as const)('moves %s after %s', (id, after, expected) => {
    expect(moveAfter(ids, id, after)).toEqual(expected)
  })
})

it('step and moveAfter always keep the same ids', () => {
  const table = fc
    .uniqueArray(fc.string(), { minLength: 1, maxLength: 20 })
    .chain((all) =>
      fc.tuple(
        fc.constant(all),
        fc.constantFrom(...all),
        fc.option(fc.constantFrom(...all)),
        fc.constantFrom(-1 as const, 1 as const),
      ),
    )
  fc.assert(
    fc.property(table, ([all, id, after, by]) => {
      expect([...step(all, id, by)].sort()).toEqual([...all].sort())
      expect([...moveAfter(all, id, after)].sort()).toEqual([...all].sort())
    }),
  )
})

describe('canRemove', () => {
  const view = brunoWithoutPhone(inProgressView())

  it('allows a player without a phone and without moves', () => {
    expect(canRemove(view, 'p-bruno')).toBe(true)
  })

  it('refuses a player with a phone, or one who is gone', () => {
    expect(canRemove(view, 'p-ana')).toBe(false)
    expect(canRemove(view, 'p-none')).toBe(false)
  })

  it('refuses a player with a move in the history', () => {
    const moves = movesUpTo(1).map((m) => ({ ...m, playerId: 'p-bruno' }))
    expect(canRemove({ ...view, moves }, 'p-bruno')).toBe(false)
  })

  it('refuses the last player', () => {
    expect(canRemove({ ...view, players: view.players.slice(1, 2) }, 'p-bruno')).toBe(false)
  })
})
