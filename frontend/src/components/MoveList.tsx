import { useId, useState } from 'react'
import type { GameActions } from '../game/actions'
import { moveText } from '../game/moves'
import { latestMove } from '../game/rules'
import type { GameView } from '../game/types'
import { useT } from '../i18n/I18n'
import { useExpiring } from './useGameDialog'
import { useEscape } from './useEscape'

interface Props {
  view: GameView
  actions: GameActions
  /** Also disables Anular, besides having nothing to undo or a command pending. */
  disabled?: boolean
}

/** The Anular button and its list of moves, which closes if the moves change meanwhile. */
export function MoveList({ view, actions, disabled = false }: Props) {
  const { t } = useT()
  // The newest move when the list was opened; it goes stale once that is no longer the newest.
  const { dialog, open, close } = useExpiring<{ latest: number }>(() => `${latestMove(view)}`)

  return (
    <>
      <button
        type="button"
        disabled={disabled || view.moves.length === 0 || actions.pending}
        onClick={() => open({ latest: latestMove(view) })}
      >
        {t('game.undo')}
      </button>
      {dialog !== null && (
        <MoveSheet
          view={view}
          latest={dialog.latest}
          pending={actions.pending}
          onUndo={(to) =>
            void actions
              .rewind(to, dialog.latest)
              .catch(() => undefined)
              .finally(() => close(dialog))
          }
          onClose={() => close(dialog)}
        />
      )}
    </>
  )
}

interface SheetProps {
  view: GameView
  /** The newest move listed. */
  latest: number
  pending: boolean
  onUndo(to: number): void
  onClose(): void
}

/** Bottom sheet with the moves, newest first; choosing one marks it and every move after it. */
function MoveSheet({ view, latest, pending, onUndo, onClose }: SheetProps) {
  const { t } = useT()
  const titleId = useId()
  // The oldest move to undo.
  const [to, setTo] = useState(latest)
  const newestFirst = [...view.moves].reverse()
  const count = newestFirst.filter((move) => move.number >= to).length

  useEscape(onClose)

  return (
    <div className="sheet-overlay" data-testid="sheet-overlay" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="sheet move-sheet"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet-grab" aria-hidden="true" />
        <h2 id={titleId} className="sheet-title">
          {t('undo.title')}
        </h2>
        <ul className="move-list">
          {newestFirst.map((move) => (
            <li key={move.number}>
              <button type="button" aria-pressed={move.number >= to} onClick={() => setTo(move.number)}>
                {moveText(t, view.players, move)}
              </button>
            </li>
          ))}
        </ul>
        <div className="sheet-actions">
          <button type="button" className="sheet-no" onClick={onClose}>
            {t('undo.no')}
          </button>
          <button type="button" className="sheet-mark" disabled={pending} onClick={() => onUndo(to)}>
            {count === 1 ? t('undo.yes') : t('undo.many', { n: count })}
          </button>
        </div>
      </div>
    </div>
  )
}
