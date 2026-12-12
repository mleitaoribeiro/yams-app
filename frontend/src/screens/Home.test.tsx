import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n/I18n'
import { Home } from './Home'

function setup(over: Partial<Parameters<typeof Home>[0]> = {}) {
  const props = {
    onCreate: vi.fn(),
    onJoin: vi.fn(),
    onOffline: vi.fn(),
    onDismissMessage: vi.fn(),
    offlineSaved: false,
    online: true,
    initialCode: null,
    ...over,
  }
  render(
    <I18nProvider>
      <Home {...props} />
    </I18nProvider>,
  )
  return props
}

const nameField = () => screen.getByLabelText('O teu nome')
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } })

beforeEach(() => {
  localStorage.setItem('yams.lang', 'pt')
})

describe('Home', () => {
  it('offers to go back to a game that was left, showing its code', () => {
    const p = setup({ resumeCode: 'K7Q2MX', onResume: vi.fn() })
    fireEvent.click(screen.getByRole('button', { name: 'Voltar ao jogo K7Q2MX' }))
    expect(p.onResume).toHaveBeenCalledTimes(1)
  })

  it('offers to go back without a code when the code is not known', () => {
    const p = setup({ onResume: vi.fn() })
    fireEvent.click(screen.getByRole('button', { name: 'Voltar ao jogo' }))
    expect(p.onResume).toHaveBeenCalledTimes(1)
  })

  it('does not offer to go back when there is no game to return to', () => {
    setup()
    expect(screen.queryByRole('button', { name: /Voltar ao jogo/ })).toBeNull()
  })

  it('disables going back while offline', () => {
    setup({ resumeCode: 'K7Q2MX', onResume: vi.fn(), online: false })
    expect(screen.getByRole('button', { name: 'Voltar ao jogo K7Q2MX' })).toBeDisabled()
  })

  it('creates a game with the trimmed name', () => {
    const p = setup()
    type(nameField(), '  Ana  ')
    fireEvent.click(screen.getByRole('button', { name: 'Criar jogo' }))
    expect(p.onCreate).toHaveBeenCalledWith('Ana')
  })

  it.each(['', '   ', 'x'.repeat(21)])('refuses the name %j and shows the hint', (name) => {
    const p = setup({ initialCode: 'K7Q2MX' })
    type(nameField(), name)
    expect(screen.getByRole('button', { name: 'Criar jogo' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeDisabled()
    expect(screen.getByText('O nome tem de ter entre 1 e 20 caracteres.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Criar jogo' }))
    expect(p.onCreate).not.toHaveBeenCalled()
  })

  it('accepts a 20-character name', () => {
    setup()
    type(nameField(), 'x'.repeat(20))
    expect(screen.getByRole('button', { name: 'Criar jogo' })).toBeEnabled()
  })

  it('shows the join form with the code filled from a share link', () => {
    const p = setup({ initialCode: 'K7Q2MX' })
    expect(screen.getByLabelText('Código')).toHaveValue('K7Q2MX')
    type(nameField(), ' Bia ')
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(p.onJoin).toHaveBeenCalledWith('K7Q2MX', 'Bia')
  })

  it('reveals the code field from the join button and needs 6 characters', () => {
    setup()
    expect(screen.queryByLabelText('Código')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Entrar num jogo' }))
    type(nameField(), 'Ana')
    type(screen.getByLabelText('Código'), 'K7Q2M')
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeDisabled()
  })

  it('filters the code to the allowed alphabet', () => {
    setup({ initialCode: 'K7Q2MX' })
    type(screen.getByLabelText('Código'), 'k0o7')
    expect(screen.getByLabelText('Código')).toHaveValue('K7')
  })

  it('disables online buttons without internet but keeps offline play', () => {
    setup({ online: false, initialCode: 'K7Q2MX' })
    type(nameField(), 'Ana')
    expect(screen.getByRole('button', { name: 'Criar jogo' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeDisabled()
    expect(screen.getByText('Sem internet — joga neste telemóvel.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Jogar neste telemóvel' })).toBeEnabled()
  })

  it('offers to continue a saved offline game', () => {
    const p = setup({ offlineSaved: true })
    fireEvent.click(screen.getByRole('button', { name: 'Continuar jogo neste telemóvel' }))
    expect(p.onOffline).toHaveBeenCalled()
  })

  it('switches language', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'EN' }))
    expect(screen.getByRole('button', { name: 'Create game' })).toBeInTheDocument()
  })

  it('shows a message and reports its dismissal to the parent', () => {
    const p = setup({ message: 'Esse jogo já não existe.' })
    expect(screen.getByRole('alert')).toHaveTextContent('Esse jogo já não existe.')
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(p.onDismissMessage).toHaveBeenCalledTimes(1)
  })

  it('shows the same message again after it was cleared', () => {
    const props = {
      onCreate: vi.fn(),
      onJoin: vi.fn(),
      onOffline: vi.fn(),
      onDismissMessage: vi.fn(),
      offlineSaved: false,
      online: true,
      initialCode: null,
    }
    const ui = (message?: string) => (
      <I18nProvider>
        <Home {...props} message={message} />
      </I18nProvider>
    )
    const { rerender } = render(ui('Já há um jogador com esse nome.'))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    rerender(ui(undefined))
    expect(screen.queryByRole('alert')).toBeNull()
    rerender(ui('Já há um jogador com esse nome.'))
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('submits create with Enter and links the hint to the name field', () => {
    const p = setup()
    type(nameField(), 'Ana')
    fireEvent.submit(nameField())
    expect(p.onCreate).toHaveBeenCalledWith('Ana')
    type(nameField(), '')
    const hint = screen.getByText('O nome tem de ter entre 1 e 20 caracteres.')
    expect(nameField()).toHaveAttribute('aria-describedby', hint.id)
  })
})
