import { useT } from '../i18n/I18n'
import { Arrow } from './Arrow'

/** What the header of a game in progress can do with the players. */
export interface Seating {
  disabled: boolean
  onMove(playerId: string, by: -1 | 1): void
  /** A name was tapped. */
  onName(playerId: string): void
  onRemove(playerId: string): void
  onAdd(): void
  /** Names the ＋ button. */
  addLabel: string
}

interface Props {
  playerId: string
  name: string
  /** The name as shown, with "(tu)" for the player on this phone. */
  label: string
  first: boolean
  last: boolean
  removable: boolean
  seating: Seating
}

/** A player's name in the header, opening the list of places, over the arrows that move the column. */
export function SeatHead({ playerId, name, label, first, last, removable, seating }: Props) {
  const { t } = useT()
  const { disabled } = seating
  return (
    <>
      <button
        type="button"
        className="name-btn name-cap"
        title={t('seat.title', { name })}
        onClick={() => seating.onName(playerId)}
      >
        {label}
      </button>
      <span className="seat-arrows">
        <button
          type="button"
          disabled={disabled || first}
          aria-label={t('seat.left', { name })}
          onClick={() => seating.onMove(playerId, -1)}
        >
          <Arrow to="left" />
        </button>
        {removable && (
          <button
            type="button"
            disabled={disabled}
            aria-label={t('setup.remove', { name })}
            onClick={() => seating.onRemove(playerId)}
          >
            ✕
          </button>
        )}
        <button
          type="button"
          disabled={disabled || last}
          aria-label={t('seat.right', { name })}
          onClick={() => seating.onMove(playerId, 1)}
        >
          <Arrow to="right" />
        </button>
      </span>
    </>
  )
}
