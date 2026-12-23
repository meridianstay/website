import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router'
import { appLink } from '@meridian/shared/client'
import { BrandProvider, AppShell, BrandLoader, RequireAuth, type NavItem, useHideSplash } from '@meridian/ui'
import { Overview } from './pages/Overview'
import { AdminLogin } from './pages/AdminLogin'

// Only the first screen and the sign-in ship up front; every other page is downloaded the
// moment someone opens it, so the panel starts quickly on a phone.
const Analytics = lazy(() => import('./pages/Analytics').then((m) => ({ default: m.Analytics })))
const Listings = lazy(() => import('./pages/Listings').then((m) => ({ default: m.Listings })))
const Bookings = lazy(() => import('./pages/Bookings').then((m) => ({ default: m.Bookings })))
const Users = lazy(() => import('./pages/Users').then((m) => ({ default: m.Users })))
const Reviews = lazy(() => import('./pages/Reviews').then((m) => ({ default: m.Reviews })))
const Deposits = lazy(() => import('./pages/Deposits').then((m) => ({ default: m.Deposits })))
const Coupons = lazy(() => import('./pages/Coupons').then((m) => ({ default: m.Coupons })))
const Promotions = lazy(() => import('./pages/Promotions').then((m) => ({ default: m.Promotions })))
const Messages = lazy(() => import('./pages/Messages').then((m) => ({ default: m.Messages })))
const Conversations = lazy(() => import('./pages/Conversations').then((m) => ({ default: m.Conversations })))
const Website = lazy(() => import('./pages/Website').then((m) => ({ default: m.Website })))
const PageEditor = lazy(() => import('./pages/PageEditor').then((m) => ({ default: m.PageEditor })))
const AboutEditor = lazy(() => import('./pages/AboutEditor').then((m) => ({ default: m.AboutEditor })))
const HomepageEditor = lazy(() => import('./pages/HomepageEditor').then((m) => ({ default: m.HomepageEditor })))
const Branding = lazy(() => import('./pages/Branding').then((m) => ({ default: m.Branding })))
const Translations = lazy(() => import('./pages/Translations').then((m) => ({ default: m.Translations })))
const Notifications = lazy(() => import('./pages/Notifications').then((m) => ({ default: m.Notifications })))
const Payouts = lazy(() => import('./pages/Payouts').then((m) => ({ default: m.Payouts })))
const Campaigns = lazy(() => import('./pages/Campaigns').then((m) => ({ default: m.Campaigns })))
const Activity = lazy(() => import('./pages/Activity').then((m) => ({ default: m.Activity })))
const Database = lazy(() => import('./pages/Database').then((m) => ({ default: m.Database })))
const DatabaseTable = lazy(() => import('./pages/DatabaseTable').then((m) => ({ default: m.DatabaseTable })))
const Settings = lazy(() => import('./pages/Settings').then((m) => ({ default: m.Settings })))
const Server = lazy(() => import('./pages/Server').then((m) => ({ default: m.Server })))
const ClientSites = lazy(() => import('./pages/ClientSites').then((m) => ({ default: m.ClientSites })))
const Subscriptions = lazy(() => import('./pages/Subscriptions').then((m) => ({ default: m.Subscriptions })))
const UserDetail = lazy(() => import('./pages/UserDetail').then((m) => ({ default: m.UserDetail })))
const BookingDetail = lazy(() => import('./pages/BookingDetail').then((m) => ({ default: m.BookingDetail })))
const Invoices = lazy(() => import('./pages/Invoices').then((m) => ({ default: m.Invoices })))

const nav: NavItem[] = [
  { to: '/', label: 'Overview', icon: 'gauge-high', end: true },
  { to: '/analytics', label: 'Analytics', icon: 'chart-line' },

  { group: 'Marketplace', to: '/listings', label: 'Listings', icon: 'house-circle-check' },
  { group: 'Marketplace', to: '/bookings', label: 'Bookings', icon: 'calendar-check' },
  { group: 'Marketplace', to: '/reviews', label: 'Reviews', icon: 'star' },
  { group: 'Marketplace', to: '/deposits', label: 'Deposit claims', icon: 'shield-halved' },
  { group: 'Marketplace', to: '/users', label: 'Users', icon: 'users' },
  { group: 'Marketplace', to: '/messages', label: 'Messages', icon: 'envelope' },
  { group: 'Marketplace', to: '/conversations', label: 'Conversations', icon: 'comments' },

  { group: 'Clients', to: '/client-sites', label: 'Client websites', icon: 'globe' },
  { group: 'Clients', to: '/subscriptions', label: 'Subscriptions', icon: 'wallet' },
  { group: 'Clients', to: '/payouts', label: 'Payouts', icon: 'indian-rupee-sign' },
  { group: 'Clients', to: '/invoices', label: 'Tax invoices', icon: 'book-open' },

  { group: 'Website & marketing', to: '/website', label: 'Website content', icon: 'pen-to-square' },
  { group: 'Website & marketing', to: '/campaigns', label: 'Offers & alerts', icon: 'bullhorn' },
  { group: 'Website & marketing', to: '/notifications', label: 'Notifications', icon: 'bell' },
  { group: 'Website & marketing', to: '/promotions', label: 'Promotions', icon: 'bullhorn' },
  { group: 'Website & marketing', to: '/coupons', label: 'Coupons', icon: 'ticket' },

  { group: 'System', to: '/settings', label: 'Settings', icon: 'gear' },
  { group: 'System', to: '/server', label: 'Server', icon: 'screwdriver-wrench' },
  { group: 'System', to: '/activity', label: 'Activity log', icon: 'clock-rotate-left' },
  { group: 'System', to: '/database', label: 'Database', icon: 'database' },
]

