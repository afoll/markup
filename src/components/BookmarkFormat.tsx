import { Bold, Check, Italic, Palette } from 'lucide-react'
import type { BookmarkStyle } from '../types'

const palette = [
  ['Default', undefined], ['Red', '#b91c1c'], ['Amber', '#a04c06'],
  ['Green', '#047047'], ['Blue', '#1d4ed8'], ['Purple', '#7e22ce'],
] as const

interface Props {
  value: BookmarkStyle
  change: (patch: BookmarkStyle) => void
  custom?: boolean
}

export default function BookmarkFormat({ value, change, custom }: Props) {
  return (
    <div className="flex gap-1 items-center" role="group" aria-label="Bookmark title formatting">
      <button type="button" className="tool" aria-label="Bold" title="Bold" aria-pressed={!!value.bold}
        onClick={() => change({ bold: value.bold ? undefined : true })}><Bold /></button>
      <button type="button" className="tool" aria-label="Italic" title="Italic" aria-pressed={!!value.italic}
        onClick={() => change({ italic: value.italic ? undefined : true })}><Italic /></button>
      <span className="divider !mx-1" />
      {palette.map(([name, color]) => (
        <button key={name} type="button" aria-label={`${name} title color`} title={`${name} title color`}
          className="w-6 h-7 grid place-items-center rounded-md hover:bg-gray-100"
          aria-pressed={value.color === color} onClick={() => change({ color })}>
          <span className="h-5 w-5 grid place-items-center rounded-full text-white ring-1 ring-gray-200" style={{ backgroundColor: color ?? '#20252d' }}>
            {value.color === color && <Check size={13} strokeWidth={3} />}
          </span>
        </button>
      ))}
      {custom && <label className="tool cursor-pointer overflow-hidden focus-within:ring-2 ring-blue-600" title="Custom title color">
        <Palette style={{ color: value.color }} />
        <input type="color" className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          aria-label="Custom title color" value={value.color ?? '#20252d'} onChange={e => change({ color: e.target.value })} />
      </label>}
    </div>
  )
}
