import * as THREE from 'three'
import type { Piece } from './types.ts'

// Turns one piece from the list into a Three.js object. The 3D view and the
// downloads both use it, so a file always looks like the model on the screen.
export function createMesh(piece: Piece) {
  let geometry: THREE.BufferGeometry

  if (piece.shape === 'box') {
    const [length, height, width] = piece.size
    geometry = new THREE.BoxGeometry(length, height, width)
  } else {
    const [radius, height] = piece.size
    // Three.js asks for a top and a bottom radius. 48 sides look round.
    geometry = new THREE.CylinderGeometry(radius, radius, height, 48)
  }

  const material = new THREE.MeshStandardMaterial({ color: piece.color })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = piece.name

  const [x, y, z] = piece.position
  mesh.position.set(x, y, z)

  // The JSON uses degrees, but Three.js uses radians.
  const [rx, ry, rz] = piece.rotation
  mesh.rotation.set(
    THREE.MathUtils.degToRad(rx),
    THREE.MathUtils.degToRad(ry),
    THREE.MathUtils.degToRad(rz),
  )

  return mesh
}
