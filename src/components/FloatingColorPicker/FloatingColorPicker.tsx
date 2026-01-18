import { useEffect } from 'react'
import type { HighlightColor } from '../../types'

interface FloatingColorPickerProps {
  position: { x: number, y: number }
  selectedColor: HighlightColor
  onColorSelect: (color: HighlightColor) => void
  onClose: () => void
}

const colors: HighlightColor[] = ['yellow', 'green', 'blue', 'pink', 'orange']

const colorMap: Record<HighlightColor, string> = {
  yellow: '#ffeb3b',
  green: '#4caf50',
  blue: '#2196f3',
  pink: '#e91e63',
  orange: '#ff9800'
}

function FloatingColorPicker({
  position,
  selectedColor,
  onColorSelect,
  onClose
}: FloatingColorPickerProps) {
  // Position above/below selection based on available space
  const top = position.y > window.innerHeight - 100
    ? position.y - 70
    : position.y + 10

  // Close on click outside
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      const target = e.target as Element
      if (!target.closest('.color-picker')) {
        onClose()
      }
    }

    // Add delay to prevent immediate close from selection click
    const timer = setTimeout(() => {
      document.addEventListener('click', handleClick)
    }, 100)

    return () => {
      clearTimeout(timer)
      document.removeEventListener('click', handleClick)
    }
  }, [onClose])

  return (
    <div
      className="color-picker fixed z-50 bg-white rounded-lg shadow-lg p-2 flex gap-2"
      style={{
        left: `${position.x}px`,
        top: `${top}px`,
        transform: 'translateX(-50%)'
      }}
    >
      {colors.map(color => (
        <button
          key={color}
          className={`w-8 h-8 rounded-full border-2 hover:scale-110 transition-transform ${
            color === selectedColor ? 'border-blue-500 scale-110' : 'border-gray-300'
          }`}
          style={{ backgroundColor: colorMap[color] }}
          onClick={() => onColorSelect(color)}
          title={color}
        />
      ))}
    </div>
  )
}

export default FloatingColorPicker
