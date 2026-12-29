import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import App from './App'
import { I18nProvider } from './i18n/I18n'
import './theme.css'
import './seats.css'
import './moves.css'

const root = document.getElementById('root')
if (root) {
  createRoot(root).render(
    <StrictMode>
      <I18nProvider>
        <App />
      </I18nProvider>
    </StrictMode>,
  )
}

// No onNeedRefresh/onOfflineReady handlers and no reload: a new service worker stays
// waiting and takes over on the next visit, so a game in progress is never interrupted.
if (import.meta.env.PROD) registerSW()
