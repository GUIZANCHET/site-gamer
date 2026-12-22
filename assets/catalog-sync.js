/**
 * Continue? — Fonte Única de Dados do Catálogo, Favoritos Globais e Busca NFD
 * Lê os 10 *-games.json da raiz (com fallback para /api/<console>), sincroniza
 * todos os contadores via data-attributes, unifica favoritos globais (com migração
 * dos IDs antigos do N64), oferece busca sem acento (NFD) com apelidos e controla
 * o estado de overflow ("deslize →") do menu superior.
 */
(function () {
  'use strict';

  var FAV_KEY = 'continue_favorites_v1';

  var CONSOLES = [
    {
      key: 'snes',
      system: 'SNES',
      pill: 'snes',
      label: 'Super Nintendo',
      shortLabel: 'SNES',
      json: 'snes-games.json',
      api: '/api/snes',
      page: 'snes.html',
      player: 'snes-player.html',
      hwReq: 'light',
      hwText: 'Leve'
    },
    {
      key: 'ps1',
      system: 'PS1',
      pill: 'ps1',
      label: 'PlayStation 1',
      shortLabel: 'PS1',
      json: 'ps1-games.json',
      api: '/api/ps1',
      page: 'ps1.html',
      player: 'ps1-player.html',
      hwReq: 'medium',
      hwText: '3D Médio'
    },
    {
      key: 'neogeo',
      system: 'NEOGEO',
      pill: 'neogeo',
      label: 'Neo Geo',
      shortLabel: 'Neo Geo',
      json: 'neogeo-games.json',
      api: '/api/neogeo',
      page: 'neogeo.html',
      player: 'neogeo-player.html',
      hwReq: 'light',
      hwText: 'Leve'
    },
    {
      key: 'n64',
      system: 'N64',
      pill: 'n64',
      label: 'Nintendo 64',
      shortLabel: 'N64',
      json: 'n64-games.json',
      api: '/api/n64',
      page: 'n64.html',
      player: 'n64-player.html',
      hwReq: 'medium',
      hwText: '3D Médio'
    },
    {
      key: 'gameboy',
      system: 'GAMEBOY',
      pill: 'gameboy',
      label: 'Game Boy',
      shortLabel: 'Game Boy',
      json: 'gameboy-games.json',
      api: '/api/gameboy',
      page: 'gameboy.html',
      player: 'gameboy-player.html',
      hwReq: 'light',
      hwText: 'Leve'
    },
    {
      key: 'gbc',
      system: 'GBC',
      pill: 'gbc',
      label: 'Game Boy Color',
      shortLabel: 'GBC',
      json: 'gbc-games.json',
      api: '/api/gbc',
      page: 'gbc.html',
      player: 'gbc-player.html',
      hwReq: 'light',
      hwText: 'Leve'
    },
    {
      key: 'gba',
      system: 'GBA',
      pill: 'gba',
      label: 'Game Boy Advance',
      shortLabel: 'GBA',
      json: 'gba-games.json',
      api: '/api/gba',
      page: 'gba.html',
      player: 'gba-player.html',
      hwReq: 'light',
      hwText: 'Leve'
    },
    {
      key: 'sega',
      system: 'SEGA',
      pill: 'sega',
      label: 'Mega Drive',
      shortLabel: 'Mega Drive',
      json: 'sega-games.json',
      api: '/api/sega',
      page: 'sega.html',
      player: 'sega-player.html',
      hwReq: 'light',
      hwText: 'Leve'
    },
    {
      key: 'dreamcast',
      system: 'DREAMCAST',
      pill: 'dreamcast',
      label: 'Dreamcast',
      shortLabel: 'Dreamcast',
      json: 'dreamcast-games.json',
      api: '/api/dreamcast',
      page: 'dreamcast.html',
      player: 'dreamcast-player.html',
      hwReq: 'heavy',
      hwText: '128-Bit Exp.'
    },
    {
      key: 'psp',
      system: 'PSP',
      pill: 'psp',
      label: 'PSP',
      shortLabel: 'PSP',
      json: 'psp-games.json',
      api: '/api/psp',
      page: 'psp.html',
      player: 'psp-player.html',
      hwReq: 'heavy',
      hwText: '3D Avançado'
    }
  ];

  var CONSOLE_BY_KEY = {};
  var CONSOLE_BY_SYSTEM = {};
  CONSOLES.forEach(function (c) {
    CONSOLE_BY_KEY[c.key] = c;
    CONSOLE_BY_SYSTEM[c.system] = c;
  });

  // Migração de IDs antigos (ex.: nomes de arquivo .z64 usados na vitrine antiga da Home)
  var LEGACY_FAV_ID_MAP = {
    'super-mario-64.z64': 'Super Mario 64 (BR)',
    'zelda-ocarina-of-time-redux.z64': 'The Legend of Zelda: Ocarina of Time Redux (BR)',
    'zelda-ocarina-of-time-master-quest.z64': 'The Legend of Zelda: Ocarina of Time - Master Quest (BR)',
    'zelda-majoras-mask.z64': "The Legend of Zelda: Majora's Mask (BR) (Widescreen)",
    'mario-kart-64.z64': 'Mario Kart 64 (BR)',
    'conker-bad-fur-day.z64': "Conker's Bad Fur Day (BR) (Sem Censura)",
    'diddy-kong-racing.z64': 'Diddy Kong Racing (BR)',
    'turok-2-seeds-of-evil.z64': 'Turok 2: Seeds of Evil (EUR)',
    'goldeneye-007.z64': 'GoldenEye 007 (BR)',
    'banjo-kazooie.z64': 'Banjo-Kazooie (BR)',
    'pokemon-stadium.z64': 'Pokémon Stadium (BR)',
    'doom-64.z64': 'DOOM 64 (BR)'
  };

  // Apelidos populares para busca tolerante
  var SEARCH_ALIASES = {
    gta: ['grand theft auto', 'vice city'],
    kof: ['king of fighters', 'kof'],
    dkc: ['donkey kong country', 'donkey kong'],
    dkc2: ['donkey kong country 2', 'donkey kong 2'],
    dkc3: ['donkey kong country 3'],
    dk: ['donkey kong'],
    smw: ['super mario world'],
    mk: ['mortal kombat', 'mario kart'],
    sf: ['street fighter'],
    sf2: ['street fighter ii', 'street fighter 2'],
    ctr: ['crash team racing'],
    sotn: ['symphony of the night', 'castlevania'],
    oot: ['ocarina of time', 'zelda'],
    mvc: ['marvel vs capcom'],
    mvc2: ['marvel vs capcom 2'],
    thps: ['tony hawk'],
    nfs: ['need for speed'],
    ff: ['final fantasy', 'fatal fury'],
    mm: ['mega man', 'megaman'],
    megaman: ['mega man', 'megaman'],
    spiderman: ['spider man', 'spider 2', 'homem aranha'],
    aranha: ['spider man', 'spider 2', 'homem aranha'],
    futebol: ['futebol', 'soccer', 'football', 'fifa', 'campeonato brasileiro'],
    codebreaker: ['codemaster', 'code breaker']
  };

  var cacheByConsole = {};
  var promiseByConsole = {};
  var allLoadedPromise = null;
  var counts = {};
  var featuredCounts = {};
  var gamesByName = {};
  var gamesByUrlFile = {};
  var isReady = false;

  function normalizeText(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function buildSearchHaystack(item) {
    if (!item) return '';
    if (typeof item === 'string') return normalizeText(item);
    var meta = CONSOLE_BY_KEY[item.consoleKey] || CONSOLE_BY_SYSTEM[item.system] || null;
    var parts = [
      item.title || '',
      item.name || '',
      item.id || '',
      item.genre || '',
      item.region || '',
      item.system || '',
      item.keywords || '',
      meta ? meta.label : '',
      meta ? meta.shortLabel : ''
    ];
    return normalizeText(parts.join(' '));
  }

  function matchesSearch(item, rawQuery) {
    var normQuery = normalizeText(rawQuery);
    if (!normQuery) return true;

    var hay = buildSearchHaystack(item);
    if (!hay) return false;
    if (hay.indexOf(normQuery) !== -1) return true;

    var compactKey = normQuery.replace(/\s+/g, '');
    if (SEARCH_ALIASES[compactKey]) {
      var fullAliases = SEARCH_ALIASES[compactKey];
      for (var a = 0; a < fullAliases.length; a++) {
        if (hay.indexOf(normalizeText(fullAliases[a])) !== -1) return true;
      }
    }

    var tokens = normQuery.split(/\s+/).filter(Boolean);
    for (var i = 0; i < tokens.length; i++) {
      var tok = tokens[i];
      var variants = [tok];
      if (SEARCH_ALIASES[tok]) {
        for (var j = 0; j < SEARCH_ALIASES[tok].length; j++) {
          variants.push(normalizeText(SEARCH_ALIASES[tok][j]));
        }
      }
      var tokenMatched = false;
      for (var v = 0; v < variants.length; v++) {
        if (variants[v] && hay.indexOf(variants[v]) !== -1) {
          tokenMatched = true;
          break;
        }
      }
      if (!tokenMatched) return false;
    }
    return true;
  }

  function normalizeFavId(id) {
    if (!id || typeof id !== 'string') return '';
    var trimmed = id.trim();
    if (!trimmed) return '';
    if (LEGACY_FAV_ID_MAP[trimmed]) return LEGACY_FAV_ID_MAP[trimmed];
    var base = trimmed.split('/').pop();
    try { base = decodeURIComponent(base); } catch (_) {}
    if (LEGACY_FAV_ID_MAP[base]) return LEGACY_FAV_ID_MAP[base];
    if (gamesByName[trimmed]) return trimmed;
    if (gamesByUrlFile[base]) return gamesByUrlFile[base].name;
    return trimmed;
  }

  function migrateAndCleanFavList(rawList) {
    if (!Array.isArray(rawList)) return { list: [], changed: false };
    var seen = {};
    var out = [];
    var changed = false;
    for (var i = 0; i < rawList.length; i++) {
      var orig = rawList[i];
      var mapped = normalizeFavId(orig);
      if (!mapped) {
        changed = true;
        continue;
      }
      if (mapped !== orig) changed = true;
      if (seen[mapped]) {
        changed = true;
        continue;
      }
      seen[mapped] = true;
      out.push(mapped);
    }
    return { list: out, changed: changed };
  }

  function getFavorites() {
    var parsed = [];
    try {
      parsed = JSON.parse(localStorage.getItem(FAV_KEY) || '[]');
      if (!Array.isArray(parsed)) parsed = [];
    } catch (_) {
      parsed = [];
    }
    var res = migrateAndCleanFavList(parsed);
    if (res.changed) {
      try {
        localStorage.setItem(FAV_KEY, JSON.stringify(res.list));
      } catch (_) {}
    }
    return res.list;
  }

  function saveFavorites(list) {
    var res = migrateAndCleanFavList(Array.isArray(list) ? list : []);
    try {
      localStorage.setItem(FAV_KEY, JSON.stringify(res.list));
    } catch (_) {}
    updateFavBadges();
    window.dispatchEvent(new CustomEvent('continue:favorites-updated', {
      detail: { favorites: res.list, count: res.list.length }
    }));
    return res.list;
  }

  function isFavorite(id) {
    var canonical = normalizeFavId(id);
    if (!canonical) return false;
    return getFavorites().indexOf(canonical) !== -1;
  }

  function toggleFavorite(id) {
    var canonical = normalizeFavId(id);
    if (!canonical) return getFavorites();
    var favs = getFavorites();
    var idx = favs.indexOf(canonical);
    if (idx >= 0) favs.splice(idx, 1);
    else favs.unshift(canonical);
    return saveFavorites(favs);
  }

  function getFavoriteGames() {
    var favs = getFavorites();
    var result = [];
    for (var i = 0; i < favs.length; i++) {
      var item = gamesByName[favs[i]];
      if (item) result.push(item);
    }
    return result;
  }

  function updateFavBadges() {
    var count = getFavorites().length;
    var nodes = document.querySelectorAll('#fav-nav-count, [data-fav-count]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var tpl = el.getAttribute('data-template');
      el.textContent = tpl ? formatTemplate(tpl, count) : String(count);
    }
  }

  function formatTemplate(tpl, count) {
    return String(tpl)
      .replace(/\{count\}/g, String(count))
      .replace(/\{n\}/g, String(count))
      .replace(/%s/g, String(count));
  }

  function enrichGame(raw, meta) {
    var copy = {};
    for (var k in raw) {
      if (Object.prototype.hasOwnProperty.call(raw, k)) copy[k] = raw[k];
    }
    copy.id = raw.name;
    copy.consoleKey = meta.key;
    copy.system = meta.system;
    copy.systemPill = meta.pill;
    copy.consoleLabel = meta.label;
    copy.player = meta.player;
    copy.consolePage = meta.page;
    copy.romUrl = raw.url;
    copy.hwReq = meta.hwReq;
    copy.hwText = meta.hwText;
    return copy;
  }

  function registerConsoleItems(meta, items) {
    var clean = [];
    var feat = 0;
    for (var i = 0; i < items.length; i++) {
      var g = items[i];
      if (!g || typeof g.name !== 'string') continue;
      var enriched = enrichGame(g, meta);
      clean.push(enriched);
      if (enriched.featured) feat++;
      gamesByName[enriched.name] = enriched;
      if (enriched.url) {
        var base = String(enriched.url).split('/').pop();
        try { base = decodeURIComponent(base); } catch (_) {}
        if (base && !gamesByUrlFile[base]) gamesByUrlFile[base] = enriched;
      }
    }
    cacheByConsole[meta.key] = clean;
    counts[meta.key] = clean.length;
    featuredCounts[meta.key] = feat;
    return clean;
  }

  function fetchJsonUrl(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + url);
      return res.json();
    });
  }

  function loadConsole(key) {
    var normKey = String(key || '').toLowerCase();
    var meta = CONSOLE_BY_KEY[normKey];
    if (!meta) return Promise.reject(new Error('Console desconhecido: ' + key));
    if (cacheByConsole[normKey]) return Promise.resolve(cacheByConsole[normKey]);
    if (promiseByConsole[normKey]) return promiseByConsole[normKey];

    // Prioriza o *-games.json da raiz (fonte única oficial local e na Vercel) com fallback para /api/<console>
    var jsonCandidates = ['/' + meta.json, meta.json, meta.api];
    var idx = 0;

    function nextCandidate() {
      if (idx >= jsonCandidates.length) {
        return Promise.reject(new Error('Catálogo indisponível para ' + meta.label));
      }
      var candidate = jsonCandidates[idx++];
      return fetchJsonUrl(candidate).then(function (data) {
        if (!Array.isArray(data)) throw new Error('Formato inválido em ' + candidate);
        return registerConsoleItems(meta, data);
      }).catch(function () {
        return nextCandidate();
      });
    }

    promiseByConsole[normKey] = nextCandidate();
    return promiseByConsole[normKey];
  }

  function getTotalCount() {
    var sum = 0;
    for (var i = 0; i < CONSOLES.length; i++) {
      var k = CONSOLES[i].key;
      if (typeof counts[k] === 'number') sum += counts[k];
    }
    return sum;
  }

  function getAllGames() {
    var all = [];
    for (var i = 0; i < CONSOLES.length; i++) {
      var list = cacheByConsole[CONSOLES[i].key];
      if (list && list.length) {
        for (var j = 0; j < list.length; j++) all.push(list[j]);
      }
    }
    return all;
  }

  function syncDOM() {
    var total = getTotalCount();
    if (total > 0) {
      var totalEls = document.querySelectorAll('[data-catalog-total]');
      for (var t = 0; t < totalEls.length; t++) {
        var tel = totalEls[t];
        var ttpl = tel.getAttribute('data-template');
        tel.textContent = ttpl ? formatTemplate(ttpl, total) : String(total);
      }
    }

    var navEls = document.querySelectorAll('[data-nav-console], [data-catalog-count]');
    for (var i = 0; i < navEls.length; i++) {
      var el = navEls[i];
      var key = (el.getAttribute('data-nav-console') || el.getAttribute('data-catalog-count') || '').toLowerCase();
      if (!key || typeof counts[key] !== 'number') continue;
      var cVal = counts[key];
      var tpl = el.getAttribute('data-template');
      if (el.tagName === 'A') {
        var badge = el.querySelector('.nav-badge');
        if (badge) badge.textContent = tpl ? formatTemplate(tpl, cVal) : String(cVal);
      } else {
        el.textContent = tpl ? formatTemplate(tpl, cVal) : String(cVal);
      }
    }

    var featEls = document.querySelectorAll('[data-catalog-featured]');
    for (var f = 0; f < featEls.length; f++) {
      var fel = featEls[f];
      var fKey = (fel.getAttribute('data-catalog-featured') || '').toLowerCase();
      if (!fKey || typeof featuredCounts[fKey] !== 'number') continue;
      var fVal = featuredCounts[fKey];
      var ftpl = fel.getAttribute('data-template');
      fel.textContent = ftpl ? formatTemplate(ftpl, fVal) : String(fVal);
    }

    var titleEl = document.querySelector('title[data-title-template]') || document.querySelector('[data-title-template]');
    if (titleEl && total > 0) {
      var rawTitle = titleEl.getAttribute('data-title-template') || '';
      var tConsole = (titleEl.getAttribute('data-title-console') || '').toLowerCase();
      var nextTitle = rawTitle.replace(/\{total\}/g, String(total));
      if (tConsole && typeof counts[tConsole] === 'number') {
        nextTitle = nextTitle.replace(/\{count\}/g, String(counts[tConsole]));
        nextTitle = nextTitle.replace(/\{featured\}/g, String(featuredCounts[tConsole] || 0));
      }
      for (var c = 0; c < CONSOLES.length; c++) {
        var ck = CONSOLES[c].key;
        if (typeof counts[ck] === 'number') {
          nextTitle = nextTitle.replace(new RegExp('\\{' + ck + '\\}', 'g'), String(counts[ck]));
        }
      }
      document.title = nextTitle;
    }

    updateFavBadges();
    updateTopbarScrollHint();
  }

  function loadAll() {
    if (allLoadedPromise) return allLoadedPromise;
    allLoadedPromise = Promise.all(CONSOLES.map(function (c) {
      return loadConsole(c.key).catch(function () { return []; });
    })).then(function () {
      isReady = true;
      // Garante migração de eventuais IDs antigos após carregar todos os catálogos
      getFavorites();
      syncDOM();
      window.dispatchEvent(new CustomEvent('continue:catalog-ready', {
        detail: {
          total: getTotalCount(),
          counts: counts,
          featuredCounts: featuredCounts
        }
      }));
      return getAllGames();
    });
    return allLoadedPromise;
  }

  // =========================================================================
  // MENU SUPERIOR: FAVORITOS SEMPRE VISÍVEL & INDICADOR "deslize →"
  // =========================================================================
  var navScrollHintEl = null;

  function setupTopbarConsistency() {
    var topbar = document.querySelector('.topbar');
    var nav = topbar ? topbar.querySelector('.nav') : null;
    if (!topbar || !nav) return;

    // Identifica ou injeta o link de Favoritos no final do .nav para manter sempre visível
    var favLink = nav.querySelector('#nav-fav-trigger, .nav-link-fav, a[href*="#recentes"]');
    if (!favLink) {
      favLink = document.createElement('a');
      favLink.className = 'nav-link nav-link-fav';
      favLink.href = 'snes.html#recentes';
      favLink.title = 'Ver jogos favoritados';
      favLink.innerHTML = '★ Favoritos <span class="nav-badge red" id="fav-nav-count">0</span>';
      nav.appendChild(favLink);
    } else {
      favLink.classList.add('nav-link-fav');
    }

    // Cria o indicador "deslize →" controlado dinamicamente pelo overflow real do .nav
    navScrollHintEl = topbar.querySelector('.nav-scroll-hint');
    if (!navScrollHintEl) {
      navScrollHintEl = document.createElement('span');
      navScrollHintEl.className = 'nav-scroll-hint';
      navScrollHintEl.setAttribute('aria-hidden', 'true');
      navScrollHintEl.textContent = 'deslize →';
      nav.insertAdjacentElement('afterend', navScrollHintEl);
    }

    nav.addEventListener('scroll', updateTopbarScrollHint, { passive: true });
    window.addEventListener('resize', updateTopbarScrollHint, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      try {
        var ro = new ResizeObserver(updateTopbarScrollHint);
        ro.observe(nav);
        ro.observe(topbar);
      } catch (_) {}
    }
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(updateTopbarScrollHint).catch(function () {});
    }
    updateFavBadges();
    updateTopbarScrollHint();
  }

  function updateTopbarScrollHint() {
    var nav = document.querySelector('.topbar .nav');
    if (!nav) return;
    var overflows = nav.scrollWidth > nav.clientWidth + 2;
    var atEnd = nav.scrollLeft + nav.clientWidth >= nav.scrollWidth - 8;
    nav.classList.toggle('is-overflowing', overflows);
    if (navScrollHintEl) {
      navScrollHintEl.classList.toggle('is-visible', overflows && !atEnd);
    }
  }

  window.addEventListener('storage', function (e) {
    if (!e || e.key === FAV_KEY || e.key === null) {
      updateFavBadges();
      window.dispatchEvent(new CustomEvent('continue:favorites-updated', {
        detail: { favorites: getFavorites(), count: getFavorites().length }
      }));
    }
  });

  window.ContinueCatalog = {
    FAV_KEY: FAV_KEY,
    CONSOLES: CONSOLES,
    CONSOLE_BY_KEY: CONSOLE_BY_KEY,
    CONSOLE_BY_SYSTEM: CONSOLE_BY_SYSTEM,
    counts: counts,
    featuredCounts: featuredCounts,
    isReady: function () { return isReady; },
    getTotalCount: getTotalCount,
    getAllGames: getAllGames,
    getGameByName: function (name) { return gamesByName[normalizeFavId(name)] || null; },
    loadConsole: loadConsole,
    loadAll: loadAll,
    syncDOM: syncDOM,
    normalizeText: normalizeText,
    matchesSearch: matchesSearch,
    getFavorites: getFavorites,
    saveFavorites: saveFavorites,
    isFavorite: isFavorite,
    toggleFavorite: toggleFavorite,
    getFavoriteGames: getFavoriteGames,
    updateFavBadges: updateFavBadges,
    updateTopbarScrollHint: updateTopbarScrollHint
  };

  function boot() {
    setupTopbarConsistency();
    loadAll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
