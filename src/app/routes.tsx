import { Navigate, type RouteObject } from 'react-router'
import { DarkroomPage } from '../pages/DarkroomPage'
import { Layout } from './Layout'

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <Layout />,
    children: [
      {
        index: true,
        element: <DarkroomPage />,
      },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]
