// The plan exports `lastActionText` beside the grid component, so the fast-refresh rule is off.
/* oxlint-disable react/only-export-components */
import { bonusState } from '../game/rules'
import { CATEGORIES, UPPER, type Category, type GameView, type SheetView } from '../game/types'
import { useT } from '../i18n/I18n'
import type { Messages } from '../i18n/pt'

type GridView = Pick<GameView, 'players' | 'sheets' | 'currentPlayerId' | 'lastAction'>
type Translate = (key: keyof Messages, params?: Record<string, string | number>) => string

interface Props {
  view: GridView
  me?: string
  onPick?(category: Category): void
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
export function ScoreGrid({ view, me, onPick }: Props) {
  const { t, categoryName } = useT()
  const dash = t('game.pending')
  const last = view.lastAction
  const lastKey = last ? (last.type === 'SCORED' ? last.category : last.crossOut) : null

  const sheetOf = (id: string) => view.sheets.find((s) => s.playerId === id)
  const colClass = (id: string) => (id === view.currentPlayerId ? 'turn' : '')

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
    </tr>
  )

  const boxRow = (category: Category) => (
    <tr key={category}>
      <th scope="row">{categoryName(category)}</th>
      {view.players.map((p) => {
        const value = sheetOf(p.id)?.boxes[category]
        const isTurn = p.id === view.currentPlayerId
        const classes = [
          colClass(p.id),
          value === 0 ? 'crossed' : '',
          lastKey === category && last?.playerId === p.id ? 'last' : '',
        ]
          .filter(Boolean)
          .join(' ')
        return (
          <td key={p.id} data-player={p.id} data-row={category} className={classes}>
            {value !== undefined ? (
              value
            ) : isTurn && onPick ? (
              <button
                type="button"
                className="add"
                aria-label={t('game.addLabel', { category: categoryName(category), name: p.name })}
                onClick={() => onPick(category)}
              >
                {t('game.add')}
              </button>
            ) : (
              <span className="empty">·</span>
            )}
          </td>
        )
      })}
    </tr>
  )

  return (
    <div className="grid-wrap">
      <table className="score-grid">
        <thead>
          <tr>
            <th scope="col" />
            {view.players.map((p) => (
              <th key={p.id} scope="col" className={colClass(p.id)} title={p.name}>
                <span className="name-cap">{p.id === me ? `${p.name} ${t('game.you')}` : p.name}</span>
              </th>
            ))}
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
