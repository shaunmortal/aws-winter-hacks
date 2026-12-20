import { BUILDING } from './building.js'
import { directions } from './directions.js'
import { drawMap } from './map.js'
import { photoToJpeg, startRecording } from './media.js'
import { renderGuide, renderPages, renderStageTools, renderText } from './panels.js'
import { findRoute, linkKey } from './route.js'
import { searchPlaces } from './search.js'
import { STRINGS } from './strings.js'

const QUICK_PLACES = ['g07', 'g05', 'blood-bank', 'pharmacy', 'xray', 'lab']
const EMERGENCY = 'emergency'
const API_TIMEOUT_MS = 12_000
const REPORTS_REFRESH_MS = 60_000
const ZOOM_STEP = 1.35

const $ = (id) => document.getElementById(id)
const placeById = new Map(BUILDING.places.map((p) => [p.id, p]))
const rooms = BUILDING.places.filter((p) => p.kind !== 'junction')
const roomOrNull = (id) => (rooms.some((p) => p.id === id) ? id : null)

// A QR code on a wall opens ?at=<place>. A shared route adds &to=<place>.
const params = new URLSearchParams(location.search)
const startPlace = roomOrNull(params.get('at')) ?? 'main-gate'
let state = {
  lang: params.get('lang') === 'en' ? 'en' : 'hi',
  page: roomOrNull(params.get('to')) ? 'guide' : 'home',
  from: startPlace,
  to: roomOrNull(params.get('to')),
  warm: true,
  stepFree: false,
  step: 0,
  mode: '3d',
  floor: placeById.get(startPlace).floor,
  status: '',
  serverBlocked: [],
  myBlocked: [],
}
let recording = null
let view3d = null
let previewShown = ''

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

const routeTo = (to, warm) => findRoute(BUILDING, state.from, to, {
  warm, stepFree: state.stepFree, blocked: new Set([...state.serverBlocked, ...state.myBlocked]),
})

/** Both ways to the destination and the steps of the chosen one. `ways` is null if all are blocked. */
const makePlan = () => {
  const [warm, short] = state.to ? [routeTo(state.to, true), routeTo(state.to, false)] : []
  if (!warm) return { ways: null, path: [], steps: [] }
  const { path } = state.warm ? warm : short
  return { ways: { warm, short }, path, steps: directions(BUILDING, path, state.lang) }
}

// Back to the first step, on the map, on the floor where the way begins.
const restart = (patch = {}) => ({
  step: 0,
  mode: state.mode === 'walk' ? '3d' : state.mode,
  floor: placeById.get(patch.from ?? state.from).floor,
  ...patch,
})

// Where in the path the walk to the current step begins.
const nodeBeforeStep = (path, steps) => (state.step === steps.length - 1
  ? path.length - 1
  : Math.max(0, path.indexOf(steps[state.step - 1]?.placeId)))

const actions = {
  // In an emergency the shortest way comes first, cold or not.
  goTo: (to, status = '') => {
    update(restart({ to, status, page: 'guide', warm: to !== EMERGENCY }))
    document.querySelector('main').scrollTo({ top: 0 })
    window.scrollTo({ top: 0 })
  },
  setFrom: (from, status = '') => update(restart({ from, status, page: state.to ? 'guide' : 'home' })),
  setWarm: (warm) => update(restart({ warm })),
  showFloor: (floor) => update({ floor }),
  goToStep: (step) => {
    const { path, steps } = makePlan()
    update({ step, floor: steps[step].floor })
    if (state.mode === 'walk') view3d.walkFrom(nodeBeforeStep(path, steps))
  },
}

