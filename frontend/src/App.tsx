import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import ModelViewer from './ModelViewer'
import type { Piece } from './types'

const BACKEND_URL = 'http://localhost:8000'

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
  const [error, setError] = useState('')
  const [prompt, setPrompt] = useState('')
  const [generating, setGenerating] = useState(false)

  const loading = !pieces && !error && !generating

  // The empty list [] means: do this once, when the page opens.
  useEffect(() => {
    fetchPieces('/model')
      .then(setPieces)
      .catch((problem: Error) => setError(problem.message))
  }, [])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault() // stop the browser from reloading the page
    setGenerating(true)
    setError('')
    try {
      const newPieces = await fetchPieces('/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
      })
      setPieces(newPieces)
    } catch (problem) {
      // We don't touch "pieces" here, so the current model stays on screen.
      setError((problem as Error).message)
    }
    setGenerating(false)
  }

  return (
    <>
      <h1>Text to 3D</h1>
      <form onSubmit={handleSubmit}>
        <input
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          maxLength={500}
          placeholder="Describe something, for example: a red tractor"
          aria-label="Describe a model"
        />
        <button disabled={loading || generating || !prompt.trim()}>
          {generating ? 'Generating...' : 'Generate'}
        </button>
      </form>
      <p>{loading ? 'Loading...' : error}</p>
      {pieces && <ModelViewer pieces={pieces} />}
    </>
  )
}
