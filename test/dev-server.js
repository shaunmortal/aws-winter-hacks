// Local preview without AWS: npm run dev. AWS calls fail on purpose, which shows offline mode.
import { createServer } from 'node:http'
import { createApp } from '../api/app.js'

const PORT = 4173
const noAws = async () => { throw new Error('AWS is not connected in the local preview') }

const handle = createApp({
  understand: noAws,
  transcribe: noAws,
  speak: noAws,
  saveReport: noAws,
  listReports: async () => [],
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
