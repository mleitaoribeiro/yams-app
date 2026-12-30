import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameActions } from '../game/actions'
import type { GameView } from '../game/types'
import { I18nProvider } from '../i18n/I18n'
import { brunoWithoutPhone, fakeActions, finishedView, inProgressView, patchSheet, resultWithTie } from '../test/fixtures'
import { Game } from './Game'
import { Result } from './Result'

beforeEach(() => localStorage.setItem('yams.lang', 'pt'))

const ORDER = ['p-ana', 'p-bruno', 'p-carla']
const ui = (view: GameView, actions: GameActions) => (
  <I18nProvider>
    <Game view={view} actions={actions} />
  </I18nProvider>
)

function setup(view = brunoWithoutPhone(inProgressView()), actions = fakeActions()) {
  const { rerender } = render(ui(view, actions))
  if (view.status === 'IN_PROGRESS') click('Gerir jogadores')
  return { view, actions, update: (next: GameView) => rerender(ui(next, actions)) }
}

const button = (name: string) => screen.getByRole('button', { name })
const click = (name: string) => fireEvent.click(button(name))
const noDialog = () => expect(screen.queryByRole('dialog')).toBeNull()
const reordered = (view: GameView): GameView => ({
  ...view,
  players: [...view.players].reverse(),
  sheets: [...view.sheets].reverse(),
})

describe('Game: moving players', () => {
  it('has arrows under every name, except off either end', () => {
    const { actions } = setup()
    for (const name of ['Ana', 'Bruno', 'Carla']) {
      const head = screen.getByRole('columnheader', { name: name })
      expect(within(head).getByRole('button', { name: `Mover ${name} para a esquerda` })).toBeInTheDocument()
      expect(within(head).getByRole('button', { name: `Mover ${name} para a direita` })).toBeInTheDocument()
    }
    expect(button('Mover Ana para a esquerda')).toBeDisabled()
    expect(button('Mover Carla para a direita')).toBeDisabled()
    click('Mover Carla para a esquerda')
    expect(actions.reorder).toHaveBeenCalledWith(['p-ana', 'p-carla', 'p-bruno'], ORDER)
  })

  it('sends one reorder for two quick taps, with the order on screen as seen', () => {
    const reorder = vi.fn()
    function Pending() {
      const [pending, setPending] = useState(false)
      const send = (ids: string[], seen: string[]) => {
        reorder(ids, seen)
        setPending(true)
        return new Promise<void>(() => {})
      }
      return <Game view={inProgressView()} actions={fakeActions({ reorder: send, pending })} />
    }
    render(
      <I18nProvider>
        <Pending />
      </I18nProvider>,
    )
    click('Gerir jogadores')
    click('Mover Ana para a direita')
    click('Mover Ana para a direita')
    expect(reorder.mock.calls).toEqual([[['p-bruno', 'p-ana', 'p-carla'], ORDER]])
    for (const arrow of screen.getAllByRole('button', { name: /para a/ })) expect(arrow).toBeDisabled()
  })

  it('moves a player straight to a seat from the list their name opens', () => {
    const { actions } = setup()
    click('Ana')
    expect(button('Primeiro lugar')).toHaveAttribute('aria-current', 'true')
    click('Depois de Carla')
    expect(actions.reorder).toHaveBeenCalledTimes(1)
    expect(actions.reorder).toHaveBeenCalledWith(['p-bruno', 'p-carla', 'p-ana'], ORDER)
  })

  it('keeps the list open when the turn passes, and closes it when the order changes', () => {
    const { view, update } = setup()
    click('Ana')
    update({ ...view, currentPlayerId: 'p-bruno', round: 2 })
    expect(screen.getByRole('dialog', { name: 'Mover Ana' })).toBeInTheDocument()
    update(reordered(view))
    noDialog()
  })
})

describe('Game: a seat list open while a command is pending', () => {
  it('offers no place to move to, only Cancelar', () => {
    const { actions } = setup(inProgressView(), fakeActions({ pending: true }))
    click('Ana')
    expect(button('Depois de Carla')).toBeDisabled()
    expect(button('Cancelar')).toBeEnabled()
    click('Depois de Carla')
    expect(actions.reorder).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})

describe('Game: the column headers', () => {
  it('are named after the player alone, with what is owed as their description', () => {
    render(
      <I18nProvider>
        <Game
          view={patchSheet(brunoWithoutPhone(inProgressView()), 'p-bruno', { owed: 1 })}
          me="p-ana"
          actions={fakeActions()}
        />
      </I18nProvider>,
    )
    expect(screen.getByRole('columnheader', { name: 'Ana (tu)' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Bruno' })).toHaveAccessibleDescription('falta 1')
    expect(screen.getByRole('columnheader', { name: 'Carla' })).toBeInTheDocument()
  })
})

describe('Game: removing and adding players', () => {
  it('offers ✕ only for a player who can be removed, and asks first', () => {
    const { actions } = setup()
    expect(screen.queryByRole('button', { name: 'Remover Ana' })).toBeNull()
    click('Remover Bruno')
    const dialog = screen.getByRole('dialog', { name: 'Remover Bruno do jogo?' })
    expect(actions.removePlayer).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remover Bruno' }))
    expect(actions.removePlayer).toHaveBeenCalledWith('p-bruno')
  })

  it('closes the confirmation when the player can no longer be removed', () => {
    const { update } = setup()
    click('Remover Bruno')
    update(inProgressView())
    noDialog()
  })

  it('adds a player from the ＋ column, keeping the sheet until they appear', () => {
    const { view, actions, update } = setup()
    click('Juntar jogador sem telemóvel')
    fireEvent.change(screen.getByLabelText('Nome do jogador'), { target: { value: 'Avó' } })
    click('Juntar')
    expect(actions.addPlayer).toHaveBeenCalledWith('Avó')
    update({ ...view, currentPlayerId: 'p-bruno' })
    expect(screen.getByLabelText('Nome do jogador')).toHaveValue('Avó')
    update({ ...view, players: [...view.players, { id: 'p-4', name: 'Avó', hasPhone: false }] })
    noDialog()
  })

  it('disables ✕ and ＋ while a command is pending', () => {
    setup(brunoWithoutPhone(inProgressView()), fakeActions({ pending: true }))
    expect(button('Remover Bruno')).toBeDisabled()
    expect(button('Juntar jogador sem telemóvel')).toBeDisabled()
  })

  it('offers none of this once the game is finished', () => {
    setup(brunoWithoutPhone(finishedView()))
    expect(screen.queryByRole('button', { name: /Mover|Remover|Juntar|^Ana$/ })).toBeNull()
  })

  it('offers none of this on the final ranking', () => {
    render(
      <I18nProvider>
        <Result
          result={resultWithTie()}
          view={brunoWithoutPhone(finishedView())}
          actions={fakeActions()}
          onNewGame={() => {}}
        />
      </I18nProvider>,
    )
    expect(screen.queryByRole('button', { name: /Mover|Remover|Juntar|^Ana$/ })).toBeNull()
  })
})
