// Every surface is painted here on a canvas, so there are no image files to download.
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from './vendor/three.js'

const FONT = '"Anek", system-ui, "Noto Sans Devanagari", sans-serif'

/** Same seed, same numbers: the hospital looks the same on every visit. */
export const createRandom = (seed) => {
  let value = seed
  return () => {
    value = (value * 16807) % 2147483647
    return value / 2147483647
  }
}

const paint = (width, height, draw, { repeat } = {}) => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d'), width, height)
  const texture = new CanvasTexture(canvas)
  texture.anisotropy = 8
  texture.colorSpace = SRGBColorSpace
  if (repeat) {
    texture.wrapS = RepeatWrapping
    texture.wrapT = RepeatWrapping
    texture.repeat.set(...repeat)
  }
  return texture
}

const fill = (c, color, x, y, w, h) => {
  c.fillStyle = color
  c.fillRect(x, y, w, h)
}

const speckle = (c, w, h, { count, size, colors, random }) => {
  for (let i = 0; i < count; i += 1) {
    const color = colors[Math.floor(random() * colors.length)]
    fill(c, color, random() * w, random() * h, 0.5 + random() * size, 0.5 + random() * size)
  }
}

const softSpot = (c, x, y, radius, color) => {
  const gradient = c.createRadialGradient(x, y, 0, x, y, radius)
  gradient.addColorStop(0, color)
  gradient.addColorStop(1, 'transparent')
  fill(c, gradient, x - radius, y - radius, radius * 2, radius * 2)
}

const verticalFade = (c, w, h, stops) => {
  const gradient = c.createLinearGradient(0, 0, 0, h)
  stops.forEach(([at, color]) => gradient.addColorStop(at, color))
  fill(c, gradient, 0, 0, w, h)
}

// Soft patches, repeated past every edge, so tiles join without a visible seam.
const patches = (c, w, h, { count, size, colors, random }) => {
  for (let i = 0; i < count; i += 1) {
    const [x, y, radius] = [random() * w, random() * h, size * (0.3 + random())]
    for (const dx of [-w, 0, w]) {
      for (const dy of [-h, 0, h]) softSpot(c, x + dx, y + dy, radius, colors[i % colors.length])
    }
  }
}

/** Polished stone floor of the corridors, 2.5 m across. */
export const terrazzo = () => paint(512, 512, (c, w, h) => {
  fill(c, '#e9e5dc', 0, 0, w, h)
  speckle(c, w, h, {
    count: 5000, size: 2.6, random: createRandom(7), colors: ['#cfc8ba', '#f6f3ec', '#b9b2a4', '#dccfb8'],
  })
  for (let i = 0; i < 4; i += 1) {
    fill(c, 'rgba(120, 112, 98, 0.35)', (i * w) / 4, 0, 1.5, h)
    fill(c, 'rgba(120, 112, 98, 0.35)', 0, (i * h) / 4, w, 1.5)
  }
})

/** White floor tiles, 2.5 m across. Every room gives them its own colour. */
export const tiles = () => paint(256, 256, (c, w, h) => {
  fill(c, '#fbfbfb', 0, 0, w, h)
  speckle(c, w, h, { count: 700, size: 2, random: createRandom(13), colors: ['#f1f1f1', '#ffffff'] })
  for (let i = 0; i < 4; i += 1) {
    fill(c, 'rgba(60, 70, 80, 0.16)', (i * w) / 4, 0, 1.5, h)
    fill(c, 'rgba(60, 70, 80, 0.16)', 0, (i * h) / 4, w, 1.5)
  }
}, { repeat: [1, 1] })

const WALL = { width: 384, height: 688, metre: 688 / 4.48 }

