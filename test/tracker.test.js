import test from 'node:test'
import assert from 'node:assert/strict'
import { BUILDING } from '../public/building.js'
import { makePlan, wayFrom } from '../public/plan.js'
import {
  bearingAt, cornerAhead, createLine, edgeOf, endOfShaft, findExit, guideFor, isAtShaft, learnStride, moveTo, standAt, takeStep, turnOf,
} from '../public/tracker.js'

const [NORTH, EAST, SOUTH, WEST] = [0, 90, 180, 270]
const OPTIONS = { warm: false, stepFree: false, closed: new Set(), lang: 'en' }
const plan = (trip) => makePlan(BUILDING, { ...OPTIONS, ...trip })
const lineOf = (from, to) => createLine(BUILDING, plan({ from, to }).path)
const walk = (me, heading, metres) =>
  Array.from({ length: Math.round(metres / 0.5) }).reduce((now) => takeStep(now, heading, 0.5), me)

test('turns are measured the short way round', () => {
  assert.equal(turnOf(350, 10), 20)
  assert.equal(turnOf(10, 350), -20)
  assert.equal(Math.abs(turnOf(0, 180)), 180)
})

test('the guide counts down to the turn and then names the next one', () => {
  // main gate, 30 m north to the main hall, then left (west) along the corridor
  const line = createLine(BUILDING, ['main-gate', 'door-main', 'a0:0', 'a0:-5', 'a0:-10', 'a0:-15'])
  const start = standAt(line, 0)
  assert.equal(bearingAt(start), NORTH)
  assert.deepEqual([guideFor(start, NORTH).kind, guideFor(start, NORTH).metres], ['left', 30])
  const near = walk(start, NORTH, 25)
  assert.equal(guideFor(near, NORTH).metres, 5)
  const atCorner = walk(near, NORTH, 5)
  assert.deepEqual([guideFor(atCorner, NORTH).kind, guideFor(atCorner, NORTH).metres], ['left', 0])
  assert.equal(guideFor(atCorner, NORTH).wrong, null)
  assert.equal(guideFor(walk(atCorner, WEST, 2), WEST).kind, 'arrive')
})

test('facing the wrong way is noticed, with the way to turn back', () => {
  const me = walk(standAt(lineOf('main-gate', 'reception'), 0), NORTH, 10)
  assert.equal(guideFor(me, NORTH).wrong, null)
  assert.equal(guideFor(me, SOUTH).wrong, 'around')
  assert.equal(guideFor(me, EAST).wrong, 'left')
  assert.equal(guideFor(me, WEST).wrong, 'right')
})

test('walking back moves the person back', () => {
  const me = walk(standAt(lineOf('main-gate', 'reception'), 0), NORTH, 10)
  assert.equal(walk(me, SOUTH, 4).metres, 6)
})

test('somebody who turns a little early or late is put back on the corner', () => {
  const line = createLine(BUILDING, ['door-main', 'a0:0', 'a0:-5', 'a0:-10', 'a0:-15'])
  const early = walk(walk(standAt(line, 0), NORTH, 6), WEST, 1)
  assert.equal(line.walk.at(early.metres).z, 0)
  const late = walk(walk(standAt(line, 0), NORTH, 12), WEST, 1)
  assert.equal(line.walk.at(late.metres).x, -1)
})

test('somebody who walks past the turn gets a way from where they are', () => {
  // The way turns left in the main hall, but the person goes right.
  const trip = { ...OPTIONS, to: 'reception' }
  const line = lineOf('main-gate', 'reception')
  const lost = walk(walk(standAt(line, 0), NORTH, 30), EAST, 5)
  const exit = findExit(BUILDING, lost)
  assert.deepEqual([exit.at, exit.next], ['a0:0', 'a0:5'])
  const way = wayFrom(BUILDING, exit, trip)
  assert.deepEqual(way, { from: 'a0:5', through: null, cameFrom: 'a0:0' })
  const back = moveTo(createLine(BUILDING, plan({ ...trip, ...way }).path), exit)
  assert.equal(guideFor(back, EAST).wrong, 'around')
})

test('a wrong corridor that also leads there becomes the new way', () => {
  const way = wayFrom(BUILDING, { at: 'a0:0', next: 'a0:5' }, { ...OPTIONS, to: 'a0:20' })
  assert.deepEqual(way, { from: 'a0:0', through: 'a0:5', cameFrom: null })
  assert.deepEqual(plan({ to: 'a0:20', ...way }).path.slice(0, 3), ['a0:0', 'a0:5', 'a0:10'])
})

test('nobody is sent through a wall', () => {
  const me = walk(standAt(createLine(BUILDING, ['a0:-25', 'a0:-20', 'a0:-15', 'a0:-10']), 0), EAST, 7)
  assert.equal(findExit(BUILDING, walk(me, NORTH, 10)), null)
  assert.equal(walk(me, NORTH, 10).metres, 7)
})

test('steps do not count in front of a lift until the person is on the other floor', () => {
  const line = createLine(BUILDING, ['a0:0', 'a0:-5', 'a1:-5', 'a2:-5', 'a2:0'])
  const waiting = walk(standAt(line, 0), WEST, 12)
  assert.equal(isAtShaft(waiting), true)
  const guide = guideFor(waiting, WEST)
  assert.deepEqual([guide.kind, guide.level, guide.side, guide.wrong], ['lift', 2, 'right', null])
  assert.equal(guideFor(standAt(line, waiting.metres + 6)).kind, 'lift') // on the way up
  const upstairs = standAt(line, endOfShaft(waiting))
  assert.equal(line.walk.at(upstairs.metres).level, 2)
  assert.equal(bearingAt(upstairs), EAST)
  const comingOut = guideFor(upstairs, SOUTH)
  assert.deepEqual([comingOut.kind, comingOut.metres, comingOut.wrong], ['left', 0, null])
})

