import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import DeletedPanel from './DeletedPanel'
import ModelViewer from './ModelViewer'
import PiecePanel from './PiecePanel'
import { MAX_PIECES } from './types'
import type { Piece } from './types'

const BACKEND_URL = 'http://localhost:8000'
const MAX_UNDO = 20

// One saved version of the model, to go back to with Undo.
type Version = {
  pieces: Piece[]
  deleted: Piece[]
  modelNumber: number
}

// Asks the backend for a list of pieces. "options" is only needed for POST.
async function fetchPieces(path: string, options?: RequestInit): Promise<Piece[]> {
  let response: Response
  try {
    response = await fetch(BACKEND_URL + path, options)
  } catch {
    // fetch only fails like this when it gets no answer it can read.
    throw new Error('Cannot reach the backend. Is it running on port 8000?')
  }

  const data = await response.json()
  if (!response.ok) {
    // The backend puts its explanation in "detail".
    throw new Error(
      typeof data.detail === 'string' ? data.detail : 'The backend refused this request.',
    )
  }
  return data
}

export default function App() {
  const [pieces, setPieces] = useState<Piece[] | null>(null)
  const [deleted, setDeleted] = useState<Piece[]>([]) // removed with the Delete button
  const [modelNumber, setModelNumber] = useState(0) // goes up for every new model
  const [selected, setSelected] = useState<number | null>(null) // place in the list
  const [history, setHistory] = useState<Version[]>([]) // the newest is last
  // Should the next edit in the panel be a new undo step? While you type a
  // number or drag in the color picker it is false, so it all counts as one.
  const newStepRef = useRef(true)
  const [error, setError] = useState('')
  const [prompt, setPrompt] = useState('') // text for a new model
  const [change, setChange] = useState('') // text for a change
  // Which request is running now. There is only one, so they can't run together.
  const [running, setRunning] = useState<'generate' | 'edit' | null>(null)

  const loading = !pieces && !error && !running

  // The empty list [] means: do this once, when the page opens.
  useEffect(() => {
    fetchPieces('/model')
      .then(setPieces)
      .catch((problem: Error) => setError(problem.message))
  }, [])

  // Saves the current model, so that Undo can bring it back. Call it before a change.
  function saveVersion() {
    if (!pieces) return
    setHistory([...history, { pieces, deleted, modelNumber }].slice(-MAX_UNDO))
  }

  function handleUndo() {
    const last = history[history.length - 1]
    setHistory(history.slice(0, -1))
    setPieces(last.pieces)
    setDeleted(last.deleted)
    // The number is only different if we undo Generate. Then the camera moves.
    setModelNumber(last.modelNumber)
    setSelected(null)
    setError('')
    newStepRef.current = true
  }

  // Sends a request to the AI and shows the model it returns.
  // "body" is what we send: the text, and for a change also the pieces.
  async function askAI(kind: 'generate' | 'edit', body: object) {
    setRunning(kind)
    setError('')
    try {
      const newPieces = await fetchPieces('/' + kind, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      saveVersion()
      setPieces(newPieces)
      setSelected(null) // the list is new, so the old place may be wrong
      if (kind === 'generate') {
        setModelNumber((number) => number + 1)
        setDeleted([]) // those pieces belong to the old model
      }
      if (kind === 'edit') setChange('') // done, so empty the box
    } catch (problem) {
      // We don't touch "pieces" here, so the current model stays on screen.
      setError((problem as Error).message)
    }
    setRunning(null)
  }

  function handleGenerate(event: FormEvent) {
    event.preventDefault() // stop the browser from reloading the page
    askAI('generate', { prompt })
  }

  function handleApply(event: FormEvent) {
    event.preventDefault()
    askAI('edit', { prompt: change, pieces })
  }

  // Puts a changed piece in the place of the selected one.
  function changePiece(newPiece: Piece) {
    if (newStepRef.current) saveVersion()
    newStepRef.current = false
    setPieces(pieces!.map((piece, index) => (index === selected ? newPiece : piece)))
  }

  function deletePiece() {
    saveVersion()
    setPieces(pieces!.filter((_, index) => index !== selected))
    setDeleted([...deleted, pieces![selected!]])
    setSelected(null)
  }

  // Moves a piece from the deleted list back to the model. It goes at the end,
  // so the selected piece keeps its place in the list.
  function restorePiece(place: number) {
    saveVersion()
    setPieces([...pieces!, deleted[place]])
    setDeleted(deleted.filter((_, index) => index !== place))
    newStepRef.current = true // the next edit in the panel is a new undo step
  }

  return (
    <>
      <h1>Text to 3D</h1>
      <form onSubmit={handleGenerate}>
        <input
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          maxLength={500}
          placeholder="Describe something, for example: a red tractor"
          aria-label="Describe a model"
        />
        <button disabled={loading || running !== null || !prompt.trim()}>
          {running === 'generate' ? 'Generating...' : 'Generate'}
        </button>
      </form>
      <form onSubmit={handleApply}>
        <input
          value={change}
          onChange={(event) => setChange(event.target.value)}
          maxLength={500}
          placeholder="Ask for a change, for example: make the roof blue"
          aria-label="Ask for a change"
        />
        <button disabled={!pieces || running !== null || !change.trim()}>
          {running === 'edit' ? 'Applying...' : 'Apply'}
        </button>
        <button
          type="button" // without this, a button in a form sends the form
          onClick={handleUndo}
          disabled={history.length === 0 || running !== null}
        >
          Undo
        </button>
      </form>
      <p>{loading ? 'Loading...' : error}</p>
      {pieces && (
        <div className="stage">
          <ModelViewer
            pieces={pieces}
            modelNumber={modelNumber}
            selected={selected}
            onSelect={setSelected}
          />
          {deleted.length > 0 && (
            <DeletedPanel
              deleted={deleted}
              disabled={running !== null || pieces.length >= MAX_PIECES}
              onRestore={restorePiece}
            />
          )}
          {selected !== null && (
            // "key" gives every selected piece a fresh panel with its own numbers.
            <PiecePanel
              key={selected}
              piece={pieces[selected]}
              disabled={running !== null}
              canDelete={pieces.length > 1}
              onEditStart={() => {
                newStepRef.current = true
              }}
              onChange={changePiece}
              onDelete={deletePiece}
            />
          )}
        </div>
      )}
    </>
  )
}
