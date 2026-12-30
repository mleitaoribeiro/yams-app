import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { GameActions } from '../game/actions'
import type { GameView } from '../game/types'
import { I18nProvider } from '../i18n/I18n'
import { brunoWithoutPhone, fakeActions, inProgressView, movesUpTo, patchSheet } from '../test/fixtures'
import { Game } from './Game'

beforeEach(() => localStorage.setItem('yams.lang', 'pt'))

const CONTROLS = /Mover|Remover|Juntar|^Ana$/
const SCORES = /^(Marcar|Corrigir)/

const owing = patchSheet(brunoWithoutPhone(inProgressView()), 'p-bruno', { owed: 1 })
/** Everything that managing locks is available: a move to undo, a filled box and an extra Yams. */
const withMoveAndYams = patchSheet({ ...owing, moves: movesUpTo(1) }, 'p-ana', { boxes: { YAMS: 50 } })

const ui = (view: GameView, actions: GameActions) => (
  <I18nProvider>
    <Game view={view} actions={actions} />
  </I18nProvider>
)

function setup(view: GameView, actions = fakeActions()) {
  const { rerender } = render(ui(view, actions))
  return { view, update: (next: GameView) => rerender(ui(next, actions)) }
}

const button = (name: string) => screen.getByRole('button', { name })
const click = (name: string) => fireEvent.click(button(name))

describe('Game: managing players', () => {
  it('shows only names while playing, with what is owed', () => {
    setup(owing)
    expect(screen.queryByRole('button', { name: CONTROLS })).toBeNull()
    expect(screen.getByRole('columnheader', { name: 'Bruno' })).toHaveTextContent(/^Brunofalta 1$/)
    expect(button('Marcar Quadrado — Bruno')).toBeInTheDocument()
  })

  it('shows the controls and locks the scores until Concluído', () => {
    setup(withMoveAndYams)
    expect(button('Anular')).toBeEnabled()
    expect(button('Yams extra')).toBeEnabled()
    click('Gerir jogadores')
    for (const name of ['Mover Ana para a direita', 'Remover Bruno', 'Juntar jogador sem telemóvel', 'Ana']) {
      expect(button(name)).toBeEnabled()
    }
    expect(screen.queryByRole('button', { name: SCORES })).toBeNull()
    expect(button('Anular')).toBeDisabled()
    expect(button('Yams extra')).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Gerir jogadores' })).toBeNull()
    click('Concluído')
    expect(screen.queryByRole('button', { name: CONTROLS })).toBeNull()
    expect(screen.getAllByRole('button', { name: SCORES }).length).toBeGreaterThan(0)
    expect(button('Anular')).toBeEnabled()
    expect(button('Yams extra')).toBeEnabled()
  })

  it('keeps showing what is owed while managing', () => {
    setup(owing)
    click('Gerir jogadores')
    expect(screen.getByRole('columnheader', { name: 'Bruno' })).toHaveAccessibleDescription('falta 1')
  })

  it('stays in the mode when a score arrives from another phone', () => {
    const { view, update } = setup(owing)
    click('Gerir jogadores')
    update(patchSheet(view, 'p-ana', { boxes: { CHANCE: 23 } }))
    expect(screen.getByText('23')).toBeInTheDocument()
    expect(button('Concluído')).toBeInTheDocument()
  })

  it('is back to playing when a finished game is reopened', () => {
    const { view, update } = setup(owing)
    click('Gerir jogadores')
    update({ ...view, status: 'FINISHED', currentPlayerId: null, round: null })
    expect(screen.queryByRole('button', { name: /Gerir jogadores|Concluído/ })).toBeNull()
    update(view)
    expect(button('Gerir jogadores')).toBeInTheDocument()
  })

  it('can be left while a command is pending', () => {
    setup(owing, fakeActions({ pending: true }))
    click('Gerir jogadores')
    click('Concluído')
    expect(button('Gerir jogadores')).toBeInTheDocument()
  })
})
