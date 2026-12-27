/* ============================================================================
 * Continue? — Service Worker (PWA Seguro para Emuladores WASM e ROMs Grandes)
 * ============================================================================ */

const CACHE_NAME = 'continue-pwa-v5';

// Precache leve: apenas o shell básico da interface (NUNCA ROMs, ISOs ou WASM)
const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.json',
  '/assets/storage-config.js',
  '/assets/gamepad-profiles.js',
  '/assets/gamepad-runtime.js',
  '/assets/gamepad-mapper-ui.js',
  '/assets/controllers-panel.css',
  '/assets/controllers-panel.js',
  '/assets/gamepad-mapper.js',
  '/assets/virtual-gamepad.css',
  '/assets/virtual-gamepad.js',
  '/assets/save-manager.css',
  '/assets/save-manager.js',
  '/assets/player-save-bridge.js',
  '/assets/pwa-install.js',
  '/assets/retro-bg.js',
  '/assets/continue-logo.png',
  '/assets/icons/icon-192.png',
  '/assets/icons/icon-512.png'
];

// Extensões pesadas de mídia, ROMs, discos e cores WASM que NUNCA devem ser interceptadas
const HEAVY_MEDIA_OR_ROM_EXT = /\.(iso|chd|cso|bin|cue|pbp|zip|7z|rar|gz|z64|n64|v64|rom|smc|sfc|gb|gbc|gba|gen|md|gdi|cdi|wasm|data|mem|mp4|webm|mp3|ogg|wav)$/i;

// Diretórios de ROMs locais e cores emulador que passam direto para a rede
const ROM_OR_CORE_PATH = /^\/(Super%20nintendo|Super nintendo|ps1|ps1-retro|PlayStation|neogeo|n64|gameboy|gbc|gba|sega|segagenisi|dreamcast|psp|lib\/cores)\//i;

// Assets leves da UI elegíveis para Stale-While-Revalidate
const LIGHT_UI_ASSET_PATH = /^\/(assets\/(storage-config\.js|controllers-panel\.(js|css)|gamepad-profiles\.js|gamepad-runtime\.js|gamepad-mapper-ui\.js|gamepad-mapper\.js|virtual-gamepad\.(js|css)|save-manager\.(js|css)|player-save-bridge\.js|pwa-install\.js|retro-bg\.js|zt-promo\.(js|css)|continue-logo\.png|icons\/.+)|favicon.*\.(ico|png)|apple-touch-icon\.png)$/i;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          APP_SHELL.map((url) =>
            cache.add(new Request(url, { cache: 'reload' })).catch(() => null)
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isCacheableResponse(response) {
  return Boolean(
    response &&
    response.ok &&
    response.status === 200 &&
    response.type === 'basic'
  );
}

self.addEventListener('fetch', (event) => {
  const request = event.request;

  // 1. Apenas GET
  if (request.method !== 'GET') return;

  // 2. Nunca interceptar requisições com HTTP Range (streaming de ISOs/CHDs/mídia)
  if (request.headers.has('range')) return;

  // 3. Evita erro de Chromium em only-if-cached cross-origin
  if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // 4. NUNCA interceptar origens externas (Cloudflare R2, EmulatorJS CDN, Google Fonts, etc.)
  if (url.origin !== self.location.origin) return;

  // 5. Nunca interceptar o próprio SW, coi-serviceworker ou endpoints internos da Vercel
  if (
    url.pathname === '/sw.js' ||
    url.pathname === '/coi-serviceworker.js' ||
    url.pathname.startsWith('/_vercel/')
  ) {
    return;
  }

  // 6. REGRA CRÍTICA: Nunca interceptar ROMs, ISOs, discos, WASM ou mídia pesada
  if (HEAVY_MEDIA_OR_ROM_EXT.test(url.pathname) || ROM_OR_CORE_PATH.test(url.pathname)) {
    return;
  }

  // 7. Navegação HTML + catálogos JSON/API + manifest: Network-First com fallback para cache
  const isNavigation = request.mode === 'navigate';
  const isCatalogOrManifest =
    url.pathname.startsWith('/api/') ||
    /-games\.json$/i.test(url.pathname) ||
    url.pathname === '/manifest.json';

  if (isNavigation || isCatalogOrManifest) {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (isCacheableResponse(networkResponse)) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return networkResponse;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          if (isNavigation) {
            const shellFallback = await caches.match('/index.html');
            if (shellFallback) return shellFallback;
          }
          return new Response('Sem conexão no momento.', {
            status: 503,
            statusText: 'Service Unavailable',
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          });
        })
    );
    return;
  }

  // 8. Assets leves da interface (JS, CSS, ícones): Stale-While-Revalidate
  if (LIGHT_UI_ASSET_PATH.test(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = (await cache.match(request)) || (await cache.match(url.pathname));
        const networkPromise = fetch(request)
          .then((networkResponse) => {
            if (isCacheableResponse(networkResponse)) {
              cache.put(request, networkResponse.clone()).catch(() => {});
            }
            return networkResponse;
          })
          .catch(() => cached);

        return cached || networkPromise;
      })
    );
    return;
  }

  // 9. Demais recursos (ex.: centenas de capas em /assets/covers/): passam direto para a rede / cache HTTP
});
