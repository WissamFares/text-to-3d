import { useEffect, useRef, useState } from 'react'
import type { FileKind } from './download'
import { Icon } from './Icons'

type Props = {
  disabled: boolean // true while the AI is working
  onDownload: (kind: FileKind) => void
}

export default function DownloadMenu({ disabled, onDownload }: Props) {
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

  // While the menu is open, a click outside or Escape closes it.
  useEffect(() => {
    if (!open) return
    function handleClick(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setOpen(false)
      buttonRef.current?.focus()
    }
    document.addEventListener('pointerdown', handleClick)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('pointerdown', handleClick)
      document.removeEventListener('keydown', handleKey)
    }
  }, [open])

  function choose(kind: FileKind) {
    setOpen(false)
    onDownload(kind)
  }

  return (
    <div className="download" ref={menuRef}>
      <button
        ref={buttonRef}
        onClick={() => setOpen(!open)}
        disabled={disabled}
        aria-expanded={open}
        title="Download the model"
        aria-label="Download"
      >
        <Icon name="download" />
        <span>Download</span>
      </button>
      {open && !disabled && (
        <div className="card menu">
          <button onClick={() => choose('glb')} title="Keeps the colors, the names and the size in meters">
            GLB (with colors)
          </button>
          <button
            onClick={() => choose('stl')}
            title="The longest side becomes 100 mm, because 3D printing programs read STL numbers as millimeters"
          >
            STL (for 3D printing)
          </button>
        </div>
      )}
    </div>
  )
}
