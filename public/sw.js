const CACHE_NAME = 'veloshift-static-v2';

const getScopeUrl = () => {
  const scope =
    (self.registration && self.registration.scope) ||
    new URL('./', self.location.href).href;
  return scope.endsWith('/') ? scope : `${scope}/`;
};

const toScopeUrl = (relativePath) => new URL(relativePath, getScopeUrl()).href;

const getAppShell = () => [
  toScopeUrl('./'),
  toScopeUrl('./index.html'),
  toScopeUrl('./manifest.webmanifest'),
  toScopeUrl('./icon.svg'),
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(getAppShell()))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const scopeUrl = getScopeUrl();
  if (!url.href.startsWith(scopeUrl)) return;

  const scopePath = new URL(scopeUrl).pathname;
  const relativePath = url.pathname.slice(scopePath.length);

  // Never intercept Vite dev server / HMR requests
  if (
    relativePath.startsWith('@') ||
    relativePath.startsWith('src/') ||
    relativePath.startsWith('node_modules/')
  ) {
    return;
  }

  const indexUrl = toScopeUrl('./index.html');
  const rootUrl = toScopeUrl('./');

  // Navigation requests: network-first with cached index.html offline fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(indexUrl, copy));
          }
          return response;
        })
        .catch(() =>
          caches
            .match(indexUrl)
            .then((cached) => cached || caches.match(rootUrl)),
        ),
    );
    return;
  }

  // Static assets: cache-first, populate cache on miss
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    }),
  );
});
