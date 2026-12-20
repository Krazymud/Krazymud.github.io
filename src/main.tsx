import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import { routes } from './app/routes'
import './index.css'
import { registerDesktop } from './shiguang/lib/desktop'
import { instrumentWebGL, perfEnabled } from './perf/perf'

if (perfEnabled && typeof WebGL2RenderingContext !== 'undefined') instrumentWebGL()

const router = createBrowserRouter(routes)
registerDesktop()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
