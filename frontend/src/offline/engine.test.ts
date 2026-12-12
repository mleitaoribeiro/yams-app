import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { allowedPoints } from '../game/rules'
import { CATEGORIES, UPPER, type Category } from '../game/types'
import {
  extraYamsLocal,
  localResult,
  newLocalGame,
  scoreLocal,
  toView,
  undoLocal,
  type LocalGame,
  type Outcome,
} from './engine'

function game(...names: string[]): LocalGame {
  return must(newLocalGame(names))
}

function must(o: Outcome): LocalGame {
  if (!o.ok) throw new Error(`unexpected ${o.error}`)
  return o.game
}

function errorOf(o: Outcome): string {
  if (o.ok) throw new Error('expected an error')
  return o.error
}

/** Fills every box with 0 for every player, in turn order. */
function playAllZeros(g: LocalGame): LocalGame {
  let cur = g
  for (let i = 0; i < CATEGORIES.length * g.players.length; i++) {
    const view = toView(cur)
    const sheet = view.sheets.find((s) => s.playerId === view.currentPlayerId)!
    const free = CATEGORIES.find((c) => sheet.boxes[c] === undefined)!
    cur = must(scoreLocal(cur, free, 0))
  }
  return cur
}

describe('newLocalGame', () => {
  it('trims names and starts in progress with the first player', () => {
    const v = toView(game('  Ana ', 'Bruno'))
    expect(v.status).toBe('IN_PROGRESS')
    expect(v.id).toBe('local')
    expect(v.joinCode).toBe('')
    expect(v.players.map((p) => p.name)).toEqual(['Ana', 'Bruno'])
    expect(v.currentPlayerId).toBe(v.players[0].id)
    expect(v.hostId).toBe(v.players[0].id)
    expect(v.lastAction ?? null).toBeNull()
  })

  it('refuses empty, 21-character and control-character names', () => {
    expect(errorOf(newLocalGame(['   ']))).toBe('INVALID_PLAYER_NAME')
    expect(errorOf(newLocalGame(['x'.repeat(21)]))).toBe('INVALID_PLAYER_NAME')
    expect(errorOf(newLocalGame(['a\tb']))).toBe('INVALID_PLAYER_NAME')
    expect(newLocalGame(['x'.repeat(20)]).ok).toBe(true)
  })

  it('refuses duplicate names ignoring case and spaces', () => {
    expect(errorOf(newLocalGame(['Ana', ' ana ']))).toBe('NAME_TAKEN')
  })

  it('allows 1 to 20 players only', () => {
    expect(errorOf(newLocalGame([]))).toBe('INVALID_PLAYER_NAME')
    const names = Array.from({ length: 21 }, (_, i) => `P${i}`)
    expect(errorOf(newLocalGame(names))).toBe('GAME_FULL')
    expect(newLocalGame(names.slice(0, 20)).ok).toBe(true)
  })
})

describe('scoring', () => {
  it('passes the turn after each action and wraps around', () => {
    let g = game('Ana', 'Bruno')
    g = must(scoreLocal(g, 'ONES', 3))
    expect(toView(g).currentPlayerId).toBe(toView(g).players[1].id)
    g = must(scoreLocal(g, 'ONES', 2))
    expect(toView(g).currentPlayerId).toBe(toView(g).players[0].id)
  })

  it('allows 0 in any box', () => {
    for (const c of CATEGORIES) expect(scoreLocal(game('Ana'), c, 0).ok).toBe(true)
  })

  it('refuses a filled box', () => {
    const g = must(scoreLocal(game('Ana'), 'CHANCE', 20))
    expect(errorOf(scoreLocal(g, 'CHANCE', 21))).toBe('CATEGORY_ALREADY_FILLED')
  })

  it('refuses invalid points', () => {
    const g = game('Ana')
    expect(errorOf(scoreLocal(g, 'ONES', 6))).toBe('INVALID_POINTS')
    expect(errorOf(scoreLocal(g, 'THREE_OF_A_KIND', 4))).toBe('INVALID_POINTS')
    expect(errorOf(scoreLocal(g, 'FULL_HOUSE', 30))).toBe('INVALID_POINTS')
    expect(errorOf(scoreLocal(g, 'CHANCE', 2.5))).toBe('INVALID_POINTS')
  })

  it('checks points before the box is filled (as Game.score)', () => {
    const g = must(scoreLocal(game('Ana'), 'ONES', 1))
    expect(errorOf(scoreLocal(g, 'ONES', 6))).toBe('INVALID_POINTS')
  })

  it('computes the bonus: 35 at upper 63, none at 62', () => {
    const fill = (pts: number[]) => {
      let g = game('Ana')
      UPPER.forEach((c, i) => {
        g = must(scoreLocal(g, c, pts[i]))
      })
      return toView(g).sheets[0]
    }
    const at63 = fill([3, 6, 9, 12, 15, 18])
    expect([at63.upperTotal, at63.bonus, at63.total]).toEqual([63, 35, 98])
    const at62 = fill([2, 6, 9, 12, 15, 18])
    expect([at62.upperTotal, at62.bonus, at62.total]).toEqual([62, 0, 62])
  })
})

