import { useEffect } from 'react'
import { Check, MessageSquarePlus } from 'lucide-react'
import { colors } from '../../stores/highlightStore'
import type { HighlightColor } from '../../types'

interface SwatchProps {
  selectedColor: HighlightColor
  onColorSelect: (color: HighlightColor) => void
}

export function Swatches({ selectedColor, onColorSelect }: SwatchProps) {
  return (
    <div className="flex items-center p-1.5 gap-2.5" onMouseDown={e => e.preventDefault()}>
      {(Object.keys(colors) as HighlightColor[]).map(color => (
        <button key={color} className="h-6 w-6 rounded-full grid place-items-center hover:scale-110 transition-transform text-gray-800 ring-1 ring-inset ring-black/5"
          aria-pressed={selectedColor === color} title={`Highlight in ${color}`} aria-label={`Highlight in ${color}`}
          style={{ backgroundColor: colors[color] }} onClick={() => onColorSelect(color)}>
          {color === selectedColor && <Check size={14} strokeWidth={2.5} />}
        </button>
      ))}
    </div>
  )
}

export default function FloatingColorPicker({ position, onClose, onComment, ...props }: SwatchProps & {
  position: { x: number, y: number }, onClose: () => void, onComment: () => void
}) {
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!(e.target as Element).closest('.color-picker')) onClose()
    }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [onClose])

  return (
    <div className="color-picker popover !fixed z-50 flex items-center" style={{
      left: Math.min(window.innerWidth - 240, Math.max(8, position.x - 112)),
      top: position.y > 66 ? position.y - 58 : position.y + 26,
    }}>
      <Swatches {...props} />
      <span className="divider !mx-1" />
      <button className="tool" title="Comment on selection" aria-label="Comment on selection"
        onMouseDown={e => e.preventDefault()} onClick={onComment}><MessageSquarePlus /></button>
    </div>
  )
}
