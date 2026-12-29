import { useCallback, useEffect, useRef, useState } from 'react'
import { ConnectionBanner } from './components/ConnectionBanner'
import { ConfirmDialog } from './components/ConfirmDialog'
import { Toast } from './components/Toast'
import { useT } from './i18n/I18n'
import { errorKey } from './i18n/errors'
import { useOfflineGame } from './offline/useOfflineGame'
import { useOnlineGame } from './online/useOnlineGame'
import { Game } from './screens/Game'
import { Home } from './screens/Home'
import { Lobby } from './screens/Lobby'
import { OfflineSetup } from './screens/OfflineSetup'
import { Result } from './screens/Result'
import { codeFromUrl } from './session'
import { CATEGORIES, type Category } from './game/types'
import type { OnlineState } from './online/onlineReducer'

/** Follows the browser's online/offline events so Home can disable the online buttons. */
function useIsOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [])
  return online
}

function isCategory(value: unknown): value is Category {
  return CATEGORIES.some((c) => c === value)
}

/** Picks the screen from the online game state: Home, Lobby, Game or Result. */
export default function App() {
  const { t, categoryName } = useT()
  const game = useOnlineGame()
  const offline = useOfflineGame()
  // Home always comes first, so a saved offline game can be continued or abandoned from there.
  const [offlineScreen, setOfflineScreen] = useState<'setup' | 'play' | null>(null)
  const [confirmNewOffline, setConfirmNewOffline] = useState(false)
  const online = useIsOnline()
  const { state } = game
  // Read once: the link's code only pre-fills the first join form; the address bar is left alone.
  // It is forgotten once a game is joined or created, so a later "Novo jogo" starts with an empty form.
  const [initialCode, setInitialCode] = useState(() => codeFromUrl(window.location.search))
  const entering = useRef(false)
  // A share link only overrides the stored game that was open when the page loaded.
  const [loadedGameId] = useState(() => game.state.session?.gameId)
  // Whether Home's notice (game gone, game cancelled) was closed; a new create/join shows notices again.
  const [noticeDismissed, setNoticeDismissed] = useState(false)
  const joinedGameId = state.session?.gameId
  const joinedCode = state.view?.joinCode
  // Adjusting state while rendering is the supported way to derive it from other state.
  if (initialCode !== null && joinedGameId !== undefined) {
    const resumed = state.session?.left !== true && state.session?.joinCode === initialCode
    if (joinedGameId !== loadedGameId || joinedCode === initialCode || resumed) setInitialCode(null)
  }

  // A share link for the game this player left is a way back in, not a join form.
  const resumeGame = game.resume
  const leftCode = state.session?.left === true ? state.session.joinCode : undefined
  useEffect(() => {
    if (leftCode !== undefined && leftCode === initialCode) {
      resumeGame()
    }
  }, [leftCode, initialCode, resumeGame])

  const translate = useCallback(
    (error: NonNullable<OnlineState['error']>): string => {
      const { params } = error
      if (params !== undefined && isCategory(params.category)) {
        return t(error.key, { ...params, category: categoryName(params.category) })
      }
      return t(error.key, params)
    },
    [t, categoryName],
  )

  // Ignore a second tap while the first create/join request is still in flight.
  const enter = async (call: () => Promise<void>) => {
    if (entering.current) return
    entering.current = true
    setNoticeDismissed(false)
    try {
      await call()
    } finally {
      entering.current = false
    }
  }

  if (offlineScreen === 'setup') {
    return (
      <OfflineSetup
        onStart={(names) => {
          const failed = offline.start(names)
          if (failed === null) setOfflineScreen('play')
          return failed
        }}
        onBack={() => setOfflineScreen(null)}
      />
    )
  }
  if (offlineScreen === 'play' && offline.view !== null) {
    const offlineError =
      offline.error === null
        ? null
        : t(errorKey(offline.error), {
            category: offline.errorCategory === null ? '' : categoryName(offline.errorCategory),
          })
    const newGame = () => {
      offline.clear()
      setOfflineScreen(null)
    }
    if (offline.view.status === 'FINISHED' && offline.result !== null) {
      return (
        <>
          {offlineError !== null && <Toast message={offlineError} onDismiss={offline.dismissError} />}
          <Result result={offline.result} view={offline.view} actions={offline.actions} onNewGame={newGame} />
        </>
      )
    }
    // No `me` and no code: everyone plays on this phone, so the pill always reads "Vez de <name>".
    return (
      <Game
        view={offline.view}
        actions={offline.actions}
        onePhone
        error={offlineError}
        onDismissError={offline.dismissError}
        onExit={() => setOfflineScreen(null)}
      />
    )
  }

  const errorText = state.error === null ? null : translate(state.error)
  const { view, session } = state

  const hasLeft = session?.left === true
  if (session !== null && view === null && !hasLeft) {
    return (
      <>
        {state.live === 'down' && <ConnectionBanner />}
        {errorText !== null && <Toast message={errorText} onDismiss={game.dismissError} />}
        <main className="screen" aria-busy="true">
          <h1 className="title">{t('app.title')}</h1>
          <p className="hint">{t('app.loading')}</p>
          <button type="button" className="btn secondary" onClick={game.exit}>
            {t('app.leave')}
          </button>
          <button
            type="button"
            className="btn secondary"
            onClick={() => setOfflineScreen(offline.saved ? 'play' : 'setup')}
          >
            {offline.saved ? t('home.continueOffline') : t('home.offline')}
          </button>
        </main>
      </>
    )
  }

  // The stored game stays until a new one is created or joined (the session is replaced then).
  const otherGameLink =
    session !== null && view !== null && initialCode !== null && session.gameId === loadedGameId
      ? initialCode !== view.joinCode
      : false

  if (session === null || view === null || otherGameLink || hasLeft) {
    const notice = state.gone
      ? t('home.gameGone')
      : state.cancelled === null
        ? null
        : t(state.cancelled === 'own' ? 'home.cancelledByYou' : 'home.cancelledByHost')
    const message = notice !== null && !noticeDismissed ? notice : (errorText ?? undefined)
    return (
      <>
        {confirmNewOffline && (
          <ConfirmDialog
            text={t('home.newOffline.confirm')}
            yesLabel={t('home.newOffline.yes')}
            noLabel={t('undo.no')}
            onYes={() => {
              offline.clear()
              setConfirmNewOffline(false)
              setOfflineScreen('setup')
            }}
            onNo={() => setConfirmNewOffline(false)}
          />
        )}
        <Home
          online={online}
          initialCode={initialCode}
          resumeCode={hasLeft ? session.joinCode : undefined}
          onResume={hasLeft ? game.resume : undefined}
          offlineSaved={offline.saved}
          onOffline={() => setOfflineScreen(offline.saved ? 'play' : 'setup')}
          onNewOffline={() => setConfirmNewOffline(true)}
          message={message}
          onDismissMessage={() => {
            setNoticeDismissed(true)
            game.dismissError()
          }}
          onCreate={(name) => void enter(() => game.create(name))}
          onJoin={(code, name) => void enter(() => game.join(code, name))}
        />
      </>
    )
  }

  const me = session.playerId
  // A finished game cannot be cancelled; its view can still show while the result loads.
  const canCancel = view.hostId === me && view.status !== 'FINISHED'
  if (view.status === 'LOBBY') {
    return (
      <>
        {errorText !== null && <Toast message={errorText} onDismiss={game.dismissError} />}
        <Lobby
          view={view}
          me={me}
          actions={game.actions}
          onStart={() => void game.start()}
          onLeave={game.exit}
          onCancel={canCancel ? () => void game.cancel() : undefined}
          origin={window.location.origin}
          hostname={window.location.hostname}
        />
      </>
    )
  }
  if (view.status === 'FINISHED' && state.result !== null) {
    return (
      <>
        {errorText !== null && <Toast message={errorText} onDismiss={game.dismissError} />}
        <Result result={state.result} view={view} actions={game.actions} onNewGame={game.leave} />
      </>
    )
  }
  // FINISHED without a result yet: keep the grid until getResult succeeds (the hook asks again on reconnect and on each new view).
  return (
    <Game
      view={view}
      actions={game.actions}
      me={me}
      code={view.joinCode}
      live={state.live}
      onLeave={game.exit}
      onCancel={canCancel ? () => void game.cancel() : undefined}
      error={errorText}
      onDismissError={game.dismissError}
    />
  )
}
