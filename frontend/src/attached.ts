import type { Piece } from './types.ts'

// For every piece: the place in the list of the piece it sits on, or null.
// Links that make no sense are ignored: a name that no piece has, a name that
// two pieces have, and links that go around in a circle.
export function findParents(pieces: Piece[]): (number | null)[] {
  const links = pieces.map((piece) => {
    const places = pieces.flatMap((other, i) => (other.name === piece.attached_to ? [i] : []))
    return places.length === 1 ? places[0] : null
  })

  // Walk from a piece to its parent, to the parent of that one, and so on.
  function isInCircle(start: number) {
    let place = links[start]
    for (let steps = 0; place !== null && steps < pieces.length; steps++) {
      if (place === start) return true
      place = links[place]
    }
    return false
  }
  return links.map((link, i) => (isInCircle(i) ? null : link))
}

// The places of a piece and of everything attached to it, directly or not.
// The piece itself is first.
export function findFamily(pieces: Piece[], index: number): number[] {
  const parents = findParents(pieces)
  const family = [index]
  // The list grows while we walk through it, so we also reach the grandchildren.
  for (const member of family) {
    parents.forEach((parent, i) => {
      if (parent === member) family.push(i)
    })
  }
  return family
}
