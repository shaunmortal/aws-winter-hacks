// Asks Claude directly: in the local version, and on AWS while Bedrock does not answer.
import Anthropic from '@anthropic-ai/sdk'
import { ANSWER_SCHEMA, checkAnswer, describeQuestion, SYSTEM_PROMPT } from './understand.js'

const MODEL = 'claude-opus-5-5'
const MAX_TOKENS = 4000
const TIMEOUT_MS = 10_000 // the phone finds places by itself after that

export const claudeRequest = (question) => ({
  model: MODEL,
  max_tokens: MAX_TOKENS,
  // If a safety check stops the model by mistake, another Claude model answers instead.
  betas: ['server-side-fallback-2026-07-01'],
  fallbacks: 'default',
  output_config: { effort: 'low', format: { type: 'json_schema', schema: ANSWER_SCHEMA } },
  system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
  messages: [{
    role: 'user',
    content: [
      ...(question.image ? [{
        type: 'image',
        source: { type: 'base64', media_type: 'image/jpeg', data: question.image.toString('base64') },
      }] : []),
      { type: 'text', text: describeQuestion(question) },
    ],
  }],
})

export const readClaude = ({ stop_reason: reason, content }, question) => {
  if (reason !== 'end_turn') throw new Error(`Claude stopped early: ${reason}`)
  return checkAnswer(JSON.parse(content.find((block) => block.type === 'text').text), question)
}

export const askClaude = async (question, apiKey) => {
  const client = new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: 0 })
  return readClaude(await client.beta.messages.create(claudeRequest(question)), question)
}
