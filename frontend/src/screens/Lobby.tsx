import { useState } from 'react'
import type { GameView } from '../game/types'
import { useT } from '../i18n/I18n'
import { isLocalhost, shareLink } from '../session'

interface LobbyProps {
  view: GameView
  me: string
  onStart(): void
  pending: boolean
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
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    document.body.removeChild(area)
  }
}

function defaultShare(): ((data: ShareData) => Promise<void>) | undefined {
  return typeof navigator.share === 'function' ? (data) => navigator.share(data) : undefined
}

/** The waiting room: the code and link to hand out, who has joined, and Começar for the host. */
export function Lobby({ view, me, onStart, pending, origin, hostname, share, copy }: LobbyProps) {
  const { t } = useT()
  const [copied, setCopied] = useState(false)
  const link = shareLink(origin, view.joinCode)
  const isHost = view.hostId === me

  const onShare = async () => {
    const doShare = share ?? defaultShare()
    if (doShare !== undefined) {
      try {
        await doShare({ text: t('lobby.shareText', { code: view.joinCode }), url: link })
        return
      } catch {
        // Cancelled or refused by the browser: fall back to copying.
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
          {copied ? t('lobby.copied') : ''}
        </p>
        {isLocalhost(hostname) && <p className="hint">{t('lobby.localhost')}</p>}
        <h2 className="section-title">{t('lobby.players')}</h2>
        <ul className="player-list">
          {view.players.map((p) => (
            <li key={p.id}>
              {p.name}
              {p.id === view.hostId ? ` ${t('lobby.host')}` : ''}
            </li>
          ))}
        </ul>
        {isHost ? (
          <button type="button" className="btn primary" disabled={pending} onClick={onStart}>
            {t('lobby.start')}
          </button>
        ) : (
          <p className="hint">{t('lobby.waiting')}</p>
        )}
      </section>
    </main>
  )
}
