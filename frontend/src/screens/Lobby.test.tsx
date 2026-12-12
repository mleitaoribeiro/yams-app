import { fireEvent, render, screen } from '@testing-library/react'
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

  it('shares the link with the Web Share API when available', () => {
    const p = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Partilhar' }))
    expect(p.share).toHaveBeenCalledWith(expect.objectContaining({ url: LINK }))
    expect(p.copy).not.toHaveBeenCalled()
  })

  it('copies the link and confirms when sharing is not available', () => {
    const copy = vi.fn().mockReturnValue(true)
    render(
      <I18nProvider>
        <Lobby
          view={lobbyView()}
          me="p-ana"
          onStart={vi.fn()}
          pending={false}
          origin="https://y.onrender.com"
          hostname="y.onrender.com"
          copy={copy}
        />
      </I18nProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Partilhar' }))
    expect(copy).toHaveBeenCalledWith(LINK)
    expect(screen.getByRole('status')).toHaveTextContent('Link copiado')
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
