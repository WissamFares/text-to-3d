import { useEffect, useState } from 'react'
import ModelViewer from './ModelViewer'
import type { Piece } from './types'

const MODEL_URL = 'http://localhost:8000/model'

// Asks the backend for the list of pieces.
async function loadPieces(): Promise<Piece[]> {
  let response: Response
  try {
    response = await fetch(MODEL_URL)
  } catch {
    // fetch only fails like this when it gets no answer it can read.
    throw new Error('Cannot reach the backend. Is it running on port 8000?')
  }

  const data = await response.json()
  if (!response.ok) {
    // The backend puts its explanation in "detail".
    throw new Error(`The backend returned an error. ${data.detail}`)
  }
  return data
}

export default function App() {
  const [pieces, setPieces] = useState<Piece[] | null>(null)
  const [error, setError] = useState('')

  // The empty list [] means: do this once, when the page opens.
  useEffect(() => {
    loadPieces()
      .then(setPieces)
      .catch((problem: Error) => setError(problem.message))
  }, [])

  return (
    <>
      <h1>Text to 3D</h1>
      {error && <p>{error}</p>}
      {!error && !pieces && <p>Loading...</p>}
      {pieces && <ModelViewer pieces={pieces} />}
    </>
  )
}
