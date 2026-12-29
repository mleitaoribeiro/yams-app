import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category } from '../game/types'
import { I18nProvider } from '../i18n/I18n'
import { ScoreEntrySheet } from './ScoreEntrySheet'

beforeEach(() => {
  localStorage.setItem('yams.lang', 'pt')
})

function renderSheet(
  props: {
    category?: Category
    pending?: boolean
    onSubmit?: (p: number) => void
    onClose?: () => void
    onExtraYams?: () => void
  } = {},
) {
  const onSubmit = props.onSubmit ?? vi.fn()
  const onClose = props.onClose ?? vi.fn()
  render(
    <I18nProvider>
      <ScoreEntrySheet
        playerName="Ana"
        category={props.category ?? 'FOUR_OF_A_KIND'}
        pending={props.pending ?? false}
        onSubmit={onSubmit}
        onClose={onClose}
        onExtraYams={props.onExtraYams}
      />
    </I18nProvider>,
  )
  return { onSubmit, onClose }
}

const field = () => screen.getByRole('textbox')
const mark = () => screen.getByRole('button', { name: /^Marcar/ }) as HTMLButtonElement
const type = (value: string) => fireEvent.change(field(), { target: { value } })

describe('ScoreEntrySheet', () => {
  it('shows the title and the hint in an accessible dialog', () => {
    renderSheet()
    const dialog = screen.getByRole('dialog', { name: 'Ana · Quadrado' })
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(screen.getByText('0 ou 5 a 30')).toBeTruthy()
    expect(field().getAttribute('inputmode')).toBe('numeric')
  })

  it('closes with Cancelar without scoring', () => {
    const { onSubmit, onClose } = renderSheet()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('focuses the number field on mount', () => {
    renderSheet()
    expect(document.activeElement).toBe(field())
  })

  it.each(['', '   ', '17.5', '-5', '1e1', '4', '31'])('keeps Marcar disabled for %j', (value) => {
    renderSheet()
    type(value)
    expect(mark().disabled).toBe(true)
  })

  it('disables Marcar again when a valid value is cleared', () => {
    renderSheet()
    type('17')
    expect(mark().disabled).toBe(false)
    type('')
    expect(mark().disabled).toBe(true)
  })

  it.each(['4', '31'])('explains the refusal of %j', (value) => {
    renderSheet()
    type(value)
    expect(screen.getByText('Valor inválido. Quadrado aceita 0 ou 5 a 30.')).toBeTruthy()
  })

  it.each(['', '   '])('does not complain about %j', (value) => {
    renderSheet()
    type(value)
    expect(screen.queryByText(/Valor inválido/)).toBeNull()
  })

  it('treats 017 as 17 and submits it', () => {
    const { onSubmit } = renderSheet()
    type('017')
    fireEvent.click(screen.getByRole('button', { name: 'Marcar 17' }))
    expect(onSubmit).toHaveBeenCalledWith(17)
  })

  it('submits a valid value with Enter', () => {
    const { onSubmit } = renderSheet()
    type('20')
    fireEvent.submit(field().closest('form') as HTMLFormElement)
    expect(onSubmit).toHaveBeenCalledWith(20)
  })

  it('does not submit an invalid value with Enter', () => {
    const { onSubmit } = renderSheet()
    type('4')
    fireEvent.submit(field().closest('form') as HTMLFormElement)
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('crosses out with 0', () => {
    const { onSubmit } = renderSheet()
    fireEvent.click(screen.getByRole('button', { name: 'Riscar (0)' }))
    expect(onSubmit).toHaveBeenCalledWith(0)
  })

  it('disables both buttons while pending', () => {
    renderSheet({ pending: true })
    type('20')
    expect(mark().disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Riscar (0)' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('closes on Escape and on the overlay', () => {
    const { onClose } = renderSheet()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByTestId('sheet-overlay'))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('does not close when the dialog itself is clicked', () => {
    const { onClose } = renderSheet()
    fireEvent.click(screen.getByRole('dialog'))
    expect(onClose).not.toHaveBeenCalled()
  })
})

describe('ScoreEntrySheet with an extra Yams on offer', () => {
  const name = 'Yams extra (+50, risca esta casa)'

  it('has no extra Yams button by default', () => {
    renderSheet()
    expect(screen.queryByRole('button', { name })).toBeNull()
  })

  it.each([
    [false, 1],
    [true, 0],
  ])('pending %s: calls onExtraYams %i time(s)', (pending, calls) => {
    const onExtraYams = vi.fn()
    const { onSubmit } = renderSheet({ pending, onExtraYams })
    fireEvent.click(screen.getByRole('button', { name }))
    expect(onExtraYams).toHaveBeenCalledTimes(calls)
    expect(onSubmit).not.toHaveBeenCalled()
  })
})

describe('ScoreEntrySheet for a box with one fixed score', () => {
  it.each([
    ['FULL_HOUSE', 'Full House', 25],
    ['SMALL_STRAIGHT', 'Pequena sequência', 30],
    ['LARGE_STRAIGHT', 'Grande sequência', 40],
    ['YAMS', 'Yams', 50],
  ] as const)('%s offers Riscar (0) and Marcar %s with no field', (category, name, points) => {
    const { onSubmit } = renderSheet({ category })
    expect(screen.getByRole('dialog', { name: `Ana · ${name}` })).toBeTruthy()
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: `Marcar ${points}` }))
    expect(onSubmit).toHaveBeenCalledWith(points)
  })

  it('crosses a fixed box out with 0', () => {
    const { onSubmit } = renderSheet({ category: 'YAMS' })
    fireEvent.click(screen.getByRole('button', { name: 'Riscar (0)' }))
    expect(onSubmit).toHaveBeenCalledWith(0)
  })

  it('disables both buttons of a fixed box while pending', () => {
    const { onSubmit } = renderSheet({ category: 'FULL_HOUSE', pending: true })
    const markFixed = screen.getByRole('button', { name: 'Marcar 25' }) as HTMLButtonElement
    expect(markFixed.disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Riscar (0)' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(markFixed)
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('still closes a fixed box with Cancelar', () => {
    const { onClose, onSubmit } = renderSheet({ category: 'LARGE_STRAIGHT' })
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onSubmit).not.toHaveBeenCalled()
  })
})
