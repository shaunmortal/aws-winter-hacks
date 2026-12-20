// Local version without AWS: npm run dev. Claude answers with the key from .env, reports are kept
// in memory. Speech in and out is left to the browser.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { parseEnv } from 'node:util'
import { createApp } from '../api/app.js'
import { askClaude } from '../api/claude.js'

const PORT = Number(process.env.PORT ?? 4173)
const ENV_FILE = new URL('../.env', import.meta.url)
const reports = new Map()
const trials = new Map()
const noAws = async () => { throw new Error('AWS is not connected in the local version') }

// Read for every question, so a new key works without a restart.
const understand = async (question) => {
  const { ANTHROPIC_API_KEY: key } = parseEnv(await readFile(ENV_FILE, 'utf8'))
  if (!key) throw new Error('ANTHROPIC_API_KEY is empty in .env')
  return askClaude(question, key)
}

const handle = createApp({
  understand,
  speak: noAws,
  saveReport: async (id) => { reports.set(id, Date.now()) },
  removeReport: async (id) => { reports.delete(id) },
  listReports: async () => [...reports].map(([id, at]) => ({ id, at })),
  saveTrial: async (trial) => { trials.set(trial.id, trial) },
  listTrials: async () => [...trials.values()],
})

createServer(async (request, response) => {
  const chunks = await Array.fromAsync(request)
  const { statusCode, headers, body, isBase64Encoded } = await handle({
    headers: request.headers,
    rawPath: new URL(request.url, 'http://localhost').pathname,
    requestContext: { http: { method: request.method } },
    body: Buffer.concat(chunks).toString(),
  })
  response.writeHead(statusCode, headers).end(body, isBase64Encoded ? 'base64' : 'utf8')
}).listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}`))
