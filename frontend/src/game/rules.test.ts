import { describe, expect, it } from 'vitest'
import { allowedPoints, bonusState, canExtraYams, correctionMode, emptyCategories, isAllowed, parsePoints } from './rules'
import { CATEGORIES, type SheetView } from './types'

const sheet = (over: Partial<SheetView> = {}): SheetView => ({
  playerId: 'p',
  boxes: {},
  extraYams: null,
  upperTotal: 0,
  bonus: 0,
  lowerTotal: 0,
  total: 0,
  owed: 0,
  ...over,
})

describe('allowedPoints', () => {
  it('lists multiples for the upper section', () => {
    expect(allowedPoints('FOURS')).toEqual([0, 4, 8, 12, 16, 20])
  })
  it('lists 0 and 5..30 for free-sum boxes', () => {
    const expected = [0, ...Array.from({ length: 26 }, (_, i) => i + 5)]
    for (const c of ['THREE_OF_A_KIND', 'FOUR_OF_A_KIND', 'CHANCE'] as const) {
      expect(allowedPoints(c)).toEqual(expected)
    }
  })
  it('lists the fixed-value boxes', () => {
    expect(allowedPoints('FULL_HOUSE')).toEqual([0, 25])
    expect(allowedPoints('SMALL_STRAIGHT')).toEqual([0, 30])
    expect(allowedPoints('LARGE_STRAIGHT')).toEqual([0, 40])
    expect(allowedPoints('YAMS')).toEqual([0, 50])
  })
})

describe('isAllowed', () => {
  it('accepts and rejects points', () => {
    expect(isAllowed('FOUR_OF_A_KIND', 17)).toBe(true)
    expect(isAllowed('FOUR_OF_A_KIND', 4)).toBe(false)
  })
  it('always allows crossing out', () => {
    for (const c of CATEGORIES) expect(isAllowed(c, 0)).toBe(true)
  })
})

describe('parsePoints', () => {
  it.each([
    ['', null],
    [' 17 ', 17],
    ['017', 17],
    ['17.5', null],
    ['-5', null],
    ['1e1', null],
  ])('parses %j as %j', (raw, expected) => {
    expect(parsePoints(raw)).toBe(expected)
  })
})

describe('bonusState', () => {
  it('is reached at 63', () => {
    expect(bonusState(sheet({ upperTotal: 63 }))).toBe('reached')
  })
  it('is pending while upper boxes are empty', () => {
    expect(bonusState(sheet({ upperTotal: 40, boxes: { ONES: 3 } }))).toBe('pending')
  })
  it('is missed when the upper section is full and below 63', () => {
    const boxes = { ONES: 3, TWOS: 6, THREES: 9, FOURS: 8, FIVES: 5, SIXES: 9 }
    expect(bonusState(sheet({ upperTotal: 40, boxes }))).toBe('missed')
  })
})

describe('canExtraYams', () => {
  it('is true with Yams 50, no extra yet and an empty box', () => {
    expect(canExtraYams(sheet({ boxes: { YAMS: 50 } }))).toBe(true)
  })
  it('is false with Yams crossed out', () => {
    expect(canExtraYams(sheet({ boxes: { YAMS: 0 } }))).toBe(false)
  })
  it('is false once used', () => {
    expect(canExtraYams(sheet({ boxes: { YAMS: 50 }, extraYams: { crossOut: 'CHANCE' } }))).toBe(false)
  })
  it('is false when no other box is empty', () => {
    const boxes = Object.fromEntries(CATEGORIES.map((c) => [c, c === 'YAMS' ? 50 : 0]))
    expect(canExtraYams(sheet({ boxes }))).toBe(false)
  })
})

describe('emptyCategories', () => {
  it('lists unfilled boxes in sheet order', () => {
    const boxes = { ONES: 1, YAMS: 0 }
    const empty = emptyCategories(sheet({ boxes }))
    expect(empty).toHaveLength(11)
    expect(empty[0]).toBe('TWOS')
    expect(empty).not.toContain('YAMS')
  })
})

describe('correctionMode', () => {
  const sheet = (extraYams: SheetView['extraYams']): SheetView => ({
    playerId: 'p',
    boxes: { YAMS: 50, CHANCE: 0, ONES: 3 },
    extraYams,
    upperTotal: 3,
    bonus: 0,
    lowerTotal: 50,
    total: 53,
    owed: 0,
  })

  it('lets any box be changed without an extra Yams', () => {
    expect(correctionMode(sheet(null), 'YAMS')).toBe('free')
    expect(correctionMode(sheet(null), 'CHANCE')).toBe('free')
  })

  it('only deletes the box an extra Yams crossed out, and locks the Yams box', () => {
    const extra = sheet({ crossOut: 'CHANCE' })
    expect(correctionMode(extra, 'CHANCE')).toBe('deleteOnly')
    expect(correctionMode(extra, 'YAMS')).toBe('locked')
    expect(correctionMode(extra, 'ONES')).toBe('free')
  })
})
