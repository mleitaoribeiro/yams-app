import { useId } from 'react'
import { moveAfter } from '../game/seats'
import { useT } from '../i18n/I18n'
import { useEscape } from './useEscape'

interface Props {
  players: { id: string; name: string }[]
  /** The id of the player being moved. */
  moving: string
  /** A command sent now would be dropped, so no place can be chosen. */
  pending: boolean
  onMove(after: string | null): void
  onClose(): void
}

/** Bottom sheet listing every seat a player can go to, with their own marked. */
export function SeatSheet({ players, moving, pending, onMove, onClose }: Props) {
  const { t } = useT()
  const titleId = useId()
  const ids = players.map((p) => p.id)
  const places = [null, ...players.filter((p) => p.id !== moving)]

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
          {t('seat.title', { name: players.find((p) => p.id === moving)?.name ?? '' })}
        </h2>
        <ul className="seat-list">
          {places.map((place) => {
            const after = place?.id ?? null
            const current = moveAfter(ids, moving, after).every((id, i) => id === ids[i])
            return (
              <li key={after ?? ''}>
                <button
                  type="button"
                  disabled={pending}
                  aria-current={current || undefined}
                  onClick={() => (current ? onClose() : onMove(after))}
                >
                  {place === null ? t('seat.first') : t('seat.after', { name: place.name })}
                </button>
              </li>
            )
          })}
        </ul>
        <div className="sheet-actions">
          <button type="button" className="sheet-no" onClick={onClose}>
            {t('entry.cancel')}
          </button>
        </div>
      </div>
    </div>
  )
}
