import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Layout } from './app/Layout'
import './index.css'
import { registerDesktop } from './shiguang/lib/desktop'

registerDesktop()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Layout />
  </StrictMode>,
)
