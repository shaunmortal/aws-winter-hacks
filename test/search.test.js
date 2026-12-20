import test from 'node:test'
import assert from 'node:assert/strict'
import { BUILDING } from '../public/building.js'
import { distancesFrom } from '../public/plan.js'
import { readMessage } from '../public/message.js'
import { namedPlace, searchPlaces, surePlace } from '../public/search.js'

const metresTo = distancesFrom(BUILDING, { from: 'main-gate', stepFree: false, closed: new Set() })
const search = (text) => searchPlaces(text, BUILDING.places, metresTo)
const top = (text) => search(text)[0]?.id

const expectTop = (pairs) => Object.entries(pairs).forEach(([text, id]) => assert.equal(top(text), id, text))

test('finds places by name, need and language', () => expectTop({
  'blood bank': 'blood-bank', 'khoon kahan milega': 'blood-bank', 'खून चाहिए': 'blood-bank',
  'kambal chahiye': 'blanket-counter', 'raat ko sone ki jagah': 'rain-basera', 'dawai': 'pharmacy',
  'medicine': 'pharmacy', 'bachcha ward': 'child-ward', 'heart': 'heart-opd', 'khoon ki jaanch': 'lab',
  'aankh ka doctor': 'eye-opd', 'eye doctor': 'eye-opd', 'शिकायत': 'superintendent', 'bill': 'billing',
}))

test('a doctor, or a pain without a department, leads to the General OPD', () => expectTop({
  'doctor': 'general-opd', 'general opd': 'general-opd', 'pet dard': 'general-opd',
  'sir dard ho raha hai': 'general-opd', 'bukhar': 'general-opd', 'बुखार': 'general-opd', 'डॉक्टर': 'general-opd',
}))

test('wrong and other spellings are understood', () => expectTop({
  'docter': 'general-opd', 'blod bank': 'blood-bank', 'khun': 'blood-bank', 'farmacy': 'pharmacy',
  'pharmcy': 'pharmacy', 'davai': 'pharmacy', 'recption': 'reception', 'emergncy': 'emergency',
  'xray': 'xray', 'exray': 'xray', 'x-ray': 'xray', 'ankh': 'eye-opd', 'आँख': 'eye-opd', 'ultrasond': 'ultrasound',
  'reprot': 'lab',
  'catholic': undefined, 'pizza': undefined,
}))

test('half a word is enough while typing', () => expectTop({
  'blo': 'blood-bank', 'bloo': 'blood-bank', 'kho': 'blood-bank', 'recep': 'reception', 'mater': 'maternity', 'ultra': 'ultrasound', 'ब्लड': 'blood-bank',
}))

test('room numbers work with and without the block', () => {
  expectTop({ 'A021': 'reception', 'a 021': 'reception', 'B-105': 'b105', 'room a021': 'reception' })
  assert.deepEqual(search('105').map((p) => p.number).toSorted(), ['A105', 'B105', 'C105'])
  assert.ok(search('kamra 021').some((p) => p.id === 'reception'))
  assert.ok(search('A02').every((p) => p.number.startsWith('A02')))
})

test('lifts, stairs and toilets come nearest first', () => {
  assert.equal(search('lift')[0].name, 'Lift A1')
  assert.equal(new Set(search('lift').map((p) => p.name)).size, 6)
  assert.deepEqual(search('lift a1').filter((p) => p.name === 'Lift A1').map((p) => p.floor), [0])
  assert.equal(top('stairs b2'), 'b0:-35')
  assert.equal(search('सीढ़ी')[0].name, 'Stairs A1')
  const toilets = search('toilat')
  assert.match(toilets[0].name, /^Toilet A0/)
  assert.ok(metresTo(toilets[0].id) <= metresTo(toilets[1].id))
})

test('rooms of the same kind next to each other show up once', () => {
  const groups = search('doctor').filter((p) => p.group).map((p) => `${p.block}${p.floor}${p.group}`)
  assert.equal(new Set(groups).size, groups.length)
})

test('nothing is found for empty text', () => assert.deepEqual(search('  '), []))

test('only a real name or number opens at once, everything else is for the AI', () => {
  const named = (text) => namedPlace(text, BUILDING.places, metresTo)?.id ?? null
  assert.deepEqual(['Blood Bank', 'a-021', 'icu', 'दवाई'].map(named), ['blood-bank', 'reception', 'icu', 'pharmacy'])
  assert.deepEqual(['b', 'docter', 'lift band hai', 'icu kidhar h'].map(named), [null, null, null, null])
})

const read = (text, onRoute = []) => readMessage(text, {
  places: BUILDING.places, shafts: BUILDING.shafts, onRoute, metresTo,
})

test('without internet, a trip with start and destination is understood', () => {
  const ends = (text) => [read(text).from, read(text).to]
  assert.deepEqual(ends('reception se blood bank'), ['reception', 'blood-bank'])
  assert.deepEqual(ends('from A021 to canteen'), ['reception', 'canteen'])
  assert.deepEqual(ends('reception se maternity jana hai'), ['reception', 'maternity'])
  assert.deepEqual(ends('reception se pizza hut jana hai'), ['reception', null])
  assert.deepEqual(ends('bukhar se pareshan hu'), [null, 'general-opd'])
})

