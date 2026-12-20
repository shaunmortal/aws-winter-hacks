// Draws the step-by-step guide: one big step, why the way has changed, and what can be reported.
import { $, create, roomAt } from './panels.js'
import { minutesFor } from './plan.js'

const ICONS = 'icons.svg'

const wayBar = ({ metres, outdoorMetres }) => {
  const bar = create('span', { className: 'way-bar' })
  bar.append(...[['', metres - outdoorMetres], ['is-cold', outdoorMetres]].filter(([, length]) => length > 0)
    .map(([className, length]) => {
      const part = create('i', { className })
      part.style.flexGrow = length
      return part
    }))
  return bar
}

const wayCard = ({ name, route, kind, isChosen, t, onPick }) => {
  const card = create('button', { type: 'button', className: `way-card way-${kind}`, onclick: onPick },
    create('b', { textContent: name }),
    create('strong', { textContent: t.distance(route.metres, minutesFor(route.metres)) }),
    create('small', { textContent: t.cold(route.outdoorMetres) }), wayBar(route))
  card.setAttribute('aria-pressed', String(isChosen))
  return card
}

const renderChoice = ({ state, t, ways, actions }) => {
  const isSame = ways.warm.path.join() === ways.short.path.join()
  $('choice').replaceChildren(...(isSame
    ? [wayCard({ name: t.onlyWay, route: ways.short, kind: 'only', isChosen: true, t, onPick: () => {} })]
    : [['short', t.shortWay, false], ['warm', t.warmWay, true]].map(([kind, name, isWarm]) => wayCard({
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
}

// Why this is not the usual way, and a button for when the lift works again.
const renderDetour = ({ t, nameOf, avoided, extraMetres, isBlocked, closureName, actions }) => {
  $('detour').hidden = avoided.length === 0
  if (avoided.length === 0) return
  const names = avoided.map((id) => nameOf(closureName(id)))
  $('detour').replaceChildren(
    create('p', { textContent: isBlocked ? t.noOtherWay(names.join(', ')) : t.detour(names.join(', '), extraMetres) }),
    ...avoided.map((id, i) => create('button', {
      type: 'button', textContent: t.worksAgain(names[i]), onclick: () => actions.setClosed([id], false),
    })))
}

// Lifts and stairs still ahead can be reported, and the stretch right in front.
const renderProblems = ({ t, nameOf, shafts, ahead, actions }) => {
  const choices = [
    ...shafts.filter((s) => ahead.includes(s.id)).map((s) => [s.id, t.isClosed(nameOf(s))]),
    ...ahead.slice(0, 1).filter((id) => !shafts.some((s) => s.id === id)).map((id) => [id, t.aheadClosed]),
  ]
  $('problem').hidden = choices.length === 0
  $('problem-list').replaceChildren(...choices.map(([id, textContent]) => create('button', {
    type: 'button', textContent,
    onclick: () => {
      $('problem').open = false
      actions.setClosed([id], true)
    },
  })))
}

/** `ways` holds the warm and the short route, or is null when there is no open way. */
export const renderGuide = (view) => {
  const { state, t, nameOf, from, to, ways, shareLink } = view
  $('resume').hidden = !to || state.page === 'guide'
  $('page-guide').classList.toggle('has-no-way', !ways)
  if (!to) return
  $('resume').textContent = t.resume(nameOf(to))
  $('trip-from').textContent = t.startsAt(nameOf(from))
  $('trip-to').textContent = nameOf(to)
  $('trip-place').textContent = roomAt(to, t)
  $('step-free').checked = state.stepFree
  $('share').href = shareLink
  renderDetour(view)
  renderProblems(view)
  if (!ways) {
    $('step-text').textContent = t.noRoute
    $('step-count').textContent = ''
    $('step-icon').setAttribute('href', `${ICONS}#blocked`)
    return
  }
  renderSteps(view)
  renderChoice(view)
}
