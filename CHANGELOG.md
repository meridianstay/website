# Changelog

Every change to Meridian Stay is recorded here, newest first. Each entry says what changed for the people using the platform, then the notable technical changes.

## 0.62.0 — 2026-12-24

### The control centre can leave the public site
Everything needed for the admin panel to be served from its own address, out of its own repository,
rather than from a folder of the website everyone can see.

- **Nothing moves until you say so.** `/admin` is built and served exactly as before while `ADMIN_URL`
  is unset. Set it to the new deployment's address and the app is left out of this build, with
  `/admin` and every page under it sending anyone who still has the old bookmark to the matching page
  of the new one. The cutover is that one setting, applied when the new address actually answers, and
  the way back is the same setting removed — not a deploy, and not a revert.
- **The old address keeps working for the people who have it.** `/admin/payouts` lands on the payouts
  screen of the new deployment, not on a website page that has never heard of it.

### Technical
- `scripts/build-vercel.mjs` reads `ADMIN_URL`; the apps it builds, the folders it copies and the
  routes it writes all follow from it. Unset, the output is byte for byte what it was.
- New `http/cors`: an allowlist of exact origins from `CORS_ORIGINS`, credentials on, no wildcard,
  and nothing at all when the list is empty — which is every deployment today. Its comment records
  the two failures that look like a CORS problem and are not: the session cookie is `SameSite=Lax`,
  so it reaches a *subdomain* of the site that set it and no further, and a panel on a genuinely
  different domain would need `SameSite=None`, which is why it belongs on a subdomain.
- `request()` takes its base from `VITE_API_URL`, empty by default so every call stays the relative
  `/api/...` it has always been. An app on its own origin is better off proxying `/api` to the API
  than calling it across origins: the browser treats it as first party, so there is no preflight
  before a write, and the session cookie stays bound to that one host instead of being widened to
  every subdomain — client microsites included.
- `sharedContent` in the Tailwind preset resolves from the preset's own folder instead of counting
  two directories up, so an app that reaches these packages through a submodule gets the same class
  names as one sitting in `apps/`.

## 0.61.0 — 2026-12-24

### The demo stays stay, and visitors never meet them
The sample content was built to be cleared before opening day. It is now kept instead, and hidden — which is what makes a demo sign-in worth anything once the site is live.

- **An ordinary visitor meets none of it.** The seed's stays are left out of search, the city and state lists, the homepage sections, "similar stays", promoted adverts, the About page's figures, the link cards that chat apps draw, and the sitemap a crawler reads. Typing a demo stay's own address gets the same answer search gave: nothing there.
- **A demo sign-in sees the lot**, and so does your own team from the control centre — which is where you go to see what is actually on the site.
- **The preview link still shows a full site.** Until opening day everyone through the shutter arrived with the preview key or is an admin, so the demo stays are shown to all of them — a preview of an empty marketplace shows a client nothing. That falls away by itself on the day, with no switch to remember, and hands out nothing extra afterwards: `?preview=1` unlocks no content it did not already have. The sitemap is the one exception throughout — a crawler has no preview to be shown.
- **Opening day no longer waits on anything.** The website used to refuse to open — by the date or by the button — while any sample content was still here, and the control centre refused to save the setting that would open it. With the stays hidden rather than cleared, both of those would have held the shutter down for good. Both are gone.
- **The clear button is still there**, for when you want the demo gone for good rather than out of sight. It takes the demo sign-ins with it.

### Technical
- New `store/demoVisibility`: the demo accounts' ids, cached for a minute, plus `dropDemo` and `isDemoOwned`. Ownership is the test for "is this the seed's?", not a flag on the record — a flag would have to be written onto listings already live on the site, and ownership is already true of every record the seed made and of nothing else.
- `seesDemo(c)` in `http/auth` decides per request: a `demo-` sign-in, an admin, or any request made while the countdown still holds the site back. Every public read defaults to hiding, so a surface nobody remembered to think about errs towards showing too little.
- `propertiesRepo.search`/`destinations`/`locations`/`similar` now share one `approved(showDemo)` read, so the filter lives in one place rather than four. `statsRepo.forAbout` caches the public and full figures apart.
- The website's homepage refetches its rows when somebody signs in or out, so a demo sign-in fills them in without a reload.
- `demoHold` is gone from `GET /api/site`, from `PublicSite`, and from the website's shutter; the launch-save refusal is gone from `contentService`. The seeding and clearing paths both drop the account cache.
- 25 tests cover both directions and the preview window, the visitor's being the one that matters.

## 0.60.0 — 2026-12-24

### Four things the server could already do, that no screen could
A survey of every panel against the API found no half-built pages and no stubs — but four capabilities finished on the server, tested, and reachable by nobody. Each had the far half already built and waiting, which is the tell: somebody meant to come back.

- **Owner GST registrations can finally be checked.** An owner enters their GST number, the host portal shows whether your team has looked at it, and the record has always carried the date — but nothing could ever set it, so every registration read as unchecked for ever. Tax invoices now lists them, the ones still waiting at the top, with the owner's name and contact beside the number so it can be checked against the person who entered it. Changing a number puts it back in the queue.
- **Payouts can ask the bank now instead of waiting for tomorrow.** A transfer sits in a queue and settles later, so "sent" is rarely the end of it. The daily job has always chased these; the screen whose own code comment said it did never had the button. It does now, and reports what moved.
- **Guest and owner conversations are readable, and your team can step into one.** Both sides already drew a message from us in its own dark bubble, labelled — the control centre was the only place with no way to send one. Searchable by guest, owner, stay or words said. Reading a conversation does not mark it read for the two people in it.
- **Notifications can be turned off.** A guest could allow them and then had no way back except their browser's own settings. Their profile now says plainly whether this browser has them on, and switches them off. Permission itself is left alone, because only the person can withdraw that and taking it away would make turning them on again impossible from inside the page.

### Technical
- The survey is worth recording: 198 API routes, every one reachable from a panel except the three cron endpoints, the iCal feed and the two SEO files, which are for machines. Of 202 client methods, four were never called from any app — the four above. No TODO or FIXME markers anywhere, no placeholder or "coming soon" screens, and no page missing from its app's routes.
- `hostRegistrations()` joins each registration to its owner by looking up only the owners who entered one, so the list stays short rather than loading every host.
- Push moved from `apps/website/src/lib/push.ts` into `@meridian/ui`, because the account panel needs the same state and the half that turns it off. The website's module re-exports it, so its own imports read as before. State is read from the browser on every view rather than remembered, since permission can be withdrawn in browser settings without the page hearing about it.
- Turning push off unsubscribes in the browser first and forgets the endpoint on the server second: in that order nothing can arrive even if the second call never lands.
- `adminApi.saveHomepage` is gone. The `homepage` setting is a legacy bridge whose hero wording seeds the builder's first slide for a site that has never saved a layout; once one is saved those fields render nowhere, so a screen writing to them would have looked like it worked and changed nothing. The setting itself stays — `withHomeDefaults` still needs it.

## 0.59.4 — 2026-12-16

### A preview link to hand out, and no demo stays on the website when it opens
The site is full of sample content — fifteen invented farmstays, their bookings and their reviews — which is exactly right for showing the place round and exactly wrong the moment a real visitor is let in, because an invented stay can be booked.

- **A preview link, ready to copy**, at the top of Launch countdown. Send it to a listing owner who wants to see their page, or to anyone being shown round: it opens the whole website, demo stays and all, while the public still sees the countdown. Whoever holds it stays let in on that browser until they visit the same address with `?preview=0`.
- **The control centre now says what demo data is on the site** — "15 listings, 28 bookings and 16 demo accounts" — instead of leaving you to guess.
- **One button removes it**, and only it. Records belonging to a demo account go; a real host's listing, real accounts, the website's own content, pages, settings and enquiries all stay. It cannot be undone, so it asks first.
- **The website will not open while any of it is left.** Not by the button, which greys out; not by moving the date to yesterday, which the server refuses with the reason; and not by the opening moment coming round on its own, because the server holds the shutter down and the page says "Opening shortly" instead of counting to zero.

A day late is recoverable. A marketplace of fictional farmstays, in front of the first people who ever came, is not.

