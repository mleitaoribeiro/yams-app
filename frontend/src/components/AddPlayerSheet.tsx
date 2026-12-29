import { useId } from 'react'
import { useT } from '../i18n/I18n'
import { AddPlayerForm } from './AddPlayerForm'
import { useEscape } from './useEscape'

interface Props {
  title: string
  taken: string[]
  pending: boolean
  onAdd(name: string): void
  onClose(): void
}

/** Bottom sheet to add a player by name; it closes once they are in the game. */
export function AddPlayerSheet({ title, taken, pending, onAdd, onClose }: Props) {
  const { t } = useT()
  const titleId = useId()

  useEscape(onClose)

  return (
    <div className="sheet-overlay" data-testid="sheet-overlay" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="sheet"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet-grab" aria-hidden="true" />
        <h2 id={titleId} className="sheet-title">
          {title}
        </h2>
        <AddPlayerForm taken={taken} pending={pending} onAdd={onAdd} onAdded={onClose}>
          <div className="sheet-actions">
            <button type="button" className="sheet-no" onClick={onClose}>
              {t('entry.cancel')}
            </button>
            <button type="submit" className="sheet-mark" disabled={pending}>
              {t('player.addShort')}
            </button>
          </div>
        </AddPlayerForm>
      </div>
    </div>
  )
}
