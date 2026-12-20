import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readTrial, summarize } from '../api/trials.js'
import { BUILDING } from '../public/building.js'
import { SPEED } from '../public/live.js'
import { findRoute } from '../public/route.js'
import { createLine } from '../public/tracker.js'
import { TRIAL_PLACES } from '../public/trial-rules.js'

const walk = (mode, seconds, isFound = true) =>
  ({ mode, to: mode === 'signs' ? 'cancer-opd' : 'burn-ward', seconds, metres: 200, isFound })
const trial = (id, signs, app, lost = '5to15') => ({
  id: `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`, lang: 'hi', device: 'keys', lost,
  walks: [walk('signs', ...[signs].flat()), walk('app', ...[app].flat())],
})

test('accepts a complete trial and keeps nothing else', () => {
  assert.deepEqual(readTrial({ ...trial(1, 90, 45), name: 'somebody' }), trial(1, 90, 45))
})

test('refuses trials that nobody can have walked', () => {
  const good = trial(1, 90, 45)
  const bad = [
    {}, { ...good, id: 'x' }, { ...good, lost: 'maybe' }, { ...good, walks: [good.walks[0]] },
    { ...good, walks: [good.walks[0], good.walks[0]] },
    { ...good, walks: [{ ...good.walks[0], seconds: 2 }, good.walks[1]] },
    { ...good, walks: [{ ...good.walks[0], metres: 20 }, good.walks[1]] },
    { ...good, walks: [{ ...good.walks[0], to: 'lab' }, good.walks[1]] },
  ]
  bad.forEach((body) => assert.equal(readTrial(body), null, JSON.stringify(body)))
})

test('shows no result before enough people have taken part', () => {
  assert.deepEqual(summarize([trial(1, 90, 45)]), { people: 1, walks: null, lost: null })
})

test('compares the two walks of everybody', () => {
  const people = [trial(1, 90, 45), trial(2, 120, 50), trial(3, [300, false], 60), trial(4, 80, 85), trial(5, 100, 40, 'over30')]
  const { people: count, walks, lost } = summarize(people)
  assert.equal(count, 5)
  assert.equal(walks.signs.medianSeconds, 100)
  assert.equal(walks.app.medianSeconds, 50)
  assert.equal(walks.signs.found, 4)
  assert.equal(walks.fasterWithApp, 4)
  assert.deepEqual(lost, { under5: 0, '5to15': 4, '15to30': 0, over30: 1, never: 0 })
})

test('accepts the shortest walk to each of the two rooms', () => {
  TRIAL_PLACES.forEach((to, i) => {
    const line = createLine(BUILDING, findRoute(BUILDING, 'main-gate', to).path)
    const metres = line.stretches.filter(({ bearing, start }) => bearing !== null && start < line.arrive.at - 0.01)
      .reduce((sum, { start, end }) => sum + end - start, 0) - 2
    const walked = { mode: 'signs', to, seconds: metres / SPEED.pad, metres, isFound: true }
    const other = { ...walk('app', 60), to: TRIAL_PLACES[1 - i] }
    assert.ok(readTrial({ ...trial(1, 90, 45), walks: [walked, other] }), `${to}: ${metres} m`)
  })
})
