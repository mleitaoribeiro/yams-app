import { useState } from 'react'
import { PlayerList } from '../components/PlayerList'
import { nameErrorKey } from '../i18n/errors'
import { useT } from '../i18n/I18n'
import { newLocalGame, type EngineError } from '../offline/engine'

interface Props {
  /** Starts the game; returns the engine's error when the names are refused. */
  onStart(names: string[]): EngineError | null
  onBack(): void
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
          // Names are unique, so they serve as ids.
          <PlayerList
            players={names.map((name) => ({ id: name, name, removable: true }))}
            disabled={false}
            onReorder={setNames}
            onRemove={(removed) => setNames(names.filter((name) => name !== removed))}
          />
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
            {t(nameErrorKey(error))}
          </p>
        )}
        {names.length === 0 && error === null && <p className="hint">{t('setup.needOne')}</p>}
        <button type="submit" className="btn secondary">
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
