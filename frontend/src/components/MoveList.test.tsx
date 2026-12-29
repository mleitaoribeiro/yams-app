import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameActions } from '../game/actions'
import type { GameView, Move } from '../game/types'
import { I18nProvider } from '../i18n/I18n'
import { fakeActions, inProgressView } from '../test/fixtures'
import { MoveList } from './MoveList'

beforeEach(() => {
  localStorage.setItem('yams.lang', 'pt')
})

/** Moves numbered 1 to `latest`, each worth its number in Ana's Chance. */
const moves = (latest: number): Move[] =>
  Array.from({ length: latest }, (_, i) => ({
    number: i + 1,
    type: 'SCORED',
    playerId: 'p-ana',
    enteredBy: 'p-ana',
    category: 'CHANCE',
    points: i + 1,
  }))

const ui = (view: GameView, actions: GameActions) => (
  <I18nProvider>
    <MoveList view={view} actions={actions} />
  </I18nProvider>
)

function setup(view: GameView = inProgressView({ moves: moves(5) }), actions: GameActions = fakeActions()) {
  const { rerender } = render(ui(view, actions))
  return { actions, view, rerender: (next: GameView, using = actions) => rerender(ui(next, using)) }
}

const openList = () => fireEvent.click(screen.getByRole('button', { name: 'Anular' }))
const list = () => screen.getByRole('dialog', { name: 'Que jogadas queres anular?' })
const rows = () => within(within(list()).getByRole('list')).getAllByRole('button')
const marked = () => rows().map((row) => row.getAttribute('aria-pressed') === 'true')
const confirm = (name = 'Anular') => within(list()).getByRole('button', { name }) as HTMLButtonElement

describe('MoveList', () => {
  it('has nothing to open with no moves', () => {
    setup(inProgressView())
    expect((screen.getByRole('button', { name: 'Anular' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('lists the moves newest first with the newest chosen, and undoes just that one', async () => {
    const { actions } = setup()
    openList()
    expect(rows().map((r) => r.textContent)).toEqual([5, 4, 3, 2, 1].map((n) => `Ana · Chance: ${n}`))
    expect(marked()).toEqual([true, false, false, false, false])
    await act(async () => fireEvent.click(confirm()))
    expect(actions.rewind).toHaveBeenCalledWith(5, 5)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('marks every move above the chosen one and counts them', () => {
    const { actions } = setup()
    openList()
    fireEvent.click(rows()[2]!)
    expect(marked()).toEqual([true, true, true, false, false])
    fireEvent.click(confirm('Anular 3 jogadas'))
    expect(actions.rewind).toHaveBeenCalledWith(3, 5)
  })

  it('counts the moves, not the gap between their numbers', () => {
    const numbered = moves(7).filter((move) => [1, 2, 6, 7].includes(move.number))
    const { actions } = setup(inProgressView({ moves: numbered }))
    openList()
    fireEvent.click(rows()[2]!)
    fireEvent.click(confirm('Anular 3 jogadas'))
    expect(actions.rewind).toHaveBeenCalledWith(2, 7)
  })

  it.each([
    ['a move is made', moves(6)],
    ['moves are undone', moves(4)],
  ])('closes when %s, and stays closed', (_, next) => {
    const { rerender, view } = setup()
    openList()
    rerender({ ...view, moves: next })
    expect(screen.queryByRole('dialog')).toBeNull()
    rerender(view)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('stays open, on the chosen move, when something else changes', () => {
    const { rerender, view } = setup()
    openList()
    fireEvent.click(rows()[1]!)
    rerender({ ...view, currentPlayerId: 'p-bruno', moves: moves(5) })
    expect(marked()).toEqual([true, true, false, false, false])
  })

  it('does not undo while a command is pending', () => {
    const { rerender, view } = setup()
    openList()
    rerender(view, fakeActions({ pending: true }))
    expect(confirm().disabled).toBe(true)
  })

  it('cannot be opened while a command is pending', () => {
    setup(inProgressView({ moves: moves(5) }), fakeActions({ pending: true }))
    expect((screen.getByRole('button', { name: 'Anular' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it.each([
    ['Cancelar', () => fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))],
    ['Escape', () => fireEvent.keyDown(document, { key: 'Escape' })],
    ['a tap outside', () => fireEvent.click(screen.getByTestId('sheet-overlay'))],
  ])('closes on %s without undoing', (_, dismiss) => {
    const { actions } = setup()
    openList()
    dismiss()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(actions.rewind).not.toHaveBeenCalled()
  })

  it('is not closed by the reply to an earlier list', async () => {
    let reply: () => void = () => {}
    const sent = new Promise<void>((resolve) => (reply = resolve))
    setup(undefined, fakeActions({ rewind: vi.fn().mockReturnValue(sent) }))
    openList()
    fireEvent.click(confirm())
    fireEvent.click(within(list()).getByRole('button', { name: 'Cancelar' }))
    openList()
    await act(async () => reply())
    expect(list()).toBeTruthy()
  })
})
