// Lambda entry point. The AWS SDK clients come with the Node.js Lambda runtime.
import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime'
import { DynamoDBClient, PutItemCommand, ScanCommand } from '@aws-sdk/client-dynamodb'
import { PollyClient, SynthesizeSpeechCommand } from '@aws-sdk/client-polly'
import {
  StartStreamTranscriptionCommand,
  TranscribeStreamingClient,
} from '@aws-sdk/client-transcribe-streaming'
import { createApp } from './app.js'
import { buildRequest, readAnswer } from './understand.js'

const { MODEL_ID, TABLE_NAME } = process.env
if (!MODEL_ID || !TABLE_NAME) throw new Error('MODEL_ID and TABLE_NAME must be set')

const LANGUAGE_CODES = { hi: 'hi-IN', en: 'en-IN' }
const SAMPLE_RATE = 16_000
const AUDIO_CHUNK_BYTES = 8_000
const REPORT_LIFETIME_SECONDS = 60 * 60

const bedrock = new BedrockRuntimeClient()
const dynamo = new DynamoDBClient()
const polly = new PollyClient()
const transcriber = new TranscribeStreamingClient()

const nowSeconds = () => Math.floor(Date.now() / 1000)

async function* audioEvents(pcm) {
  for (let start = 0; start < pcm.length; start += AUDIO_CHUNK_BYTES) {
    yield { AudioEvent: { AudioChunk: pcm.subarray(start, start + AUDIO_CHUNK_BYTES) } }
  }
}

const understand = async (question) =>
  readAnswer(await bedrock.send(new ConverseCommand(buildRequest({ ...question, modelId: MODEL_ID }))))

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

const saveReport = (link) => dynamo.send(new PutItemCommand({
  TableName: TABLE_NAME,
  Item: { link: { S: link }, expiresAt: { N: String(nowSeconds() + REPORT_LIFETIME_SECONDS) } },
}))

// DynamoDB can take a while to delete expired items, so old ones are dropped here too.
// ponytail: scans the table, fine while it holds at most one row per link of one hospital
const listReports = async () => {
  const { Items = [] } = await dynamo.send(new ScanCommand({ TableName: TABLE_NAME }))
  return Items.filter((item) => Number(item.expiresAt.N) > nowSeconds()).map((item) => item.link.S)
}

export const handler = createApp({ understand, transcribe, speak, saveReport, listReports })
