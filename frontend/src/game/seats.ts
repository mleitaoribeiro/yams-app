import type { GameView } from './types'

/** `ids` with `id` in seat `seat`, the others keeping their order. */
function seated(ids: string[], id: string, seat: number): string[] {
  const others = ids.filter((other) => other !== id)
  return [...others.slice(0, seat), id, ...others.slice(seat)]
}

/** `id` one seat earlier or later; unchanged at either end. */
export function step(ids: string[], id: string, by: -1 | 1): string[] {
  const seat = ids.indexOf(id) + by
  return seat < 0 || seat >= ids.length ? ids : seated(ids, id, seat)
}

/** `id` in the seat after `after`, or in the first seat when `after` is null. */
export function moveAfter(ids: string[], id: string, after: string | null): string[] {
  if (after === id) return ids
  const others = ids.filter((other) => other !== id)
  return seated(ids, id, after === null ? 0 : others.indexOf(after) + 1)
}

/** Only a player without a phone, with no move in the history, and never the last one left. */
export function canRemove(view: Pick<GameView, 'players' | 'moves'>, playerId: string): boolean {
  const player = view.players.find((p) => p.id === playerId)
  return (
    player !== undefined &&
    !player.hasPhone &&
    view.players.length > 1 &&
    view.moves.every((m) => m.playerId !== playerId)
  )
}
