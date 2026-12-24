// Builds the whole platform for Vercel using the Build Output API (https://vercel.com/docs/build-output-api):
//   /           website        /admin    admin control center (unless ADMIN_URL moved it)
//   /host       host portal    /account  guest account
//   /api/*      serverless function (Hono API + Firebase Admin SDK)
import { execSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { build } from 'esbuild'

const out = '.vercel/output'
const run = (cmd, env = {}) => execSync(cmd, { stdio: 'inherit', env: { ...process.env, ...env } })

// Demo logins are only shown on the login page when the deployment has demo data.
const demo = process.env.SEED_DEMO_DATA === 'true' ? 'true' : 'false'

/**
 * Where the control centre is served from.
 *
 * Unset — the default, and how the platform has always shipped — builds it here with everything
 * else and serves it at /admin. Set to the origin of its own deployment, as
 * `ADMIN_URL=https://admin.bookyourgetaway.in`, it is left out of this build entirely and /admin
 * sends anyone still holding the old address to the new one.
 *
 * A setting rather than a code change, on purpose. The cutover is then one value in Vercel, applied
 * the moment the new deployment actually answers, and the way back if it does not is the same value
 * removed. Cutting the app out of this build any earlier would take the only door into the control
 * centre off its hinges and leave no way to put it back without a deploy.
 */
const adminUrl = (process.env.ADMIN_URL ?? '').replace(/\/+$/, '')
const panels = adminUrl ? ['host', 'account'] : ['admin', 'host', 'account']

console.log(adminUrl ? `▶ Building web apps (control centre lives at ${adminUrl})` : '▶ Building web apps')
run(`npx turbo run build --filter=@meridian/website ${panels.map((a) => `--filter=@meridian/${a}`).join(' ')}`, {
  VITE_SHOW_DEMO_ACCOUNTS: demo,
})

rmSync(out, { recursive: true, force: true })
mkdirSync(`${out}/static`, { recursive: true })
cpSync('apps/website/dist', `${out}/static`, { recursive: true })
for (const app of panels) cpSync(`apps/${app}/dist`, `${out}/static/${app}`, { recursive: true })

console.log('▶ Bundling API function')
const fn = `${out}/functions/api.func`
mkdirSync(fn, { recursive: true })
await build({
  entryPoints: ['apps/api/src/vercel.ts'],
  outfile: `${fn}/index.mjs`,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  // Everything, including firebase-admin, is bundled into one file (the shape Vercel runs most reliably).
  external: [],
  // Bundled CommonJS dependencies (firebase-admin, gRPC) expect require, __filename and __dirname.
  banner: {
    js: [
      "import { createRequire as __cr } from 'node:module';",
      "import { fileURLToPath as __fu } from 'node:url';",
      "import { dirname as __dn } from 'node:path';",
      'const require = __cr(import.meta.url);',
      'const __filename = __fu(import.meta.url);',
      'const __dirname = __dn(__filename);',
    ].join(' '),
  },
  logLevel: 'info',
})
writeFileSync(`${fn}/.vc-config.json`, JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 30 }, null, 2))

// Hashed assets can be cached forever; HTML must always be fresh.
const immutable = { 'Cache-Control': 'public, max-age=31536000, immutable' }

/**
 * What a browser is allowed to load on our pages. Written out rather than guessed: every origin
 * here is one the platform actually talks to.
 *
 * It is sent as Report-Only for now. A policy that is slightly wrong does not show an error — it
 * silently stops a script, a font or the payment window from loading — so it is reported first and
 * enforced once the reports are quiet. To enforce it, rename the header to
 * `Content-Security-Policy`; to see what it would block, read the browser console on each app.
 */
/**
 * The crawlers that read a pasted link to build its card. They do not run JavaScript, which is why
 * they need their own answer. Googlebot is included because a server-rendered title and photograph
 * are read sooner and more reliably than ones written by the page after it loads.
 */
