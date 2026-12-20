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
    'Walk straight 20 m to Reception (open area, cold)',
    'Walk straight 10 m',
    'Turn right and walk 15 m to Hot Water and Tea',
    'You have reached Hot Water and Tea',
  ])
})

test('speaks Hindi', () => {
  const steps = stepsTo('hot-water', 'hi')
  assert.equal(steps[0], 'मुख्य द्वार से चलना शुरू करें')
  assert.ok(steps[3].startsWith('दाएं मुड़ें'))
})

test('two floors by lift is one step, not two', () => {
  const lifts = stepsTo('chest-ward', 'en', { stepFree: true }).filter((s) => s.includes('lift'))
  assert.deepEqual(lifts, ['Take the lift to the second floor'])
})

test('a straight walk past other rooms is one step', () => {
  const steps = stepsTo('blood-bank', 'en', { warm: true })
  assert.ok(steps.includes('Turn left and walk 50 m'), steps.join(' | '))
  assert.ok(steps.length <= 10, `${steps.length} steps`)
})

test('already being there gives no walking steps', () => {
  assert.deepEqual(stepsTo('main-gate', 'en'), ['Start at Main Gate', 'You have reached Main Gate'])
})

test('every step says which floor it starts on and which way it goes', () => {
  const { path } = findRoute(BUILDING, 'main-gate', 'blood-bank', { warm: true })
  const steps = directions(BUILDING, path, 'en')
  assert.equal(steps[0].icon, 'start')
  assert.equal(steps.at(-1).icon, 'arrive')
  const climb = steps.findIndex((s) => s.icon === 'stairs')
  assert.deepEqual([steps[climb].floor, steps[climb + 1].floor], [0, 1])
  assert.ok(steps.some((s) => s.icon === 'left') && steps.some((s) => s.icon === 'right'))
})
