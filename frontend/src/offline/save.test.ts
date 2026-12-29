import { describe, expect, it } from 'vitest'
import { CATEGORIES } from '../game/types'
import { catchUp, crossOut, currentOf, errorOf, game, must, play, playFull, score, undo } from '../test/offlineGame'
import { addPlayerLocal, correctLocal, extraYamsLocal, removePlayerLocal, rewindLocal, scoreLocal } from './engine'
import { loadGame } from './save'
import { localResult, toView } from './view'

// Games as the version before the move history wrote them.
const players = [
  { id: 'p1', name: 'Ana' },
  { id: 'p2', name: 'Rui' },
]

const before = {
  players,
  sheets: {
    p1: { boxes: { YAMS: 50 }, extraYams: null },
    p2: { boxes: { CHANCE: 20 }, extraYams: null },
  },
  current: 0,
}

/** Ana has 2 boxes and Rui 1: it is Rui's turn, after Ana's second score. */
const oldSave = {
  players,
  sheets: {
    p1: { boxes: { YAMS: 50, SIXES: 18 }, extraYams: null },
    p2: { boxes: { CHANCE: 20 }, extraYams: null },
  },
  current: 1,
  last: { action: { type: 'SCORED', category: 'SIXES', points: 18 }, playerId: 'p1', before },
}

const oldExtraYams = {
  ...oldSave,
  sheets: { ...oldSave.sheets, p1: { boxes: { YAMS: 50, FOURS: 0 }, extraYams: 'FOURS' } },
  last: { action: { type: 'EXTRA_YAMS', crossOut: 'FOURS' }, playerId: 'p1', before },
}

const zeros = Object.fromEntries(CATEGORIES.map((c) => [c, 0]))
const { CHANCE: _, ...zerosButChance } = zeros

/** Rui's 20 in Chance was the last box; the index had already gone back to Ana. */
const oldFinished = {
  players,
  sheets: { p1: { boxes: zeros, extraYams: null }, p2: { boxes: { ...zeros, CHANCE: 20 }, extraYams: null } },
  current: 0,
  last: {
    action: { type: 'SCORED', category: 'CHANCE', points: 20 },
    playerId: 'p2',
    before: {
      players,
      sheets: { p1: { boxes: zeros, extraYams: null }, p2: { boxes: zerosButChance, extraYams: null } },
      current: 1,
    },
  },
}

const load = (save: unknown) => loadGame(JSON.stringify(save))

describe('a game saved by the previous version', () => {
  it('opens with the same scores and turn, and one undoable move', () => {
    const g = load(oldSave)!
    expect(g.board).toEqual({
      sheets: oldSave.sheets,
      turn: { round: 2, played: ['p1'], current: 'p2' },
    })
    expect(g.players).toEqual(players)
    expect(toView(g).sheets.map((s) => [s.total, s.owed])).toEqual([[68, 0], [20, 0]])
    expect(toView(g).moves).toEqual([
      { number: 1, type: 'SCORED', playerId: 'p1', enteredBy: 'p1', category: 'SIXES', points: 18 },
    ])
    const back = must(rewindLocal(g, 1, 1))
    expect(toView(back).currentPlayerId).toBe('p1')
    expect(back.board).toEqual({ sheets: before.sheets, turn: { round: 2, played: [], current: 'p1' } })
    expect(errorOf(undo(back))).toBe('NOTHING_TO_UNDO')
  })

  it('goes on being played, with new numbers and ids', () => {
    const g = must(score(load(oldSave)!, 'ONES', 3))
    expect(g.board.turn).toEqual({ round: 3, played: [], current: 'p1' })
    expect(g.moves.map((m) => m.move.number)).toEqual([1, 2])
    expect(must(addPlayerLocal(g, 'Avó')).players.at(-1)?.id).toBe('p3')
  })

  it('opens without a move to undo, as after an undo', () => {
    const g = load({ ...before, last: null })!
    expect(g.board.turn).toEqual({ round: 2, played: [], current: 'p1' })
    expect(toView(g).moves).toEqual([])
    expect(toView(must(score(g, 'SIXES', 18))).moves[0].number).toBe(1)
  })

  it('opens before the first score', () => {
    const p1 = { boxes: {}, extraYams: null }
    const g = load({ players: [players[0]], sheets: { p1 }, current: 0, last: null })!
    expect(g).toEqual(game('Ana'))
  })

  it('opens with an extra Yams, which can be undone or deleted', () => {
    const g = load(oldExtraYams)!
    expect(toView(g).sheets[0]).toMatchObject({ total: 100, extraYams: { crossOut: 'FOURS' } })
    expect(toView(g).moves).toEqual([
      { number: 1, type: 'EXTRA_YAMS', playerId: 'p1', enteredBy: 'p1', category: 'FOURS' },
    ])
    expect(toView(must(undo(g))).sheets[0]).toMatchObject({ total: 50, extraYams: null })
    expect(toView(must(correctLocal(g, 'p1', 'FOURS', 0, null))).sheets[0].total).toBe(50)
  })

  it('opens finished, with the same totals and one undoable move', () => {
    const g = load(oldFinished)!
    expect(toView(g).status).toBe('FINISHED')
    expect(g.board.turn).toEqual({ round: 13, played: ['p1', 'p2'], current: 'p2' })
    expect(localResult(g)?.standings.map((s) => [s.name, s.total])).toEqual([['Rui', 20], ['Ana', 0]])
    expect(toView(g).moves).toHaveLength(1)
    const back = must(undo(g))
    expect(back.board.turn).toEqual({ round: 13, played: ['p1'], current: 'p2' })
    expect(currentOf(back)).toBe('p2')
  })
})

