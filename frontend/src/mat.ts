import * as THREE from 'three'

const MAT_SIZE = 20 // meters. 1 square = 1 meter.
const MARGIN = 1.4 // room for the numbers around the squares
const FONT = '600 58px "Red Hat Mono Variable", monospace'

// A small flat sign with a number on it. The number is drawn on a 2D canvas.
function createNumber(number: number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const pen = canvas.getContext('2d')!
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8 // stays sharp when we look at it from low down

  function draw() {
    pen.clearRect(0, 0, 128, 128)
    pen.font = FONT
    pen.fillStyle = '#F2F6F1'
    pen.textAlign = 'center'
    pen.textBaseline = 'middle'
    pen.fillText(String(number), 64, 68)
    texture.needsUpdate = true
  }
  draw()
  // The font may still be loading, so draw again when it is ready.
  document.fonts.load(FONT).then(draw)

  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.3, 1.3),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true }),
  )
  sign.rotation.x = -Math.PI / 2 // lay it flat
  return sign
}

// The ground: a green cutting mat with a line every meter, and numbers from
// 0 to 20 along the two back edges.
export function createMat() {
  const mat = new THREE.Group()

  // A "basic" material ignores the lights, so the mat keeps exactly this color.
  // polygonOffset pushes it back a bit, so the lines on it don't flicker.
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(MAT_SIZE + 2 * MARGIN, MAT_SIZE + 2 * MARGIN),
    new THREE.MeshBasicMaterial({
      color: '#6E8C75',
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    }),
  )
  board.rotation.x = -Math.PI / 2
  mat.add(board)

  mat.add(new THREE.GridHelper(MAT_SIZE, MAT_SIZE, '#B9C9BB', '#A6B9A9'))

  const edge = -MAT_SIZE / 2
  for (let number = 0; number <= MAT_SIZE; number++) {
    const alongX = createNumber(number)
    alongX.position.set(edge + number, 0, edge - MARGIN / 2)
    const alongZ = createNumber(number)
    alongZ.position.set(edge - MARGIN / 2, 0, edge + number)
    mat.add(alongX, alongZ)
  }
  return mat
}
