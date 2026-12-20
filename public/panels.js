// Draws the menu, the pages and the step-by-step guide from the state of the app.
const $ = (id) => document.getElementById(id)
const PAGES = ['home', 'places', 'here', 'warmth', 'guide']
const WALKING_METRES_PER_MINUTE = 50
const ICONS = 'icons.svg'

const create = (tag, props = {}, ...children) => {
  const element = Object.assign(document.createElement(tag), props)
  element.append(...children)
  return element
}

const placeButton = (place, { t, nameOf, note, isChosen = false, onPick }) => {
  const button = create('button', { type: 'button', className: 'place', onclick: () => onPick(place.id) },
    create('i', { className: `dot dot-${place.kind}` }),
    create('span', {}, create('b', { textContent: nameOf(place) }),
      create('small', { textContent: note ?? t.floors[place.floor] })))
  button.setAttribute('aria-pressed', String(isChosen))
  return button
}

const placesByFloor = (rooms, options) => options.t.floors.flatMap((name, floor) => [
  create('h2', { textContent: name }),
  create('div', { className: 'places' }, ...rooms.filter((p) => p.floor === floor).map((p) =>
    placeButton(p, { ...options, note: options.t.kinds[p.kind] ?? '', isChosen: p.id === options.chosen }))),
])

const minutesFor = (metres) => Math.max(1, Math.ceil(metres / WALKING_METRES_PER_MINUTE))

const wayCard = ({ name, route, kind, isChosen, t, onPick }) => {
  const card = create('button', { type: 'button', className: `way-card way-${kind}`, onclick: onPick },
    create('b', { textContent: name }),
    create('strong', { textContent: t.cold(route.outdoorMetres) }),
    create('small', { textContent: t.distance(route.metres, minutesFor(route.metres)) }))
  card.setAttribute('aria-pressed', String(isChosen))
  return card
}

export const renderText = ({ state, t, isRecording }) => {
  document.documentElement.lang = state.lang
  document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t[el.dataset.t] })
  $('query').placeholder = t.example
  $('mic-text').textContent = isRecording ? t.micStop : t.mic
  $('mic').setAttribute('aria-pressed', String(isRecording))
  ;[['zoom-in', t.zoomIn], ['zoom-out', t.zoomOut], ['fit', t.fit]].forEach(([id, text]) =>
    $(id).setAttribute('aria-label', text))
}

export const renderPages = ({ state, t, nameOf, rooms, here, quick, warmPlaces, actions }) => {
  PAGES.forEach((page) => { $(`page-${page}`).hidden = page !== state.page })
  document.querySelectorAll('nav [data-page]').forEach((button) => {
    const isCurrent = button.dataset.page === state.page
    if (isCurrent) button.setAttribute('aria-current', 'page')
    else button.removeAttribute('aria-current')
  })
  const options = { t, nameOf, onPick: actions.goTo, chosen: state.to }
  $('status').textContent = state.status
  $('from-name').textContent = nameOf(here)
  $('quick').replaceChildren(...quick.map((p) => placeButton(p, options)))
  $('all-places').replaceChildren(...placesByFloor(rooms, options))
  $('here-places').replaceChildren(
    ...placesByFloor(rooms, { ...options, onPick: actions.setFrom, chosen: state.from }))
  $('warm-places').replaceChildren(...warmPlaces.map(({ place, metres }) =>
    placeButton(place, { ...options, note: t.metresAway(metres) })))
}

const renderChoice = ({ state, t, ways, actions }) => {
  const isSame = ways.warm.path.join() === ways.short.path.join()
  $('choice').replaceChildren(...(isSame
    ? [wayCard({ name: t.onlyWay, route: ways.warm, kind: 'only', isChosen: true, t, onPick: () => {} })]
    : [['warm', t.warmWay, true], ['short', t.shortWay, false]].map(([kind, name, isWarm]) => wayCard({
      name, kind, t, route: ways[kind], isChosen: state.warm === isWarm, onPick: () => actions.setWarm(isWarm),
    }))))
  $('choice-title').hidden = isSame
}

const renderSteps = ({ state, steps, t, actions }) => {
  const step = steps[state.step]
  $('step-icon').setAttribute('href', `${ICONS}#${step.icon}`)
  $('step-text').textContent = step.text
  $('step-count').textContent = t.stepCount(state.step + 1, steps.length)
  $('step-card').classList.toggle('is-cold', step.isCold)
  $('progress').replaceChildren(...steps.map(({ isCold }, i) =>
    create('i', { className: `${i <= state.step ? 'is-done' : ''} ${isCold ? 'is-cold' : ''}` })))
  $('steps').replaceChildren(...steps.map(({ text }, i) => {
    const button = create('button', { type: 'button', textContent: text, onclick: () => actions.goToStep(i) })
    if (i === state.step) button.setAttribute('aria-current', 'step')
    return create('li', {}, button)
  }))
  $('previous').disabled = state.step === 0
  $('next').disabled = state.step === steps.length - 1
  $('blocked').disabled = state.step === steps.length - 1
}

/** `ways` holds the warm and the short route, or is null when there is no open way. */
export const renderGuide = ({ state, t, nameOf, to, ways, steps, actions, shareLink }) => {
  $('resume').hidden = !to || state.page === 'guide'
  $('page-guide').classList.toggle('has-no-way', !ways)
  if (!to) return
  $('resume').textContent = t.resume(nameOf(to))
  $('to-name').textContent = nameOf(to)
  $('to-floor').textContent = t.floors[to.floor]
  $('step-free').checked = state.stepFree
  $('clear-blocked').hidden = state.myBlocked.length === 0
  $('share').href = shareLink
  if (!ways) {
    $('step-text').textContent = t.noRoute
    $('step-count').textContent = ''
    $('step-icon').setAttribute('href', `${ICONS}#blocked`)
    return
  }
  renderSteps({ state, steps, t, actions })
  renderChoice({ state, t, ways, actions })
}

export const renderStageTools = ({ state, t, has3d, routeFloors, actions }) => {
  const isWalk = state.mode === 'walk'
  ;['floors', 'modes', 'legend'].forEach((id) => { $(id).hidden = !has3d || isWalk })
  $('stop-walk').hidden = !isWalk
  $('floors').replaceChildren(...t.floors.map((name, floor) => {
    const button = create('button', { type: 'button', textContent: name, onclick: () => actions.showFloor(floor) })
    button.setAttribute('aria-pressed', String(state.floor === floor))
    button.classList.toggle('is-on-route', routeFloors.has(floor))
    return button
  }))
  document.querySelectorAll('[data-mode]').forEach((button) =>
    button.setAttribute('aria-pressed', String(button.dataset.mode === state.mode)))
  const key = (className, text) => create('span', {}, create('i', { className }), text)
  $('legend').replaceChildren(...(routeFloors.size > 0
    ? [key('line line-warm', t.keyWarm), key('line line-cold', t.keyCold)]
    : Object.entries(t.kinds).map(([kind, name]) => key(`dot dot-${kind}`, name))))
}
