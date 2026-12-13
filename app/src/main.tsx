import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { watchDisplayMode } from './lib/displayMode'
import { watchSignedOut } from './lib/signIn'
import { ErrorBoundary } from './ui/ErrorBoundary'
import './styles.css'

watchDisplayMode()
watchSignedOut()

const root = document.getElementById('root')
if (!root) throw new Error('Élément #root introuvable')

createRoot(root).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
