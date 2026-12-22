import { useDeferredValue, useState } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

/**
 * False while a screen shows for the first time and true right after, when React draws the rest
 * in slices that let a tap through: opening a long screen costs what is seen of it. Going back
 * it is true from the start, so the page is tall enough to return to where it was.
 */
export function useLater(): boolean {
  const { key } = useLocation()
  const returning = useNavigationType() === 'POP' && key !== 'default'
  const [atOnce] = useState(returning)
  return useDeferredValue(true, atOnce)
}
