// Every surface is painted here on a canvas, so there are no image files to download.
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from './vendor/three.js'

const FONT = 'system-ui, "Noto Sans Devanagari", sans-serif'

/** Same seed, same numbers: the hospital looks the same on every visit. */
export const createRandom = (seed) => {
  let value = seed
  return () => {
    value = (value * 16807) % 2147483647
    return value / 2147483647
  }
}

const paint = (width, height, draw, { repeat, isColor = true } = {}) => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d'), width, height)
  const texture = new CanvasTexture(canvas)
  texture.anisotropy = 8
  if (isColor) texture.colorSpace = SRGBColorSpace
  if (repeat) {
    texture.wrapS = RepeatWrapping
    texture.wrapT = RepeatWrapping
    texture.repeat.set(...repeat)
  }
  return texture
}

const speckle = (c, w, h, { count, size, colors, random }) => {
  for (let i = 0; i < count; i += 1) {
    c.fillStyle = colors[Math.floor(random() * colors.length)]
    c.fillRect(random() * w, random() * h, 0.5 + random() * size, 0.5 + random() * size)
  }
}

const softSpot = (c, x, y, radius, color) => {
  const gradient = c.createRadialGradient(x, y, 0, x, y, radius)
  gradient.addColorStop(0, color)
  gradient.addColorStop(1, 'transparent')
  c.fillStyle = gradient
  c.fillRect(x - radius, y - radius, radius * 2, radius * 2)
}

const verticalFade = (c, w, h, stops) => {
  const gradient = c.createLinearGradient(0, 0, 0, h)
  stops.forEach(([at, color]) => gradient.addColorStop(at, color))
  c.fillStyle = gradient
  c.fillRect(0, 0, w, h)
}

/** Polished stone floor, 2.5 m across. */
export const terrazzo = () => paint(1024, 1024, (c, w, h) => {
  c.fillStyle = '#b9b2a4'
  c.fillRect(0, 0, w, h)
  speckle(c, w, h, {
    count: 16000, size: 4, random: createRandom(7),
    colors: ['#8d8679', '#d8d2c6', '#6f6a61', '#c9b79a', '#e6e1d8'],
  })
  c.fillStyle = 'rgba(70, 64, 56, 0.55)'
  for (let i = 0; i < 4; i += 1) {
    c.fillRect((i * w) / 4, 0, 2, h)
    c.fillRect(0, (i * h) / 4, w, 2)
  }
})

/** Hospital wall, 2.5 m by 3.4 m: cream paint above, washable green below. */
export const hospitalWall = () => paint(512, 696, (c, w, h) => {
  const random = createRandom(11)
  const dado = h * 0.62
  c.fillStyle = '#ddd4c0'
  c.fillRect(0, 0, w, h)
  c.fillStyle = '#5d8279'
  c.fillRect(0, dado, w, h - dado)
  c.fillStyle = '#3c5a53'
  c.fillRect(0, dado - 5, w, 9)
  c.fillStyle = '#3a3632'
  c.fillRect(0, h - 26, w, 26)
  for (let i = 0; i < 40; i += 1) {
    softSpot(c, random() * w, random() * h, 40 + random() * 90, 'rgba(60, 50, 35, 0.05)')
  }
  verticalFade(c, w, h, [
    [0, 'rgba(0,0,0,0.28)'], [0.14, 'rgba(0,0,0,0)'], [0.8, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.4)'],
  ])
})

export const ceiling = () => paint(256, 256, (c, w, h) => {
  c.fillStyle = '#cfcabf'
  c.fillRect(0, 0, w, h)
  speckle(c, w, h, { count: 900, size: 2, random: createRandom(5), colors: ['#b3ada1', '#dcd8cf'] })
  c.strokeStyle = '#8f8a80'
  c.lineWidth = 4
  for (let i = 0; i <= 4; i += 1) {
    c.strokeRect((i * w) / 4, 0, 0, h)
    c.strokeRect(0, (i * h) / 4, w, 0)
  }
})

export const wood = () => paint(256, 512, (c, w, h) => {
  const random = createRandom(23)
  c.fillStyle = '#6b4a30'
  c.fillRect(0, 0, w, h)
  for (let i = 0; i < 220; i += 1) {
    c.fillStyle = `rgba(${random() > 0.5 ? '30,16,8' : '160,116,78'}, ${0.04 + random() * 0.1})`
    c.fillRect(random() * w, 0, 1 + random() * 3, h)
  }
  c.fillStyle = '#12181b'
  c.fillRect(w * 0.6, h * 0.14, w * 0.2, h * 0.26)
  c.fillStyle = '#b9bcbd'
  c.fillRect(w * 0.1, h * 0.52, w * 0.14, h * 0.025)
})

