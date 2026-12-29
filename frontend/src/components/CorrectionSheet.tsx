import { useId, useState, type FormEvent } from 'react'
import { fixedPoints, parseAllowed, type CorrectionMode } from '../game/rules'
import type { Category } from '../game/types'
import { useT } from '../i18n/I18n'
import { PointsField } from './PointsField'
import { useEscape } from './useEscape'

interface Props {
  playerName: string
  category: Category
  /** The value in the box. */
  seen: number
  mode: CorrectionMode
  pending: boolean
  onSave(points: number): void
  onDelete(): void
  onClose(): void
}

/** Bottom sheet for a filled box: replace its score or empty it, as far as an extra Yams allows. */
export function CorrectionSheet({ playerName, category, seen, mode, pending, onSave, onDelete, onClose }: Props) {
  const { t, categoryName } = useT()
  const fixed = fixedPoints(category)
  const [raw, setRaw] = useState('')
  const titleId = useId()
  const points = parseAllowed(category, raw)
  const changed = points !== null && points !== seen
  // A box with one fixed score can only change between that score and crossed out.
  const other = seen === fixed ? 0 : fixed

  useEscape(onClose)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (changed && !pending) onSave(points)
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
            {t('correct.title', { name: playerName, category: categoryName(category) })}
          </h2>
          <p className="sheet-now">{t('correct.now', { points: seen })}</p>
          {mode === 'deleteOnly' && <p className="sheet-hint">{t('correct.extraNote')}</p>}
          {mode === 'locked' && <p className="sheet-hint">{t('correct.locked')}</p>}
          {mode === 'free' && fixed === null && <PointsField category={category} value={raw} onChange={setRaw} />}
          <div className="sheet-actions">
            <button type="button" className="sheet-no" onClick={onClose}>
              {t('entry.cancel')}
            </button>
            {mode !== 'locked' && (
              <button type="button" className="sheet-cross" disabled={pending} onClick={onDelete}>
                {t('correct.delete')}
              </button>
            )}
            {mode === 'free' && other === null && (
              <button type="submit" className="sheet-mark" disabled={!changed || pending}>
                {t('correct.save')}
              </button>
            )}
            {mode === 'free' && other !== null && (
              <button type="button" className="sheet-mark" disabled={pending} onClick={() => onSave(other)}>
                {other === 0 ? t('entry.cross') : t('entry.markPoints', { points: other })}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  )
}
