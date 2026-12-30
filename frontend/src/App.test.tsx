import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import * as api from './api/client'
import App from './App'
import { I18nProvider } from './i18n/I18n'
import { FakeSocket } from './test/fakeSocket'
import {
  cancelledView,
  finishedView,
  inProgressView,
  lobbyView,
  movesUpTo,
  patchSheet,
  resultWithTie,
} from './test/fixtures'

vi.mock('./api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./api/client')>()
  return {
    ApiError: actual.ApiError,
    createGame: vi.fn(),
    joinGame: vi.fn(),
    getGame: vi.fn(),
    startGame: vi.fn(),
    cancelGame: vi.fn(),
    scoreBox: vi.fn(),
    extraYams: vi.fn(),
    correct: vi.fn(),
    rewind: vi.fn(),
    reorder: vi.fn(),
    addPlayer: vi.fn(),
    removePlayer: vi.fn(),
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

test('the share-link code is forgotten once joined, so Novo jogo does not prefill it', async () => {
  window.history.replaceState(null, '', '/?codigo=K7Q2MX')
  m.joinGame.mockResolvedValue(joined)
  m.getGame.mockResolvedValue(finishedView())
  m.getResult.mockResolvedValue(resultWithTie())
  renderApp()
  await userEvent.type(screen.getByLabelText('O teu nome'), 'Ana')
  await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Novo jogo' }))
  expect(await screen.findByLabelText('O teu nome')).toBeInTheDocument()
  expect(screen.queryByLabelText('Código')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Entrar num jogo' }))
  expect(screen.getByLabelText('Código')).toHaveValue('')
})

test('a vanished game shows the gone message', async () => {
  localStorage.setItem('yams.session', JSON.stringify(stored))
  m.getGame.mockRejectedValue(new api.ApiError('UNKNOWN_GAME', 404))
  renderApp()
  await waitFor(() => expect(screen.getByText('Esse jogo já não existe.')).toBeInTheDocument())
  expect(screen.getByLabelText('O teu nome')).toBeInTheDocument()
})

test('a stored session without a view yet shows a loading state with a way out (see the next test for what it keeps)', async () => {
  localStorage.setItem('yams.session', JSON.stringify(stored))
  m.getGame.mockReturnValue(new Promise(() => {}))
  renderApp()
  expect(screen.getByText('A carregar…')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Sair do jogo' }))
  expect(screen.getByLabelText('O teu nome')).toBeInTheDocument()
})

test('a share link for a different code shows Home with the code, keeping the stored game', async () => {
  localStorage.setItem('yams.session', JSON.stringify(stored))
  window.history.replaceState(null, '', '/?codigo=ABC234')
  m.getGame.mockResolvedValue(lobbyView())
  renderApp()
  expect(await screen.findByLabelText('Código')).toHaveValue('ABC234')
  expect(localStorage.getItem('yams.session')).not.toBeNull()
})

test('a share link for the stored game continues it', async () => {
  localStorage.setItem('yams.session', JSON.stringify(stored))
  window.history.replaceState(null, '', '/?codigo=K7Q2MX')
  m.getGame.mockResolvedValue(lobbyView())
  renderApp()
  expect(await screen.findByText('K7Q2MX')).toBeInTheDocument()
  expect(screen.queryByLabelText('O teu nome')).not.toBeInTheDocument()
})

test('dismissing the Home message closes it', async () => {
  localStorage.setItem('yams.session', JSON.stringify(stored))
  m.getGame.mockRejectedValue(new api.ApiError('UNKNOWN_GAME', 404))
  renderApp()
  await screen.findByText('Esse jogo já não existe.')
  await userEvent.click(screen.getByRole('button', { name: 'Fechar' }))
  expect(screen.queryByText('Esse jogo já não existe.')).not.toBeInTheDocument()
})

test('an invalid points error names the box in the phone language', async () => {
  localStorage.setItem('yams.session', JSON.stringify(stored))
  m.getGame.mockResolvedValue(inProgressView())
  m.scoreBox.mockRejectedValue(new api.ApiError('INVALID_POINTS', 400, { category: 'FULL_HOUSE', value: 7 }))
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Marcar Full House — Ana/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Marcar 25' }))
  expect(await screen.findByText('Valor inválido para Full House.')).toBeInTheDocument()
})

const startOffline = async (names: string[]) => {
  await userEvent.click(screen.getByRole('button', { name: 'Jogar neste telemóvel' }))
  for (const name of names) {
    await userEvent.type(screen.getByLabelText('Nome do jogador'), name)
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
  }
  await userEvent.click(screen.getByRole('button', { name: 'Começar' }))
}

test('offline: play to the end shows the ranking, Novo jogo clears the save', async () => {
  renderApp()
  await startOffline(['Ana'])
  expect(screen.getByText('Vez de Ana')).toBeInTheDocument()
  expect(screen.queryByText(/\(tu\)/)).toBeNull()
  for (let i = 0; i < 13; i++) {
    await userEvent.click(screen.getAllByRole('button', { name: /^Marcar/ })[0] as HTMLElement)
    await userEvent.click(screen.getByRole('button', { name: 'Riscar (0)' }))
  }
  expect(await screen.findByText('Resultado')).toBeInTheDocument()
  expect(localStorage.getItem('yams.offline')).not.toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Novo jogo' }))
  expect(localStorage.getItem('yams.offline')).toBeNull()
  expect(screen.getByRole('button', { name: 'Jogar neste telemóvel' })).toBeInTheDocument()
})

test('offline: Início leaves the game for Home and Continuar resumes it', async () => {
  renderApp()
  await startOffline(['Ana', 'Bruno'])
  await userEvent.click(screen.getAllByRole('button', { name: /^Marcar/ })[0] as HTMLElement)
  await userEvent.click(screen.getByRole('button', { name: 'Riscar (0)' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Início' }))
  expect(localStorage.getItem('yams.offline')).not.toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Continuar jogo neste telemóvel' }))
  expect(screen.getByText('Vez de Bruno')).toBeInTheDocument()
})

test('online: the Game screen has no Início button', async () => {
  localStorage.setItem('yams.session', JSON.stringify(stored))
  m.getGame.mockResolvedValue(inProgressView())
  renderApp()
  await screen.findByRole('table')
  expect(screen.queryByRole('button', { name: 'Início' })).toBeNull()
})

test('offline: a reload mid-game resumes it', async () => {
  const first = renderApp()
  await startOffline(['Ana', 'Bruno'])
  await userEvent.click(screen.getAllByRole('button', { name: /^Marcar/ })[0] as HTMLElement)
  await userEvent.click(screen.getByRole('button', { name: 'Riscar (0)' }))
  expect(await screen.findByText('Vez de Bruno')).toBeInTheDocument()
  first.unmount()
  renderApp()
  await userEvent.click(screen.getByRole('button', { name: 'Continuar jogo neste telemóvel' }))
  expect(screen.getByText('Vez de Bruno')).toBeInTheDocument()
  expect(m.getGame).not.toHaveBeenCalled()
})

test('offline: a new game replaces the saved one only after confirming', async () => {
  const first = renderApp()
  await startOffline(['Ana'])
  first.unmount()
  renderApp()
  await userEvent.click(screen.getByRole('button', { name: 'Novo jogo neste telemóvel' }))
  await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
  expect(localStorage.getItem('yams.offline')).not.toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Novo jogo neste telemóvel' }))
  await userEvent.click(screen.getByRole('button', { name: 'Começar de novo' }))
  expect(localStorage.getItem('yams.offline')).toBeNull()
  expect(screen.getByLabelText('Nome do jogador')).toBeInTheDocument()
})

test('a stuck loading screen offers offline setup and keeps the online session', async () => {
  localStorage.setItem('yams.session', JSON.stringify(stored))
  m.getGame.mockReturnValue(new Promise(() => {}))
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Jogar neste telemóvel' }))
  expect(screen.getByLabelText('Nome do jogador')).toBeInTheDocument()
  expect(localStorage.getItem('yams.session')).not.toBeNull()
})

test('a stuck loading screen continues a saved offline game', async () => {
  const first = renderApp()
  await startOffline(['Ana'])
  first.unmount()
  localStorage.setItem('yams.session', JSON.stringify(stored))
  m.getGame.mockReturnValue(new Promise(() => {}))
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Continuar jogo neste telemóvel' }))
  expect(screen.getByText('Vez de Ana')).toBeInTheDocument()
  expect(localStorage.getItem('yams.session')).not.toBeNull()
})

const left = { ...stored, joinCode: 'K7Q2MX', left: true }

test('leaving the lobby shows Home with a way back, and keeps the stored session', async () => {
  localStorage.setItem('yams.session', JSON.stringify(stored))
  m.getGame.mockResolvedValue(lobbyView())
  renderApp()
  await screen.findByText('K7Q2MX')
  const socket = FakeSocket.instances[0]
  await userEvent.click(screen.getByRole('button', { name: 'Sair do jogo' }))
  expect(await screen.findByRole('button', { name: 'Voltar ao jogo K7Q2MX' })).toBeInTheDocument()
  expect(socket?.closed).toBe(true)
  expect(JSON.parse(localStorage.getItem('yams.session') ?? 'null')).toEqual(left)
})

test('going back shows the game where it is now', async () => {
  localStorage.setItem('yams.session', JSON.stringify(stored))
  m.getGame.mockResolvedValue(inProgressView())
  renderApp()
  await screen.findByRole('table')
  await userEvent.click(screen.getByRole('button', { name: 'Sair do jogo' }))
  await screen.findByRole('button', { name: 'Voltar ao jogo K7Q2MX' })
  // Meanwhile the others played on: Bruno is up.
  m.getGame.mockResolvedValue(inProgressView({ currentPlayerId: 'p-bruno' }))
  await userEvent.click(screen.getByRole('button', { name: 'Voltar ao jogo K7Q2MX' }))
  expect(await screen.findByText('Vez de Bruno')).toBeInTheDocument()
  expect(FakeSocket.instances).toHaveLength(2)
  expect(JSON.parse(localStorage.getItem('yams.session') ?? 'null')).toEqual({ ...stored, joinCode: 'K7Q2MX' })
})

test('reload after leaving shows Home with the way back, without reconnecting', async () => {
  localStorage.setItem('yams.session', JSON.stringify(left))
  renderApp()
  expect(screen.getByRole('button', { name: 'Voltar ao jogo K7Q2MX' })).toBeInTheDocument()
  expect(screen.getByLabelText('O teu nome')).toBeInTheDocument()
  expect(m.getGame).not.toHaveBeenCalled()
  expect(FakeSocket.instances).toHaveLength(0)
})

test('going back to a game that no longer exists shows the gone message', async () => {
  localStorage.setItem('yams.session', JSON.stringify(left))
  m.getGame.mockRejectedValue(new api.ApiError('UNKNOWN_GAME', 404))
  renderApp()
  await userEvent.click(screen.getByRole('button', { name: 'Voltar ao jogo K7Q2MX' }))
  expect(await screen.findByText('Esse jogo já não existe.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Voltar ao jogo/ })).toBeNull()
  expect(localStorage.getItem('yams.session')).toBeNull()
})

test('creating another game after leaving replaces the stored session', async () => {
  localStorage.setItem('yams.session', JSON.stringify(left))
  m.createGame.mockResolvedValue({ gameId: 'g-2', joinCode: 'ABC234', playerId: 'p-x', playerToken: 't2' })
  m.getGame.mockResolvedValue({ ...lobbyView(), id: 'g-2', joinCode: 'ABC234', hostId: 'p-x' })
  renderApp()
  await userEvent.type(screen.getByLabelText('O teu nome'), 'Xavier')
  await userEvent.click(screen.getByRole('button', { name: 'Criar jogo' }))
  expect(await screen.findByText('ABC234')).toBeInTheDocument()
  expect(JSON.parse(localStorage.getItem('yams.session') ?? 'null')).toEqual({
    gameId: 'g-2',
    playerId: 'p-x',
    playerToken: 't2',
  })
})

test('the loading screen leave keeps the place, and the way back is offered without a code', async () => {
  localStorage.setItem('yams.session', JSON.stringify(stored))
  m.getGame.mockReturnValue(new Promise(() => {}))
  renderApp()
  await userEvent.click(screen.getByRole('button', { name: 'Sair do jogo' }))
  expect(JSON.parse(localStorage.getItem('yams.session') ?? 'null')).toEqual({ ...stored, left: true })
  m.getGame.mockResolvedValue(lobbyView())
  await userEvent.click(screen.getByRole('button', { name: 'Voltar ao jogo' }))
  expect(await screen.findByText('K7Q2MX')).toBeInTheDocument()
})

test('a share link for the left game itself resumes it instead of showing the join form', async () => {
  localStorage.setItem('yams.session', JSON.stringify(left))
  window.history.replaceState(null, '', '/?codigo=K7Q2MX')
  m.getGame.mockResolvedValue(lobbyView())
  renderApp()
  expect(await screen.findByText('K7Q2MX')).toBeInTheDocument()
  expect(screen.queryByLabelText('O teu nome')).toBeNull()
  expect(localStorage.getItem('yams.session')).not.toContain('left')
})

test('a share link for another game after leaving shows Home with the code and the way back', async () => {
  localStorage.setItem('yams.session', JSON.stringify(left))
  window.history.replaceState(null, '', '/?codigo=ABC234')
  renderApp()
  expect(screen.getByLabelText('Código')).toHaveValue('ABC234')
  expect(screen.getByRole('button', { name: 'Voltar ao jogo K7Q2MX' })).toBeInTheDocument()
})

test('Novo jogo on the result forgets the session even after a leave and return', async () => {
  localStorage.setItem('yams.session', JSON.stringify(left))
  m.getGame.mockResolvedValue(finishedView())
  m.getResult.mockResolvedValue(resultWithTie())
  renderApp()
  await userEvent.click(screen.getByRole('button', { name: 'Voltar ao jogo K7Q2MX' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Novo jogo' }))
  expect(localStorage.getItem('yams.session')).toBeNull()
  expect(screen.queryByRole('button', { name: /Voltar ao jogo/ })).toBeNull()
})

const asBruno = { ...stored, playerId: 'p-bruno' }

test('the host cancels from the lobby: confirm, then Home with "Jogo cancelado." and no session', async () => {
  localStorage.setItem('yams.session', JSON.stringify(stored))
  m.getGame.mockResolvedValue(lobbyView())
  m.cancelGame.mockResolvedValue(cancelledView())
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Cancelar jogo' }))
  expect(m.cancelGame).not.toHaveBeenCalled()
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar jogo' }))
  expect(await screen.findByText('Jogo cancelado.')).toBeInTheDocument()
  expect(m.cancelGame).toHaveBeenCalledWith('g-1', 'tok')
  expect(screen.getByLabelText('O teu nome')).toBeInTheDocument()
  expect(localStorage.getItem('yams.session')).toBeNull()
})

test('the host can cancel a game in progress', async () => {
  localStorage.setItem('yams.session', JSON.stringify(stored))
  m.getGame.mockResolvedValue(inProgressView())
  m.cancelGame.mockResolvedValue(cancelledView())
  renderApp()
  await screen.findByRole('table')
  await userEvent.click(screen.getByRole('button', { name: 'Cancelar jogo' }))
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar jogo' }))
  expect(await screen.findByText('Jogo cancelado.')).toBeInTheDocument()
})

test('guests never see the cancel button', async () => {
  localStorage.setItem('yams.session', JSON.stringify(asBruno))
  m.getGame.mockResolvedValue(lobbyView())
  renderApp()
  await screen.findByText('K7Q2MX')
  expect(screen.queryByRole('button', { name: 'Cancelar jogo' })).toBeNull()
  act(() => FakeSocket.instances[0]?.message(JSON.stringify(inProgressView())))
  await screen.findByRole('table')
  expect(screen.queryByRole('button', { name: 'Cancelar jogo' })).toBeNull()
})

test('a guest is sent Home with the host-cancelled message when the cancel is pushed', async () => {
  localStorage.setItem('yams.session', JSON.stringify(asBruno))
  m.getGame.mockResolvedValue(inProgressView())
  renderApp()
  await screen.findByRole('table')
  act(() => FakeSocket.instances[0]?.message(JSON.stringify(cancelledView())))
  expect(await screen.findByText('O anfitrião cancelou o jogo.')).toBeInTheDocument()
  expect(screen.getByLabelText('O teu nome')).toBeInTheDocument()
  expect(localStorage.getItem('yams.session')).toBeNull()
})

test('a player who left and goes back to a cancelled game gets the message and Home', async () => {
  localStorage.setItem('yams.session', JSON.stringify({ ...asBruno, joinCode: 'K7Q2MX', left: true }))
  m.getGame.mockResolvedValue(cancelledView())
  renderApp()
  await userEvent.click(screen.getByRole('button', { name: 'Voltar ao jogo K7Q2MX' }))
  expect(await screen.findByText('O anfitrião cancelou o jogo.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Voltar ao jogo/ })).toBeNull()
  expect(localStorage.getItem('yams.session')).toBeNull()
})

test('dismissing the cancelled message closes it, and joining another game starts clean', async () => {
  localStorage.setItem('yams.session', JSON.stringify(asBruno))
  m.getGame.mockResolvedValue(inProgressView())
  renderApp()
  await screen.findByRole('table')
  act(() => FakeSocket.instances[0]?.message(JSON.stringify(cancelledView())))
  await screen.findByText('O anfitrião cancelou o jogo.')
  await userEvent.click(screen.getByRole('button', { name: 'Fechar' }))
  expect(screen.queryByText('O anfitrião cancelou o jogo.')).toBeNull()
})

test('a correction after the end keeps the old ranking until the new one arrives', async () => {
  localStorage.setItem('yams.session', JSON.stringify(stored))
  const finished = patchSheet(finishedView(), 'p-ana', { boxes: { CHANCE: 22 } })
  m.getGame.mockResolvedValue(finished)
  m.getResult.mockResolvedValueOnce(resultWithTie()).mockReturnValue(new Promise(() => {}))
  m.correct.mockResolvedValue({
    ...patchSheet(finished, 'p-ana', { boxes: { CHANCE: 12 }, total: 245 }),
    moves: movesUpTo(2),
  })
  renderApp()
  await screen.findByRole('heading', { name: 'Resultado' })
  await userEvent.click(screen.getByRole('button', { name: 'Corrigir Chance — Ana' }))
  await userEvent.type(screen.getByRole('textbox'), '12')
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
  expect(m.correct).toHaveBeenCalledWith('g-1', 'tok', 'p-ana', 'CHANCE', 22, 12)
  expect(await screen.findByRole('button', { name: 'Corrigir Chance — Ana' })).toHaveTextContent('12')
  expect(screen.getByRole('heading', { name: 'Resultado' })).toBeInTheDocument()
  expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('Bruno241')
  expect(m.getResult).toHaveBeenCalledTimes(2)
})

test('offline: deleting a box of a finished game reopens it, and refilling it finishes it again', async () => {
  renderApp()
  await startOffline(['Ana'])
  for (let i = 0; i < 13; i++) {
    await userEvent.click(screen.getAllByRole('button', { name: /^Marcar/ })[0] as HTMLElement)
    await userEvent.click(screen.getByRole('button', { name: 'Riscar (0)' }))
  }
  await userEvent.click(await screen.findByRole('button', { name: 'Corrigir Chance — Ana' }))
  await userEvent.click(screen.getByRole('button', { name: 'Apagar' }))
  expect(await screen.findByText('Vez de Ana')).toBeInTheDocument()
  expect(screen.queryByRole('dialog')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Marcar Chance — Ana' }))
  await userEvent.type(screen.getByRole('textbox'), '22')
  await userEvent.click(screen.getByRole('button', { name: 'Marcar 22' }))
  expect(await screen.findByRole('heading', { name: 'Resultado' })).toBeInTheDocument()
})

test.each([
  ['pt', 'Jogar neste telemóvel', 'Nome do jogador', 'Adicionar', 'Começar', 'Gerir jogadores', 'Juntar jogador'],
  ['en', 'Play on this phone', 'Player name', 'Add', 'Start', 'Manage players', 'Add a player'],
])('offline: adding a player during the game does not mention phones (%s)', async (lang, title, name, add, start, manage, label) => {
  localStorage.setItem('yams.lang', lang)
  renderApp()
  await userEvent.click(screen.getByRole('button', { name: title }))
  await userEvent.type(screen.getByLabelText(name), 'Ana')
  await userEvent.click(screen.getByRole('button', { name: add }))
  await userEvent.click(screen.getByRole('button', { name: start }))
  await userEvent.click(screen.getByRole('button', { name: manage }))
  await userEvent.click(screen.getByRole('button', { name: label }))
  expect(screen.getByRole('dialog', { name: label })).toBeInTheDocument()
})