/** Grey noise for wet ground and weathered concrete. */
export const grain = (seed, { base, spots, repeat, isColor }) => paint(1024, 1024, (c, w, h) => {
  const random = createRandom(seed)
  c.fillStyle = base
  c.fillRect(0, 0, w, h)
  for (let i = 0; i < 260; i += 1) {
    const [x, y, radius] = [random() * w, random() * h, 30 + random() * 130]
    // Repeated past every edge, so tiles join without a visible seam.
    for (const dx of [-w, 0, w]) {
      for (const dy of [-h, 0, h]) softSpot(c, x + dx, y + dy, radius, spots[i % spots.length])
    }
  }
  speckle(c, w, h, {
    count: 12000, size: 2.5, random, colors: ['rgba(255,255,255,0.05)', 'rgba(0,0,0,0.12)'],
  })
}, { repeat, isColor })

const FACADE = { width: 512, height: 538, left: 62, top: 78, right: 450, bottom: 388 }

/** One outside wall panel, 4 m wide. Returns the colour and the light coming out of the window. */
export const facadePanel = (seed, isLit) => {
  const random = createRandom(seed)
  const { left, top, right, bottom } = FACADE
  const drawWindow = (c, glass) => {
    c.fillStyle = glass
    c.fillRect(left, top, right - left, bottom - top)
  }
  const map = paint(FACADE.width, FACADE.height, (c, w, h) => {
    c.fillStyle = '#8b8780'
    c.fillRect(0, 0, w, h)
    for (let i = 0; i < 60; i += 1) {
      softSpot(c, random() * w, random() * h, 30 + random() * 100, 'rgba(40, 38, 34, 0.1)')
    }
    for (let i = 0; i < 14; i += 1) {
      c.fillStyle = 'rgba(30, 28, 25, 0.12)'
      c.fillRect(left + random() * (right - left), bottom, 2 + random() * 5, 40 + random() * 110)
    }
    c.fillStyle = '#5f5b55'
    c.fillRect(left - 14, bottom, right - left + 28, 14)
    c.fillRect(0, 0, w, 10)
    drawWindow(c, isLit ? '#4a3a26' : '#0c1318')
    c.fillStyle = '#23282b'
    c.fillRect((left + right) / 2 - 5, top, 10, bottom - top)
    c.fillRect(left, top + 92, right - left, 8)
  })
  const light = paint(FACADE.width, FACADE.height, (c, w, h) => {
    c.fillStyle = '#000'
    c.fillRect(0, 0, w, h)
    if (!isLit) return
    const gradient = c.createLinearGradient(0, top, 0, bottom)
    gradient.addColorStop(0, '#ffe0b0')
    gradient.addColorStop(1, '#a86a32')
    drawWindow(c, gradient)
    for (let x = left; x < right; x += 9) {
      c.fillStyle = `rgba(60, 30, 10, ${random() * 0.4})`
      c.fillRect(x, top, 6, bottom - top)
    }
    c.fillStyle = '#000'
    c.fillRect((left + right) / 2 - 5, top, 10, bottom - top)
    c.fillRect(left, top + 92, right - left, 8)
  })
  return { map, light }
}

const fitText = (c, text, { x, y, size, weight, maxWidth }) => {
  c.font = `${weight} ${size}px ${FONT}`
  const scale = Math.min(1, maxWidth / c.measureText(text).width)
  c.font = `${weight} ${size * scale}px ${FONT}`
  c.fillText(text, x, y)
}

/** A hanging hospital board in Hindi and English. */
export const signBoard = (hindi, english, background = '#0b3f6f') => paint(1024, 288, (c, w, h) => {
  c.fillStyle = background
  c.fillRect(0, 0, w, h)
  c.strokeStyle = 'rgba(255,255,255,0.85)'
  c.lineWidth = 6
  c.strokeRect(14, 14, w - 28, h - 28)
  c.fillStyle = '#fff'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  fitText(c, hindi, { x: w / 2, y: h * 0.39, size: 116, weight: 700, maxWidth: w - 90 })
  fitText(c, english, { x: w / 2, y: h * 0.77, size: 56, weight: 500, maxWidth: w - 90 })
})

/** Floating name for the start and the destination. Width is four times the height. */
export const nameTag = (text, accent) => paint(1024, 256, (c, w, h) => {
  c.fillStyle = 'rgba(8, 14, 20, 0.86)'
  c.beginPath()
  c.roundRect(8, 40, w - 16, h - 80, 88)
  c.fill()
  c.lineWidth = 8
  c.strokeStyle = accent
  c.stroke()
  c.fillStyle = '#fff'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  fitText(c, text, { x: w / 2, y: h / 2 + 4, size: 100, weight: 700, maxWidth: w - 140 })
})

export const glow = () => paint(256, 256, (c, w) => {
  softSpot(c, w / 2, w / 2, w / 2, 'rgba(255,255,255,0.55)')
  softSpot(c, w / 2, w / 2, w / 5, 'rgba(255,255,255,0.9)')
})

export const mist = () => paint(512, 512, (c, w) => {
  const random = createRandom(31)
  for (let i = 0; i < 46; i += 1) {
    const angle = random() * Math.PI * 2
    const reach = random() * w * 0.27
    softSpot(c, w / 2 + Math.cos(angle) * reach, w / 2 + Math.sin(angle) * reach * 0.55,
      60 + random() * 70, 'rgba(255,255,255,0.1)')
  }
})
