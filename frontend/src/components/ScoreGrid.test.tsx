import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category, GameView, Move } from '../game/types'
import { I18nProvider } from '../i18n/I18n'
import { inProgressView, patchSheet } from '../test/fixtures'
import { ScoreGrid } from './ScoreGrid'

beforeEach(() => {
  localStorage.setItem('yams.lang', 'pt')
})

function renderGrid(
  view: GameView,
  props: {
    me?: string
    onPick?: (playerId: string, c: Category) => void
    onCorrect?: (playerId: string, c: Category) => void
  } = {},
) {
  return render(
    <I18nProvider>
      <ScoreGrid view={view} {...props} />
    </I18nProvider>,
  )
}

function withSheet(index: number, patch: Partial<GameView['sheets'][number]>): GameView {
  const view = inProgressView()
  return {
    ...view,
    sheets: view.sheets.map((s, i) => (i === index ? { ...s, ...patch } : s)),
  }
}

function cell(container: HTMLElement, playerId: string, key: string) {
  return container.querySelector(`[data-player="${playerId}"][data-row="${key}"]`)
}

describe('ScoreGrid', () => {
  it('offers a plus only in the current player empty boxes', () => {
    const onPick = vi.fn()
    renderGrid(inProgressView(), { onPick })
    fireEvent.click(screen.getByRole('button', { name: 'Marcar 4 — Ana' }))
    expect(onPick).toHaveBeenCalledWith('p-ana', 'FOURS')
    expect(screen.queryByRole('button', { name: /Bruno/ })).toBeNull()
  })

  it('shows no plus without onPick', () => {
    renderGrid(inProgressView())
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('does not offer a plus on filled boxes and marks zeros as crossed', () => {
    const view = withSheet(0, { boxes: { FOURS: 0 } })
    const { container } = renderGrid(view, { onPick: vi.fn() })
    expect(screen.queryByRole('button', { name: 'Marcar 4 — Ana' })).toBeNull()
    expect(cell(container, 'p-ana', 'FOURS')).toHaveClass('crossed')
    expect(cell(container, 'p-ana', 'FOURS')).toHaveTextContent('0')
  })

  it('also offers a plus to a player who owes boxes, and to nobody else', () => {
    const onPick = vi.fn()
    renderGrid(patchSheet(inProgressView({ round: 3 }), 'p-bruno', { owed: 2 }), { onPick })
    fireEvent.click(screen.getByRole('button', { name: 'Marcar 4 — Bruno' }))
    expect(onPick).toHaveBeenCalledWith('p-bruno', 'FOURS')
    expect(screen.getByRole('button', { name: 'Marcar 4 — Ana' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Carla/ })).toBeNull()
  })

  it('says under the name how many boxes a player is behind', () => {
    const view = patchSheet(patchSheet(inProgressView(), 'p-bruno', { owed: 2 }), 'p-carla', { owed: 1 })
    renderGrid(view)
    expect(screen.getByRole('columnheader', { name: /Bruno/ })).toHaveTextContent('faltam 2')
    expect(screen.getByRole('columnheader', { name: /Carla/ })).toHaveTextContent('falta 1')
    expect(screen.getByRole('columnheader', { name: /Ana/ })).not.toHaveTextContent('falta')
  })

  it('makes every filled box, crossed out or not, a button that corrects it', () => {
    const onCorrect = vi.fn()
    renderGrid(patchSheet(inProgressView(), 'p-bruno', { boxes: { FOURS: 0, CHANCE: 22 } }), { onCorrect })
    fireEvent.click(screen.getByRole('button', { name: 'Corrigir 4 — Bruno' }))
    fireEvent.click(screen.getByRole('button', { name: 'Corrigir Chance — Bruno' }))
    expect(onCorrect.mock.calls).toEqual([
      ['p-bruno', 'FOURS'],
      ['p-bruno', 'CHANCE'],
    ])
    expect(screen.getAllByRole('button')).toHaveLength(2)
  })

  // The label replaces the button's content as its name, so the score has to reach screen readers as well.
  it('describes each filled box with its score', () => {
    const view = patchSheet(patchSheet(inProgressView(), 'p-ana', { boxes: { CHANCE: 22 } }), 'p-bruno', {
      boxes: { CHANCE: 0 },
    })
    renderGrid(view, { onCorrect: vi.fn() })
    expect(screen.getByRole('button', { name: 'Corrigir Chance — Ana' })).toHaveAccessibleDescription('22')
    expect(screen.getByRole('button', { name: 'Corrigir Chance — Bruno' })).toHaveAccessibleDescription('0')
  })

  it('marks the current player column as turn', () => {
    const { container } = renderGrid(inProgressView())
    expect(cell(container, 'p-ana', 'ONES')).toHaveClass('turn')
    expect(cell(container, 'p-bruno', 'ONES')).not.toHaveClass('turn')
  })

  it('shows the bonus as 35, a dash while pending, or 0 when missed', () => {
    const reached = renderGrid(withSheet(0, { upperTotal: 63, bonus: 35 }))
    expect(cell(reached.container, 'p-ana', 'bonus')).toHaveTextContent('35')
    reached.unmount()
    const pending = renderGrid(withSheet(0, { upperTotal: 10 }))
    expect(cell(pending.container, 'p-ana', 'bonus')).toHaveTextContent('—')
    pending.unmount()
    const boxes = { ONES: 1, TWOS: 2, THREES: 3, FOURS: 4, FIVES: 5, SIXES: 6 }
    const missed = renderGrid(withSheet(0, { boxes, upperTotal: 21 }))
    expect(cell(missed.container, 'p-ana', 'bonus')).toHaveTextContent('0')
  })

  it('shows the extra Yams row as 50 or a dash', () => {
    const { container } = renderGrid(withSheet(0, { extraYams: { crossOut: 'CHANCE' } }))
    expect(cell(container, 'p-ana', 'extraYams')).toHaveTextContent('50')
    expect(cell(container, 'p-bruno', 'extraYams')).toHaveTextContent('—')
  })

  it('marks this phone player with (tu)', () => {
    renderGrid(inProgressView(), { me: 'p-bruno' })
    expect(screen.getByText(/Bruno/)).toHaveTextContent('Bruno (tu)')
    expect(screen.getByText('Ana')).toBeInTheDocument()
  })

  const move = { number: 2, playerId: 'p-bruno', enteredBy: 'p-bruno', category: 'FOUR_OF_A_KIND' } as const
  const older: Move = { ...move, number: 1, playerId: 'p-ana', type: 'SCORED', points: 9 }

  it.each([
    ['a score', { ...move, type: 'SCORED', points: 17 }],
    ['an extra Yams', { ...move, type: 'EXTRA_YAMS' }],
    ['a correction', { ...move, type: 'CORRECTED', before: 18, points: 17 }],
    ['a deleted score', { ...move, type: 'CORRECTED', before: 18 }],
  ] satisfies [string, Move][])('highlights the box of the latest move: %s', (_, latest) => {
    const { container } = renderGrid(inProgressView({ moves: [older, latest] }))
    expect(cell(container, 'p-bruno', 'FOUR_OF_A_KIND')).toHaveClass('last')
    expect(container.querySelectorAll('td.last')).toHaveLength(1)
  })

  it('highlights nothing without a move', () => {
    const { container } = renderGrid(inProgressView())
    expect(container.querySelectorAll('td.last')).toHaveLength(0)
  })
})

describe('ScoreGrid extras', () => {
  it('renders 20 player columns', () => {
    const players = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, name: `Jogador ${i}`, hasPhone: true }))
    const sheets = players.map((p) => ({ ...inProgressView().sheets[0]!, playerId: p.id }))
    renderGrid({ ...inProgressView(), players, sheets, currentPlayerId: 'p0' })
    expect(screen.getAllByRole('columnheader')).toHaveLength(21)
  })
})
