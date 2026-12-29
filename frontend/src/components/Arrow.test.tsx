import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n/I18n'
import { PlayerList } from './PlayerList'
import { SeatHead } from './SeatHead'

/** What the buttons draw, without the direction they are turned to. */
const drawings = () =>
  screen
    .getAllByRole('button')
    .filter((b) => b.querySelector('svg.arrow') !== null)
    .map((b) => ({ text: b.textContent, path: b.querySelector('path')?.getAttribute('d') }))

const turns = () =>
  [...document.querySelectorAll<SVGElement>('svg.arrow')].map((arrow) => arrow.style.transform)

it('draws the left and right arrows of a column as the same shape', () => {
  const seating = {
    disabled: false,
    onMove: vi.fn(),
    onName: vi.fn(),
    onRemove: vi.fn(),
    onAdd: vi.fn(),
    addLabel: 'Juntar',
  }
  render(
    <I18nProvider>
      <SeatHead playerId="p1" name="Ana" label="Ana" first={false} last={false} removable={false} seating={seating} />
    </I18nProvider>,
  )
  const [left, right] = drawings()
  expect(left).toBeDefined()
  expect(left).toEqual(right)
  expect(left?.text).toBe('')
  expect(turns()).toEqual(['rotate(180deg)', 'rotate(0deg)'])
})

it('draws the up and down arrows of the player list as the same shape', () => {
  render(
    <I18nProvider>
      <PlayerList
        players={[{ id: 'p1', name: 'Ana', removable: false }]}
        disabled={false}
        onReorder={vi.fn()}
        onRemove={vi.fn()}
      />
    </I18nProvider>,
  )
  const [up, down] = drawings()
  expect(up).toBeDefined()
  expect(up).toEqual(down)
  expect(up?.text).toBe('')
  expect(turns()).toEqual(['rotate(270deg)', 'rotate(90deg)'])
})