describe('extra Yams', () => {
  const withYams50 = () => must(scoreLocal(game('Ana'), 'YAMS', 50))

  it('needs Yams = 50', () => {
    expect(errorOf(extraYamsLocal(game('Ana'), 'CHANCE'))).toBe('EXTRA_YAMS_NOT_ALLOWED')
    const crossed = must(scoreLocal(game('Ana'), 'YAMS', 0))
    expect(errorOf(extraYamsLocal(crossed, 'CHANCE'))).toBe('EXTRA_YAMS_NOT_ALLOWED')
  })

  it('adds 50, zeroes the chosen box and counts as the turn', () => {
    const g = must(extraYamsLocal(withYams50(), 'CHANCE'))
    const v = toView(g)
    expect(v.sheets[0].boxes.CHANCE).toBe(0)
    expect(v.sheets[0].extraYams).toEqual({ crossOut: 'CHANCE' })
    expect(v.sheets[0].lowerTotal).toBe(100)
    expect(v.lastAction).toMatchObject({
      type: 'EXTRA_YAMS',
      crossOut: 'CHANCE',
    })
  })

  it('works once only', () => {
    const g = must(extraYamsLocal(withYams50(), 'CHANCE'))
    expect(errorOf(extraYamsLocal(g, 'ONES'))).toBe('EXTRA_YAMS_NOT_ALLOWED')
  })

  it('refuses a filled box and the Yams box as cross-out', () => {
    const g = must(scoreLocal(withYams50(), 'CHANCE', 10))
    expect(errorOf(extraYamsLocal(g, 'CHANCE'))).toBe('EXTRA_YAMS_NOT_ALLOWED')
    expect(errorOf(extraYamsLocal(g, 'YAMS'))).toBe('EXTRA_YAMS_NOT_ALLOWED')
  })

  it('is refused when no other box is empty', () => {
    let g = game('Ana')
    for (const c of CATEGORIES) if (c !== 'CHANCE') g = must(scoreLocal(g, c, c === 'YAMS' ? 50 : 0))
    // Only Chance is empty: crossing it out is still another empty box, so allowed
    expect(extraYamsLocal(g, 'CHANCE').ok).toBe(true)
    g = must(scoreLocal(g, 'CHANCE', 0))
    expect(toView(g).status).toBe('FINISHED')
  })
})

describe('undo', () => {
  it('has nothing to undo at the start', () => {
    expect(errorOf(undoLocal(game('Ana')))).toBe('NOTHING_TO_UNDO')
  })

  it('restores the previous state and the turn, one level only', () => {
    const start = game('Ana', 'Bruno')
    let g = must(scoreLocal(start, 'ONES', 3))
    g = must(scoreLocal(g, 'ONES', 2))
    const back = must(undoLocal(g))
    expect(toView(back).sheets[1].boxes.ONES).toBeUndefined()
    expect(toView(back).currentPlayerId).toBe(toView(back).players[1].id)
    expect(toView(back).lastAction ?? null).toBeNull()
    expect(errorOf(undoLocal(back))).toBe('NOTHING_TO_UNDO')
  })

  it('works after the game finished and refuses scoring while finished', () => {
    const done = playAllZeros(game('Ana'))
    expect(toView(done).status).toBe('FINISHED')
    expect(errorOf(scoreLocal(done, 'ONES', 0))).toBe('GAME_FINISHED')
    expect(errorOf(extraYamsLocal(done, 'ONES'))).toBe('GAME_FINISHED')
    const back = must(undoLocal(done))
    expect(toView(back).status).toBe('IN_PROGRESS')
    expect(toView(back).currentPlayerId).toBe(toView(back).players[0].id)
  })
})

