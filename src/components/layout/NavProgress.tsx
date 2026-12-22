import { useNavigation } from 'react-router-dom'

/**
 * A hairline along the top edge while the next screen's code is still on its way. Screens are
 * fetched ahead, so it is only ever seen on a slow first visit: it waits before showing.
 */
export function NavProgress() {
  if (useNavigation().state === 'idle') return null
  return <div aria-hidden className="nav-progress fixed inset-x-0 top-0 z-50 h-[2px] bg-signal" />
}
