import { useState } from 'react'
import type { GameActions } from '../game/actions'
import type { GameView } from '../game/types'
import { useT } from '../i18n/I18n'
import { ConfirmDialog } from './ConfirmDialog'
import { lastActionText } from './ScoreGrid'

interface Props {
  view: GameView
  actions: GameActions
}

/** The Anular button and its confirm dialog; the dialog closes if the last action changes meanwhile. */
export function UndoControl({ view, actions }: Props) {
  const { t } = useT()
  // The last action the dialog was opened for; null while closed.
  const [openedFor, setOpenedFor] = useState<string | null>(null)
  const now = JSON.stringify(view.lastAction)
  const stale = openedFor !== null && openedFor !== now

  // Drop the stale dialog from state too, so it cannot reappear if the same action comes round again.
  if (stale) setOpenedFor(null)

  const close = () => setOpenedFor(null)
  const description = lastActionText(t, view) ?? ''

  return (
    <>
      <button
        type="button"
        disabled={!view.lastAction || actions.pending}
        onClick={() => setOpenedFor(now)}
      >
        {t('game.undo')}
      </button>
      {openedFor !== null && !stale && (
        <ConfirmDialog
          text={t('undo.confirm', { description })}
          yesLabel={t('undo.yes')}
          noLabel={t('undo.no')}
          disabled={actions.pending}
          onYes={() => actions.undo().catch(() => undefined).finally(close)}
          onNo={close}
        />
      )}
    </>
  )
}
