import { useEffect, useLayoutEffect } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
import { useSite } from '../lib/site'
import { Header } from './Header'
import { Footer } from './Footer'
import { BottomNav } from '@meridian/ui'
import { CampaignPopup } from './CampaignPopup'
import { PushPrompt } from './PushPrompt'
import { useWishlist } from '../lib/wishlist'
import { PageSearchProvider } from '../lib/pageSearch'

export function Layout() {
  const { pathname } = useLocation()
  const { count } = useWishlist()
  const { announcement } = useSite()
  const bar = announcement.enabled && !!announcement.text
  useChromeHeight(bar)
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return (
    <PageSearchProvider>
    <div className="bg-slate-50 text-slate-800 antialiased min-h-screen flex flex-col selection:bg-brand-500 selection:text-white">
      {bar && <AnnouncementBar />}
      <Header />
      <main className="flex-grow">
        {/* Keyed by path so each page fades in on navigation */}
        <div key={pathname} className="animate-page-in">
          <Outlet />
        </div>
      </main>
      <Footer />
      {/* The bar sits over the page on phones and tablets, so the footer clears it. */}
      <div className="lg:hidden h-16" aria-hidden="true" style={{ marginBottom: 'env(safe-area-inset-bottom, 0px)' }} />
      <CampaignPopup />
      <PushPrompt />
      <BottomNav
        pathname={pathname}
        savedCount={count}
        link={(href, className, current, children) => (
          href.startsWith('/') && !href.startsWith('//') && !/^\/(account|host|admin)(\/|$)/.test(href)
            ? <Link to={href} className={className} aria-current={current ? 'page' : undefined}>{children}</Link>
            : <a href={href} className={className}>{children}</a>
        )}
      />
    </div>
    </PageSearchProvider>
  )
}

/**
 * Publishes the height of everything above the page — the announcement bar and the header — as the
 * `--chrome` CSS variable, so a hero can fill exactly what is left of the screen (see
 * `.h-screen-below-header`). Measured rather than assumed: the announcement bar wraps to two lines
 * on a narrow phone, and a guess would leave a sliver of the next section showing or push it off.
 */
function useChromeHeight(bar: boolean) {
  useLayoutEffect(() => {
    const parts = () => Array.from(document.querySelectorAll<HTMLElement>('[data-chrome]'))
    const read = () => {
      const h = parts().reduce((sum, el) => sum + el.offsetHeight, 0)
      document.documentElement.style.setProperty('--chrome', `${h}px`)
    }
    read()
    const watch = new ResizeObserver(read)
    parts().forEach((el) => watch.observe(el))
    return () => watch.disconnect()
    // Re-read when the bar comes or goes: it arrives with the settings, after the first paint.
  }, [bar])
}

function AnnouncementBar() {
  const { announcement: a } = useSite()
  const internal = a.linkUrl.startsWith('/') && !a.linkUrl.startsWith('//')
  return (
    <div data-chrome className="bg-slate-900 text-white text-xs sm:text-sm text-center px-5 py-2.5">
      <i className="fa-solid fa-bullhorn text-brand-yellow-400 mr-2" aria-hidden="true"></i>
      <span>{a.text}</span>
      {a.linkUrl && a.linkLabel && (
        internal ? (
          <Link to={a.linkUrl} className="ml-2 font-bold underline text-brand-yellow-400">{a.linkLabel}</Link>
        ) : (
          <a href={a.linkUrl} className="ml-2 font-bold underline text-brand-yellow-400" rel="noopener">{a.linkLabel}</a>
        )
      )}
    </div>
  )
}