const CRAWLERS = [
  'facebookexternalhit', 'facebookcatalog', 'whatsapp', 'instagram', 'twitterbot', 'slackbot',
  'linkedinbot', 'telegrambot', 'discordbot', 'pinterest', 'redditbot', 'skypeuripreview',
  'embedly', 'quora link preview', 'nuzzel', 'vkshare', 'bitlybot', 'flipboard', 'tumblr',
  'applebot', 'googlebot', 'bingbot', 'duckduckbot', 'yandexbot', 'baiduspider',
]

const csp = [
  "default-src 'self'",
  // Razorpay Checkout; Google's reCAPTCHA, which phone sign-in uses; the Google and Meta tags,
  // which only load at all once an admin has attached them on the Analytics screen.
  "script-src 'self' 'unsafe-inline' https://checkout.razorpay.com https://www.google.com https://www.gstatic.com https://www.googletagmanager.com https://connect.facebook.net",
  // Tailwind ships real stylesheets, but React writes inline styles for the client page colours.
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  // Uploaded photos, map tiles, and the stock images the demo content points at.
  "img-src 'self' data: blob: https://firebasestorage.googleapis.com https://*.tile.openstreetmap.org https://images.unsplash.com https://placehold.co https://www.facebook.com https://www.google-analytics.com",
  // Firebase sign-in and storage, the geocoder behind the map pin, Razorpay.
  "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://nominatim.openstreetmap.org https://api.razorpay.com https://lumberjack.razorpay.com https://www.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://connect.facebook.net",
  // The payment window, reCAPTCHA, and the video a listing may link to.
  "frame-src 'self' https://checkout.razorpay.com https://www.google.com https://api.razorpay.com https://www.youtube-nocookie.com https://www.youtube.com https://player.vimeo.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ')

/** Sent on every page. None of these can break a working site; the policy above is the risky one. */
const security = {
  // Two years, so the browser refuses plain HTTP to this domain long before it is asked to.
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  // Stops a browser guessing that an upload is really a script.
  'X-Content-Type-Options': 'nosniff',
  // No other site may put the control centre in a frame and click through it.
  'X-Frame-Options': 'DENY',
  // Our address never leaks to another site beyond its origin.
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  // Nothing on these pages needs a camera, a microphone or a payment handler.
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(self), payment=(), usb=(), interest-cohort=()',
  'Content-Security-Policy-Report-Only': csp,
}
writeFileSync(`${out}/config.json`, JSON.stringify({
  version: 3,
  routes: [
    // Every response carries these; `continue` lets the routes below still match.
    { src: '^/.*$', headers: security, continue: true },
    { src: '^/api(?:/.*)?$', dest: '/api' },
    { src: '^/(sitemap\\.xml|robots\\.txt)$', dest: '/api' },
    /*
     * Link previews. The apps are single-page: the HTML they are served from carries one set of
     * tags, so every stay pasted into WhatsApp showed the same generic card. Google runs the page
     * and sees the right ones; the chat and social crawlers never do, so they are sent to the API
     * to be given a small document with that page's own title, words and photograph. Only these
     * user agents are diverted — a person is served the app exactly as before.
     */
    {
      src: '^/((?:stays|destinations)/.*|[a-z0-9-]+/?|)$',
      has: [{ type: 'header', key: 'user-agent', value: `(?i).*(?:${CRAWLERS.join('|')}).*` }],
      dest: '/api/preview/$1',
    },
    { src: '^/(?:admin/|host/|account/)?assets/.+$', headers: immutable, continue: true },
    /*
     * The old address, for as long as anyone has it bookmarked. /admin and /admin/payouts both land
     * on the matching page of the new deployment rather than on a website 404, which is what the
     * catch-all at the bottom would otherwise give them once the app is no longer in this build.
     */
    ...(adminUrl ? [{ src: '^/admin(?:/(.*))?$', status: 308, headers: { Location: `${adminUrl}/$1` } }] : []),
    { src: `^/(${panels.join('|')})$`, status: 308, headers: { Location: '/$1/' } },
    { handle: 'filesystem' },
    ...panels.map((app) => ({ src: `^/${app}/.*$`, dest: `/${app}/index.html` })),
    { src: '^/.*$', dest: '/index.html' },
  ],
}, null, 2))

console.log(`✔ Vercel output ready in ${out}`)
