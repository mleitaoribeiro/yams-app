import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameActions } from '../game/actions'
import type { GameView } from '../game/types'
import { I18nProvider } from '../i18n/I18n'
import { inProgressView, movesUpTo } from '../test/fixtures'
import { Game } from './Game'

beforeEach(() => {
  localStorage.setItem('yams.lang', 'pt')
})

const STALE = 'Alguém jogou entretanto — a folha foi atualizada.'

function fakeActions(overrides: Partial<GameActions> = {}): GameActions {
  return {
    score: vi.fn().mockResolvedValue(undefined),
    extraYams: vi.fn().mockResolvedValue(undefined),
    correct: vi.fn().mockResolvedValue(undefined),
    rewind: vi.fn().mockResolvedValue(undefined),
    reorder: vi.fn().mockResolvedValue(undefined),
    addPlayer: vi.fn().mockResolvedValue(undefined),
    removePlayer: vi.fn().mockResolvedValue(undefined),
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
    moves: movesUpTo(5),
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
  it('lets an online player leave the game', () => {
    const onLeave = vi.fn()
    render(ui({ view: inProgressView(), actions: fakeActions(), me: 'p-bruno', code: 'K7Q2MX', onLeave }))
    fireEvent.click(screen.getByRole('button', { name: 'Sair do jogo' }))
    expect(onLeave).toHaveBeenCalledTimes(1)
  })

  it('lets the host cancel the game for everyone, after confirming', () => {
    const onCancel = vi.fn()
    render(ui({ view: inProgressView(), actions: fakeActions(), me: 'p-ana', code: 'K7Q2MX', onCancel }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar jogo' }))
    expect(onCancel).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar jogo' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('has no cancel button without a handler', () => {
    render(ui({ view: inProgressView(), actions: fakeActions(), me: 'p-bruno' }))
    expect(screen.queryByRole('button', { name: 'Cancelar jogo' })).toBeNull()
  })

  it('has no leave button without a handler (offline uses Início)', () => {
    render(ui({ view: inProgressView(), actions: fakeActions() }))
    expect(screen.queryByRole('button', { name: 'Sair do jogo' })).toBeNull()
  })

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

  it('shows no turn pill when nobody is up (finished grid waiting for its result)', () => {
    const { currentPlayerId: _unused, ...rest } = inProgressView()
    render(ui({ view: { ...rest, status: 'FINISHED' }, actions: fakeActions(), me: 'p-ana' }))
    expect(screen.queryByText(/^Vez de/)).toBeNull()
    expect(screen.queryByText('A tua vez')).toBeNull()
  })

  it('shows Início only when onExit is given, and calls it', () => {
    const onExit = vi.fn()
    const { rerender } = render(ui({ view: inProgressView(), actions: fakeActions() }))
    expect(screen.queryByRole('button', { name: 'Início' })).toBeNull()
    rerender(ui({ view: inProgressView(), actions: fakeActions(), onExit }))
    fireEvent.click(screen.getByRole('button', { name: 'Início' }))
    expect(onExit).toHaveBeenCalledTimes(1)
  })

  it('scores a box through the entry sheet and closes it', async () => {
    const actions = fakeActions()
    render(ui({ view: inProgressView(), actions, me: 'p-ana' }))
    openEntry()
    fireEvent.click(screen.getByRole('button', { name: 'Marcar 17' }))
    expect(actions.score).toHaveBeenCalledWith({ playerId: 'p-ana', catchUp: false, seen: 1 }, 'FOUR_OF_A_KIND', 17)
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
    expect(actions.extraYams).toHaveBeenCalledWith({ playerId: 'p-ana', catchUp: false, seen: 1 }, 'CHANCE')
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
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Anular' }))
    expect(actions.rewind).toHaveBeenCalledWith(5, 5)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('shows the reconnecting banner only when the connection is down', () => {
    const { rerender } = render(ui({ view: inProgressView(), actions: fakeActions(), live: 'open' }))
    expect(screen.queryByText('Sem ligação — a reconectar…')).toBeNull()
    rerender(ui({ view: inProgressView(), actions: fakeActions(), live: 'down' }))
    expect(screen.getByText('Sem ligação — a reconectar…')).toBeTruthy()
  })

  it('shows the error toast even without a dismiss handler', () => {
    render(ui({ view: inProgressView(), actions: fakeActions(), error: STALE }))
    expect(screen.getByText(STALE)).toBeTruthy()
  })

  it('closes the entry sheet when the turn moves to another player', () => {
    const actions = fakeActions()
    const { rerender } = render(ui({ view: inProgressView(), actions, me: 'p-ana' }))
    openEntry()
    expect(screen.getByRole('dialog')).toBeTruthy()
    rerender(ui({ view: inProgressView({ currentPlayerId: 'p-bruno' }), actions, me: 'p-ana' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(actions.score).not.toHaveBeenCalled()
  })

  it('closes the extra Yams sheet when the turn moves on', () => {
    const actions = fakeActions()
    const view = withYams50()
    const { rerender } = render(ui({ view, actions }))
    fireEvent.click(screen.getByRole('button', { name: 'Yams extra' }))
    expect(screen.getByRole('dialog')).toBeTruthy()
    rerender(ui({ view: { ...view, currentPlayerId: 'p-bruno' }, actions }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  // The same player again, in a new round: what was typed belonged to the turn before.
  it('closes the entry sheet when the round moves on', () => {
    const { rerender } = render(ui({ view: inProgressView(), actions: fakeActions(), me: 'p-ana' }))
    openEntry()
    rerender(ui({ view: inProgressView({ round: 2 }), actions: fakeActions(), me: 'p-ana' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('closes the Anular dialog when the last action changes', () => {
    const actions = fakeActions()
    const { rerender } = render(ui({ view: withLast(), actions }))
    fireEvent.click(screen.getByRole('button', { name: 'Anular' }))
    expect(screen.getByRole('dialog')).toBeTruthy()
    const other = inProgressView({
      moves: movesUpTo(6),
      lastAction: {
        type: 'SCORED',
        playerId: 'p-bruno',
        enteredBy: 'p-bruno',
        category: 'CHANCE',
        points: 20,
      },
    })
    rerender(ui({ view: other, actions }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens modal dialogs that Escape closes', () => {
    const open = [
      () => openEntry(),
      () => fireEvent.click(screen.getByRole('button', { name: 'Yams extra' })),
      () => fireEvent.click(screen.getByRole('button', { name: 'Anular' })),
    ]
    for (const action of open) {
      const view = { ...withYams50(), lastAction: withLast().lastAction, moves: withLast().moves }
      const { unmount } = render(ui({ view, actions: fakeActions(), me: 'p-ana' }))
      action()
      expect(screen.getByRole('dialog').getAttribute('aria-modal')).toBe('true')
      fireEvent.keyDown(document, { key: 'Escape' })
      expect(screen.queryByRole('dialog')).toBeNull()
      unmount()
    }
  })

  it('disables Anular, Yams extra and Marcar while a command is pending', () => {
    const view = { ...withYams50(), lastAction: withLast().lastAction, moves: withLast().moves }
    render(ui({ view, actions: fakeActions({ pending: true }) }))
    expect((screen.getByRole('button', { name: 'Anular' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Yams extra' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('disables Marcar in the entry sheet while pending', () => {
    render(ui({ view: inProgressView(), actions: fakeActions({ pending: true }), me: 'p-ana' }))
    openEntry()
    expect((screen.getByRole('button', { name: 'Marcar 17' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
