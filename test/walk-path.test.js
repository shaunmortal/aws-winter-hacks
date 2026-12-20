import test from 'node:test'
import assert from 'node:assert/strict'
import { createWalk, walkPoints } from '../public/walk-path.js'
import { findRoute } from '../public/route.js'
import { BUILDING } from '../public/building.js'

const pointsTo = (from, to, options) =>
  walkPoints(BUILDING, findRoute(BUILDING, from, to, options).path)

test('the walk starts and ends exactly at the chosen places', () => {
  const points = pointsTo('main-gate', 'blood-bank', { warm: true })
  const [first, last] = [points[0], points.at(-1)]
  assert.deepEqual([first.x, first.z, first.level], [0, -30, 0])
  assert.deepEqual([last.x, last.z, last.level], [45, 40, 1])
})

test('the lift moves straight up, the stairs climb over a landing', () => {
  const lift = pointsTo('a0:-5', 'a2:-5', { stepFree: true })
  assert.ok(lift.some((p, i) => i > 0 && p.level > lift[i - 1].level &&
    p.x === lift[i - 1].x && p.z === lift[i - 1].z))
  const stairs = pointsTo('a0:5', 'a1:5')
  assert.ok(stairs.some((p) => p.level === 0.5))
})

test('walking down the stairs is walking up in reverse', () => {
  const key = ({ x, z, level }) => `${x},${z},${level}`
  const up = pointsTo('a0:5', 'a1:5').map(key)
  const down = pointsTo('a1:5', 'a0:5').map(key)
  assert.deepEqual(down, up.toReversed())
})

test('position moves along the path and stops at the end', () => {
  const walk = createWalk(pointsTo('main-gate', 'door-main'))
  assert.equal(walk.length, 20)
  assert.equal(walk.at(5).z, -25)
  assert.equal(walk.at(999).z, -10)
})

test('going up two floors, nobody steps out of the lift half way', () => {
  const points = pointsTo('a0:-5', 'a2:-5', { stepFree: true })
  const halfWay = points.filter((p) => p.level === 1)
  assert.ok(halfWay.length > 0 && halfWay.every((p) => p.z === 3.8))
  assert.ok(halfWay.some((p) => p.node === 1))
})
