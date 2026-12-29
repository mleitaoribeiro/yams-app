import type { GameActions } from '../game/actions'
import { canExtraYams, correctionMode, emptyCategories } from '../game/rules'
import type { GameView } from '../game/types'
import { CorrectionSheet } from './CorrectionSheet'
import { ExtraYamsSheet } from './ExtraYamsSheet'
import { ScoreEntrySheet } from './ScoreEntrySheet'
import type { GameDialog } from './useGameDialog'

interface Props {
  dialog: GameDialog | null
  view: GameView
  actions: GameActions
  onClose(dialog: GameDialog): void
}

/** The bottom sheet for the open dialog, sending its command through `actions`. */
export function GameSheet({ dialog, view, actions, onClose }: Props) {
  if (dialog === null) return null
  const playerId = dialog.kind === 'correct' ? dialog.playerId : dialog.entry.playerId
  const player = view.players.find((p) => p.id === playerId)
  const sheet = view.sheets.find((s) => s.playerId === playerId)
  if (player === undefined || sheet === undefined) return null

  const close = () => onClose(dialog)
  // The sheet closes whether the command succeeded or not; failures reach the user via the screen's error.
  const run = (command: Promise<void>) => {
    command.catch(() => undefined).finally(close)
  }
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
