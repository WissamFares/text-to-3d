import { useState } from 'react'
import type { Piece } from './types'

type Props = {
  deleted: Piece[]
  disabled: boolean // true while the AI is working, or when the model is full
  onRestore: (place: number) => void
}

export default function DeletedPanel({ deleted, disabled, onRestore }: Props) {
  const [open, setOpen] = useState(false)

  return (
    <div className="deleted">
      <button onClick={() => setOpen(!open)} aria-expanded={open}>
        Deleted ({deleted.length})
      </button>
      {open && (
        <ul>
          {deleted.map((piece, index) => (
            // Names can repeat, so we use the place in the list as the key.
            <li key={index}>
              <span className="dot" style={{ background: piece.color }} />
              <span className="name">{piece.name}</span>
              <button
                onClick={() => onRestore(index)}
                disabled={disabled}
                aria-label={`Restore ${piece.name}`}
              >
                Restore
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
