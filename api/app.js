import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { BUILDING } from '../public/building.js'
import { linkKey } from '../public/route.js'
import { readTrial, summarize } from './trials.js'

// On AWS the few bundled files of `npm run build`, else the sources.
const PUBLIC_DIR = fileURLToPath(new URL(`../${process.env.SITE_DIR ?? 'public'}`, import.meta.url))
const MAX_TEXT_LENGTH = 500
const MAX_SPOKEN_LENGTH = 200 // the longest sentence of the app has 80
const SAFE_HEADERS = { 'x-content-type-options': 'nosniff', 'x-frame-options': 'SAMEORIGIN', 'referrer-policy': 'same-origin' }
const MAX_IMAGE_BASE64 = 4_000_000
const MAX_AUDIO_BASE64 = 1_000_000
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
}

const placeById = new Map(BUILDING.places.map((p) => [p.id, p]))
// Everything that can be closed: lifts, stairs and single stretches of corridor.
const closable = new Set(BUILDING.links.map((l) => l.shaft ?? linkKey(l.a, l.b)))

class BadRequest extends Error {}

const json = (statusCode, body) => ({
  statusCode,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  body: JSON.stringify(body),
})
const ok = (data) => json(200, { success: true, data, error: null })
const fail = (statusCode, error) => json(statusCode, { success: false, data: null, error })

const parseBody = (event) => {
  const raw = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString() : event.body
  try {
    const body = JSON.parse(raw)
    if (body && typeof body === 'object') return body
  } catch {
    // falls through to the same answer as a non-object body
  }
  throw new BadRequest('Body must be a JSON object')
}

const requireText = (value, field) => {
  if (typeof value !== 'string' || !value.trim() || value.length > MAX_TEXT_LENGTH) {
    throw new BadRequest(`${field} must be 1 to ${MAX_TEXT_LENGTH} characters`)
  }
  return value.trim()
}

const requireBase64 = (value, field, maxLength) => {
  const valid = typeof value === 'string' && value.length <= maxLength &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(value)
  if (!valid) throw new BadRequest(`${field} must be base64, at most ${maxLength} characters`)
  return Buffer.from(value, 'base64')
}

const language = ({ lang }) => (lang === 'en' ? 'en' : 'hi')

const createRoutes = (aws) => ({
  'POST /api/ask': async (body) => aws.understand({
    task: body.task === 'from' ? 'from' : 'ask',
    text: requireText(body.text, 'text'),
    lang: language(body),
    from: placeById.get(body.from),
    to: placeById.get(body.to),
    stepFree: body.stepFree === true,
    onRoute: Array.isArray(body.onRoute) ? [...new Set(body.onRoute)].filter((id) => closable.has(id)) : [],
    closed: (await aws.listReports()).map(({ id }) => id),
  }),
  'POST /api/photo': async (body) => aws.understand({
    task: body.task === 'sign' ? 'sign' : 'slip',
    image: requireBase64(body.image, 'image', MAX_IMAGE_BASE64),
    lang: language(body),
  }),
  'POST /api/listen': async (body) => {
    if (!aws.transcribe) throw new BadRequest('Speech is not read here')
    const pcm = requireBase64(body.audio, 'audio', MAX_AUDIO_BASE64)
    return { text: await aws.transcribe({ pcm, lang: language(body) }) }
  },
  'POST /api/speak': async (body) => ({
    mp3: await aws.speak({ text: requireText(body.text, 'text').slice(0, MAX_SPOKEN_LENGTH), lang: language(body) }),
  }),
  'GET /api/reports': async () => ({
    closed: await aws.listReports(), canTranscribe: Boolean(aws.transcribe),
  }),
  // ponytail: anyone can report and reports expire by themselves, add staff login for real use
  'POST /api/reports': async ({ id, isClosed }) => {
    if (!closable.has(id)) throw new BadRequest('No such lift, stairs or way on the map')
    if (typeof isClosed !== 'boolean') throw new BadRequest('isClosed must be true or false')
    await (isClosed ? aws.saveReport(id) : aws.removeReport(id))
    return { closed: await aws.listReports() }
  },
  'GET /api/trials': async () => summarize(await aws.listTrials()),
  'POST /api/trials': async (body) => {
    const trial = readTrial(body)
    if (!trial) throw new BadRequest('This is not a complete trial')
    await aws.saveTrial(trial)
    return summarize(await aws.listTrials())
  },
})

// Files on AWS never change while the function runs, so each one is read and packed only once.
const readyFiles = new Map()
const serveFile = async (path, acceptsGzip) => {
  const key = `${path} ${acceptsGzip}`
  if (readyFiles.has(key)) return readyFiles.get(key)
  const response = await loadFile(path, acceptsGzip)
  if (process.env.SITE_DIR && response.statusCode === 200) readyFiles.set(key, response)
  return response
}

const loadFile = async (path, acceptsGzip) => {
  const file = resolve(PUBLIC_DIR, `.${path === '/' ? '/index.html' : path}`)
  const type = CONTENT_TYPES[extname(file)]
  if (!type || !file.startsWith(PUBLIC_DIR + sep)) return fail(404, 'Not found')
  try {
    const body = await readFile(file)
    const headers = { 'content-type': type, 'cache-control': 'public, max-age=60', vary: 'accept-encoding', ...SAFE_HEADERS }
    if (type.startsWith('font/')) return { statusCode: 200, headers, isBase64Encoded: true, body: body.toString('base64') } // is packed already
    if (!acceptsGzip) return { statusCode: 200, headers, body: body.toString() }
    return {
      statusCode: 200,
      headers: { ...headers, 'content-encoding': 'gzip' },
      isBase64Encoded: true,
      body: gzipSync(body).toString('base64'),
    }
  } catch (error) {
    if (error.code === 'ENOENT') return fail(404, 'Not found')
    throw error
  }
}

/** Builds the Lambda handler. `aws` holds the AWS calls, so tests can pass fakes. */
export const createApp = (aws) => {
  const routes = createRoutes(aws)
  return async (event) => {
    const { method } = event.requestContext.http
    const route = `${method} ${event.rawPath}`
    try {
      if (Object.hasOwn(routes, route)) {
        return ok(await routes[route](method === 'POST' ? parseBody(event) : {}))
      }
      if (method !== 'GET') return fail(404, 'Not found')
      return await serveFile(event.rawPath, /\bgzip\b/.test(event.headers?.['accept-encoding']))
    } catch (error) {
      if (error instanceof BadRequest) return fail(400, error.message)
      console.error(route, error)
      return fail(502, 'Service is busy, please try again')
    }
  }
}
