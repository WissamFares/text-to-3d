import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { findFamily, findParents } from '../src/attached.ts'
import { resizePiece } from '../src/resize.ts'
import type { Piece, Vec3 } from '../src/types.ts'

const suvFile = new URL('../../backend/suv.json', import.meta.url)
const SUV: Piece[] = JSON.parse(readFileSync(suvFile, 'utf-8'))

const NO_TURN: Vec3 = [0, 0, 0]

function box(name: string, size: Vec3, position: Vec3, attached_to?: string, rotation = NO_TURN): Piece {
  return { name, shape: 'box', size, position, rotation, color: '#ffffff', attached_to }
}

function cylinder(
  name: string,
  size: [number, number],
  position: Vec3,
  attached_to?: string,
  rotation = NO_TURN,
): Piece {
  return { name, shape: 'cylinder', size, position, rotation, color: '#ffffff', attached_to }
}

// Resizes a piece by its name and returns a function that finds pieces by name.
function resize(pieces: Piece[], name: string, sizeIndex: number, value: number) {
  const index = pieces.findIndex((piece) => piece.name === name)
  const result = resizePiece(pieces, index, sizeIndex, value)
  assert.ok(result, 'the resize was refused')
  return (wanted: string) => result.find((piece) => piece.name === wanted)!
}

function near(actual: number[], expected: number[]) {
  assert.equal(actual.length, expected.length)
  actual.forEach((number, i) => {
    assert.ok(Math.abs(number - expected[i]) < 0.0001, `${actual} should be ${expected}`)
  })
}

test('a thicker wheel: the rim still sticks out by the same amount', () => {
  const get = resize(SUV, 'wheel front right', 1, 0.75) // it was 0.35
  near(get('wheel front right').position, [1.35, 0.5, 0.95])
  near(get('hubcap front right').position, [1.35, 0.5, 1.33]) // 0.2 further out
  near(get('hubcap front right').size, [0.28, 0.04])
  assert.deepEqual(get('hubcap front left'), SUV.find((p) => p.name === 'hubcap front left'))
})

test('a wheel with a bigger radius stands on the ground, and the rim follows', () => {
  const get = resize(SUV, 'wheel front right', 0, 1)
  near(get('wheel front right').position, [1.35, 1, 0.95])
  near(get('hubcap front right').position, [1.35, 1, 1.13])
  near(get('hubcap front right').size, [0.56, 0.04])
  const smaller = resize(SUV, 'wheel front right', 0, 0.25)
  near(smaller('wheel front right').position, [1.35, 0.31, 0.95]) // up, to touch the car
})

test('a small wheel goes straight up to touch the car again, and the rim follows', () => {
  const get = resize(SUV, 'wheel rear right', 0, 0.2)
  near(get('wheel rear right').position, [-1.35, 0.36, 0.95]) // the body starts at 0.55
  near(get('hubcap rear right').position, [-1.35, 0.36, 1.13])
  near(get('hubcap rear right').size, [0.112, 0.04])
  assert.deepEqual(get('body'), SUV[0])
})

test('a wheel that still touches the car stays on the ground', () => {
  for (const radius of [0.3, 0.5, 1]) {
    const get = resize(SUV, 'wheel rear right', 0, radius)
    near(get('wheel rear right').position, [-1.35, radius, 0.95])
    near(get('hubcap rear right').position, [-1.35, radius, 1.13])
  }
  // Back to 0.5: every number of every piece is the same as before.
  const index = SUV.findIndex((piece) => piece.name === 'wheel rear right')
  assert.deepEqual(resizePiece(SUV, index, 0, 0.5), SUV)
})

test('a piece on the side goes sideways to touch its parent again', () => {
  for (const turn of [0, 90]) {
    // The second time, everything is turned, so the side points to -z.
    const place = (x: number): Vec3 => (turn ? [0, 1, -x] : [x, 1, 0])
    const pieces = [
      box('body', [2, 2, 2], [0, 1, 0], undefined, [0, turn, 0]),
      box('arm', [1, 0.4, 0.4], place(1.5), 'body', [0, turn, 0]),
    ]
    near(resize(pieces, 'arm', 0, 0.4)('arm').position, place(1.19))
    near(resize(pieces, 'arm', 0, 2)('arm').position, place(1.5))
  }
})

test('a piece that did not touch its parent is not pulled to it', () => {
  const pieces = [
    box('body', [2, 1, 2], [0, 2, 0]),
    cylinder('wheel', [0.5, 0.3], [0, 0.5, 0], 'body', [90, 0, 0]), // 0.5 below
  ]
  near(resize(pieces, 'wheel', 0, 0.2)('wheel').position, [0, 0.2, 0])
})

test('a rim through the whole wheel gets longer on both sides', () => {
  const pieces = [
    cylinder('wheel', [0.5, 0.3], [0, 0.5, 2], undefined, [90, 0, 0]),
    cylinder('rim', [0.3, 0.34], [0, 0.5, 2], 'wheel', [90, 0, 0]),
  ]
  const get = resize(pieces, 'wheel', 1, 0.8)
  near(get('rim').size, [0.3, 0.84])
  near(get('rim').position, [0, 0.5, 2])
})

