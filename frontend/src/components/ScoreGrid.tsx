// The plan exports `lastActionText` beside the grid component, so the fast-refresh rule is off.
/* oxlint-disable react/only-export-components */
import { useId } from 'react'
import { bonusState } from '../game/rules'
import { canRemove } from '../game/seats'
import { CATEGORIES, UPPER, type Category, type GameView, type Player, type SheetView } from '../game/types'
import { useT } from '../i18n/I18n'
import type { Messages } from '../i18n/pt'
import { SeatHead, type Seating } from './SeatHead'

type GridView = Pick<GameView, 'players' | 'sheets' | 'currentPlayerId' | 'lastAction' | 'moves'>
type Translate = (key: keyof Messages, params?: Record<string, string | number>) => string

interface Props {
  view: GridView
  me?: string
  /** Makes a plus of the empty boxes of the current player and of anyone who owes boxes. */
  onPick?(playerId: string, category: Category): void
  /** Makes the filled boxes tappable. */
  onCorrect?(playerId: string, category: Category): void
  /** Puts arrows and ✕ under the names, and a ＋ column after them. */
  seating?: Seating
}

/** The line shown under the header describing the last action, or null when there is none. */
export function lastActionText(t: Translate, view: GridView): string | null {
  const last = view.lastAction
  if (!last) return null
  const nameOf = (id: string) => view.players.find((p) => p.id === id)?.name ?? id
  const player = nameOf(last.playerId)
  const category = (c: Category) => t(`box.${c}`)
  const by = last.enteredBy === last.playerId ? '' : t('last.by', { by: nameOf(last.enteredBy) })
  if (last.type === 'EXTRA_YAMS') {
    return t('last.extraYams', { player, category: category(last.crossOut) }) + by
  }
  const key = last.points === 0 ? 'last.crossed' : 'last.scored'
  return t(key, { player, category: category(last.category), points: last.points }) + by
}

function bonusText(sheet: SheetView, dash: string): string {
  const state = bonusState(sheet)
  if (state === 'reached') return String(sheet.bonus)
  return state === 'missed' ? '0' : dash
}

/** The paper score sheet: one column per player, boxes as rows. */
export function ScoreGrid({ view, me, onPick, onCorrect, seating }: Props) {
  const { t, categoryName } = useT()
  const dash = t('game.pending')
  const gridId = useId()
  const last = view.lastAction
  const lastKey = last ? (last.type === 'SCORED' ? last.category : last.crossOut) : null

  const sheetOf = (id: string) => view.sheets.find((s) => s.playerId === id)
  const colClass = (id: string) => (id === view.currentPlayerId ? 'turn' : '')

  // Keeps the borders of every row going under the ＋.
  const addCell = seating && <td className="seat-add" />

  const sumRow = (key: string, label: string, text: (s: SheetView) => string) => (
    <tr className="sum" key={key}>
      <th scope="row">{label}</th>
      {view.players.map((p) => {
        const sheet = sheetOf(p.id)
        return (
          <td key={p.id} data-player={p.id} data-row={key} className={colClass(p.id)}>
            {sheet ? text(sheet) : dash}
          </td>
        )
      })}
      {addCell}
    </tr>
  )

  const boxContent = (player: Player, category: Category) => {
    const sheet = sheetOf(player.id)
    const value = sheet?.boxes[category]
    const names = { category: categoryName(category), name: player.name }
    if (value !== undefined) {
      if (!onCorrect) return value
      // The label names the action and hides the content, so the score is read as the description.
      const valueId = `${gridId}-${player.id}-${category}`
      return (
        <button
          type="button"
          className="filled"
          aria-label={t('game.correctLabel', names)}
          aria-describedby={valueId}
          onClick={() => onCorrect(player.id, category)}
        >
          <span id={valueId}>{value}</span>
        </button>
      )
    }
    const mayScore = player.id === view.currentPlayerId || (sheet?.owed ?? 0) > 0
    if (!mayScore || !onPick) return <span className="empty">·</span>
    return (
      <button
        type="button"
        className="add"
        aria-label={t('game.addLabel', names)}
        onClick={() => onPick(player.id, category)}
      >
        {t('game.add')}
      </button>
    )
  }

  const boxRow = (category: Category) => (
    <tr key={category}>
      <th scope="row">{categoryName(category)}</th>
      {view.players.map((p) => {
        const classes = [
          colClass(p.id),
          sheetOf(p.id)?.boxes[category] === 0 ? 'crossed' : '',
          lastKey === category && last?.playerId === p.id ? 'last' : '',
        ]
          .filter(Boolean)
          .join(' ')
        return (
          <td key={p.id} data-player={p.id} data-row={category} className={classes}>
            {boxContent(p, category)}
          </td>
        )
      })}
      {addCell}
    </tr>
  )

  const owedNote = (id: string) => {
    const owed = sheetOf(id)?.owed ?? 0
    if (owed === 0) return null
    return <span id={`${gridId}-${id}-owed`} className="owed">{t(owed === 1 ? 'game.owedOne' : 'game.owedMany', { n: owed })}</span>
  }

  return (
    <div className="grid-wrap">
      <table className="score-grid">
        <thead>
          <tr>
            <th scope="col" />
            {view.players.map((p, i) => {
              const label = p.id === me ? `${p.name} ${t('game.you')}` : p.name
              return (
                // Named after the player alone, or the buttons would be read with every score.
                <th
                  key={p.id}
                  scope="col"
                  className={colClass(p.id)}
                  title={p.name}
                  aria-label={label}
                  aria-describedby={sheetOf(p.id)?.owed ? `${gridId}-${p.id}-owed` : undefined}
                >
                  {seating ? (
                    <SeatHead
                      playerId={p.id}
                      name={p.name}
                      label={label}
                      first={i === 0}
                      last={i === view.players.length - 1}
                      removable={canRemove(view, p.id)}
                      seating={seating}
                    />
                  ) : (
                    <span className="name-cap">{label}</span>
                  )}
                  {owedNote(p.id)}
                </th>
              )
            })}
            {seating && (
              <th scope="col" className="seat-add">
                <button
                  type="button"
                  className="add"
                  disabled={seating.disabled}
                  aria-label={t('player.add')}
                  onClick={seating.onAdd}
                >
                  {t('game.add')}
                </button>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {UPPER.map(boxRow)}
          {sumRow('upperSum', t('box.upperSum'), (s) => String(s.upperTotal))}
          {sumRow('bonus', t('box.bonus'), (s) => bonusText(s, dash))}
          {CATEGORIES.filter((c) => !UPPER.includes(c)).map(boxRow)}
          {sumRow('extraYams', t('box.EXTRA_YAMS'), (s) => (s.extraYams ? '50' : dash))}
          {sumRow('total', t('box.total'), (s) => String(s.total))}
        </tbody>
      </table>
    </div>
  )
}
