import { Suspense, lazy } from 'react'
import { Navigate, Outlet, RouterProvider, ScrollRestoration, createBrowserRouter, useLocation } from 'react-router'
import { GameListPage } from '../games/GameListPage'
import { LoadPage } from '../load/LoadPage'
import { NotFound } from './NotFound'
import { RouteError } from './RouteError'
import { Shell } from './Shell'

function Root() {
  return (
    <>
      {/* Keyed by history entry: Back to a list lands where it was left (the list itself is cached). */}
      <ScrollRestoration />
      <Outlet />
    </>
  )
}

/**
 * The review page (board, engine, opening book) loads on demand, so the load page stays light.
 * React.lazy rather than the router's `lazy`: when a router-lazy chunk fails, the router
 * renders nothing at all instead of the route's errorElement.
 */
const ReviewPage = lazy(() => import('../review/ReviewPage').then((m) => ({ default: m.ReviewPage })))

const AnalysisPage = lazy(() => import('../review/AnalysisPage').then((m) => ({ default: m.AnalysisPage })))

/** Keyed by history entry: opening Analysis again (from the top bar, say) starts a fresh board. */
function Analysis() {
  const { key } = useLocation()
  return (
    <Suspense
      fallback={
        <Shell docTitle="Analysis" busy>
          {null}
        </Shell>
      }
    >
      <AnalysisPage key={key} />
    </Suspense>
  )
}

const SettingsPage = lazy(() => import('../settings/SettingsPage').then((m) => ({ default: m.SettingsPage })))

function Settings() {
  return (
    <Suspense
      fallback={
        <Shell docTitle="Settings" busy>
          {null}
        </Shell>
      }
    >
      <SettingsPage />
    </Suspense>
  )
}

/** Old /analysis links: the board now lives at the root. */
function ToAnalysis() {
  const { search } = useLocation()
  return <Navigate to={{ pathname: '/', search }} replace />
}

const review = {
  element: (
    <Suspense
      fallback={
        <Shell docTitle="Review" busy>
          {null}
        </Shell>
      }
    >
      <ReviewPage />
    </Suspense>
  ),
  errorElement: <RouteError />,
}

export const router = createBrowserRouter([
  {
    element: <Root />,
    // The load page, the lists and anything else that fails to render: the app's own error state.
    errorElement: <RouteError />,
    children: [
      { path: '/', element: <Analysis />, errorElement: <RouteError /> },
      { path: '/review', element: <LoadPage /> },
      { path: '/settings', element: <Settings />, errorElement: <RouteError /> },
      { path: '/:site/:username', element: <GameListPage /> },
      { path: '/review/lichess/:gameId', ...review },
      { path: '/review/chesscom/:username/:gameId', ...review },
      { path: '/review/pgn', ...review },
      { path: '/analysis', element: <ToAnalysis /> },
      { path: '*', element: <NotFound /> },
    ],
  },
])

export function AppRouter() {
  return <RouterProvider router={router} />
}
