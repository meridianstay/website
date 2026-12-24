import type { ApiErrorBody } from '../api-types'

export class ApiError extends Error {
  constructor(public status: number, message: string, public fields: Record<string, string> = {}) {
    super(message)
  }
}

/**
 * Where the API answers.
 *
 * Empty by default, which makes every call a relative `/api/...` — the right answer whenever the app
 * is served from the same origin as the API or has `/api` proxied to it, and the cheapest, because
 * the browser treats it as first party and sends the session cookie without asking anyone.
 *
 * An app on its own origin that would rather call the API directly sets
 * `VITE_API_URL=https://bookyourgetaway.in`. That turns every call cross-origin, so the API has to
 * name that origin in `CORS_ORIGINS` and the browser will send a preflight before anything that
 * carries a JSON body. Proxying is usually the better trade; this exists for when it is not.
 */
const apiBase = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')

/** JSON fetch against the API. Every app proxies /api to @meridian/api in dev. */
export async function request<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init
  let res: Response
  try {
    res = await fetch(`${apiBase}/api${path}`, {
      credentials: 'include',
      ...rest,
      headers: json === undefined ? headers : { 'Content-Type': 'application/json', ...headers },
      body: json === undefined ? rest.body : JSON.stringify(json),
    })
  } catch {
    throw new ApiError(0, 'Can’t reach BookYourGetaway right now. Check your connection and try again.')
  }
  if (res.status === 204) return undefined as T
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = body as Partial<ApiErrorBody>
    throw new ApiError(res.status, err.error ?? 'Something went wrong. Please try again.', err.fields)
  }
  return body as T
}
