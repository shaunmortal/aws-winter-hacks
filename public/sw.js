// Network first, so visitors get the newest map. The saved copy is used when offline.
const CACHE = 'wayfinder-v4'
const APP_FILES = [
  '/', '/styles.css', '/app.js', '/panels.js', '/guide.js', '/plan.js', '/rooms.js', '/building.js', '/directions.js', '/map.js',
  '/media.js', '/route.js', '/search.js', '/strings.js', '/icon.svg', '/icons.svg',
  '/app.webmanifest', '/walk-path.js', '/floor-plan.js', '/scene.js', '/scene-building.js',
  '/scene-labels.js', '/scene-outdoors.js', '/scene-rooms.js', '/scene-route.js',
  '/scene-shapes.js', '/scene-textures.js', '/vendor/three.js',
]

self.addEventListener('install', (event) => {
  self.skipWaiting() // or an old saved copy would answer until every tab is closed
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(APP_FILES)))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((names) =>
    Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name)))))
})

self.addEventListener('fetch', (event) => {
  const { pathname, origin } = new URL(event.request.url)
  const isAppFile = event.request.method === 'GET' && origin === location.origin &&
    !pathname.startsWith('/api/')
  if (!isAppFile) return
  // ignoreSearch: a QR link such as /?at=g07 is the same page as /
  event.respondWith(fetch(event.request).catch(async () =>
    (await caches.match(event.request, { ignoreSearch: true })) ?? Response.error()))
})
