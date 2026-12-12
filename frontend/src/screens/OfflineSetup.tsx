import { useState } from 'react'
import { useT } from '../i18n/I18n'
import type { Messages } from '../i18n/pt'
import { newLocalGame, type EngineError } from '../offline/engine'

interface Props {
  /** Starts the game; returns the engine's error when the names are refused. */
  onStart(names: string[]): EngineError | null
  onBack(): void
}

const MAX_PLAYERS = 20

function messageKey(error: EngineError): keyof Messages {
  switch (error) {
    case 'NAME_TAKEN':
      return 'setup.nameTaken'
    case 'GAME_FULL':
      return 'setup.tooMany'
    case 'INVALID_PLAYER_NAME':
      return 'setup.nameInvalid'
    case 'INVALID_POINTS':
    case 'CATEGORY_ALREADY_FILLED':
    case 'EXTRA_YAMS_NOT_ALLOWED':
    case 'GAME_FINISHED':
    case 'NOTHING_TO_UNDO':
      return 'setup.nameInvalid'
  }
}

/** Offline setup: build the list of players (in turn order) and start. */
export function OfflineSetup({ onStart, onBack }: Props) {
  const { t } = useT()
  const [names, setNames] = useState<string[]>([])
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<EngineError | null>(null)

  const add = () => {
    const outcome = newLocalGame([...names, draft])
    if (!outcome.ok) {
      setError(outcome.error)
      return
    }
    setNames([...names, draft.trim()])
    setDraft('')
    setError(null)
  }

  const move = (i: number, by: -1 | 1) => {
    const next = [...names]
    const [item] = next.splice(i, 1)
    if (item === undefined) return
    next.splice(i + by, 0, item)
    setNames(next)
  }

  return (
    <main className="screen">
      <h1 className="title">{t('setup.title')}</h1>
      <form
        className="paper-card"
        onSubmit={(e) => {
          e.preventDefault()
          add()
        }}
      >
        {names.length > 0 && (
          <ol className="setup-list">
            {names.map((name, i) => (
              <li key={name.toLowerCase()} className="setup-row">
                <span className="setup-name">{name}</span>
                <button
                  type="button"
                  className="icon-btn"
                  disabled={i === 0}
                  aria-label={t('setup.up', { name })}
                  onClick={() => move(i, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  disabled={i === names.length - 1}
                  aria-label={t('setup.down', { name })}
                  onClick={() => move(i, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t('setup.remove', { name })}
                  onClick={() => setNames(names.filter((_, j) => j !== i))}
                >
                  ✕
                </button>
              </li>
            ))}
          </ol>
        )}
        <label className="field">
          <span>{t('setup.name')}</span>
          <input
            value={draft}
            autoComplete="off"
            onChange={(e) => {
              setDraft(e.target.value)
              setError(null)
            }}
          />
        </label>
        {error !== null && (
          <p className="hint setup-error" role="alert">
            {t(messageKey(error))}
          </p>
        )}
        {names.length === 0 && error === null && <p className="hint">{t('setup.needOne')}</p>}
        <button type="submit" className="btn secondary" disabled={names.length >= MAX_PLAYERS}>
          {t('setup.add')}
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={names.length === 0}
          onClick={() => {
            const failed = onStart(names)
            if (failed !== null) setError(failed)
          }}
        >
          {t('setup.start')}
        </button>
        <button type="button" className="btn secondary" onClick={onBack}>
          {t('setup.back')}
        </button>
      </form>
    </main>
  )
}
