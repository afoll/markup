import { useEffect } from 'react'
import { Check, MessageSquarePlus } from 'lucide-react'
import { colors } from '../../stores/highlightStore'
import type { HighlightColor, TextMarkStyle } from '../../types'
import { modifier } from '../../hooks/useKeyboardShortcuts'
import { textMarkTools } from '../textMarkTools'

interface SwatchProps {
  selectedColor: HighlightColor
  onColorSelect: (color: HighlightColor) => void
  markStyle?: TextMarkStyle
}

export function Swatches({ selectedColor, onColorSelect, markStyle = 'highlight' }: SwatchProps) {
  const label = textMarkTools[markStyle].label
  return (
    <div className="flex items-center p-1.5 gap-2.5" onMouseDown={e => e.preventDefault()}>
      {(Object.keys(colors) as HighlightColor[]).map(color => (
        <button key={color} className="h-6 w-6 rounded-full grid place-items-center hover:scale-110 transition-transform text-gray-800 ring-1 ring-inset ring-black/5"
          aria-pressed={selectedColor === color} title={`${label} in ${color}`} aria-label={`${label} in ${color}`}
          style={{ backgroundColor: colors[color] }} onClick={() => onColorSelect(color)}>
          {color === selectedColor && <Check size={14} strokeWidth={2.5} />}
        </button>
      ))}
    </div>
  )
}

export default function FloatingColorPicker({ position, onClose, onComment, selectedColor, onMark }: {
  selectedColor: HighlightColor, onMark: (style: TextMarkStyle, color?: HighlightColor) => void,
  position: { x: number, y: number }, onClose: () => void, onComment: () => void
}) {
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!(e.target as Element).closest('.color-picker')) onClose()
    }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [onClose])

  const width = 300
  return (
    <div className="color-picker popover !fixed z-50 flex items-center" onMouseDown={e => e.preventDefault()} style={{
      width, left: Math.min(window.innerWidth - width - 8, Math.max(8, position.x - width / 2)),
      top: position.y > 66 ? position.y - 58 : position.y + 26,
    }}>
      <Swatches selectedColor={selectedColor} onColorSelect={color => onMark('highlight', color)} />
      <span className="divider !mx-1" />
      {(['underline', 'strikethrough'] as const).map(style => {
        const { label, Icon, shortcut } = textMarkTools[style]
        return <button key={style} className="tool" aria-label={label + ' selection'}
          title={`${label} in ${selectedColor} (${modifier}+${shortcut})`} onClick={() => onMark(style)}><Icon /></button>
      })}
      <span className="divider !mx-1" />
      <button className="tool" title="Comment on selection" aria-label="Comment on selection" onClick={onComment}><MessageSquarePlus /></button>
    </div>
  )
}
