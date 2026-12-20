import test from 'node:test'
import assert from 'node:assert/strict'
import { closuresOn, findRoute, linkKey } from '../public/route.js'
import { isNameOf, readMessage, searchPlaces } from '../public/search.js'
import { BUILDING, closureName } from '../public/building.js'
import { distancesFrom, makePlan, nodeBeforeStep } from '../public/plan.js'

// Small map: the short way from gate to opd is outdoors, the long way is indoors.
const MAP = {
  places: [
    { id: 'gate', floor: 0, x: 0, z: 0 },
    { id: 'opd', floor: 0, x: 20, z: 0 },
    { id: 'hallA', floor: 0, x: 0, z: 10 },
    { id: 'hallB', floor: 0, x: 20, z: 10 },
    { id: 'ward', floor: 1, x: 20, z: 0 },
    { id: 'liftTop', floor: 1, x: 20, z: 10 },
  ],
  links: [
    { a: 'gate', b: 'opd', type: 'outdoor' },
    { a: 'gate', b: 'hallA', type: 'corridor' },
    { a: 'hallA', b: 'hallB', type: 'corridor' },
    { a: 'hallB', b: 'opd', type: 'corridor' },
    { a: 'opd', b: 'ward', type: 'stairs' },
    { a: 'hallB', b: 'liftTop', type: 'lift' },
    { a: 'liftTop', b: 'ward', type: 'corridor' },
  ],
}

const usesType = (map, path, type) =>
  path.slice(1).some((id, i) =>
    map.links.some((l) => l.type === type && linkKey(l.a, l.b) === linkKey(path[i], id)))

test('takes the shortest way by default, even outdoors', () => {
  const route = findRoute(MAP, 'gate', 'opd')
  assert.deepEqual(route.path, ['gate', 'opd'])
  assert.equal(route.metres, 20)
  assert.equal(route.outdoorMetres, 20)
})

test('warm route stays indoors when an indoor way exists', () => {
  const route = findRoute(MAP, 'gate', 'opd', { warm: true })
  assert.deepEqual(route.path, ['gate', 'hallA', 'hallB', 'opd'])
  assert.equal(route.metres, 40)
  assert.equal(route.outdoorMetres, 0)
})

test('warm route still goes outdoors when that is the only way', () => {
  const closed = new Set([linkKey('hallA', 'hallB')])
  const route = findRoute(MAP, 'gate', 'opd', { warm: true, closed })
  assert.deepEqual(route.path, ['gate', 'opd'])
})

test('step-free route uses the lift and never the stairs', () => {
  const route = findRoute(MAP, 'gate', 'ward', { stepFree: true })
  assert.ok(usesType(MAP, route.path, 'lift'))
  assert.ok(!usesType(MAP, route.path, 'stairs'))
})

test('returns null when a blocked lift leaves no step-free way', () => {
  const closed = new Set([linkKey('liftTop', 'hallB')])
  assert.equal(findRoute(MAP, 'gate', 'ward', { stepFree: true, closed }), null)
})

test('start equal to destination is a zero-length route', () => {
  const route = findRoute(MAP, 'gate', 'gate')
  assert.deepEqual(route.path, ['gate'])
  assert.equal(route.metres, 0)
})

test('throws on a place that is not on the map', () => {
  assert.throws(() => findRoute(MAP, 'gate', 'nowhere'), /nowhere/)
})

const rooms = BUILDING.places.filter((p) => p.number)

test('the hospital has at least 400 numbered rooms, and no number twice', () => {
  assert.ok(rooms.length >= 400, `${rooms.length} rooms`)
  assert.equal(new Set(rooms.map((p) => p.number)).size, rooms.length)
})

test('finds places by room number, English, Hinglish and Hindi', () => {
  const top = (query) => searchPlaces(query, BUILDING.places)[0]?.id
  assert.equal(top('A021'), 'reception')
  assert.equal(top('a 021'), 'reception')
  assert.equal(top('B-105'), 'b105')
  assert.equal(top('blood bank'), 'blood-bank')
  assert.equal(top('khoon kahan milega'), 'blood-bank')
  assert.equal(top('खून चाहिए'), 'blood-bank')
  assert.equal(top('kambal chahiye'), 'blanket-counter')
  assert.equal(top('raat ko sone ki jagah'), 'rain-basera')
})

test('of many toilets the nearest one comes first', () => {
  const metresTo = distancesFrom(BUILDING, { from: 'blood-bank', stepFree: false, closed: new Set() })
  const [first, second] = searchPlaces('toilet', BUILDING.places, metresTo)
  assert.equal(`${first.block}${first.floor}`, 'B1')
  assert.ok(metresTo(first.id) <= metresTo(second.id))
})

test('search returns nothing for empty or unrelated text', () => {
  assert.deepEqual(searchPlaces('  ', BUILDING.places), [])
  assert.deepEqual(searchPlaces('pizza', BUILDING.places), [])
})

test('a name or its beginning is told apart from a sentence', () => {
  const bloodBank = BUILDING.places.find((p) => p.id === 'blood-bank')
  assert.ok(isNameOf('Blood B', bloodBank))
  assert.ok(!isNameOf('reception se blood bank jana hai', bloodBank))
})

