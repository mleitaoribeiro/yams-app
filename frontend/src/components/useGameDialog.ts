import { useState } from 'react'
import { canExtraYams } from '../game/rules'
import { canRemove } from '../game/seats'
import type { Category, Entry, GameView, SheetView } from '../game/types'

/** A sheet about one box or one turn. */
export type BoxDialog =
  | { kind: 'entry'; entry: Entry; category: Category }
  | { kind: 'extra'; entry: Entry }
  | { kind: 'correct'; playerId: string; category: Category; seen: number }

/** A sheet about who is at the table. */
export type TableDialog = { kind: 'seat'; playerId: string } | { kind: 'remove'; playerId: string } | { kind: 'add' }

/** An open sheet, holding what the screen showed when it was opened: that is what gets sent. */
export type GameDialog = BoxDialog | TableDialog

const sheetOf = (view: GameView, playerId: string): SheetView | undefined =>
  view.sheets.find((s) => s.playerId === playerId)

/** A turn score for the current player, a catch-up for anyone else who owes boxes, else null. */
function entryFor(view: GameView, playerId: string): Entry | null {
  if (playerId === view.currentPlayerId && view.round !== null) {
    return { playerId, catchUp: false, seen: view.round }
  }
  const owed = sheetOf(view, playerId)?.owed ?? 0
  return owed > 0 ? { playerId, catchUp: true, seen: owed } : null
}

export function entryDialog(view: GameView, playerId: string, category: Category): GameDialog | null {
  const entry = entryFor(view, playerId)
  return entry === null ? null : { kind: 'entry', entry, category }
}

/** The extra Yams of the current player's turn. */
export function extraDialog(view: GameView): GameDialog | null {
  const entry = entryFor(view, view.currentPlayerId ?? '')
  return entry === null ? null : { kind: 'extra', entry }
}

export function correctDialog(view: GameView, playerId: string, category: Category): GameDialog | null {
  const seen = sheetOf(view, playerId)?.boxes[category]
  return seen === undefined ? null : { kind: 'correct', playerId, category, seen }
}

/** Everything a dialog was opened for, as it stands in `view`; a different key means it is out of date. */
function keyOf(view: GameView, dialog: GameDialog): string {
  switch (dialog.kind) {
    case 'seat':
      return view.players.map((p) => p.id).join()
    case 'remove':
      return `${canRemove(view, dialog.playerId)}`
    case 'add':
      // The sheet closes itself once the player is in; here, only when nobody can be added any more.
      return `${view.status === 'FINISHED'}`
    case 'entry':
    case 'extra':
    case 'correct':
      return boxKey(view, dialog)
  }
}

function boxKey(view: GameView, dialog: BoxDialog): string {
  const playerId = dialog.kind === 'correct' ? dialog.playerId : dialog.entry.playerId
  const sheet = sheetOf(view, playerId)
  if (sheet === undefined) return 'gone'
  if (dialog.kind === 'correct') return `${sheet.boxes[dialog.category]}`
  const awaited = dialog.entry.catchUp ? `${sheet.owed}` : `${view.currentPlayerId}/${view.round}`
  const target = dialog.kind === 'entry' ? sheet.boxes[dialog.category] : canExtraYams(sheet)
  return `${awaited}/${target}`
}

/** An open sheet, which closes by itself once `keyOf` what it holds is no longer what it was when opened. */
export function useExpiring<D>(keyOf: (dialog: D) => string) {
  const [opened, setOpened] = useState<{ dialog: D; key: string } | null>(null)
  const stale = opened !== null && keyOf(opened.dialog) !== opened.key

  // Drop the stale dialog from state too, so it cannot reappear if the old state comes round again.
  if (stale) setOpened(null)

  return {
    dialog: opened === null || stale ? null : opened.dialog,
    open: (dialog: D | null) => setOpened(dialog === null ? null : { dialog, key: keyOf(dialog) }),
    /** Closes `dialog` only: a late reply to its command must not close a sheet opened since. */
    close: (dialog: D) => setOpened((o) => (o?.dialog === dialog ? null : o)),
  }
}

/** The open sheet of a score screen; it closes by itself once what it was opened for changes. */
export function useGameDialog(view: GameView) {
  return useExpiring<GameDialog>((dialog) => keyOf(view, dialog))
}
