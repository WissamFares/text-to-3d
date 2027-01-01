import { MathUtils, Euler, Quaternion, Vector3 } from 'three'
import { findParents } from './attached.ts'
import { MAX_POSITION, MAX_SIZE } from './types.ts'
import type { Piece, Vec3 } from './types.ts'

const SMALL = 0.001 // 1 mm: closer than this counts as touching
const ON_GROUND = 0.01 // the same, for standing on the ground
const OVERLAP = 0.01 // how deep a piece goes into its parent to touch it again

const X = new Vector3(1, 0, 0)
const Y = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)
const AXES = [X, Y, Z]

// A Quaternion is how Three.js stores a rotation.
function getRotation(piece: Piece) {
  const [x, y, z] = piece.rotation.map(MathUtils.degToRad)
  return new Quaternion().setFromEuler(new Euler(x, y, z))
}

// How far a piece reaches from its center in one direction. The direction is
// given in the piece's own axes, so x is its length, y its height, z its width.
function getReach(piece: Piece, direction: Vector3) {
  if (piece.shape === 'box') {
    const [length, height, width] = piece.size
    const { x, y, z } = direction
    return (Math.abs(x) * length + Math.abs(y) * height + Math.abs(z) * width) / 2
  }
  const [radius, height] = piece.size
  return (Math.abs(direction.y) * height) / 2 + Math.hypot(direction.x, direction.z) * radius
}

// How far a piece reaches straight down.
function getReachDown(piece: Piece) {
  return getReach(piece, Y.clone().applyQuaternion(getRotation(piece).invert()))
}

// Numbers like 0.30000000000000004 become 0.3.
function tidy(numbers: number[]) {
  return numbers.map((number) => Number(number.toFixed(6)))
}

// What happens to an attached piece in one direction of its parent.
// "size" gives the new size in that direction, "center" the new middle.
type Change = {
  kind: 'move' | 'longer' | 'scale'
  center: number
  size: (old: number) => number
}

// "half" is the distance from the parent's center to its surface.
function getChange(center: number, reach: number, oldHalf: number, newHalf: number): Change {
  const grow = newHalf - oldHalf
  const outPlus = center + reach >= oldHalf - SMALL // reaches the + side
  const outMinus = center - reach <= -oldHalf + SMALL // reaches the - side

  if (outPlus && outMinus) {
    return { kind: 'longer', center, size: (old) => old + 2 * grow }
  }
  if (outPlus) return { kind: 'move', center: center + grow, size: (old) => old }
  if (outMinus) return { kind: 'move', center: center - grow, size: (old) => old }
  const scale = newHalf / oldHalf
  return { kind: 'scale', center: center * scale, size: (old) => old * scale }
}

// The new size of an attached piece. changes = one for x, y and z of the parent.
function getNewSize(piece: Piece, turn: Quaternion, changes: Change[]) {
  // Which direction of the parent does an axis of the piece point along?
  // A tilted piece points along none of them, so it keeps its size.
  const findChange = (axis: Vector3) => {
    const direction = axis.clone().applyQuaternion(turn).toArray()
    return changes.find((_, i) => Math.abs(direction[i]) > 0.999)
  }

  if (piece.shape === 'box') {
    return piece.size.map((old, i) => findChange(AXES[i])?.size(old) ?? old)
  }

  const [radius, height] = piece.size
  const along = findChange(Y)
  if (!along) return [radius, height]
  // The radius uses the two other directions. It only changes if they agree,
  // because a cylinder must stay round.
  const [a, b] = changes.filter((change) => change !== along)
  const newWidth = a.size(2 * radius)
  const isRound = Math.abs(newWidth - b.size(2 * radius)) < SMALL
  return [isRound ? newWidth / 2 : radius, along.size(height)]
}

// Moves and resizes one attached piece after its parent changed.
function followParent(piece: Piece, oldParent: Piece, newParent: Piece): Piece {
  const parentRotation = getRotation(oldParent)
  const toParent = parentRotation.clone().invert()
  // The center and the rotation of the piece, as the parent sees them.
  const center = new Vector3(...piece.position)
    .sub(new Vector3(...oldParent.position))
    .applyQuaternion(toParent)
  const turn = toParent.clone().multiply(getRotation(piece))
  const fromParent = turn.clone().invert()
  const reach = (direction: Vector3) =>
    getReach(piece, direction.clone().applyQuaternion(fromParent))

  const changes = AXES.map((axis) =>
    getChange(center.dot(axis), reach(axis), getReach(oldParent, axis), getReach(newParent, axis)),
  )

  // The side of a cylinder is round, so a piece on it moves away from the middle
  // line, in its own direction. Not needed for a piece that is on the middle line
  // or goes through the whole cylinder.
  const outward = new Vector3(center.x, 0, center.z)
  const distance = outward.length()
  const goesThrough = changes[0].kind === 'longer' || changes[2].kind === 'longer'
  if (oldParent.shape === 'cylinder' && distance > SMALL && !goesThrough) {
    outward.normalize()
    const change = getChange(distance, reach(outward), oldParent.size[0], newParent.size[0])
    changes[0] = { ...change, center: outward.x * change.center }
    changes[2] = { ...change, center: outward.z * change.center }
  }

  const position = new Vector3(...changes.map((change) => change.center))
    .applyQuaternion(parentRotation)
    .add(new Vector3(...newParent.position))
  return {
    ...piece,
    size: tidy(getNewSize(piece, turn, changes)),
    position: tidy(position.toArray()) as Vec3,
  } as Piece
}

