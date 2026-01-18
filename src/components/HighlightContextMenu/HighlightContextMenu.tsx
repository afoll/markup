import { useState, useEffect } from 'react'
import { useHighlightStore } from '../../stores/highlightStore'
import FloatingColorPicker from '../FloatingColorPicker/FloatingColorPicker'

interface HighlightContextMenuProps {
  position: { x: number, y: number }
  highlightId: string
  onClose: () => void
}

function HighlightContextMenu({
  position,
  highlightId,
  onClose
}: HighlightContextMenuProps) {
  const { highlights, removeHighlight, updateHighlightColor } = useHighlightStore()
  const [showColorPicker, setShowColorPicker] = useState(false)

  const highlight = highlights.get(highlightId)

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      const target = e.target as Element
      if (!target.closest('.context-menu') && !target.closest('.color-picker')) {
        onClose()
      }
    }

    // Add delay to prevent immediate close
    const timer = setTimeout(() => {
      document.addEventListener('click', handleClick)
    }, 100)

    return () => {
      clearTimeout(timer)
      document.removeEventListener('click', handleClick)
    }
  }, [onClose])

  if (!highlight) return null

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(highlight.text)
      onClose()
    } catch (error) {
      console.error('Failed to copy text:', error)
      alert('Failed to copy text to clipboard')
    }
  }

  const handleDelete = () => {
    removeHighlight(highlightId)
    onClose()
  }

  const handleChangeColor = () => {
    setShowColorPicker(true)
  }

  return (
    <>
      <div
        className="context-menu fixed z-50 bg-white rounded-lg shadow-lg py-1 min-w-[160px]"
        style={{
          left: `${position.x}px`,
          top: `${position.y}px`
        }}
      >
        <button
          className="w-full px-4 py-2 text-left hover:bg-gray-100 text-sm"
          onClick={handleChangeColor}
        >
          Change Color
        </button>
        <button
          className="w-full px-4 py-2 text-left hover:bg-gray-100 text-sm"
          onClick={handleCopyText}
        >
          Copy Text
        </button>
        <div className="border-t border-gray-200 my-1" />
        <button
          className="w-full px-4 py-2 text-left hover:bg-gray-100 text-sm text-red-600"
          onClick={handleDelete}
        >
          Delete
        </button>
      </div>

      {showColorPicker && (
        <FloatingColorPicker
          position={position}
          selectedColor={highlight.color}
          onColorSelect={(color) => {
            updateHighlightColor(highlightId, color)
            setShowColorPicker(false)
            onClose()
          }}
          onClose={() => {
            setShowColorPicker(false)
            onClose()
          }}
        />
      )}
    </>
  )
}

export default HighlightContextMenu
