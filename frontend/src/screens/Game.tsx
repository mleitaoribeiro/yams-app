import { useState, type CSSProperties } from 'react'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { ConnectionBanner } from '../components/ConnectionBanner'
import { ExtraYamsSheet } from '../components/ExtraYamsSheet'
import { ScoreEntrySheet } from '../components/ScoreEntrySheet'
import { lastActionText, ScoreGrid } from '../components/ScoreGrid'
import { Toast } from '../components/Toast'
import type { LiveStatus } from '../api/live'
import type { GameActions } from '../game/actions'
import { canExtraYams, emptyCategories } from '../game/rules'
import type { Category, GameView } from '../game/types'
import { useT } from '../i18n/I18n'

interface Props {
  view: GameView
  actions: GameActions
  me?: string
  code?: string
  live?: LiveStatus
  /** An already translated error message from the parent. */
  error?: string | null
  onDismissError?(): void
}

type Dialog = { kind: 'entry'; category: Category } | { kind: 'extra' } | { kind: 'undo' } | null

// Room for the header, last-action line and bottom bar around the grid.
const layoutStyle = { '--grid-offset': '13rem' } as CSSProperties

/** The game in progress: header, grid, bottom bar and the sheets opened from them. */
export function Game({ view, actions, me, code, live, error, onDismissError }: Props) {
  const { t } = useT()
  const [dialog, setDialog] = useState<Dialog>(null)
  const close = () => setDialog(null)

  const current = view.players.find((p) => p.id === view.currentPlayerId)
  const currentSheet = view.sheets.find((s) => s.playerId === view.currentPlayerId)
  const pill =
    current && current.id === me ? t('game.yourTurn') : t('game.turnOf', { name: current?.name ?? '' })
  const lastLine = lastActionText(t, view)

  // The sheet closes whether the command succeeded or not; failures reach the user via `error`.
  const run = (command: Promise<void>) => {
    command.catch(() => undefined).finally(close)
  }

  return (
    <main className="game" style={layoutStyle}>
      {live === 'down' && <ConnectionBanner />}
      <header className="game-head">
        <h1 className="game-title">{t('app.title')}</h1>
        {code && <span className="game-code">{code}</span>}
        <span className="turn-pill">{pill}</span>
      </header>
      <p className="last-line">{lastLine ?? ''}</p>
      {error && onDismissError && <Toast message={error} onDismiss={onDismissError} />}
      <ScoreGrid view={view} me={me} onPick={(category) => setDialog({ kind: 'entry', category })} />
      <div className="bottom-bar">
        <button
          type="button"
          disabled={!view.lastAction || actions.pending}
          onClick={() => setDialog({ kind: 'undo' })}
        >
          {t('game.undo')}
        </button>
        <button
          type="button"
          disabled={!currentSheet || !canExtraYams(currentSheet) || actions.pending}
          onClick={() => setDialog({ kind: 'extra' })}
        >
          {t('game.extraYams')}
        </button>
      </div>
      {dialog?.kind === 'entry' && current && (
        <ScoreEntrySheet
          playerName={current.name}
          category={dialog.category}
          pending={actions.pending}
          onSubmit={(points) => run(actions.score(dialog.category, points))}
          onClose={close}
        />
      )}
      {dialog?.kind === 'extra' && current && currentSheet && (
        <ExtraYamsSheet
          playerName={current.name}
          options={emptyCategories(currentSheet)}
          pending={actions.pending}
          onConfirm={(crossOut) => run(actions.extraYams(crossOut))}
          onClose={close}
        />
      )}
      {dialog?.kind === 'undo' && (
        <ConfirmDialog
          text={t('undo.confirm', { description: lastLine ?? '' })}
          yesLabel={t('undo.yes')}
          noLabel={t('undo.no')}
          disabled={actions.pending}
          onYes={() => run(actions.undo())}
          onNo={close}
        />
      )}
    </main>
  )
}
