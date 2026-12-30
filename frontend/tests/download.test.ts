import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { STLLoader } from 'three/addons/loaders/STLLoader.js'
import { getFileName, makeGlb, makeStl } from '../src/download.ts'
import type { Piece } from '../src/types.ts'

// The GLB exporter uses FileReader. Browsers have it but Node doesn't, so this
// is a small stand-in for the tests.
class FakeFileReader {
  result: ArrayBuffer | null = null
  onloadend = () => {}
  readAsArrayBuffer(blob: Blob) {
    blob.arrayBuffer().then((data) => {
      this.result = data
      this.onloadend()
    })
  }
}
Object.assign(globalThis, { FileReader: FakeFileReader })

const suvFile = new URL('../../backend/suv.json', import.meta.url)
const SUV: Piece[] = JSON.parse(readFileSync(suvFile, 'utf-8'))

// A tall pole that floats 1 meter above the ground, and a tilted red box.
const POLE: Piece[] = [
  { name: 'pole', shape: 'cylinder', size: [0.1, 4], position: [2, 3, 1], rotation: [0, 0, 0], color: '#888888' },
  { name: 'flag', shape: 'box', size: [1, 0.5, 0.1], position: [2.5, 4, 1], rotation: [0, 0, 20], color: '#cc0000' },
]

function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 0.001, `${actual} should be ${expected}`)
}

function loadStl(pieces: Piece[]) {
  const geometry = new STLLoader().parse(makeStl(pieces).buffer as ArrayBuffer)
  geometry.computeBoundingBox()
  const box = geometry.boundingBox!
  return {
    triangles: geometry.getAttribute('position').count / 3,
    size: box.getSize(new THREE.Vector3()),
    lowest: box.min.z,
  }
}

// A box has 2 triangles on each of its 6 sides. A cylinder has 48 sides with 2
// triangles, and 48 triangles in the top and in the bottom.
function countTriangles(pieces: Piece[]) {
  return pieces.reduce((sum, piece) => sum + (piece.shape === 'box' ? 12 : 48 * 4), 0)
}

test('STL: the longest side is 100 mm and the lowest point is at 0', () => {
  for (const model of [SUV, POLE]) {
    const { size, lowest } = loadStl(model)
    near(Math.max(size.x, size.y, size.z), 100)
    near(lowest, 0)
  }
})

test('STL: z is up', () => {
  const { size } = loadStl(POLE)
  near(size.z, 100) // the pole is taller than it is wide
  assert.ok(size.x < 40 && size.y < 10)
})

test('STL: only the pieces are in the file', () => {
  for (const model of [SUV, POLE]) {
    assert.equal(loadStl(model).triangles, countTriangles(model))
  }
})

test('GLB: the same pieces, names, colors, places and size in meters', async () => {
  for (const model of [SUV, POLE]) {
    const { scene } = await new GLTFLoader().parseAsync(await makeGlb(model), '')
    const meshes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = []
    scene.traverse((object) => {
      // Lines, lights and cameras would fail here.
      if (object instanceof THREE.Mesh) meshes.push(object)
      else assert.ok(object.type === 'Group' || object.type === 'Object3D', object.type)
    })

    assert.equal(meshes.length, model.length)
    meshes.forEach((mesh, i) => {
      // The loader changes spaces in "name", but keeps the real name in userData.
      assert.equal(mesh.userData.name ?? mesh.name, model[i].name)
      assert.equal(`#${mesh.material.color.getHexString()}`, model[i].color)
      mesh.position.toArray().forEach((number, axis) => near(number, model[i].position[axis]))
    })
  }
  const { scene } = await new GLTFLoader().parseAsync(await makeGlb(POLE), '')
  const box = new THREE.Box3().setFromObject(scene, true)
  near(box.max.y, 5) // meters, and y is up
  near(box.min.y, 1)
})

test('file names only have safe characters', () => {
  const names = {
    'a white cat': 'a-white-cat',
    '  A small house, with a RED roof!  ': 'a-small-house-with-a-red-roof',
    'un café très élégant': 'un-cafe-tres-elegant',
    '../../secret\\file:*?"<>|': 'secret-file',
    'cat.exe\n': 'cat-exe',
    'قطة بيضاء': 'model',
    '!!!': 'model',
    CON: 'con-model',
  }
  for (const [prompt, name] of Object.entries(names)) {
    assert.equal(getFileName(prompt), name)
  }
  assert.equal(getFileName('x'.repeat(500)).length, 50)
  assert.equal(getFileName(`${'x'.repeat(49)} cat`), 'x'.repeat(49)) // no "-" at the end
})
