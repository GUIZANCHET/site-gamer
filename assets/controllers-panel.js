/**
 * Continue? — Painel Unificado de Controles, Jogadores & Mapeamento
 * Exporta window.ContinueControllersPanel = { open, close, isOpen, refresh }
 */
(function () {
  'use strict';

  var LOCATE_DECAY_MS = 350;
  var DISCONNECT_NOTICE_MS = 10000;
  var POLL_INTERVAL_MS = 500;
  var BTN_THRESHOLD = 0.35;
  var AXIS_THRESHOLD = 0.30;

  var FALLBACK_CONSOLES = [
    { id: 'snes', name: 'Super Nintendo', maxPlayers: 2, supports2P: true, no2PReason: '' },
    { id: 'ps1', name: 'PlayStation 1', maxPlayers: 2, supports2P: true, no2PReason: '' },
    { id: 'n64', name: 'Nintendo 64', maxPlayers: 2, supports2P: true, no2PReason: '' },
    { id: 'neogeo', name: 'Neo Geo Arcade', maxPlayers: 2, supports2P: true, no2PReason: '' },
    { id: 'sega', name: 'Sega Mega Drive', maxPlayers: 2, supports2P: true, no2PReason: '' },
    { id: 'dreamcast', name: 'Sega Dreamcast', maxPlayers: 2, supports2P: true, no2PReason: '' },
    { id: 'nes', name: 'Nintendinho (NES)', maxPlayers: 2, supports2P: true, no2PReason: '' },
    {
      id: 'gb',
      name: 'Game Boy',
      maxPlayers: 1,
      supports2P: false,
      no2PReason: 'Portátil original usava cabo Game Link entre dois aparelhos; sem 2P local na mesma tela.'
    },
    {
      id: 'gbc',
      name: 'Game Boy Color',
      maxPlayers: 1,
      supports2P: false,
      no2PReason: 'Portátil usava cabo Game Link / infravermelho entre dois aparelhos; sem 2P local na mesma tela.'
    },
    {
      id: 'gba',
      name: 'Game Boy Advance',
      maxPlayers: 1,
      supports2P: false,
      no2PReason: 'Portátil usava cabo Game Link / Wireless Adapter entre dois consoles; sem 2P local na mesma tela.'
    },
    {
      id: 'psp',
      name: 'PSP',
      maxPlayers: 1,
      supports2P: false,
      no2PReason: 'Portátil usava Wi-Fi Ad-Hoc entre dois consoles PSP; sem 2P local na mesma tela.'
    }
  ];

  var STANDARD_BUTTON_LABELS = {
    0: 'A / ✕',
    1: 'B / ○',
    2: 'X / □',
    3: 'Y / △',
    4: 'L1 / LB',
    5: 'R1 / RB',
    6: 'L2 / LT',
    7: 'R2 / RT',
    8: 'Select / Share',
    9: 'Start / Options',
    10: 'L3',
    11: 'R3',
    12: 'D-Pad ↑',
    13: 'D-Pad ↓',
    14: 'D-Pad ←',
    15: 'D-Pad →',
    16: 'Home / Guide'
  };

  var PATH_CONSOLE_MAP = {
    'snes.html': 'snes',
    'ps1.html': 'ps1',
    'sega.html': 'sega',
    'gameboy.html': 'gb',
    'gbc.html': 'gbc',
    'gba.html': 'gba',
    'n64.html': 'n64',
    'neogeo.html': 'neogeo',
    'psp.html': 'psp',
    'dreamcast.html': 'dreamcast',
    'nes.html': 'nes',
    'nes-player.html': 'nes',
    'player.html': 'nes'
  };

  // Estado interno
  var backdropEl = null;
  var panelOpen = false;
  var activeTab = 'devices';
  var selectedConsoleOverride = null;
  var selectedMapperGamepadKey = null;
  var selectedMapperGamepadId = null;
  var mapperMounted = false;

  var rafId = null;
  var pollTimerId = null;
  var runtimeUnsub = null;
  var globalListenersBound = false;

  var pendingConflict = null;
  var kbListeningId = null;
  var lastDevicesSignature = '';
  var lastKnownPads = {};      // key -> { key, id, index, mapping }
  var disconnectedPads = {};   // key -> { key, id, index, mapping, at }
  var locateState = {};        // key -> { lastHitMs, pills, lastRenderedSig }

  // Armazenamento em memória usado apenas se ContinueGamepadRuntime não estiver carregado
  var fallbackAssignments = {
    p1: null,
    p2: null,
    unassigned: {}
  };

  // -------------------------------------------------------------------------
  // Utilitários
  // -------------------------------------------------------------------------
  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function makeGamepadKey(pad) {
    return String(pad.id || 'Controle') + '::' + String(pad.index);
  }

  function parseGamepadKey(key) {
    var s = String(key || '');
    var sep = s.lastIndexOf('::');
    if (sep === -1) return { id: s || 'Controle', index: 0 };
    return {
      id: s.slice(0, sep) || 'Controle',
      index: parseInt(s.slice(sep + 2), 10) || 0
    };
  }

  function getFriendlyName(padId) {
    var raw = String(padId || 'Controle sem nome').trim();
    var lower = raw.toLowerCase();
    if (lower.indexOf('dualsense') !== -1) return 'DualSense (PS5)';
    if (lower.indexOf('dualshock 4') !== -1 || lower.indexOf('054c') !== -1 && (lower.indexOf('09cc') !== -1 || lower.indexOf('05c4') !== -1)) {
      return 'DualShock 4 (PS4)';
    }
    if (lower.indexOf('xbox 360') !== -1) return 'Controle Xbox 360';
    if (lower.indexOf('xbox one') !== -1 || lower.indexOf('xbox wireless') !== -1 || lower.indexOf('xinput') !== -1) {
      return 'Controle Xbox';
    }
    if (lower.indexOf('8bitdo') !== -1) return 'Controle 8BitDo';
    if (lower.indexOf('pro controller') !== -1 && lower.indexOf('057e') !== -1) return 'Nintendo Switch Pro';
    if (lower.indexOf('joy-con') !== -1) return 'Nintendo Joy-Con';
    if (lower.indexOf('gamesir') !== -1) return 'Controle GameSir';
    if (lower.indexOf('ipega') !== -1) return 'Controle ípega';
    if (lower.indexOf('usb gamepad') !== -1 || lower.indexOf('twin usb') !== -1) return 'Controle USB Genérico';

    var cleaned = raw
      .replace(/\(\s*STANDARD GAMEPAD[^)]*\)/gi, '')
      .replace(/\(\s*Vendor:\s*[0-9a-f]+\s*Product:\s*[0-9a-f]+\s*\)/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned) cleaned = raw;
    if (cleaned.length > 42) cleaned = cleaned.slice(0, 40).trim() + '…';
    return cleaned;
  }

  function normalizeConsoleIdLocal(raw) {
    if (!raw) return 'snes';
    if (window.ContinueGamepadProfiles && typeof window.ContinueGamepadProfiles.normalizeConsoleId === 'function') {
      try {
        var fromProfile = window.ContinueGamepadProfiles.normalizeConsoleId(raw);
        if (fromProfile) return fromProfile;
      } catch (e) {}
    }
    var s = String(raw).toLowerCase().trim();
    if (s === 'segamd' || s === 'megadrive' || s === 'genesis' || s === 'md' || s === 'sega') return 'sega';
    if (s === 'psx' || s === 'playstation' || s === 'pcsx_rearmed' || s === 'ps1') return 'ps1';
    if (s === 'arcade' || s === 'fbneo' || s === 'mame' || s === 'neogeo') return 'neogeo';
    if (s === 'gameboy' || s === 'gb') return 'gb';
    if (s === 'gbc') return 'gbc';
    if (s === 'gba') return 'gba';
    if (s === 'n64' || s === 'mupen64plus_next') return 'n64';
    if (s === 'dc' || s === 'flycast' || s === 'dreamcast') return 'dreamcast';
    if (s === 'nes' || s === 'fceumm' || s === 'nestopia' || s === 'player') return 'nes';
    if (s === 'psp' || s === 'ppsspp') return 'psp';
    if (s === 'snes' || s === 'snes9x') return 'snes';
    return s;
  }

  function detectConsoleFromFilename(urlStr) {
    if (!urlStr) return '';
    try {
      var clean = String(urlStr).split('#')[0].split('?')[0];
      var parts = clean.split('/');
      var file = (parts[parts.length - 1] || '').toLowerCase();
      if (PATH_CONSOLE_MAP[file]) return PATH_CONSOLE_MAP[file];
    } catch (e) {}
    return '';
  }

  function detectActiveConsoleId() {
    if (selectedConsoleOverride) return normalizeConsoleIdLocal(selectedConsoleOverride);

    try {
      if (window.__continueCurrentGame && window.__continueCurrentGame.consoleId) {
        return normalizeConsoleIdLocal(window.__continueCurrentGame.consoleId);
      }
    } catch (e) {}

    var iframeIds = ['game-frame', 'emulator-frame'];
    for (var i = 0; i < iframeIds.length; i++) {
      var fr = document.getElementById(iframeIds[i]);
      if (fr) {
        var src = fr.getAttribute('src') || fr.src || '';
        var fromSrc = detectConsoleFromFilename(src);
        if (fromSrc) return normalizeConsoleIdLocal(fromSrc);
        if (src) {
          var matchCore = src.match(/[?&](?:core|console|consoleId)=([^&#]+)/i);
          if (matchCore && matchCore[1]) {
            return normalizeConsoleIdLocal(decodeURIComponent(matchCore[1]));
          }
        }
      }
    }

    try {
      if (window.EJS_core) {
        return normalizeConsoleIdLocal(window.EJS_core);
      }
    } catch (e) {}

    var fromPath = detectConsoleFromFilename(location.pathname || '');
    if (fromPath) return normalizeConsoleIdLocal(fromPath);

    return 'snes';
  }

  function getConsoleInfo(consoleId) {
    var cid = normalizeConsoleIdLocal(consoleId);
    var meta = null;
    if (window.ContinueGamepadProfiles && typeof window.ContinueGamepadProfiles.getConsoleMeta === 'function') {
      try {
        meta = window.ContinueGamepadProfiles.getConsoleMeta(cid);
      } catch (e) {}
    }

    var fallback = null;
    for (var i = 0; i < FALLBACK_CONSOLES.length; i++) {
      if (FALLBACK_CONSOLES[i].id === cid) {
        fallback = FALLBACK_CONSOLES[i];
        break;
      }
    }
    if (!fallback) fallback = FALLBACK_CONSOLES[0];

    var base = {
      id: cid,
      name: cid === 'nes' ? fallback.name : ((meta && meta.name) || fallback.name),
      maxPlayers: (meta && typeof meta.maxPlayers === 'number') ? meta.maxPlayers : fallback.maxPlayers,
      supports2P: (meta && typeof meta.supports2P === 'boolean') ? meta.supports2P : fallback.supports2P,
      no2PReason: (meta && meta.no2PReason) || fallback.no2PReason || ''
    };

    if (window.ContinueGamepadRuntime && typeof window.ContinueGamepadRuntime.getConsoleSupport === 'function') {
      try {
        var sup = window.ContinueGamepadRuntime.getConsoleSupport(cid);
        if (sup) {
          if (typeof sup.maxPlayers === 'number') base.maxPlayers = sup.maxPlayers;
          if (typeof sup.supports2P === 'boolean') base.supports2P = sup.supports2P;
          if (sup.reason) base.no2PReason = sup.reason;
        }
      } catch (e) {}
    }

    if (!base.supports2P && !base.no2PReason) {
      base.no2PReason = 'Este console portátil não suporta 2 jogadores locais na mesma tela.';
    }
    return base;
  }

  function getAllConsolesMeta() {
    var profileMeta = window.ContinueGamepadProfiles && window.ContinueGamepadProfiles.CONSOLE_META;
    return FALLBACK_CONSOLES.map(function (item) {
      var pm = profileMeta && profileMeta[item.id];
      return {
        id: item.id,
        name: item.id === 'nes' ? item.name : ((pm && pm.name) || item.name),
        maxPlayers: (pm && typeof pm.maxPlayers === 'number') ? pm.maxPlayers : item.maxPlayers,
        supports2P: (pm && typeof pm.supports2P === 'boolean') ? pm.supports2P : item.supports2P,
        no2PReason: (pm && pm.no2PReason) || item.no2PReason || ''
      };
    });
  }

  // -------------------------------------------------------------------------
  // Comunicação com iframes e runtime
  // -------------------------------------------------------------------------
  function postToEmulatorFrames(payload) {
    var ids = ['game-frame', 'emulator-frame'];
    for (var i = 0; i < ids.length; i++) {
      var fr = document.getElementById(ids[i]);
      if (fr && fr.contentWindow) {
        try {
          fr.contentWindow.postMessage(payload, '*');
        } catch (e) {}
      }
    }
  }

  function notifyModalState(open) {
    postToEmulatorFrames({ type: 'continue:gamepad-modal-state', open: !!open });
    if (window.ContinueGamepadRuntime && typeof window.ContinueGamepadRuntime.setModalOpen === 'function') {
      try {
        window.ContinueGamepadRuntime.setModalOpen(!!open);
      } catch (e) {}
    }
  }

  function notifyConfigUpdated(assignments) {
    var detail = { type: 'continue:gamepad-config-updated', assignments: assignments || getAssignments() };
    try {
      window.dispatchEvent(new CustomEvent('continue:gamepad-config-updated', { detail: detail }));
    } catch (e) {}
    postToEmulatorFrames(detail);
  }

  // -------------------------------------------------------------------------
  // Leitura de gamepads e atribuições
  // -------------------------------------------------------------------------
  function readConnectedGamepads() {
    var rawPads = [];
    try {
      if (navigator.getGamepads) {
        rawPads = navigator.getGamepads() || [];
      }
    } catch (e) {
      rawPads = [];
    }

    var map = {};
    var list = [];

    if (window.ContinueGamepadRuntime && typeof window.ContinueGamepadRuntime.getConnectedGamepads === 'function') {
      try {
        var rtList = window.ContinueGamepadRuntime.getConnectedGamepads() || [];
        for (var r = 0; r < rtList.length; r++) {
          var item = rtList[r];
          if (!item || !item.connected) continue;
          var key = item.key || (String(item.id || 'Controle') + '::' + String(item.index));
          var livePad = (typeof item.index === 'number' && rawPads[item.index] && rawPads[item.index].connected)
            ? rawPads[item.index]
            : (item.pad || null);
          var normalized = {
            key: key,
            id: item.id || (livePad && livePad.id) || 'Controle',
            index: typeof item.index === 'number' ? item.index : (livePad ? livePad.index : r),
            mapping: item.mapping || (livePad && livePad.mapping) || '',
            connected: true,
            buttonsCount: item.buttonsCount || (livePad && livePad.buttons ? livePad.buttons.length : 0),
            axesCount: item.axesCount || (livePad && livePad.axes ? livePad.axes.length : 0),
            pad: livePad
          };
          map[key] = normalized;
          list.push(normalized);
        }
      } catch (e) {}
    }

    // Mescla leitura direta de navigator.getGamepads() para garantir detecção imediata
    for (var i = 0; i < rawPads.length; i++) {
      var p = rawPads[i];
      if (!p || !p.connected) continue;
      var pKey = makeGamepadKey(p);
      if (!map[pKey]) {
        var direct = {
          key: pKey,
          id: p.id || 'Controle',
          index: p.index,
          mapping: p.mapping || '',
          connected: true,
          buttonsCount: p.buttons ? p.buttons.length : 0,
          axesCount: p.axes ? p.axes.length : 0,
          pad: p
        };
        map[pKey] = direct;
        list.push(direct);
      } else if (!map[pKey].pad) {
        map[pKey].pad = p;
      }
    }

    list.sort(function (a, b) {
      return a.index - b.index;
    });

    // Atualiza histórico de desconectados
    var now = Date.now();
    var currentKeys = {};
    for (var k = 0; k < list.length; k++) {
      var g = list[k];
      currentKeys[g.key] = true;
      lastKnownPads[g.key] = { key: g.key, id: g.id, index: g.index, mapping: g.mapping };
      if (disconnectedPads[g.key]) {
        delete disconnectedPads[g.key];
      }
    }

    Object.keys(lastKnownPads).forEach(function (knownKey) {
      if (!currentKeys[knownKey] && !disconnectedPads[knownKey] && panelOpen) {
        disconnectedPads[knownKey] = {
          key: knownKey,
          id: lastKnownPads[knownKey].id,
          index: lastKnownPads[knownKey].index,
          mapping: lastKnownPads[knownKey].mapping,
          at: now
        };
        delete lastKnownPads[knownKey];
      }
    });

    // Expira avisos antigos de desconexão
    Object.keys(disconnectedPads).forEach(function (dKey) {
      if (now - disconnectedPads[dKey].at > DISCONNECT_NOTICE_MS) {
        delete disconnectedPads[dKey];
      }
    });

    return list;
  }

  function getAssignments() {
    if (window.ContinueGamepadRuntime && typeof window.ContinueGamepadRuntime.getAssignments === 'function') {
      try {
        var res = window.ContinueGamepadRuntime.getAssignments();
        if (res && typeof res === 'object') {
          return {
            p1: res.p1 || null,
            p2: res.p2 || null,
            unassigned: res.unassigned || {}
          };
        }
      } catch (e) {}
    }
    return fallbackAssignments;
  }

  function getPlayerForGamepad(key) {
    if (window.ContinueGamepadRuntime && typeof window.ContinueGamepadRuntime.getPlayerForGamepad === 'function') {
      try {
        return window.ContinueGamepadRuntime.getPlayerForGamepad(key) || 0;
      } catch (e) {}
    }
    if (fallbackAssignments.p1 && fallbackAssignments.p1.key === key) return 1;
    if (fallbackAssignments.p2 && fallbackAssignments.p2.key === key) return 2;
    return 0;
  }

  function fallbackAssignGamepad(key, player, opts, connectedPads) {
    var force = !!(opts && opts.force);
    var padObj = null;
    for (var i = 0; i < connectedPads.length; i++) {
      if (connectedPads[i].key === key) {
        padObj = { key: connectedPads[i].key, id: connectedPads[i].id, index: connectedPads[i].index };
        break;
      }
    }
    if (!padObj) {
      var parsedPad = parseGamepadKey(key);
      padObj = { key: key, id: parsedPad.id, index: parsedPad.index };
    }

    if (player === 2) {
      var cInfo = getConsoleInfo(detectActiveConsoleId());
      if (!cInfo.supports2P) {
        return { ok: false, reason: cInfo.no2PReason || 'Console apenas 1 jogador.' };
      }
    }

    if (player === 1 || player === 2) {
      var slot = player === 1 ? 'p1' : 'p2';
      var otherSlot = player === 1 ? 'p2' : 'p1';
      var existing = fallbackAssignments[slot];
      if (existing && existing.key !== key && !force) {
        return { ok: false, conflict: true, existing: existing };
      }
      if (existing && existing.key !== key && force) {
        fallbackAssignments.unassigned[existing.key] = true;
      }
      if (fallbackAssignments[otherSlot] && fallbackAssignments[otherSlot].key === key) {
        fallbackAssignments[otherSlot] = null;
      }
      delete fallbackAssignments.unassigned[key];
      fallbackAssignments[slot] = padObj;
    } else {
      if (fallbackAssignments.p1 && fallbackAssignments.p1.key === key) fallbackAssignments.p1 = null;
      if (fallbackAssignments.p2 && fallbackAssignments.p2.key === key) fallbackAssignments.p2 = null;
      fallbackAssignments.unassigned[key] = true;
    }

    notifyConfigUpdated(fallbackAssignments);
    return { ok: true, assignments: fallbackAssignments };
  }

  function assignGamepad(key, player, opts) {
    var pads = readConnectedGamepads();
    var res;
    if (window.ContinueGamepadRuntime && typeof window.ContinueGamepadRuntime.assignGamepad === 'function') {
      try {
        res = window.ContinueGamepadRuntime.assignGamepad(key, player, opts || {});
      } catch (e) {
        res = { ok: false, reason: 'Erro ao atualizar atribuição do controle.' };
      }
      return res || { ok: false };
    }
    return fallbackAssignGamepad(key, player, opts, pads);
  }

  // -------------------------------------------------------------------------
  // LOCALIZAR ao vivo (botões + eixos com decay de 350ms)
  // -------------------------------------------------------------------------
  function getActiveInputPillsForPad(padInfo) {
    var pad = padInfo && padInfo.pad;
    if (!pad || !pad.connected) return [];

    var pills = [];
    var isStandard = pad.mapping === 'standard';

    if (pad.buttons && pad.buttons.length) {
      for (var b = 0; b < pad.buttons.length; b++) {
        var btn = pad.buttons[b];
        if (!btn) continue;
        var val = typeof btn.value === 'number' ? btn.value : (btn.pressed ? 1 : 0);
        if (btn.pressed || val > BTN_THRESHOLD) {
          var stdName = isStandard && STANDARD_BUTTON_LABELS[b] ? ' (' + STANDARD_BUTTON_LABELS[b] + ')' : '';
          pills.push('Botão ' + b + stdName);
        }
      }
    }

    if (pad.axes && pad.axes.length) {
      for (var a = 0; a < pad.axes.length; a++) {
        var ax = pad.axes[a];
        if (typeof ax === 'number' && Math.abs(ax) > AXIS_THRESHOLD) {
          var sign = ax > 0 ? '+' : '';
          pills.push('Eixo ' + a + ' (' + sign + ax.toFixed(2) + ')');
        }
      }
    }

    return pills;
  }

  function updateLocateHighlights(pads, now) {
    if (!backdropEl || activeTab !== 'devices') return;

    for (var i = 0; i < pads.length; i++) {
      var padInfo = pads[i];
      var key = padInfo.key;
      var activePills = getActiveInputPillsForPad(padInfo);
      var st = locateState[key] || { lastHitMs: 0, pills: [], lastRenderedSig: '' };

      if (activePills.length > 0) {
        st.lastHitMs = now;
        st.pills = activePills;
      }
      locateState[key] = st;

      var isLit = st.lastHitMs > 0 && (now - st.lastHitMs < LOCATE_DECAY_MS);
      var cardEl = backdropEl.querySelector('.cp-pad-card[data-pad-key="' + cssEscapeAttr(key) + '"]');
      if (!cardEl) continue;

      if (isLit) {
        if (!cardEl.classList.contains('is-locating-hit')) {
          cardEl.classList.add('is-locating-hit');
        }
        var pillsSig = 'ON:' + st.pills.join('|');
        if (st.lastRenderedSig !== pillsSig) {
          var liveBox = cardEl.querySelector('.cp-live-inputs');
          if (liveBox) {
            liveBox.innerHTML = st.pills.map(function (txt) {
              return '<span class="cp-input-pill">' + escapeHtml(txt) + '</span>';
            }).join('');
          }
          st.lastRenderedSig = pillsSig;
        }
      } else {
        if (cardEl.classList.contains('is-locating-hit')) {
          cardEl.classList.remove('is-locating-hit');
        }
        if (st.lastRenderedSig !== 'IDLE') {
          var idleBox = cardEl.querySelector('.cp-live-inputs');
          if (idleBox) {
            idleBox.innerHTML = '<span class="cp-live-idle">Aperte qualquer botão ou mova um analógico para testar este controle…</span>';
          }
          st.lastRenderedSig = 'IDLE';
        }
      }
    }
  }

  function cssEscapeAttr(val) {
    return String(val || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  }

  // -------------------------------------------------------------------------
  // Construção do DOM do modal
  // -------------------------------------------------------------------------
  function ensureDOM() {
    if (backdropEl) return backdropEl;

    var el = document.createElement('div');
    el.id = 'cp-backdrop';
    el.className = 'cp-backdrop';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'cp-modal-title');

    el.innerHTML = [
      '<div class="cp-modal" id="cp-modal">',
      '  <div class="cp-head">',
      '    <div class="cp-head-top">',
      '      <div class="cp-title-wrap">',
      '        <h2 id="cp-modal-title">🎮 Controles & Jogadores</h2>',
      '        <p>Identifique controles físicos, atribua Jogador 1 / Jogador 2, mapeie botões e ajuste teclado e celular.</p>',
      '      </div>',
      '      <div class="cp-head-actions">',
      '        <button type="button" class="cp-close-btn" id="cp-close-btn" aria-label="Fechar painel de controles">',
      '          <span aria-hidden="true">✕</span><span class="cp-close-label">Fechar</span>',
      '        </button>',
      '      </div>',
      '    </div>',
      '    <nav class="cp-tabs" role="tablist" aria-label="Seções de configuração de controles">',
      '      <button type="button" class="cp-tab-btn active" role="tab" id="cp-tab-devices" data-tab="devices" aria-selected="true" aria-controls="cp-panel-devices">',
      '        <span>Controles & Jogadores</span>',
      '        <span class="cp-tab-count" id="cp-tab-pad-count">0</span>',
      '      </button>',
      '      <button type="button" class="cp-tab-btn" role="tab" id="cp-tab-mapper" data-tab="mapper" aria-selected="false" aria-controls="cp-panel-mapper">',
      '        <span>Mapear Botões</span>',
      '      </button>',
      '      <button type="button" class="cp-tab-btn" role="tab" id="cp-tab-settings" data-tab="settings" aria-selected="false" aria-controls="cp-panel-settings">',
      '        <span>Teclado, Touch & Analógico</span>',
      '      </button>',
      '      <button type="button" class="cp-tab-btn" role="tab" id="cp-tab-consoles" data-tab="consoles" aria-selected="false" aria-controls="cp-panel-consoles">',
      '        <span>Consoles 2P</span>',
      '      </button>',
      '    </nav>',
      '  </div>',
      '  <div class="cp-body" id="cp-body">',
      '    <section class="cp-tabpanel active" role="tabpanel" id="cp-panel-devices" aria-labelledby="cp-tab-devices"></section>',
      '    <section class="cp-tabpanel" role="tabpanel" id="cp-panel-mapper" aria-labelledby="cp-tab-mapper">',
      '      <div class="cp-mapper-mount" id="cp-mapper-mount"></div>',
      '    </section>',
      '    <section class="cp-tabpanel" role="tabpanel" id="cp-panel-settings" aria-labelledby="cp-tab-settings"></section>',
      '    <section class="cp-tabpanel" role="tabpanel" id="cp-panel-consoles" aria-labelledby="cp-tab-consoles"></section>',
      '  </div>',
      '</div>'
    ].join('\n');

    document.body.appendChild(el);
    backdropEl = el;

    // Fechar ao clicar fora do modal
    el.addEventListener('click', function (e) {
      if (e.target === el) close();
    });

    // Botão fechar
    var closeBtn = document.getElementById('cp-close-btn');
    if (closeBtn) {
      closeBtn.addEventListener('click', function () { close(); });
    }

    // Troca de abas
    var tabButtons = el.querySelectorAll('.cp-tab-btn[data-tab]');
    for (var i = 0; i < tabButtons.length; i++) {
      tabButtons[i].addEventListener('click', function () {
        switchTab(this.getAttribute('data-tab'));
      });
    }

    return el;
  }

  function updateTabBadge(count) {
    var badge = document.getElementById('cp-tab-pad-count');
    if (!badge) return;
    badge.textContent = String(count);
    badge.classList.toggle('has-pads', count > 0);
  }

  // -------------------------------------------------------------------------
  // Renderização: Aba 1 — Controles & Jogadores
  // -------------------------------------------------------------------------
  function computeDevicesSignature(pads, consoleInfo, assignments, disconnectedList) {
    var parts = [
      consoleInfo.id,
      consoleInfo.supports2P ? '2P' : '1P',
      assignments.p1 ? assignments.p1.key : '-',
      assignments.p2 ? assignments.p2.key : '-',
      pendingConflict ? (pendingConflict.targetKey + ':' + pendingConflict.player + ':' + pendingConflict.existingKey) : 'no-conflict'
    ];
    for (var i = 0; i < pads.length; i++) {
      parts.push(pads[i].key + '|' + pads[i].mapping + '|' + getPlayerForGamepad(pads[i].key));
    }
    for (var j = 0; j < disconnectedList.length; j++) {
      parts.push('DISC:' + disconnectedList[j].key);
    }
    return parts.join(';;');
  }

  function renderDevicesTab(forceRender) {
    var panel = document.getElementById('cp-panel-devices');
    if (!panel) return;

    var pads = readConnectedGamepads();
    updateTabBadge(pads.length);

    var consoleInfo = getConsoleInfo(detectActiveConsoleId());
    var assignments = getAssignments();

    // Limpa conflito pendente caso algum dos controles tenha sido desconectado
    if (pendingConflict) {
      var targetStillHere = pads.some(function (p) { return p.key === pendingConflict.targetKey; });
      var existingStillHere = pads.some(function (p) { return p.key === pendingConflict.existingKey; });
      if (!targetStillHere || !existingStillHere) {
        pendingConflict = null;
      }
    }

    var disconnectedList = Object.keys(disconnectedPads).map(function (k) { return disconnectedPads[k]; });
    var sig = computeDevicesSignature(pads, consoleInfo, assignments, disconnectedList);
    if (!forceRender && sig === lastDevicesSignature) {
      return;
    }
    lastDevicesSignature = sig;

    // Reseta cache de renderização de pills ao vivo pois os nós vão ser recriados
    Object.keys(locateState).forEach(function (k) {
      locateState[k].lastRenderedSig = '';
    });

    var consolePillHtml = consoleInfo.supports2P
      ? '<div class="cp-console-pill is-2p"><span class="cp-dot"></span><span><strong>' + escapeHtml(consoleInfo.name) + '</strong> — 2 jogadores locais</span></div>'
      : '<div class="cp-console-pill is-1p"><span class="cp-dot"></span><span><strong>' + escapeHtml(consoleInfo.name) + '</strong> — Apenas 1 jogador</span></div>';

    var notice1PHtml = !consoleInfo.supports2P
      ? '<div class="cp-1p-notice" role="status">⚠️ <span><strong>Modo 1P neste console:</strong> ' + escapeHtml(consoleInfo.no2PReason) + '</span></div>'
      : '';

    var conflictHtml = '';
    if (pendingConflict) {
      var prevLabel = getFriendlyName(pendingConflict.existingId) + ' (#' + pendingConflict.existingIndex + ')';
      var nextLabel = getFriendlyName(pendingConflict.targetId) + ' (#' + pendingConflict.targetIndex + ')';
      var playerLabel = pendingConflict.player === 1 ? 'Jogador 1' : 'Jogador 2';
      conflictHtml = [
        '<div class="cp-conflict-box" id="cp-conflict-box" role="alert">',
        '  <div class="cp-conflict-title">⚠️ Conflito de atribuição — ' + escapeHtml(playerLabel) + ' já ocupado</div>',
        '  <p class="cp-conflict-desc">',
        '    O <strong>' + escapeHtml(playerLabel) + '</strong> já está usando <strong>' + escapeHtml(prevLabel) + '</strong>.<br>',
        '    Deseja trocar para <strong>' + escapeHtml(nextLabel) + '</strong>? O controle anterior ficará em <strong>Nenhum</strong>.',
        '  </p>',
        '  <div class="cp-conflict-actions">',
        '    <button type="button" class="cp-btn cp-btn-primary" id="cp-conflict-confirm">Confirmar troca</button>',
        '    <button type="button" class="cp-btn" id="cp-conflict-cancel">Cancelar</button>',
        '  </div>',
        '</div>'
      ].join('\n');
    }

    var cardsHtml = '';
    if (pads.length === 0) {
      cardsHtml += [
        '<div class="cp-empty-state">',
        '  <div class="cp-empty-icon" aria-hidden="true">🎮</div>',
        '  <h3 class="cp-empty-title">Nenhum controle físico conectado</h3>',
        '  <p class="cp-empty-sub">Conecte um controle USB ou Bluetooth e aperte qualquer botão para que o navegador o reconheça aqui automaticamente.</p>',
        '</div>'
      ].join('\n');
    } else {
      cardsHtml += '<div class="cp-pad-list">';
      for (var i = 0; i < pads.length; i++) {
        var pad = pads[i];
        var friendly = getFriendlyName(pad.id);
        var mappingText = pad.mapping === 'standard' ? 'Standard' : 'Genérico';
        var mappingCls = pad.mapping === 'standard' ? 'cp-badge-standard' : 'cp-badge-generic';
        var assigned = getPlayerForGamepad(pad.key);
        var cardCls = 'cp-pad-card';
        if (assigned === 1) cardCls += ' is-p1';
        if (assigned === 2 && consoleInfo.supports2P) cardCls += ' is-p2';

        var playerBadge = '';
        if (assigned === 1) {
          playerBadge = '<span class="cp-badge cp-badge-player-1">Jogador 1</span>';
        } else if (assigned === 2) {
          playerBadge = consoleInfo.supports2P
            ? '<span class="cp-badge cp-badge-player-2">Jogador 2</span>'
            : '<span class="cp-badge cp-badge-offline">Jogador 2 (inativo neste console)</span>';
        }

        var p2DisabledAttr = consoleInfo.supports2P ? '' : ' disabled';
        var p2ReasonHtml = !consoleInfo.supports2P
          ? '<div class="cp-p2-reason">Jogador 2 indisponível em ' + escapeHtml(consoleInfo.name) + ': ' + escapeHtml(consoleInfo.no2PReason) + '</div>'
          : '';

        cardsHtml += [
          '<article class="' + cardCls + '" data-pad-key="' + escapeHtml(pad.key) + '">',
          '  <div class="cp-pad-head">',
          '    <div class="cp-pad-identity">',
          '      <div class="cp-pad-name">',
          '        <span>' + escapeHtml(friendly) + '</span>',
          '        ' + playerBadge,
          '      </div>',
          '      <div class="cp-pad-raw-id">' + escapeHtml(pad.id) + '</div>',
          '    </div>',
          '    <div class="cp-pad-badges">',
          '      <span class="cp-badge">#' + escapeHtml(pad.index) + '</span>',
          '      <span class="cp-badge ' + mappingCls + '">' + escapeHtml(mappingText) + '</span>',
          '      <span class="cp-badge cp-badge-online">● Conectado</span>',
          '    </div>',
          '  </div>',
          '  <div class="cp-live-inputs" aria-live="polite">',
          '    <span class="cp-live-idle">Aperte qualquer botão ou mova um analógico para testar este controle…</span>',
          '  </div>',
          '  <div class="cp-pad-controls">',
          '    <div class="cp-assign-group" role="group" aria-label="Atribuir jogador para ' + escapeHtml(friendly) + '">',
          '      <button type="button" class="cp-assign-btn' + (assigned === 0 ? ' active-none' : '') + '" data-action="assign" data-pad-key="' + escapeHtml(pad.key) + '" data-player="0">Nenhum</button>',
          '      <button type="button" class="cp-assign-btn' + (assigned === 1 ? ' active-p1' : '') + '" data-action="assign" data-pad-key="' + escapeHtml(pad.key) + '" data-player="1">Jogador 1</button>',
          '      <button type="button" class="cp-assign-btn' + (assigned === 2 && consoleInfo.supports2P ? ' active-p2' : '') + '" data-action="assign" data-pad-key="' + escapeHtml(pad.key) + '" data-player="2"' + p2DisabledAttr + '>Jogador 2</button>',
          '    </div>',
          '    <button type="button" class="cp-btn cp-btn-map" data-action="map" data-pad-key="' + escapeHtml(pad.key) + '" data-pad-id="' + escapeHtml(pad.id) + '">🎯 Mapear botões</button>',
          '    ' + p2ReasonHtml,
          '  </div>',
          '</article>'
        ].join('\n');
      }
      cardsHtml += '</div>';
    }

    // Cartões de controles recém-desconectados (exibidos brevemente)
    var discHtml = '';
    if (disconnectedList.length > 0) {
      discHtml = '<div class="cp-pad-list">';
      for (var d = 0; d < disconnectedList.length; d++) {
        var dp = disconnectedList[d];
        discHtml += [
          '<article class="cp-pad-card is-disconnected">',
          '  <div class="cp-pad-head">',
          '    <div class="cp-pad-identity">',
          '      <div class="cp-pad-name"><span>' + escapeHtml(getFriendlyName(dp.id)) + '</span></div>',
          '      <div class="cp-pad-raw-id">' + escapeHtml(dp.id) + '</div>',
          '    </div>',
          '    <div class="cp-pad-badges">',
          '      <span class="cp-badge">#' + escapeHtml(dp.index) + '</span>',
          '      <span class="cp-badge cp-badge-offline">○ Desconectado</span>',
          '    </div>',
          '  </div>',
          '  <div class="cp-live-idle">Recém-desconectado. Reconecte o cabo ou pareie o Bluetooth e aperte um botão.</div>',
          '</article>'
        ].join('\n');
      }
      discHtml += '</div>';
    }

    panel.innerHTML = [
      '<div class="cp-top-strip">',
      '  ' + consolePillHtml,
      '</div>',
      notice1PHtml,
      '<div class="cp-locate-banner">',
      '  <div class="cp-locate-icon" aria-hidden="true">📡</div>',
      '  <div class="cp-locate-copy">',
      '    <div class="cp-locate-title">Modo Localizar Ativo</div>',
      '    <div class="cp-locate-text">Aperte qualquer botão ou mova um analógico em qualquer controle físico para acendê-lo na lista.</div>',
      '  </div>',
      '</div>',
      conflictHtml,
      cardsHtml,
      discHtml,
      '<div class="cp-info-grid">',
      '  <div class="cp-info-card">',
      '    <div class="cp-info-card-head">',
      '      <span class="cp-info-card-title">⌨️ Teclado (Jogador 1)</span>',
      '      <span class="cp-badge cp-badge-player-1">P1</span>',
      '    </div>',
      '    <p>O teclado controla apenas o <strong>Jogador 1</strong>. Não há preset de mapeamento de teclado para Jogador 2 — para jogar em 2 pessoas, conecte um controle físico.</p>',
      '    <div class="cp-info-card-footer">',
      '      <button type="button" class="cp-btn" id="cp-go-kb-settings">Personalizar teclas do P1</button>',
      '    </div>',
      '  </div>',
      '  <div class="cp-info-card">',
      '    <div class="cp-info-card-head">',
      '      <span class="cp-info-card-title">📱 Controle Virtual (Jogador 1)</span>',
      '      <span class="cp-badge cp-badge-player-1">P1</span>',
      '    </div>',
      '    <p>Os botões touch na tela em celulares e tablets permanecem dedicados ao <strong>Jogador 1</strong>, sem entrar em conflito com controles físicos atribuídos.</p>',
      '  </div>',
      '</div>'
    ].join('\n');

    bindDevicesEvents(panel, pads);
  }

  function bindDevicesEvents(panel, pads) {
    var assignBtns = panel.querySelectorAll('button[data-action="assign"]');
    for (var i = 0; i < assignBtns.length; i++) {
      assignBtns[i].addEventListener('click', function () {
        if (this.disabled) return;
        var key = this.getAttribute('data-pad-key');
        var player = parseInt(this.getAttribute('data-player'), 10);
        if (isNaN(player)) return;

        var currentAssigned = getPlayerForGamepad(key);
        if (currentAssigned === player) return;

        var res = assignGamepad(key, player);
        if (res && res.conflict && res.existing) {
          var targetPad = null;
          for (var p = 0; p < pads.length; p++) {
            if (pads[p].key === key) {
              targetPad = pads[p];
              break;
            }
          }
          var parsedTarget = parseGamepadKey(key);
          var parsedExisting = parseGamepadKey(res.existing.key);
          pendingConflict = {
            targetKey: key,
            targetId: targetPad ? targetPad.id : parsedTarget.id,
            targetIndex: targetPad ? targetPad.index : parsedTarget.index,
            existingKey: res.existing.key,
            existingId: res.existing.id || parsedExisting.id,
            existingIndex: typeof res.existing.index === 'number' ? res.existing.index : parsedExisting.index,
            player: player
          };
          renderDevicesTab(true);
          var cBox = document.getElementById('cp-conflict-box');
          if (cBox && cBox.scrollIntoView) {
            try { cBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
          }
          return;
        }

        if (res && res.ok) {
          pendingConflict = null;
          renderDevicesTab(true);
        }
      });
    }

    var mapBtns = panel.querySelectorAll('button[data-action="map"]');
    for (var m = 0; m < mapBtns.length; m++) {
      mapBtns[m].addEventListener('click', function () {
        selectedMapperGamepadKey = this.getAttribute('data-pad-key');
        selectedMapperGamepadId = this.getAttribute('data-pad-id');
        switchTab('mapper');
      });
    }

    var confirmBtn = document.getElementById('cp-conflict-confirm');
    if (confirmBtn) {
      confirmBtn.addEventListener('click', function () {
        if (!pendingConflict) return;
        var pc = pendingConflict;
        pendingConflict = null;
        assignGamepad(pc.targetKey, pc.player, { force: true });
        renderDevicesTab(true);
      });
    }

    var cancelBtn = document.getElementById('cp-conflict-cancel');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', function () {
        pendingConflict = null;
        renderDevicesTab(true);
      });
    }

    var goKbBtn = document.getElementById('cp-go-kb-settings');
    if (goKbBtn) {
      goKbBtn.addEventListener('click', function () {
        switchTab('settings');
      });
    }
  }

  // -------------------------------------------------------------------------
  // Renderização: Aba 2 — Mapear Botões (ContinueButtonMapperUI)
  // -------------------------------------------------------------------------
  function unmountMapper() {
    if (!mapperMounted) return;
    mapperMounted = false;
    if (window.ContinueButtonMapperUI && typeof window.ContinueButtonMapperUI.unmount === 'function') {
      try {
        window.ContinueButtonMapperUI.unmount();
      } catch (e) {}
    }
  }

  function resolveInitialMapperPad() {
    var pads = readConnectedGamepads();
    if (selectedMapperGamepadKey) {
      for (var i = 0; i < pads.length; i++) {
        if (pads[i].key === selectedMapperGamepadKey) {
          return { key: pads[i].key, id: pads[i].id };
        }
      }
      if (pads.length === 0 && selectedMapperGamepadId) {
        return { key: selectedMapperGamepadKey, id: selectedMapperGamepadId };
      }
    }
    var assignments = getAssignments();
    if (assignments.p1 && assignments.p1.key) {
      for (var j = 0; j < pads.length; j++) {
        if (pads[j].key === assignments.p1.key) {
          return { key: pads[j].key, id: pads[j].id };
        }
      }
      if (pads.length === 0) {
        return { key: assignments.p1.key, id: assignments.p1.id || '' };
      }
    }
    if (pads.length > 0) {
      return { key: pads[0].key, id: pads[0].id };
    }
    return { key: null, id: null };
  }

  function mountMapperTab() {
    var mountEl = document.getElementById('cp-mapper-mount');
    if (!mountEl) return;

    var consoleId = detectActiveConsoleId();
    var target = resolveInitialMapperPad();
    selectedMapperGamepadKey = target.key;
    selectedMapperGamepadId = target.id;

    if (window.ContinueButtonMapperUI && typeof window.ContinueButtonMapperUI.mount === 'function') {
      try {
        mountEl.innerHTML = '';
        window.ContinueButtonMapperUI.mount(mountEl, {
          gamepadKey: target.key,
          gamepadId: target.id,
          consoleId: consoleId,
          onSelectGamepad: function (key, id) {
            selectedMapperGamepadKey = key || null;
            selectedMapperGamepadId = id || null;
          }
        });
        mapperMounted = true;
        return;
      } catch (e) {
        mountEl.innerHTML = '<div class="cp-mapper-fallback">Não foi possível iniciar o mapeador de botões para este controle.</div>';
        return;
      }
    }

    mountEl.innerHTML = [
      '<div class="cp-mapper-fallback">',
      '  <strong>Módulo de mapeamento por botão não carregado.</strong><br>',
      '  Verifique se <code>assets/gamepad-mapper-ui.js</code> está incluído nesta página.',
      '</div>'
    ].join('\n');
  }

  // -------------------------------------------------------------------------
  // Renderização: Aba 3 — Teclado, Touch & Analógico
  // -------------------------------------------------------------------------
  function normalizeKeyboardEventToEJS(e) {
    var key = e.key;
    var code = e.code;
    if (key === 'ArrowUp') return { ejsKey: 'up arrow', display: 'Seta ⬆️', code: 'ArrowUp' };
    if (key === 'ArrowDown') return { ejsKey: 'down arrow', display: 'Seta ⬇️', code: 'ArrowDown' };
    if (key === 'ArrowLeft') return { ejsKey: 'left arrow', display: 'Seta ⬅️', code: 'ArrowLeft' };
    if (key === 'ArrowRight') return { ejsKey: 'right arrow', display: 'Seta ➡️', code: 'ArrowRight' };
    if (key === 'Enter') return { ejsKey: 'enter', display: 'Enter ⏎', code: 'Enter' };
    if (key === ' ' || code === 'Space') return { ejsKey: 'space', display: 'Espaço ␣', code: 'Space' };
    if (key === 'Tab') return { ejsKey: 'tab', display: 'Tab ⇥', code: 'Tab' };
    if (key === 'Shift') return { ejsKey: 'shift', display: 'Shift ⇧', code: code || 'ShiftLeft' };
    if (key === 'Control') return { ejsKey: 'ctrl', display: 'Ctrl', code: code || 'ControlLeft' };
    if (key === 'Alt') return { ejsKey: 'alt', display: 'Alt', code: code || 'AltLeft' };
    if (key === 'Backspace') return { ejsKey: 'backspace', display: 'Apagar ⌫', code: 'Backspace' };
    var clean = String(key || '').toLowerCase();
    return {
      ejsKey: clean,
      display: 'Tecla ' + clean.toUpperCase(),
      code: code || ('Key' + clean.toUpperCase())
    };
  }

  function renderSettingsTab() {
    var panel = document.getElementById('cp-panel-settings');
    if (!panel) return;

    var cc = window.ContinueControls;
    if (!cc) {
      panel.innerHTML = [
        '<div class="cp-section-card">',
        '  <h3 class="cp-section-title">Configurações de Teclado, Touch & Analógico</h3>',
        '  <p class="cp-section-sub">O módulo <code>assets/gamepad-mapper.js</code> não foi encontrado nesta página.</p>',
        '</div>'
      ].join('\n');
      return;
    }

    var touch = (typeof cc.getTouchSettings === 'function')
      ? cc.getTouchSettings()
      : { size: 'large', alwaysShow: true, vibration: true };

    var analog = (typeof cc.getAnalogSettings === 'function')
      ? cc.getAnalogSettings()
      : { stickAsDpad: true, preset: 'normal', deadzone: 0.3 };

    var dzPct = Math.round((analog.deadzone || 0.3) * 100);
    var controls = (typeof cc.getControls === 'function') ? cc.getControls() : {};
    var bindings = Array.isArray(cc.DEFAULT_BINDINGS) ? cc.DEFAULT_BINDINGS : [];

    var listeningBannerHtml = '';
    if (kbListeningId) {
      var targetLabel = (controls[kbListeningId] && controls[kbListeningId].label) || kbListeningId;
      listeningBannerHtml = [
        '<div class="cp-kb-listen-banner" role="status">',
        '  <span>⌨️ Pressione a nova tecla para <strong>' + escapeHtml(targetLabel) + '</strong> (ou <strong>Esc</strong> para cancelar).</span>',
        '  <button type="button" class="cp-btn" id="cp-kb-cancel-listen">Cancelar</button>',
        '</div>'
      ].join('\n');
    }

    var kbItemsHtml = bindings.map(function (b) {
      var cur = controls[b.id] || {};
      var isListening = kbListeningId === b.id;
      var displayKey = isListening ? 'Aperte uma tecla…' : (cur.keyDisplay || b.defaultKey || '—');
      return [
        '<div class="cp-kb-item' + (isListening ? ' listening' : '') + '">',
        '  <div class="cp-kb-meta">',
        '    <div class="cp-kb-label">' + escapeHtml(b.label) + '</div>',
        '    <div class="cp-kb-hint">' + escapeHtml(b.kidHint || '') + '</div>',
        '  </div>',
        '  <button type="button" class="cp-kb-btn" data-kb-id="' + escapeHtml(b.id) + '">' + escapeHtml(displayKey) + '</button>',
        '</div>'
      ].join('\n');
    }).join('\n');

    panel.innerHTML = [
      // 1. Touch mobile
      '<div class="cp-section-card">',
      '  <div class="cp-section-head">',
      '    <div>',
      '      <h3 class="cp-section-title">📱 Tamanho dos botões touch (Celular — Jogador 1)</h3>',
      '      <p class="cp-section-sub">Ajusta o tamanho do controle virtual na tela sem afetar controles físicos.</p>',
      '    </div>',
      '    <div class="cp-opt-group" role="group" aria-label="Tamanho dos botões touch">',
      '      <button type="button" class="cp-opt-btn' + (touch.size !== 'normal' ? ' active' : '') + '" data-touch-size="large">Grandes (Recomendado)</button>',
      '      <button type="button" class="cp-opt-btn' + (touch.size === 'normal' ? ' active' : '') + '" data-touch-size="normal">Normal</button>',
      '    </div>',
      '  </div>',
      '</div>',

      // 2. Analógico + visualizador duplo ao vivo
      '<div class="cp-section-card">',
      '  <div class="cp-section-head">',
      '    <div>',
      '      <h3 class="cp-section-title">🕹️ Analógicos & Zona Morta</h3>',
      '      <p class="cp-section-sub">Use o analógico esquerdo como setinhas (D-Pad) e ajuste a sensibilidade. O visualizador lê o controle do Jogador 1 (ou o primeiro conectado).</p>',
      '    </div>',
      '  </div>',
      '  <div class="cp-analog-layout">',
      '    <div class="cp-sticks-wrap">',
      '      <div class="cp-stick-box">',
      '        <div class="cp-stick-ring">',
      '          <div class="cp-stick-dz" id="cp-stick-l-dz" style="width:' + dzPct + '%;height:' + dzPct + '%;"></div>',
      '          <div class="cp-stick-dot" id="cp-stick-l-dot"></div>',
      '        </div>',
      '        <div class="cp-stick-label">Analógico Esq</div>',
      '        <div class="cp-stick-dirs" id="cp-stick-l-dirs"></div>',
      '      </div>',
      '      <div class="cp-stick-box">',
      '        <div class="cp-stick-ring">',
      '          <div class="cp-stick-dz" id="cp-stick-r-dz" style="width:' + dzPct + '%;height:' + dzPct + '%;"></div>',
      '          <div class="cp-stick-dot" id="cp-stick-r-dot"></div>',
      '        </div>',
      '        <div class="cp-stick-label">Analógico Dir</div>',
      '        <div class="cp-stick-dirs" id="cp-stick-r-dirs"></div>',
      '      </div>',
      '    </div>',
      '    <div class="cp-analog-controls">',
      '      <div class="cp-analog-row">',
      '        <div>',
      '          <div class="cp-kb-label">Analógico como D-Pad</div>',
      '          <div class="cp-kb-hint">Converte o stick esquerdo em 8 direções digitais</div>',
      '        </div>',
      '        <div class="cp-opt-group" role="group" aria-label="Analógico como D-Pad">',
      '          <button type="button" class="cp-opt-btn' + (analog.stickAsDpad !== false ? ' active' : '') + '" data-stick-dpad="on">Ligado</button>',
      '          <button type="button" class="cp-opt-btn' + (analog.stickAsDpad === false ? ' active' : '') + '" data-stick-dpad="off">Desligado</button>',
      '        </div>',
      '      </div>',
      '      <div class="cp-analog-row">',
      '        <div>',
      '          <div class="cp-kb-label">Sensibilidade (Zona morta)</div>',
      '          <div class="cp-kb-hint">Evita movimento fantasma quando o controle está gasto</div>',
      '        </div>',
      '        <div class="cp-opt-group" role="group" aria-label="Sensibilidade do analógico">',
      '          <button type="button" class="cp-opt-btn' + (analog.preset === 'sensivel' ? ' active' : '') + '" data-stick-preset="sensivel">Sensível</button>',
      '          <button type="button" class="cp-opt-btn' + (analog.preset === 'normal' ? ' active' : '') + '" data-stick-preset="normal">Normal</button>',
      '          <button type="button" class="cp-opt-btn' + (analog.preset === 'firme' ? ' active' : '') + '" data-stick-preset="firme">Firme</button>',
      '        </div>',
      '      </div>',
      '      <div class="cp-analog-pad-info" id="cp-analog-pad-info">Nenhum controle físico conectado para leitura ao vivo.</div>',
      '    </div>',
      '  </div>',
      '</div>',

      // 3. Teclado do Jogador 1
      '<div class="cp-section-card">',
      '  <div class="cp-section-head">',
      '    <div>',
      '      <h3 class="cp-section-title">⌨️ Teclas do Teclado (Somente Jogador 1)</h3>',
      '      <p class="cp-section-sub">Clique em uma tecla para trocar. Estas teclas valem exclusivamente para o Jogador 1 (não existe preset de teclado para Jogador 2).</p>',
      '    </div>',
      '    <button type="button" class="cp-btn" id="cp-kb-reset-btn">↺ Voltar ao Padrão do Teclado</button>',
      '  </div>',
      listeningBannerHtml,
      '  <div class="cp-kb-grid">' + kbItemsHtml + '</div>',
      '</div>'
    ].join('\n');

    bindSettingsEvents(panel);
  }

  function bindSettingsEvents(panel) {
    var cc = window.ContinueControls;
    if (!cc) return;

    // Touch size
    var touchBtns = panel.querySelectorAll('button[data-touch-size]');
    for (var t = 0; t < touchBtns.length; t++) {
      touchBtns[t].addEventListener('click', function () {
        var size = this.getAttribute('data-touch-size') === 'normal' ? 'normal' : 'large';
        var current = (typeof cc.getTouchSettings === 'function')
          ? cc.getTouchSettings()
          : { size: 'large', alwaysShow: true, vibration: true };
        cc.saveTouchSettings({
          size: size,
          alwaysShow: current.alwaysShow !== false,
          vibration: current.vibration !== false
        });
        renderSettingsTab();
      });
    }

    // Analog toggle
    var stickBtns = panel.querySelectorAll('button[data-stick-dpad]');
    for (var s = 0; s < stickBtns.length; s++) {
      stickBtns[s].addEventListener('click', function () {
        var on = this.getAttribute('data-stick-dpad') === 'on';
        var cur = (typeof cc.getAnalogSettings === 'function')
          ? cc.getAnalogSettings()
          : { stickAsDpad: true, preset: 'normal' };
        cc.saveAnalogSettings({
          stickAsDpad: on,
          preset: cur.preset || 'normal'
        });
        renderSettingsTab();
      });
    }

    // Analog deadzone preset
    var presetBtns = panel.querySelectorAll('button[data-stick-preset]');
    for (var p = 0; p < presetBtns.length; p++) {
      presetBtns[p].addEventListener('click', function () {
        var preset = this.getAttribute('data-stick-preset');
        var cur = (typeof cc.getAnalogSettings === 'function')
          ? cc.getAnalogSettings()
          : { stickAsDpad: true, preset: 'normal' };
        cc.saveAnalogSettings({
          stickAsDpad: cur.stickAsDpad !== false,
          preset: preset
        });
        renderSettingsTab();
      });
    }

    // Keyboard remapping buttons
    var kbBtns = panel.querySelectorAll('button[data-kb-id]');
    for (var k = 0; k < kbBtns.length; k++) {
      kbBtns[k].addEventListener('click', function () {
        var id = this.getAttribute('data-kb-id');
        kbListeningId = (kbListeningId === id) ? null : id;
        renderSettingsTab();
      });
    }

    var cancelKb = document.getElementById('cp-kb-cancel-listen');
    if (cancelKb) {
      cancelKb.addEventListener('click', function () {
        kbListeningId = null;
        renderSettingsTab();
      });
    }

    var resetKb = document.getElementById('cp-kb-reset-btn');
    if (resetKb) {
      resetKb.addEventListener('click', function () {
        kbListeningId = null;
        if (typeof cc.resetControls === 'function') {
          cc.resetControls();
        }
        renderSettingsTab();
      });
    }
  }

  function updateAnalogVisualizer(pads) {
    if (activeTab !== 'settings' || !backdropEl) return;
    var cc = window.ContinueControls;
    var dotL = document.getElementById('cp-stick-l-dot');
    var dotR = document.getElementById('cp-stick-r-dot');
    var dirsL = document.getElementById('cp-stick-l-dirs');
    var dirsR = document.getElementById('cp-stick-r-dirs');
    var infoEl = document.getElementById('cp-analog-pad-info');
    if (!dotL || !dotR) return;

    // Prioriza controle atribuído ao Jogador 1; senão o primeiro conectado
    var assignments = getAssignments();
    var target = null;
    if (assignments.p1 && assignments.p1.key) {
      for (var i = 0; i < pads.length; i++) {
        if (pads[i].key === assignments.p1.key) {
          target = pads[i];
          break;
        }
      }
    }
    if (!target && pads.length > 0) target = pads[0];

    var analog = (cc && typeof cc.getAnalogSettings === 'function')
      ? cc.getAnalogSettings()
      : { stickAsDpad: true, deadzone: 0.3 };
    var dz = analog.deadzone || 0.3;

    if (!target || !target.pad || !target.pad.axes || target.pad.axes.length < 2) {
      dotL.style.transform = 'translate(0px, 0px)';
      dotL.classList.remove('live');
      dotR.style.transform = 'translate(0px, 0px)';
      dotR.classList.remove('live');
      if (dirsL) dirsL.textContent = '';
      if (dirsR) dirsR.textContent = '';
      if (infoEl) infoEl.textContent = 'Nenhum controle físico conectado para leitura ao vivo.';
      return;
    }

    var ax0 = target.pad.axes[0] || 0;
    var ax1 = target.pad.axes[1] || 0;
    var ax2 = target.pad.axes.length >= 4 ? (target.pad.axes[2] || 0) : 0;
    var ax3 = target.pad.axes.length >= 4 ? (target.pad.axes[3] || 0) : 0;

    var maxOffset = 26;
    dotL.style.transform = 'translate(' + (ax0 * maxOffset).toFixed(1) + 'px, ' + (ax1 * maxOffset).toFixed(1) + 'px)';
    dotR.style.transform = 'translate(' + (ax2 * maxOffset).toFixed(1) + 'px, ' + (ax3 * maxOffset).toFixed(1) + 'px)';

    var magL = Math.sqrt(ax0 * ax0 + ax1 * ax1);
    var magR = Math.sqrt(ax2 * ax2 + ax3 * ax3);
    dotL.classList.toggle('live', magL >= dz);
    dotR.classList.toggle('live', magR >= dz);

    if (cc && typeof cc.stickToDirections === 'function') {
      var dL = cc.stickToDirections(ax0, ax1, dz);
      var dR = cc.stickToDirections(ax2, ax3, dz);
      if (dirsL) dirsL.textContent = formatDirsLabel(dL);
      if (dirsR) dirsR.textContent = formatDirsLabel(dR);
    }

    if (infoEl) {
      var slotTxt = (assignments.p1 && assignments.p1.key === target.key) ? 'Jogador 1' : 'Primeiro conectado';
      infoEl.textContent = 'Lendo: ' + getFriendlyName(target.id) + ' (#' + target.index + ' — ' + slotTxt + ')';
    }
  }

  function formatDirsLabel(d) {
    if (!d) return '';
    var out = '';
    if (d.up) out += '↑';
    if (d.down) out += '↓';
    if (d.left) out += '←';
    if (d.right) out += '→';
    return out;
  }

  // -------------------------------------------------------------------------
  // Renderização: Aba 4 — Consoles 2P
  // -------------------------------------------------------------------------
  function renderConsolesTab() {
    var panel = document.getElementById('cp-panel-consoles');
    if (!panel) return;

    var activeId = detectActiveConsoleId();
    var all = getAllConsolesMeta();
    var with2P = all.filter(function (c) { return c.supports2P; });
    var only1P = all.filter(function (c) { return !c.supports2P; });

    function buildRows(items) {
      return items.map(function (c) {
        var isActive = c.id === activeId;
        var activeChip = isActive ? '<span class="cp-active-chip">Console ativo</span>' : '';
        var statusBadge = c.supports2P
          ? '<span class="cp-status-2p">✓ Até 2 jogadores locais</span>'
          : '<span class="cp-status-1p">✕ Apenas 1 jogador</span>';
        var detailText = c.supports2P
          ? 'Suporte real a 2 controles físicos locais na mesma tela (atribua Jogador 1 e Jogador 2 na aba Controles).'
          : c.no2PReason;

        return [
          '<tr class="' + (isActive ? 'is-active-console' : '') + '">',
          '  <td><div class="cp-console-name-cell"><span>' + escapeHtml(c.name) + '</span>' + activeChip + '</div></td>',
          '  <td>' + statusBadge + '</td>',
          '  <td>' + escapeHtml(detailText) + '</td>',
          '</tr>'
        ].join('\n');
      }).join('\n');
    }

    panel.innerHTML = [
      '<div class="cp-section-card">',
      '  <div>',
      '    <h3 class="cp-section-title">🟢 Consoles com 2 jogadores locais reais (' + with2P.length + ')</h3>',
      '    <p class="cp-section-sub">Conecte dois controles USB ou Bluetooth (ou use teclado/touch para P1 + controle físico para P2).</p>',
      '  </div>',
      '  <div class="cp-consoles-table-wrap">',
      '    <table class="cp-consoles-table">',
      '      <thead><tr><th>Console</th><th>Suporte</th><th>Observações</th></tr></thead>',
      '      <tbody>' + buildRows(with2P) + '</tbody>',
      '    </table>',
      '  </div>',
      '</div>',
      '<div class="cp-section-card">',
      '  <div>',
      '    <h3 class="cp-section-title">🟡 Portáteis sem 2 jogadores locais na mesma tela (' + only1P.length + ')</h3>',
      '    <p class="cp-section-sub">Nestes consoles, o botão Jogador 2 fica desabilitado para refletir o funcionamento real do hardware original.</p>',
      '  </div>',
      '  <div class="cp-consoles-table-wrap">',
      '    <table class="cp-consoles-table">',
      '      <thead><tr><th>Console</th><th>Suporte</th><th>Motivo técnico</th></tr></thead>',
      '      <tbody>' + buildRows(only1P) + '</tbody>',
      '    </table>',
      '  </div>',
      '</div>'
    ].join('\n');
  }

  // -------------------------------------------------------------------------
  // Troca de abas & loop de monitoramento
  // -------------------------------------------------------------------------
  function switchTab(tabName) {
    var allowed = { devices: true, mapper: true, settings: true, consoles: true };
    var next = allowed[tabName] ? tabName : 'devices';

    if (activeTab === 'mapper' && next !== 'mapper') {
      unmountMapper();
    }
    if (activeTab === 'settings' && next !== 'settings' && kbListeningId) {
      kbListeningId = null;
    }

    activeTab = next;
    ensureDOM();

    var tabBtns = backdropEl.querySelectorAll('.cp-tab-btn[data-tab]');
    for (var i = 0; i < tabBtns.length; i++) {
      var isThis = tabBtns[i].getAttribute('data-tab') === next;
      tabBtns[i].classList.toggle('active', isThis);
      tabBtns[i].setAttribute('aria-selected', isThis ? 'true' : 'false');
    }

    var panels = {
      devices: document.getElementById('cp-panel-devices'),
      mapper: document.getElementById('cp-panel-mapper'),
      settings: document.getElementById('cp-panel-settings'),
      consoles: document.getElementById('cp-panel-consoles')
    };
    Object.keys(panels).forEach(function (k) {
      if (panels[k]) panels[k].classList.toggle('active', k === next);
    });

    if (next === 'devices') {
      renderDevicesTab(true);
    } else if (next === 'mapper') {
      mountMapperTab();
    } else if (next === 'settings') {
      renderSettingsTab();
    } else if (next === 'consoles') {
      renderConsolesTab();
    }
  }

  function startMonitoring() {
    stopMonitoring();

    function frame() {
      if (!panelOpen) return;
      var pads = readConnectedGamepads();
      var now = Date.now();
      updateTabBadge(pads.length);

      if (activeTab === 'devices') {
        renderDevicesTab(false);
        updateLocateHighlights(pads, now);
      } else if (activeTab === 'settings') {
        updateAnalogVisualizer(pads);
      }

      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);

    pollTimerId = setInterval(function () {
      if (!panelOpen) return;
      var pads = readConnectedGamepads();
      updateTabBadge(pads.length);
      if (activeTab === 'devices') {
        renderDevicesTab(false);
      } else if (activeTab === 'consoles') {
        renderConsolesTab();
      }
    }, POLL_INTERVAL_MS);
  }

  function stopMonitoring() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (pollTimerId !== null) {
      clearInterval(pollTimerId);
      pollTimerId = null;
    }
  }

  // -------------------------------------------------------------------------
  // Listeners globais (teclado, gamepads, eventos cross-module)
  // -------------------------------------------------------------------------
  function onKeyDown(e) {
    if (!panelOpen) return;

    // Captura de tecla na Aba 3 (Teclado P1)
    if (kbListeningId && activeTab === 'settings') {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        kbListeningId = null;
        renderSettingsTab();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      var cc = window.ContinueControls;
      if (cc && typeof cc.getControls === 'function' && typeof cc.saveControls === 'function') {
        var norm = normalizeKeyboardEventToEJS(e);
        var current = cc.getControls();
        if (current[kbListeningId]) {
          current[kbListeningId].key = norm.ejsKey;
          current[kbListeningId].code = norm.code;
          current[kbListeningId].keyDisplay = norm.display;
          cc.saveControls(current);
        }
      }
      kbListeningId = null;
      renderSettingsTab();
      return;
    }

    // Não fecha modal se o mapeador de botões estiver capturando um botão
    if (e.key === 'Escape') {
      if (
        window.ContinueButtonMapperUI &&
        typeof window.ContinueButtonMapperUI.isListening === 'function'
      ) {
        try {
          if (window.ContinueButtonMapperUI.isListening()) return;
        } catch (err) {}
      }
      e.preventDefault();
      close();
    }
  }

  function onGamepadConnected(e) {
    var pad = e && e.gamepad;
    if (pad) {
      var key = makeGamepadKey(pad);
      if (disconnectedPads[key]) delete disconnectedPads[key];
      lastKnownPads[key] = { key: key, id: pad.id || 'Controle', index: pad.index, mapping: pad.mapping || '' };
    }
    if (!panelOpen) return;
    refresh();
  }

  function onGamepadDisconnected(e) {
    var pad = e && e.gamepad;
    if (pad && panelOpen) {
      var key = makeGamepadKey(pad);
      disconnectedPads[key] = {
        key: key,
        id: pad.id || 'Controle',
        index: pad.index,
        mapping: pad.mapping || '',
        at: Date.now()
      };
      delete lastKnownPads[key];
    }
    if (!panelOpen) return;
    refresh();
  }

  function onExternalConfigUpdate() {
    if (!panelOpen) return;
    if (activeTab === 'devices') renderDevicesTab(true);
    else if (activeTab === 'consoles') renderConsolesTab();
  }

  function onControlsOrPrefsUpdate() {
    if (!panelOpen) return;
    if (activeTab === 'settings' && !kbListeningId) {
      renderSettingsTab();
    }
  }

  function onStorageUpdate(e) {
    if (!panelOpen) return;
    if (!e || !e.key || /gamepad|control|touch|analog/i.test(e.key)) {
      if (activeTab === 'devices') renderDevicesTab(true);
      else if (activeTab === 'settings' && !kbListeningId) renderSettingsTab();
      else if (activeTab === 'consoles') renderConsolesTab();
    }
  }

  function bindGlobalListeners() {
    if (globalListenersBound) return;
    globalListenersBound = true;

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('gamepadconnected', onGamepadConnected);
    window.addEventListener('gamepaddisconnected', onGamepadDisconnected);
    window.addEventListener('continue:gamepad-config-updated', onExternalConfigUpdate);
    window.addEventListener('continue:controls-updated', onControlsOrPrefsUpdate);
    window.addEventListener('continue:touch-updated', onControlsOrPrefsUpdate);
    window.addEventListener('continue:analog-updated', onControlsOrPrefsUpdate);
    window.addEventListener('storage', onStorageUpdate);
  }

  function subscribeRuntime() {
    if (runtimeUnsub) return;
    if (window.ContinueGamepadRuntime && typeof window.ContinueGamepadRuntime.subscribe === 'function') {
      try {
        runtimeUnsub = window.ContinueGamepadRuntime.subscribe(function () {
          if (!panelOpen) return;
          if (activeTab === 'devices') renderDevicesTab(true);
        });
      } catch (e) {
        runtimeUnsub = null;
      }
    }
  }

  function unsubscribeRuntime() {
    if (typeof runtimeUnsub === 'function') {
      try { runtimeUnsub(); } catch (e) {}
    }
    runtimeUnsub = null;
  }

  // -------------------------------------------------------------------------
  // API Pública
  // -------------------------------------------------------------------------
  function open(opts) {
    var options = opts || {};
    ensureDOM();
    bindGlobalListeners();
    subscribeRuntime();

    if (options.consoleId) {
      selectedConsoleOverride = normalizeConsoleIdLocal(options.consoleId);
    } else {
      selectedConsoleOverride = null;
    }

    if (options.gamepadKey) {
      selectedMapperGamepadKey = options.gamepadKey;
      var pads = readConnectedGamepads();
      selectedMapperGamepadId = null;
      for (var i = 0; i < pads.length; i++) {
        if (pads[i].key === options.gamepadKey) {
          selectedMapperGamepadId = pads[i].id;
          break;
        }
      }
      if (!selectedMapperGamepadId && String(options.gamepadKey).lastIndexOf('::') !== -1) {
        selectedMapperGamepadId = parseGamepadKey(options.gamepadKey).id;
      }
    }

    var wasOpen = panelOpen;
    panelOpen = true;
    pendingConflict = null;
    kbListeningId = null;

    backdropEl.classList.add('open');
    document.body.classList.add('cp-modal-open');

    var targetTab = options.tab || (wasOpen ? activeTab : 'devices');
    switchTab(targetTab);

    notifyModalState(true);
    startMonitoring();
  }

  function close() {
    if (!panelOpen) return;
    panelOpen = false;
    pendingConflict = null;
    kbListeningId = null;

    stopMonitoring();
    unmountMapper();
    unsubscribeRuntime();

    if (backdropEl) {
      backdropEl.classList.remove('open');
    }
    document.body.classList.remove('cp-modal-open');

    notifyModalState(false);
  }

  function isOpen() {
    return panelOpen;
  }

  function refresh() {
    if (!panelOpen) return;
    var pads = readConnectedGamepads();
    updateTabBadge(pads.length);

    if (activeTab === 'devices') {
      renderDevicesTab(true);
      updateLocateHighlights(pads, Date.now());
    } else if (activeTab === 'mapper') {
      if (!mapperMounted) mountMapperTab();
    } else if (activeTab === 'settings') {
      if (!kbListeningId) renderSettingsTab();
      updateAnalogVisualizer(pads);
    } else if (activeTab === 'consoles') {
      renderConsolesTab();
    }
  }

  window.ContinueControllersPanel = {
    open: open,
    close: close,
    isOpen: isOpen,
    refresh: refresh
  };
})();