const ask = async (text) => {
  update({ status: t().thinking })
  try {
    const { placeId, reply } = await api('ask', { text, lang: state.lang, from: state.from })
    if (placeId) actions.goTo(placeId, reply)
    else update({ status: reply || t().notFound })
  } catch (error) {
    console.warn('Bedrock not reachable, using offline search:', error.message)
    const [match] = searchPlaces(text, BUILDING.places)
    if (match) actions.goTo(match.id, t().offline)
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
    else if (task === 'slip') actions.goTo(placeId, reply)
    else actions.setFrom(placeId, t().youAreAt(nameOf(placeById.get(placeId))))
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

// Blocks the stretch right in front of "you are here" and finds a new way from there.
const reportBlocked = async () => {
  const { path, steps } = makePlan()
  const here = nodeBeforeStep(path, steps)
  const [a, b] = [path[here], path[here + 1]]
  if (!b) return
  update(restart({ from: a, status: t().rerouted, myBlocked: [...state.myBlocked, linkKey(a, b)] }))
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
    if (blocked.join() === state.serverBlocked.join()) return
    const before = makePlan().path.join()
    state = { ...state, serverBlocked: blocked }
    // Only start over when somebody's report really changes this route.
    update(makePlan().path.join() === before ? {} : restart())
  } catch (error) {
    console.warn('Reports not refreshed:', error.message)
  }
}

// The 3D walk has reached a place, so the guide moves on to the step that follows it.
const followWalk = (node) => {
  const { path, steps } = makePlan()
  const next = steps.findIndex(({ placeId }, i) => i > 0 && path.indexOf(placeId) > node)
  const step = next === -1 ? steps.length - 1 : next
  update({ step, floor: steps[step].floor })
}

const startWalk = () => {
  const { path, steps } = makePlan()
  if (state.step === steps.length - 1) state = { ...state, step: 0 }
  update({ mode: 'walk' })
  view3d.walkFrom(nodeBeforeStep(path, steps))
}

const shareLink = () => {
  const link = new URL(location.pathname, location.origin)
  link.search = new URLSearchParams({
    ...(roomOrNull(state.from) && { at: state.from }), to: state.to, lang: state.lang,
  })
  return `https://wa.me/?text=${encodeURIComponent(`${nameOf(placeById.get(state.to))}: ${link}`)}`
}

const renderPreview = (path, steps, node) => {
  const isShown = view3d !== null && steps.length > 2 && state.mode !== 'walk'
  $('preview').hidden = !isShown
  const wanted = `${path.join()} ${state.step}`
  if (!isShown || state.page !== 'guide' || wanted === previewShown) return
  previewShown = wanted
  view3d.drawPreview($('preview').querySelector('canvas'), node)
}

const renderStage = ({ path, steps }) => {
  const isWalk = state.mode === 'walk'
  document.body.classList.toggle('is-walking', isWalk)
  document.body.classList.toggle('is-in-cold', isWalk && Boolean(steps[state.step]?.isCold))
  const node = path.length > 1 ? nodeBeforeStep(path, steps) : 0
  if (view3d) {
    view3d.show({
      mode: state.mode, floor: state.floor, lang: state.lang, from: state.from, to: state.to,
      path, node, nextNode: path.indexOf(steps[state.step]?.placeId), nameOf, texts: t().labels,
    })
  } else {
    drawMap($('map'), BUILDING, {
      path, nameOf, from: state.from, to: state.to,
      here: steps[state.step]?.placeId ?? state.from, label: t().navHome,
    })
  }
  renderPreview(path, steps, node)
}

const warmPlacesByDistance = () => rooms.filter((p) => p.kind === 'warmth' && p.id !== state.from)
  .map((place) => ({ place, metres: routeTo(place.id, true)?.metres }))
  .filter(({ metres }) => metres !== undefined)
  .sort((a, b) => a.metres - b.metres)

function render() {
  const plan = makePlan()
  const shared = { state, t: t(), nameOf, actions }
  renderText({ ...shared, isRecording: recording !== null })
  renderPages({
    ...shared, rooms, here: placeById.get(state.from), quick: QUICK_PLACES.map((id) => placeById.get(id)),
    warmPlaces: warmPlacesByDistance(),
  })
  renderGuide({
    ...shared, ...plan, to: placeById.get(state.to), shareLink: state.to ? shareLink() : '',
  })
  renderStage(plan)
  renderStageTools({
    ...shared, has3d: view3d !== null,
    routeFloors: new Set(plan.path.length > 1 ? plan.steps.map((s) => s.floor) : []),
  })
}

// The form works at once. The 3D view takes its place when it has loaded.
const open3d = async () => {
  try {
    const { createScene } = await import('./scene.js')
    const stage = document.createElement('div')
    stage.className = 'stage-3d'
    $('map').append(stage)
    view3d = createScene(stage, BUILDING, {
      onNode: followWalk, onPick: (id) => actions.goTo(id),
      covers: ['floors', 'modes', 'legend'].map($),
    })
    $('map').replaceChildren(stage)
  } catch (error) {
    console.warn('No 3D on this device, showing the flat map:', error)
  }
  render()
}

document.querySelectorAll('[data-page]').forEach((button) => {
  button.onclick = () => update({ page: button.dataset.page, status: '' })
})
document.querySelectorAll('[data-mode]').forEach((button) => {
  button.onclick = () => update({ mode: button.dataset.mode })
})
$('emergency').onclick = () => actions.goTo(EMERGENCY)
$('lang').onclick = () => update({ lang: state.lang === 'hi' ? 'en' : 'hi', status: '' })
$('resume').onclick = () => update({ page: 'guide', status: '' })
$('end').onclick = () => update(restart({ to: null, page: 'home', status: '' }))
$('step-free').onchange = ({ target }) => update(restart({ stepFree: target.checked }))
$('previous').onclick = () => actions.goToStep(state.step - 1)
$('next').onclick = () => actions.goToStep(state.step + 1)
$('speak').onclick = () => speak($('step-text').textContent)
$('walk').onclick = startWalk
$('stop-walk').onclick = () => update({ mode: '3d' })
$('zoom-in').onclick = () => view3d.zoom(1 / ZOOM_STEP)
$('zoom-out').onclick = () => view3d.zoom(ZOOM_STEP)
$('fit').onclick = () => view3d.showAll()
$('blocked').onclick = reportBlocked
$('clear-blocked').onclick = () => update(restart({ myBlocked: [], status: '' }))
$('mic').onclick = toggleMic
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
