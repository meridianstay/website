import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { countVisit } from '../lib/analytics'
import { useSite } from '../lib/site'
import { AskTheOwner } from '../components/AskTheOwner'
import { seenListings } from '../lib/useVisitCounter'
import { Link, useParams, useSearchParams } from 'react-router'
import { embedUrl, formatDate, formatTime, HOUSE_RULES, isPlayableVideo, propertyCode, REQUEST_HOURS, type PropertyDetail, type RatingBreakdown } from '@meridian/shared'
import { ApiError, api } from '@meridian/shared/client'
import { Avatar, ErrorNote, Spinner, useMoney, useT } from '@meridian/ui'
import { BookingBox } from '../components/BookingBox'
import { PropertyCard } from '../components/PropertyCard'
import { Modal } from '../components/Modal'
import { PhotoMosaic } from '../components/PhotoMosaic'
import { ReviewForm } from '../components/ReviewForm'
import { useWishlist } from '../lib/wishlist'
import { readSearch } from '../lib/search'
import { useDocumentTitle, useSocialMeta, useStructuredData } from '../lib/useDocumentTitle'
import { NotFound } from './NotFound'

const PropertyMap = lazy(() => import('../components/PropertyMap'))

export function Property() {
  const t = useT()
  const { price } = useMoney()
  const { paymentsOnline, deposits } = useSite()
  // Whether this stay's deposit is actually taken online, or is still cash at the door.
  const depositsOnline = paymentsOnline && deposits.enabled
  const { slug = '' } = useParams()
  const [params] = useSearchParams()
  const [property, setProperty] = useState<PropertyDetail | null>(null)
  const [error, setError] = useState<{ status: number; message: string } | null>(null)
  const [photoIndex, setPhotoIndex] = useState<number | null>(null)
  const [videoOpen, setVideoOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [assuredOpen, setAssuredOpen] = useState(false)
  const [promotedOpen, setPromotedOpen] = useState(false)
  const { has, toggle } = useWishlist()

  const load = useCallback(() => {
    setError(null)
    api
      .property(slug)
      .then((r) => {
        setProperty(r.property)
        // So this stay's own views can be counted against it rather than only against the path.
        seenListings.set(slug, r.property.id)
        countVisit(`/stays/${slug}`, r.property.id)
      })
      .catch((e: ApiError) => setError({ status: e.status, message: e.message }))
  }, [slug])
  useEffect(load, [load])
  useDocumentTitle(property?.title)
  useSocialMeta({
    title: property ? `${property.title} — ${property.location}` : 'BookYourGetaway',
    description: property?.description?.slice(0, 200),
    image: property?.image,
  })
  // What a search engine needs to show this as a place to stay, with its price and rating.
  useStructuredData(property ? {
    '@context': 'https://schema.org',
    '@type': 'LodgingBusiness',
    name: property.title,
    description: property.description,
    image: [property.image, ...property.gallery].slice(0, 6),
    address: { '@type': 'PostalAddress', addressLocality: property.location.split(',')[0]?.trim(), addressRegion: property.location.split(',')[1]?.trim(), addressCountry: 'IN' },
    geo: property.lat ? { '@type': 'GeoCoordinates', latitude: property.lat, longitude: property.lng } : undefined,
    priceRange: `₹${property.priceNow}`,
    makesOffer: { '@type': 'Offer', price: property.priceNow, priceCurrency: 'INR', availability: 'https://schema.org/InStock' },
    aggregateRating: property.reviewCount > 0
      ? { '@type': 'AggregateRating', ratingValue: property.rating, reviewCount: property.reviewCount, bestRating: 5 }
      : undefined,
  } : null)

  if (error?.status === 404) return <NotFound what="stay" />
  if (error) return <div className="max-w-[1180px] mx-auto px-5 py-12"><ErrorNote message={error.message} onRetry={load} /></div>
  if (!property) return <Spinner label={t('stay.loading')} />

  const photos = [property.image, ...property.gallery]
  const search = readSearch(params)
  const saved = has(property.id)

  const share = async () => {
    const url = window.location.href.split('?')[0]
    try {
      if (navigator.share) await navigator.share({ title: property.title, url })
      else {
        await navigator.clipboard.writeText(url)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      }
    } catch {
      // share sheet dismissed
    }
  }

  return (
    <div className="max-w-[1180px] mx-auto px-5 py-8">
      <nav className="text-xs text-slate-500 mb-4" aria-label="Breadcrumb">
        <Link to="/" className="hover:text-slate-900">Home</Link>
        <span className="mx-2">/</span>
        <Link to={`/search?type=${property.type}`} className="hover:text-slate-900">{property.type}s</Link>
        <span className="mx-2">/</span>
        <span className="text-slate-700">{property.title}</span>
      </nav>

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-5">
        <div>
          <span className="inline-block text-[11px] font-bold uppercase text-brand-700 bg-brand-50 px-3 py-1 rounded-full mb-2">{property.type}</span>
          <span className="inline-block ml-2 text-[11px] font-mono font-bold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full mb-2" title="{t('stay.quoteCode')}">{propertyCode(property.id)}</span>
          {property.assured && (
            <button type="button" onClick={() => setAssuredOpen(true)} className="inline-block ml-2 text-[11px] font-bold text-white bg-brand-600 hover:bg-brand-700 px-2.5 py-1 rounded-full mb-2">
              <i className="fa-solid fa-circle-check mr-1" aria-hidden="true"></i>{t('stay.assured')}
            </button>
          )}
          {property.isNew && <span className="inline-block ml-2 text-[11px] font-extrabold text-slate-900 bg-brand-yellow-500 px-2.5 py-1 rounded-full mb-2">NEW</span>}
          {property.promoted && (
            <button type="button" onClick={() => setPromotedOpen(true)} className="inline-block ml-2 text-[11px] font-bold text-white bg-slate-900 hover:bg-slate-700 px-2.5 py-1 rounded-full mb-2">
              <i className="fa-solid fa-bullhorn mr-1" aria-hidden="true"></i>Promoted
            </button>
          )}
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">{property.title}</h1>
          {property.brand && (
            <p className="mt-2 flex items-center gap-2 text-sm">
              {property.brand.logoUrl && <img src={property.brand.logoUrl} alt="" className="w-6 h-6 rounded-lg object-cover bg-white" />}
              <span className="text-slate-600">Run by <span className="font-semibold text-slate-800">{property.brand.businessName}</span></span>
              {/* Their own site takes the booking from here, so it opens in its own tab. */}
              <a
                href={`${property.brand.url}/stays/${property.slug}`}
                target="_blank"
                rel="noopener"
                className="inline-flex items-center gap-1.5 font-bold text-brand-700 hover:text-brand-800 underline decoration-brand-200"
              >
                {t('stay.visitWebsite')}
                <i className="fa-solid fa-arrow-up-right-from-square text-[10px]" aria-hidden="true"></i>
              </a>
            </p>
          )}
          <p className="flex flex-wrap items-center gap-x-3 text-sm font-semibold text-slate-600 mt-2">
            {property.reviewCount > 0 ? (
              <a href="#reviews" className="hover:underline"><i className="fa-solid fa-star text-brand-yellow-400 mr-1" aria-hidden="true"></i>{property.rating.toFixed(2)} · {property.reviewCount} reviews</a>
            ) : (
              <span><i className="fa-solid fa-star text-brand-yellow-400 mr-1" aria-hidden="true"></i>{t('stay.newListing')}</span>
            )}
            <span aria-hidden="true">·</span>
            <a href="#location" className="hover:underline"><i className="fa-solid fa-location-dot text-slate-400 mr-1" aria-hidden="true"></i>{property.location}</a>
          </p>
        </div>
        <div className="flex space-x-2">
          <button type="button" onClick={share} className="text-sm font-semibold text-slate-700 hover:bg-slate-100 px-3 py-2 rounded-xl">
            <i className="fa-solid fa-arrow-up-from-bracket mr-2" aria-hidden="true"></i>{copied ? t('stay.linkCopied') : 'Share'}
          </button>
          <button type="button" onClick={() => toggle(property.id)} aria-pressed={saved} className="text-sm font-semibold text-slate-700 hover:bg-slate-100 px-3 py-2 rounded-xl">
            <i className={`fa-solid fa-heart mr-2 ${saved ? 'text-rose-500' : 'text-slate-400'}`} aria-hidden="true"></i>{saved ? 'Saved' : 'Save'}
          </button>
        </div>
      </div>

      {/* Gallery: the shape of each tile follows the photo the host uploaded. */}
      <PhotoMosaic
        photos={photos}
        onOpen={setPhotoIndex}
        actions={
          <>
            {property.videoUrl && (
              <button type="button" onClick={() => setVideoOpen(true)} className="bg-slate-900 text-white text-xs font-bold px-4 py-2 rounded-xl shadow">
                <i className="fa-solid fa-play mr-2" aria-hidden="true"></i>Watch video
              </button>
            )}
            <button type="button" onClick={() => setPhotoIndex(0)} className="bg-white text-slate-900 text-xs font-bold px-4 py-2 rounded-xl shadow border border-slate-200">
              <i className="fa-solid fa-grip mr-2" aria-hidden="true"></i>Show all {photos.length} photos
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-x-12 gap-y-10">
        <div className="lg:col-span-2 lg:row-start-1 space-y-10">
          <section className="flex items-center justify-between gap-4 pb-8 border-b border-slate-200">
            <div>
              <h2 className="text-lg font-bold text-slate-900">{t('stay.hostedBy', { name: property.host.name })}</h2>
              <p className="text-sm text-slate-500 mt-1">
                {property.maxGuests} guests · {property.beds} {property.beds === 1 ? 'bedroom' : 'bedrooms'} · {property.baths} {property.baths === 1 ? 'bathroom' : 'bathrooms'}
              </p>
            </div>
            <Avatar user={{ name: property.host.name, email: '', avatar: property.host.avatar }} />
          </section>

          <AskTheOwner propertyId={property.id} hostName={property.host.name} />

          {!property.revealed && (
            <section className="bg-brand-50 border border-brand-100 rounded-2xl p-4 flex gap-3">
              <i className="fa-solid fa-lock text-brand-600 mt-0.5" aria-hidden="true"></i>
              <p className="text-sm text-slate-700">
                <span className="font-bold text-slate-900">{t('stay.privateTitle')}</span> {t('stay.privateBody')}{' '}
                Everything you need to choose — photos, amenities, house rules, reviews and the area — is on this page.
              </p>
            </section>
          )}

          <ul className="flex flex-wrap gap-2" aria-label={t('stay.keyFacts')}>
            {[
              ['bed', `${property.beds} ${property.beds === 1 ? 'bedroom' : 'bedrooms'}`],
              ['bath', `${property.baths} ${property.baths === 1 ? 'bathroom' : 'bathrooms'}`],
              ['user-group', `Sleeps ${property.maxGuests}`],
              property.gatheringCapacity && ['people-group', `Gatherings up to ${property.gatheringCapacity}`],
              property.areaSqft && ['ruler-combined', `${property.areaSqft.toLocaleString('en-IN')} sq ft`],
              property.overnight && ['moon', `Check-in ${formatTime(property.checkInTime)} · out ${formatTime(property.checkOutTime)}`],
              property.dayUseSettings && ['sun', `Day out ${formatTime(property.dayUseSettings.opensAt)}–${formatTime(property.dayUseSettings.closesAt)}`],
            ].filter((x): x is [string, string] => !!x).map(([icon, text]) => (
              <li key={text} className="inline-flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-full px-3 py-1.5 text-xs font-semibold text-slate-700">
                <i className={`fa-solid fa-${icon} text-brand-600`} aria-hidden="true"></i>{text}
              </li>
            ))}
          </ul>
        </div>

        <aside id="book" className="lg:col-start-3 lg:row-start-1 lg:row-span-2 lg:sticky lg:top-28 h-max space-y-4 scroll-mt-28">
          <BookingBox property={property} initial={{ ...search, kind: params.get('kind') === 'dayuse' ? 'dayuse' : 'stay' }} />
          <div className="bg-brand-50 border border-brand-100 rounded-3xl p-5">
            <p className="font-bold text-sm text-slate-900"><i className="fa-solid fa-shield-heart text-brand-600 mr-2" aria-hidden="true"></i>{t('stay.promise')}</p>
            <ul className="mt-2 space-y-1.5 text-xs text-slate-600">
              <li><i className="fa-solid fa-check text-brand-600 mr-1.5" aria-hidden="true"></i>{t('stay.everyListingChecked')}</li>
              <li><i className="fa-solid fa-check text-brand-600 mr-1.5" aria-hidden="true"></i>If the host cancels or the place isn’t as described, we refund you in full and help you find another stay.</li>
              <li><i className="fa-solid fa-check text-brand-600 mr-1.5" aria-hidden="true"></i>No booking fees. Cancel up to 48 hours before check-in and everything but our convenience fee comes back.</li>
            </ul>
            <Link to="/trust-safety" className="inline-block mt-3 text-xs font-bold text-brand-700 underline">{t('stay.howSafe')}</Link>
          </div>
        </aside>

        <div className="lg:col-span-2 lg:row-start-2 space-y-10">
          <section>
            <h2 className="text-lg font-bold text-slate-900 mb-3">{t('stay.aboutSpace')}</h2>
            {property.description.split('\n\n').map((para, i) => (
              <p key={i} className="text-sm text-slate-600 leading-relaxed mb-3 max-w-prose">{para}</p>
            ))}
          </section>

          {property.amenities.length > 0 && (
            <section className="pt-8 border-t border-slate-200">
              <h2 className="text-lg font-bold text-slate-900 mb-4">What this place offers</h2>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {property.amenities.map((a) => (
                  <li key={a.name} className="flex items-center space-x-3 text-sm text-slate-700">
                    <i className={`fa-solid fa-${a.icon} w-5 text-center text-brand-600`} aria-hidden="true"></i>
                    <span>{a.name}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {property.videoUrl && (
            <section className="pt-8 border-t border-slate-200">
              <h2 className="text-lg font-bold text-slate-900 mb-1"><i className="fa-solid fa-video text-brand-600 mr-2" aria-hidden="true"></i>{t('stay.videoTour')}</h2>
              <p className="text-sm text-slate-500 mb-4">{t('stay.videoNote')}</p>
              <VideoPlayer url={property.videoUrl} title={property.title} />
            </section>
          )}

          {property.dayUseSettings && (
            <section className="pt-8 border-t border-slate-200">
              <h2 className="text-lg font-bold text-slate-900 mb-1"><i className="fa-solid fa-sun text-brand-yellow-500 mr-2" aria-hidden="true"></i>{t('search.dayUse')}</h2>
              <p className="text-sm text-slate-600 max-w-prose">
                Book the property for a picnic, pool day or celebration: {price(property.dayUseSettings.price)} for {property.dayUseSettings.blockHours} hours
                {property.dayUseSettings.extraHourPrice > 0 && <>, then {price(property.dayUseSettings.extraHourPrice)} for each extra hour</>}, any time between {formatTime(property.dayUseSettings.opensAt)} and {formatTime(property.dayUseSettings.closesAt)}
                {property.gatheringCapacity ? `, for up to ${property.gatheringCapacity} people` : ''}.
              </p>
            </section>
          )}

          <section id="rules" className="pt-8 border-t border-slate-200">
            <h2 className="text-lg font-bold text-slate-900 mb-4">{t('stay.houseRules')}</h2>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {HOUSE_RULES.map((r) => {
                const ok = property.houseRules[r.key]
                return (
                  <li key={r.key} className="flex items-center gap-3 text-sm text-slate-700">
                    <span className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${ok ? 'bg-brand-50 text-brand-600' : 'bg-rose-50 text-rose-500'}`}>
                      <i className={`fa-solid fa-${r.icon} text-xs`} aria-hidden="true"></i>
                    </span>
                    <span><span className="sr-only">{ok ? `${t('stay.allowed')} ` : `${t('stay.notAllowed')} `}</span>{t(`rule.${r.key}.${ok ? 'yes' : 'no'}`)}</span>
                  </li>
                )
              })}
              {property.houseRules.quietAfter && (
                <li className="flex items-center gap-3 text-sm text-slate-700">
                  <span className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 bg-slate-100 text-slate-500"><i className="fa-solid fa-volume-low text-xs" aria-hidden="true"></i></span>
                  Quiet hours from {formatTime(property.houseRules.quietAfter)}
                </li>
              )}
            </ul>
            {property.houseRules.notes && <p className="mt-4 text-sm text-slate-600 bg-slate-50 rounded-2xl p-4 whitespace-pre-line max-w-prose">{property.houseRules.notes}</p>}
            {property.securityDeposit > 0 && (
              <div className="mt-4 flex items-start gap-3 bg-amber-50 border border-amber-100 rounded-2xl p-4 max-w-prose">
                <i className="fa-solid fa-shield-halved text-amber-600 mt-0.5" aria-hidden="true"></i>
                <p className="text-sm text-slate-700">
                  <span className="font-bold">Refundable damage deposit: {price(property.securityDeposit)}.</span>{' '}
                  {depositsOnline
                    ? `Taken with your payment and held by us, not by the owner, and returned in full within ${deposits.claimHours} hours of check-out unless the owner claims against it.`
                    : t('stay.depositNote')}
                </p>
              </div>
            )}
          </section>

          <section id="location" className="pt-8 border-t border-slate-200">
            <h2 className="text-lg font-bold text-slate-900 mb-1">{t('stay.location')}</h2>
            <p className="text-sm text-slate-500 mb-4">{property.location}. The map shows the area; the exact address is shared once your booking is confirmed.</p>
            <div className="h-80 rounded-3xl overflow-hidden border border-slate-200 bg-slate-100">
              <Suspense fallback={<div className="h-full flex items-center justify-center text-sm text-slate-400">Loading map…</div>}>
                <PropertyMap pins={[property]} plain zoom={10} />
              </Suspense>
            </div>
          </section>

          <section id="reviews" className="pt-8 border-t border-slate-200 space-y-5">
            <h2 className="text-lg font-bold text-slate-900">
              {property.reviewCount > 0 ? (
                <><i className="fa-solid fa-star text-brand-yellow-400 mr-2" aria-hidden="true"></i>{property.rating.toFixed(2)} · {property.reviewCount} reviews</>
              ) : t('stay.noReviews')}
            </h2>
            {property.ratingBreakdown.count > 0 && <RatingSummary breakdown={property.ratingBreakdown} average={property.rating} />}
            {property.reviewableBookingCode && <ReviewForm slug={property.slug} bookingCode={property.reviewableBookingCode} onPosted={load} />}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {property.reviews.map((r) => (
                <article key={r.id} className="bg-white border border-slate-200 rounded-2xl p-5">
                  <div className="flex items-center justify-between mb-2">
                    <div>
                      <p className="font-bold text-sm text-slate-900">{r.authorName}</p>
                      <p className="text-xs text-slate-400">{formatDate(r.createdAt.slice(0, 10), { month: 'long', year: 'numeric' })}</p>
                    </div>
                    <p className="text-right text-xs font-bold text-slate-700" aria-label={`${r.rating} out of 5 stars`}>
                      <i className="fa-solid fa-star text-brand-yellow-500 mr-1" aria-hidden="true"></i>{r.rating}
                      {r.propertyRating !== null && r.serviceRating !== null && (
                        <span className="block font-normal text-[11px] text-slate-400 mt-0.5">Property {r.propertyRating} · Service {r.serviceRating}</span>
                      )}
                    </p>
                  </div>
                  <p className="text-sm text-slate-600">{r.comment}</p>
                  {r.reply && (
                    <div className="mt-3 border-l-4 border-brand-200 bg-slate-50 rounded-r-xl pl-3 pr-3 py-2">
                      <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">
                        {property.host.name}’s reply
                      </p>
                      <p className="text-sm text-slate-600 mt-1 whitespace-pre-line">{r.reply}</p>
                    </div>
                  )}
                </article>
              ))}
            </div>
            {property.reviewCount > property.reviews.length && (
              <p className="text-xs text-slate-500">Showing the latest {property.reviews.length} of {property.reviewCount} reviews.</p>
            )}
          </section>
        </div>

      </div>

      {property.similar.length > 0 && (
        <section className="mt-16 pt-10 border-t border-slate-200">
          <h2 className="text-lg font-bold text-slate-900 mb-1">{t('stay.similar')}</h2>
          <p className="text-sm text-slate-500 mb-6">{t('stay.similarNote')}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {property.similar.map((p, i) => <PropertyCard key={p.id} property={p} index={i} />)}
          </div>
        </section>
      )}

      {/* Phones: a bar that stays on screen with the price and a jump to the booking box. */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-slate-200 px-5 py-3 flex items-center justify-between gap-4">
        <div className="min-w-0">
          {property.overnight ? (
            <p className="font-extrabold text-slate-900 truncate">{price(property.price)}<span className="text-xs font-normal text-slate-500"> / night</span></p>
          ) : property.dayUseSettings && (
            <p className="font-extrabold text-slate-900 truncate">{price(property.dayUseSettings.price)}<span className="text-xs font-normal text-slate-500"> for {property.dayUseSettings.blockHours}h</span></p>
          )}
          <p className="text-[11px] text-slate-500 truncate">
            {property.management === 'managed' ? t('stay.instantBook') : t('stay.hostReplies', { hours: REQUEST_HOURS })}
            {property.dayUseSettings && property.overnight ? ' · Day out available' : ''}
          </p>
        </div>
        <a href="#book" onClick={(e) => { e.preventDefault(); document.getElementById('book')?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }}
          className="shrink-0 bg-gradient-to-r from-brand-600 to-brand-500 text-white font-bold py-3 px-6 rounded-2xl text-sm shadow-lg shadow-brand-500/20">
          {property.management === 'managed' ? 'Reserve' : 'Request'}
        </a>
      </div>
      <div className="lg:hidden h-20" aria-hidden="true" />

      <Modal open={videoOpen} onClose={() => setVideoOpen(false)} title={`${property.title} · video tour`} size="lg">
        <VideoPlayer url={property.videoUrl} title={property.title} autoPlay />
      </Modal>

      <Modal open={promotedOpen} onClose={() => setPromotedOpen(false)} title={t('stay.promotedStay')}>
        <div className="space-y-3 text-sm text-slate-600">
          <p className="flex items-center gap-2 font-bold text-slate-900"><i className="fa-solid fa-bullhorn text-slate-700" aria-hidden="true"></i>{t('stay.promotedMeans')}</p>
          <p>The host is paying BookYourGetaway to show this listing more often, for example at the top of search results or on our homepage.</p>
          <p>It doesn’t change anything else: reviews are only from guests who stayed, the price is the host’s own, and promoted stays are checked and must follow the same rules as every other listing.</p>
        </div>
      </Modal>

      <Modal open={assuredOpen} onClose={() => setAssuredOpen(false)} title={t('stay.assured')}>
        <div className="space-y-3 text-sm text-slate-600">
          <p className="flex items-center gap-2 font-bold text-slate-900"><i className="fa-solid fa-circle-check text-brand-600" aria-hidden="true"></i>{t('stay.badgeMeans')}</p>
          <p>Our team has visited or thoroughly reviewed this property: the photos match, the amenities are real, and the host answers guests quickly.</p>
          <p>Assured stays are re-checked whenever the listing changes, and we step in ourselves if anything goes wrong during your stay.</p>
        </div>
      </Modal>

      <Modal open={photoIndex !== null} onClose={() => setPhotoIndex(null)} title={`${property.title} · photo ${(photoIndex ?? 0) + 1} of ${photos.length}`} size="xl">
        {photoIndex !== null && (
          <div className="space-y-4">
            <img key={photoIndex} src={photos[photoIndex]} alt="" className="w-full max-h-[65vh] object-contain rounded-2xl bg-slate-100 animate-fade-in" />
            <div className="flex items-center justify-between">
              <button type="button" onClick={() => setPhotoIndex((photoIndex + photos.length - 1) % photos.length)} className="text-sm font-bold px-4 py-2 rounded-xl hover:bg-slate-100">
                <i className="fa-solid fa-chevron-left mr-2" aria-hidden="true"></i>Previous
              </button>
              <div className="flex gap-2 overflow-x-auto">
                {photos.map((src, i) => (
                  <button key={src + i} type="button" onClick={() => setPhotoIndex(i)} aria-label={`Photo ${i + 1}`} className={`w-14 h-10 rounded-lg overflow-hidden shrink-0 ${i === photoIndex ? 'ring-2 ring-brand-600' : 'opacity-60'}`}>
                    <img src={src} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => setPhotoIndex((photoIndex + 1) % photos.length)} className="text-sm font-bold px-4 py-2 rounded-xl hover:bg-slate-100">
                Next<i className="fa-solid fa-chevron-right ml-2" aria-hidden="true"></i>
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}

/** Overall stars, how many reviews gave each rating, and the property and service averages. */
function RatingSummary({ breakdown, average }: { breakdown: RatingBreakdown; average: number }) {
  const t = useT()
  const most = Math.max(1, ...breakdown.stars)
  return (
    <div className="grid sm:grid-cols-2 gap-6 bg-slate-50 rounded-3xl p-5">
      <div>
        <p className="text-3xl font-extrabold text-slate-900">{average.toFixed(2)}<span className="text-base font-bold text-slate-400"> / 5</span></p>
        <p className="text-xs text-slate-500 mb-3">From {breakdown.count} published {breakdown.count === 1 ? 'review' : 'reviews'}</p>
        <ul className="space-y-1">
          {breakdown.stars.map((count, i) => {
            const star = 5 - i
            return (
              <li key={star} className="flex items-center gap-2 text-xs text-slate-600">
                <span className="w-10 shrink-0">{star} star</span>
                <span className="flex-1 h-2 rounded-full bg-slate-200 overflow-hidden">
                  <span className="block h-full bg-brand-500 rounded-full" style={{ width: `${(count / most) * 100}%` }} />
                </span>
                <span className="w-6 text-right tabular-nums">{count}</span>
              </li>
            )
          })}
        </ul>
      </div>
      <dl className="space-y-4 self-center">
        {([['The property', breakdown.property, 'house-chimney'], ['The service', breakdown.service, 'headset']] as const).map(([label, value, icon]) => (
          <div key={label} className="flex items-center justify-between gap-4">
            <dt className="text-sm text-slate-700"><i className={`fa-solid fa-${icon} text-brand-600 mr-2`} aria-hidden="true"></i>{label}</dt>
            <dd className="font-extrabold text-slate-900 tabular-nums">{value === null ? '—' : value.toFixed(1)}</dd>
          </div>
        ))}
        <p className="text-xs text-slate-400">{t('stay.ratingSplit')}</p>
      </dl>
    </div>
  )
}

/** Plays an uploaded video, or embeds a YouTube or Vimeo link. */
function VideoPlayer({ url, title, autoPlay = false }: { url: string; title: string; autoPlay?: boolean }) {
  const t = useT()
  const embed = embedUrl(url)
  if (embed) {
    return (
      <iframe src={`${embed}${autoPlay ? '?autoplay=1' : ''}`} title={`${title} video tour`} loading="lazy"
        className="w-full aspect-video rounded-2xl border border-slate-200 bg-slate-900"
        allow="accelerometer; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
    )
  }
  if (!isPlayableVideo(url)) {
    return <a href={url} target="_blank" rel="noreferrer" className="text-sm font-bold text-brand-700 underline">{t('stay.watchTour')}</a>
  }
  return <video src={url} controls playsInline autoPlay={autoPlay} preload="metadata" className="w-full max-h-[70vh] rounded-2xl bg-slate-900" />
}