export default function App() {
  useHideSplash()
  return (
    <BrandProvider app="admin">
      <Routes>
        <Route path="login" element={<AdminLogin />} />
        <Route
          path="*"
          element={
            <RequireAuth roles={['admin']} loginHref={appLink('admin', '/login')}>
              <AppShell app="admin" nav={nav}>
                <Routes>
                  <Route index element={<Overview />} />
                  <Route path="analytics" element={<Suspense fallback={<BrandLoader />}><Analytics /></Suspense>} />
                  <Route path="listings" element={<Suspense fallback={<BrandLoader />}><Listings /></Suspense>} />
                  <Route path="bookings" element={<Suspense fallback={<BrandLoader />}><Bookings /></Suspense>} />
                  <Route path="bookings/:code" element={<Suspense fallback={<BrandLoader />}><BookingDetail /></Suspense>} />
                  <Route path="invoices" element={<Suspense fallback={<BrandLoader />}><Invoices /></Suspense>} />
                  <Route path="users" element={<Suspense fallback={<BrandLoader />}><Users /></Suspense>} />
                  <Route path="users/:id" element={<Suspense fallback={<BrandLoader />}><UserDetail /></Suspense>} />
                  <Route path="reviews" element={<Suspense fallback={<BrandLoader />}><Reviews /></Suspense>} />
                  <Route path="deposits" element={<Suspense fallback={<BrandLoader />}><Deposits /></Suspense>} />
                  <Route path="coupons" element={<Suspense fallback={<BrandLoader />}><Coupons /></Suspense>} />
                  <Route path="promotions" element={<Suspense fallback={<BrandLoader />}><Promotions /></Suspense>} />
                  <Route path="messages" element={<Suspense fallback={<BrandLoader />}><Messages /></Suspense>} />
                  <Route path="conversations" element={<Suspense fallback={<BrandLoader />}><Conversations /></Suspense>} />
                  <Route path="website" element={<Suspense fallback={<BrandLoader />}><Website /></Suspense>} />
                  <Route path="website/about" element={<Suspense fallback={<BrandLoader />}><AboutEditor /></Suspense>} />
                  <Route path="website/homepage" element={<Suspense fallback={<BrandLoader />}><HomepageEditor /></Suspense>} />
                  <Route path="website/branding" element={<Suspense fallback={<BrandLoader />}><Branding /></Suspense>} />
                  <Route path="website/translations" element={<Suspense fallback={<BrandLoader />}><Translations /></Suspense>} />
                  <Route path="website/pages/new" element={<Suspense fallback={<BrandLoader />}><PageEditor /></Suspense>} />
                  <Route path="website/pages/:slug" element={<Suspense fallback={<BrandLoader />}><PageEditor /></Suspense>} />
                  <Route path="activity" element={<Suspense fallback={<BrandLoader />}><Activity /></Suspense>} />
                  <Route path="database" element={<Suspense fallback={<BrandLoader />}><Database /></Suspense>} />
                  <Route path="database/:table" element={<Suspense fallback={<BrandLoader />}><DatabaseTable /></Suspense>} />
                  <Route path="payouts" element={<Suspense fallback={<BrandLoader />}><Payouts /></Suspense>} />
                  <Route path="notifications" element={<Suspense fallback={<BrandLoader />}><Notifications /></Suspense>} />
                  <Route path="campaigns" element={<Suspense fallback={<BrandLoader />}><Campaigns /></Suspense>} />
                  <Route path="settings" element={<Suspense fallback={<BrandLoader />}><Settings /></Suspense>} />
                  <Route path="server" element={<Suspense fallback={<BrandLoader />}><Server /></Suspense>} />
                  <Route path="client-sites" element={<Suspense fallback={<BrandLoader />}><ClientSites /></Suspense>} />
                  <Route path="subscriptions" element={<Suspense fallback={<BrandLoader />}><Subscriptions /></Suspense>} />
                  <Route path="*" element={<Overview />} />
                </Routes>
              </AppShell>
            </RequireAuth>
          }
        />
      </Routes>
    </BrandProvider>
  )
}