const paintWall = (c, w, h) => {
  const random = createRandom(11)
  const dado = h - 1.35 * WALL.metre
  fill(c, '#f3eee2', 0, 0, w, h)
  fill(c, '#86aea4', 0, dado, w, h - dado)
  fill(c, '#4f7b72', 0, dado - 4, w, 7)
  fill(c, '#54504a', 0, h - 18, w, 18)
  for (let i = 0; i < 24; i += 1) {
    softSpot(c, random() * w, random() * h, 40 + random() * 80, 'rgba(90, 75, 50, 0.035)')
  }
  // Corners of a room are always a little darker.
  verticalFade(c, w, h, [
    [0.2, 'rgba(40,36,30,0.2)'], [0.34, 'rgba(40,36,30,0)'], [0.86, 'rgba(40,36,30,0)'],
    [1, 'rgba(40,36,30,0.26)'],
  ])
}

const WINDOW = { left: 66, right: 318, top: 688 - 2.5 * WALL.metre, bottom: 688 - 1.05 * WALL.metre }

const paintWindow = (c, glass, frame) => {
  const { left, right, top, bottom } = WINDOW
  const [width, height] = [right - left, bottom - top]
  fill(c, frame, left - 10, top - 10, width + 20, height + 20)
  const gradient = c.createLinearGradient(left, top, right, bottom)
  glass.forEach((color, i) => gradient.addColorStop(i / (glass.length - 1), color))
  fill(c, gradient, left, top, width, height)
  fill(c, frame, (left + right) / 2 - 4, top, 8, height)
  fill(c, frame, left, top + height * 0.3, width, 6)
}

/** Hospital wall, 2.5 m by 4.48 m: cream paint above, washable green below. */
export const hospitalWall = () => paint(WALL.width, WALL.height, paintWall)

/** The inside of an outer wall: the same paint, with a bright window. */
export const windowWall = () => paint(WALL.width, WALL.height, (c, w, h) => {
  paintWall(c, w, h)
  paintWindow(c, ['#f4fafc', '#dcebf2', '#f7fbfc'], '#8a8f90')
})

/** The outside of an outer wall, one window wide. */
export const facade = () => paint(WALL.width, WALL.height, (c, w, h) => {
  const random = createRandom(43)
  fill(c, '#ece4d3', 0, 0, w, h)
  speckle(c, w, h, { count: 2600, size: 2, random, colors: ['rgba(255,255,255,0.4)', 'rgba(90,78,58,0.1)'] })
  for (let i = 0; i < 9; i += 1) {
    const x = WINDOW.left + random() * (WINDOW.right - WINDOW.left)
    fill(c, 'rgba(84, 74, 60, 0.07)', x, WINDOW.bottom, 2 + random() * 6, 40 + random() * 90)
  }
  fill(c, '#2f6f69', 0, 0, w, 40)
  fill(c, 'rgba(30, 30, 26, 0.16)', 0, 40, w, 8)
  fill(c, '#b7ab95', 0, h - 46, w, 46)
  paintWindow(c, ['#3d5a69', '#8fb3c4', '#4b6877', '#2f4753'], '#f6f3ec')
  fill(c, '#d3c8b3', WINDOW.left - 20, WINDOW.bottom + 10, WINDOW.right - WINDOW.left + 40, 12)
  fill(c, 'rgba(40, 36, 28, 0.28)', WINDOW.left - 20, WINDOW.bottom + 22, WINDOW.right - WINDOW.left + 40, 6)
  fill(c, '#d9cfbb', WINDOW.left - 26, WINDOW.top - 30, WINDOW.right - WINDOW.left + 52, 18)
  fill(c, 'rgba(40, 36, 28, 0.3)', WINDOW.left - 20, WINDOW.top - 12, WINDOW.right - WINDOW.left + 40, 10)
})

export const ceiling = () => paint(256, 256, (c, w, h) => {
  fill(c, '#f2f0ea', 0, 0, w, h)
  speckle(c, w, h, { count: 900, size: 2, random: createRandom(5), colors: ['#dedbd2', '#fbfaf6'] })
  for (let i = 0; i < 4; i += 1) {
    fill(c, '#c2beb4', (i * w) / 4, 0, 3, h)
    fill(c, '#c2beb4', 0, (i * h) / 4, w, 3)
  }
})

