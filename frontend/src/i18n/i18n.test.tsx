import { render, screen, act } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { I18nProvider, initialLang, useT } from './I18n'
import { en } from './en'
import { errorKey } from './errors'
import { pt } from './pt'

const CODES = [
  'INVALID_REQUEST', 'INVALID_PLAYER_NAME', 'INVALID_JOIN_CODE', 'UNAUTHORIZED', 'UNKNOWN_PLAYER',
  'NOT_HOST', 'UNKNOWN_GAME', 'NOT_FOUND', 'STALE_TURN', 'CATEGORY_ALREADY_FILLED', 'NAME_TAKEN',
  'GAME_FULL', 'GAME_ALREADY_STARTED', 'GAME_NOT_STARTED', 'GAME_FINISHED', 'GAME_NOT_FINISHED', 'GAME_CANCELLED',
  'NOTHING_TO_UNDO', 'PAYLOAD_TOO_LARGE', 'INVALID_POINTS', 'EXTRA_YAMS_NOT_ALLOWED',
  'INTERNAL_ERROR', 'NETWORK', 'CORRECTION_NOT_ALLOWED', 'STALE_PLAYERS', 'PLAYER_NOT_REMOVABLE',
]

describe('initialLang', () => {
  it('uses the stored choice, else the phone language, else English', () => {
    expect(initialLang(null, 'pt-PT')).toBe('pt')
    expect(initialLang(null, 'en-GB')).toBe('en')
    expect(initialLang('en', 'pt-PT')).toBe('en')
    expect(initialLang('xx', 'fr')).toBe('en')
  })
})

describe('errorKey', () => {
  it.each(CODES)('maps %s to a message in both languages', (code) => {
    const key = errorKey(code)
    expect(key).not.toBe('error.unknown')
    expect(pt[key]).not.toBe('')
    expect(en[key]).not.toBe('')
  })

  it('falls back for unknown codes', () => {
    expect(errorKey('SOMETHING_NEW')).toBe('error.unknown')
  })
})

describe('dictionaries', () => {
  it('have no empty strings', () => {
    for (const dict of [pt, en]) {
      for (const value of Object.values(dict)) expect(value).not.toBe('')
    }
  })
})

function Probe() {
  const { categoryName, hint, setLang, t } = useT()
  return (
    <div>
      <p data-testid="name">{categoryName('SMALL_STRAIGHT')}</p>
      <p data-testid="hint4k">{hint('FOUR_OF_A_KIND')}</p>
      <p data-testid="hintFours">{hint('FOURS')}</p>
      <p data-testid="hintFull">{hint('FULL_HOUSE')}</p>
      <p data-testid="by">{t('last.by', { by: 'Rui' })}</p>
      <p data-testid="scored">{t('last.scored', { player: 'Ana', category: categoryName('FOURS'), points: 17 })}</p>
      <p data-testid="turn">{t('game.turnOf', { name: 'Ana' })}</p>
      <button onClick={() => setLang('pt')}>pt</button>
    </div>
  )
}

describe('I18nProvider', () => {
  beforeEach(() => localStorage.clear())

  it('translates, interpolates and switches language', () => {
    localStorage.setItem('yams.lang', 'en')
    render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    )
    expect(screen.getByTestId('name')).toHaveTextContent('Small straight')
    expect(screen.getByTestId('hint4k')).toHaveTextContent('0 or 5 to 30')
    expect(screen.getByTestId('hintFours')).toHaveTextContent('0, 4, 8 … 20')
    expect(screen.getByTestId('hintFull')).toHaveTextContent('0 or 25')
    expect(screen.getByTestId('by')).toHaveTextContent('— by Rui')
    expect(screen.getByTestId('scored')).toHaveTextContent('Ana · 4: 17')
    expect(screen.getByTestId('turn')).toHaveTextContent("Ana's turn")
    act(() => screen.getByText('pt').click())
    expect(screen.getByTestId('name')).toHaveTextContent('Pequena sequência')
    expect(screen.getByTestId('hint4k')).toHaveTextContent('0 ou 5 a 30')
    expect(screen.getByTestId('hintFull')).toHaveTextContent('0 ou 25')
    expect(screen.getByTestId('by')).toHaveTextContent('— por Rui')
    expect(screen.getByTestId('turn')).toHaveTextContent('Vez de Ana')
    expect(document.documentElement.lang).toBe('pt')
    expect(localStorage.getItem('yams.lang')).toBe('pt')
  })

  it('defaults from the phone language when nothing is stored', () => {
    // jsdom reports navigator.language as en-US.
    render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    )
    expect(screen.getByTestId('name')).toHaveTextContent('Small straight')
    expect(document.documentElement.lang).toBe('en')
  })
})
