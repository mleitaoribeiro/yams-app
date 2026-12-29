import type { Messages } from '../i18n/pt'
import type { Move, Player } from './types'

export type Translate = (key: keyof Messages, params?: Record<string, string | number>) => string

/** A move in words, as on the line under the header and in the Anular list. */
export function moveText(t: Translate, players: Player[], move: Move): string {
  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? id
  const by = move.enteredBy === move.playerId ? '' : t('last.by', { by: nameOf(move.enteredBy) })
  return actionText(t, nameOf(move.playerId), t(`box.${move.category}`), move) + by
}

function actionText(t: Translate, player: string, category: string, move: Move): string {
  switch (move.type) {
    case 'SCORED':
      return t(move.points === 0 ? 'last.crossed' : 'last.scored', { player, category, points: move.points })
    case 'EXTRA_YAMS':
      return t('last.extraYams', { player, category })
    case 'CORRECTED': {
      const { before, points } = move
      return points === undefined
        ? t('last.deleted', { player, category, before })
        : t('last.corrected', { player, category, before, points })
    }
  }
}