test('a wider cabin: the side windows move out, the wheel on the roof stays round', () => {
  const get = resize(SUV, 'cabin', 2, 2.7) // it was 1.7, so 0.5 more on each side
  near(get('window front right').position, [0.2, 1.75, 1.35])
  near(get('window front left').position, [0.2, 1.75, -1.35])
  near(get('window front right').size, [1.2, 0.5, 0.04])
  near(get('windshield').size, [0.04, 0.5, (1.45 * 2.7) / 1.7])
  near(get('roof wheel').size, [0.5, 0.3])
  near(get('roof wheel').position, [-0.5, 2.25, 0])
})

test('a taller cabin: it grows upward, and the wheel on the roof and its hubcap too', () => {
  const get = resize(SUV, 'cabin', 1, 1.5) // twice as tall
  near(get('cabin').position, [-0.5, 2.095, 0]) // the bottom is still at 1.345
  near(get('roof wheel').position, [-0.5, 3, 0])
  near(get('hubcap roof').position, [-0.5, 3.155, 0])
  near(get('hubcap roof').size, [0.28, 0.04])
  near(get('window front left').size, [1.2, 1, 0.04])
  near(get('window front left').position, [0.2, 2.155, -0.85])
  assert.deepEqual(get('body'), SUV[0])
})

test('a longer body: the wheels keep their size and stay on the ground', () => {
  const get = resize(SUV, 'body', 0, 8.8)
  near(get('wheel front left').size, [0.5, 0.35])
  near(get('wheel front left').position, [2.7, 0.5, -0.95])
  near(get('hubcap front left').position, [2.7, 0.5, -1.13])
  near(get('headlight left').position, [4.4, 1.1, -0.65])
})

test('a turned parent: the detail moves in the direction of the parent', () => {
  // The box is turned 30 degrees around y, so its +x side looks at (cos, 0, -sin).
  const [cos, sin] = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)]
  const pieces = [
    box('head', [2, 1, 1], [5, 3, 1], undefined, [0, 30, 0]),
    box('nose', [0.2, 0.2, 0.2], [5 + cos, 3, 1 - sin], 'head', [0, 30, 0]),
  ]
  const get = resize(pieces, 'head', 0, 4)
  near(get('nose').position, [5 + 2 * cos, 3, 1 - 2 * sin])
  near(get('nose').size, [0.2, 0.2, 0.2])
})

test('a detail on the round side of a cylinder moves straight out', () => {
  const far = Math.SQRT1_2
  const pieces = [
    cylinder('head', [1, 2], [0, 1, 0]),
    box('eye', [0.1, 0.1, 0.1], [far, 1, far], 'head'),
  ]
  const get = resize(pieces, 'head', 0, 2)
  near(get('eye').position, [2 * far, 1, 2 * far])
  near(get('eye').size, [0.1, 0.1, 0.1])
})

test('a tilted detail moves but keeps its size', () => {
  const pieces = [
    box('walls', [4, 2, 3], [0, 1, 0]),
    box('roof', [4.4, 0.2, 2.75], [0, 2.9, 0.9], 'walls', [45, 0, 0]),
  ]
  const get = resize(pieces, 'walls', 1, 3)
  near(get('roof').position, [0, 3.9, 0.9])
  near(get('roof').size, [4.4, 0.2, 2.75])
})

test('a turned piece never sinks into the ground', () => {
  const wheel = [cylinder('wheel', [0.5, 0.3], [0, 0.7, 0], undefined, [90, 0, 0])]
  near(resize(wheel, 'wheel', 0, 0.6)('wheel').position, [0, 0.7, 0]) // room enough
  near(resize(wheel, 'wheel', 0, 1)('wheel').position, [0, 1, 0])
})

test('pieces that are not attached stay the same', () => {
  const pieces = [box('a', [1, 1, 1], [0, 0.5, 0]), box('b', [1, 1, 1], [0, 1.5, 0])]
  assert.deepEqual(resize(pieces, 'a', 1, 3)('b'), pieces[1])
})

test('a resize that pushes a piece over the limits is refused', () => {
  const pieces = [box('pole', [1, 10, 1], [0, 15, 0]), box('flag', [1, 1, 1], [0, 19.9, 0], 'pole')]
  assert.equal(resizePiece(pieces, 0, 1, 12), null)
})

test('wrong links are ignored', () => {
  const one = (name: string, attached_to?: string) => box(name, [1, 1, 1], [0, 0, 0], attached_to)
  const pieces = [
    one('a', 'b'), // a and b make a circle
    one('b', 'a'),
    one('c', 'a'), // fine: only the circle is ignored
    one('self', 'self'),
    one('d', 'missing'),
    one('twin'),
    one('twin'),
    one('e', 'twin'), // which twin?
  ]
  assert.deepEqual(findParents(pieces), [null, null, 0, null, null, null, null, null])
  assert.ok(resizePiece(pieces, 0, 0, 2))
})

test('the family of a piece has the pieces attached to it, and theirs', () => {
  const names = (name: string) =>
    findFamily(SUV, SUV.findIndex((piece) => piece.name === name)).map((i) => SUV[i].name)
  assert.deepEqual(names('wheel front left'), ['wheel front left', 'hubcap front left'])
  assert.deepEqual(names('hubcap roof'), ['hubcap roof'])
  assert.equal(names('cabin').length, 9) // cabin, 6 windows, roof wheel and its hubcap
  assert.equal(names('body').length, SUV.length)
})