### Technical
- The clearance is scoped, not wholesale. "Reset demo data" next door wipes every listing and books a fresh set — right for a client preview, ruinous the week before opening if a real host has already been onboarded. The new one starts from the accounts whose `uid` begins `demo-` and takes only what hangs off them: their listings (and each listing's nights), the bookings and reviews on those listings, their wishlists, adverts, the seeded coupons, and the accounts and phone sign-ins themselves.
- Enquiries in Messages are deliberately left alone. A real visitor's "tell me when you open" sits in the same collection as the seeded ones and no rule separates them; a fake enquiry in the control centre is an annoyance, a deleted real lead is not.
- The seeded coupon codes were hoisted out of the seeding loop and exported, so the clearance finds them by the same list that created them rather than a second one kept by hand.
- Unlike the demo reset, clearing is not gated on `SEED_DEMO_DATA`. A site most needs clearing on the day that flag is turned off, and a safeguard you cannot reach when you need it is no safeguard. What it can reach is bounded instead.
- `demoHold` on `GET /api/site` is computed, not stored, and cannot be edited: true only when the countdown is on, its moment has passed, and a `demo-` account still exists. The existence check is one indexed read asked only in that window — a site already open has no countdown to lift, and a held one is shut anyway — so ordinary traffic pays nothing for it.
- The countdown is not drawn while that hold is up. It would read all zeroes, and its own "let them in when it reaches zero" reload would have fired every second and trapped the visitor in a reload loop.

## 0.59.3 — 2026-12-16

### The website holds behind a coming-soon page until it opens
The domain is live but the marketplace is not meant to be yet. Anyone arriving now gets a photograph, the name, a sentence about what is coming and a clock counting down to the fifteenth of January 2027 — not a half-finished shop.

- **A countdown to the opening**, in days, hours, minutes and seconds, that stops needing anybody at midnight: the website opens itself when the moment passes, because it compares the time to the date rather than waiting to be told.
- **A way to be told.** A visitor can leave a name and an email, which arrives in the control centre as an ordinary enquiry under "Tell me when you open", so there is one list rather than two.
- **Owners can still come in.** The page carries a line for anyone who wants to list a place, pointing at the host portal, which is not held back — there is no reason to turn away the supply side while the shopfront is shuttered.
- **The control centre decides all of it.** Launch countdown sits at the top of Settings: switch it on or off, move the date and time, turn the clock or the email box off on their own, and rewrite every line of the page. A green **"Open the website now"** button opens the site in one click without touching the date, for the day you decide not to wait.
- **A banner says which it is** — amber and "closed to the public, it opens by itself on Friday, 15 January 2027", or green and "open to the public" — so nobody has to work out the state from a toggle.
- **Admins are never locked out.** A signed-in admin passes straight through to the real website, `/login` always answers, and `?preview=1` opens the site for anyone you send it to and stays open until `?preview=0` closes it again. Useful for showing a listing owner their page before the doors open.
- **Client websites are not held.** A property owner's own site on their own domain is their business, and it goes on answering.

### Technical
- The holding page is a **shutter over the shopfront, not a lock on the door**. The marketplace code still ships in the browser bundle and the API still answers every request, so anyone who cares to look can see both. It exists to stop a visitor forming an opinion of an unfinished site, not to keep a secret.
- `launch` is a public setting, because the first thing the website has to know is whether it is open. It is read from `GET /api/site` with the rest, so there is no extra request before the first paint.
- The date is validated as a real one. `Date.parse('2027-02-31T00:00:00+05:30')` does not fail — JavaScript rolls it forward to 3 March — so a typed `2027-02-31` would have opened the site three days late with nothing said. The saved day is now round-tripped back through its own month and rejected if it moved.
- The moment is an IST moment, built the same way every other date in the platform is, so the opening does not drift with the reader's timezone.
- The countdown reloads the page when it reaches zero rather than revealing the site in place, so the visitor gets the website as it is actually served.
- The clock's digits are hidden from screen readers and a sentence announced politely in their place, rather than reading four numbers out loud every second.

## 0.59.2 — 2026-12-12

### "How it works" is now a page, not a wall of text
It was four headings and nine paragraphs, and it answered almost nothing a person actually wants to know before handing over money. It is now built: a drawn page with photographs, numbered steps and the awkward parts said out loud.

- **Four steps for a guest**, from searching to the key in the door, each illustrated and each describing what really happens — including that only genuinely free dates come back, and that you can ask the owner a question before you book rather than after.
- **The two ways to book, side by side.** Instant book confirms when you pay; a request goes to the owner, who has 24 hours, and nothing is taken from your card unless they accept.
- **"What you pay, and what comes back"** — the part most sites bury. No booking fee, prices readable in your own currency, how a refundable deposit is held and returned, and what a cancellation actually refunds.
- **Four steps for an owner**, ending with the plain statement that we are paid only when they are.
- **"Why you can trust it"** — reviews only from completed stays, a person reading every listing, cards never touching our systems, and deposits held by us rather than the owner.
- **Six real questions** answered, and a way to ask a seventh.

The page tells the truth about the site it is on: with online payments or deposits switched off in the control centre, the deposit wording changes to match what would really happen rather than promising something that is not running.

### Technical
- `/how-it-works` is a built route rather than an admin-editable content page. It explains a sequence, and a sequence reads as numbered steps beside a photograph, which the generic page template cannot draw.
- The figures in the copy are imported, not typed: the hours an owner has to answer a request come from the same constant the booking service runs on, and the deposit window from the control centre's own setting. Where a number can be changed by an admin, the page describes the arrangement and leaves the number out, so it cannot quietly start lying.
- The page is listed in `/sitemap.xml` and on `/sitemap` by hand now, beside About and Contact, so taking it out of the content pages does not take it out of search.
- A one-time cleanup removes the stored `how-it-works` page from sites that already have one. Left alone it would sit in the control centre as an editable page whose edits never reach the website, because the route answers first.

## 0.59.1 — 2026-12-11

### The homepage opens on one full screen, and the name reads in full
- **The header and the hero are now exactly one screenful**, whatever the screen. The first row of stays starts below the fold instead of peeking over it. The height is measured, not guessed, so the announcement bar wrapping to two lines on a phone does not throw it out.
- **The search panel left the header on the homepage.** It was the second search box on that screen, and the room it took was room the business name needed.
- **"BookYourGetaway" was being served as "BookYourGeta…"** on a 1440px screen. The header's right-hand side cannot shrink, so the squeeze was taken out of the name. Now the name holds its ground and the search pill gives instead — it is built to trim its own labels. A very long business name on a client site is still capped so it cannot push the row off the page.
- On a phone the hero's slide dots step aside and the spacing tightens, so the whole search form sits above the floating navigation bar rather than under it.

### Technical
- `--chrome`, the measured height of the announcement bar plus the header, is published by the layout and read by `.h-screen-below-header`. A `ResizeObserver` keeps it true through a rotation, a font change, or the announcement bar arriving with the settings after the first paint.
- The hero's height uses `svh`, not `dvh`: the fold then lands in the same place whether or not the phone's address bar is retracted, instead of the picture resizing under the reader's thumb as they scroll.
- The header asks the page whether it is already showing a search rather than matching on the path, so a hero with its search turned off in the control centre keeps the header's.

## 0.59.0 — 2026-12-10

### Damage deposits, held by us instead of handed over in cash
A guest used to give the owner ₹5,000 at the door and hope to get it back. No record, no receipt, and nobody to ask when it did not come back.

- **The deposit is taken with the booking and held by BookYourGetaway**, never by the owner. The checkout spells it out: the stay total, the deposit as its own line, and *You will be charged ₹42,500, of which ₹5,000 comes back.*
- **It comes back on its own.** The owner has 48 hours after check-out to claim. If they do not — which is almost every stay — the nightly run gives the whole thing back without the guest having to ask anyone.
- **A claim is a request, not a payment.** The owner says how much and what for, with photographs. The guest reads exactly what was written and either accepts it, which settles it there and then, or asks our team to look into it.
- **Our team sees both sides.** Settings → Deposit claims puts the owner’s claim and the guest’s answer beside each other with the photographs, and awards anything from nothing to the whole amount. Whatever is not awarded goes straight back.
- **Cancelling always returns the deposit in full**, whatever the stay itself refunds. There is nothing yet to have damaged.
- **Settings → Damage deposits** switches the whole thing on or off, sets the claim window and caps what any one listing may hold. Off puts deposits back to cash at the door, and the listing page says so in those words.

### Technical
- A deposit is not revenue and is kept out of `totalMinor` entirely: it carries no commission and no GST, and never reaches a payout unless a claim is upheld. The card is charged the sum; everything that becomes an invoice line or an earning uses the stay alone.
- A deposit counts as held only once the money is really captured. On a request that may still be declined, an authorisation is not money anybody is holding.
- The deposit service decides what happens; the booking service is handed in as the only thing that can move money or write to a guest, so the two do not import in a ring.
- Claim photographs are uploaded to their own folder, apart from a listing’s gallery, because they are evidence in a dispute.
- 26 tests cover the arithmetic and the window, holding and the cap, the automatic return, cancellation, and every path a claim can take — including an owner who claims too late, a stranger claiming against someone else’s booking, and a guest trying to answer twice.

## 0.58.0 — 2026-12-10

### Prices in a guest’s own currency
Every price on the site read in rupees, and the currency button in the header said so and offered nothing else. A traveller in Dubai or London had to open a converter to find out what a stay cost.

- **The currency picker works.** Eight currencies out of the box — dollars, euros, pounds, dirhams, riyals, Singapore and Australian dollars alongside rupees — and the choice is remembered in that browser.
- **Listings, search, the map pins, the stay page and the quote** all read in the chosen currency. So does a client’s own website, which gets the same picker in its header.
- **Anywhere money actually moves stays in rupees.** The amount on the Pay button, the booking confirmation, the invoice, Trips, Payments, host earnings and payouts are the figures that leave and reach a bank account, and converting those would be a lie. Where a quote is converted, the rupee total is spelled out under it: *You will be charged ₹37,500.*
- **A guide price says how old it is.** The rates are fetched once a day; the picker says when, and calls the converted figures a guide rather than a price.
- **Settings → Currency** chooses which currencies are offered and the margin added to the market rate — a card charged abroad costs a little more than the mid-market rate, so a guide without a margin always reads lower than the guest’s statement. It can be switched off entirely, which puts the whole site back in rupees.

### Technical
- Rates come from a public service with no key, refreshed by the nightly job. A refresh that fails keeps the rates already stored rather than replacing them with the built-in table: yesterday’s rate is a better guide than a year-old one, and the guest is already told how old it is.
- A development machine and the test run never call the rate service, so an offline laptop does not wait out the timeout on every run and no test depends on somebody else’s uptime.
- A rate service answering in a shape we do not recognise, or with fewer than four usable rates, is refused whole rather than read in part.
- 22 tests cover the conversion and rounding, the fallbacks, the margin, reading the service’s answer, and what happens to a currency code arriving from a query string.

## 0.57.0 — 2026-12-09

### Reviews belong on the client’s own website
A guest who found a stay at the client’s own address, booked there and stayed there was then emailed a link to the marketplace to write their review. Their words landed on our page rather than the one their host paid for.

- **The review invitation now goes to the client’s own site** when the stay belongs to a client who has one. Everyone else still goes to the marketplace listing, exactly as before.
- **A guest can write the review there**, on the client’s page, in the client’s own colour — the same box the marketplace uses, with nothing to click through to.
- **Reviews** is a new menu in the client portal: every review of their stays, newest first, with a filter for the ones nobody has answered.
- **The owner can reply.** The reply appears under the review on the marketplace and on their own website, and can be edited or taken down again — a public answer written in haste should not be permanent.
- **The client’s page shows four reviews and offers the rest** rather than quietly stopping at four.

### Technical
- A reply is stored on the review itself and merged in on the way out, so reviews written before owners could answer need no migration.
- The invitation looks a client’s website up once per client per nightly run, not once per booking.
- 5 tests cover who may reply, what an owner may see, editing and withdrawing a reply, the length limit, and the address an invitation is sent to.

## 0.56.0 — 2026-12-06

### A guest can ask the owner a question
A guest who wanted to know whether the pool is heated in December had nowhere to ask. The only way to reach an owner was to book first, or to find a phone number somewhere outside the platform.

- **"Ask a question" sits under the owner's card on every stay.** One box, one send; the first message opens a conversation with that owner about that stay, and every later question about the same stay continues it rather than starting a new one.
- **Messages** is now a menu in the guest's account and in the client portal, listing conversations newest first, each with the stay it is about, the other side's name, the last line said and a count of what has not been read.
- **The owner is notified** the way every other message is sent — email, SMS or WhatsApp, whichever that site has switched on for the new `message.received` event — so a question does not sit unseen until the owner next signs in.
- **Contact details are hidden until a booking is confirmed.** A phone number, an email address, a UPI id, and a number spelled out in words are covered over; the sender is told so plainly rather than having it done behind their back. Nothing is blocked or reported. Once the guest has a confirmed stay the covering stops for good, since by then both sides have each other's details anyway.
- **The admin can read any conversation** from the control centre without marking it read for either side, which is what a dispute needs.

### Technical
- `messageThreads/{propertyId-guestId}` with a `messages` subcollection; one thread per guest per stay, so the id is derivable and a conversation cannot be duplicated by two simultaneous first messages.
- Unread counts are moved with `FieldValue.increment` rather than read-then-written, so two messages arriving at once both count.
- Masking is a pure function over the text (`packages/shared/src/messages.ts`) applied on the way out, not on the way in: the original is stored, so unmasking on booking needs no rewrite of history.
- 15 tests cover the masking rules, who may read a thread, the unread counts, admin reading without clearing, and unmasking when a booking is confirmed.

## 0.55.0 — 2026-12-05

### Messages on WhatsApp
Booking confirmations went by email and SMS. In this market WhatsApp is read and email often is not.

- **Settings → Notifications → WhatsApp** takes Meta's Cloud API: the phone number id, a permanent access token and the language your templates are registered under. Leave it off and nothing changes.
- **Each message can be switched on for WhatsApp separately**, alongside Email and SMS, and names the Meta-approved template it should send plus which values fill that template's `{{1}}`, `{{2}}` and so on — written with the same words the email and SMS wording already uses.
- **WhatsApp will not carry a message a business writes itself**, so a name Meta would reject is caught when it is saved, and switching the channel on without naming a template is refused rather than silently sending nothing.
- **Send a test to yourself** using Meta's own `hello_world` sample, which every account has from the day it is created — so the setup can be checked before any template of your own has been approved.
- Every WhatsApp message is written to the same log as email and SMS, with the number covered bar its last four digits.

### Fixes
- **A saved message written before a channel existed read that channel's settings as undefined.** Templates were merged a whole one at a time over the defaults, so one stored by an older release lost any field added since. Each template is now merged over its own default, which is how the WhatsApp fields appear on a site that has already saved its wording.

### Technical
- Only Meta's Cloud API is wired up. A reseller — Gupshup, AiSensy, Twilio — would slot in beside it the way the two SMS gateways do; one integration done properly beats two half-done.

## 0.54.0 — 2026-12-05

### Payouts can be sent from the panel
Payouts were worked out here and then typed into a banking app by hand, which does not survive the first fifty clients.

- **Settings → Payments** takes a RazorpayX account number. With it filled in, the Payouts screen grows a **Send now** button; leave it empty and everything works exactly as it did, as a record of transfers made by hand.
- **The money goes where the client said**, by UPI to a UPI id, or IMPS to a bank account — NEFT above ₹2,00,000, which is where IMPS stops.
- **A payout is never sent twice.** RazorpayX takes a transfer into a queue and settles it later, so the reply to sending one is rarely the end of the story: its id is written down, and a payout already with the bank is asked after rather than sent again.
- **The nightly job asks the bank what became of them**, moving each to Paid with the UTR a client can trace, or to Failed with the bank's own reason. The client is told only once the money has actually left.
- **Changing where the money should go throws the old account away.** The account held at RazorpayX points at a particular bank or UPI id; a client who moves bank gets a new one, or the next payout would quietly go to the previous account.

### Technical
- `payoutGateway.ts` mirrors the payments gateway: a real RazorpayX implementation, an interface, and a setter so tests can replace it. Sends carry an idempotency key, which is what stops a retry paying a client twice when the first reply was lost.
- 13 tests cover sending, settling, bouncing, reuse of a client's account, a changed bank, a gateway that will not answer, and the case where nothing is set up.

## 0.53.0 — 2026-12-05

### Seasons, festivals and weekends can cost what they are worth
An owner could set one nightly price for the whole year. In a market this seasonal that left money on both sides of the table — too dear in the monsoon, far too cheap at Diwali.

- **Listing editor → Seasons and weekends.** Name a stretch of dates, give it a nightly price, and choose which nights of the week it covers: leave the days empty for a season, or pick Friday and Saturday for a weekend rate.
- **A night takes the price of the last season that covers it**, so a narrow period written underneath a broad one wins — Diwali beats the winter season without having to carve the winter season around it.
- **The guest is quoted per night.** The booking box and checkout price from the same seasons the API charges from, so the figure shown is the figure taken, and the breakdown names the season a night came from.
- Extra-guest charges follow what the nights actually cost rather than the everyday rate.
- A stay with no seasons set is priced exactly as it always was.

## 0.52.0 — 2026-12-05

### A link to a stay finally looks like that stay
- **Pasting a stay into WhatsApp showed the same generic card as every other page.** The apps are single-page: the HTML they are served from carries one set of tags, and the chat and social crawlers do not run JavaScript, so they never saw the ones the page writes for itself. They are now served a small document written on the server with that page's own title, photograph and words — the stay's name and town, what a night costs, how many it sleeps and its rating.
- Destination pages and published content pages get their own cards too, and a client's own website is described by their business name rather than ours.
- Only crawlers are diverted — WhatsApp, Instagram, Facebook, X, Slack, Telegram, Discord, Pinterest, Reddit and the search engines. Everyone else is served the app exactly as before.
- A stay that is not live is never described to a crawler, a stay's own words cannot break out of a tag, and a long description is trimmed on a word boundary to something a chat will show whole. A preview that fails for any reason falls back to the site's own card rather than a broken link.

## 0.51.2 — 2026-12-05

### Fixes — paying for a plan
Four faults in the same place: what a client was given on payment was decided separately from what they were charged.

- **A client could pay for the cheapest plan and be given the dearest.** The plan granted on payment was read from `planId` in the request body — the client's browser — while the money had been taken for whatever plan the order was raised for. Paying ₹999 for Single stay and sending `planId: "pro"` at confirmation granted Everything, worth ₹4,999. The plan and the price are now recorded against the order when it is raised, and the browser's `planId` is ignored entirely.
- **A client could pay for a dearer plan and be given a cheaper one.** Where the browser sent no `planId` and the client had never subscribed before, the code fell back to a hard-coded `'single'`. Paying ₹1,999 for Multiple stays granted the ₹999 plan.
- **The books recorded the wrong amount.** Each year was written down at today's list price for the plan granted, rather than the price actually charged. A price changed between order and payment was recorded wrongly.
- **A retried confirmation was refused instead of answered.** The check for a payment already used sat after the check on the pending order, which the first confirmation had already cleared — so a browser retrying after a lost reply was told the order did not belong to the account, which reads to a client like a payment that failed. It is now idempotent: the same payment buys one year and says so.

### Fix — changing plan mid-year
- **Paying for a cheaper plan withdrew entitlements already paid for.** A client on Everything with ten months left who bought Single stay had their plan replaced and lost the page editor they had paid ₹4,999 for — while also paying ₹999 for the privilege. Moving up is still allowed and adds a year onto what is left; moving down is now refused at checkout, before any money is asked for, and waits until the current year ends.

### Technical
- `Subscription` gained `pendingPlanId` and `pendingAmount`, set when the order is raised and cleared when it is granted.
- An order raised before those were recorded is not guessed at. The client is told their payment went through, that nothing further will be charged, and to send the payment id so the team can record the year by hand.
- Seven tests cover the path, including the two cases that used to pay for one plan and deliver another.

## 0.51.1 — 2026-12-01

### Fixes
- **The header pushed every page sideways at two common widths.** Nothing in the top bar was allowed to give way, so when it did not fit, the page grew instead — and a horizontal scrollbar appeared on every page of the site.
  - **Around 1024px**: the wide header switches on at a viewport of 1024px, but a vertical scrollbar takes its own width out of the room the row actually has. The wide layout arrived with 8 to 17 fewer pixels than the breakpoint promised, and overflowed by them. The search pill now gives way instead, and "Download app" and "List your property" show as icons until there is room for their words — so between 1024 and 1280 the pill keeps its own wording rather than squeezing all three of its labels down to two letters each.
  - **On a phone**: the logo alone wanted 209 of the 343 pixels available and refused to shrink. It now shrinks and cuts off cleanly, which also protects a client's own site when their business name is a long one. The mark beside it never shrinks, so the logo stays recognisable.
- Checked at 320 through 1440 across all four panels: the page no longer scrolls sideways at any of them.

## 0.51.0 — 2026-12-01

### A real Investors & partnerships page
`/investors` was one sentence telling people to use the contact form. It is now a page that answers the questions an investor or a partner actually arrives with.

- **Where we are today** reads the platform live: live stays, owners, destinations and states, counted the moment the page opens. They are the real figures, which at this stage are modest, and the page says so rather than dressing them up.
- **The problem** and **the business**: the two revenue lines — annual subscriptions at the prices we actually charge, and commission on the free plan only — and why a paying owner keeps the whole value of every booking.
- **The product** lists only what is built and demonstrable today: the marketplace, a website per owner, two-way calendar sync, GST invoicing under the owner's own registration, payments and payouts, and analytics for both sides. Nothing planned is listed as though it exists.
- **Partnerships** sets out four tracks — property groups, travel agents, tourism boards, and technology and payments — each saying who it is for and what we would actually do together.
- **Before you ask** states plainly that we are early, that the figures an investor really wants are not on a public page, and that nothing on the page is an offer of securities.
- Contact links arrive with the right subject already chosen, so nobody has to find "Partnerships & investors" in a list. Any page the control centre still has written under `investors` is shown at the foot of the page, so editing it is not a dead end — except the old one-line stub, which the page's own contact band already replaces.

### Technical
- There is no funding history, revenue figure, growth rate or projection anywhere on the page. Every number is read from the platform as it stands or is a price we charge.
- `/contact` accepts `?topic=`, so any page can send someone there with the subject filled in.

## 0.50.1 — 2026-12-01

### Fixes
- **Calendar sync in the client portal showed nothing but an error.** The secret behind a stay's export link — the link other platforms read your dates from — is kept alongside the calendars you have connected, because it belongs to the same stay. It is not a calendar: it has no name, no address and no status. It was being listed as one, so the page was handed a row it could say nothing about and the whole screen went blank, whether or not the client had ever connected anything.
- The export link is now left out of every list of calendars, so it can no longer be read, synced or removed as if it were one. Counts of connected and failing calendars in the control centre and on the client's dashboard were inflated by it in the same way, and are right again.
- A connected calendar whose status this page does not recognise now shows as unknown instead of taking the screen down with it.

## 0.50.0 — 2026-12-01

### BookMyGetaway is now BookYourGetaway
- The name is changed everywhere it appears: page titles and link previews, all four panels, every email and SMS, the installable-app name, the Hindi, Marathi and Gujarati dictionaries, and the wordmark, which now reads **BookYour**Getaway. The logo itself is unchanged.
- Client websites move to `<business-name>.bookyourgetaway.in`.

### Fixes
- **A site still on the very first name would have been stranded.** The rename carries a saved wordmark forward, but it did so by matching a list of literal name pairs — and each rename swept that list along with everything else, so after the last one the entry for the original name no longer said the original name. It now joins the two halves and compares them against the names the platform has traded under, which catches every spelling at once, and a test pins each one.
- **The wordmark is now split before the text is swept.** The sweep rewrites any old name it finds, which turned the two halves into a single word and left the split with nothing to recognise.
- Codes guests quote on the phone keep the `BMG` prefix: a code is not the name, and changing it would strand codes already printed and quoted. Say the word if you want `BYG` on new ones.

## 0.49.1 — 2026-12-01

### Fixes
- **Website content → Logos, tab icons and preloaders was overflowing its card.** Three picture fields share one narrow column there, and each one laid its preview and its buttons side by side — the preview alone ate the column, so the Upload button and "Paste a link instead" spilled out past the card's edge and were cut off. In a narrow column the preview now sits above its buttons, the buttons read "Upload" and "Paste link", and nothing escapes the card at any width. The same field is used by the About us and homepage editors, which were cramped in the same way and are fixed with it.

## 0.49.0 — 2026-12-01

### Analytics, in the control centre and in every client's portal
A new **Analytics** menu in both panels: who comes, what they look at, and what it turns into.

- **The counting is our own and needs nothing attached.** Each page sends one short beacon and the API adds it to that day's totals. No address, no name, no visitor id, no trail of one person through the site — only how many. A second page the same day is another view but not another visitor.
- **The control centre** sees the marketplace and every client beside it: visitors, pages viewed, bookings, guest payments, how many visitors go on to book, pages per visitor, visits to clients' own websites and how many arrived from a search engine — each against the period before it. Then traffic over time, bookings and money over time, where visitors came from, what they were using, the busiest pages, every listing ranked by views against what it actually booked, and every client ranked by what they earned.
- **Each client** sees the same shape for themselves: their own website's traffic, their pages, their sources, and **their stays ranked by views** — counted on their own website *and* on the marketplace, because a stay found through the marketplace is theirs too. Their bookings and payments come from their own records.
- **Search engines**: addresses in sitemap.xml, live listings, published and draft pages, listings whose description is too thin for a search engine, listings with no photo, which engines sent visitors, and whether Search Console is verified.
- **Google and Meta attach under Settings → Analytics**: a GA4 measurement id, a Meta pixel, a Tag Manager container and a Search Console token. Each loads only once its id is saved, and an id in the wrong shape is refused rather than quietly stored — a wrong id loads a tag that silently does nothing, which looks exactly like working analytics until someone goes looking for the reports weeks later. The charts work whether or not any of them is switched on.
- Counting can be switched off entirely, and clients' own websites can be left out of it separately. Daily counts are kept for as long as the control centre says and swept up by the nightly job.

### Technical
- `analyticsDays/{scope}__{date}`: one document per scope per day, added to by increments rather than read-then-written, so two pages loading at the same moment cannot lose a count between them.
- **Whose numbers a visit lands in is decided from the address the browser actually came from, never from the beacon.** One client's site cannot be made to write into another client's figures.
- `POST /analytics/collect` always answers 204 and never explains itself: a page should not learn from the reply whether counting is on, and a blocked beacon must never show a visitor an error.
- Paths travel as map keys with their slashes preserved, so `/destinations/coorg` is reported as a path rather than as a mangled key.
- The charts are hand-drawn SVG in `packages/ui`, shared by both panels. No charting library: these are a handful of shapes, and any library able to draw them would be larger than every page that uses them put together.
- The Content-Security-Policy now admits the Google and Meta tag hosts, which it would otherwise have blocked silently.

## 0.48.1 — 2026-10-29

### Fixes
- **The name is written `BookMyGetaway`, with no spaces.** 0.48.0 spelled it "Book My Get Away" across every page, panel, email and document; it is now closed up everywhere — page titles and link previews, the installable-app name, every email and SMS, all four panels and the Hindi, Marathi and Gujarati translations.
- **The wordmark closed up with it.** It is drawn in two colours from two settings, a name and an accent, which used to be joined with a space; they now run together, so the logo reads **BookMy**Getaway in green and gold. The preloader that paints before any JavaScript runs was spelled out by hand and has been closed up too.
- The rename of a site that had already saved its own content now recognises **both** spellings, so a site that took 0.48.0 before this fix is carried the rest of the way rather than being left half-renamed.

## 0.48.0 — 2026-10-29

### Meridian Stay is now Book My Get Away
The platform has been renamed. The name is gone from every page, panel, email, document and icon.

- **A new logo**: a white sun rising between two dark-green peaks on the brand's green-to-gold square. It replaces the sprout everywhere it appeared — the browser tab icon on all four panels, the phone and desktop home-screen icons, the preloader that draws itself before any JavaScript runs, and the loading mark inside the apps. The wordmark is **Book My** in green with **Get Away** in gold, and still comes from Branding in the control centre, so it can be replaced with an uploaded logo at any time.
- **Everything visible was renamed**: page titles and link previews, the homepage, About us, Help, Terms, Privacy, the cancellation and trust pages, every email and SMS, the host and guest portals, the control centre, the installable-app name, and the Hindi, Marathi and Gujarati translations.
- **Client websites** now sit at `<business-name>.bookmygetaway.in`, and the co-branding line on a client's own site reads "in association with Book My Get Away".
- **Codes guests quote on the phone** changed with the name: a stay is now `BMG007` and a booking `BMG-7K3F9Q`. **Codes already issued keep working** — an old `MS007` typed into search still finds its stay, and every booking made under the old code is untouched.
- **Tax invoices** are now numbered `BMG/26-27/0001`, continuing the same unbroken serial within the financial year.

### What was deliberately *not* renamed
- **The registered company name on tax invoices.** A trading name is not a company name, and a GSTIN belongs to the registered one. The GST settings are skipped by the rename and only the invoice prefix moves; change the legal name yourself in the control centre if and when the company is actually renamed at the registrar.
- **Invoices already issued.** A tax document is never rewritten after the fact.
- **Internal identifiers** — the npm workspace names, the Firebase project and the browser storage keys. Nobody sees them, and renaming them risks the build and the deployment for no visible gain.

### Technical
- `contentRepo.renameToBookMyGetAway` does the half that defaults cannot: every setting and page the control centre has ever saved is stored, and a stored value beats a default, so a site that had saved its footer, homepage or About page would have gone on showing the old name forever. It rewrites the name wherever it is stored as text, leaves the wording around it alone, splits the stored wordmark into the new name and accent only where it was still the old pair, moves the invoice prefix only if it was still the old default, and writes nothing to a document it did not change — so running it twice is a no-op.
- `parsePropertyCode` accepts both the new and the old prefix.

## 0.47.0 — 2026-10-29

### A real account for guests
The guest account had three pages — trips, wishlist, profile. It now has seven, grouped the way a traveller thinks, and the things that already existed but were hidden one click deep are now pages of their own.

- **Overview** is the new front door. What needs the guest comes first — a payment not finished, a request still with an owner, a stay waiting to be reviewed — then **the next trip** as a card with a countdown ("In 6 days"), where it is, when, the check-in time, the total, the exact address and the owner's number once the booking is confirmed, and buttons to the booking, the stay and a call. Then what their travelling adds up to: trips taken, nights away, spent with us, stays saved. Then what is coming up, where they have been, and their wishlist.
- **Trips** keeps every booking but no longer in one long list: **Upcoming, Waiting, Past and Cancelled** tabs, each with its count, plus a search across stay, place and booking code. A payment that needs finishing can't be buried at the bottom any more.
- **Payments and invoices** is new. Paid to date, refunded, GST charged and how many tax documents — then **every invoice and credit note** with its number, date, what it was for, who raised it (the owner or Meridian), the taxable amount, the GST and the rate. Refunds are listed with what was paid and what came back. Before this, an invoice could only be reached from the one booking it belonged to.
- **Reviews** is new, and a review is now written **in the account**, not on the stay's page: the stays waiting for one, each with the star ratings for the property and the service and a few words, and underneath everything already written, exactly as other travellers see it — including a note where our team has hidden one.
- **Help** is new: the questions guests actually ask, each answered properly and pointed at the page that solves it, the policies in full, and a message straight to the team with the booking code asked for up front.
- **Profile** gained how you sign in, when you joined, a sign-out, and a plain account of what Meridian keeps about you and what owners can see.
- The bottom bar's **Trips** tab now goes to the trips page rather than the panel's front door, and the account menu on the website offers the overview and payments too.

### Technical
- `GET /account/invoices` and `GET /account/reviews`: a guest's own tax documents and reviews. Invoices are read through their bookings rather than stored against them, so a guest can never be handed someone else's document; `invoicesRepo.forBookings` batches the booking codes because Firestore takes at most thirty values in an `in`.
- `reviewsRepo.byAuthor` returns a review with the stay it was about and whether it is on show. `MyReview` lives in the shared types so the API and the client can't drift.
- `contentRepo.pointTripsTabAtTrips` moves a stored bottom tab still set to `/account` onto `/account/trips`; one an admin has pointed elsewhere is left alone.
- `bookingPaid` in the shared package is now the single rule for whether a booking's money has been taken, because the overview and the payments page both show that figure and were about to disagree: one counted payment states, the other booking states, and in test mode they differed by the whole ledger. Bookings made while payments are in test mode are counted, and the payments page says so rather than quietly presenting them as money taken.
- Only icons already in the trimmed Font Awesome subset are used, so nothing renders as a blank square.

## 0.46.2 — 2026-10-29

### Fixes
- **The website's footer had been showing v0.37.0 since that release**, through nine versions of real work. The number lives in one file that is edited by hand at each release, and the edits had been silently missing it. It now reads correctly, and a test checks at every build that the platform version matches the newest entry in this changelog, that no panel claims to be newer than the platform, and that none has been left behind for a run of releases.
- The other three numbers were right all along. Each panel carries **its own** version, bumped when that panel changes — so the control centre and host portal on 0.46.0 and the guest account on 0.45.0 are each showing the last release that actually touched them, which is what they are for.

## 0.46.1 — 2026-10-29

### A way through to the client's own website
- A stay on the Meridian marketplace run by a client who has their own website now says so under its name — their logo, **"Run by ‹their business›"**, and a link straight to that stay on their own site, opening in its own tab so the search results stay where they were.

## 0.46.0 — 2026-10-29

### Clients invoice their own guests
The property belongs to the client, so the bill for staying in it should come from them. It now does.

- **Host portal → Tax invoices** is where a client enters their GST registration — their GSTIN, the name it is in, and the state. From the next booking onwards their guests are invoiced **under their own name and GSTIN**, automatically, with no step for them to remember.
- **The tax split follows whoever is supplying.** A client registered in the same state as their property charges CGST and SGST; before, the same stay showed IGST because it was being compared against Meridian's state. Nothing about what a guest pays changes.
- **A client who isn't registered is invoiced for by Meridian**, exactly as before. That is the right arrangement for an owner below the registration threshold, and it needs no decision from them.
- The same page shows them every invoice raised for their stays, **marked with whose it is** — theirs to file, or Meridian's — with what is taxable, what tax was collected, and a link to each document.
- **Registering later never rewrites the past.** Bookings invoiced by Meridian before a client registered stay exactly as they were, and the page says so plainly. A credit note is always raised by whoever raised the invoice it reverses.
- A GSTIN is checked before it is stored, including against the state it claims — the first two characters of a GSTIN *are* the state, so a mismatch means one of the two is wrong. Changing the number puts the registration back in your team's queue to look over, and **Control centre → Tax invoices** now shows which registration each document was raised under.
- Your team can still override all of this and invoice everything itself, if an accountant says so.

## 0.45.0 — 2026-10-28

### GST invoices
- **Every paid booking now gets a tax invoice**, and every refund a credit note. The guest finds it under their trip; the host and your team can see it too; nobody else can.
- **Control centre → Tax invoices** is the register your accountant files from: every document raised, by month, with taxable value, CGST, SGST and IGST added up and credit notes subtracted.
- **The tax is worked out of the price, not added to it.** A guest pays exactly what they were quoted — the invoice shows what that total was worth and what tax was inside it. Nothing about what guests pay changes.
- **The rate follows what a night costs**, and the split follows where the stay is: a stay in your own state is CGST and SGST, one anywhere else is IGST. Place of supply is taken from the listing's state.
- **An invoice is written once and never touched again.** Change a rate tomorrow and last month's documents are untouched — which is the point of them. Numbers run from one each financial year with no gaps, taken inside a transaction so two bookings paid at the same instant can never share one.
- Nothing is raised until you fill in your registration and switch it on, and **nothing can be backdated**: bookings taken before that have no invoice, because one cannot honestly be given a number from a month that has closed.

### Two things only your accountant can settle
- **The rates.** It is set up with 5% up to ₹7,500 a night and 18% above, the structure in force since 22 September 2025 — but rates move, and the slabs are editable for exactly that reason. Confirm them before switching invoicing on.
- **Who the law says is supplying the stay** — Meridian as the platform, or the host. It is recorded as a setting and the default is the platform, which matches how the money actually flows here, but it depends on whether a given host is registered and it changes who pays what. There is a setting for it; there is no way for software to decide it for you.

## 0.44.0 — 2026-10-28

### Things any live site needs, which this one didn't have

**Security headers.** The platform was sending none at all. Every response now carries them:

- **HSTS** — browsers refuse plain HTTP to the domain for two years, so a tapped link can't be downgraded.
- **nosniff** — a browser can't decide an uploaded file is really a script.
- **X-Frame-Options: DENY** — nobody can put the control centre in a hidden frame and click through it on your team's behalf.
- **Referrer-Policy** and **Permissions-Policy** — your addresses don't leak to other sites, and the pages give up camera, microphone, payment-handler and USB access they never needed.
- A **content security policy**, naming every origin the platform actually talks to — Razorpay, Firebase, the map tiles, the fonts. It is sent in **report-only** mode: a policy that is slightly wrong doesn't show an error, it silently stops a script or the payment window from loading, so it reports for a while before it is switched on. See `scripts/build-vercel.mjs` for how to enforce it.

**Link previews and search results.** A link to any page showed nothing when pasted into a chat.

- Every page now carries Open Graph and Twitter tags, and a stay page updates them to its own name, description and photograph.
- Stay pages and client websites carry **structured data** — what the place is, where it is, what a night costs and how guests rated it — which is what lets a search engine show a stay as a stay rather than a page of text. A client's own site names their business as the brand.
- **One honest limit:** WhatsApp, Facebook and X don't run JavaScript, so they read the fallback written into the HTML file and show the same preview for every address. Per-page previews in a chat need the pages rendered on the server, which is still on the pending list.

## 0.43.1 — 2026-10-28

### A page for each booking
- The bookings list showed a row and nothing more. **A booking code now opens that booking in full**: what was booked and where, the money broken down from what the guest paid through the commission to the host's payout, what the payment is doing, and when it was booked, confirmed or cancelled.
- The guest and the host each get a panel with their contact details and a link to their own page, so a booking is one click from either side of it.
- **Retry a failed refund, or cancel and refund**, from the page itself.

## 0.43.0 — 2026-10-28

### A menu that slides in on a phone or tablet
- The control centre, host portal and guest account used to put every page in a strip under the header that scrolled sideways — with eighteen entries, most of it was off-screen. **They now open a menu that slides in from the side**, with the same headings as the sidebar.
- It closes when you pick something, when you tap outside it, and on Escape. The page behind it stays where it was, and gives back the width of its own scrollbar so nothing shifts sideways while it is open.
- The menu button is labelled in every language the platform speaks.

### The README describes the business as it is now
- Client websites, the four plans and what each includes, how commission and subscriptions relate, calendar sync with other platforms, the scheduled jobs and the Server page are all in it. The old description — a marketplace that earns only a commission — had been wrong for several releases.

## 0.42.0 — 2026-10-28

### Charts, a map, and decisions you can take where you see them
- **Trading** on the control centre's first screen: twelve months of guest payments or commission as a line, with bookings taken as bars behind it. Hover any month for its figures. Drawn in the page itself, so it costs nothing to load.
- **Where the stays are**: every live stay on a map of India, drawn larger where more has been booked and marked where the client has a website of their own. It arrives only with this page, so no other screen carries its weight.
- **Approve or send back a listing from the dashboard** — the decision sits on the row, with the reason box opening in place. No page in between.
- The preloader now sits in the middle of the space it is given rather than near the top, so a page arriving reads as a page on its way.

## 0.41.0 — 2026-10-28

### A plan is bought instead of the commission, not as well as it
- **Free clients pay commission on each booking, exactly as before.** Nothing changes for anyone who hasn't subscribed.
- **A client on any paid plan pays no commission at all** while their year runs — they keep the whole booking value. The yearly fee replaces Meridian's cut rather than sitting on top of it.
- **The rate is written onto each booking as it stands that day.** A plan that lapses later never reaches back into a booking already made, and one bought today doesn't refund yesterday's commission.

### A client dashboard that says what to do
- The first screen of the client portal now opens with **what needs them**: requests about to expire, a night sold twice on another platform, a listing sent back, a calendar that stopped reading, a plan running out.
- **Their money, broken out properly**: ready to be paid, still on hold, on its way, and paid to date — with a line saying plainly whether commission is being taken and what a plan would do about it.
- **How full the next 30 nights are**, as a percentage of what there was to sell, beside upcoming stays, listings and rating.
- Two new panels: **their website** — where it answers, and whether anything is waiting to be checked — and **their plan**, with a tick or a dash against each thing it includes.

## 0.40.1 — 2026-10-28

### A client's page opens with their photos
- The top of a client's website is now a **slideshow of the stay's own photos**, moving by itself, with the stay's name, the facts a guest decides on — how many it sleeps, bedrooms, bathrooms, its rating — and the nightly price over them. Arrows, dots and a counter for anyone who wants to look through at their own pace; it pauses while the pointer is on it, and sits still for anyone who has asked for less motion.
- One photo means no slideshow, and **a client with only one stay sees no "other stays" section at all** rather than an empty heading.

### Fixes
- **Paid clients would have lost their custom domains on deploy.** Plan settings are stored once and a stored list replaces the default list whole, so a site set up before today would still hold the old three plans — none of which carried the new "may use their own domain" flag, which reads as "no". Stored plans are now filled in from the defaults: prices, names and wording stay yours, while what each plan unlocks always comes from the platform. Free also appears on sites that were set up before it existed.

## 0.40.0 — 2026-10-28

### Every client gets a website, free
- **A new Free plan, on from the day a client registers.** It gives them a real website at `their-business-name.meridianstay.com` with one stay on it, and costs nothing. Nobody is ever without somewhere to send guests.
- What the paid plans add has moved up accordingly: **₹999** puts that website on **their own domain**, **₹1,999** puts **every stay they run** on it, **₹4,999** adds the page editor.
- **A plan that lapses drops to Free** rather than taking the website down. They keep the site and the Meridian address; they lose the custom domain and any stays past the first.
- **On ₹999, a client with more than one stay chooses which one the website is for** — a picker in My website, which also decides what their own domain points at. Their other stays carry on appearing on the Meridian marketplace as normal.
- Free can't be bought or recorded as paid; it's the floor, not a product.

### A control centre dashboard built around what's waiting
- The first screen now opens with **what needs you**: calendar clashes where a night has been sold twice, listings and websites to read, domains to switch on, requests about to expire, plans running out. Each tile is a link to the page you act on, and the row is replaced by a single line when nothing is waiting.
- **Money is grouped by direction** — commission earned, client subscriptions, promotion income, and what is owed to hosts shown apart from the rest, because it is money leaving.
- Below that, a compact strip for the shape of the platform: live listings, bookings, users, client websites, paying clients, calendars synced. The figures that are not decisions no longer take up tiles the size of the ones that are.

## 0.39.1 — 2026-10-28

### Fixes
- **Deployments were failing.** The calendar sync was scheduled hourly, and a Vercel Hobby project refuses to deploy at all when any schedule would run more than once a day — it stops the build with *"Hobby accounts are limited to daily cron jobs"*. It now runs once a day, like the other two.
- Nothing is lost by the slower schedule: a stay's calendars are read again whenever a guest opens it, which is what keeps the dates a guest actually sees current. The daily run is the safety net for stays nobody is looking at.
- A test now refuses any schedule that would run more than once a day, so this cannot reach a deployment again. The deployment guide had the plan limits wrong as well — Vercel allows 100 cron jobs on every plan; it is the frequency that Hobby restricts, not the count.

## 0.39.0 — 2026-10-28

### A page for each person
- Clicking a name in **Users** now opens that person's own page, where everything about them sits together: who they are, how many listings they run and how many are live, what they have spent as a guest, what has been booked at their stays, what they have paid us.
- **The things you would want to do to them are on it.** Approve or send back their website, check their domain, record a year of their plan or end it, make a guest a host, suspend or reinstate — without going to four other pages first. Each panel still links to the full page for that job.

### Checking a client's domain
- A client who has added their own domain can press **Check now** in their portal and be told, record by record, what their domain actually publishes against what they were asked to add — and then whether it reaches Meridian over a secure connection at all.
- **A domain that answers is switched on by itself.** Reaching us over HTTPS proves the records, the hosting and the certificate in one go, so there is nothing left for your team to decide. The same button is on the control centre's card, next to a **Visit** button.
- **HTTPS costs nothing and needs nobody.** A certificate is issued for every client domain automatically and renews itself — the deployment guide now says so, along with the two things that can block it (a `CAA` record that doesn't allow Let's Encrypt, and a proxy sitting in front).

## 0.38.1 — 2026-10-28

### The control centre menu is grouped
- Eighteen pages in one list had become a lot to read. They now sit under four headings — **Marketplace**, **Clients**, **Website & marketing** and **System** — with Overview above them all. Nothing moved anywhere else and no address changed; it is the same menu, easier to look down.
- On a phone or tablet, where the menu is one scrolling row, the headings would be in the way, so the groups are marked with a hairline instead.
- Panels that don't group their menu, like the host portal, look exactly as they did.

## 0.38.0 — 2026-10-28

### The control centre catches up with the client portal
Clients could write a website and choose a plan, but there was nowhere in the control centre to approve either — the work was being done behind a door with no handle. Two new pages open it.

- **Client websites** is the queue. It opens on what needs you: sites waiting to be checked, and domains waiting to be switched on. Each one shows the business name, their address, their own words, their contact details and which policies they have written, with a link to **read the page before approving it** — approving puts exactly that in front of guests, beside your logo.
- **Approve**, or **send it back with a reason** the client sees. A site already live can be **taken down**. An edit made after approval is flagged, and the approved copy keeps serving until you approve the new one.
- **Their own domain** is handled on the same card: what they asked for, a reminder to add it to Vercel and to Firebase's authorized domains, and then **Mark live** or **Not working** with a note back to the client. The client's address follows their domain the moment it goes live.
- **Subscriptions** shows who is on what, how long they have left, what they have paid so far, and a year of income at today's prices. Your team can **record a year paid another way** — a bank transfer, or a deal agreed by hand — or end one now.
- **The prices are yours.** Each plan's name, yearly price, one-line summary and list of what it includes are all editable, as is whether a plan is required at all. What a plan *unlocks* stays fixed to it, so a client who has paid keeps what they paid for. A price change only applies to the next year somebody pays for; nobody is re-charged.
- **Settings** now points to both, and says where the addresses themselves are set up.

### Fixes
- **Several forms could not be saved at all, and said nothing about why.** A number box was told to count in hundreds, fifties or five hundreds, which browsers treat as a rule about the value and not just the arrows: a host's security deposit of ₹3,750, a coupon cap of ₹1,999, a promotion at ₹199 a day — each silently refused to save. The subscription prices were the worst case, because ₹999 and ₹4,999 are themselves off every round hundred, so the page could never have been saved as it stood. Prices and percentages now take any value; only whole-day fields still count in ones.

## 0.37.1 — 2026-10-28

### Setting up client websites
- [Deployment](docs/deployment.md) now has a step-by-step guide to the **wildcard domain** that makes every client's `<name>.meridianstay.com` address work: what to add in Vercel, the two ways to satisfy the certificate check (Vercel's nameservers, or keeping your DNS where it is and delegating `_acme-challenge`), how to check it, and what to do about Firebase sign-in — whose authorized-domain list does not accept wildcards, so each address has to be added as you put clients live.
- A second section covers a **client's own domain** end to end: what the client does, what your team does in Vercel and in the control centre, and the 50-domain limit on a Hobby project — which only counts clients who bring their own domain, not the ones on a Meridian address.

