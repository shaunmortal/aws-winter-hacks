import test from 'node:test'
import assert from 'node:assert/strict'
import { BUILDING } from '../public/building.js'
import { spotsNear } from '../public/here.js'
import { makePlan } from '../public/plan.js'
import { createLine, learnStride, moveTo, putAt, standAt, takeStep } from '../public/tracker.js'

const [NORTH, WEST] = [0, 270]
const pathTo = (from, to) =>
  makePlan(BUILDING, { from, to, warm: false, stepFree: false, closed: new Set(), lang: 'en' }).path
const walk = (me, heading, metres, stride = 0.5) =>
  Array.from({ length: Math.round(metres / stride) }).reduce((now) => takeStep(now, heading, stride), me)

test('the doors around a person come nearest first, each with what is written there', () => {
  const [first, second] = spotsNear(BUILDING, { x: -9, z: 0, level: 0 })
  assert.equal(first.id, 'a0:-10')
  assert.ok(first.places.some(({ number }) => number === 'A019'))
  assert.equal(second.id, 'a0:-5')
  assert.ok(second.places.some(({ shaft }) => shaft === 'lift-a1'))
})

test('only the floor of the person is listed, and every spot has something to read', () => {
  const spots = spotsNear(BUILDING, { x: 0, z: 0, level: 2 })
  assert.ok(spots.length > 20)
  assert.ok(spots.every(({ places }) => places.length > 0 && places.every(({ floor }) => floor === 2)))
})

test('outdoors the gate and the front doors are listed', () => {
  const ids = spotsNear(BUILDING, { x: 0, z: -28, level: 0 }).slice(0, 2).map(({ id }) => id)
  assert.deepEqual(ids, ['main-gate', 'door-main'])
})

test('somebody who says where they are is put there, and their stride is learned', () => {
  // The way goes 30 m north and then west. The phone thinks 18 m, the person is at the front door.
  const path = pathTo('main-gate', 'reception')
  const line = createLine(BUILDING, path)
  const me = putAt(walk(standAt(line, 0), NORTH, 18), 'door-main')
  assert.equal(me.metres, line.walk.metresToNode(path.indexOf('door-main')))
  assert.equal(me.exit, undefined)
  assert.ok(learnStride(0.5, me.lesson) > 0.5)
  assert.equal(takeStep(me, NORTH, 0.5).lesson, undefined)
})

test('somebody who was put too far ahead goes back, and nothing is learned from that', () => {
  const line = createLine(BUILDING, pathTo('main-gate', 'reception'))
  const me = putAt(walk(standAt(line, 0), NORTH, 25), 'main-gate')
  assert.equal(me.metres, 0)
  assert.equal(learnStride(0.7, me.lesson), 0.7)
})

test('a door that is not on the way starts a new way from there', () => {
  const me = putAt(walk(standAt(createLine(BUILDING, pathTo('main-gate', 'reception')), 0), NORTH, 30), 'a0:20')
  assert.equal(me.exit.at, 'a0:20')
  const line = createLine(BUILDING, pathTo('a0:20', 'reception'))
  const there = moveTo(line, me.exit)
  assert.equal(there.metres, 0)
  assert.ok(walk(there, WEST, 5).metres > 4)
})