describe('a game saved by this version', () => {
  it('opens exactly as it was, whatever was done to it', () => {
    const yams = play(game('Ana', 'Rui', 'Eva'), ['p1', 'YAMS', 50], ['p2', 'ONES', 3])
    const removed = must(removePlayerLocal(yams, 'p3'))
    // The late player has no sheet on the board yet.
    const joined = must(addPlayerLocal(removed, 'Avó'))
    const extra = must(extraYamsLocal(joined, { playerId: 'p1', catchUp: false, seen: 2 }, 'FOURS'))
    const deleted = must(correctLocal(extra, 'p2', 'ONES', 3, null))
    const caughtUp = must(scoreLocal(deleted, catchUp('p2', 1), 'TWOS', 4))
    const replaced = must(correctLocal(caughtUp, 'p2', 'TWOS', 4, 6))
    for (const g of [joined, extra, deleted, caughtUp, replaced, playFull(replaced)])
      expect(loadGame(JSON.stringify(g))).toEqual(g)
  })
})

describe('a broken save', () => {
  const good = JSON.parse(JSON.stringify(crossOut(game('Ana', 'Rui'), 3)))

  it('is ignored when it is not a game', () => {
    expect(load(good)).not.toBeNull()
    for (const raw of [null, '', 'not json{', 'null', '[]', '{}', '{"players":[]}', '{"version":2}'])
      expect(loadGame(raw)).toBeNull()
  })

  it('is ignored in the old format', () => {
    for (const broken of [
      { ...oldSave, sheets: { p1: oldSave.sheets.p1 } },
      { ...oldSave, current: 2 },
      { ...oldSave, last: { ...oldSave.last, action: { type: 'SCORED', category: 'NOPE', points: 1 } } },
      { ...oldSave, last: { ...oldSave.last, before: { ...before, current: -1 } } },
    ])
      expect(load(broken)).toBeNull()
  })

  it('is ignored in the new format', () => {
    const { board, moves } = good
    const withMove = (change: object) => ({
      ...good,
      moves: [...moves.slice(0, 2), { ...moves[2], move: { ...moves[2].move, ...change } }],
    })
    for (const broken of [
      { ...good, version: 3 },
      { ...good, players: [{ id: 'p1' }] },
      { ...good, nextMove: null },
      { ...good, nextPlayer: 'p3' },
      { ...good, board: { ...board, sheets: { p1: { boxes: { NOPE: 1 }, extraYams: null } } } },
      { ...good, board: { ...board, turn: { ...board.turn, current: 'p9' } } },
      { ...good, board: { ...board, turn: { ...board.turn, round: 0 } } },
      { ...good, board: { ...board, turn: { ...board.turn, played: 'p1' } } },
      { ...good, moves: [{ ...moves[0], board: null }] },
      withMove({ type: 'NOPE' }),
      withMove({ category: 'NOPE' }),
      withMove({ playerId: 'p9' }),
      withMove({ points: 'many' }),
      withMove({ type: 'CORRECTED', before: undefined }),
    ])
      expect(load(broken)).toBeNull()
  })
})
