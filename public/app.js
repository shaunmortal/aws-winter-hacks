import { BUILDING } from './building.js'
import { directions } from './directions.js'
import { drawMap } from './map.js'
import { photoToJpeg, startRecording } from './media.js'
import { findRoute, linkKey } from './route.js'
import { searchPlaces } from './search.js'
import { STRINGS } from './strings.js'

const QUICK_PLACES = ['emergency', 'g07', 'blood-bank', 'pharmacy', 'xray', 'lab']
const WALKING_METRES_PER_MINUTE = 50
const API_TIMEOUT_MS = 12_000
const REPORTS_REFRESH_MS = 60_000

const $ = (id) => document.getElementById(id)
const placeById = new Map(BUILDING.places.map((p) => [p.id, p]))
const rooms = BUILDING.places.filter((p) => p.kind !== 'junction')
const warmPlaces = rooms.filter((p) => p.kind === 'warmth').map((p) => p.id)
const roomOrNull = (id) => (rooms.some((p) => p.id === id) ? id : null)

// A QR code on a wall opens ?at=<place>. A shared route adds &to=<place>.
const params = new URLSearchParams(location.search)
let state = {
  lang: params.get('lang') === 'en' ? 'en' : 'hi',
  from: roomOrNull(params.get('at')) ?? 'main-gate',
  to: roomOrNull(params.get('to')),
  warm: true,
  stepFree: false,
  step: 0,
  isWalking: false,
  status: '',
  serverBlocked: [],
  myBlocked: [],
}
let recording = null
let view3d = null

const t = () => STRINGS[state.lang]
const nameOf = (place) => (state.lang === 'hi' ? place.hi : place.name)
const update = (patch) => {
  state = { ...state, ...patch }
  render()
}

