import { describe, expect, it } from 'vitest'
import { crossed } from '../test/offlineGame'
import { isComplete, markPlayed, owed, passTurn, remove, settle, sheetOf, turnsGone, type Board } from './board'

const players = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }]
const full = crossed(13)

const board = (sheets: Board['sheets'], round: number, played: string[], current: string): Board => ({
  sheets,
  turn: { round, played, current },
})

describe('passing the turn', () => {
  it('goes to the next seat that has not played', () => {
    const next = passTurn(board({}, 1, ['p1'], 'p1'), ['p2', 'p3', 'p1'])
    expect(next.turn).toEqual({ round: 1, played: ['p1'], current: 'p2' })
  })

  it('skips a player who already played this round', () => {
    expect(passTurn(board({}, 1, ['p1', 'p2'], 'p2'), ['p1', 'p3', 'p2']).turn.current).toBe('p3')
  })

  it('starts a new round at the next seat when all have played', () => {
    const next = passTurn(board({}, 1, ['p1', 'p2', 'p3'], 'p3'), ['p1', 'p2', 'p3'])
    expect(next.turn).toEqual({ round: 2, played: [], current: 'p1' })
  })

  it('skips a full sheet, and its owner alone can go again', () => {
    const next = passTurn(board({ p1: full, p2: full }, 13, ['p1', 'p2', 'p3'], 'p3'), ['p1', 'p2', 'p3'])
    expect(next.turn).toEqual({ round: 14, played: [], current: 'p3' })
  })
})

describe('removing a player from the board', () => {
  it('gives the turn to the next seat when every other sheet is full', () => {
    const left = remove(board({ p1: full, p3: full }, 13, ['p1'], 'p2'), 'p2', players)
    expect(left).toEqual(board({ p1: full, p3: full }, 13, ['p1'], 'p3'))
  })

  it('leaves the turn where it is when they are not current', () => {
    const left = remove(board({ p1: full, p2: full }, 2, ['p1'], 'p3'), 'p1', players)
    expect(left).toEqual(board({ p2: full }, 2, [], 'p3'))
  })
})

describe('sheets and turns', () => {
  it('reads an absent sheet as empty', () => {
    expect(sheetOf(board({}, 1, [], 'p1'), 'p1')).toEqual({ boxes: {}, extraYams: null })
  })

  it("is complete only when every listed player's sheet is full", () => {
    const b = board({ p1: full, p2: full }, 13, [], 'p1')
    expect(isComplete(b, players.slice(0, 2))).toBe(true)
    expect(isComplete(b, players)).toBe(false)
  })

  it('markPlayed adds the player to the round, once', () => {
    const marked = markPlayed(board({}, 3, ['p1'], 'p2'), 'p2')
    expect(marked.turn).toEqual({ round: 3, played: ['p1', 'p2'], current: 'p2' })
    expect(markPlayed(marked, 'p2')).toEqual(marked)
  })
})

describe('owed boxes', () => {
  it('are the turns that have gone by minus the boxes filled', () => {
    const b = board({ p1: crossed(4), p2: crossed(4) }, 5, [], 'p1')
    expect(['p1', 'p2', 'p3'].map((p) => owed(b, p))).toEqual([0, 0, 4])
  })

  it('count the turn just taken in this round', () => {
    const b = board({ p1: crossed(4) }, 5, ['p3'], 'p1')
    expect(turnsGone(b, 'p3')).toBe(5)
    expect(turnsGone(b, 'p1')).toBe(4)
  })

  it('never count more turns than there are boxes', () => {
    expect(turnsGone(board({ p3: crossed(4) }, 15, ['p3'], 'p3'), 'p3')).toBe(13)
  })
})

describe('settle', () => {
  it('leaves the turn with a current player who has an empty box', () => {
    const b = board({ p1: full }, 1, [], 'p2')
    expect(settle(b, players)).toEqual(b)
  })

  it("passes a full current player's turn on from their seat", () => {
    const b = board({ p2: full }, 1, ['p1'], 'p2')
    expect(settle(b, players).turn).toEqual({ round: 1, played: ['p1'], current: 'p3' })
  })

  it('leaves the turn where it is once every sheet is full', () => {
    const b = board({ p1: full, p2: full, p3: full }, 13, [], 'p2')
    expect(settle(b, players)).toEqual(b)
  })
})
