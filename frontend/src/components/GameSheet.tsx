import type { GameActions } from '../game/actions'
import { canExtraYams, correctionMode, emptyCategories } from '../game/rules'
import { moveAfter } from '../game/seats'
import type { GameView } from '../game/types'
import { useT } from '../i18n/I18n'
import { AddPlayerSheet } from './AddPlayerSheet'
import { ConfirmDialog } from './ConfirmDialog'
import { CorrectionSheet } from './CorrectionSheet'
import { ExtraYamsSheet } from './ExtraYamsSheet'
import { ScoreEntrySheet } from './ScoreEntrySheet'
import { SeatSheet } from './SeatSheet'
import type { BoxDialog, GameDialog, TableDialog } from './useGameDialog'

interface Props {
  dialog: GameDialog | null
  view: GameView
  actions: GameActions
  /** Titles the sheet that adds a player; not needed where nobody can be added. */
  addLabel?: string
  onClose(dialog: GameDialog): void
}

type SheetProps<D> = Omit<Props, 'dialog'> & { dialog: D }

/** The sheet closes whether the command succeeded or not; failures reach the user via the screen's error. */
function closing(command: Promise<void>, close: () => void) {
  command.catch(() => undefined).finally(close)
}

/** The bottom sheet for the open dialog, sending its command through `actions`. */
export function GameSheet({ dialog, ...rest }: Props) {
  if (dialog === null) return null
  switch (dialog.kind) {
    case 'seat':
    case 'remove':
    case 'add':
      return <TableSheet {...rest} dialog={dialog} />
    case 'entry':
    case 'extra':
    case 'correct':
      return <BoxSheet {...rest} dialog={dialog} />
  }
}

function TableSheet({ dialog, view, actions, addLabel, onClose }: SheetProps<TableDialog>) {
  const { t } = useT()
  const close = () => onClose(dialog)
  switch (dialog.kind) {
    case 'seat': {
      const ids = view.players.map((p) => p.id)
      return (
        <SeatSheet
          players={view.players}
          moving={dialog.playerId}
          pending={actions.pending}
          onMove={(after) => closing(actions.reorder(moveAfter(ids, dialog.playerId, after), ids), close)}
          onClose={close}
        />
      )
    }
    case 'remove': {
      const name = view.players.find((p) => p.id === dialog.playerId)?.name ?? ''
      return (
        <ConfirmDialog
          text={t('player.removeConfirm', { name })}
          yesLabel={t('setup.remove', { name })}
          noLabel={t('entry.cancel')}
          disabled={actions.pending}
          danger
          onYes={() => closing(actions.removePlayer(dialog.playerId), close)}
          onNo={close}
        />
      )
    }
    case 'add':
      // Not closed by the reply: a refused name stays in the sheet.
      return (
        <AddPlayerSheet
          title={addLabel ?? t('player.add')}
          taken={view.players.map((p) => p.name)}
          pending={actions.pending}
          onAdd={(name) => void actions.addPlayer(name).catch(() => undefined)}
          onClose={close}
        />
      )
  }
}

function BoxSheet({ dialog, view, actions, onClose }: SheetProps<BoxDialog>) {
  const playerId = dialog.kind === 'correct' ? dialog.playerId : dialog.entry.playerId
  const player = view.players.find((p) => p.id === playerId)
  const sheet = view.sheets.find((s) => s.playerId === playerId)
  if (player === undefined || sheet === undefined) return null

  const close = () => onClose(dialog)
  const run = (command: Promise<void>) => closing(command, close)
  const common = { playerName: player.name, pending: actions.pending, onClose: close }

  switch (dialog.kind) {
    case 'entry': {
      const { entry, category } = dialog
      // Only a catch-up: the current player has the button below the grid.
      const extra = entry.catchUp && canExtraYams(sheet)
      return (
        <ScoreEntrySheet
          {...common}
          category={category}
          onSubmit={(points) => run(actions.score(entry, category, points))}
          onExtraYams={extra ? () => run(actions.extraYams(entry, category)) : undefined}
        />
      )
    }
    case 'extra':
      return (
        <ExtraYamsSheet
          {...common}
          options={emptyCategories(sheet)}
          onConfirm={(crossOut) => run(actions.extraYams(dialog.entry, crossOut))}
        />
      )
    case 'correct': {
      const { category, seen } = dialog
      return (
        <CorrectionSheet
          {...common}
          category={category}
          seen={seen}
          mode={correctionMode(sheet, category)}
          onSave={(points) => run(actions.correct(playerId, category, seen, points))}
          onDelete={() => run(actions.correct(playerId, category, seen, null))}
        />
      )
    }
  }
}
