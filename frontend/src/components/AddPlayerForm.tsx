import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { nameErrorKey } from '../i18n/errors'
import { useT } from '../i18n/I18n'
import { newLocalGame, type EngineError } from '../offline/engine'

interface Props {
  /** The names already in the game. */
  taken: string[]
  pending: boolean
  onAdd(name: string): void
  /** Called once a player with the name sent is in the game. */
  onAdded?(): void
  /** The buttons; one of them must submit. */
  children: ReactNode
}

/**
 * The name field for a player without a phone. A refused command does not tell its caller, so the names are
 * checked here, and what was typed stays until a player with that name shows up.
 */
export function AddPlayerForm({ taken, pending, onAdd, onAdded, children }: Props) {
  const { t } = useT()
  const [draft, setDraft] = useState('')
  const [sent, setSent] = useState<string | null>(null)
  const [error, setError] = useState<EngineError | null>(null)
  // Only while the field still holds what was sent: after a refusal something else may have been typed.
  const added = draft.trim() === sent && taken.some((name) => name.toLowerCase() === sent.toLowerCase())

  const [arrived, setArrived] = useState(false)

  // Adjusting state while rendering is the supported way to derive it from a changed prop.
  if (added) {
    setSent(null)
    setDraft('')
    setArrived(true)
  }
  // Telling the parent changes its state, so that waits for the effect.
  useEffect(() => {
    if (arrived) onAdded?.()
  }, [arrived, onAdded])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (pending) return
    // The same rules, in the same order, as the table of an offline game.
    const outcome = newLocalGame([...taken, draft])
    setError(outcome.ok ? null : outcome.error)
    if (!outcome.ok) return
    setSent(draft.trim())
    onAdd(draft.trim())
  }

  return (
    <form className="add-player" onSubmit={submit}>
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
      {children}
    </form>
  )
}
