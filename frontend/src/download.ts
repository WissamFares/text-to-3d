import * as THREE from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { STLExporter } from 'three/addons/exporters/STLExporter.js'
import { createMesh } from './mesh.ts'
import type { Piece } from './types.ts'

const PRINT_SIZE = 100 // the longest side of an STL file, in millimeters

export type FileKind = 'glb' | 'stl'

// A new group with only the pieces. We don't take the scene from the screen,
// because that one also has the mat, the lights and the lines.
function buildModel(pieces: Piece[]) {
  const model = new THREE.Group()
  model.name = 'model'
  for (const piece of pieces) {
    model.add(createMesh(piece))
  }
  return model
}

// GLB keeps the names, the colors, the meters and "y is up".
export async function makeGlb(pieces: Piece[]) {
  const file = await new GLTFExporter().parseAsync(buildModel(pieces), { binary: true })
  return file as ArrayBuffer // binary: true always gives an ArrayBuffer
}

// STL only has triangles. We turn, scale and move the model for 3D printing.
export function makeStl(pieces: Piece[]) {
  const model = buildModel(pieces)
  model.rotation.x = Math.PI / 2 // y was up, now z is up

  const size = new THREE.Box3().setFromObject(model, true).getSize(new THREE.Vector3())
  model.scale.setScalar(PRINT_SIZE / Math.max(size.x, size.y, size.z))

  // Measure again after scaling, and put the lowest point at 0.
  model.position.z = -new THREE.Box3().setFromObject(model, true).min.z
  model.updateMatrixWorld(true)
  return new STLExporter().parse(model, { binary: true })
}

// "A white cat!" becomes "a-white-cat". Only a-z, 0-9 and "-" are left.
export function getFileName(prompt: string) {
  const name = prompt
    .normalize('NFKD') // splits é into e and an accent, and the accent is removed
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-/, '')
    .slice(0, 50)
    .replace(/-$/, '')
  // Windows doesn't allow files with these names.
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/.test(name)) return `${name}-model`
  return name || 'model'
}

// Makes the file and lets the browser save it.
export async function downloadModel(pieces: Piece[], kind: FileKind, name: string) {
  const data = kind === 'glb' ? await makeGlb(pieces) : makeStl(pieces)
  const type = kind === 'glb' ? 'model/gltf-binary' : 'model/stl'

  // A web page saves a file by clicking a link to it.
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([data], { type }))
  link.download = `${name}.${kind}`
  link.click()
  // Free the memory, but give the browser time to start the download.
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}
