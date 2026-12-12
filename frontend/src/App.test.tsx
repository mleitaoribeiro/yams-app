import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import * as api from './api/client'
import App from './App'
import { I18nProvider } from './i18n/I18n'
import { FakeSocket } from './test/fakeSocket'
import { finishedView, inProgressView, lobbyView, resultWithTie } from './test/fixtures'

vi.mock('./api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./api/client')>()
  return {
    ApiError: actual.ApiError,
    createGame: vi.fn(),
    joinGame: vi.fn(),
    getGame: vi.fn(),
    startGame: vi.fn(),
    scoreBox: vi.fn(),
    extraYams: vi.fn(),
    undo: vi.fn(),
    getResult: vi.fn(),
  }
})

const m = vi.mocked(api)
const stored = { gameId: 'g-1', playerId: 'p-ana', playerToken: 'tok' }
const joined = { ...stored, joinCode: 'K7Q2MX' }

const renderApp = () =>
  render(
    <I18nProvider>
      <App />
    </I18nProvider>,
  )

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('yams.lang', 'pt')
  FakeSocket.reset()
  vi.stubGlobal('WebSocket', FakeSocket)
  vi.resetAllMocks()
  window.history.replaceState(null, '', '/')
})

afterEach(() => {
  vi.unstubAllGlobals()
})

test('create "Ana" opens the lobby with the code', async () => {
  m.createGame.mockResolvedValue(joined)
  m.getGame.mockResolvedValue(lobbyView())
  renderApp()
  await userEvent.type(screen.getByLabelText('O teu nome'), 'Ana')
  await userEvent.click(screen.getByRole('button', { name: 'Criar jogo' }))
  expect(await screen.findByText('K7Q2MX')).toBeInTheDocument()
  expect(m.createGame).toHaveBeenCalledWith('Ana')
})

test('a double tap on Criar jogo sends one request', async () => {
  let release: (j: typeof joined) => void = () => {}
  m.createGame.mockReturnValue(new Promise((r) => (release = r)))
  m.getGame.mockResolvedValue(lobbyView())
  renderApp()
  await userEvent.type(screen.getByLabelText('O teu nome'), 'Ana')
  const button = screen.getByRole('button', { name: 'Criar jogo' })
  await userEvent.dblClick(button)
  expect(m.createGame).toHaveBeenCalledTimes(1)
  await act(async () => release(joined))
})

test('a pushed IN_PROGRESS view shows the grid, a FINISHED view with result shows the ranking', async () => {
  localStorage.setItem('yams.session', JSON.stringify(stored))
  m.getGame.mockResolvedValue(lobbyView())
  renderApp()
  expect(await screen.findByText('K7Q2MX')).toBeInTheDocument()
  const socket = FakeSocket.instances[0]
  expect(socket).toBeDefined()
  act(() => socket?.message(JSON.stringify(inProgressView())))
  expect(await screen.findByRole('table')).toBeInTheDocument()

  m.getResult.mockResolvedValue(resultWithTie())
  act(() => socket?.message(JSON.stringify(finishedView())))
  expect(await screen.findByRole('heading', { name: 'Resultado' })).toBeInTheDocument()
})

test('?codigo= opens the join form filled', () => {
  window.history.replaceState(null, '', '/?codigo=K7Q2MX')
  renderApp()
  expect(screen.getByLabelText('Código')).toHaveValue('K7Q2MX')
})

test('a vanished game shows the gone message', async () => {
  localStorage.setItem('yams.session', JSON.stringify(stored))
  m.getGame.mockRejectedValue(new api.ApiError('UNKNOWN_GAME', 404))
  renderApp()
  await waitFor(() => expect(screen.getByText('Esse jogo já não existe.')).toBeInTheDocument())
  expect(screen.getByLabelText('O teu nome')).toBeInTheDocument()
})
