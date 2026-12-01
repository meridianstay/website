import { useBrand } from './brand'

interface LogoProps {
  /** Overrides the small caps line under the wordmark (normally set in the control centre). */
  subtitle?: string
  /** Link target; pass null when the caller wraps the logo in its own link. */
  href?: string | null
}

/** The app's logo and name, as set in the control centre (Branding). */
export function Logo({ subtitle, href = '/' }: LogoProps) {
  const brand = useBrand()
  const Wrapper = href === null ? 'span' : 'a'
  const line = subtitle ?? brand.subtitle
  return (
    <Wrapper href={href ?? undefined} className="flex items-center space-x-2 sm:space-x-3 min-w-0" aria-label={href === null ? undefined : `${brand.name}${brand.accent} home`.trim()}>
      <LogoMark />
      {(brand.showName || !brand.logoUrl) && (
        // The name is given room to shrink and cut off rather than push the header off the side of
        // a narrow screen. The mark beside it never shrinks, so the logo stays recognisable even
        // where a long business name has to be trimmed.
        <div className="leading-tight min-w-0">
          {/* The name and the accent are two halves of one word, so they wrap and cut off as one. */}
          <span className="block truncate text-lg sm:text-xl tracking-tight">
            <span className="font-extrabold bg-gradient-to-r from-brand-700 to-brand-600 bg-clip-text text-transparent">{brand.name}</span>
            {brand.accent && <span className="font-bold text-brand-yellow-600">{brand.accent}</span>}
          </span>
          {line && <span className="block truncate text-[10px] uppercase tracking-widest text-slate-400 font-semibold">{line}</span>}
        </div>
      )}
    </Wrapper>
  )
}

/** The square mark: an uploaded logo when there is one, otherwise the sun over the ridge. */
export function LogoMark({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const brand = useBrand()
  const box = size === 'sm' ? 'w-8 h-8 rounded-xl' : 'w-11 h-11 rounded-2xl shadow-md shadow-brand-500/20'
  if (brand.logoUrl) return <img src={brand.logoUrl} alt="" className={`${box} object-cover shrink-0 bg-white`} />
  const icon = size === 'sm' ? '' : 'text-xl'
  return (
    <div className={`${box} bg-gradient-to-tr from-brand-600 to-brand-yellow-500 flex items-center justify-center text-white shrink-0`}>
      <i className={`fa-solid fa-mountain-sun ${icon}`} aria-hidden="true"></i>
    </div>
  )
}
