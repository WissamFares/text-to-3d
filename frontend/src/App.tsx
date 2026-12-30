import ModelViewer from './ModelViewer'
import suv from './suv.json'
import type { Piece } from './types'

// TypeScript reads "shape" in a JSON file as any text, not just
// "box" or "cylinder", so we tell it this really is a list of pieces.
const pieces = suv as Piece[]

export default function App() {
  return (
    <>
      <h1>Text to 3D</h1>
      <ModelViewer pieces={pieces} />
    </>
  )
}
