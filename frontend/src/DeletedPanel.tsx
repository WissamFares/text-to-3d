import { useState } from 'react'
import { Icon } from './Icons'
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
      {open && (
        <div className="card">
          <h2>Deleted pieces</h2>
          <ul>
            {deleted.map((piece, index) => (
              // Names can repeat, so we use the place in the list as the key.
              <li key={index} className="row">
                <span className="dot" style={{ background: piece.color }} />
                <span className="name">{piece.name}</span>
                <button
                  className="small"
                  onClick={() => onRestore(index)}
                  disabled={disabled}
                  aria-label={`Restore ${piece.name}`}
                >
                  Restore
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <button onClick={() => setOpen(!open)} aria-expanded={open}>
        <Icon name="trash" />
        Deleted ({deleted.length})
      </button>
    </div>
  )
}
