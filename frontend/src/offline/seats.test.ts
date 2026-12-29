import { describe, expect, it } from 'vitest'
import {
  crossOut,
  currentOf,
  errorOf,
  game,
  latestMove,
  must,
  playFull,
  statusOf,
  undo,
} from '../test/offlineGame'
import { owed, sheetOf } from './board'
import { addPlayerLocal, correctLocal, removePlayerLocal, reorderLocal, rewindLocal, type LocalGame } from './engine'
import { localResult, toView } from './view'

const two = () => game('Ana', 'Rui')
const three = () => game('Ana', 'Rui', 'Eva')
const ids = (g: LocalGame) => g.players.map((p) => p.id)
const add = (g: LocalGame, name = 'Avó') => must(addPlayerLocal(g, name))

/** p1 has a full sheet and p2, added before the last box, an empty one: it is p2's turn. */
const onlyNewcomerLeft = () => crossOut(add(crossOut(game('Ana'), 12)), 1)

describe('reordering', () => {
  it('keeps whose turn it is and lets nobody play twice in a round', () => {
    const g = must(reorderLocal(crossOut(three(), 1), ['p2', 'p1', 'p3'], ['p1', 'p2', 'p3']))
    expect(ids(g)).toEqual(['p2', 'p1', 'p3'])
    expect(currentOf(g)).toBe('p2')
    const after = crossOut(g, 1)
    expect(currentOf(after)).toBe('p3')
    expect(crossOut(after, 1).board.turn).toEqual({ round: 2, played: [], current: 'p2' })
  })

  it('with another order seen, a missing or a repeated player is STALE_PLAYERS', () => {
    const seen = ['p1', 'p2', 'p3']
    const stale = [
      [['p2', 'p1', 'p3'], ['p2', 'p1', 'p3']],
      [['p2', 'p1', 'p3'], ['p1', 'p2']],
      [['p2', 'p1'], seen],
      [['p2', 'p1', 'p1'], seen],
      [['p2', 'p1', 'p3', 'p3'], seen],
      [['p2', 'p1', 'p9'], seen],
    ]
    for (const [order, from] of stale) expect(errorOf(reorderLocal(three(), order, from))).toBe('STALE_PLAYERS')
  })
})

describe('adding a player', () => {
  it('in round 5 gives them the last seat and four owed boxes', () => {
    const g = add(crossOut(two(), 9))
    expect(g.players.at(-1)).toEqual({ id: 'p3', name: 'Avó' })
    expect(g.board.turn).toEqual({ round: 5, played: ['p1'], current: 'p2' })
    expect(owed(g.board, 'p3')).toBe(4)
    expect(toView(g).sheets.map((s) => s.owed)).toEqual([0, 0, 4])
    expect(currentOf(crossOut(g, 1))).toBe('p3')
  })

  it('trims the name and refuses an invalid or taken one, and a 21st player', () => {
    expect(add(two(), '  Avó ').players.at(-1)?.name).toBe('Avó')
    for (const name of ['  ', 'x'.repeat(21), 'a\tb'])
      expect(errorOf(addPlayerLocal(two(), name))).toBe('INVALID_PLAYER_NAME')
    expect(errorOf(addPlayerLocal(two(), ' ana '))).toBe('NAME_TAKEN')
    const table = game(...Array.from({ length: 20 }, (_, i) => `P${i}`))
    expect(errorOf(addPlayerLocal(table, 'p0'))).toBe('NAME_TAKEN')
    expect(errorOf(addPlayerLocal(table, 'Avó'))).toBe('GAME_FULL')
  })
})

