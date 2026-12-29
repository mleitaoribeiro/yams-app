import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  catchUp,
  crossed,
  crossOut,
  currentOf,
  emptyBoxes,
  errorOf,
  game,
  gameAt,
  latestMove,
  must,
  play,
  playFull,
  score,
  statusOf,
  undo,
} from '../test/offlineGame'
import { owed, sheetOf } from './board'
import { correctLocal, rewindLocal, scoreLocal, type LocalGame, type Outcome } from './engine'
import { CATEGORIES } from '../game/types'

const three = () => game('Ana', 'Rui', 'Eva')

/** Moves 1 to 5, by p1, p2, p3, p1 and p2, so that p3 is to play. */
const fiveMoves = () => crossOut(three(), 5)

const numbers = (g: LocalGame) => g.moves.map((m) => m.move.number)

describe('rewind', () => {
  it('reverts a move and every move after it', () => {
    const back = must(rewindLocal(fiveMoves(), 3, 5))
    expect(numbers(back)).toEqual([1, 2])
    expect(currentOf(back)).toBe('p3')
    expect(back.board).toEqual(crossOut(three(), 2).board)
  })

  it('of the first move gives an empty sheet for everyone', () => {
    const back = must(rewindLocal(fiveMoves(), 1, 5))
    expect(numbers(back)).toEqual([])
    expect(back.board).toEqual(three().board)
  })

  it('can be repeated one move at a time, back to the start', () => {
    let g = fiveMoves()
    for (let left = 5; left > 0; left--) {
      expect(g.moves).toHaveLength(left)
      g = must(undo(g))
    }
    expect(g.board).toEqual(three().board)
    expect(errorOf(undo(g))).toBe('NOTHING_TO_UNDO')
  })

  it('seen with another latest move is stale', () => {
    expect(errorOf(rewindLocal(fiveMoves(), 3, 4))).toBe('STALE_TURN')
  })

  it('to a move that is gone is stale, and numbers are not reused', () => {
    expect(errorOf(rewindLocal(fiveMoves(), 9, 5))).toBe('STALE_TURN')
    const again = play(must(rewindLocal(fiveMoves(), 3, 5)), ['p3', 'CHANCE', 0])
    expect(numbers(again)).toEqual([1, 2, 6])
    expect(errorOf(rewindLocal(again, 3, 6))).toBe('STALE_TURN')
  })

  it('with no moves is NOTHING_TO_UNDO', () => {
    expect(errorOf(rewindLocal(three(), 1, 1))).toBe('NOTHING_TO_UNDO')
  })

  it('can revert a correction', () => {
    const g = play(game('Ana', 'Rui'), ['p1', 'SIXES', 0])
    const back = must(rewindLocal(must(correctLocal(g, 'p1', 'SIXES', 0, 18)), 2, 2))
    expect(numbers(back)).toEqual([1])
    expect(back.board).toEqual(g.board)
  })

  it('of the last score reopens a finished game', () => {
    const done = playFull(game('Ana', 'Rui'))
    const back = must(undo(done))
    expect(statusOf(back)).toBe('IN_PROGRESS')
    expect(currentOf(back)).toBe('p2')
    expect(back.board).toEqual(done.moves.at(-1)?.board)
  })

  it('of a replacement made after the end leaves the game finished', () => {
    const done = playFull(game('Ana', 'Rui'))
    const back = must(undo(must(correctLocal(done, 'p1', 'CHANCE', 0, 20))))
    expect(statusOf(back)).toBe('FINISHED')
    expect(back.board).toEqual(done.board)
  })

  it("passes the turn on when the restored player's sheet is full", () => {
    // Only a player who joined after the move can leave the restored board unsettled.
    const joined = gameAt({ round: 13, played: ['p1'], current: 'p1' }, { p1: crossed(13), p2: crossed(0) })
    const move = { number: 1, type: 'EXTRA_YAMS', playerId: 'p1', category: 'CHANCE' } as const
    const g: LocalGame = { ...joined, moves: [{ move, board: joined.board }], nextMove: 2 }
    expect(currentOf(must(rewindLocal(g, 1, 1)))).toBe('p2')
  })
})

/** One legal command, picked by `seed`: a turn, a catch-up, or the deletion or replacement of a filled box. */
function step(g: LocalGame, seed: number): LocalGame {
  const legal: (() => Outcome)[] = []
  const current = currentOf(g)
  if (current) for (const box of emptyBoxes(g.board, current)) legal.push(() => score(g, box, 0))
  for (const { id } of g.players) {
    const behind = owed(g.board, id)
    if (current && behind > 0)
      for (const box of emptyBoxes(g.board, id)) legal.push(() => scoreLocal(g, catchUp(id, behind), box, 0))
    for (const box of CATEGORIES) {
      const seen = sheetOf(g.board, id).boxes[box]
      if (seen !== undefined)
        for (const points of [null, 0]) legal.push(() => correctLocal(g, id, box, seen, points))
    }
  }
  return must(legal[seed % legal.length]())
}

it('rewinding to move n restores the board from before move n', () => {
  const seeds = fc.array(fc.nat(10000), { minLength: 1, maxLength: 60 })
  fc.assert(
    fc.property(fc.integer({ min: 1, max: 4 }), seeds, fc.nat(), (size, picks, pick) => {
      const history = [game(...Array.from({ length: size }, (_, i) => `P${i}`))]
      for (const seed of picks) history.push(step(history[history.length - 1], seed))
      const last = history[history.length - 1]
      // Every step adds one move, so move n was made on the n-th game of the history.
      const to = (pick % picks.length) + 1
      const back = must(rewindLocal(last, to, latestMove(last)))
      expect(back.board).toEqual(history[to - 1].board)
      expect(back.moves).toEqual(history[to - 1].moves)
    }),
    { seed: 20261229 },
  )
})