export const wood = () => paint(256, 512, (c, w, h) => {
  const random = createRandom(23)
  fill(c, '#a9774a', 0, 0, w, h)
  for (let i = 0; i < 220; i += 1) {
    const tone = random() > 0.5 ? '70,40,20' : '214,170,124'
    fill(c, `rgba(${tone}, ${0.04 + random() * 0.1})`, random() * w, 0, 1 + random() * 3, h)
  }
})

/** Winter grass, pale with frost, about 12 m across. */
export const lawn = (repeat) => paint(1024, 1024, (c, w, h) => {
  const random = createRandom(17)
  fill(c, '#9db187', 0, 0, w, h)
  patches(c, w, h, {
    count: 60, size: 210, random, colors: ['rgba(120, 144, 98, 0.1)', 'rgba(226, 236, 232, 0.1)'],
  })
  const blades = ['#8ba374', '#a9bb92', '#95ab7d', '#b7c6a3', '#dde6de']
  c.lineWidth = 1.5
  for (let i = 0; i < 26000; i += 1) {
    const [x, y] = [random() * w, random() * h]
    c.strokeStyle = blades[Math.floor(random() * blades.length)]
    c.globalAlpha = 0.45
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(x + (random() - 0.5) * 7, y - 3 - random() * 7)
    c.stroke()
  }
  c.globalAlpha = 1
}, { repeat })

/** Weathered flat colour for roads, roofs and stone. */
export const grain = (seed, { base, spots, repeat }) => paint(512, 512, (c, w, h) => {
  const random = createRandom(seed)
  fill(c, base, 0, 0, w, h)
  patches(c, w, h, { count: 60, size: 70, random, colors: spots })
  speckle(c, w, h, { count: 7000, size: 1.8, random, colors: ['rgba(255,255,255,0.09)', 'rgba(0,0,0,0.09)'] })
}, { repeat })

/** Brick paving, 2 m across. */
export const paving = (repeat) => paint(512, 512, (c, w, h) => {
  const random = createRandom(29)
  const [rows, columns] = [8, 4]
  fill(c, '#a39a8a', 0, 0, w, h)
  for (let row = 0; row < rows; row += 1) {
    for (let column = -1; column < columns; column += 1) {
      const x = (column + (row % 2) / 2) * (w / columns)
      const tone = 196 + Math.floor(random() * 22)
      fill(c, `rgb(${tone}, ${tone - 8}, ${tone - 24})`, x + 2, (row * h) / rows + 2, w / columns - 4, h / rows - 4)
    }
  }
  speckle(c, w, h, { count: 5000, size: 2, random, colors: ['rgba(255,255,255,0.12)', 'rgba(60,50,40,0.1)'] })
}, { repeat })

/** A handful of leaves on a clear background. */
export const leaves = () => paint(256, 256, (c, w) => {
  const random = createRandom(67)
  const greens = ['#4d6b34', '#5f7f3f', '#3f5a2c', '#76924c', '#8aa35c']
  for (let i = 0; i < 130; i += 1) {
    const [angle, reach] = [random() * Math.PI * 2, Math.sqrt(random()) * w * 0.42]
    c.fillStyle = greens[Math.floor(random() * greens.length)]
    c.beginPath()
    c.ellipse(w / 2 + Math.cos(angle) * reach, w / 2 + Math.sin(angle) * reach,
      9 + random() * 8, 3.5 + random() * 3, random() * Math.PI, 0, Math.PI * 2)
    c.fill()
  }
})

const fitText = (c, text, { x, y, size, weight, maxWidth }) => {
  c.font = `${weight} ${size}px ${FONT}`
  const scale = Math.min(1, maxWidth / c.measureText(text).width)
  c.font = `${weight} ${size * scale}px ${FONT}`
  c.fillText(text, x, y)
}

