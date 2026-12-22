import { useEffect, type ComponentType } from 'react'
import { createHashRouter, Navigate, RouterProvider, type RouteObject } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'
import { ScreenError } from '@/components/layout/ScreenError'
import { Splash } from '@/components/layout/Splash'
import { LoginPage } from '@/features/auth/LoginPage'
import { TodayPage } from '@/features/today/TodayPage'
import { env } from '@/lib/env'
import { whenIdle } from './idle'
import { preloadScreens, withMotion } from './navigation'
import { Providers } from './providers'
import { UpdatePrompt } from './UpdatePrompt'

/** Code of every screen, to fetch ahead once the app is quiet. */
const loaders: (() => Promise<unknown>)[] = []

/**
 * A screen loaded on demand. The router fetches its code before leaving the current one, so
 * the first visit goes straight from screen to screen, with nothing blank in between.
 */
function screen<K extends string>(
  path: string,
  load: () => Promise<Record<K, ComponentType>>,
  name: K,
): RouteObject {
  loaders.push(load)
  return { path, lazy: async () => ({ Component: (await load())[name] }) }
}

/** The app's frame. Once it is up and quiet, the code of the other screens is fetched ahead. */
function Frame() {
  useEffect(
    () => whenIdle(() => void preloadScreens(loaders), { timeoutMs: 6000, fallbackMs: 1500 }),
    [],
  )
  return <AppShell />
}

/** The screens of the dock, in its order. */
const TABS = ['/', '/train', '/progress', '/body', '/more']

// HashRouter: GitHub Pages has no rewrites, and a hash route survives the home-screen install.
export const router = withMotion(
  createHashRouter([
    { path: '/auth', element: <LoginPage /> },
    screen('/onboarding', () => import('@/features/auth/OnboardingPage'), 'OnboardingPage'),
    {
      path: '/',
      element: <Frame />,
      // Opening the app straight on a screen that loads on demand: the splash until it is here.
      HydrateFallback: Splash,
      children: [
        {
          // A screen that breaks says so in its place: the dock and the rest keep working.
          errorElement: <ScreenError />,
          children: [
            { index: true, element: <TodayPage /> },
            screen('train', () => import('@/features/train/TrainPage'), 'TrainPage'),
            screen('session', () => import('@/features/session/SessionPage'), 'SessionPage'),
            screen(
              'session/:workoutId/summary',
              () => import('@/features/session/SummaryPage'),
              'SummaryPage',
            ),
            screen(
              'workout/:workoutId',
              () => import('@/features/train/WorkoutPage'),
              'WorkoutPage',
            ),
            screen('dynamic', () => import('@/features/dynamic/DynamicPage'), 'DynamicPage'),
            screen('dynamic/play', () => import('@/features/dynamic/PlayPage'), 'PlayPage'),
            screen('programs', () => import('@/features/programs/ProgramsPage'), 'ProgramsPage'),
            screen(
              'programs/:programId',
              () => import('@/features/programs/ProgramEditorPage'),
              'ProgramEditorPage',
            ),
            screen('progress', () => import('@/features/progress/ProgressPage'), 'ProgressPage'),
            screen(
              'evolution',
              () => import('@/features/evolution/EvolutionPage'),
              'EvolutionPage',
            ),
            screen(
              'exercise/:exerciseId',
              () => import('@/features/exercise/ExercisePage'),
              'ExercisePage',
            ),
            screen('library', () => import('@/features/exercise/LibraryPage'), 'LibraryPage'),
            screen('body', () => import('@/features/body/BodyPage'), 'BodyPage'),
            screen('more', () => import('@/features/more/MorePage'), 'MorePage'),
            { path: 'estado', element: <Navigate to="/body" replace /> },
            screen('goals', () => import('@/features/goals/GoalsPage'), 'GoalsPage'),
            screen('rewards', () => import('@/features/rewards/RewardsPage'), 'RewardsPage'),
            screen('gym', () => import('@/features/gym/GymPage'), 'GymPage'),
            // A QR or NFC tag on a machine opens this: its exercise, settings and a start button.
            screen('m/:machineId', () => import('@/features/gym/MachinePage'), 'MachinePage'),
            screen('settings', () => import('@/features/settings/SettingsPage'), 'SettingsPage'),
            screen(
              'settings/health',
              () => import('@/features/settings/HealthConnectPage'),
              'HealthConnectPage',
            ),
            screen('access', () => import('@/features/access/AccessPage'), 'AccessPage'),
            { path: '*', element: <Navigate to="/" replace /> },
          ],
        },
      ],
    },
  ]),
  TABS,
  ['/session', '/dynamic/play'],
)

export function App() {
  if (!env.isSupabaseConfigured) return <Splash error="Falta la configuración de Supabase." />
  return (
    <Providers>
      <RouterProvider router={router} />
      <UpdatePrompt />
    </Providers>
  )
}
