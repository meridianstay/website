import { api } from '@meridian/shared/client'

// Asking for permission to send notifications, and telling the API which browser said yes.
// We never ask on arrival: a prompt before someone knows what the site is gets refused for good,
// and a refusal can only be undone in browser settings.
//
// Shared by the website, which does the asking, and the account panel, which is where somebody
// goes to stop them. Both halves have to agree about what the browser currently holds, so the
// reading of that state lives here too rather than in either app.

const ASKED_KEY = 'meridian.push.asked'

const urlBase64ToUint8Array = (base64: string) => {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(padded)
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)))
}

const installed = () =>
  window.matchMedia('(display-mode: standalone)').matches
  || (window.navigator as { standalone?: boolean }).standalone === true

/** Whether this browser can take push at all. */
export const pushSupported = (): boolean =>
  typeof window !== 'undefined'
  && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

/** Whether it is worth showing our own "keep in touch" prompt at all. */
export function canAskForPush(): boolean {
  if (!pushSupported()) return false
  if (Notification.permission !== 'default') return false
  try {
    return !localStorage.getItem(ASKED_KEY)
  } catch {
    return true
  }
}

export interface PushState {
  supported: boolean
  /** 'default' until asked, then the browser's answer. Only the person can change it back. */
  permission: NotificationPermission
  /** Whether this browser currently holds a subscription of ours. */
  subscribed: boolean
}

/**
 * What this browser is actually doing right now. Read from the browser rather than remembered,
 * because permission can be revoked in its settings without the page ever hearing about it.
 */
export async function readPushState(): Promise<PushState> {
  if (!pushSupported()) return { supported: false, permission: 'denied', subscribed: false }
  const permission = Notification.permission
  if (permission !== 'granted') return { supported: true, permission, subscribed: false }
  try {
    const registration = await navigator.serviceWorker.ready
    return { supported: true, permission, subscribed: !!(await registration.pushManager.getSubscription()) }
  } catch {
    return { supported: true, permission, subscribed: false }
  }
}

/** Asks the browser, then registers the subscription. Returns whether it worked. */
export async function subscribeToPush(): Promise<boolean> {
  try {
    localStorage.setItem(ASKED_KEY, String(Date.now()))
  } catch {
    // Not remembering that we asked is harmless; the browser refuses a second prompt anyway.
  }
  try {
    const { publicKey } = await api.pushKey()
    if (!publicKey) return false

    const permission = await Notification.requestPermission()
    if (permission !== 'granted') return false

    const registration = await navigator.serviceWorker.ready
    const existing = await registration.pushManager.getSubscription()
    const subscription = existing ?? await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    })

    await api.subscribePush(subscription.toJSON(), installed(), document.documentElement.lang || 'en')
    return true
  } catch {
    return false
  }
}

/**
 * Stops them. Both halves matter and in this order: the browser's own subscription goes first, so
 * nothing can arrive even if the second call never lands, and then ours is forgotten on the server
 * so we stop trying to send to an endpoint that is gone.
 *
 * Browser permission is deliberately left alone. Only the person can withdraw it, in the browser's
 * own settings, and asking again later needs it to still be granted — revoking it here would make
 * turning notifications back on impossible from inside the page.
 */
export async function unsubscribeFromPush(): Promise<boolean> {
  if (!pushSupported()) return false
  try {
    const registration = await navigator.serviceWorker.ready
    const subscription = await registration.pushManager.getSubscription()
    if (!subscription) return true

    const { endpoint } = subscription.toJSON() as { endpoint?: string }
    await subscription.unsubscribe()
    if (endpoint) await api.unsubscribePush(endpoint)
    return true
  } catch {
    return false
  }
}

/** Keeps the stored subscription current — the browser can rotate it at any time. */
export async function refreshPushSubscription(): Promise<void> {
  try {
    if (Notification.permission !== 'granted' || !('serviceWorker' in navigator)) return
    const registration = await navigator.serviceWorker.ready
    const subscription = await registration.pushManager.getSubscription()
    if (subscription) await api.subscribePush(subscription.toJSON(), installed(), document.documentElement.lang || 'en')
  } catch {
    // The site works perfectly well without push.
  }
}
