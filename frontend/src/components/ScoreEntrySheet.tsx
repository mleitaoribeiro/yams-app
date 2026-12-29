import { useId, useState, type FormEvent } from 'react'
import { fixedPoints, parseAllowed } from '../game/rules'
import type { Category } from '../game/types'
import { useT } from '../i18n/I18n'
import { PointsField } from './PointsField'
import { useEscape } from './useEscape'

interface Props {
  playerName: string
  category: Category
  pending: boolean
  onSubmit(points: number): void
  onClose(): void
  /** Present when this box can instead be crossed out for an extra Yams. */
  onExtraYams?(): void
}

/**
 * Bottom sheet where a player types the points for one box, or crosses it out.
 * A box with one fixed score has no field: just Riscar (0) and Marcar <score>.
 */
export function ScoreEntrySheet({ playerName, category, pending, onSubmit, onClose, onExtraYams }: Props) {
  const { t, categoryName } = useT()
  const fixed = fixedPoints(category)
  const [raw, setRaw] = useState('')
  const titleId = useId()
  const points = parseAllowed(category, raw)
  const valid = points !== null

  useEscape(onClose)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (points !== null && !pending) onSubmit(points)
  }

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
        <form onSubmit={submit}>
          <h2 id={titleId} className="sheet-title">
            {t('entry.title', { name: playerName, category: categoryName(category) })}
          </h2>
          {fixed === null && <PointsField category={category} value={raw} onChange={setRaw} />}
          {onExtraYams && (
            <button type="button" className="sheet-extra" disabled={pending} onClick={onExtraYams}>
              {t('entry.extraYams')}
            </button>
          )}
          <div className="sheet-actions">
            <button type="button" className="sheet-no" onClick={onClose}>
              {t('entry.cancel')}
            </button>
            <button type="button" className="sheet-cross" disabled={pending} onClick={() => onSubmit(0)}>
              {t('entry.cross')}
            </button>
            {fixed === null ? (
              <button type="submit" className="sheet-mark" disabled={!valid || pending}>
                {valid ? t('entry.markPoints', { points }) : t('entry.mark')}
              </button>
            ) : (
              <button
                type="button"
                className="sheet-mark"
                disabled={pending}
                onClick={() => onSubmit(fixed)}
              >
                {t('entry.markPoints', { points: fixed })}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  )
}
