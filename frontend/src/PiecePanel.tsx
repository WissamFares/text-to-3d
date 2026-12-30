import { useState } from 'react'
import { Icon } from './Icons'
import { MAX_SIZE } from './types'
import type { Piece } from './types'

// The names of the size numbers, in the same order as in the JSON.
const SIZE_LABELS = {
  box: ['Length', 'Height', 'Width'],
  cylinder: ['Radius', 'Height'],
}

function isGoodSize(text: string) {
  const size = Number(text) // an empty text becomes 0, so it is refused too
  return size > 0 && size <= MAX_SIZE
}

type Props = {
  piece: Piece
  disabled: boolean // true while the AI is working
  canDelete: boolean
  onEditStart: () => void // the user opens the color picker or enters a field
  onChange: (piece: Piece) => void
  onDelete: () => void
  onClose: () => void
}

export default function PiecePanel(props: Props) {
  const { piece, disabled, canDelete, onEditStart, onChange, onDelete, onClose } = props
  // What is typed in the size fields. We keep it as text, because while you type
  // it may not be a good number yet, for example "" or "0.".
  const [texts, setTexts] = useState(
    piece.size.map((size) => String(Number(size.toPrecision(4)))),
  )

  function handleSize(index: number, text: string) {
    setTexts(texts.map((old, i) => (i === index ? text : old)))
    if (!isGoodSize(text)) return // the message below tells what is wrong
    if (Number(text) === piece.size[index]) return // nothing changed, like 0.5 and 0.50
    const size = piece.size.map((old, i) => (i === index ? Number(text) : old))
    onChange({ ...piece, size } as Piece)
  }

  return (
    <fieldset className="card panel" disabled={disabled}>
      <div className="row">
        <h2>Selected piece</h2>
        <span className="badge">{piece.shape === 'box' ? 'Box' : 'Cylinder'}</span>
        <button className="small close" onClick={onClose} aria-label="Clear the selection">
          <Icon name="close" />
        </button>
      </div>
      <div className="row piece">
        <strong className="name">{piece.name}</strong>
        <input
          type="color"
          aria-label="Color"
          value={piece.color}
          onClick={onEditStart}
          onChange={(event) => onChange({ ...piece, color: event.target.value })}
        />
      </div>
      <div className="sizes">
        {SIZE_LABELS[piece.shape].map((label, index) => (
          <label key={label}>
            {label}
            <input
              type="number"
              step="0.1"
              value={texts[index]}
              onFocus={onEditStart}
              onChange={(event) => handleSize(index, event.target.value)}
            />
          </label>
        ))}
      </div>
      {!texts.every(isGoodSize) && <p>A size must be above 0 and at most {MAX_SIZE}.</p>}
      <button className="danger" onClick={onDelete} disabled={!canDelete}>
        <Icon name="trash" />
        Delete
      </button>
    </fieldset>
  )
}
