import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n/I18n'
import { PlayerList } from './PlayerList'

beforeEach(() => localStorage.setItem('yams.lang', 'pt'))

const players = [
  { id: 'a', name: 'Ana', note: '(anfitrião)', removable: false },
  { id: 'b', name: 'Bruno', removable: true },
]

function setup(disabled = false) {
  const props = { players, disabled, onReorder: vi.fn(), onRemove: vi.fn() }
  const ui = (change: Partial<typeof props> = {}) => (
    <I18nProvider>
      <PlayerList {...props} {...change} />
    </I18nProvider>
  )
  const { rerender } = render(ui())
  return { ...props, update: (change: Partial<typeof props>) => rerender(ui(change)) }
}

const button = (name: string) => screen.getByRole('button', { name })

it('shows the note, moves with the arrows and removes only who may go', () => {
  const props = setup()
  expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('Ana (anfitrião)')
  expect(button('Subir Ana')).toBeDisabled()
  expect(button('Descer Bruno')).toBeDisabled()
  fireEvent.click(button('Subir Bruno'))
  expect(props.onReorder).toHaveBeenCalledWith(['b', 'a'])
  expect(screen.queryByRole('button', { name: 'Remover Ana' })).toBeNull()
  fireEvent.click(button('Remover Bruno'))
  expect(props.onRemove).toHaveBeenCalledWith('b')
})

it('opens the places from a name, and closes them when the order changes', () => {
  const props = setup()
  fireEvent.click(button('Bruno'))
  fireEvent.click(button('Primeiro lugar'))
  expect(props.onReorder).toHaveBeenCalledWith(['b', 'a'])
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(button('Bruno'))
  props.update({ players: [...players].reverse() })
  expect(screen.queryByRole('dialog')).toBeNull()
  props.update({ players })
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('disables the arrows and ✕ while a command is pending', () => {
  setup(true)
  for (const name of ['Descer Ana', 'Subir Bruno', 'Remover Bruno']) expect(button(name)).toBeDisabled()
})
