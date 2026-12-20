import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BUILDING } from '../public/building.js'
import { floorsAt, ride, spotOf, standAtPlace, turnBy, walkOn } from '../public/free-walk.js'

const gate = () => standAtPlace(BUILDING, 'main-gate', 0)
const place = (id) => BUILDING.places.find((p) => p.id === id)
const isAt = (me, id) => {
  const spot = spotOf(me)
  return Math.hypot(spot.x - place(id).x, spot.z - place(id).z) < 0.1 && spot.level === place(id).floor
}

test('walks straight from the gate through the main hall', () => {
  const me = walkOn(gate(), 30)
  assert.ok(isAt(me, 'a0:0'), JSON.stringify(spotOf(me)))
})

test('turns into a corridor only where there is one', () => {
  const inHall = turnBy(walkOn(gate(), 30), -90)
  assert.ok(isAt(walkOn(inHall, 5), 'a0:-5'))
  const outside = turnBy(walkOn(gate(), 8), 90)
  assert.deepEqual(spotOf(walkOn(outside, 5)), spotOf(outside)) // a hedge, not a way
})

test('a turn close to a corner counts as a turn at the corner', () => {
  const me = turnBy(walkOn(gate(), 28.6), -90)
  assert.ok(isAt(walkOn(me, 5), 'a0:-5'))
})

test('turning round leads back along the same way', () => {
  const me = turnBy(turnBy(walkOn(gate(), 40), 90), 90)
  assert.ok(isAt(walkOn(me, 40), 'main-gate'))
})

test('a lift is taken by facing it and choosing a floor, and people come out facing south', () => {
  const before = turnBy(walkOn(turnBy(walkOn(gate(), 30), -90), 5), 90)
  assert.deepEqual(floorsAt(before), [0, 1, 2, 3])
  const inside = ride(before, 2)
  const after = walkOn(inside, 100)
  assert.ok(isAt(after, 'a2:-5'))
  assert.equal(after.heading, 180)
  assert.equal(after.isRiding, false)
})

test('there is no floor to choose away from lifts and stairs', () => {
  assert.equal(floorsAt(gate()), null)
})

test('every room can be reached by walking on from its corridor', () => {
  const start = standAtPlace(BUILDING, 'c1:-25', 180)
  assert.ok(isAt(walkOn(start, 10), 'cancer-opd'))
})
