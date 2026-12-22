import { useQueryClient } from '@tanstack/react-query'
import { WifiOff } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { Navigate, Outlet, useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { prefetchCore, useProfile } from '@/data/hooks'
import { AccessPending } from '@/features/access/AccessPending'
import { accessVerdict, useAccess } from '@/features/access/data'
import { useSession } from '@/features/auth/SessionProvider'
import { ActiveSessionBar } from '@/features/session/ActiveSessionBar'
import { RestAlert } from '@/features/session/RestAlert'
import { startRestAlarmSync } from '@/features/session/restAlarmSync'
import { useOnline } from '@/lib/useOnline'
import { NavProgress } from './NavProgress'
import { Splash } from './Splash'
import { TabBar } from './TabBar'

/** Authenticated frame: gates on session, approval and onboarding, renders the dock. */
export function AppShell() {
  useScrollMemory()
  useNotificationRouting()
  useEffect(startRestAlarmSync, [])
  const { status, user } = useSession()
  const qc = useQueryClient()
  const userId = user?.id
  useEffect(() => {
    if (userId) void prefetchCore(qc, userId)
  }, [qc, userId])
  const access = useAccess(userId)
  const profile = useProfile(userId)
  const online = useOnline()
  const { pathname } = useLocation()
  // The session player is a full-screen tool: no dock, nothing else competing for the thumb.
  const immersive = pathname === '/session' || pathname === '/dynamic/play'

  if (status === 'loading') return <Splash />
  if (status === 'signed_out') return <Navigate to="/auth" replace />
  const verdict = accessVerdict(access.data, access.isError)
  if (verdict === 'loading') return <Splash />
  if (verdict !== 'open') return <AccessPending verdict={verdict} />
  if (profile.isPending) return <Splash />
  if (profile.isError || !profile.data) return <Splash error={profile.error?.message} />
  if (!profile.data.onboarded) return <Navigate to="/onboarding" replace />

  return (
    <div className="min-h-dvh">
      <NavProgress />
      {!online && (
        <div className="safe-top flex items-center justify-center gap-2 bg-warn-soft px-4 py-1.5 text-[12.5px] font-medium text-warn">
          <WifiOff className="size-3.5" /> Sin conexión: todo se guarda y se envía al volver
        </div>
      )}
      <main
        className={immersive ? 'mx-auto w-full max-w-2xl' : 'mx-auto w-full max-w-2xl px-4 pb-36'}
      >
        {/* Keyed by screen: each one fades in as it arrives. */}
        <div key={pathname} className="page-in">
          <Outlet />
        </div>
      </main>
      {!immersive && (
        <>
          {/* Setting up a dynamic one is already part of the open session: its button goes there. */}
          {pathname !== '/dynamic' && <ActiveSessionBar />}
          <TabBar />
        </>
      )}
      {/* Here and not in the session: the rest also ends while looking at another screen. */}
      <RestAlert sound={profile.data.restSound} />
    </div>
  )
}

/**
 * A tapped notification focuses the open app and asks it to go to its screen (push-sw.js).
 * Already there: nothing. Navigating again started the screen over at the top, with the
 * exercise that was open closed.
 */
function useNotificationRouting() {
  const nav = useNavigate()
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const onMessage = (e: MessageEvent<{ type?: string; hash?: string }>) => {
      if (e.data?.type !== 'forja:open' || !e.data.hash) return
      if (e.data.hash !== window.location.hash) nav(e.data.hash.replace(/^#/, ''))
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [nav])
}

/** New screens start at the top; going back returns to where you were. */
function useScrollMemory() {
  const location = useLocation()
  const navType = useNavigationType()
  const positions = useRef(new Map<string, number>())

  // Before the paint, so the picture the transition takes of the new screen is of the right part.
  useLayoutEffect(() => {
    const key = location.key
    const saved = positions.current.get(key)
    window.scrollTo(0, navType === 'POP' && saved !== undefined ? saved : 0)
    const onScroll = () => positions.current.set(key, window.scrollY)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [location.key, navType])
}
