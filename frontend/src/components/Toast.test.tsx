import { readFileSync } from 'node:fs'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n/I18n'
import { fakeActions, inProgressView } from '../test/fixtures'
import { Game } from '../screens/Game'

beforeEach(() => localStorage.setItem('yams.lang', 'pt'))

// jsdom does no layout, so what is on top of what is read from the stylesheet itself.
it('is stacked above the overlay of an open sheet', () => {
  const css = readFileSync('src/theme.css', 'utf8')
  const zIndex = (selector: string) =>
    Number(new RegExp(`^\\${selector} \\{[^}]*?z-index: (\\d+)`, 'm').exec(css)?.[1] ?? 0)
  expect(zIndex('.toast')).toBeGreaterThan(zIndex('.sheet-overlay'))
})

it('is dismissed without closing the open sheet or losing what was typed', () => {
  const onDismissError = vi.fn()
  render(
    <I18nProvider>
      <Game view={inProgressView()} actions={fakeActions()} error="Falhou" onDismissError={onDismissError} />
    </I18nProvider>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Gerir jogadores' }))
  fireEvent.click(screen.getByRole('button', { name: 'Juntar jogador sem telemóvel' }))
  fireEvent.change(screen.getByLabelText('Nome do jogador'), { target: { value: 'Avó' } })
  fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
  expect(onDismissError).toHaveBeenCalledTimes(1)
  expect(screen.getByLabelText('Nome do jogador')).toHaveValue('Avó')
})
