import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameActions } from '../game/actions'
import type { GameView } from '../game/types'
import { I18nProvider } from '../i18n/I18n'
import { finishedView, movesUpTo, resultWithTie } from '../test/fixtures'
import { Result } from './Result'

beforeEach(() => {
  localStorage.setItem('yams.lang', 'pt')
})

const fakeActions = (): GameActions => ({
  score: vi.fn().mockResolvedValue(undefined),
  extraYams: vi.fn().mockResolvedValue(undefined),
  correct: vi.fn().mockResolvedValue(undefined),
  rewind: vi.fn().mockResolvedValue(undefined),
  reorder: vi.fn().mockResolvedValue(undefined),
  addPlayer: vi.fn().mockResolvedValue(undefined),
  removePlayer: vi.fn().mockResolvedValue(undefined),
  pending: false,
})

const withLast = (): GameView => ({
  ...finishedView(),
  moves: movesUpTo(5),
  lastAction: { type: 'SCORED', playerId: 'p-ana', enteredBy: 'p-ana', category: 'CHANCE', points: 22 },
})

function setup(view: GameView = withLast(), onNewGame = vi.fn()) {
  const actions = fakeActions()
  render(
    <I18nProvider>
      <Result result={resultWithTie()} view={view} actions={actions} onNewGame={onNewGame} />
    </I18nProvider>,
  )
  return { actions, onNewGame }
}

describe('Result', () => {
  it('lists the ranking with shared places', () => {
    setup()
    const rows = screen.getAllByRole('listitem')
    const texts = rows.map((r) => r.textContent)
    expect(texts).toEqual(['1.ºBruno241', '2.ºAna230', '2.ºCarla230'])
    expect(within(rows[0]!).getByText('Bruno')).toBeTruthy()
  })

  it('shows a read-only grid', () => {
    setup()
    expect(screen.queryAllByText('＋')).toHaveLength(0)
    expect(screen.getByRole('table')).toBeTruthy()
  })

  it('asks before undoing, then undoes', () => {
    const { actions } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Anular' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Anular' }))
    expect(actions.rewind).toHaveBeenCalledWith(5, 5)
  })

  it('disables Anular when there is nothing to undo', () => {
    setup(finishedView())
    expect((screen.getByRole('button', { name: 'Anular' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('starts a new game', () => {
    const { onNewGame } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Novo jogo' }))
    expect(onNewGame).toHaveBeenCalledTimes(1)
  })
})
