import { useState } from 'react'

/**
 * The tab to light: the one on screen or, on a screen that is not a tab, the last one that was
 * (`here` is -1): opening Inventario from Más leaves Más lit, so the dock says where it hangs.
 */
export function useTab(here: number): number {
  const [last, setLast] = useState(here)
  if (here >= 0 && here !== last) setLast(here)
  return here >= 0 ? here : last
}
