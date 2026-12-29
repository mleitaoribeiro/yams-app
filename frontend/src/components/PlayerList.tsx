import { useState } from 'react'
import { moveAfter, step } from '../game/seats'
import { useT } from '../i18n/I18n'
import { Arrow } from './Arrow'
import { SeatSheet } from './SeatSheet'

interface Props {
  players: { id: string; name: string; note?: string; removable: boolean }[]
  disabled: boolean
  onReorder(ids: string[]): void
  onRemove(id: string): void
}

/** The players before a game, in seat order: ↑ ↓ and ✕, and a name opens the list of places. */
export function PlayerList({ players, disabled, onReorder, onRemove }: Props) {
  const { t } = useT()
  const ids = players.map((p) => p.id)
  const order = JSON.stringify(ids)
  // Whose places are listed, and the order they were listed for.
  const [moving, setMoving] = useState<{ id: string; order: string } | null>(null)
  const stale = moving !== null && moving.order !== order
  if (stale) setMoving(null)

  return (
    <>
      <ol className="setup-list">
        {players.map(({ id, name, note, removable }, i) => (
          <li key={id} className="setup-row">
            <span className="setup-name">
              <button
                type="button"
                className="name-btn"
                title={t('seat.title', { name })}
                onClick={() => setMoving({ id, order })}
              >
                {name}
              </button>
              {note !== undefined && ` ${note}`}
            </span>
            <button
              type="button"
              className="icon-btn"
              disabled={disabled || i === 0}
              aria-label={t('setup.up', { name })}
              onClick={() => onReorder(step(ids, id, -1))}
            >
              <Arrow to="up" />
            </button>
            <button
              type="button"
              className="icon-btn"
              disabled={disabled || i === players.length - 1}
              aria-label={t('setup.down', { name })}
              onClick={() => onReorder(step(ids, id, 1))}
            >
              <Arrow to="down" />
            </button>
            {removable && (
              <button
                type="button"
                className="icon-btn"
                disabled={disabled}
                aria-label={t('setup.remove', { name })}
                onClick={() => onRemove(id)}
              >
                ✕
              </button>
            )}
          </li>
        ))}
      </ol>
      {moving !== null && !stale && (
        <SeatSheet
          players={players}
          moving={moving.id}
          pending={disabled}
          onMove={(after) => {
            onReorder(moveAfter(ids, moving.id, after))
            setMoving(null)
          }}
          onClose={() => setMoving(null)}
        />
      )}
    </>
  )
}
