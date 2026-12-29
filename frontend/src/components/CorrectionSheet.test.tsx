import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category } from '../game/types'
import { I18nProvider } from '../i18n/I18n'
import { CorrectionSheet } from './CorrectionSheet'

beforeEach(() => {
  localStorage.setItem('yams.lang', 'pt')
})

function renderSheet(
  props: { category?: Category; seen?: number; mode?: 'free' | 'deleteOnly' | 'locked'; pending?: boolean } = {},
) {
  const handlers = { onSave: vi.fn(), onDelete: vi.fn(), onClose: vi.fn() }
  render(
    <I18nProvider>
      <CorrectionSheet
        playerName="Ana"
        category={props.category ?? 'FOUR_OF_A_KIND'}
        seen={props.seen ?? 18}
        mode={props.mode ?? 'free'}
        pending={props.pending ?? false}
        {...handlers}
      />
    </I18nProvider>,
  )
  return handlers
}

const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement
const type = (value: string) => fireEvent.change(screen.getByRole('textbox'), { target: { value } })

describe('CorrectionSheet', () => {
  it('shows whose box it is and what it holds', () => {
    renderSheet()
    expect(screen.getByRole('dialog', { name: 'Corrigir · Ana · Quadrado' })).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByText('Agora: 18')).toBeInTheDocument()
  })

  it.each(['', '18', '018', '4', '31', 'x'])('keeps Guardar disabled for %j', (value) => {
    const { onSave } = renderSheet()
    type(value)
    expect(button('Guardar').disabled).toBe(true)
    fireEvent.submit(screen.getByRole('textbox').closest('form') as HTMLFormElement)
    expect(onSave).not.toHaveBeenCalled()
  })

  it('explains an invalid value', () => {
    renderSheet()
    type('4')
    expect(screen.getByRole('alert')).toHaveTextContent('Valor inválido. Quadrado aceita 0 ou 5 a 30.')
  })

  it.each([
    ['17', 17],
    ['0', 0],
  ])('saves %s', (value, points) => {
    const { onSave, onDelete } = renderSheet()
    type(value)
    fireEvent.click(button('Guardar'))
    expect(onSave).toHaveBeenCalledWith(points)
    expect(onDelete).not.toHaveBeenCalled()
  })

  it('deletes with no second question', () => {
    const { onDelete, onSave } = renderSheet()
    fireEvent.click(button('Apagar'))
    expect(onDelete).toHaveBeenCalledTimes(1)
    expect(onSave).not.toHaveBeenCalled()
  })

  it.each([
    [25, 'Riscar (0)', 0, 'Marcar 25'],
    [0, 'Marcar 25', 25, 'Riscar (0)'],
  ])('a fixed box holding %i offers %s and Apagar', (seen, label, points, absent) => {
    const { onSave } = renderSheet({ category: 'FULL_HOUSE', seen })
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('button', { name: absent })).toBeNull()
    expect(button('Apagar')).toBeInTheDocument()
    fireEvent.click(button(label))
    expect(onSave).toHaveBeenCalledWith(points)
  })

  it('offers only Apagar, with a note, for the box an extra Yams crossed out', () => {
    renderSheet({ category: 'CHANCE', seen: 0, mode: 'deleteOnly' })
    expect(screen.getByText('Apagar também tira os +50 do Yams extra.')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Cancelar', 'Apagar'])
  })

  it('says why the Yams box cannot be changed and offers no action', () => {
    renderSheet({ category: 'YAMS', seen: 50, mode: 'locked' })
    expect(screen.getByText('Para mudar o Yams, apaga primeiro o Yams extra.')).toBeInTheDocument()
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Cancelar'])
  })

  it('disables its actions while pending', () => {
    renderSheet({ pending: true })
    type('17')
    expect(button('Guardar').disabled).toBe(true)
    expect(button('Apagar').disabled).toBe(true)
  })

  it('closes with Cancelar, Escape and the overlay', () => {
    const { onClose } = renderSheet()
    fireEvent.click(button('Cancelar'))
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(screen.getByTestId('sheet-overlay'))
    expect(onClose).toHaveBeenCalledTimes(3)
  })
})