### Fixes
- **Clients were being given a DNS record that may not work.** The host portal told every client to point their domain at `cname.vercel-dns.com`, but Vercel now gives each project its own CNAME. The real value is read from `CLIENT_DNS_CNAME` and shown to clients instead; the old shared value remains the fallback. Copy yours from Vercel → Settings → Domains.
- `CLIENT_SITE_DOMAIN` and `CLIENT_DNS_CNAME` now appear on **Control centre → Server → Environment**, so a missing one is visible rather than silently wrong.

## 0.37.0 — 2026-10-28

### Clients can arrange their own page
- **Host portal → Design my page**, part of the Everything plan. The client drags the sections of their landing page into the order they want, switches off the ones they don't, and writes their own heading for any of them.
- Eleven sections to arrange: the photos, about the stay, the booking box, what's here, house rules, guest reviews, the map, their other stays, about the business, terms & policies and the contact panel. Two more they can add as many of as they like — **their own words**, and a **banner** with a photo and a button for an offer.
- **Dragging isn't the only way.** Every section also has up and down buttons, so the page can be arranged from a keyboard or on a phone, where dragging is awkward.
- **Where the booking box sits** is theirs to choose: alongside the page, following the guest down as they read, or in the flow wherever they drag it.
- **Their own colour** across the whole page — buttons, highlights and badges all follow it — and a photo or a plain band behind their name at the top.
- An arrangement goes to your team to check like the rest of their website, and **the approved version keeps being served** until the new one is approved.
- **Put it back the way it was** restores the standard order in one press, for a client who has arranged themselves into a corner.
- A client who drops to a smaller plan **keeps their website**; it simply goes back to the standard arrangement rather than disappearing.

