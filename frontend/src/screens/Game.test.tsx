import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameActions } from '../game/actions'
import type { GameView } from '../game/types'
import { I18nProvider } from '../i18n/I18n'
import { inProgressView } from '../test/fixtures'
import { Game } from './Game'

beforeEach(() => {
  localStorage.setItem('yams.lang', 'pt')
})

const STALE = 'Alguém jogou entretanto — a folha foi atualizada.'

function fakeActions(overrides: Partial<GameActions> = {}): GameActions {
  return {
    score: vi.fn().mockResolvedValue(undefined),
    extraYams: vi.fn().mockResolvedValue(undefined),
    undo: vi.fn().mockResolvedValue(undefined),
    pending: false,
    ...overrides,
  }
}

type GameProps = Parameters<typeof Game>[0]
const ui = (props: GameProps) => (
  <I18nProvider>
    <Game {...props} />
  </I18nProvider>
)

const withYams50 = (): GameView => {
  const view = inProgressView()
  return {
    ...view,
    sheets: view.sheets.map((s) => (s.playerId === view.currentPlayerId ? { ...s, boxes: { YAMS: 50 } } : s)),
  }
}

const withLast = (): GameView =>
  inProgressView({
    lastAction: {
      type: 'SCORED',
      playerId: 'p-ana',
      enteredBy: 'p-bruno',
      category: 'FOUR_OF_A_KIND',
      points: 17,
    },
  })

const openEntry = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Marcar Quadrado — Ana' }))
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '17' } })
}

describe('Game', () => {
  it('shows the header pill for me and for others, and the code', () => {
    const { rerender } = render(
      ui({
        view: inProgressView(),
        actions: fakeActions(),
        me: 'p-ana',
        code: 'K7Q2MX',
      }),
    )
    expect(screen.getByText('A tua vez')).toBeTruthy()
    expect(screen.getByText('K7Q2MX')).toBeTruthy()
    rerender(ui({ view: inProgressView(), actions: fakeActions(), me: 'p-bruno' }))
    expect(screen.getByText('Vez de Ana')).toBeTruthy()
  })

  it('scores a box through the entry sheet and closes it', async () => {
    const actions = fakeActions()
    render(ui({ view: inProgressView(), actions, me: 'p-ana' }))
    openEntry()
    fireEvent.click(screen.getByRole('button', { name: 'Marcar 17' }))
    expect(actions.score).toHaveBeenCalledWith('FOUR_OF_A_KIND', 17)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('closes the sheet and shows the stale message once when score is rejected', async () => {
    const actions = fakeActions({
      score: vi.fn().mockRejectedValue(new Error('STALE_TURN')),
    })
    const view = inProgressView()
    const { rerender } = render(ui({ view, actions, me: 'p-ana', error: null }))
    openEntry()
    fireEvent.click(screen.getByRole('button', { name: 'Marcar 17' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    rerender(ui({ view, actions, me: 'p-ana', error: STALE, onDismissError: vi.fn() }))
    expect(screen.getAllByText(STALE)).toHaveLength(1)
    expect(actions.score).toHaveBeenCalledTimes(1)
  })

  it('disables Yams extra unless the current player can use it', () => {
    render(ui({ view: inProgressView(), actions: fakeActions() }))
    expect((screen.getByRole('button', { name: 'Yams extra' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('crosses out the chosen box for an extra Yams', async () => {
    const actions = fakeActions()
    render(ui({ view: withYams50(), actions }))
    fireEvent.click(screen.getByRole('button', { name: 'Yams extra' }))
    expect(screen.getByRole('dialog', { name: /Yams extra para Ana/ })).toBeTruthy()
    const confirm = screen.getByRole('button', {
      name: 'Confirmar',
    }) as HTMLButtonElement
    expect(confirm.disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Chance' }))
    fireEvent.click(confirm)
    expect(actions.extraYams).toHaveBeenCalledWith('CHANCE')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('disables Anular with no last action', () => {
    render(ui({ view: inProgressView(), actions: fakeActions() }))
    expect((screen.getByRole('button', { name: 'Anular' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('confirms before undoing the last action', async () => {
    const actions = fakeActions()
    render(ui({ view: withLast(), actions }))
    fireEvent.click(screen.getByRole('button', { name: 'Anular' }))
    expect(
      screen.getByRole('dialog', {
        name: 'Anular Ana · Quadrado: 17 — por Bruno?',
      }),
    ).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Anular' }).at(-1)!)
    expect(actions.undo).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('shows the reconnecting banner only when the connection is down', () => {
    const { rerender } = render(ui({ view: inProgressView(), actions: fakeActions(), live: 'open' }))
    expect(screen.queryByText('Sem ligação — a reconectar…')).toBeNull()
    rerender(ui({ view: inProgressView(), actions: fakeActions(), live: 'down' }))
    expect(screen.getByText('Sem ligação — a reconectar…')).toBeTruthy()
  })
})
