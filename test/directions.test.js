import test from 'node:test'
import assert from 'node:assert/strict'
import { directions } from '../public/directions.js'
import { findRoute } from '../public/route.js'
import { BUILDING } from '../public/building.js'

const stepsTo = (id, lang, options) =>
  directions(BUILDING, findRoute(BUILDING, 'main-gate', id, options).path, lang).map((s) => s.text)

test('describes turns, distances and the cold open part in English', () => {
  assert.deepEqual(stepsTo('hot-water', 'en'), [
    'Start at Main Gate',
    'Walk straight 20 m to the main entrance (open area, cold)',
    'Walk straight 10 m to the Block A main hall',
    'Turn right and walk 10 m to room A027',
    'Turn right and walk 5 m to Hot Water and Tea',
    'You have reached Hot Water and Tea',
  ])
})

test('speaks Hindi', () => {
  const steps = stepsTo('hot-water', 'hi')
  assert.equal(steps[0], 'मुख्य द्वार से चलना शुरू करें')
  assert.ok(steps[3].startsWith('दाएं मुड़ें'))
})

test('three floors by lift is one step that names the lift', () => {
  const lifts = stepsTo('maternity', 'en', { stepFree: true }).filter((s) => s.startsWith('Take'))
  assert.deepEqual(lifts, ['Take Lift A1 to the third floor'])
})

test('coming out of a lift, the first step says left or right', () => {
  const steps = stepsTo('maternity', 'en', { stepFree: true })
  const lift = steps.findIndex((s) => s.startsWith('Take'))
  assert.match(steps[lift + 1], /^Turn right and walk 20 m/) // facing south, west is on the right
})

// Walks west to Lift A1, finds it closed, and goes on from there.
const fromLift = (to, cameFrom) => {
  const { path } = findRoute(BUILDING, 'a0:-5', to)
  return directions(BUILDING, path, 'en', cameFrom).map((s) => s.text)[1]
}

test('a new way that begins in a corridor turns from where the person was heading', () => {
  assert.match(fromLift('a0:-35', 'a0:0'), /^Walk straight 30 m/)
  assert.match(fromLift('a0:25', 'a0:0'), /^Turn around and walk 30 m/)
  assert.match(fromLift('a0:-35', 'reception'), /^Turn left and walk 30 m/)
  assert.match(fromLift('a0:-35', 'a1:-5'), /^Turn right and walk 30 m/) // out of the lift, facing south
})

test('in a corridor with no known heading, the next landmark gives the direction', () => {
  assert.equal(fromLift('a0:-35', null), 'Walk 30 m towards Stairs A2')
})

test('a long walk past many rooms stays short to read', () => {
  const steps = stepsTo('superintendent', 'en', { warm: true })
  assert.ok(steps.length <= 14, steps.join(' | '))
})

test('already being there gives no walking steps', () => {
  assert.deepEqual(stepsTo('main-gate', 'en'), ['Start at Main Gate', 'You have reached Main Gate'])
})

test('every step says which floor it starts on and which way it goes', () => {
  const { path } = findRoute(BUILDING, 'main-gate', 'blood-bank')
  const steps = directions(BUILDING, path, 'en')
  assert.equal(steps[0].icon, 'start')
  assert.equal(steps.at(-1).icon, 'arrive')
  const climb = steps.findIndex((s) => s.icon === 'lift')
  assert.deepEqual([steps[climb].floor, steps[climb + 1].floor], [0, 1])
  assert.ok(steps.some((s) => s.icon === 'left') && steps.some((s) => s.icon === 'right'))
})
