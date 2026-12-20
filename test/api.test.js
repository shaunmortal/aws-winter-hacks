import test from 'node:test'
import assert from 'node:assert/strict'
import { gunzipSync } from 'node:zlib'
import { createApp } from '../api/app.js'
import { BUILDING } from '../public/building.js'
import { claudeRequest, readClaude } from '../api/claude.js'
import {
  bedrockRequest, checkAnswer, describeQuestion, readBedrock, SYSTEM_PROMPT, withBackup,
} from '../api/understand.js'

const fakeAws = (overrides = {}) => ({
  understand: async () => ({ to: 'blood-bank', reply: 'ok' }),
  transcribe: async () => 'खून चाहिए',
  speak: async () => 'bXAz',
  saveReport: async () => {},
  removeReport: async () => {},
  listReports: async () => [{ id: 'lift-a1', at: 1 }],
  saveTrial: async () => {},
  listTrials: async () => [],
  ...overrides,
})

const call = async (method, path, body, aws = fakeAws()) => {
  const response = await createApp(aws)({
    rawPath: path,
    requestContext: { http: { method } },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
  const isJson = response.headers['content-type'].startsWith('application/json')
  return { status: response.statusCode, body: isJson ? JSON.parse(response.body) : response.body }
}

const ANSWER = { from: '', to: '', stairs: 'keep', way: 'keep', closed: [], opened: [], reply: 'x' }

test('ask returns the place the model picked', async () => {
  const { status, body } = await call('POST', '/api/ask', { text: 'khoon chahiye', lang: 'hi' })
  assert.equal(status, 200)
  assert.equal(body.data.to, 'blood-bank')
})

test('the model gets the trip and only real things that can be closed', async () => {
  const seen = []
  const aws = fakeAws({ understand: async (question) => { seen.push(question) } })
  const body = { text: 'lift band hai', lang: 'hi', from: 'reception', to: 'icu', onRoute: ['lift-a1', 'x'] }
  await call('POST', '/api/ask', body, aws)
  const [{ from, to, onRoute, closed }] = seen
  assert.deepEqual([from.id, to.id, onRoute, closed], ['reception', 'icu', ['lift-a1'], ['lift-a1']])
})

test('places and lifts the model invented never reach the visitor', () => {
  const answer = checkAnswer({ ...ANSWER, from: 'a0:5', to: 'room-999', closed: ['lift-z9'] })
  assert.deepEqual([answer.from, answer.to, answer.closed], [null, null, []])
  assert.equal(checkAnswer({ ...ANSWER, to: 'b105' }).to, 'b105')
  assert.equal(checkAnswer(undefined).to, null)
})

test('"the way ahead" becomes the next stretch of the route, or nothing without a route', () => {
  const answer = { ...ANSWER, closed: ['ahead'] }
  assert.deepEqual(checkAnswer(answer, { onRoute: ['a0:-5|reception', 'lift-a1'] }).closed, ['a0:-5|reception'])
  assert.deepEqual(checkAnswer(answer).closed, [])
})

test('a lift as start or destination is the one on the floor of the visitor', () => {
  const from = { id: 'icu', floor: 2 }
  assert.equal(checkAnswer({ ...ANSWER, to: 'lift-a2' }, { from }).to, 'a2:25')
  assert.equal(checkAnswer({ ...ANSWER, to: 'lift-a2' }).to, 'a0:25')
})

test('the model is told what is near, without closed lifts, and how far it is', () => {
  const question = {
    task: 'ask', text: 'toilet', lang: 'hi', closed: ['lift-a1'],
    from: { id: 'reception', name: 'Reception', floor: 0 }, to: { id: 'icu', name: 'ICU' },
  }
  const text = describeQuestion(question)
  assert.match(text, /Toilets, nearest first: a001 \(60 m, 2 min\)/)
  assert.match(text, /Lifts, nearest first: lift-a1 \(5 m/)
  assert.match(text, /Reported closed: lift-a1/)
  assert.match(text, /Shortest way to there: \d+ m/)
})

test('the model knows rooms, lifts and stairs, but no corridor points', () => {
  assert.match(SYSTEM_PROMPT, /^reception: Reception \(A021/m)
  assert.match(SYSTEM_PROMPT, /lift-b2 \(Lift B2\)/)
  assert.ok(!SYSTEM_PROMPT.includes('a0:5'))
})

test('Bedrock and Claude get the same question and give the same answer', () => {
  const question = { task: 'ask', text: 'lift band hai', lang: 'hi', onRoute: ['lift-a1'] }
  const input = { ...ANSWER, closed: ['lift-a1'], stairs: 'avoid' }
  const [fromBedrock] = bedrockRequest(question, 'm').messages[0].content
  const [fromClaude] = claudeRequest(question).messages[0].content
  assert.equal(fromBedrock.text, fromClaude.text)
  const bedrock = readBedrock({ output: { message: { content: [{ toolUse: { input } }] } } }, question)
  const claude = readClaude({
    stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(input) }],
  }, question)
  assert.deepEqual(bedrock, claude)
  assert.deepEqual([claude.closed, claude.stepFree], [['lift-a1'], true])
})

test('the backup answers only when the first one fails', async () => {
  const fails = async () => { throw new Error('Operation not allowed') }
  const says = (reply) => async () => ({ reply })
  assert.deepEqual(await withBackup(says('bedrock'), fails)({}), { reply: 'bedrock' })
  assert.deepEqual(await withBackup(fails, says('claude'))({}), { reply: 'claude' })
  await assert.rejects(withBackup(fails, async () => null)({}), /Operation not allowed/)
})

test('an answer that Claude refused or did not finish is an error', () => {
  assert.throws(() => readClaude({ stop_reason: 'refusal', content: [] }, {}), /refusal/)
  assert.throws(() => readClaude({ stop_reason: 'max_tokens', content: [] }, {}), /max_tokens/)
})

test('rejects broken, empty and oversized input', async () => {
  assert.equal((await call('POST', '/api/ask', '{oops')).status, 400)
  assert.equal((await call('POST', '/api/ask', { text: '  ' })).status, 400)
  assert.equal((await call('POST', '/api/ask', { text: 'a'.repeat(501) })).status, 400)
  assert.equal((await call('POST', '/api/photo', { image: 'not base64!', task: 'slip' })).status, 400)
})

test('a lift, stairs or a corridor can be reported closed and open again', async () => {
  const calls = []
  const aws = fakeAws({
    saveReport: async (id) => { calls.push(`closed ${id}`) },
    removeReport: async (id) => { calls.push(`open ${id}`) },
  })
  const report = async (id, isClosed) => (await call('POST', '/api/reports', { id, isClosed }, aws)).status
  assert.equal(await report('lift-a1', true), 200)
  assert.equal(await report('a0:-5|reception', true), 200)
  assert.equal(await report('lift-a1', false), 200)
  assert.equal(await report('a0:5|icu', true), 400)
  assert.equal(await report('lift-a1', 'yes'), 400)
  assert.deepEqual(calls, ['closed lift-a1', 'closed a0:-5|reception', 'open lift-a1'])
})

test('everybody gets the list of what is closed', async () => {
  const { body } = await call('GET', '/api/reports')
  assert.deepEqual(body.data.closed, [{ id: 'lift-a1', at: 1 }])
})

test('the phone is told whether speech can be sent to Transcribe', async () => {
  const listen = { audio: 'AAAA', lang: 'hi' }
  const without = fakeAws({ transcribe: undefined })
  assert.equal((await call('GET', '/api/reports')).body.data.canTranscribe, true)
  assert.equal((await call('GET', '/api/reports', undefined, without)).body.data.canTranscribe, false)
  assert.equal((await call('POST', '/api/listen', listen)).body.data.text, 'खून चाहिए')
  assert.equal((await call('POST', '/api/listen', listen, without)).status, 400)
})

test('an AWS failure gives a plain error without internal details', async () => {
  const aws = fakeAws({ understand: async () => { throw new Error('secret arn:aws:iam') } })
  const { status, body } = await call('POST', '/api/ask', { text: 'A021' }, aws)
  assert.equal(status, 502)
  assert.ok(!JSON.stringify(body).includes('arn:aws'))
})

test('serves app files and nothing outside the public folder', async () => {
  assert.equal((await call('GET', '/route.js')).status, 200)
  assert.equal((await call('GET', '/../package.json')).status, 404)
  assert.equal((await call('GET', '/%2e%2e/package.json')).status, 404)
  assert.equal((await call('GET', '/missing.js')).status, 404)
})

test('sends files compressed to browsers that accept it', async () => {
  const response = await createApp(fakeAws())({
    rawPath: '/route.js',
    requestContext: { http: { method: 'GET' } },
    headers: { 'accept-encoding': 'gzip, br' },
  })
  assert.equal(response.headers['content-encoding'], 'gzip')
  assert.match(gunzipSync(Buffer.from(response.body, 'base64')).toString(), /findRoute/)
})

test('a trial is saved only when it is complete', async () => {
  const saved = []
  const aws = fakeAws({ saveTrial: async (trial) => { saved.push(trial) } })
  const walk = { seconds: 80, metres: 200, isFound: true }
  const trial = {
    id: '3f0c5f0e-8f5b-4b0e-9b1a-2f6d1c7a9e11', lang: 'hi', device: 'keys', lost: '5to15',
    walks: [{ ...walk, mode: 'signs', to: 'cancer-opd' }, { ...walk, mode: 'app', to: 'burn-ward' }],
  }
  assert.equal((await call('POST', '/api/trials', trial, aws)).status, 200)
  assert.equal((await call('POST', '/api/trials', { ...trial, walks: [] }, aws)).status, 400)
  assert.deepEqual(saved, [trial])
})

test('a repeated place cannot make the question to the AI long, and a repeated start is no news', async () => {
  const asked = []
  const aws = fakeAws({ understand: async (question) => { asked.push(question); return {} } })
  await call('POST', '/api/ask', { text: 'hello', onRoute: Array(5000).fill('lift-a1') }, aws)
  assert.deepEqual(asked[0].onRoute, ['lift-a1'])
  const from = BUILDING.places.find((p) => p.id === 'reception')
  assert.equal(checkAnswer({ ...ANSWER, from: 'reception' }, { from, task: 'ask' }).from, null)
  assert.equal(checkAnswer({ ...ANSWER, from: 'reception' }, { from, task: 'from' }).from, 'reception')
})
