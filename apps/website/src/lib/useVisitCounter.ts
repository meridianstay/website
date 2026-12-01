import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'
import { useSiteSettings } from '@meridian/ui'
import { attachSearchConsole, attachTags, countVisit } from './analytics'

// Counts one view per page, including every move inside the app — this is a single-page site, so
// the browser never asks the server for a page again and nothing would otherwise be counted after
// the first. A listing's own id is picked out of the address so a stay's views can be its own.

const listingIdFrom = (pathname: string, slugToId: Map<string, number>) => {
  const m = /^\/stays\/([^/]+)/.exec(pathname)
  return m ? slugToId.get(m[1]) : undefined
}

/** Filled in by the stay page once it knows the listing, so the next view can be attributed. */
export const seenListings = new Map<string, number>()

export function useVisitCounter() {
  const { pathname } = useLocation()
  const settings = useSiteSettings()
  const lastPath = useRef<string | null>(null)

  useEffect(() => {
    attachTags(settings?.analytics)
    attachSearchConsole(settings?.analytics?.searchConsole)
  }, [settings])

  useEffect(() => {
    if (settings?.analytics?.enabled === false) return
    // React runs effects twice in development; a path already sent is not sent again.
    if (lastPath.current === pathname) return
    lastPath.current = pathname
    countVisit(pathname, listingIdFrom(pathname, seenListings))
  }, [pathname, settings])
}
