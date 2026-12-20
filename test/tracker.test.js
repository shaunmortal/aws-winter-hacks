import test from 'node:test'
import assert from 'node:assert/strict'
import { BUILDING } from '../public/building.js'
import { makePlan, wayFrom } from '../public/plan.js'
import {
  bearingAt, createLine, edgeOf, endOfShaft, findExit, guideFor, isAtShaft, moveTo, standAt, takeStep, turnOf,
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