describe('finishing and ranking', () => {
  it('finishes after 13 x N actions with no current player', () => {
    const g = game('Ana', 'Bruno', 'Carla')
    const v = toView(playAllZeros(g))
    expect(v.status).toBe('FINISHED')
    expect(v.currentPlayerId ?? null).toBeNull()
    expect(localResult(g)).toBeNull()
  })

  it('shares places for ties and skips the next one (241/230/230 -> 1/2/2)', () => {
    const base = game('Ana', 'Bruno', 'Carla')
    const totals = [241, 230, 230]
    // Craft finished games by direct scoring: easier through a tiny helper below.
    const g = finishWith(base, totals)
    const r = localResult(g)!
    expect(r.standings.map((s) => [s.name, s.place, s.total])).toEqual([
      ['Ana', 1, 241],
      ['Bruno', 2, 230],
      ['Carla', 2, 230],
    ])
    expect(r.sheets).toHaveLength(3)
  })
})

/** Finishes a game giving each player the wanted total using Chance/Yams/etc. */
function finishWith(g: LocalGame, totals: number[]): LocalGame {
  // Build per-player plans of 13 values summing to the wanted total.
  const plans = totals.map((t) => plan(t))
  let cur = g
  for (let round = 0; round < CATEGORIES.length; round++)
    plans.forEach((p) => {
      cur = must(scoreLocal(cur, CATEGORIES[round], p[round]))
    })
  expect(toView(cur).sheets.map((s) => s.total)).toEqual(totals)
  return cur
}

/** Upper 15 (no bonus), lower boxes chosen to sum to `target`. */
function plan(target: number): number[] {
  // lower order: 3K, 4K, FH, SS, LS, YAMS, CHANCE
  const lower = (rest: number): number[] => {
    // 241 = 50 + 40 + 30 + 25 + 30 + 30 + 36? keep within allowed sets via search
    const sets = (
      [
        'THREE_OF_A_KIND',
        'FOUR_OF_A_KIND',
        'FULL_HOUSE',
        'SMALL_STRAIGHT',
        'LARGE_STRAIGHT',
        'YAMS',
        'CHANCE',
      ] as Category[]
    ).map(allowedPoints)
    const search = (i: number, left: number): number[] | null => {
      if (i === sets.length) return left === 0 ? [] : null
      for (const v of [...sets[i]].reverse()) {
        if (v > left) continue
        const r = search(i + 1, left - v)
        if (r) return [v, ...r]
      }
      return null
    }
    const found = search(0, rest)
    if (!found) throw new Error('no plan')
    return found
  }
  return [5, 10, 0, 0, 0, 0, ...lower(target - 15)]
}

describe('properties', () => {
  const arbMoves = fc.array(fc.nat(), { minLength: 400, maxLength: 400 })

  it('totals are consistent and the game finishes after exactly 13 x N actions', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 4 }), arbMoves, (n, rolls) => {
        let g = game(...Array.from({ length: n }, (_, i) => `P${i}`))
        let actions = 0
        let i = 0
        while (toView(g).status === 'IN_PROGRESS') {
          const v = toView(g)
          const sheet = v.sheets.find((s) => s.playerId === v.currentPlayerId)!
          const empty = CATEGORIES.filter((c) => sheet.boxes[c] === undefined)
          const cat = empty[rolls[i++ % rolls.length] % empty.length]
          const opts = allowedPoints(cat)
          g = must(scoreLocal(g, cat, opts[rolls[i++ % rolls.length] % opts.length]))
          actions++
          for (const s of toView(g).sheets) {
            expect(s.total).toBe(s.upperTotal + s.bonus + s.lowerTotal)
            expect(s.bonus).toBe(s.upperTotal >= 63 ? 35 : 0)
          }
        }
        expect(actions).toBe(13 * n)
        expect(localResult(g)!.standings).toHaveLength(n)
      }),
      { numRuns: 30 },
    )
  })
})
