import { describe, expect, it } from 'vitest'
import { en } from '../i18n/en'
import { pt, type Messages } from '../i18n/pt'
import { moveText, type Translate } from './moves'
import type { Move } from './types'

const translate =
  (dictionary: Messages): Translate =>
  (key, params = {}) =>
    dictionary[key].replace(/\{(\w+)\}/g, (whole, name: string) => String(params[name] ?? whole))

const players = [
  { id: 'p-ana', name: 'Ana', hasPhone: true },
  { id: 'p-bruno', name: 'Bruno', hasPhone: true },
]
const by = { number: 1, playerId: 'p-ana', enteredBy: 'p-ana', category: 'FOUR_OF_A_KIND' } as const
const scored: Move = { ...by, type: 'SCORED', points: 17 }
const corrected: Move = { ...by, type: 'CORRECTED', before: 18, points: 17 }
const deleted: Move = { ...by, type: 'CORRECTED', before: 18 }
const extra: Move = { ...by, type: 'EXTRA_YAMS', category: 'CHANCE' }

describe('moveText', () => {
  it.each([
    ['a score', scored, 'Ana · Quadrado: 17'],
    ['a crossed-out box', { ...scored, points: 0 }, 'Ana · Quadrado: riscado'],
    ['an extra Yams', extra, 'Yams extra de Ana (riscou Chance)'],
    ['a correction', corrected, 'Ana · Quadrado: 18 → 17'],
    ['a correction to zero', { ...corrected, points: 0 }, 'Ana · Quadrado: 18 → 0'],
    ['a deleted score', deleted, 'Ana · Quadrado: 18 apagado'],
    ['a move entered by someone else', { ...scored, enteredBy: 'p-bruno' }, 'Ana · Quadrado: 17 — por Bruno'],
    ['a correction by someone else', { ...deleted, enteredBy: 'p-bruno' }, 'Ana · Quadrado: 18 apagado — por Bruno'],
    ['a player no longer listed', { ...scored, playerId: 'p-gone', enteredBy: 'p-gone' }, 'p-gone · Quadrado: 17'],
  ] satisfies [string, Move, string][])('reads %s', (_, move, text) => {
    expect(moveText(translate(pt), players, move)).toBe(text)
  })

  it.each([
    [{ ...scored, enteredBy: 'p-bruno' }, 'Ana · Four of a kind: 17 — by Bruno'],
    [corrected, 'Ana · Four of a kind: 18 → 17'],
    [deleted, 'Ana · Four of a kind: 18 deleted'],
  ] satisfies [Move, string][])('speaks English', (move, text) => {
    expect(moveText(translate(en), players, move)).toBe(text)
  })
})
