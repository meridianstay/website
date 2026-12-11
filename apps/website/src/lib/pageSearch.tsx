import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from 'react'

/**
 * Whether the page itself is already showing a search form.
 *
 * The homepage hero carries a full search panel, so the header's own pill would be the second one
 * on the screen. It steps aside there and gives the room to the logo, which a long business name
 * needs. Pages without their own search (a stay, the search results, anything written in the
 * control centre) keep the header's, so there is never a page with no way to search from.
 */
const Ctx = createContext<{ onPage: boolean; claim: (yes: boolean) => void }>({ onPage: false, claim: () => {} })

export function PageSearchProvider({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0)
  // Counted rather than set to a boolean: a page swap mounts the next page before unmounting the
  // last, and a plain flag would be switched off by the page that is leaving.
  const claim = useCallback((yes: boolean) => setCount((n) => Math.max(0, n + (yes ? 1 : -1))), [])
  const value = useMemo(() => ({ onPage: count > 0, claim }), [count, claim])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

/** Read by the header. */
export const usePageHasSearch = () => useContext(Ctx).onPage

/** Called by a page that shows its own search form; pass false when it is turned off. */
export function useOwnPageSearch(showing: boolean) {
  const { claim } = useContext(Ctx)
  useLayoutEffect(() => {
    if (!showing) return
    claim(true)
    return () => claim(false)
  }, [showing, claim])
}
