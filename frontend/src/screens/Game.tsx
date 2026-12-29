import { useState, type CSSProperties } from 'react'
import type { LiveStatus } from '../api/live'
import { CancelGame } from '../components/CancelGame'
import { ConnectionBanner } from '../components/ConnectionBanner'
import { ExtraYamsSheet } from '../components/ExtraYamsSheet'
import { ScoreEntrySheet } from '../components/ScoreEntrySheet'
import { lastActionText, ScoreGrid } from '../components/ScoreGrid'
import { Toast } from '../components/Toast'
import { UndoControl } from '../components/UndoControl'
import type { GameActions } from '../game/actions'
import { canExtraYams, emptyCategories } from '../game/rules'
import type { Category, Entry, GameView } from '../game/types'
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
  /** Offline only: back to Home (the saved game stays). */
  onExit?(): void
  /** Online only: back to Home without leaving the game. */
  onLeave?(): void
  /** Host only: cancels the game for everyone (the screen asks first). */
  onCancel?(): void
}

type Dialog = { kind: 'entry'; category: Category } | { kind: 'extra' } | null

/** What an open dialog was opened for; if the game moves on, the dialog is stale and closes. */
interface Context {
  turn: string | null
}

// Room for the header, last-action line and bottom bar around the grid.
const layoutStyle = { '--grid-offset': '13rem' } as CSSProperties
// The host's "Cancelar jogo" row sits below the bottom bar.
const hostLayoutStyle = { '--grid-offset': '16rem' } as CSSProperties

/** The game in progress: header, grid, bottom bar and the sheets opened from them. */
export function Game({ view, actions, me, code, live, error, onDismissError, onExit, onLeave, onCancel }: Props) {
  const { t } = useT()
  const [opened, setOpened] = useState<{ dialog: Dialog; context: Context }>({
    dialog: null,
    context: { turn: null },
  })
  const now: Context = { turn: `${view.currentPlayerId}/${view.round}` }
  const stale = opened.dialog !== null && opened.context.turn !== now.turn
  const dialog = stale ? null : opened.dialog
  const open = (next: Dialog) => setOpened({ dialog: next, context: now })
  const close = () => setOpened((o) => ({ ...o, dialog: null }))

  // Drop the stale dialog from state too, so it cannot reappear if the same turn comes round again.
  if (stale) setOpened((o) => ({ ...o, dialog: null }))

  const current = view.players.find((p) => p.id === view.currentPlayerId)
  const currentSheet = view.sheets.find((s) => s.playerId === view.currentPlayerId)
  // Nobody is up once the game is finished: no pill, rather than "Vez de " with no name.
  const pill =
    current === undefined
      ? null
      : current.id === me
        ? t('game.yourTurn')
        : t('game.turnOf', { name: current.name })
  const lastLine = lastActionText(t, view)
  // What a score entered now names as seen: this player's turn in this round.
  const entry: Entry | null =
    current === undefined || view.round === null
      ? null
      : { playerId: current.id, catchUp: false, seen: view.round }

  // The sheet closes whether the command succeeded or not; failures reach the user via `error`.
  const run = (command: Promise<void>) => {
    command.catch(() => undefined).finally(close)
  }

  return (
    <main className="game" style={onCancel ? hostLayoutStyle : layoutStyle}>
      {live === 'down' && <ConnectionBanner />}
      <header className="game-head">
        {onExit && (
          <button type="button" className="game-exit" onClick={onExit}>
            {t('game.exit')}
          </button>
        )}
        {onLeave && (
          <button type="button" className="game-exit" onClick={onLeave}>
            {t('game.leave')}
          </button>
        )}
        <h1 className="game-title">{t('app.title')}</h1>
        {code && <span className="game-code">{code}</span>}
        {pill !== null && <span className="turn-pill">{pill}</span>}
      </header>
      <p className="last-line">{lastLine ?? ''}</p>
      {error && <Toast message={error} onDismiss={() => onDismissError?.()} />}
      <ScoreGrid view={view} me={me} onPick={(category) => open({ kind: 'entry', category })} />
      <div className="bottom-bar">
        <UndoControl view={view} actions={actions} />
        <button
          type="button"
          className="primary"
          disabled={!currentSheet || !canExtraYams(currentSheet) || actions.pending}
          onClick={() => open({ kind: 'extra' })}
        >
          {t('game.extraYams')}
        </button>
      </div>
      {onCancel && (
        <CancelGame className="game-cancel" disabled={actions.pending} onCancel={onCancel} />
      )}
      {dialog?.kind === 'entry' && current && entry && (
        <ScoreEntrySheet
          playerName={current.name}
          category={dialog.category}
          pending={actions.pending}
          onSubmit={(points) => run(actions.score(entry, dialog.category, points))}
          onClose={close}
        />
      )}
      {dialog?.kind === 'extra' && current && currentSheet && entry && (
        <ExtraYamsSheet
          playerName={current.name}
          options={emptyCategories(currentSheet)}
          pending={actions.pending}
          onConfirm={(crossOut) => run(actions.extraYams(entry, crossOut))}
          onClose={close}
        />
      )}
    </main>
  )
}