describe('removing a player', () => {
  it('without moves works, and the turn passes on if it was theirs', () => {
    const waiting = must(removePlayerLocal(crossOut(three(), 1), 'p3'))
    expect(ids(waiting)).toEqual(['p1', 'p2'])
    expect(waiting.board.turn).toEqual({ round: 1, played: ['p1'], current: 'p2' })
    const theirs = must(removePlayerLocal(crossOut(three(), 2), 'p3'))
    expect(theirs.board.turn).toEqual({ round: 2, played: [], current: 'p1' })
  })

  it('gives their turn to the seats after theirs first', () => {
    const g = crossOut(must(reorderLocal(add(three()), ['p1', 'p4', 'p2', 'p3'], ['p1', 'p2', 'p3', 'p4'])), 1)
    expect(currentOf(g)).toBe('p4')
    expect(currentOf(must(removePlayerLocal(g, 'p4')))).toBe('p2')
  })

  it('removing p2 of 3 and adding someone gives p4', () => {
    const g = add(must(removePlayerLocal(three(), 'p2')))
    expect(ids(g)).toEqual(['p1', 'p3', 'p4'])
  })

  it('who is the only one with empty boxes finishes the game', () => {
    expect(currentOf(onlyNewcomerLeft())).toBe('p2')
    const done = must(removePlayerLocal(onlyNewcomerLeft(), 'p2'))
    expect(statusOf(done)).toBe('FINISHED')
    expect(localResult(done)?.standings.map((s) => s.playerId)).toEqual(['p1'])
  })

  it('with a move is refused until that move is undone', () => {
    const scored = crossOut(three(), 3)
    expect(errorOf(removePlayerLocal(scored, 'p3'))).toBe('PLAYER_NOT_REMOVABLE')
    expect(ids(must(removePlayerLocal(must(undo(scored)), 'p3')))).toEqual(['p1', 'p2'])
  })

  it('the last player cannot be removed', () => {
    expect(errorOf(removePlayerLocal(game('Ana'), 'p1'))).toBe('PLAYER_NOT_REMOVABLE')
  })

  it('who is gone is STALE_PLAYERS', () => {
    expect(errorOf(removePlayerLocal(two(), 'p3'))).toBe('STALE_PLAYERS')
  })
})

describe('rewinding after the players changed', () => {
  it('keeps players added later, with an empty sheet', () => {
    const g = crossOut(add(crossOut(two(), 2)), 3)
    expect(Object.keys(sheetOf(g.board, 'p3').boxes)).toHaveLength(1)
    const back = must(rewindLocal(g, 2, 5))
    expect(ids(back)).toEqual(['p1', 'p2', 'p3'])
    expect(sheetOf(back.board, 'p3').boxes).toEqual({})
    expect(back.board.turn).toEqual({ round: 1, played: ['p1'], current: 'p2' })
  })

  it('keeps the seat order and passes the next turn by it', () => {
    const g = must(reorderLocal(crossOut(three(), 2), ['p1', 'p3', 'p2'], ['p1', 'p2', 'p3']))
    const back = must(rewindLocal(g, 1, 2))
    expect(ids(back)).toEqual(['p1', 'p3', 'p2'])
    expect(currentOf(crossOut(back, 1))).toBe('p3')
  })

  it('passes on the turn of a removed player', () => {
    const corrected = must(correctLocal(crossOut(three(), 2), 'p1', 'ONES', 0, 3))
    expect(currentOf(corrected)).toBe('p3')
    const back = must(rewindLocal(must(removePlayerLocal(corrected, 'p3')), 3, 3))
    expect(back.board.turn).toEqual({ round: 2, played: [], current: 'p1' })
    expect(sheetOf(back.board, 'p1').boxes.ONES).toBe(0)
  })

  it('to a board that a removal completed finishes the game, and it can be reopened', () => {
    const corrected = must(correctLocal(onlyNewcomerLeft(), 'p1', 'CHANCE', 0, null))
    const removed = must(removePlayerLocal(corrected, 'p2'))
    expect(currentOf(removed)).toBe('p1')
    const back = must(rewindLocal(removed, latestMove(corrected), latestMove(corrected)))
    expect(statusOf(back)).toBe('FINISHED')
    expect(back.board.turn.current).toBe('p1')
    expect(currentOf(must(correctLocal(back, 'p1', 'CHANCE', 0, null)))).toBe('p1')
  })

  it('to the end of a game gives the turn to a player added since', () => {
    const reopened = must(correctLocal(playFull(two()), 'p2', 'CHANCE', 0, null))
    expect(currentOf(must(undo(add(reopened))))).toBe('p3')
  })
})

it('a finished game refuses reorder, add and remove before anything else', () => {
  const done = playFull(two())
  expect(errorOf(reorderLocal(done, ['p1', 'p1'], ['p2']))).toBe('GAME_FINISHED')
  expect(errorOf(addPlayerLocal(done, 'Ana'))).toBe('GAME_FINISHED')
  expect(errorOf(removePlayerLocal(done, 'p9'))).toBe('GAME_FINISHED')
})