test('every place has a unique id and every link joins two real places', () => {
  const ids = new Set(BUILDING.places.map((p) => p.id))
  assert.equal(ids.size, BUILDING.places.length)
  for (const { a, b } of BUILDING.links) {
    assert.ok(ids.has(a) && ids.has(b), `${a} - ${b}`)
  }
})

test('every place is reachable step-free, and warm never means more cold', () => {
  for (const { id } of BUILDING.places) {
    assert.ok(findRoute(BUILDING, 'main-gate', id, { stepFree: true }), `${id} step-free`)
    const normal = findRoute(BUILDING, 'main-gate', id)
    const warm = findRoute(BUILDING, 'main-gate', id, { warm: true })
    assert.ok(warm.outdoorMetres <= normal.outdoorMetres, `${id} warm`)
  }
})

test('with any one lift closed, every room still has a step-free way that avoids it', () => {
  BUILDING.shafts.filter((s) => s.type === 'lift').forEach(({ id }) => {
    const reached = distancesFrom(BUILDING, { from: 'main-gate', stepFree: true, closed: new Set([id]) })
    rooms.forEach((room) => assert.ok(Number.isFinite(reached(room.id)), `${room.id} without ${id}`))
  })
})

const TRIP = { from: 'reception', to: 'maternity', warm: false, stepFree: false, closed: new Set(), lang: 'en' }

test('a closed lift gives another way and says what was avoided', () => {
  assert.ok(closuresOn(BUILDING, makePlan(BUILDING, TRIP).path).includes('lift-a1'))
  const plan = makePlan(BUILDING, { ...TRIP, closed: new Set(['lift-a1']) })
  assert.deepEqual(plan.avoided, ['lift-a1'])
  assert.ok(plan.extraMetres > 0)
  assert.ok(!closuresOn(BUILDING, plan.path).includes('lift-a1'))
})

test('a closed lift elsewhere changes nothing', () => {
  const plan = makePlan(BUILDING, { ...TRIP, closed: new Set(['lift-c2']) })
  assert.deepEqual(plan.path, makePlan(BUILDING, TRIP).path)
  assert.deepEqual(plan.avoided, [])
})

test('a room behind a closed corridor has no way, and the plan says what is closed', () => {
  const [key] = closuresOn(BUILDING, makePlan(BUILDING, TRIP).path).slice(-1)
  const plan = makePlan(BUILDING, { ...TRIP, closed: new Set([key]) })
  assert.equal(plan.ways, null)
  assert.deepEqual(plan.avoided, [key])
  assert.match(closureName(key).name, /Maternity Ward/)
})

test('the person is where the walk to the current step begins', () => {
  const plan = makePlan(BUILDING, TRIP)
  assert.equal(plan.path[nodeBeforeStep(plan, 0)], 'reception')
  assert.equal(plan.path[nodeBeforeStep(plan, 2)], 'a0:-5')
  assert.equal(plan.path[nodeBeforeStep(plan, plan.steps.length - 1)], 'maternity')
})

const read = (text, onRoute = []) => readMessage(text, {
  places: BUILDING.places, shafts: BUILDING.shafts, onRoute, metresTo: () => 0,
})

test('without internet, a trip with start and destination is understood', () => {
  const trip = read('reception se blood bank')
  assert.deepEqual([trip.from, trip.to], ['reception', 'blood-bank'])
  const english = read('from A021 to canteen')
  assert.deepEqual([english.from, english.to], ['reception', 'canteen'])
})

test('without internet, a closed lift is understood by name or from the way', () => {
  const onRoute = ['a0:-5|reception', 'lift-a1']
  assert.deepEqual(read('lift band hai', onRoute).closed, ['lift-a1'])
  assert.deepEqual(read('लिफ्ट बंद है', onRoute).closed, ['lift-a1'])
  assert.deepEqual(read('lift B2 kharab hai').closed, ['lift-b2'])
  assert.deepEqual(read('aage rasta band hai', onRoute).closed, ['a0:-5|reception'])
  assert.deepEqual(read('lift a1 chalu ho gayi').opened, ['lift-a1'])
})

test('without internet, one clear word of a name is enough', () => {
  const trip = read('reception se maternity jana hai')
  assert.deepEqual([trip.from, trip.to], ['reception', 'maternity'])
})

test('without internet, the start is never taken for the destination', () => {
  const trip = read('reception se pizza hut jana hai')
  assert.deepEqual([trip.from, trip.to], ['reception', null])
  assert.equal(read('bukhar se pareshan hu').to, 'medicine-ward')
})

test('without internet, a closed lift that is not on the way has to be picked from the list', () => {
  assert.ok(read('lift band hai').isUnclear)
  assert.ok(!read('lift b2 band hai').isUnclear)
})

test('words of a name only count when nothing matches better', () => {
  const found = searchPlaces('blood bank', BUILDING.places)
  assert.equal(found[0].id, 'blood-bank')
  assert.ok(found.every((p) => !['burn-ward', 'child-ward'].includes(p.id)))
})