### Fixes
- The policies card on a client's website was showing a blank square where its icon should be: the icon wasn't in the cut-down font the site ships. Now it draws properly.
- A section the renderer knew how to draw — guest reviews — was in no default page, so no client could reach it. It is now part of the standard arrangement.

## 0.36.0 — 2026-10-28

### The same night can't be sold twice
- A client whose stay is also on Airbnb, Booking.com, Vrbo, Agoda or MakeMyTrip can now keep all of those calendars in step with Meridian, from **Host portal → Calendar sync**.
- It works both ways, and takes two links per stay. The client pastes **their** export link here, and we close those nights so nobody can book them on Meridian. We give them **our** link to paste into each platform, so a booking taken here closes the night over there.
- Read **every hour**, and again **the moment a guest opens the stay** — so the dates someone is looking at are current, not as old as the last scheduled run.
- A night the other platform has taken that **Meridian has already sold** can't be fixed by us, so it is reported as a clash for the client to settle rather than quietly cancelling somebody's holiday.
- Removing a calendar frees the nights it was holding. A platform being down never closes dates — the calendar is marked as failing, with the reason, and your stay carries on as it was.
- Pasting the listing page instead of the calendar link is caught before it is saved, with where to find the right one on each platform.
- Our published calendar carries **dates and nothing else**: no guest name, no price, no booking code. The long token in its address is what keeps it private.

