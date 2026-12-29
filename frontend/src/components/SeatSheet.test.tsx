import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n/I18n'
import { inProgressView } from '../test/fixtures'
import { SeatSheet } from './SeatSheet'

beforeEach(() => localStorage.setItem('yams.lang', 'pt'))

function setup(moving = 'p-bruno') {
  const props = { players: inProgressView().players, moving, pending: false, onMove: vi.fn(), onClose: vi.fn() }
  render(
    <I18nProvider>
      <SeatSheet {...props} />
    </I18nProvider>,
  )
  return props
}

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

it('lists the places the player can go, with the current one marked', () => {
  setup()
  expect(screen.getByRole('dialog', { name: 'Mover Bruno' })).toBeInTheDocument()
  const places = screen.getAllByRole('listitem').map((li) => li.textContent)
  expect(places).toEqual(['Primeiro lugar', 'Depois de Ana', 'Depois de Carla'])
  expect(screen.getByRole('button', { name: 'Depois de Ana' })).toHaveAttribute('aria-current', 'true')
  expect(screen.getByRole('button', { name: 'Primeiro lugar' })).not.toHaveAttribute('aria-current')
})

it('moves to the chosen place', () => {
  const props = setup()
  click('Depois de Carla')
  expect(props.onMove).toHaveBeenCalledWith('p-carla')
  click('Primeiro lugar')
  expect(props.onMove).toHaveBeenLastCalledWith(null)
})

it('only closes when the current place is chosen', () => {
  const props = setup('p-ana')
  click('Primeiro lugar')
  expect(props.onClose).toHaveBeenCalledTimes(1)
  expect(props.onMove).not.toHaveBeenCalled()
})
