const SAMPLE_RATE = 16_000
const MAX_RECORDING_MS = 10_000
const MAX_PHOTO_SIDE = 1280
const JPEG_QUALITY = 0.8
const INT16_MAX = 0x7fff

const toBase64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(reader.result.split(',')[1])
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(blob)
})

// Amazon Transcribe takes raw 16-bit PCM, browsers record compressed audio.
const toPcm = async (recording) => {
  const context = new AudioContext({ sampleRate: SAMPLE_RATE })
  try {
    const audio = await context.decodeAudioData(await recording.arrayBuffer())
    const samples = Int16Array.from(audio.getChannelData(0), (s) =>
      Math.max(-1, Math.min(1, s)) * INT16_MAX)
    return await toBase64(new Blob([samples]))
  } finally {
    await context.close()
  }
}

/** Shrinks a photo before upload and returns it as base64 JPEG. */
export const photoToJpeg = async (file) => {
  const picture = await createImageBitmap(file)
  const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(picture.width, picture.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(picture.width * scale)
  canvas.height = Math.round(picture.height * scale)
  canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height)
  const jpeg = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY))
  if (!jpeg) throw new Error('Could not read the photo')
  return toBase64(jpeg)
}

const Recognition = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition
export const canRecognize = Boolean(Recognition)

/** Lets the browser itself read speech. Returns stop() and a promise of the text. */
export const startRecognition = (lang) => {
  const recognition = new Recognition()
  recognition.lang = lang === 'en' ? 'en-IN' : 'hi-IN'
  const text = new Promise((resolve, reject) => {
    let heard = ''
    recognition.onresult = ({ results }) => {
      heard = Array.from(results, ([best]) => best.transcript).join(' ').trim()
    }
    recognition.onerror = ({ error }) => (error === 'no-speech' ? resolve('') : reject(new Error(error)))
    recognition.onend = () => resolve(heard)
  })
  recognition.start()
  return { stop: () => recognition.stop(), text }
}

/** Starts the microphone. Returns stop() and a promise of base64 PCM audio. */
export const startRecording = async () => {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const recorder = new MediaRecorder(stream)
  const chunks = []
  const recording = new Promise((resolve, reject) => {
    recorder.ondataavailable = ({ data }) => chunks.push(data)
    recorder.onerror = ({ error }) => reject(error)
    recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType }))
  }).finally(() => stream.getTracks().forEach((track) => track.stop()))

  recorder.start()
  const stop = () => {
    if (recorder.state !== 'inactive') recorder.stop()
  }
  const timer = setTimeout(stop, MAX_RECORDING_MS)
  return { stop, audio: recording.finally(() => clearTimeout(timer)).then(toPcm) }
}
