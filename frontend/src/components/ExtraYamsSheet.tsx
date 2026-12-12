import { useEffect, useId, useState } from 'react'
import type { Category } from '../game/types'
import { useT } from '../i18n/I18n'

interface Props {
  playerName: string
  options: Category[]
  pending: boolean
  onConfirm(crossOut: Category): void
  onClose(): void
}

/** Bottom sheet for a second Yams: pick the empty box to cross out, then confirm. */
export function ExtraYamsSheet({ playerName, options, pending, onConfirm, onClose }: Props) {
  const { t, categoryName } = useT()
  const [chosen, setChosen] = useState<Category | null>(null)
  const titleId = useId()

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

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
          {t('extra.title', { name: playerName })}
        </h2>
        <div className="choice-list">
          {options.map((c) => (
            <button key={c} type="button" aria-pressed={chosen === c} onClick={() => setChosen(c)}>
              {categoryName(c)}
            </button>
          ))}
        </div>
        <div className="sheet-actions">
          <button type="button" className="sheet-no" onClick={onClose}>
            {t('extra.cancel')}
          </button>
          <button
            type="button"
            className="sheet-mark"
            disabled={chosen === null || pending}
            onClick={() => chosen !== null && onConfirm(chosen)}
          >
            {t('extra.confirm')}
          </button>
        </div>
      </div>
    </div>
  )
}
