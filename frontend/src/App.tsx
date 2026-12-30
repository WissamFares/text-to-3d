import { useEffect, useRef, useState } from 'react'
import { findFamily } from './attached'
import Building from './Building'
import DeletedPanel from './DeletedPanel'
import { downloadModel, getFileName } from './download'
import type { FileKind } from './download'
import DownloadMenu from './DownloadMenu'
import { Icon, Logo } from './Icons'
import ModelViewer from './ModelViewer'
import PiecePanel from './PiecePanel'
import { resizePiece } from './resize'
import Sidebar from './Sidebar'
import { MAX_PIECES } from './types'
import type { Piece } from './types'

const BACKEND_URL = 'http://localhost:8000'
const MAX_UNDO = 20

// One saved version of the model, to go back to with Undo.
type Version = {
  pieces: Piece[]
  original: Piece[] | null
  deleted: Piece[][]
  modelNumber: number
  fileName: string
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
  // The model as it was loaded or generated, before any change. For Reset.
  const [original, setOriginal] = useState<Piece[] | null>(null)
  // Removed with the Delete button. Every item is a group: the piece you deleted
  // is first, and then the pieces that were attached to it.
  const [deleted, setDeleted] = useState<Piece[][]>([])
  const [modelNumber, setModelNumber] = useState(0) // goes up for every new model
  const [fileName, setFileName] = useState('black-suv') // for downloads
  const [selected, setSelected] = useState<number | null>(null) // place in the list
  const [history, setHistory] = useState<Version[]>([]) // the newest is last
  // What you are editing in the panel, for example "3 size 0": the first size
  // number of piece 3. While it stays the same, all changes are one undo step,
  // like typing 1.25 or dragging in the color picker. null = start a new step.
  const editingRef = useRef<string | null>(null)
  const [error, setError] = useState('')
  const [prompt, setPrompt] = useState('') // text for a new model
  const [change, setChange] = useState('') // text for a change
  // Which request is running now. There is only one, so they can't run together.
  const [running, setRunning] = useState<'generate' | 'edit' | null>(null)

  const loading = !pieces && !error && !running

  // The empty list [] means: do this once, when the page opens.
  useEffect(() => {
    fetchPieces('/model')
      .then((model) => {
        setPieces(model)
        setOriginal(model)
      })
      .catch((problem: Error) => setError(problem.message))
  }, [])

  // Saves the current model, so that Undo can bring it back. Call it before a change.
  function saveVersion() {
    if (!pieces) return
    setHistory([...history, { pieces, original, deleted, modelNumber, fileName }].slice(-MAX_UNDO))
    editingRef.current = null
  }

  function handleUndo() {
    const last = history[history.length - 1]
    setHistory(history.slice(0, -1))
    setPieces(last.pieces)
    setOriginal(last.original)
    setDeleted(last.deleted)
    // The number is only different if we undo Generate. Then the camera moves.
    setModelNumber(last.modelNumber)
    setFileName(last.fileName)
    setSelected(null)
    setError('')
    editingRef.current = null
  }

  // Every change makes a new list, so the same list means: nothing was changed.
  const canReset = pieces !== original || deleted.length > 0

  function handleReset() {
    saveVersion()
    setPieces(original)
    setDeleted([])
    setSelected(null)
    setError('')
  }

  async function handleDownload(kind: FileKind) {
    setError('')
    try {
      await downloadModel(pieces!, kind, fileName)
    } catch (problem) {
      console.error(problem) // the details, to help us find the cause
      setError(`The ${kind.toUpperCase()} file could not be made. Please try again.`)
    }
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
        setOriginal(newPieces)
        setFileName(getFileName(prompt))
        setDeleted([]) // those pieces belong to the old model
      }
      if (kind === 'edit') setChange('') // done, so empty the box
    } catch (problem) {
      // We don't touch "pieces" here, so the current model stays on screen.
      setError((problem as Error).message)
    }
    setRunning(null)
  }

  // The selected piece and everything attached to it, as places in the list.
  const family = pieces && selected !== null ? findFamily(pieces, selected) : []

  // Shows the pieces after an edit in the panel, and saves an undo step if needed.
  function showEdit(newPieces: Piece[], editing: string) {
    if (editingRef.current !== editing) saveVersion()
    editingRef.current = editing
    setPieces(newPieces)
  }

  function changeColor(color: string) {
    const newPieces = pieces!.map((piece, index) =>
      index === selected ? { ...piece, color } : piece,
    )
    showEdit(newPieces, `${selected} color`)
  }

  // Returns false if the new size is refused.
  function changeSize(sizeIndex: number, value: number) {
    // To type 12 you first type 1. So we don't start from the model on the screen,
    // but from the model as it was before you started typing.
    const editing = `${selected} size ${sizeIndex}`
    const isSameEdit = editingRef.current === editing
    const before = isSameEdit ? history[history.length - 1].pieces : pieces!
    const newPieces = resizePiece(before, selected!, sizeIndex, value)
    if (newPieces) showEdit(newPieces, editing)
    return newPieces !== null
  }

  function deletePiece() {
    saveVersion()
    setPieces(pieces!.filter((_, index) => !family.includes(index)))
    setDeleted([...deleted, family.map((index) => pieces![index])])
    setSelected(null)
  }

  // Moves a group from the deleted list back to the model. It goes at the end,
  // so the selected piece keeps its place in the list.
  function restoreGroup(place: number) {
    saveVersion()
    setPieces([...pieces!, ...deleted[place]])
    setDeleted(deleted.filter((_, index) => index !== place))
  }

  return (
    <>
      <header className="topbar">
        <Logo />
        <h1>Text to 3D</h1>
        <button
          onClick={handleUndo}
          disabled={history.length === 0 || running !== null}
          title="Undo the last change"
          aria-label="Undo"
        >
          <Icon name="undo" />
          <span>Undo</span>
        </button>
        <button
          onClick={handleReset}
          disabled={!canReset || running !== null}
          title="Back to the original model"
          aria-label="Reset"
        >
          <Icon name="reset" />
          <span>Reset</span>
        </button>
        <DownloadMenu disabled={!pieces || running !== null} onDownload={handleDownload} />
      </header>
      <div className="workspace">
        <Sidebar
          prompt={prompt}
          onPrompt={setPrompt}
          change={change}
          onChange={setChange}
          running={running}
          hasModel={pieces !== null}
          loading={loading}
          error={error}
          onGenerate={() => askAI('generate', { prompt })}
          onApply={() => askAI('edit', { prompt: change, pieces })}
        />
        <main className="stage">
          {loading && <p className="hint">Loading...</p>}
          {pieces && (
            <>
              <ModelViewer
                pieces={pieces}
                modelNumber={modelNumber}
                selected={selected}
                onSelect={setSelected}
              />
              <p className="hint">Drag to rotate, scroll to zoom, click a piece to edit</p>
              {deleted.length > 0 && (
                <DeletedPanel
                  deleted={deleted}
                  disabled={running !== null}
                  room={MAX_PIECES - pieces.length}
                  onRestore={restoreGroup}
                />
              )}
              {selected !== null && (
                // "key" gives every selected piece a fresh panel with its own numbers.
                <PiecePanel
                  key={selected}
                  piece={pieces[selected]}
                  disabled={running !== null}
                  attached={family.length - 1}
                  canDelete={pieces.length > family.length}
                  onEditStart={() => {
                    editingRef.current = null
                  }}
                  onColor={changeColor}
                  onSize={changeSize}
                  onDelete={deletePiece}
                  onClose={() => setSelected(null)}
                />
              )}
            </>
          )}
          {running && <Building />}
        </main>
      </div>
    </>
  )
}
