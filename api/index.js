// Lambda entry point. The AWS SDK clients come with the Node.js Lambda runtime.
import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime'
import {
  DeleteItemCommand, DynamoDBClient, PutItemCommand, ScanCommand,
} from '@aws-sdk/client-dynamodb'
import { PollyClient, SynthesizeSpeechCommand } from '@aws-sdk/client-polly'
import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm'
import {
  StartStreamTranscriptionCommand,
  TranscribeStreamingClient,
} from '@aws-sdk/client-transcribe-streaming'
import { createApp } from './app.js'
import { bedrockRequest, readBedrock, withBackup } from './understand.js'

const { CLAUDE_KEY_NAME, MODEL_ID, TABLE_NAME, TRIALS_TABLE_NAME, USE_TRANSCRIBE } = process.env
if (!CLAUDE_KEY_NAME || !MODEL_ID || !TABLE_NAME || !TRIALS_TABLE_NAME) {
  throw new Error('CLAUDE_KEY_NAME, MODEL_ID, TABLE_NAME and TRIALS_TABLE_NAME must be set')
}

const LANGUAGE_CODES = { hi: 'hi-IN', en: 'en-IN' }
const SAMPLE_RATE = 16_000
const AUDIO_CHUNK_BYTES = 8_000
const TRIALS_KEPT_SECONDS = 60
const REPORT_LIFETIME_SECONDS = 4 * 60 * 60

const bedrock = new BedrockRuntimeClient()
const dynamo = new DynamoDBClient()
const polly = new PollyClient()
const ssm = new SSMClient()
const transcriber = new TranscribeStreamingClient()

const nowSeconds = () => Math.floor(Date.now() / 1000)

async function* audioEvents(pcm) {
  for (let start = 0; start < pcm.length; start += AUDIO_CHUNK_BYTES) {
    yield { AudioEvent: { AudioChunk: pcm.subarray(start, start + AUDIO_CHUNK_BYTES) } }
  }
}

const askBedrock = async (question) =>
  readBedrock(await bedrock.send(new ConverseCommand(bedrockRequest(question, MODEL_ID))), question)

// Kept after the first read. Until somebody stores a key, every question looks again.
let claudeKey = null
const readClaudeKey = async () => {
  try {
    const { Parameter } = await ssm.send(new GetParameterCommand({ Name: CLAUDE_KEY_NAME, WithDecryption: true }))
    return Parameter.Value.trim()
  } catch (error) {
    if (error.name === 'ParameterNotFound') return null
    throw error
  }
}

// New AWS accounts start with a Bedrock limit of 0, until AWS Support raises it.
const askBackup = async (question) => {
  claudeKey ??= await readClaudeKey()
  if (!claudeKey) return null
  const { askClaude } = await import('./claude.js') // only loaded when it is needed
  try {
    return await askClaude(question, claudeKey)
  } catch (error) {
    if (error.status === 401) claudeKey = null // the key has been replaced, so the next question reads the new one
    throw error
  }
}

const transcribe = async ({ pcm, lang }) => {
  const response = await transcriber.send(new StartStreamTranscriptionCommand({
    LanguageCode: LANGUAGE_CODES[lang],
    MediaEncoding: 'pcm',
    MediaSampleRateHertz: SAMPLE_RATE,
    AudioStream: audioEvents(pcm),
  }))
  const sentences = []
  for await (const event of response.TranscriptResultStream) {
    const results = event.TranscriptEvent?.Transcript?.Results ?? []
    sentences.push(...results.filter((r) => !r.IsPartial).map((r) => r.Alternatives[0].Transcript))
  }
  return sentences.join(' ')
}

const speak = async ({ text, lang }) => {
  const { AudioStream } = await polly.send(new SynthesizeSpeechCommand({
    Engine: 'neural',
    VoiceId: 'Kajal',
    LanguageCode: LANGUAGE_CODES[lang],
    OutputFormat: 'mp3',
    Text: text,
  }))
  return AudioStream.transformToString('base64')
}

const saveReport = (id) => dynamo.send(new PutItemCommand({
  TableName: TABLE_NAME,
  Item: {
    id: { S: id },
    at: { N: String(nowSeconds()) },
    expiresAt: { N: String(nowSeconds() + REPORT_LIFETIME_SECONDS) },
  },
}))

const removeReport = (id) =>
  dynamo.send(new DeleteItemCommand({ TableName: TABLE_NAME, Key: { id: { S: id } } }))

// DynamoDB can take a while to delete expired items, so old ones are dropped here too.
// ponytail: scans the table, fine while it holds the few closed ways of one hospital
const listReports = async () => {
  const { Items = [] } = await dynamo.send(new ScanCommand({ TableName: TABLE_NAME, ConsistentRead: true }))
  return Items.filter((item) => Number(item.expiresAt.N) > nowSeconds())
    .map((item) => ({ id: item.id.S, at: Number(item.at.N) * 1000 }))
}

let known = { at: 0, trials: new Map() } // kept for a minute, so that many visitors do not mean many scans

// Sent again after a lost answer, a trial replaces itself.
const saveTrial = async ({ id, ...trial }) => {
  await dynamo.send(new PutItemCommand({
    TableName: TRIALS_TABLE_NAME,
    Item: { id: { S: id }, at: { N: String(nowSeconds()) }, trial: { S: JSON.stringify(trial) } },
  }))
  known = { ...known, trials: new Map([...known.trials, [id, trial]]) }
}

// ponytail: one page of a scan holds some thousand trials, page through it when there are more
const listTrials = async () => {
  if (nowSeconds() - known.at > TRIALS_KEPT_SECONDS) {
    const { Items = [] } = await dynamo.send(new ScanCommand({ TableName: TRIALS_TABLE_NAME, ConsistentRead: true }))
    known = { at: nowSeconds(), trials: new Map(Items.map((item) => [item.id.S, JSON.parse(item.trial.S)])) }
  }
  return [...known.trials.values()]
}

export const handler = createApp({
  understand: withBackup(askBedrock, askBackup),
  transcribe: USE_TRANSCRIBE === 'true' ? transcribe : undefined,
  speak, saveReport, removeReport, listReports, saveTrial, listTrials,
})
