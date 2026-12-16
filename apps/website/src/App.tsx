import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { beforeLaunch } from '@meridian/shared'
import { useVisitCounter } from './lib/useVisitCounter'
import { BrandLoader, RequireAuth, useAuth, useHideSplash, useSiteSettings } from '@meridian/ui'
import { Layout } from './components/Layout'
import { ClientApp } from './ClientApp'
import { useClientSite } from './lib/clientSite'
import { usePreview } from './lib/launch'
import { Home } from './pages/Home'
import { Search } from './pages/Search'
import { Property } from './pages/Property'

// Home, search and the stay page are what almost every visit touches, so they ship in the first
// download. The rest arrive when someone actually goes there, which keeps that download small.
const Checkout = lazy(() => import('./pages/Checkout').then((m) => ({ default: m.Checkout })))
const BookingConfirmed = lazy(() => import('./pages/BookingConfirmed').then((m) => ({ default: m.BookingConfirmed })))
const InvoicePage = lazy(() => import('./pages/InvoicePage').then((m) => ({ default: m.InvoicePage })))
const Auth = lazy(() => import('./pages/Auth').then((m) => ({ default: m.Auth })))
const About = lazy(() => import('./pages/About').then((m) => ({ default: m.About })))
const Investors = lazy(() => import('./pages/Investors').then((m) => ({ default: m.Investors })))
const Destination = lazy(() => import('./pages/Destination').then((m) => ({ default: m.Destination })))
const Contact = lazy(() => import('./pages/Contact').then((m) => ({ default: m.Contact })))
const Sitemap = lazy(() => import('./pages/Sitemap').then((m) => ({ default: m.Sitemap })))
const InfoPage = lazy(() => import('./pages/InfoPage').then((m) => ({ default: m.InfoPage })))
const HowItWorks = lazy(() => import('./pages/HowItWorks').then((m) => ({ default: m.HowItWorks })))
const ComingSoon = lazy(() => import('./pages/ComingSoon').then((m) => ({ default: m.ComingSoon })))
const NotFound = lazy(() => import('./pages/NotFound').then((m) => ({ default: m.NotFound })))

/** Shown for the moment a page's code is downloading. */
const page = (node: React.ReactNode) => <Suspense fallback={<BrandLoader />}>{node}</Suspense>

export default function App() {
  useHideSplash()
  useVisitCounter()
  const { site, loading } = useClientSite()
  const { launch, demoHold } = useSiteSettings()
  const { user, loading: checkingUser } = useAuth()
  const preview = usePreview()
  const { pathname } = useLocation()
  // Until we know whose address this is, nothing is drawn: a client's customer should never be
  // shown the marketplace for a moment first.
  if (loading) return <BrandLoader />
  if (site) return <ClientApp site={site} />
  /*
   * Before opening day the marketplace is held behind a countdown — but not for the people who
   * have to finish building it. An admin is let through on sight, so we wait to hear who this is
   * rather than show them the shutter and then snatch it away; anyone else can let themselves
   * through with ?preview=1. The sign-in page always answers, or an admin arriving on a cold
   * browser would have no way to become one.
   *
   * A client's own website is deliberately not held back: those are live businesses on their own
   * addresses, and our opening day is not theirs.
   *
   * `demoHold` is the server's veto: the opening moment has come round but the seed's listings are
   * still on the site, so the shutter stays down rather than put invented stays in front of a real
   * visitor. It is not editable here and cannot be waved away with ?preview=1 by accident, because
   * the preview is exactly where you want to see the demo content.
   */
  if (checkingUser) return <BrandLoader />
  const held = beforeLaunch(launch) || demoHold
  if (held && user?.role !== 'admin' && !preview && pathname !== '/login') {
    return page(<ComingSoon launch={launch} demoHold={demoHold} />)
  }
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="search" element={<Search />} />
        <Route path="stays/:slug" element={<Property />} />
        <Route path="book/:slug" element={<RequireAuth>{page(<Checkout />)}</RequireAuth>} />
        <Route path="booking/:code" element={<RequireAuth>{page(<BookingConfirmed />)}</RequireAuth>} />
        <Route path="booking/:code/invoice" element={<RequireAuth>{page(<InvoicePage />)}</RequireAuth>} />
        <Route path="login" element={page(<Auth />)} />
        <Route path="signup" element={<SignupRedirect />} />
        <Route path="about" element={page(<About />)} />
        <Route path="investors" element={page(<Investors />)} />
        <Route path="destinations/:slug" element={page(<Destination />)} />
        <Route path="destinations/:slug/:type" element={page(<Destination />)} />
        <Route path="contact" element={page(<Contact />)} />
        <Route path="sitemap" element={page(<Sitemap />)} />
        {/* Built rather than edited in the control centre: it explains a sequence, so it is drawn as one. */}
        <Route path="how-it-works" element={page(<HowItWorks />)} />
        {/* Information pages are managed in the admin control center */}
        <Route path=":slug" element={page(<InfoPage />)} />
        <Route path="*" element={page(<NotFound />)} />
      </Route>
    </Routes>
  )
}

/** Sign-up and log-in are one flow now; keep old links working. */
function SignupRedirect() {
  const { search } = useLocation()
  return <Navigate to={`/login${search}`} replace />
}