test('without internet, a closed lift is understood by name or from the way', () => {
  const onRoute = ['a0:-5|reception', 'lift-a1']
  assert.deepEqual(read('lift band hai', onRoute).closed, ['lift-a1'])
  assert.deepEqual(read('लिफ्ट बंद है', onRoute).closed, ['lift-a1'])
  assert.deepEqual(read('lift B2 kharab hai').closed, ['lift-b2'])
  assert.deepEqual(read('aage rasta band hai', onRoute).closed, ['a0:-5|reception'])
  assert.deepEqual(read('lift a1 chalu ho gayi').opened, ['lift-a1'])
  assert.deepEqual(read('s\u0940\u095D\u0940 A1 बंद'.replace('s', 'स')).closed, ['stairs-a1']) // ढ़ as one letter
})

test('a whole word beats the beginning of another one', () => {
  assert.equal(top('lab'), 'lab')
  assert.equal(top('labour'), 'labour-room')
})

test('what could be life-threatening leads to Emergency, also without internet', () => {
  for (const text of ['papa ko seene mein bahut dard hai', 'chest pain', 'heart attack', 'saans nahi aa rahi',
    'behosh ho gaye', 'सीने में दर्द', 'सांस नहीं आ रही']) assert.equal(read(text).to, 'emergency', text)
  assert.equal(read('pet dard').to, 'general-opd')
  assert.equal(read('heart').to, 'heart-opd')
})

test('without internet, the warm way can be asked for', () => {
  assert.equal(read('mujhe thand se bachna hai').warm, true)
  assert.equal(read('garam paani').to, 'hot-water')
})

test('a question about a lift is never taken as a report', () => {
  ;['Is lift A1 working?', 'lift a1 band hai kya', 'क्या लिफ्ट A1 बंद है', 'lift band hai?'].forEach((text) => {
    const { closed, opened, isUnclear } = read(text, ['lift-a1'])
    assert.deepEqual([closed, opened, isUnclear], [[], [], true], text)
  })
})

test('a closed lift that is not on the way has to be picked from the list', () => {
  assert.ok(read('lift band hai').isUnclear)
  assert.ok(!read('lift b2 band hai').isUnclear)
})

test('without internet, nobody is sent somewhere because of one word in a long sentence', () => {
  const unsure = [
    'meri chachi ke ghar se log aaye hain unko milna hai', 'the security guard told us to go to the other side with this paper',
    'hamare gaon ka doctor bola tha ki yahan bade doctor se milkar ilaj karwana padega',
  ]
  unsure.forEach((text) => assert.equal(read(text).to, null, text))
  assert.ok(search(unsure[2]).length > 0) // still offered in the list to pick from
})

test('without internet, an emergency is recognised by its words', () => {
  const urgent = [
    'saanp ne kaat liya', 'snake bite', 'सांप ने काट लिया', 'accident ho gaya hai', 'एक्सीडेंट हो गया', 'khoon band nahi ho raha',
    'heavy bleeding', 'खून नहीं रुक रहा', 'zeher kha liya', 'he drank poison', 'जहर खा लिया', 'mirgi ka daura pada hai',
    'she is having a seizure', 'bijli ka current lag gaya', 'muh tedha ho gaya', 'मुंह टेढ़ा हो गया', 'bolne me dikkat achanak',
  ]
  urgent.forEach((text) => assert.equal(read(text).to, 'emergency', text))
  const calm = ['khoon ki jaanch', 'खून की जांच', 'report band', 'bleeding time test', 'bijli ka bill']
  calm.forEach((text) => assert.notEqual(read(text).to, 'emergency', text))
})

test('harmless questions with a word of an emergency in them are not one', () => {
  ['khoon ki jaanch kahan hoti hai bahar ya andar', 'bijli ka bill counter kahan hai kitna time lagega',
    'saans ki jaanch kahan hai mujhe pata nahi', 'खून की जांच बहुत दूर है क्या']
    .forEach((text) => assert.notEqual(read(text).to, 'emergency', text))
  ;['not able to breathe', 'unable to breathe properly', 'difficulty in breathing', 'bijli ka jhatka laga',
    'current lag gaya', 'khoon bahut nikal raha hai', 'खून बह रहा है', 'saans lene mein bahut takleef hai']
    .forEach((text) => assert.equal(read(text).to, 'emergency', text))
})

test('one or two letters are no reason to send somebody to a room, short names are', () => {
  ['a', 'b', 'ha', 'a0'].forEach((text) => assert.equal(surePlace(text, BUILDING.places), null, text))
  ;['bp', 'tb', 'eye', 'ent', 'lab', 'ccu'].forEach((text) => assert.ok(surePlace(text, BUILDING.places), text))
})

test('a long message of repeated words is read quickly', () => {
  const start = performance.now()
  searchPlaces('a '.repeat(250), BUILDING.places)
  assert.ok(performance.now() - start < 100)
})

test('the short forms that doctors write on a slip are known', () => {
  expectTop({ USG: 'ultrasound', CBC: 'lab', 'LFT KFT': 'lab', TMT: 'heart-opd', '2D echo': 'heart-opd', HRCT: 'xray' })
})

test('a lift is meant by its short name, and "where" is no poison', () => {
  assert.deepEqual(['a1', 'b2'].map((text) => search(text)[0].shaft), ['lift-a1', 'lift-b2'])
  expectTop({ 'A 21': 'reception', 'sar phat gaya': 'emergency' })
  assert.notEqual(top('jahan toilet ho'), 'emergency')
  assert.equal(read('dil ka daura pada hai').to, 'emergency')
  assert.equal(read('mirgi ka daura pada hai').to, 'emergency')
  assert.notEqual(read('mirgi ka doctor kahan hai').to, 'emergency')
})
