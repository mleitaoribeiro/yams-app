import type { CSSProperties } from 'react'
import type { LiveStatus } from '../api/live'
import { CancelGame } from '../components/CancelGame'
import { ConnectionBanner } from '../components/ConnectionBanner'
import { GameSheet } from '../components/GameSheet'
import { MoveList } from '../components/MoveList'
import { ScoreGrid } from '../components/ScoreGrid'
import type { Seating } from '../components/SeatHead'
import { Toast } from '../components/Toast'
import { correctDialog, entryDialog, extraDialog, useGameDialog } from '../components/useGameDialog'
import { useWakeLock } from '../components/useWakeLock'
import type { GameActions } from '../game/actions'
import { moveText } from '../game/moves'
import { canExtraYams } from '../game/rules'
import { step } from '../game/seats'
import type { GameView } from '../game/types'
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
  /** Offline only: everyone plays on this phone, so adding a player does not mention phones. */
  onePhone?: boolean
  /** Offline only: back to Home (the saved game stays). */
  onExit?(): void
  /** Online only: back to Home without leaving the game. */
  onLeave?(): void
  /** Host only: cancels the game for everyone (the screen asks first). */
  onCancel?(): void
}

// Room for the header, last-move line and bottom bar around the grid.
const layoutStyle = { '--grid-offset': '13rem' } as CSSProperties
// The host's "Cancelar jogo" row sits below the bottom bar.
const hostLayoutStyle = { '--grid-offset': '16rem' } as CSSProperties

/** The game in progress: header, grid, bottom bar and the sheets opened from them. */
export function Game(props: Props) {
  const { view, actions, me, code, live, error, onePhone = false, onDismissError, onExit, onLeave, onCancel } = props
  const { t } = useT()
  const { dialog, open, close } = useGameDialog(view)
  useWakeLock(view.status === 'IN_PROGRESS')

  const current = view.players.find((p) => p.id === view.currentPlayerId)
  const currentSheet = view.sheets.find((s) => s.playerId === view.currentPlayerId)
  // Nobody is up once the game is finished: no pill, rather than "Vez de " with no name.
  const pill =
    current === undefined
      ? null
      : current.id === me
        ? t('game.yourTurn')
        : t('game.turnOf', { name: current.name })
  const last = view.moves.at(-1)

  const ids = view.players.map((p) => p.id)
  const addLabel = t(onePhone ? 'player.addOffline' : 'player.add')
  const seating: Seating = {
    disabled: actions.pending,
    onMove: (playerId, by) => void actions.reorder(step(ids, playerId, by), ids).catch(() => undefined),
    onName: (playerId) => open({ kind: 'seat', playerId }),
    onRemove: (playerId) => open({ kind: 'remove', playerId }),
    onAdd: () => open({ kind: 'add' }),
    addLabel,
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
      <p className="last-line">{last ? moveText(t, view.players, last) : ''}</p>
      {error && <Toast message={error} onDismiss={() => onDismissError?.()} />}
      <ScoreGrid
        view={view}
        me={me}
        onPick={(playerId, category) => open(entryDialog(view, playerId, category))}
        onCorrect={(playerId, category) => open(correctDialog(view, playerId, category))}
        seating={view.status === 'IN_PROGRESS' ? seating : undefined}
      />
      <div className="bottom-bar">
        <MoveList view={view} actions={actions} />
        <button
          type="button"
          className="primary"
          disabled={!currentSheet || !canExtraYams(currentSheet) || actions.pending}
          onClick={() => open(extraDialog(view))}
        >
          {t('game.extraYams')}
        </button>
      </div>
      {onCancel && (
        <CancelGame className="game-cancel" disabled={actions.pending} onCancel={onCancel} />
      )}
      <GameSheet dialog={dialog} view={view} actions={actions} addLabel={addLabel} onClose={close} />
    </main>
  )
}
