import { Outlet, RouterProvider, ScrollRestoration, createBrowserRouter } from 'react-router'
import { GameListPage } from '../games/GameListPage'
import { LoadPage } from '../load/LoadPage'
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

/** The review page (board, engine, opening book) loads on demand, so the load page stays light. */
const review = () => import('../review/ReviewPage').then((m) => ({ Component: m.ReviewPage }))

export const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      { path: '/', element: <LoadPage /> },
      { path: '/:site/:username', element: <GameListPage /> },
      { path: '/review/lichess/:gameId', lazy: review },
      { path: '/review/chesscom/:username/:gameId', lazy: review },
      { path: '/review/pgn', lazy: review },
      { path: '*', element: <NotFound /> },
    ],
  },
])

export function AppRouter() {
  return <RouterProvider router={router} />
}
