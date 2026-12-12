import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n/I18n'
import { lobbyView } from '../test/fixtures'
import { Lobby } from './Lobby'

const LINK = 'https://y.onrender.com/?codigo=K7Q2MX'

function setup(over: Partial<Parameters<typeof Lobby>[0]> = {}) {
  const props = {
    view: lobbyView(),
    me: 'p-ana',
    onStart: vi.fn(),
    pending: false,
    origin: 'https://y.onrender.com',
    hostname: 'y.onrender.com',
    share: vi.fn().mockResolvedValue(undefined),
    copy: vi.fn().mockReturnValue(true),
    ...over,
  }
  render(
    <I18nProvider>
      <Lobby {...props} />
    </I18nProvider>,
  )
  return props
}

beforeEach(() => {
  localStorage.setItem('yams.lang', 'pt')
})

describe('Lobby', () => {
  it('shows the code, the link and the players in join order with the host marked', () => {
    setup()
    expect(screen.getByText('K7Q2MX')).toBeInTheDocument()
    expect(screen.getByText(LINK)).toBeInTheDocument()
    const items = screen.getAllByRole('listitem').map((li) => li.textContent)
    expect(items).toEqual(['Ana (anfitrião)', 'Bruno', 'Carla'])
  })

  it('lets a player leave the game, and offers no leave button without a handler', () => {
    const p = setup({ onLeave: vi.fn() })
    fireEvent.click(screen.getByRole('button', { name: 'Sair do jogo' }))
    expect(p.onLeave).toHaveBeenCalledTimes(1)
  })

  it('has no leave button when no handler is given', () => {
    setup()
    expect(screen.queryByRole('button', { name: 'Sair do jogo' })).toBeNull()
  })

  it('lets the host cancel the game for everyone, after confirming', () => {
    const p = setup({ onCancel: vi.fn() })
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar jogo' }))
    expect(p.onCancel).not.toHaveBeenCalled()
    expect(screen.getByText('Cancelar o jogo para todos?')).toBeInTheDocument()
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar jogo' }))
    expect(p.onCancel).toHaveBeenCalledTimes(1)
  })

  it('keeps the game when the host backs out of the confirmation', () => {
    const p = setup({ onCancel: vi.fn() })
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar jogo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Manter o jogo' }))
    expect(p.onCancel).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('has no cancel button when no handler is given (guests)', () => {
    setup()
    expect(screen.queryByRole('button', { name: 'Cancelar jogo' })).toBeNull()
  })

  it('lets the host start', () => {
    const p = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Começar' }))
    expect(p.onStart).toHaveBeenCalledTimes(1)
  })

  it('disables Começar while a start is pending', () => {
    setup({ pending: true })
    expect(screen.getByRole('button', { name: 'Começar' })).toBeDisabled()
  })

  it('makes other players wait for the host', () => {
    setup({ me: 'p-bruno' })
    expect(screen.queryByRole('button', { name: 'Começar' })).toBeNull()
    expect(screen.getByText('À espera que o anfitrião comece…')).toBeInTheDocument()
  })

  it('shares the link and a text with the code through the Web Share API', () => {
    const p = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Partilhar' }))
    expect(p.share).toHaveBeenCalledWith({
      text: 'Entra no meu jogo de Yams com o código K7Q2MX.',
      url: LINK,
    })
    expect(p.copy).not.toHaveBeenCalled()
  })

  it('does nothing when the share sheet is cancelled', async () => {
    const p = setup({ share: vi.fn().mockRejectedValue(new DOMException('x', 'AbortError')) })
    fireEvent.click(screen.getByRole('button', { name: 'Partilhar' }))
    await waitFor(() => expect(p.share).toHaveBeenCalled())
    await Promise.resolve()
    expect(p.copy).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('copies the link when sharing fails for another reason', async () => {
    const p = setup({ share: vi.fn().mockRejectedValue(new Error('x')) })
    fireEvent.click(screen.getByRole('button', { name: 'Partilhar' }))
    expect(await screen.findByText('Link copiado')).toBeInTheDocument()
    expect(p.copy).toHaveBeenCalledWith(LINK)
  })

  it('copies the link and confirms when sharing is not available', () => {
    const p = setup({ share: undefined })
    fireEvent.click(screen.getByRole('button', { name: 'Partilhar' }))
    expect(p.copy).toHaveBeenCalledWith(LINK)
    expect(screen.getByRole('status')).toHaveTextContent('Link copiado')
  })

  it('tells the user to select the link when copying fails', () => {
    setup({ share: undefined, copy: vi.fn().mockReturnValue(false) })
    fireEvent.click(screen.getByRole('button', { name: 'Partilhar' }))
    expect(screen.getByRole('status')).toHaveTextContent('Não foi possível copiar — seleciona o link acima.')
  })

  it('warns on localhost', () => {
    setup({ hostname: 'localhost' })
    expect(screen.getByText(/endereço da rede/)).toBeInTheDocument()
  })

  it('does not warn on a network address', () => {
    setup()
    expect(screen.queryByText(/endereço da rede/)).toBeNull()
  })
})
