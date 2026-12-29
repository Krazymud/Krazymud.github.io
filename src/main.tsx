import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { roomLink } from '../shared/mahjong-links'
import { Layout } from './app/Layout'
import './index.css'
import { registerDesktop } from './shiguang/lib/desktop'

// A static host can use the main 404 page for unknown table bookmarks.
// Never mount the vault or attempt remembered login for those navigations.
if (/^\/mahjong(?:\/|$)/i.test(location.pathname)) {
  const rooms = new URLSearchParams(location.search).getAll('room')
  location.replace(roomLink(rooms.length === 1 ? rooms[0] : ''))
} else {
  registerDesktop()
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Layout />
    </StrictMode>,
  )
}
