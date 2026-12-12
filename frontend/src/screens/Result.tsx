import { ScoreGrid } from '../components/ScoreGrid'
import { UndoControl } from '../components/UndoControl'
import type { GameActions } from '../game/actions'
import type { GameResult, GameView } from '../game/types'
import { useT } from '../i18n/I18n'

interface Props {
  result: GameResult
  view: GameView
  actions: GameActions
  onNewGame(): void
}

/** The final ranking and the read-only grid; Anular stays available to fix the last box. */
export function Result({ result, view, actions, onNewGame }: Props) {
  const { t } = useT()
  const grid = { ...view, sheets: result.sheets, currentPlayerId: null }

  return (
    <main className="result">
      <h1 className="result-title">{t('result.title')}</h1>
      <ol className="ranking">
        {result.standings.map((s) => (
          <li key={s.playerId} className={s.place === 1 ? 'first' : ''}>
            <span className="place">{t('result.place', { place: s.place })}</span>
            <span className="rank-name">{s.name}</span>
            <span className="rank-total">{s.total}</span>
          </li>
        ))}
      </ol>
      <ScoreGrid view={grid} />
      <div className="bottom-bar">
        <UndoControl view={view} actions={actions} />
        <button type="button" className="new-game" onClick={onNewGame}>
          {t('result.new')}
        </button>
      </div>
    </main>
  )
}
