import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BUILDING } from '../public/building.js'
import { makePlan } from '../public/plan.js'
import { createTour } from '../public/tour.js'
import { createLine, guideFor, standAt } from '../public/tracker.js'

const { path } = makePlan(BUILDING, { from: 'main-gate', to: 'lab', closed: new Set(), lang: 'hi' })
const line = createLine(BUILDING, path)
const tour = createTour(line, -13)
const steps = Array.from({ length: 201 }, (_, i) => tour.at(i / 200))

test('scrolling down never walks backwards and ends at the door', () => {
  steps.slice(1).forEach((step, i) => assert.ok(step.metres >= steps[i].metres))
  assert.equal(steps[0].metres, -13)
  assert.equal(steps.at(-1).metres, line.arrive.at)
  assert.deepEqual([steps[0].isOver, steps.at(-1).isOver], [false, true])
})

test('the chapter about wrong turns really looks the wrong way', () => {
  const lost = steps.filter(({ chapter }) => chapter === 'wrong')
  const guides = lost.map(({ metres, turn }) => {
    const me = standAt(line, metres)
    return guideFor(me, turn) // the way goes north here, so the turn is the heading
  })
  assert.ok(guides.some(({ wrong }) => wrong === 'left'))
})

test('every chapter is shown, one after the other, and scroll positions can be found', () => {
  const seen = [...new Set(steps.map(({ chapter }) => chapter).filter(Boolean))]
  assert.deepEqual(seen, ['hero', 'steps', 'wrong', 'cold', 'slip', 'lift', 'end'])
  assert.equal(tour.at(tour.middleOf('cold')).chapter, 'cold')
})

test('positions outside the page are treated as its ends', () => {
  assert.deepEqual(tour.at(-1), tour.at(0))
  assert.deepEqual(tour.at(2), tour.at(1))
})