// The new middle height of the piece that the user resizes.
function getNewY(oldPiece: Piece, newPiece: Piece) {
  const y = oldPiece.position[1]
  const oldBottom = y - getReachDown(oldPiece)

  // Not tilted: the bottom stays in place, so it grows upward.
  const up = Y.clone().applyQuaternion(getRotation(oldPiece))
  if (up.y > 0.999999) return oldBottom + getReachDown(newPiece)

  // Turned, like a wheel: the center stays in place. But if it stood on the
  // ground it still does, and it never sinks into the ground.
  const newBottom = y - getReachDown(newPiece)
  const stood = Math.abs(oldBottom) < ON_GROUND
  if (stood || (oldBottom > 0 && newBottom < 0)) {
    return getReachDown(newPiece) + (stood ? oldBottom : 0)
  }
  return y
}

// The space between a piece and its parent in each direction of the parent.
// 0 or less means no space. They touch if there is no space in any direction.
function getGaps(piece: Piece, parent: Piece) {
  const toParent = getRotation(parent).invert()
  const center = new Vector3(...piece.position)
    .sub(new Vector3(...parent.position))
    .applyQuaternion(toParent)
  const fromParent = toParent.clone().multiply(getRotation(piece)).invert()
  return AXES.map((axis) => {
    const reach = getReach(piece, axis.clone().applyQuaternion(fromParent))
    const distance = center.dot(axis)
    return { gap: Math.abs(distance) - getReach(parent, axis) - reach, distance, reach }
  })
}

// If a piece touched its parent and a resize pulled them apart, this moves it back
// just enough. A wheel under a car goes straight up.
function keepTouching(oldPiece: Piece, newPiece: Piece, parent: Piece): Piece {
  const touched = getGaps(oldPiece, parent).every(({ gap }) => gap <= SMALL)
  const gaps = getGaps(newPiece, parent)
  if (!touched || gaps.every(({ gap }) => gap <= SMALL)) return newPiece

  const moves = gaps.map(({ gap, distance, reach }) =>
    gap > SMALL ? -Math.sign(distance) * (gap + Math.min(OVERLAP, reach)) : 0,
  )
  const position = new Vector3(...moves)
    .applyQuaternion(getRotation(parent))
    .add(new Vector3(...newPiece.position))
  return { ...newPiece, position: tidy(position.toArray()) as Vec3 }
}

function isInsideLimits(piece: Piece) {
  return (
    piece.size.every((size) => size > 0 && size <= MAX_SIZE) &&
    piece.position.every((number) => Math.abs(number) <= MAX_POSITION)
  )
}

// Changes one size number of a piece, and lets everything attached to it follow.
// Returns the new list, or null if a piece would go over the limits.
export function resizePiece(
  pieces: Piece[],
  index: number,
  sizeIndex: number,
  value: number,
): Piece[] | null {
  const oldPiece = pieces[index]
  const size = oldPiece.size.map((old, i) => (i === sizeIndex ? value : old))
  const newPiece = { ...oldPiece, size } as Piece
  const [x, , z] = oldPiece.position
  newPiece.position = tidy([x, getNewY(oldPiece, newPiece), z]) as Vec3

  const parents = findParents(pieces)
  const itsOwnParent = parents[index]
  const newPieces = [...pieces]
  newPieces[index] =
    itsOwnParent === null ? newPiece : keepTouching(oldPiece, newPiece, pieces[itsOwnParent])

  function updateAttached(parent: number) {
    parents.forEach((itsParent, i) => {
      if (itsParent !== parent) return
      newPieces[i] = followParent(pieces[i], pieces[parent], newPieces[parent])
      updateAttached(i) // and the pieces attached to this one
    })
  }
  updateAttached(index)

  return newPieces.every(isInsideLimits) ? newPieces : null
}
