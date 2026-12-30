import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// The fonts come from npm, so the app doesn't load them from the internet.
import '@fontsource-variable/rubik'
import '@fontsource-variable/plus-jakarta-sans'
import '@fontsource-variable/red-hat-mono'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
