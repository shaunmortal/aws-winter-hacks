import test from 'node:test'
import assert from 'node:assert/strict'
import { BUILDING } from '../public/building.js'
import { cellsOf, entryOf, roomOf, spacesOn, SPACES, wallsOn } from '../public/floor-plan.js'
import { walkPoints } from '../public/walk-path.js'

const OUTDOOR_PLACES = ['main-gate', 'rain-basera']
const placeById = new Map(BUILDING.places.map((p) => [p.id, p]))
const inside = (s, { x, z }) => x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1

test('every named place indoors has a room on its own floor', () => {
  BUILDING.places
    .filter((p) => p.kind !== 'junction' && !OUTDOOR_PLACES.includes(p.id))
    .forEach((p) => assert.equal(roomOf(p.id)?.floor, p.floor, p.id))
})

test('no two spaces share a cell', () => {
  [0, 1, 2].forEach((floor) => {
    const keys = spacesOn(floor).flatMap(cellsOf).map(({ x, z }) => `${x},${z}`)
    const twice = keys.filter((key, i) => keys.indexOf(key) !== i)
    assert.deepEqual(twice, [], `floor ${floor}`)
  })
})

test('every indoor route stays in corridors, rooms, lifts and stairs', () => {
  BUILDING.links.filter((l) => l.type !== 'outdoor').forEach(({ a, b }) => {
    walkPoints(BUILDING, [a, b]).forEach((point) => {
      const spaces = spacesOn(Math.floor(point.level))
      assert.ok(spaces.some((s) => inside(s, point)), `${a} to ${b} at ${point.x},${point.z}`)
    })
  })
})

test('every room with a name has a doorway, and it is next to its place', () => {
  SPACES.filter((s) => s.place).forEach((s) => {
    const doorway = wallsOn(s.floor).filter((w) => w.kind === 'doorway' && w.spaces.includes(s))
    assert.equal(doorway.length, 2, s.place)
    const { x, z } = placeById.get(s.place)
    assert.ok(Math.hypot(s.door.x - x, s.door.z - z) <= 7.5, s.place)
  })
})

test('a route ends inside the room of the destination', () => {
  const ends = BUILDING.places.map((p) => [p, entryOf(p)]).filter(([, entry]) => entry)
  assert.ok(ends.length > 8)
  ends.forEach(([p, entry]) => assert.ok(inside(roomOf(p.id), entry), p.id))
  assert.equal(entryOf(placeById.get('warm-hall')), null)
  assert.equal(entryOf(placeById.get('main-gate')), null)
})