/** A hospital board in Hindi and English. */
const SIGN = { yellow: ['#ffc31f', '#15171a'], black: ['#1b1e22', '#ffc31f'], red: ['#c4201b', '#fff'] }

/** Black on yellow, like the boards at an Indian railway station. */
export const signBoard = (hindi, english, kind = 'yellow') => paint(1024, 288, (c, w, h) => {
  const [background, ink] = SIGN[kind]
  fill(c, background, 0, 0, w, h)
  c.strokeStyle = ink
  c.lineWidth = 7
  c.strokeRect(16, 16, w - 32, h - 32)
  c.fillStyle = ink
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  fitText(c, hindi, { x: w / 2, y: h * 0.39, size: 116, weight: 700, maxWidth: w - 90 })
  fitText(c, english, { x: w / 2, y: h * 0.77, size: 56, weight: 500, maxWidth: w - 90 })
})

const PLATES = { columns: 16, rows: 32 }

/** Door numbers of the whole hospital in one picture. `areaOf(i)` is the part with number i. */
export const numberPlates = (numbers) => {
  const texture = paint(2048, 2048, (c, w, h) => {
    const [width, height] = [w / PLATES.columns, h / PLATES.rows]
    fill(c, SIGN.black[0], 0, 0, w, h)
    c.fillStyle = '#fff'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = `700 44px ${FONT}`
    numbers.forEach((number, i) => c.fillText(number,
      ((i % PLATES.columns) + 0.5) * width, (Math.floor(i / PLATES.columns) + 0.53) * height))
  })
  const areaOf = (i) => {
    const [column, row] = [i % PLATES.columns, Math.floor(i / PLATES.columns)]
    return {
      u0: column / PLATES.columns, u1: (column + 1) / PLATES.columns,
      v0: 1 - (row + 1) / PLATES.rows, v1: 1 - row / PLATES.rows,
    }
  }
  return { texture, areaOf }
}

/** The light around a lamp, white in the middle. */
export const glow = () => paint(128, 128, (c, w) => {
  const gradient = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2)
  ;[[0, 1], [0.12, 0.5], [0.35, 0.16], [0.7, 0.035], [1, 0]].forEach(([at, alpha]) =>
    gradient.addColorStop(at, `rgba(255,255,255,${alpha})`))
  c.fillStyle = gradient
  c.fillRect(0, 0, w, w)
})

/** A window with the light on, seen from outside. */
export const litWindow = () => paint(WINDOW.right - WINDOW.left, Math.round(WINDOW.bottom - WINDOW.top), (c, w, h) => {
  const gradient = c.createLinearGradient(0, 0, 0, h)
  gradient.addColorStop(0, '#ffe9b8')
  gradient.addColorStop(1, '#f2a648')
  c.fillStyle = gradient
  c.fillRect(0, 0, w, h)
  fill(c, 'rgba(120, 60, 20, 0.35)', 0, 0, w * 0.2, h) // a curtain
  fill(c, 'rgba(120, 60, 20, 0.22)', w * 0.86, 0, w * 0.14, h)
  ;[0.33, 0.66].forEach((x) => fill(c, '#5a4630', w * x - 3, 0, 6, h))
  fill(c, '#5a4630', 0, h * 0.3, w, 5)
})

/** How thick the mist is: black is clear air, white is thick. */
export const mist = () => paint(512, 512, (c, w, h) => {
  const random = createRandom(31)
  fill(c, '#000', 0, 0, w, h)
  for (let i = 0; i < 46; i += 1) {
    const angle = random() * Math.PI * 2
    const reach = random() * w * 0.27
    softSpot(c, w / 2 + Math.cos(angle) * reach, w / 2 + Math.sin(angle) * reach * 0.55,
      60 + random() * 70, 'rgba(255,255,255,0.1)')
  }
})
