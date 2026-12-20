import test from 'node:test'
import assert from 'node:assert/strict'
import { gunzipSync } from 'node:zlib'
import { createApp } from '../api/app.js'
import { buildRequest, readAnswer } from '../api/understand.js'

const fakeAws = (overrides = {}) => ({
  understand: async () => ({ placeId: 'blood-bank', reply: 'ok' }),
  transcribe: async () => 'खून चाहिए',
  speak: async () => 'bXAz',
  saveReport: async () => {},
  listReports: async () => ['a-hall|b-hall'],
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

const modelAnswer = (input) =>
  ({ output: { message: { content: [{ toolUse: { name: 'show_route', input } }] } } })

test('ask returns the place the model picked', async () => {
  const { status, body } = await call('POST', '/api/ask', { text: 'khoon chahiye', lang: 'hi' })
  assert.equal(status, 200)
  assert.equal(body.data.placeId, 'blood-bank')
})

test('a place the model invented never reaches the visitor', () => {
  assert.equal(readAnswer(modelAnswer({ placeId: 'room-999', reply: 'x' })).placeId, null)
  assert.equal(readAnswer(modelAnswer({ placeId: 'unknown', reply: 'x' })).placeId, null)
  assert.equal(readAnswer(modelAnswer({ placeId: 'g07', reply: 'x' })).placeId, 'g07')
})

test('the model is offered real rooms only, never corridor junctions', () => {
  const request = buildRequest({ task: 'ask', text: 'x', lang: 'hi', modelId: 'm' })
  const { placeId } = request.toolConfig.tools[0].toolSpec.inputSchema.json.properties
  assert.ok(placeId.enum.includes('g07'))
  assert.ok(!placeId.enum.includes('a-hall'))
})

test('rejects broken, empty and oversized input', async () => {
  assert.equal((await call('POST', '/api/ask', '{oops')).status, 400)
  assert.equal((await call('POST', '/api/ask', { text: '  ' })).status, 400)
  assert.equal((await call('POST', '/api/ask', { text: 'a'.repeat(501) })).status, 400)
  assert.equal((await call('POST', '/api/photo', { image: 'not base64!', task: 'slip' })).status, 400)
})

test('only real links can be reported as blocked', async () => {
  const saved = []
  const aws = fakeAws({ saveReport: async (link) => { saved.push(link) } })
  assert.equal((await call('POST', '/api/reports', { a: 'b-hall', b: 'a-hall' }, aws)).status, 200)
  assert.equal((await call('POST', '/api/reports', { a: 'a-hall', b: 'icu' }, aws)).status, 400)
  assert.deepEqual(saved, ['a-hall|b-hall'])
})

test('an AWS failure gives a plain error without internal details', async () => {
  const aws = fakeAws({ understand: async () => { throw new Error('secret arn:aws:iam') } })
  const { status, body } = await call('POST', '/api/ask', { text: 'G07' }, aws)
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