const api = async (path, body) => {
  const response = await fetch(`/api/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(API_TIMEOUT_MS),
  })
  const result = await response.json()
  if (!result.success) throw new Error(result.error)
  return result.data
}

const planRoute = () => {
  if (!state.to) return null
  const blocked = new Set([...state.serverBlocked, ...state.myBlocked])
  const options = { stepFree: state.stepFree, blocked }
  const route = findRoute(BUILDING, state.from, state.to, { ...options, warm: state.warm })
  if (!route) return null
  const usual = findRoute(BUILDING, state.from, state.to, options)
  return { ...route, coldSaved: usual.outdoorMetres - route.outdoorMetres }
}

const goTo = (to, status = '') => update({ to, status, step: 0 })

const ask = async (text) => {
  update({ status: t().thinking })
  try {
    const { placeId, reply } = await api('ask', { text, lang: state.lang, from: state.from })
    if (placeId) goTo(placeId, reply)
    else update({ status: reply || t().notFound })
  } catch (error) {
    console.warn('Bedrock not reachable, using offline search:', error.message)
    const [match] = searchPlaces(text, BUILDING.places)
    if (match) goTo(match.id, t().offline)
    else update({ status: t().notFound })
  }
}

const readPhoto = async (file, task) => {
  update({ status: t().reading })
  try {
    const { placeId, reply } = await api('photo', {
      image: await photoToJpeg(file), task, lang: state.lang,
    })
    if (!placeId) update({ status: reply || t().notFound })
    else if (task === 'slip') goTo(placeId, reply)
    else update({ from: placeId, step: 0, status: t().youAreAt(nameOf(placeById.get(placeId))) })
  } catch (error) {
    console.warn('Photo could not be read:', error.message)
    update({ status: t().failed })
  }
}

const toggleMic = async () => {
  if (recording) return recording.stop()
  try {
    recording = await startRecording()
  } catch (error) {
    console.warn('Microphone:', error.message)
    return update({ status: t().noMic })
  }
  update({ status: '' })
  try {
    const audio = await recording.audio
    recording = null
    update({ status: t().thinking })
    const { text } = await api('listen', { audio, lang: state.lang })
    if (!text) return update({ status: t().notFound })
    $('query').value = text
    await ask(text)
  } catch (error) {
    recording = null
    console.warn('Speech could not be read:', error.message)
    update({ status: t().failed })
  }
}

const speak = async (text) => {
  try {
    const { mp3 } = await api('speak', { text, lang: state.lang })
    await new Audio(`data:audio/mpeg;base64,${mp3}`).play()
  } catch (error) {
    console.warn('Polly not reachable, using the voice on this phone:', error.message)
    const speech = new SpeechSynthesisUtterance(text)
    speech.lang = state.lang === 'hi' ? 'hi-IN' : 'en-IN'
    speechSynthesis.speak(speech)
  }
}

// Blocks the last stretch of the current step and finds a new way from just before it.
const reportBlocked = async (path, placeId) => {
  const end = path.indexOf(placeId)
  if (end < 1) return
  const [a, b] = [path[end - 1], path[end]]
  update({
    from: a, step: 0, status: t().rerouted,
    myBlocked: [...state.myBlocked, linkKey(a, b)],
  })
  try {
    await api('reports', { a, b })
    update({ status: t().reported })
  } catch (error) {
    console.warn('Report kept on this phone only:', error.message)
  }
}

const refreshReports = async () => {
  try {
    const { blocked } = await api('reports')
    if (blocked.join() !== state.serverBlocked.join()) update({ serverBlocked: blocked })
  } catch (error) {
    console.warn('Reports not refreshed:', error.message)
  }
}

const placeButtons = (ids) => ids.map((id) => {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = nameOf(placeById.get(id))
  button.setAttribute('aria-pressed', String(state.to === id))
  button.onclick = () => goTo(id)
  return button
})

const renderForm = () => {
  document.documentElement.lang = state.lang
  document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t()[el.dataset.t] })
  $('lang').textContent = t().otherLanguage
  $('query').placeholder = t().example
  $('mic').textContent = recording ? t().micStop : t().mic
  $('mic').setAttribute('aria-pressed', String(Boolean(recording)))
  $('warm').checked = state.warm
  $('step-free').checked = state.stepFree

  const here = placeById.get(state.from)
  const options = here.kind === 'junction' ? [here, ...rooms] : rooms
  $('from').replaceChildren(...options.map((p) =>
    new Option(nameOf(p), p.id, false, p.id === state.from)))
  $('quick').replaceChildren(...placeButtons(QUICK_PLACES))
  $('warm-places').replaceChildren(...placeButtons(warmPlaces))
}

// Where in the path the walk to the current step begins.
const nodeBeforeStep = (path, steps) => Math.max(0, path.indexOf(steps[state.step - 1]?.placeId))

const moveToStep = (step, path, steps) => {
  update({ step })
  if (state.isWalking) view3d.startWalk(nodeBeforeStep(path, steps))
}

// The 3D walk has reached a place, so the list moves on to the step that follows it.
const followWalk = (node) => {
  const { path } = planRoute()
  const steps = directions(BUILDING, path, state.lang)
  const next = steps.findIndex(({ placeId }, i) => i > 0 && path.indexOf(placeId) > node)
  update({ step: next === -1 ? steps.length - 1 : next })
}

const renderStage = (route, steps) => {
  const names = { from: nameOf(placeById.get(state.from)), to: state.to && nameOf(placeById.get(state.to)) }
  if (view3d?.setRoute(route?.path ?? [], names)) state = { ...state, isWalking: false }
  if (!view3d) {
    drawMap($('map'), BUILDING, {
      path: route?.path ?? [],
      from: state.from,
      to: state.to,
      here: steps[state.step]?.placeId ?? state.from,
      nameOf,
      label: summaryText(route),
    })
  }

  const current = steps[state.step]
  document.body.classList.toggle('walking', state.isWalking)
  $('walk').hidden = !view3d || steps.length < 3
  $('walk').textContent = state.isWalking ? t().showMap : t().walk
  $('walk').onclick = () => {
    const isWalking = !state.isWalking
    const step = isWalking && state.step === steps.length - 1 ? 0 : state.step
    update({ isWalking, step })
    if (isWalking) view3d.startWalk(nodeBeforeStep(route.path, steps))
    else view3d.showMap()
  }
  $('caption').hidden = !state.isWalking
  $('caption').classList.toggle('is-cold', Boolean(current?.isCold))
  $('caption-place').textContent = current?.isCold ? t().keyCold : t().keyWarm
  $('caption-text').textContent = current?.text ?? ''
}

const renderGuide = (route, steps) => {
  $('guide').hidden = !route
  if (!route) return
  $('steps').replaceChildren(...steps.map(({ text }, i) => {
    const item = document.createElement('li')
    item.textContent = text
    if (i === state.step) item.setAttribute('aria-current', 'step')
    return item
  }))
  const { placeId, text } = steps[state.step]
  const isOnTheWay = state.step > 0 && state.step < steps.length - 1
  $('previous').disabled = state.step === 0
  $('next').disabled = state.step === steps.length - 1
  $('blocked').disabled = !isOnTheWay
  $('previous').onclick = () => moveToStep(state.step - 1, route.path, steps)
  $('next').onclick = () => moveToStep(state.step + 1, route.path, steps)
  $('speak').onclick = () => speak(text)
  $('blocked').onclick = () => reportBlocked(route.path, placeId)

  const link = new URL(location.pathname, location.origin)
  link.search = new URLSearchParams({
    ...(roomOrNull(state.from) && { at: state.from }), to: state.to, lang: state.lang,
  })
  $('share').href = `https://wa.me/?text=${encodeURIComponent(`${nameOf(placeById.get(state.to))}: ${link}`)}`
}

const summaryText = (route) => {
  if (!state.to) return t().choose
  if (!route) return t().noRoute
  const minutes = Math.max(1, Math.ceil(route.metres / WALKING_METRES_PER_MINUTE))
  const saved = route.coldSaved > 0 ? t().saved(route.coldSaved) : ''
  return t().summary(route.metres, minutes, route.outdoorMetres) + saved
}

function render() {
  const route = planRoute()
  const steps = route ? directions(BUILDING, route.path, state.lang) : []
  renderForm()
  renderStage(route, steps)
  renderGuide(route, steps)
  $('status').textContent = state.status
  $('summary').textContent = summaryText(route)
  $('clear-blocked').hidden = state.myBlocked.length === 0
}

// The form works at once. The 3D view takes its place when it has loaded.
const open3d = async () => {
  try {
    const { createScene } = await import('./scene.js')
    const stage = document.createElement('div')
    stage.style.cssText = 'position:absolute;inset:0'
    $('map').append(stage)
    view3d = createScene(stage, BUILDING, { onNode: followWalk })
    $('map').replaceChildren(stage)
  } catch (error) {
    console.warn('No 3D on this device, showing the flat map:', error.message)
  }
  render()
}

$('lang').onclick = () => update({ lang: state.lang === 'hi' ? 'en' : 'hi', status: '' })
$('from').onchange = ({ target }) => update({ from: target.value, step: 0, status: '' })
$('warm').onchange = ({ target }) => update({ warm: target.checked, step: 0 })
$('step-free').onchange = ({ target }) => update({ stepFree: target.checked, step: 0 })
$('mic').onclick = toggleMic
$('clear-blocked').onclick = () => update({ myBlocked: [], step: 0, status: '' })
$('ask').onsubmit = (event) => {
  event.preventDefault()
  ask($('query').value)
}
document.querySelectorAll('input[type=file]').forEach((input) => {
  input.onchange = () => {
    const [file] = input.files
    if (file) readPhoto(file, input.dataset.task)
    input.value = ''
  }
})

render()
open3d()
refreshReports()
setInterval(refreshReports, REPORTS_REFRESH_MS)
navigator.serviceWorker?.register('sw.js')
  .catch((error) => console.warn('Offline mode is off:', error.message))
