import { useEffect, useState } from 'react'

/**
 * The way past the holding page for whoever is building the place.
 *
 * `?preview=1` on any address opens the website for this browser and keeps it open; `?preview=0`
 * puts the shutter back. An admin signed in to the control centre never needs it — they are let
 * through on sight — but a designer, an investor or a host being shown round is not signed in to
 * anything, and asking them to make an account to look at a page defeats the point of showing it.
 *
 * It is a plain switch, not a password. The pages are in the download and the API answers either
 * way, so a holding page keeps early visitors out of an unfinished shop; it does not hide the shop.
 * Anything that must actually stay private belongs behind the sign-in, as it already is.
 */
export const PREVIEW_KEY = 'meridian.preview'

const stored = (): boolean => {
  try {
    return localStorage.getItem(PREVIEW_KEY) === '1'
  } catch {
    return false
  }
}

/** True when this browser has been let through. Reads the address first, then what it remembers. */
export function usePreview(): boolean {
  const [on, setOn] = useState(stored)
  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get('preview')
    if (asked === null) return
    try {
      if (asked === '0') localStorage.removeItem(PREVIEW_KEY)
      else localStorage.setItem(PREVIEW_KEY, '1')
    } catch {
      // Storage off: the answer below still holds for this page, just not the next one.
    }
    setOn(asked !== '0')
  }, [])
  return on
}
