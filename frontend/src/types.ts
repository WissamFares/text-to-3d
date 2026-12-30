// The largest size of a piece, in meters. The same limit is in backend/models.py.
export const MAX_SIZE = 20

// The most pieces in one model. This limit is in backend/models.py too.
export const MAX_PIECES = 200

// Three numbers in a row, for example [x, y, z].
export type Vec3 = [number, number, number]

// The parts that every piece has, whatever its shape.
type PieceBase = {
  name: string
  position: Vec3 // center of the piece: [x, y, z], y is up
  rotation: Vec3 // in degrees, around the x, y and z axes
  color: string // hex color, for example "#ff0000"
}

export type BoxPiece = PieceBase & {
  shape: 'box'
  size: Vec3 // [length, height, width]
}

export type CylinderPiece = PieceBase & {
  shape: 'cylinder'
  size: [number, number] // [radius, height]
}

// A piece is either a box or a cylinder.
export type Piece = BoxPiece | CylinderPiece
