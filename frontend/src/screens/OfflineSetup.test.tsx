import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test, vi } from 'vitest'
import { I18nProvider } from '../i18n/I18n'
import { OfflineSetup } from './OfflineSetup'

beforeEach(() => localStorage.setItem('yams.lang', 'pt'))

const setup = () => {
  const onStart = vi.fn(() => null)
  render(
    <I18nProvider>
      <OfflineSetup onStart={onStart} onBack={() => {}} />
    </I18nProvider>,
  )
  return onStart
}
const add = async (name: string) => {
  const input = screen.getByLabelText('Nome do jogador')
  await userEvent.clear(input)
  if (name !== '') await userEvent.type(input, name)
  await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
}

test('Começar is disabled with no names', () => {
  setup()
  expect(screen.getByRole('button', { name: 'Começar' })).toBeDisabled()
})

test('refuses blank, 21-character and duplicate names', async () => {
  setup()
  await add('  ')
  expect(screen.getByRole('alert')).toHaveTextContent('entre 1 e 20')
  await add('a'.repeat(21))
  expect(screen.getByRole('alert')).toHaveTextContent('entre 1 e 20')
  await add('Ana')
  expect(screen.queryByRole('alert')).toBeNull()
  await add('ana')
  expect(screen.getByRole('alert')).toHaveTextContent('Já há um jogador')
  expect(screen.getAllByRole('listitem')).toHaveLength(1)
})

test('moves, removes and starts trimmed with the names in order', async () => {
  const onStart = setup()
  await add(' Ana ')
  await add('Bruno')
  await userEvent.click(screen.getByRole('button', { name: 'Subir Bruno' }))
  await add('Dora')
  await userEvent.click(screen.getByRole('button', { name: 'Remover Dora' }))
  await add('Carla')
  await userEvent.click(screen.getByRole('button', { name: 'Começar' }))
  expect(onStart).toHaveBeenCalledWith(['Bruno', 'Ana', 'Carla'])
})

test('moves a name straight to a seat, and never marks anyone without a phone', async () => {
  const onStart = setup()
  await add('Ana')
  await add('Bruno')
  await add('Carla')
  await userEvent.click(screen.getByRole('button', { name: 'Carla' }))
  await userEvent.click(screen.getByRole('button', { name: 'Primeiro lugar' }))
  expect(screen.queryByText(/sem telemóvel/)).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Começar' }))
  expect(onStart).toHaveBeenCalledWith(['Carla', 'Ana', 'Bruno'])
})

test('refuses a 21st player with the full-game message', async () => {
  setup()
  for (let i = 1; i <= 20; i++) await add(`J${i}`)
  await add('J21')
  expect(screen.getByRole('alert')).toHaveTextContent('no máximo 20')
})
