import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n/I18n'
import { AddPlayerSheet } from './AddPlayerSheet'

beforeEach(() => localStorage.setItem('yams.lang', 'pt'))

function setup(taken = ['Ana', 'Bruno']) {
  const props = { title: 'Juntar jogador', taken, pending: false, onAdd: vi.fn(), onClose: vi.fn() }
  const ui = (change: Partial<typeof props> = {}) => (
    <I18nProvider>
      <AddPlayerSheet {...props} {...change} />
    </I18nProvider>
  )
  const { rerender } = render(ui())
  return { ...props, update: (change: Partial<typeof props>) => rerender(ui(change)) }
}

const field = () => screen.getByLabelText('Nome do jogador')
const submit = (name: string) => {
  fireEvent.change(field(), { target: { value: name } })
  fireEvent.click(screen.getByRole('button', { name: 'Juntar' }))
}

describe('AddPlayerSheet', () => {
  it.each([
    ['an empty name', '   ', 'entre 1 e 20'],
    ['a name of 21 characters', 'a'.repeat(21), 'entre 1 e 20'],
    ['a taken name, ignoring case', ' aNa ', 'Já há um jogador'],
  ])('refuses %s, keeping what was typed', (_, name, message) => {
    const props = setup()
    submit(name)
    expect(screen.getByRole('alert')).toHaveTextContent(message)
    expect(field()).toHaveValue(name)
    expect(props.onAdd).not.toHaveBeenCalled()
  })

  it('drops the message once the name is edited', () => {
    setup()
    submit('Ana')
    fireEvent.change(field(), { target: { value: 'Anita' } })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('refuses a 21st player', () => {
    setup(Array.from({ length: 20 }, (_, i) => `J${i}`))
    submit('Avó')
    expect(screen.getByRole('alert')).toHaveTextContent('no máximo 20')
  })

  it('stays open until a player with the name appears', () => {
    const props = setup()
    submit(' Avó ')
    expect(props.onAdd).toHaveBeenCalledWith('Avó')
    expect(props.onClose).not.toHaveBeenCalled()
    props.update({ taken: ['Ana', 'Bruno', 'Avó'] })
    expect(props.onClose).toHaveBeenCalled()
  })

  it('keeps a name typed after a refusal when someone else adds the refused one', () => {
    const props = setup()
    submit('Avó')
    fireEvent.change(field(), { target: { value: 'Rui' } })
    props.update({ taken: ['Ana', 'Bruno', 'Avó'] })
    expect(props.onClose).not.toHaveBeenCalled()
    expect(field()).toHaveValue('Rui')
  })

  it('cannot send while a command is pending', () => {
    const props = setup()
    props.update({ pending: true })
    expect(screen.getByRole('button', { name: 'Juntar' })).toBeDisabled()
    fireEvent.submit(field())
    expect(props.onAdd).not.toHaveBeenCalled()
  })
})