test('people have arrived at the door of the room, and hear on which side it is', () => {
  const line = lineOf('main-gate', 'reception')
  const guide = guideFor(standAt(line, line.arrive.at), null)
  assert.equal(guide.kind, 'arrive')
  assert.ok(['left', 'right'].includes(guide.side))
})

test('a new way keeps the person on the same spot', () => {
  const line = createLine(BUILDING, ['a0:0', 'a0:5', 'a0:10'])
  const edge = edgeOf(standAt(line, 7))
  assert.deepEqual(edge, { at: 'a0:5', next: 'a0:10', metres: 2 })
  const turned = createLine(BUILDING, ['a0:10', 'a0:5', 'a0:0'])
  assert.equal(turned.walk.at(moveTo(turned, edge).metres).x, 7)
})

test('every way in the hospital can be walked to its end', () => {
  const rooms = BUILDING.places.filter((p) => p.number).filter((_, i) => i % 9 === 0)
  rooms.forEach(({ id }) => {
    let me = standAt(lineOf('main-gate', id), 0)
    const guide = () => guideFor(me, bearingAt(me))
    const isThere = () => guide().kind === 'arrive' && guide().metres === 0
    for (let i = 0; i < 2000 && !isThere(); i += 1) {
      assert.equal(guide().wrong, null)
      me = isAtShaft(me) ? standAt(me.line, endOfShaft(me)) : takeStep(me, bearingAt(me), 0.7)
    }
    assert.ok(isThere(), id)
  })
})

// From the gate it is 120 m straight on to the hall of Block C, through the halls of A and B.
const stepsOf = (me, heading, count, stride = 0.7) =>
  Array.from({ length: count }).reduce((now) => takeStep(now, heading, stride), me)

test('somebody with long strides may turn at the real corner after a long straight way', () => {
  const realStride = 0.8
  const me = stepsOf(standAt(lineOf('main-gate', 'cancer-opd'), 0), NORTH, Math.ceil(120 / realStride))
  assert.equal(guideFor(me, WEST).wrong, null)
  const turned = takeStep(me, WEST, 0.7)
  assert.equal(turned.line.walk.at(turned.metres).z, 90)
  assert.ok(turned.lesson.real / turned.lesson.counted > 1.1)
})

test('a turn into the corridor of another block is still a wrong turn', () => {
  const me = stepsOf(standAt(lineOf('main-gate', 'cancer-opd'), 0), NORTH, Math.ceil(75 / 0.7))
  assert.equal(guideFor(me, WEST).wrong, 'right')
  assert.equal(findExit(BUILDING, stepsOf(me, WEST, 8)).at, 'b0:0')
})

test('the stride is learned at a corner, within reason, and not from a few steps', () => {
  assert.equal(learnStride(0.7, { real: 120, counted: 100 }), 0.84)
  assert.equal(learnStride(0.7, { real: 120, counted: 40 }), 0.95)
  assert.equal(learnStride(0.7, { real: 8, counted: 4 }), 0.7)
  assert.equal(learnStride(0.7, undefined), 0.7)
})

test('somebody who walks where there is no corridor must be at the next corner already', () => {
  // Very long strides: the app thinks they are still 30 m away from the hall of Block C.
  const me = stepsOf(standAt(lineOf('main-gate', 'cancer-opd'), 0), NORTH, 129)
  assert.equal(cornerAhead(stepsOf(me, WEST, 6)), null) // may be a bench at the side
  const turned = stepsOf(me, WEST, 11)
  assert.equal(findExit(BUILDING, turned), null)
  const found = cornerAhead(turned)
  assert.equal(found.line.walk.at(found.metres).z, 90)
  assert.ok(found.lesson.real > found.lesson.counted)
  assert.equal(cornerAhead(stepsOf(me, EAST, 6)), null)
  assert.equal(cornerAhead(me), null)
})

test('somebody with short strides is not told off before they reach the real corner', () => {
  const realStride = 0.64
  const me = stepsOf(standAt(lineOf('main-gate', 'xray'), 0), NORTH, Math.ceil(75 / realStride))
  assert.equal(findExit(BUILDING, me), null)
  assert.deepEqual([guideFor(me, NORTH).wrong, guideFor(me, NORTH).kind], [null, 'left'])
  const past = stepsOf(me, NORTH, 20)
  assert.equal(guideFor(past, NORTH).wrong, 'left')
  assert.equal(findExit(BUILDING, past).at, 'b0:0')
})

test('a lesson about the stride is learned once, not again on every later step', () => {
  const me = { ...standAt(lineOf('main-gate', 'lab'), 5), lesson: { real: 20, counted: 16 } }
  assert.equal(takeStep(me, bearingAt(me) + 90, 0.7).lesson, undefined)
  assert.equal(takeStep(me, bearingAt(me), 0.7).lesson, undefined)
})

test('whoever walks with exact steps cannot cut a corner', () => {
  const line = { ...lineOf('main-gate', 'lab'), snap: 3 }
  const { end } = line.stretches[0]
  const turned = line.stretches[1].bearing
  const early = standAt(line, end - 5)
  assert.equal(takeStep(early, turned, 0.4).metres, end - 5)
  assert.equal(cornerAhead(stepsOf(early, turned, 20)), null)
  assert.ok(takeStep(standAt(line, end - 2), turned, 0.4).metres > end)
})
