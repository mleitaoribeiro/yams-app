import { useState } from 'react'
import { AddPlayerForm } from '../components/AddPlayerForm'
import { CancelGame } from '../components/CancelGame'
import { PlayerList } from '../components/PlayerList'
import type { GameActions } from '../game/actions'
import { canRemove } from '../game/seats'
import type { GameView } from '../game/types'
import { useT } from '../i18n/I18n'
import { isLocalhost, shareLink } from '../session'

interface LobbyProps {
  view: GameView
  me: string
  onStart(): void
  /** Leaves the screen but not the game; absent when there is nothing to go back to. */
  onLeave?(): void
  /** Host only: cancels the game for everyone (the screen asks first). */
  onCancel?(): void
  /** Anyone may move, add and remove players; `pending` also holds back Começar and Cancelar. */
  actions: GameActions
  origin: string
  hostname: string
  share?: (data: ShareData) => Promise<void>
  copy?: (text: string) => boolean
}

/** Copies through a hidden textarea: `navigator.clipboard` is missing on plain-http LAN pages. */
function copyWithTextarea(text: string): boolean {
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.opacity = '0'
  document.body.appendChild(area)
  area.select()
  area.setSelectionRange(0, text.length) // plain select() is not enough on iOS
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    document.body.removeChild(area)
  }
}

function isAbort(e: unknown): boolean {
  return typeof e === 'object' && e !== null && 'name' in e && e.name === 'AbortError'
}

function defaultShare(): ((data: ShareData) => Promise<void>) | undefined {
  return typeof navigator.share === 'function' ? (data) => navigator.share(data) : undefined
}

/** The waiting room: the code and link to hand out, who has joined, and Começar for the host. */
export function Lobby({ view, me, onStart, onLeave, onCancel, actions, origin, hostname, share, copy }: LobbyProps) {
  const { t } = useT()
  const [copied, setCopied] = useState<boolean | null>(null)
  const link = shareLink(origin, view.joinCode)
  const isHost = view.hostId === me
  const { pending } = actions
  const ids = view.players.map((p) => p.id)
  const players = view.players.map((p) => {
    const notes = [p.id === view.hostId ? t('lobby.host') : '', p.hasPhone ? '' : t('player.noPhone')]
    const note = notes.filter(Boolean).join(' ')
    return { id: p.id, name: p.name, note: note || undefined, removable: canRemove(view, p.id) }
  })

  const onShare = async () => {
    const doShare = share ?? defaultShare()
    if (doShare !== undefined) {
      try {
        await doShare({ text: t('lobby.shareText', { code: view.joinCode }), url: link })
        return
      } catch (e) {
        // Cancelling the share sheet is the user's choice: do not copy behind their back.
        if (isAbort(e)) return
        // Any other failure (unsupported data, permission): fall back to copying.
      }
    }
    setCopied((copy ?? copyWithTextarea)(link))
  }

  return (
    <main className="screen">
      <h1 className="title">{t('app.title')}</h1>
      <section className="paper-card lobby">
        <p className="hint">{t('lobby.code')}</p>
        <p className="join-code">{view.joinCode}</p>
        <p className="hint">{t('lobby.link')}</p>
        <p className="share-link">{link}</p>
        <button type="button" className="btn secondary" onClick={() => void onShare()}>
          {t('lobby.share')}
        </button>
        <p role="status" className="hint">
          {copied === null ? '' : copied ? t('lobby.copied') : t('lobby.copyFailed')}
        </p>
        {isLocalhost(hostname) && <p className="hint">{t('lobby.localhost')}</p>}
        <h2 className="section-title">{t('lobby.players')}</h2>
        <PlayerList
          players={players}
          disabled={pending}
          onReorder={(next) => void actions.reorder(next, ids).catch(() => undefined)}
          onRemove={(id) => void actions.removePlayer(id).catch(() => undefined)}
        />
        <AddPlayerForm
          taken={view.players.map((p) => p.name)}
          pending={pending}
          onAdd={(name) => void actions.addPlayer(name).catch(() => undefined)}
        >
          <button type="submit" className="btn secondary" disabled={pending}>
            {t('player.add')}
          </button>
        </AddPlayerForm>
        {isHost ? (
          <button type="button" className="btn primary" disabled={pending} onClick={onStart}>
            {t('lobby.start')}
          </button>
        ) : (
          <p className="hint">{t('lobby.waiting')}</p>
        )}
        {onCancel && <CancelGame className="btn danger" disabled={pending} onCancel={onCancel} />}
        {onLeave && (
          <button type="button" className="btn secondary" onClick={onLeave}>
            {t('game.leave')}
          </button>
        )}
      </section>
    </main>
  )
}
