/**
 * Handler Serverless Consolidado Vercel (1/12 Serverless Functions)
 * Centraliza todas as rotas de API de catálogo JSON e fallback 404.
 * As páginas HTML dos consoles e players são servidas diretamente como arquivos estáticos pela Vercel.
 */

// Catálogos JSON
const catalogs = {
  snes: JSON.stringify(require('../snes-games.json')),
  ps1: JSON.stringify(require('../ps1-games.json')),
  neogeo: JSON.stringify(require('../neogeo-games.json')),
  n64: JSON.stringify(require('../n64-games.json')),
  nes: JSON.stringify(require('../nes-games.json')),
  gameboy: JSON.stringify(require('../gameboy-games.json')),
  gbc: JSON.stringify(require('../gbc-games.json')),
  gba: JSON.stringify(require('../gba-games.json')),
  sega: JSON.stringify(require('../sega-games.json')),
  dreamcast: JSON.stringify(require('../dreamcast-games.json')),
  psp: JSON.stringify(require('../psp-games.json')),
};

const page404 = require('../lib/html-bundles/page-404-data.cjs');

const ROUTE_MAP = {
  // APIs de catálogo JSON
  '/api/snes': { type: 'json', body: catalogs.snes },
  '/snes-games.json': { type: 'json', body: catalogs.snes },
  '/api/ps1': { type: 'json', body: catalogs.ps1 },
  '/ps1-games.json': { type: 'json', body: catalogs.ps1 },
  '/api/neogeo': { type: 'json', body: catalogs.neogeo },
  '/neogeo-games.json': { type: 'json', body: catalogs.neogeo },
  '/api/n64': { type: 'json', body: catalogs.n64 },
  '/n64-games.json': { type: 'json', body: catalogs.n64 },
  '/api/nes': { type: 'json', body: catalogs.nes },
  '/nes-games.json': { type: 'json', body: catalogs.nes },
  '/api/gameboy': { type: 'json', body: catalogs.gameboy },
  '/gameboy-games.json': { type: 'json', body: catalogs.gameboy },
  '/api/gbc': { type: 'json', body: catalogs.gbc },
  '/gbc-games.json': { type: 'json', body: catalogs.gbc },
  '/api/gba': { type: 'json', body: catalogs.gba },
  '/gba-games.json': { type: 'json', body: catalogs.gba },
  '/api/sega': { type: 'json', body: catalogs.sega },
  '/sega-games.json': { type: 'json', body: catalogs.sega },
  '/api/dreamcast': { type: 'json', body: catalogs.dreamcast },
  '/dreamcast-games.json': { type: 'json', body: catalogs.dreamcast },
  '/api/psp': { type: 'json', body: catalogs.psp },
  '/psp-games.json': { type: 'json', body: catalogs.psp },

  // Página 404 Interativa (Neon Runner)
  '/404': { type: 'html', body: page404 },
  '/404.html': { type: 'html', body: page404 },

  // Status / Gateway Info
  '/': { type: 'json', body: JSON.stringify({ status: 'ok', service: 'Arcade Continue Serverless Gateway' }) },
  '/api': { type: 'json', body: JSON.stringify({ status: 'ok', service: 'Arcade Continue Serverless Gateway' }) },
  '/api/index': { type: 'json', body: JSON.stringify({ status: 'ok', service: 'Arcade Continue Serverless Gateway' }) },
  '/api/index.js': { type: 'json', body: JSON.stringify({ status: 'ok', service: 'Arcade Continue Serverless Gateway' }) },
};

function normalizePath(val) {
  if (!val || typeof val !== 'string') return '';
  let p = val.split('?')[0].trim().toLowerCase();
  if (!p.startsWith('/')) p = '/' + p;
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
  return p;
}

function resolveRoute(req) {
  const candidates = [];

  // 1. Query parameter ?route=... ou ?path=...
  if (req.query) {
    if (req.query.route) candidates.push(req.query.route);
    if (req.query.path) candidates.push(req.query.path);
  }

  // 2. Query param extraído de req.url
  if (req.url && req.url.includes('?')) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      if (parsed.searchParams.has('route')) candidates.push(parsed.searchParams.get('route'));
      if (parsed.searchParams.has('path')) candidates.push(parsed.searchParams.get('path'));
    } catch (_) {}
  }

  // 3. Cabeçalhos de rewrite da Vercel
  if (req.headers) {
    if (req.headers['x-matched-path']) candidates.push(req.headers['x-matched-path']);
    if (req.headers['x-now-route-matches']) candidates.push(req.headers['x-now-route-matches']);
    if (req.headers['x-rewrite-url']) candidates.push(req.headers['x-rewrite-url']);
  }

  // 4. Pathname de req.url
  if (req.url) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      candidates.push(parsed.pathname);
    } catch (_) {
      candidates.push(req.url.split('?')[0]);
    }
  }

  // Encontra primeiro candidato que existe no ROUTE_MAP
  for (const c of candidates) {
    const normalized = normalizePath(c);
    if (normalized && ROUTE_MAP[normalized]) {
      return normalized;
    }
  }

  // Fallback para primeiro candidato normalizado
  for (const c of candidates) {
    const normalized = normalizePath(c);
    if (normalized) return normalized;
  }

  return '/api';
}

module.exports = (req, res) => {
  // Cabeçalhos globais obrigatórios para isolamento cross-origin e cache
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const targetPath = resolveRoute(req);
  const route = ROUTE_MAP[targetPath];

  if (!route) {
    res.statusCode = 404;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(page404);
    return;
  }

  if (route.type === 'html') {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
  } else {
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=86400, stale-while-revalidate=604800');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
  }

  if (req.method === 'HEAD') {
    res.statusCode = 200;
    res.end();
    return;
  }

  res.statusCode = 200;
  res.end(route.body);
};
