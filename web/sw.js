const CACHE = 'topend-@build.commit@';
const SHELL = [
  '/',
  '/index.html',
  '/css/kit.css',
  '/js/app.js',
  '/js/signin.js',
  '/js/shell.js',
  '/js/today.js',
  '/js/weigh.js',
  '/js/sleep.js',
  '/js/week.js',
  '/js/plans.js',
  '/js/plan-form.js',
  '/js/day-plan.js',
  '/js/rules.js',
  '/js/goals.js',
  '/js/goal-forms.js',
  '/js/dependency.js',
  '/js/track-form.js',
  '/js/care.js',
  '/js/log.js',
  '/js/nutrition.js',
  '/js/pending.js',
  '/js/onboarding.js',
  '/js/settings.js',
  '/js/garmin.js',
  '/fonts/Geist-Variable.woff2',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
];
const NETWORK_ONLY = [/^\/api(\/|$)/, /^\/oauth2(\/|$)/, /^\/login(\/|$)/, /^\/logout$/];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL.map(p => new Request(p, {cache: 'reload'})))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('topend-') && k !== CACHE).map(k => caches.delete(k)))));
});

function cacheKey(request) {
  if (request.method !== 'GET') return null;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return null;
  if (NETWORK_ONLY.some(p => p.test(url.pathname))) return null;
  if (request.mode === 'navigate') return url.pathname === '/' || url.pathname === '/index.html' ? '/' : null;
  return SHELL.includes(url.pathname) ? url.pathname : null;
}

self.addEventListener('fetch', event => {
  const key = cacheKey(event.request);
  if (!key) return;
  event.respondWith(caches.open(CACHE).then(cache => cache.match(key)).then(hit => hit || fetch(event.request)));
});