### Why iCalendar rather than Airbnb's API
- Airbnb has no public booking API that a platform can simply call; `api.airbnb.com` is their own internal one and is not open to us. Their supported way of sharing a calendar — and Booking.com's, and Vrbo's — is the iCalendar feed this is built on. It is what every channel manager in the industry uses.
- The trade-off is that it is a poll, not a push: we read theirs hourly and on demand, and they read ours on their own schedule (Airbnb's is a couple of hours). A night here is held the moment a guest starts paying, which is what closes the gap on our side.

## 0.35.0 — 2026-10-28

### Clients pay to be here
- Meridian now sells clients a yearly subscription, taken through the same Razorpay account their guests' bookings go through. Three plans, set in the control centre:
  - **Single stay, ₹999 a year** — the portal, the marketplace listing, and one stay's own website.
  - **Multiple stays, ₹1,999 a year** — every branch they run on that one website.
  - **Everything, ₹4,999 a year** — the above, plus rearranging their landing page themselves.
- **Host portal → My plan** shows the three plans, what each includes, and what they have paid so far. Paying opens Razorpay; nothing is given on an unfinished payment, and a payment that is confirmed twice is only counted once.
- **Renewing adds a year onto what is left** rather than replacing it, so nobody loses the months they have already paid for.
- A plan that runs out is marked by the daily job, and the client's website stops being served until they renew. **Their listings, bookings and payouts keep working throughout** — a client is never locked away from guests who have already booked.
- **Control centre → Subscriptions** lists who is on what, how long they have left, and lets your team record a year paid another way or end one.
- Your team can switch the requirement off entirely while onboarding the first clients.

### The marketplace sends guests to the client
- A stay whose client has a website of their own now shows that business's name on its card and **opens their site in a new tab**, leaving the search results where they were.

## 0.34.0 — 2026-10-28

### Every client gets their own website
- A client's stays now have a website of their own, carrying **their** logo and their words, with Meridian credited beside it as "in association with". It works straight away at `their-business-name.meridianstay.com`, and at their own domain once that is pointed at us.
- The page is a whole small website on one screen: the stay with its photos, a booking box that takes real bookings, who the client is, their other branches, their property terms, payment and cancellation policies, and how to reach them.
- **A client with more than one stay** shows the rest below, in the same place the marketplace shows nearby stays. Each one opens as the same branded page for that branch.
- **Host portal → My website** is where a client writes all of it: logo, name, the line under it, about, contact details and the three policies. They press **Send for checking** and your team approves it.
- **Nothing goes public until your team approves it**, and an edit afterwards never takes their site down — the approved copy keeps being served until the new one is approved in its turn.
- **Their own domain**: the client enters it and is shown exactly which DNS records to add at their registrar. Your team adds it to the hosting and marks it live. Until then their Meridian address keeps working.

### Stays are named now
- The platform used to hide a stay's real name, its owner and the address until a booking was paid for, so enquiries could not go around Meridian. A client's own website makes no sense under those rules, so **stays and the businesses behind them are named everywhere**, marketplace included, and a new listing's web address carries its name.
- **The owner's phone, email and the exact address still wait for a paid booking** on the marketplace. A client's own website gives its own contact details, because being contacted is what it is for.

### Under the bonnet
- Which client a web address belongs to is worked out once per address and held in memory with the rest of the site's settings, so a visit to a client's site costs no more than a visit to the marketplace.
- A client can see their page at `/c/<their-name>` before any DNS exists, which is also how your team reviews it.

## 0.33.1 — 2026-10-25

### Fixes
- **The footer credit now reads "Designed & Developed by Digitech Miner".** The line is stored with the rest of your footer, so the old wording would have stayed put even after an update — this replaces that exact wording wherever it is still saved, and leaves a credit line you have written yourself alone. The Hindi, Marathi and Gujarati wording follows it.

## 0.33.0 — 2026-09-27

### A Server page in the control centre
- **Control centre → Server** answers the questions nobody could answer before: where the platform is running, what the hosting has actually given it, what it is holding in memory, how big the database has grown, and whether the scheduled jobs are running at all.
- **Environment** lists every setting the platform reads, what each is for, and whether the hosting has it — **set or missing, never the value**, so the page is safe to look at with someone watching. Anything required and missing is called out at the top of the page, with the exact steps to fix it.
- **Where it is running**: the region, the deployed commit and branch, the Node version, how long this instance has been up, the memory it is using, and the server's own clock and time zone — which is what every booking date is worked out from.
- **How big it has grown**: how many records are in each part of the database, and, when you ask for it, how many photos are stored and how much space they take.

### Scheduled jobs you can actually see
- Check-in reminders, review invitations and scheduled offers all depend on something calling the platform once a day. Until now nothing was: the schedule was never set up, and there was no way to tell.
- The two jobs are now **scheduled in the deployment itself** — daily messages at 08:00 IST, expiring lapsed bookings half an hour later.
- **Server → Scheduled jobs** shows when each last ran, whether it was the scheduler or a person, and what it did in plain words ("2 check-in reminders, 1 offer started", or "nothing was due"). A run that fails is recorded as failed rather than passing quietly.
- **Run now** runs one on the spot, which is how they get run at all until the scheduler is set up. If `CRON_SECRET` is missing the page says so, because without it the hosting's calls are refused.

### The platform got faster
- A handful of things are read on **every single page load** and change only when you change them: your settings, the translated wording, the homepage layout, the amenity list, the running offers. Site settings alone were being fetched three times over while answering one booking request.
- These are now kept in memory for a minute, which removes almost all of the database reads behind an ordinary visit. On the About page — which counts across every listing and booking — a repeat view went from about 12ms to under half a millisecond.
- **Nothing belonging to one person is ever kept**: a booking, a guest, a host's earnings and a property are always read fresh.
- **Server → Cache** shows what is being held, how much of it, how old, and how much is being answered from memory rather than the database. You can switch it off, change how long an answer is reused, and clear any of it — though saving anything in the control centre already clears what it affects.
- **Two thirds of what was sent to every visitor was none of their business.** The whole settings object went out with each page load, including all twelve notification messages, what hosts are charged for promotions and how their earnings are held. Visitors now get only what their browser needs: 9.9 KB down to 3.3 KB. Commission rates stay, because a host is shown Meridian's share before they list.

### Housekeeping
- Two records only ever grow: the activity log and the list of messages sent. **Server → Housekeeping** sets how long each is kept, shows how much is older than that, and clears it on request. Nothing is deleted until you press the button and confirm, and nothing else in the database is ever deleted because of its age.

### Under the bonnet
- The API runs as more than one instance, each with its own memory, so clearing one would leave the others serving what they already hold. Every clear bumps a counter the others watch and re-read every few seconds: an admin's own edit is immediate, and everyone else catches up within seconds.
- Two requests arriving together share one load rather than both asking the database; a load that fails is not kept, so the next request tries again.
- A test checks the schedules shown on the Server page against the ones in `vercel.json`, because a schedule that drifts is invisible until a message is missed.

## 0.32.0 — 2026-09-27

### Offers and announcements you write yourself
- The twelve booking messages tell someone what just happened to their booking. This is the other kind: **an offer, a festival discount, a new destination** — written in the control centre, in your own words, and sent to whoever you choose. **Notifications → Campaigns.**
- Two ways to send it, and you can use both: a **popup card on the website**, which everyone browsing sees and needs no permission, and a **push notification to phones and desktops**, which arrives even with the site closed but only reaches people who allowed it.
- **Pick who sees it** by ticking any number of categories — not signed in, signed in, guests, hosts, people who have stayed before, people who signed up but never booked, people with the app installed. Anyone in *any* ticked category counts; tick none and it goes to everyone.
- **Narrow it by place** as well: name the towns or states, and only people looking at those see it. A monsoon offer for Wayanad never interrupts someone browsing Rajasthan.
- **Send it now or on a date.** A campaign with a start date waits, goes live on the morning it should, and finishes itself on the end date. Push goes out once and can never be sent twice, however many times the scheduler runs.
- **How often a popup may come back** is yours to set — once per person, once a day, or every visit — along with how many seconds of reading before it appears, and whether it shows everywhere, on the homepage only, or on search and stay pages.
- Every campaign counts what it did: shown, clicked, dismissed, pushed, failed.
- The permission request is asked **25 seconds after someone signs in**, never the moment they arrive, because a prompt on arrival is how people learn to press Block.

### Under the bonnet
- Web push is spoken directly — the signed application token (RFC 8292) and the per-subscriber message encryption (RFC 8291) are both done with Node's own crypto, so the API takes on no new dependency. A test encrypts a message and decrypts it the way a browser would, to prove the wire format is right.
- Push keys are generated from the control centre and stored encrypted. Subscriptions a push service reports as gone are deleted rather than retried forever.
- The service worker now shows a pushed notification and, when it is clicked, reuses an already-open tab instead of opening another.

## 0.31.0 — 2026-09-27

### Checkout asks for an email address
- Most guests sign in with a phone number, which leaves their account with **no email address at all** — so booking confirmations had nowhere to go. Checkout now asks for one, alongside the phone number, and says plainly why: the confirmation and the host's details are sent there.
- It is **filled in already** for anyone who signed in with Google, and can still be changed for this booking.
- The address is saved to the guest's account when there isn't one, so later bookings prefill and every other message reaches them too. An address already on the account is never overwritten by a one-off.

## 0.30.1 — 2026-09-27

### Fixes
- **The Notifications page showed an error instead of the settings.** Settings are written to the database once and never rewritten, so an install that started before the payout message existed had no template for it — and the page fell over reading one. Stored settings now merge over the defaults **all the way down**, so a field added in a later release always has a value. Lists you have edited are still replaced whole, so a footer column you deleted stays deleted.
- **Check-in reminders and review invitations were never sent.** Both messages existed and could be edited, but nothing ever fired them: they depend on a date rather than on someone doing something. A new `GET /api/cron/daily` sends them — reminders the day before check-in, invitations the day after check-out — and marks each booking so running it twice sends nothing twice. **Point your scheduler at it or these two stay silent.**

## 0.30.0 — 2026-09-24

### Paying hosts
- Every booking already worked out the host's share and your commission. What was missing was somewhere to send it and a record of what was sent — both are here now.
- **Hosts add their bank or UPI details** in a new Payouts page in the host portal. Account numbers are encrypted, and only ever shown back as the last four digits. A UPI id on its own is enough.
- **Earnings wait out a hold period** after each guest checks out — two days by default — which covers late cancellations and complaints. Hosts see what is ready, what is still on hold, what is on its way and what has been paid.
- **Control centre → Payouts** lists every host with money waiting, most owed first, and flags anyone who hasn't added an account. Create a payout, reveal the bank details to make the transfer, then record the bank's reference. The host is told immediately, with the reference they need to trace it.
- A transfer that bounces is marked failed and **the earnings go straight back into the queue**.
- **Settings → Host payouts** sets the hold period, the smallest amount worth transferring, and how often you pay.

### How the money actually moves
- Meridian does not send money on its own. Your team makes each transfer from your own bank or RazorpayX and records the reference here. Automating it needs a Razorpay Route account with a KYC-verified linked account per host; the ledger is built so that slots in later without changing anything a host sees.

### Technical
- A booking can never be paid twice: each payout records the booking codes it covers, and a failed payout releases them again.
- Bank details are AES-256-GCM encrypted with the same `SETTINGS_ENCRYPTION_KEY` as the Razorpay and mail secrets. Revealing them is written to the activity log.
- 146 automated tests (10 new).

## 0.29.0 — 2026-09-24

### Tablets
- At tablet width the header ran off the right of the screen, so **every page scrolled sideways** and the account button was cut off. Tablets now get the compact search button and an icon-only hosting link, and nothing in the header can push past the edge.
- On the stay page the **booking card used to sit below every review** on anything narrower than a desktop — five screens of scrolling before you could book. It now comes straight after the key facts, and still sits in its sticky column on a desktop.
- In the panels, the row of sections **wraps on a tablet** instead of hiding items off the side.

### Also
- Switching language no longer flickers back: a slow reply in the previous language used to land after the new one and overwrite the page.
- The sort menu, the Apply button and the guest count on the search form are translated.

## 0.28.0 — 2026-09-24

### Promotion plans, priced by how far they reach
- Promotions used to be three fixed spots at three fixed prices. They are now **plans you write yourself** in the control centre, beside the promotions waiting for your approval.
- Each plan sets **where the listing appears** (homepage row, top of search, destination page), **how far it reaches**, **how many listings share it**, **what a day costs** and **how long it can run**.
- **Reach is the new idea**: Nearby (about 25 km), Town or city, District (about 75 km), Whole state, or All of India. A farm outside Nashik can pay a little to be seen by people nearby, or a lot to be seen across the country — and you set what each is worth.
- Six plans ship ready to use, from **Local spotlight at ₹299 a day** to **All-India homepage at ₹1,999**. Rename them, reprice them, add your own or switch any off.
- **Slots are real now.** A plan with three slots takes three promotions for a given stretch of dates; the fourth host is told it is full and offered other dates or another plan. Hosts see how many slots are free before they pay.
- Guests only see promotions that reach them. Someone in Delhi never sees a plan bought for guests near Coorg — so a host's money goes where they aimed it. When we can't tell where a guest is, only All-India plans show.

### Technical
- `withPromotionDefaults()` reads the old three-price settings and keeps their prices, giving each the `everywhere` reach it effectively had.
- `/api/promoted` takes `lat`/`lng`/`where`; the website passes the destination the visitor picked.
- 136 automated tests (5 new).

## 0.27.0 — 2026-09-24

### The platform talks to people now
- Until today Firebase only sent sign-in codes: nobody got a booking confirmation, no host was told a request was waiting, and a refund arrived with no explanation. **Twelve messages** now go out on their own.
- **Guests hear** when a booking is confirmed, when a host accepts or declines, and when a booking is cancelled — with what came back and what the convenience fee kept.
- **Hosts hear** when a request is waiting (with the deadline to answer), when a guest cancels, when a listing goes live or needs changes, and when a promotion is approved or rejected.
- **Control centre → Notifications** is a new page. Set who messages come from, connect a mail server, optionally connect an SMS gateway, and send a **test message to yourself** before going live. Every message's wording is editable, with the placeholders it can use listed beside it, and each can be switched off or set to email only.
- **A log of everything sent**, with what failed and why. Addresses and phone numbers are shortened, so the log never becomes a copy of everyone's contact details.
- Nothing sends until you connect a mail server; until then each message is recorded as skipped with the reason. A booking never fails because a mailbox did.

### Technical
- SMTP is spoken directly in `services/delivery.ts` — no mail dependency, so the API starts as fast as it did. MSG91 and Twilio over HTTPS for SMS.
- Mail and SMS passwords are AES-256-GCM encrypted with the same `SETTINGS_ENCRYPTION_KEY` as the Razorpay keys.
- `PUBLIC_SITE_URL`, or the host a request arrived on, builds the links inside messages.
- 131 automated tests (8 new).

## 0.26.0 — 2026-09-24

### The rest of the website reads in your language too
- The first pass translated the menus; this one covers what people actually spend their time on: **property cards, the search page and every filter, the date and guest pickers, the destination picker, the booking box, the stay page, checkout and the booking confirmation**.
- **Property types, house rules and amenity names** are translated as well — they come from the database rather than the code, so "Farmstay", "No pets" and "Breakfast included" now read properly in Hindi, Marathi and Gujarati.
- 371 pieces of wording in total, up from 147.

### A bottom bar on phones and tablets
- Phones and tablets now get a **bar along the bottom** with Home, Explore, Saved, Trips and Account — the five things people reach for, where a thumb actually lands. The saved tab carries a count.
- It **stays with guests after they sign in**, so the same bar is there in their account and they never lose their way back to browsing.
- It shows the host dashboard instead of Trips once someone is a host, and "Sign in" instead of Account when they are signed out. It disappears on desktop, where the header already has room.
- **Website content → Logos, colours, languages & footer** controls it: switch the whole bar off, hide individual tabs, rename them or point them somewhere else. Default names stay translated; a renamed tab shows exactly as you write it.
- The bar clears the phone's own home indicator, and the footer clears the bar.

### Technical
- The dictionary test now checks coverage instead of identical key sets: Hindi, Marathi and Gujarati must be complete, and the other seven languages fall back to English wording rather than blocking a release.

## 0.25.0 — 2026-09-22

### Changing language now changes the whole page, not just the buttons
- Picking a language translated the menus and buttons but left the homepage, the footer and the About us page in English. That was the wrong half: those words are **written by you in the control centre**, so no built-in dictionary could ever reach them.
- **Website content → Translations** is a new page. Pick a language and you get every sentence you have written — hero slides, section headings, property type cards, banners, the announcement bar, footer columns and small print, and the whole About us page — each with a box for its translation. A progress bar shows how many are done, and “Only show what’s left” hides the rest.
- Translating a sentence once covers **every place it appears**, because translations are matched on the English wording rather than on where it sits.
- Anything you leave empty simply shows in the original wording, so a half-finished language is still safe to offer.
- **Hindi, Marathi and Gujarati start already translated.** The homepage, header and footer as they ship are pre-filled, so switching language changes the page straight away without anyone typing a word. They appear in the Translations page like any other entry, so you can reword them; anything you save wins over ours. Other languages start empty.
- The website now asks the API for content **in the reader's language** and fetches it again when they switch, so the homepage, About us and every information page change over with the menus.

### Technical
- `translateDeep()` in the shared package; `?lang=` on `/site`, `/home`, `/about` and `/pages/:slug`; `GET`/`PUT /admin/translations`.
- `BrandProvider` now owns the single settings fetch and refetches it per language; the website's `useSite()` reads from it instead of fetching again.
- A starter pack in `shared/src/locales/content`, merged underneath whatever the control centre has saved.
- 119 automated tests (5 new).

## 0.24.0 — 2026-09-21

### The site loads a lot lighter
- Pages now **download as you go**: the homepage, search and the stay page arrive first, and everything else (checkout, About, the control centre's editors, and so on) is fetched the moment you open it. The website's first download dropped from about 560 KB to 300 KB, and the control centre and host portal start on roughly a third of what they used to.
- The **icon set is cut down to the icons we actually use** — 149 of Font Awesome's two thousand. That takes the stylesheet from 57 KB to 11 KB and the icon font from 156 KB to 20 KB.
- All together, a first visit to the website now pulls about **120 KB instead of 334 KB** over the wire, which is the difference between a slow and a quick open on a patchy mobile connection.
- The **“Download app”** button is translated too, which was missed in the first pass.
- Icons for About us cards are now **chosen from a list** in the control centre instead of typed, so a name that we don't ship can't turn into a blank space.

### Technical
- `scripts/build-icons.mjs` generates `packages/ui/src/icons.css` and the glyph list for the subset font; both are committed and guarded by tests, so nothing extra runs at deploy time. `npm run icons` rebuilds them.
- Route-level `React.lazy` in all four apps.
- 114 automated tests (3 new).

## 0.23.0 — 2026-09-21

### Tab icons, preloaders and a stand-in photo
- **Website content → Logos, colours, languages & footer** now takes a **tab icon** and a **preloader picture** for each of the four apps, next to its logo, with the same photo picker.
- One **stand-in photo** covers the whole platform: it appears wherever a picture is missing or fails to load.
- The tab icon changes as soon as a page opens. The preloader appears from a visitor's **second visit onwards**, because the very first paint happens before the browser has asked us anything.

### Footer credit and version
- Every footer now credits **Designed and developed by Digitech Miner**, linked to the studio's site. Both the wording and the link are editable in the footer settings, and it appears in the website footer and in all three panels.
- The bottom-right corner of every footer shows that panel's **version** — website, host portal, guest account and control centre each carry their own, and none of them is a link.

## 0.22.0 — 2026-09-21

### The site reads in your own language
- The website, the host portal and the guest account are now available in **English, हिन्दी, বাংলা, मराठी, తెలుగు, தமிழ், ગુજરાતી, ಕನ್ನಡ, മലയാളം, ਪੰਜਾਬੀ and ଓଡ଼ିଆ**.
- A visitor gets **their browser's language automatically** the first time, and can change it whenever they like from the **globe in the header** (or the globe in the host and account panels). The choice is remembered in that browser.
- **Website content → Logos, colours, languages & footer** now has a **Languages** panel: tick the languages to offer, choose the default for visitors whose language you don't have, and switch automatic detection off if you'd rather everyone started in one language. English is always offered.
- Menus, search, the stay page, checkout, trips, booking statuses and the host portal are translated. Listing titles, descriptions and the written website pages stay in the language they were entered in, and anything not yet translated shows in English rather than going blank.
- The control centre stays in English — it's a staff tool.

### Login
- The login page now has **“I’m a guest” and “I’m a host” tabs**. The tab decides where you land: guests go to their trips, hosts go to the host portal. Arriving from the host portal opens the host tab already selected, and a link you followed still takes you back where you were.
- The separate **“Host login”** links are gone from the footer and the account menu, now that one page does both.

### Photos
- The size limit for a photo a host picks is now **2–10 MB, 5 MB by default** (Settings → Photo uploads). The browser crops and shrinks every photo before sending it, so what reaches storage is a few hundred kilobytes whatever they choose.

### Technical
- `i18n.ts` (language list, `pickLanguage`, settings) and one dictionary per language in `shared/src/locales`, each lazily imported so only English ships in the first load.
- `LanguageProvider`/`useT` live inside `BrandProvider`, which already had the one settings fetch; `PUT /admin/languages` saves the list.
- 109 automated tests (6 new), including one that every dictionary carries exactly the English keys with their placeholders intact.

## 0.21.0 — 2026-09-21

### The colour palette is yours to change
- **Website content → Logos, colours, header & footer** now starts with a **Colours** panel. Pick one of six ready-made palettes — Emerald & Solar (the current look), Teak & Amber, Deep Teal & Coral, Indigo & Gold, Terracotta & Sand, Pine & Sky — or choose your own two colours with a colour picker or a hex code.
- Every lighter and darker shade is **mixed from those two colours**, and the panel shows the full range before you save. One change re-colours the website, the host portal, the guest account and the control centre together.

### Technical
- Tailwind's `brand-*` colours are now `rgb(var(--brand-500, …) / <alpha-value>)`, so opacities like `bg-brand-500/20` still work and the built-in palette is the fallback before settings load.
- `themeVariables()` in the shared package builds the scale; `BrandProvider` writes it onto `<html>`; `PUT /admin/theme` validates and saves it.
- 103 automated tests (4 new).

## 0.20.0 — 2026-09-21

### Photos are one of two shapes, and the gallery follows them
- Every listing photo is now saved as **landscape 1600 × 1067** or **portrait 1067 × 1600**, whichever is closer to how it was taken. The browser crops from the middle and resizes before uploading, so a 12-megapixel phone photo becomes a few hundred kilobytes and never hits the upload limit.
- Profile photos become a **square 800 × 800**. Website content photos are untouched.
- The stay page's gallery is a proper **mosaic built from the photos themselves**: wide photos take a wide tile, tall photos a tall one, and the gaps close automatically. A tall photo of a waterfall is no longer squashed into a letterbox.
- The photo step tells hosts the rule and asks them to keep the subject centred.

## 0.19.0 — 2026-09-21

### Setting a listing's location is easy now
- The location step has an **address search**: type a village, road, landmark or PIN code and pick from the results. The pin, town, state and country are filled in for you.
- **“I’m there now”** uses the phone's own location, which is the quickest way to get the pin exactly right while standing at the property.
- Dragging the pin (or tapping the map) now **looks up the address at that point** and fills in the town and state — anything already typed is left alone.
- The map is bigger, scrolls to zoom, and the step says plainly that guests only see the area, about a kilometre across, until they book.

### Technical
- `GET /api/host/places` and `/api/host/places/at` proxy OpenStreetMap's Nominatim with an identifying User-Agent, one request a second, an hour-long cache and per-IP rate limiting.

## 0.18.0 — 2026-09-21

### Enquiries and payments stay on Meridian
- Guests browsing the site see **what a property is and where it is**, never its name: "Farmstay in Coorg · MS007". The web address matches, so nothing gives it away.
- The **owner's name, phone number and email** and the **exact address** appear as soon as the booking is confirmed and paid — on the booking page and in Trips. Until then the stay page says so plainly, with everything a guest needs to choose: photos, amenities, house rules, reviews and the area.
- Hosts always see their own listings in full, and our team sees everything.

### A convenience fee that is earned at booking
- Meridian keeps a **convenience fee** — 30% of the booking total by default — from the moment a booking is paid. A guest who cancels gets back whatever the cancellation policy allows, but never more than the rest.
- **Settings → Commission & convenience fee** sets the percentage (0–50%). Each booking remembers the fee that applied on the day it was made, so changing it never affects bookings already taken.
- Trips and the checkout page say exactly what would come back before anyone confirms a cancellation.

### Technical
- New `privacy.ts` in the shared package: `publicTitle`, `publicSlugBase`, `bookingUnlocked`.
- `toPropertySummary(p, reveal)`; bookings store the owner's details and the fee percentage at booking time; `BookingDetail` gains `host` and `refundIfCancelled`.
- 99 automated tests (4 new).

## 0.17.1 — 2026-09-21

### Video tours are YouTube links, not uploads
- A listing's video tour is now a **YouTube (or Vimeo) link**, and it is **optional**. Videos are put on the Meridian Stay YouTube channel first, then the link is pasted into the listing, so nothing large is stored on the site and pages stay fast.
- Uploading a video file from the host portal has been removed, along with **Settings → largest property video**. Videos already saved still play.
- The wizard explains this in the Photos & description step, and shows the video back as soon as a link is pasted.

## 0.17.0 — 2026-09-21

### Logos, header and footer, from the control centre
- **Website content → Logos, header & footer** is a new page. Every logo, the header bar and the whole footer are now edited there instead of being fixed in the code.
- **A separate logo and name for each panel:** the website, the host portal, the guest account and the control centre. Upload a square logo with the photo picker, set the name, the yellow second word and the small line underneath, and choose whether the name shows beside the logo (turn it off when the logo already has the name in it).
- **Header:** switch the search box, destination picker, "Download app" button and the language & currency button on or off, rename the hosting link (or leave it empty to hide it) and add up to three extra links of your own.
- **Footer:** edit the sentence under the logo, add up to four columns of links, add Instagram, Facebook, WhatsApp, X and YouTube links (icons only appear for the ones you fill in), switch the automatic "Popular searches" row on or off, edit the small print links and the copyright line (write `{year}` for the current year).
- Links accept a page on this site (`/about`, `/host/new`) or a full `https://` address, and are checked when you save.

### Technical
- New `branding`, `header` and `footer` settings with `PUT /admin/branding|header|footer`, validated and audit-logged by `services/appearance.ts`.
- `BrandProvider` / `useBrand` in the shared UI package: every app declares which brand it is, the settings are fetched once per page load, and `Logo`/`LogoMark` read from it.
- 95 automated tests (5 new).

## 0.16.0 — 2026-09-21

### One login for guests and hosts
- Guests and hosts now share **one login and sign-up page** on the website, and one account: booking a stay and listing a property use the same sign-in. The page only changes its wording when someone arrives from the host portal.
- The old host login address still works and forwards to it, keeping whichever page the person was heading for. The control centre keeps its own login, still unlisted.
- "Host login" links in the account menu and footer now open the shared page.

## 0.15.0 — 2026-09-20

### Video tours
- Hosts can add a **video tour** to a listing, in the Photos & description step: upload an MP4, WebM or MOV, or paste a **YouTube or Vimeo** link. The wizard shows the video back and lets them replace or remove it.
- Guests see a **Watch video** button on the photo gallery and a **Video tour** section on the stay page. YouTube and Vimeo links play embedded; uploads play in the page.
- Videos are uploaded **straight from the host's browser to Firebase Storage** using a short-lived signed link from the API, with a progress bar, so large files aren't limited by our server (hosting caps uploads at 4.5 MB). Local development posts the file through the API instead, because the storage emulator can't sign links.
- **Settings → Photo uploads** now also sets the largest video (25–500 MB, 150 MB by default). Firebase bills storage and data transfer.
- Demo data: two listings have sample video tours.
- 90 automated tests (3 new).

## 0.14.0 — 2026-09-20

### Host promotions (paid ads)
- Hosts can **promote a listing** from a new **Promotions** page in the host portal: choose the listing, where it should appear, a start date and how many days, then pay. Prices are per day and shown before paying.
- **Three placements:** top of search (3 slots), the "Promoted stays" row on the homepage (6 slots), and first on a destination page (2 slots). Promoted stays are always labelled **Promoted**, appear once, and rotate so everyone gets a turn.
- **Our team approves every promotion** before it runs (control center → Promotions), with a reason if it's rejected, and the host is refunded in full. Hosts can stop a promotion any time and get the unused days back.
- Hosts see **times shown, clicks, click rate and spend**; the control center sees the same plus total promotion income, which also appears on the Overview.
- **Settings → Promotions** sets the daily price for each placement, the longest campaign, and can switch promotions off.
- Payment goes through Razorpay like bookings (test mode without keys). Promotion income is separate from booking commission.
- New homepage rule **Promoted by hosts (paid)**, added to the default homepage; the row hides itself when nobody is promoting.

### Also
- A stay that's being promoted shows a **Promoted** label on its own page too (tap it to read what that means), next to the type and Assured badges. Hosts see "Promoted today" on the listing in My listings, and admins see it on the Listings page.
- The Razorpay checkout helper is now shared by the website and host portal.
- Demo data: three sample campaigns (running, waiting for review, finished).
- 86 automated tests (5 new).

## 0.13.0 — 2026-09-20

### Offers
- **Listing discounts:** hosts can set 0–70% off in the listing wizard. Guests see the old price crossed out, a "% off" badge, and pay the lower price for nights and day outs.
- **Coupon codes:** a new **Coupons** page in the control center creates codes (percent or rupees off, a cap, a smallest total, dates, usage limit, stays and/or day outs, on or off). Guests type a code at checkout and see the discount before paying. Codes are checked again on the server when booking, count one use each, and give the use back if the booking is never confirmed.
- Bookings show the coupon and what it took off, in the guest's booking page, trips, and the host and admin lists. Commission is taken on what the guest actually pays.

### Leads
- **"Can't find what you're looking for?"**: a short form (where, when, guests, budget, notes) on empty search results and destination pages. Requests arrive in **Admin → Messages** under the new "Stay request" topic.

### Also
- Demo data: four discounted listings and three sample coupons (MONSOON20, DAYOUT500, FIRSTTRIP).
- 81 automated tests (4 new).

## 0.12.0 — 2026-09-20

### Trust
- **Meridian Assured** badge: admins tick it on the Listings page once a property has been checked. It shows on stay cards and stay pages, where guests can tap it to read what it means.
- **New** tag on stays that went live in the last 30 days.
- **The Meridian Promise** on stay pages and at checkout: every listing checked before it goes live, a full refund and help finding another stay if the host cancels or the place isn't as described, no booking fees, free cancellation up to 48 hours before check-in.

### Reviews
- Guests now rate **the property** and **the host's service** separately; the overall score is their average. Reviews written earlier keep their single rating.
- Stay pages show a **rating summary**: the average, how many guests gave each star, and the property and service averages, with both scores on each review.

### Also
- **Similar stays nearby** at the bottom of every stay page.
- On phones, a **booking bar stays on screen** with the price and a button that jumps to the booking box.
- 77 automated tests (4 new).

## 0.11.0 — 2026-09-20

### Location and discovery
- **Destination picker** in the header ("Select city") and the mobile search sheet: search a town or state, **Near me** (uses the phone's location), **popular destinations** with photos, and every destination A–Z. The choice is remembered on the device.
- **Distances** on every stay card once a destination or location is chosen ("92 km", "Under 1 km"), and a **Nearest first** sort in search (plus **Newest**).
- **Destination pages** such as `/destinations/coorg` and `/destinations/goa/villas`: a photo header, "Villas in Goa"-style headings, type filters, the stays, and nearby places with distances. Each has its own page title and search-engine description.
- **Popular searches** in the footer ("Farmstays in Coorg", "Stays in Karnataka"…), built from live listings.
- **Property codes** (e.g. MS007) on stay pages; searching for a code finds that stay.
- Homepage rules **Near the visitor** (with `{place}` in the title, e.g. "Weekend getaways near Coorg", plus a "Choose your city" button) and **Day out**. Both are added to the default homepage.
- **Sitemap and robots file** at `/sitemap.xml` and `/robots.txt`, listing every live stay, destination page and information page, for Google.

### Backend
- `GET /api/destinations`; `GET /api/properties` accepts `sort=nearest` with `lat`/`lng`, `sort=newest`, and property codes in `where`.
- 73 automated tests (3 new).

## 0.10.0 — 2026-09-20

Inspired by what works on the local competitor (FarmhouseHub), in Meridian's own look.

### Day use (“Day out”)
- Hosts can now offer **overnight stays, day use, or both**. Day use is a block of hours (e.g. ₹4,500 for 6 hours) plus a price per extra hour, between the host's opening times, for picnics, pool days and parties.
- Stay pages have **Stay | Day out** tabs. For a day out, guests pick a date, then a start time and length: only free times are offered, and the box lists what's already taken that day.
- Day use and overnight stays work around each other automatically: a day out must finish by check-in time when guests arrive that day, start after check-out when guests leave, and can't overlap another day out; nights in the middle of a stay are closed. Hosts can't block a date that has day-use bookings. All of this is checked inside one database transaction, like double-booking protection.
- Day outs go through the same flows as stays: instant or request, Razorpay, commission, expiry and cancellation. Refunds for day outs: in full up to 48 hours before, half up to 24 hours before, none after.
- Cards show "Day out ₹… for 6h"; bookings everywhere show the date and hours (e.g. "Thu 1 Oct · 11 am–7 pm (8 h)").

### Property details
- New listing details: **area (sq ft)**, **gathering capacity** (for day events), **check-in and check-out times**, structured **house rules** (couples, pets, non-veg, alcohol, parties and decorations, bachelor groups, smoking, quiet hours, other rules) and a **refundable security deposit** paid at check-in.
- The host's listing wizard has a new **House rules** step, and the **Price** step now has overnight and day-use sections.
- Stay pages show key-fact chips, a Day out section and the house rules. Checkout lists the rules and the deposit.
- **Guests: adults, children, infants and pets.** Adults and children count towards capacity and price; infants are free; pets only where the house rules allow.
- The **exact address** (a new, private listing field) is shown to the guest only once the booking is confirmed. Map positions on public pages are rounded to about 1 km.

### Backend
- New day-use schedule in `properties/{id}/days/{date}`; the rules are in `apps/api/src/repositories/schedule.ts`. New endpoint `GET /api/properties/:slug/day?date=` returns busy hours.
- `POST /api/bookings` accepts `kind: "dayuse"`, `startTime`, `hours`, and `adults`, `children`, `infants`, `pets`. Bookings and listings saved earlier get sensible defaults.
- Demo data: every listing has details and rules; four listings offer day use; two sample day outs.
- 70 automated tests (9 new for day use).

## 0.9.0 — 2026-09-20

### Homepage builder
- **Website content → Homepage → Edit homepage** in the control center now controls the whole homepage.
- **Hero: Static or Slider.** Each slide has a badge, headline, coloured word, text, background photo and an optional button. Choose how long each slide shows (4–15 s) and whether the search box appears. The slider pauses while visitors hover over it and has arrows and dots; for visitors who turn off animations it doesn't move on its own.
- **Sections:** add, reorder, hide or delete sections below the hero:
  - **Stays**, with a plain-language **“Which stays to show?”** dropdown: Featured by our team, Highest rated, Newest, Instant book (managed by Meridian), Hosted by local families (requests), Best value, Luxury, One property type, In a destination, or Under a price. Each choice explains itself, and a **“Shows right now”** preview lists the stays it picks. Sections with no matching stays hide themselves on the website.
  - **Property types**: picture cards, each with its own type, label, tag, text and photo.
  - **Banner**: badge, title, text, photo, button, and a green, dark or light colour.
- The server runs each section's rule, so the website and the editor always agree. The existing hero and featured texts carry over. Two extra slides (Kerala, Himalaya) and a "Book instantly" section are added as samples.
- New search options behind this: sort by newest, and filter by instant book / request to book.

### Photo uploads in editors
- Photos in the About page and homepage editors are now chosen with a **photo picker**: preview, **Upload photo**, Replace or Remove, with "Paste a link instead" as a fallback. Website photos are stored in Firebase Storage under `site/` (admins only).
- Fixed: several upload buttons on one page all opened the first one's file picker.

### Other
- The host banner no longer claims "thousands of successful hosts".
- 61 automated tests (4 new for the homepage).

## 0.8.0 — 2026-09-20

### About us page
- New **About us** page at `/about`, linked from the footer ("About Meridian" column) and the sitemap. Sections, each with its own headline and tagline:
  - **Who we are** (about the company) with highlight cards
  - **Mission** and **Vision**, side by side
  - **Our journey** as a timeline of milestones
  - **Meet our founder**: photo card, quote and story
  - **Our team**
  - **What we’re working towards** (aims and goals)
  - **Local impact** and **Global impact**
  - **Why travellers choose Meridian**
  - A closing call to action (find a stay / list your property), plus a quick menu to jump between sections
- Impact figures are **live numbers** from the platform (stays, hosts, destinations, states, nights booked, managed stays), written as `{{liveStays}}` and similar in the text, so they're always true.
- Works on phones: the timeline becomes one column and the section menu scrolls sideways.

### Control center
- **Website content → About us page → Edit**: edit every section: headline, tagline and text, and add, remove or reorder cards, milestones, team members and impact figures, with icon names and photo links. Links, icons and lengths are checked, and every save is logged.
- The page ships with **sample content** (including a sample founder story and photo) for previews. Replace it before launch.

### Other
- More shades of the brand colours in the shared design settings.
- 57 automated tests (3 new for the About page).

## 0.7.0 — 2026-09-19

### Install as an app
- New **Download app** button in the website header, beside "List your property". It installs Meridian Stay as an app with its own icon on the home screen, opening full screen like a native app (no app store needed).
  - **Android** (Chrome, Samsung Internet) and **Chrome / Edge on computers**: one tap shows the browser's install prompt.
  - **iPhone and iPad**: shows the three Safari steps (Share → Add to Home Screen → Add), since Apple doesn't allow a prompt.
  - Inside Instagram, Facebook and similar in-app browsers, it explains how to open the site in the phone's browser first.
  - The button hides once the app is installed or when the site is already open as the app.
- Web app manifest with name, colours, app icons (including an Android adaptive icon and an Apple touch icon) and home-screen shortcuts to **Find a stay** and **My trips**.
- A small service worker makes the site installable and shows a friendly "You're offline" page without a connection. It caches nothing else, so prices and bookings are always current.
- The header link for hosts, "Meridian your home", is now **List your property** (also in the account menu and the help page).
- On phones the header drops the language button and uses a slightly smaller logo so everything fits.

## 0.6.0 — 2026-09-19

Rupee pricing, commission, two booking modes and Razorpay payments.

### Pricing and commission
- All prices are in **Indian rupees (₹)**, with Indian digit grouping (₹1,32,829.50). Demo listings have rupee prices.
- Guests pay **no booking fee**; the fee line is gone from every price breakdown.
- Meridian earns a **commission** taken from the host's payout: **30%** on properties Meridian manages and **15%** on properties hosts manage themselves. Admins can change both rates in Settings → Commission (new rates apply to new bookings).

### Two booking modes
- **Managed properties** (run and maintained by Meridian) book **instantly**.
- **Self-managed properties** take **booking requests**: the guest's dates are held while the host accepts or declines within **24 hours**. Unanswered requests expire and free the dates. Guests can withdraw a request free of charge.
- Admins set each listing to managed or self-managed on the Listings page. New host listings start as self-managed.
- Stay pages and checkout say which mode applies ("Instant book" or "Request to book").

### Payments (Razorpay)
- New **Settings → Payments** in the control center: switch online payments on, enter the Razorpay Key ID, key secret and webhook secret, and test the connection. Secrets are **encrypted** (AES-256-GCM, with `SETTINGS_ENCRYPTION_KEY` from Vercel) and are never shown again. Changes are logged in the activity log without the secrets.
- Checkout opens **Razorpay Checkout** (UPI, cards, net banking). Every payment's signature is checked on the server before a booking is confirmed.
- Instant bookings are charged at checkout. Requests are only **authorised**, then charged when the host accepts; declined or expired requests are never charged.
- Dates are held for 15 minutes while a guest pays. Guests who close the payment window can finish paying from the booking page.
- A **Razorpay webhook** (`/api/payments/razorpay/webhook`) confirms bookings even if the guest closes the page right after paying.
- **Refunds** go back through Razorpay automatically: full refund up to 48 hours before check-in, otherwise everything except the first night. Admin cancellations refund in full. If Razorpay refuses a refund, the booking is flagged and an admin can retry it.
- Without keys, everything runs in **test mode** as before.

### Host portal
- **Requests to answer**, with time left, the guest's message, commission and payout, and Accept / Decline (with an optional message the guest sees).
- The dashboard shows a banner for waiting requests, and earnings are now payouts after commission.
- Bookings list the guest's payment, the commission and the host's payout. The listing wizard shows the payout after commission and the property's booking mode.

### Guest account and website
- Trips show requests waiting for a host (with the deadline), unfinished payments, and refunds. Cancelling shows how much comes back.
- The booking page explains each state: payment pending, request sent, confirmed, declined (with the host's message), expired or cancelled.

### Control center
- Overview shows **commission earned**, bookings awaiting hosts and gross booking value after refunds.
- Bookings can be filtered by status and show payment, commission and host payout; cancel any upcoming booking or request with a full refund.
- **Reset demo data** (only while `SEED_DEMO_DATA=true`) replaces listings, bookings and reviews with fresh demo data, keeping real accounts, content and payment keys. Use it once on the live preview to switch it to rupee prices.

### Backend
- New booking states: `AwaitingPayment`, `Requested`, `Declined`, `Expired`. Booking documents store the management type, commission rate, commission, host payout, Razorpay order and payment ids, refunds and the expiry time.
- Night documents carry `holdUntil` for payment holds and requests; a lapsed hold counts as free and the next booking takes it over in the same transaction. Lapsed holds are also swept on reads, and by `GET /api/cron/expire` (with `CRON_SECRET`) for an optional scheduler.
- New endpoints: `GET /bookings/:code/payment`, `POST /bookings/:code/pay`, `POST /host/bookings/:code/accept|decline`, `POST /admin/listings/:id/management`, `POST /admin/bookings/:code/refund`, `GET|PUT /admin/payments`, `POST /admin/payments/test`, `GET /admin/demo`, `POST /admin/demo/reset`, `POST /payments/razorpay/webhook`. `POST /bookings` now also returns `payment`, and `GET /site` returns `paymentsOnline`.
- 53 automated tests (up from 32), including commission, request accept / decline / expiry, hold takeover, and payments against a fake Razorpay (signature checks, capture on accept, refunds, webhook, encryption).

### Fixes
- If a page in the host portal, control center or account crashes, it now shows the error and a **Try again** button instead of a blank white page, and the menu keeps working.
- **Host bookings page showed a blank page** when bookings made before this version were listed (they had no commission or refund values, which reached the page as empty numbers and crashed it). Older bookings now get commission, payout and refund values filled in, and prices that are missing show as "—" instead of breaking the page.
- **Reset demo data** now deletes and recreates everything in parallel, so it finishes well within the hosting time limit on the live Firebase project.
- The sign-in error "This sign-in method isn't switched on in Firebase yet" means Google or Phone isn't enabled in the Firebase console; the deployment guide now says exactly where.
- Login pages now say when phone codes are blocked by Firebase's **SMS region policy** (India not allowed) instead of saying the method is off, and when phone sign-in needs the Blaze plan. The deployment guide covers the region policy and authorized domains.

## 0.5.0 — 2026-09-19

The platform now runs entirely on **Firebase**, as the client requested. PostgreSQL has been removed.

### Sign-in
- Sign in with **Google** or a **phone OTP**; there are no passwords. First sign-in creates the account, and phone users are asked their name.
- **Three separate login pages:** guests at `/login` (on the website), hosts at `/host/login` (linked from the website as "Host login"), and the control center at `/admin/login`, which isn't linked from the website, is hidden from search engines and only accepts admin accounts.
- Each app sends signed-out visitors to its own login page and back to where they were afterwards.
- Logging out signs you out on every device. Suspending a user also disables their Firebase account.

### Photos
- Hosts **upload photos** in the listing wizard (cover and up to 12 more), with pasting a link still possible. Guests and hosts can upload a **profile photo**. Photos are stored in Firebase Storage.

### Control center
- New **Settings** page: Firebase connection status (Firestore, Authentication, Storage), turn Google and phone sign-in on or off for guests and hosts, and set the largest photo size. The Firebase key is never shown.
- The **Database** screen now browses Firestore collections, with type and range checks on every edit.
- The website's account menu no longer links to the control center.

### Account
- The change-password form is gone (there are no passwords); the profile now has a photo upload and a contact phone.

### Backend
- Repositories rewritten for **Cloud Firestore** through the Firebase Admin SDK; services, routes and the API itself are unchanged for the apps. See [docs/database.md](docs/database.md) for the data model.
- Double bookings are still impossible: each booked or blocked night is claimed in a Firestore transaction. A new test races three guests for the same nights; exactly one wins.
- Local development and tests use the **Firebase emulators** (`npm run emulators`); tests get their own separate emulators.
- 32 automated tests, rewritten for Firebase.
- Security rules in `firebase/` block all direct browser access to Firestore and Storage.
- The Vercel build bundles the API, including `firebase-admin`, into one function file. The Firebase web config for the client's project (`meridianstay-bcfd0`) is in `.env.production`; the service key goes in Vercel as `FIREBASE_SERVICE_ACCOUNT`.
- Demo data recreated in Firebase, with test phone numbers for every demo account (code `123456`).

### Docs
- Rewritten [database](docs/database.md), [deployment](docs/deployment.md) and [API](docs/api.md) guides and README for Firebase.

### Fixes
- `/api/health` now checks that Firestore answers and reports Firebase's reason when it doesn't.
- The Vercel API function now reports configuration problems (missing, malformed or incomplete `FIREBASE_SERVICE_ACCOUNT`, unreachable Firebase) as a readable message instead of crashing. Errors never include any part of the key.
- Fixed the API crashing on Vercel after the Firebase move: `firebase-admin` is now bundled into the function file instead of installed beside it, with the CommonJS globals (`__dirname`, `__filename`, `require`) its dependencies expect.

## 0.4.0 — 2026-09-19

### Control center
- New **Database** screen: browse all 15 tables with live row counts, search every column, sort, page through rows, and open any row. Safe columns can be edited, some tables allow adding and deleting rows, and the database's own rules still reject invalid values. Passwords and session tokens are never shown. Every change is recorded in the activity log with the old and new values.

### Backend
- Reorganised the API into layers: **repositories** (all SQL, one file per table), **services** (business rules) and thin **routes**. Behaviour is unchanged; every earlier flow was re-tested.
- One error type for the whole API, so every failure returns a consistent, user-friendly message.
- Shared API types moved out of the browser-only client, so the backend and frontends use the same definitions.
- **Automated tests**: 31 tests covering pricing, double bookings, host blocks, cancellations, reviews and ratings, sign-up, log-in, suspension, password changes, listing rules and the Database screen. Run with `npm test`.

### Docs
- New [API reference](docs/api.md) listing every endpoint with access rules, inputs and responses.
- The [database guide](docs/database.md) now explains the backend layers, tests and ways to manage data.

## 0.3.0 — 2026-09-19

The platform now works end to end: guests can search and book, hosts can list and manage properties, and admins can run the platform and edit the website, all on a real database.

### Website (`/`)
- Search works: destination (with suggestions), a date-range calendar and a guest count, from both the homepage and the header on every page, including phones.
- New **search results** page with type filters, price range, sorting, and a map view with price pins. Only stays free on the chosen dates are shown. Search settings live in the address, so results can be shared.
- Category tiles now open the matching results. Rooms appear in search.
- New **stay page**: photo gallery with a full-screen viewer, host, size, description, amenities, map, reviews, share and save buttons, and a booking box with a calendar that blocks booked dates and shows the full price breakdown.
- New **checkout** (login required) with contact details, a message for the host, payment method and terms. Payments are in **test mode**: no money is taken and no card details are collected.
- New **booking confirmation** page with the booking reference.
- **Log in and sign up** pages. The header shows the signed-in user and an account menu (trips, wishlist, profile, host dashboard, admin console, log out). Visitors who aren't signed in no longer see a stock profile photo.
- Wishlist hearts save to the account and ask visitors to log in first.
- Guests who finished a stay can **leave a review** on the stay page, once per booking.
- **Information pages** for every footer link (how it works, help, policies and more), a **contact form**, a **sitemap** and a proper **"not found"** page. Admins edit these pages.
- The homepage headline, featured stays and an optional **announcement banner** come from the control center.
- "Become a Host" and "Meridian your home" open the host portal.
- Fixed: sections reached from links were hidden under the sticky header; dates used UTC and could show the wrong day in India; the copyright year was fixed at 2026.

### Guest account (`/account`)
- Trips from the database: upcoming, completed and cancelled, with **cancel booking** (until the day before check-in) and **write a review** for finished stays.
- Wishlist and profile (name and phone) save to the account. New **change password** form.

### Host portal (`/host`)
- Dashboard with real earnings (after service fees), live listings, upcoming stays and average rating.
- **Listing wizard** in six steps: type, location with a map pin, rooms and amenities, photos and description, price (with a guest-price preview), review. The same wizard edits existing listings.
- New listings and every edit go to admins for review. Rejected listings show the admin's reason.
- **Calendar** per listing to block and unblock dates.
- **Pause** a listing, or send a paused or rejected listing back for review.
- Bookings list with guest name, phone, message and payout.
- Anyone signed in can start hosting; their first listing makes them a host.

### Control center (`/admin`)
- Overview with live statistics, listings waiting for review and the latest bookings.
- **Listings:** search and filter, approve, reject or take down with a reason, feature on the homepage.
- **Bookings:** search and cancel.
- **Users:** search, filter by role, change roles, suspend and restore. Suspended users are signed out immediately and can't log in.
- **Reviews:** hide and restore. Ratings update automatically.
- **Messages:** contact-form inbox with reply-by-email, read and closed states.
- **Website content:** homepage headline and featured-section text, announcement banner, and information pages (edit, create, unpublish, delete).
- **Activity log** of every admin action.

### Whole platform
- Branded **preloader**, page transitions, and entrance and interaction animations (menus, dialogs, cards, wishlist heart, booking checkmark). Motion is reduced for visitors who ask their device for less motion.
- The four apps share one domain (`/`, `/account`, `/host`, `/admin`) and one login. They can move to subdomains later with settings only.
- **Demo data** for client previews: 16 users, 17 listings across India and Bali, bookings in every state, reviews, date blocks, messages and admin history. Every demo account uses the password `meridian123`.

### Technical
- New `apps/api`: Hono on Node with PostgreSQL (`pg`). Versioned SQL migrations run automatically; see [docs/database.md](docs/database.md).
- Double bookings are prevented by a PostgreSQL exclusion constraint, and prices are recalculated on the server.
- Sessions use HTTP-only cookies with hashed tokens; passwords use scrypt; log-in, sign-up and contact are rate-limited.
- Shared packages: API client and response types in `@meridian/shared`; sign-in handling, loaders and panel layout in `@meridian/ui`; motion in the Tailwind preset.
- Font Awesome now loads only the solid icon set; maps use Leaflet with OpenStreetMap.
- New Vercel build (`vercel.json`, `scripts/build-vercel.mjs`) serving all four apps and the API from one project; see [docs/deployment.md](docs/deployment.md). This fixes the failed Vercel deployment after the monorepo change.
- Removed the old in-browser sample data.

## 0.2.0 — 2026-09-19

- Split the project into a monorepo: `apps/website`, `apps/admin`, `apps/host`, `apps/account`, with shared `ui`, `shared`, `tailwind-config` and `tsconfig` packages (npm workspaces and Turborepo).
- First versions of the admin, host and account panels, using sample data.

## 0.1.0 — 2026-09-19

- Built the Meridian Stay homepage in React from the design: header, hero search, property types, featured stays, host banner and footer.

## Not yet built

- **Emails and SMS**: booking confirmations and cancellation notices (Firebase only sends the sign-in codes).
- **Messaging** between guests and hosts.
- **GST invoices** and taxes on bookings and commission.
- **Host payouts**: sending hosts their share (e.g. Razorpay Route) and collecting their bank details. Payout amounts are already calculated.
- **Search engine pages.** Stay pages are built in the browser; moving the website to server rendering (e.g. Next.js) would help Google and link previews.
- **Legal review** of the pages marked "draft".
