import type { ReactNode } from 'react'
import { useLater } from '@/lib/useLater'

/** What sits below the fold of a long screen: drawn just after what is seen (see useLater). */
export function Later({ children }: { children: ReactNode }) {
  return useLater() ? children : null
}
