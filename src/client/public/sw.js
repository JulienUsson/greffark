const CACHE = 'greffark-v2';
const SHELL = '/';

const assetsOf = (html) => [...new Set(html.match(/\/assets\/[^"'\s)]+/g) || [])];

async function store(response) {
  const html = await response.clone().text();
  const cache = await caches.open(CACHE);
  const missing = [];
  for (const path of assetsOf(html)) if (!(await cache.match(path))) missing.push(path);
  await cache.addAll(missing);
  await cache.put(SHELL, response);
  return html;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    fetch(SHELL, { cache: 'no-store' }).then((response) => {
      if (!response.ok) throw new Error(`shell ${response.status}`);
      return store(response);
    }),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function prune(html) {
  const used = new Set(assetsOf(html));
  const cache = await caches.open(CACHE);
  for (const request of await cache.keys()) {
    const path = new URL(request.url).pathname;
    if (path.startsWith('/assets/') && /\.(js|css)$/.test(path) && !used.has(path)) await cache.delete(request);
  }
}

async function navigate(request) {
  try {
    const response = await fetch(request);
    if (response.ok && (response.headers.get('content-type') || '').includes('text/html')) {
      store(response.clone())
        .then(prune)
        .catch(() => undefined);
    }
    return response;
  } catch {
    const cached = await caches.match(SHELL);
    if (cached) return cached;
    throw new Error('offline');
  }
}

async function asset(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(CACHE);
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(navigate(request));
    return;
  }
  if (url.pathname.startsWith('/assets/') || /\.(svg|png|ico|webmanifest|woff2?)$/.test(url.pathname)) event.respondWith(asset(request));
});
