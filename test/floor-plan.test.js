import test from 'node:test'
import assert from 'node:assert/strict'
import { BUILDING, FLOORS, SPACES } from '../public/building.js'
import { cellsOf, roomOf, spacesOn, wallsOn } from '../public/floor-plan.js'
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
  FLOORS.forEach((floor) => {
    const keys = spacesOn(floor).flatMap(cellsOf).map(({ x, z }) => `${x},${z}`)
    assert.equal(new Set(keys).size, keys.length, `floor ${floor}`)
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

test('every room has a doorway, and its place is inside, next to the door', () => {
  const walls = FLOORS.map(wallsOn)
  SPACES.filter((s) => s.place).forEach((s) => {
    const doorway = walls[s.floor].filter((w) => w.kind === 'doorway' && w.spaces.includes(s))
    assert.equal(doorway.length, 2, s.place)
    const place = placeById.get(s.place)
    assert.ok(inside(s, place), s.place)
    assert.equal(Math.hypot(s.door.x - place.x, s.door.z - place.z), 2.5, s.place)
  })
})
