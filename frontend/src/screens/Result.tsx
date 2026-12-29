import { GameSheet } from '../components/GameSheet'
import { ScoreGrid } from '../components/ScoreGrid'
import { UndoControl } from '../components/UndoControl'
import { correctDialog, useGameDialog } from '../components/useGameDialog'
import type { GameActions } from '../game/actions'
import type { GameResult, GameView } from '../game/types'
import { useT } from '../i18n/I18n'

interface Props {
  result: GameResult
  view: GameView
  actions: GameActions
  onNewGame(): void
}

/**
 * The final ranking and sheet. Boxes can still be corrected, so the sheet is drawn from the live game: the
 * fetched ranking may lag behind it.
 */
export function Result({ result, view, actions, onNewGame }: Props) {
  const { t } = useT()
  const { dialog, open, close } = useGameDialog(view)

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
      <ScoreGrid view={view} onCorrect={(playerId, category) => open(correctDialog(view, playerId, category))} />
      <div className="bottom-bar">
        <UndoControl view={view} actions={actions} />
        <button type="button" className="new-game" onClick={onNewGame}>
          {t('result.new')}
        </button>
      </div>
      <GameSheet dialog={dialog} view={view} actions={actions} onClose={close} />
    </main>
  )
}
