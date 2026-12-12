import { useCallback, useEffect, useRef, useState } from 'react'
import { Toast } from './components/Toast'
import { useT } from './i18n/I18n'
import { useOnlineGame } from './online/useOnlineGame'
import { Game } from './screens/Game'
import { Home } from './screens/Home'
import { Lobby } from './screens/Lobby'
import { Result } from './screens/Result'
import { codeFromUrl } from './session'
import type { Category } from './game/types'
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
  return typeof value === 'string'
}

/** Picks the screen from the online game state: Home, Lobby, Game or Result. */
export default function App() {
  const { t, categoryName } = useT()
  const game = useOnlineGame()
  const online = useIsOnline()
  const { state } = game
  // Read once: the link's code only pre-fills the first join form; the address bar is left alone.
  const [initialCode] = useState(() => codeFromUrl(window.location.search))
  const entering = useRef(false)
  const [goneDismissed, setGoneDismissed] = useState(false)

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
    setGoneDismissed(false)
    try {
      await call()
    } finally {
      entering.current = false
    }
  }

  const errorText = state.error === null ? null : translate(state.error)
  const { view, session } = state

  if (session === null || view === null) {
    if (session !== null) return <main className="screen" aria-busy="true" />
    const message = state.gone && !goneDismissed ? t('home.gameGone') : (errorText ?? undefined)
    return (
      <Home
        online={online}
        initialCode={initialCode}
        offlineSaved={false}
        onOffline={() => {}}
        message={message}
        onDismissMessage={() => {
          setGoneDismissed(true)
          game.dismissError()
        }}
        onCreate={(name) => void enter(() => game.create(name))}
        onJoin={(code, name) => void enter(() => game.join(code, name))}
      />
    )
  }

  const me = session.playerId
  if (view.status === 'LOBBY') {
    return (
      <>
        {errorText !== null && <Toast message={errorText} onDismiss={game.dismissError} />}
        <Lobby
          view={view}
          me={me}
          pending={state.pending}
          onStart={() => void game.start()}
          origin={window.location.origin}
          hostname={window.location.hostname}
        />
      </>
    )
  }
  if (view.status === 'FINISHED' && state.result !== null) {
    return <Result result={state.result} view={view} actions={game.actions} onNewGame={game.leave} />
  }
  return (
    <Game
      view={view}
      actions={game.actions}
      me={me}
      code={view.joinCode}
      live={state.live}
      error={errorText}
      onDismissError={game.dismissError}
    />
  )
}
