import { Outlet, RouterProvider, ScrollRestoration, createBrowserRouter } from 'react-router'
import { GameListPage } from '../games/GameListPage'
import { LoadPage } from '../load/LoadPage'
import { ReviewPage } from '../review/ReviewPage'
import { NotFound } from './NotFound'

function Root() {
  return (
    <>
      {/* Keyed by history entry: Back to a list lands where it was left (the list itself is cached). */}
      <ScrollRestoration />
      <Outlet />
    </>
  )
}

export const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      { path: '/', element: <LoadPage /> },
      { path: '/:site/:username', element: <GameListPage /> },
      { path: '/review/lichess/:gameId', element: <ReviewPage /> },
      { path: '/review/chesscom/:username/:gameId', element: <ReviewPage /> },
      { path: '/review/pgn', element: <ReviewPage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
])

export function AppRouter() {
  return <RouterProvider router={router} />
}
