import { useId, useState } from 'react'
import { PhotoUpload } from './PhotoUpload'

interface Props {
  label: string
  value: string
  onChange: (url: string) => void
  /** Storage folder: website content (admins), listing photos or profile photos. */
  purpose?: 'content' | 'listing' | 'avatar'
  error?: React.ReactNode
  /** Preview shape: wide for banners and heroes, square for cards and people. */
  shape?: 'wide' | 'square' | 'round'
  small?: boolean
}

/** A photo picker for editors: preview, upload, replace or remove, with pasting a link as a fallback. */
export function ImageField({ label, value, onChange, purpose = 'content', error, shape = 'wide', small = false }: Props) {
  const [linkOpen, setLinkOpen] = useState(false)
  const id = useId()
  // Small fields sit three to a column. There the preview goes above the buttons rather than beside
  // them: side by side, the preview alone ate the column and the upload button spilled out of the
  // card. The round shape stays a fixed circle, which is what a face looks right in.
  const box = small
    ? (shape === 'round' ? 'w-16 h-16 rounded-full' : 'w-full max-w-[7rem] aspect-square rounded-xl')
    : shape === 'wide' ? 'w-40 h-24 rounded-xl' : shape === 'round' ? 'w-20 h-20 rounded-full' : 'w-24 h-24 rounded-xl'

  return (
    <div className="min-w-0">
      <p id={`${id}-label`} className={`block font-bold uppercase text-slate-500 mb-1 ${small ? 'text-[10px]' : 'text-xs'}`}>{label}</p>
      <div className={small ? 'space-y-2' : 'flex items-center gap-4'}>
        {value ? (
          <img src={value} alt="" className={`${box} object-cover border border-slate-200 bg-slate-100 shrink-0`} />
        ) : (
          <span className={`${box} shrink-0 border-2 border-dashed border-slate-200 bg-slate-50 text-slate-300 flex items-center justify-center`} aria-hidden="true">
            <i className={`fa-solid fa-image ${small ? 'text-base' : 'text-xl'}`}></i>
          </span>
        )}
        <div className="space-y-2 min-w-0">
          <PhotoUpload
            purpose={purpose}
            label={small ? (value ? 'Replace' : 'Upload') : value ? 'Replace photo' : 'Upload photo'}
            onUploaded={(url) => { onChange(url); setLinkOpen(false) }}
          />
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-bold">
            {value && <button type="button" onClick={() => onChange('')} className="text-rose-600 hover:underline">Remove</button>}
            <button type="button" onClick={() => setLinkOpen(!linkOpen)} aria-expanded={linkOpen} className="text-slate-500 hover:underline text-left">
              {linkOpen ? 'Hide link' : small ? 'Paste link' : 'Paste a link instead'}
            </button>
          </div>
        </div>
      </div>
      {linkOpen && (
        <input aria-labelledby={`${id}-label`} value={value} onChange={(e) => onChange(e.target.value.trim())} placeholder="https://…"
          className="mt-2 w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs font-mono focus:outline-none focus:border-brand-500" />
      )}
      {error}
    </div>
  )
}
