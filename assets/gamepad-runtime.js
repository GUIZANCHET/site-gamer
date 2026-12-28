/**
 * Continue? — Runtime Universal de Gamepads (1P/2P, Perfis, Mixer, Desconexão)
 * - Identidade estável por gamepadKey (`${pad.id}::${pad.index}`) e gamepadId (`pad.id`)
 * - Persistência de atribuições em `continue_gamepad_assignments_v1`
 * - Mixer multi-fonte por jogador (virtual 'vg', físico 'phys', teclado 'kb')
 * - Supressão do GamepadHandler nativo do EmulatorJS sem afetar teclado P1
 * - Restauração automática na reconexão e aviso não-bloqueante de desconexão
 * - Suporte a host hooks (ex.: Flycast WASM no dreamcast-player.html)
 */
(function () {
  'use strict';

  var ASSIGNMENTS_KEY = 'continue_gamepad_assignments_v1';
  var PROFILES_KEY = 'continue_gamepad_profiles_v1';
  var GAME_PREFS_KEY = 'continue_game_input_prefs_v1';
  var ANALOG_KEY = 'continue_analog_settings_v1';
  var MODE_EVENT_NAME = 'continue:game-input-mode-updated';

  var BUTTON_THRESHOLD = 0.35;
  var DEFAULT_ANALOG_DEADZONE = 0.22;
  var DEFAULT_ANALOG_SENSITIVITY = 1.0;
  var DEFAULT_DIGITAL_AXIS_DEADZONE = 0.55;

  var CONSOLE_2P_SUPPORT = {
    snes: {
      consoleId: 'snes',
      core: 'snes9x',
      maxPlayers: 2,
      supports2P: true,
      reason: ''
    },
    ps1: {
      consoleId: 'ps1',
      core: 'pcsx_rearmed',
      maxPlayers: 2,
      supports2P: true,
      reason: ''
    },
    n64: {
      consoleId: 'n64',
      core: 'mupen64plus_next',
      maxPlayers: 2,
      supports2P: true,
      reason: ''
    },
    neogeo: {
      consoleId: 'neogeo',
      core: 'fbneo',
      maxPlayers: 2,
      supports2P: true,
      reason: ''
    },
    sega: {
      consoleId: 'sega',
      core: 'genesis_plus_gx',
      maxPlayers: 2,
      supports2P: true,
      reason: ''
    },
    dreamcast: {
      consoleId: 'dreamcast',
      core: 'flycast_libretro',
      maxPlayers: 2,
      supports2P: true,
      reason: ''
    },
    nes: {
      consoleId: 'nes',
      core: 'fceumm',
      maxPlayers: 2,
      supports2P: true,
      reason: 'O core NES suporta 2P (a ROM embutida codemaster.nes é 1P).'
    },
    gb: {
      consoleId: 'gb',
      core: 'gambatte',
      maxPlayers: 1,
      supports2P: false,
      reason: 'Game Boy é portátil 1P (multiplayer exigia cabo Game Link entre dois aparelhos).'
    },
    gbc: {
      consoleId: 'gbc',
      core: 'gambatte',
      maxPlayers: 1,
      supports2P: false,
      reason: 'Game Boy Color é portátil 1P (multiplayer exigia cabo Game Link / infravermelho).'
    },
    gba: {
      consoleId: 'gba',
      core: 'mgba',
      maxPlayers: 1,
      supports2P: false,
      reason: 'Game Boy Advance é portátil 1P (multiplayer exigia cabo Game Link / Wireless Adapter).'
    },
    psp: {
      consoleId: 'psp',
      core: 'ppsspp',
      maxPlayers: 1,
      supports2P: false,
      reason: 'PSP é portátil 1P (multiplayer exigia rede Wi-Fi Ad-Hoc entre dois PSPs).'
    }
  };

  var STICK_AS_DPAD_CONSOLES = {
    snes: true,
    ps1: true,
    sega: true,
    neogeo: true,
    nes: true,
    gb: true,
    gbc: true,
    gba: true
  };

  var STRICT_ANALOG_CONSOLES = {
    n64: true,
    dreamcast: true,
    psp: true
  };

  var parkedAxesByPad = {};

  // Perfis W3C Standard de fallback (usados se gamepad-profiles.js não estiver carregado)
  var COMMON_DPAD_SYS = {
    2: { type: 'button', index: 8 },  // SELECT / COIN / MODE
    3: { type: 'button', index: 9 },  // START
    4: { type: 'button', index: 12 }, // DPAD_UP
    5: { type: 'button', index: 13 }, // DPAD_DOWN
    6: { type: 'button', index: 14 }, // DPAD_LEFT
    7: { type: 'button', index: 15 }  // DPAD_RIGHT
  };

  function makeFallbackProfile(extra) {
    var out = {};
    var k;
    for (k in COMMON_DPAD_SYS) {
      if (Object.prototype.hasOwnProperty.call(COMMON_DPAD_SYS, k)) {
        out[k] = COMMON_DPAD_SYS[k];
      }
    }
    for (k in extra) {
      if (Object.prototype.hasOwnProperty.call(extra, k)) {
        out[k] = extra[k];
      }
    }
    return out;
  }

  var FALLBACK_PROFILES = {
    snes: makeFallbackProfile({
      0: { type: 'button', index: 0 },  // B
      8: { type: 'button', index: 1 },  // A
      1: { type: 'button', index: 2 },  // Y
      9: { type: 'button', index: 3 },  // X
      10: { type: 'button', index: 4 }, // L
      11: { type: 'button', index: 5 }  // R
    }),
    ps1: makeFallbackProfile({
      0: { type: 'button', index: 0 },  // Cross
      8: { type: 'button', index: 1 },  // Circle
      1: { type: 'button', index: 2 },  // Square
      9: { type: 'button', index: 3 },  // Triangle
      10: { type: 'button', index: 4 }, // L1
      11: { type: 'button', index: 5 }, // R1
      12: { type: 'button', index: 6 }, // L2
      13: { type: 'button', index: 7 }, // R2
      14: { type: 'button', index: 10 }, // L3
      15: { type: 'button', index: 11 }, // R3
      16: { type: 'axis', index: 0, dir: 1 },
      17: { type: 'axis', index: 0, dir: -1 },
      18: { type: 'axis', index: 1, dir: 1 },
      19: { type: 'axis', index: 1, dir: -1 },
      20: { type: 'axis', index: 2, dir: 1 },
      21: { type: 'axis', index: 2, dir: -1 },
      22: { type: 'axis', index: 3, dir: 1 },
      23: { type: 'axis', index: 3, dir: -1 }
    }),
    n64: {
      0: { type: 'button', index: 1 },  // A (BUTTON_2)
      1: { type: 'button', index: 0 },  // B (BUTTON_1)
      3: { type: 'button', index: 9 },  // START
      4: { type: 'button', index: 12 }, // DPAD_UP
      5: { type: 'button', index: 13 }, // DPAD_DOWN
      6: { type: 'button', index: 14 }, // DPAD_LEFT
      7: { type: 'button', index: 15 }, // DPAD_RIGHT
      10: { type: 'button', index: 4 }, // L
      11: { type: 'button', index: 5 }, // R
      12: { type: 'button', index: 6 }, // Z
      16: { type: 'axis', index: 0, dir: 1 },
      17: { type: 'axis', index: 0, dir: -1 },
      18: { type: 'axis', index: 1, dir: 1 },
      19: { type: 'axis', index: 1, dir: -1 },
      20: { type: 'axis', index: 2, dir: 1 },  // C-Right
      21: { type: 'axis', index: 2, dir: -1 }, // C-Left
      22: { type: 'axis', index: 3, dir: 1 },  // C-Down
      23: { type: 'axis', index: 3, dir: -1 }  // C-Up
    },
    neogeo: makeFallbackProfile({
      0: { type: 'button', index: 0 }, // A
      8: { type: 'button', index: 1 }, // B
      1: { type: 'button', index: 2 }, // C
      9: { type: 'button', index: 3 }  // D
    }),
    sega: makeFallbackProfile({
      0: { type: 'button', index: 0 },  // B
      8: { type: 'button', index: 1 },  // C
      1: { type: 'button', index: 2 },  // A
      9: { type: 'button', index: 3 },  // Y
      10: { type: 'button', index: 4 }, // X
      11: { type: 'button', index: 5 }  // Z
    }),
    dreamcast: {
      0: { type: 'button', index: 0 },  // A
      8: { type: 'button', index: 1 },  // B
      1: { type: 'button', index: 2 },  // X
      9: { type: 'button', index: 3 },  // Y
      3: { type: 'button', index: 9 },  // START
      4: { type: 'button', index: 12 }, // DPAD_UP
      5: { type: 'button', index: 13 }, // DPAD_DOWN
      6: { type: 'button', index: 14 }, // DPAD_LEFT
      7: { type: 'button', index: 15 }, // DPAD_RIGHT
      10: { type: 'button', index: 4 }, // L1 fallback
      11: { type: 'button', index: 5 }, // R1 fallback
      12: [{ type: 'button', index: 6 }, { type: 'button', index: 4 }], // L Trigger
      13: [{ type: 'button', index: 7 }, { type: 'button', index: 5 }], // R Trigger
      16: { type: 'axis', index: 0, dir: 1 },
      17: { type: 'axis', index: 0, dir: -1 },
      18: { type: 'axis', index: 1, dir: 1 },
      19: { type: 'axis', index: 1, dir: -1 }
    },
    nes: makeFallbackProfile({
      0: { type: 'button', index: 0 }, // B
      8: { type: 'button', index: 1 }  // A
    }),
    gb: makeFallbackProfile({
      0: { type: 'button', index: 0 }, // B
      8: { type: 'button', index: 1 }  // A
    }),
    gbc: makeFallbackProfile({
      0: { type: 'button', index: 0 }, // B
      8: { type: 'button', index: 1 }  // A
    }),
    gba: makeFallbackProfile({
      0: { type: 'button', index: 0 },  // B
      8: { type: 'button', index: 1 },  // A
      10: { type: 'button', index: 4 }, // L
      11: { type: 'button', index: 5 }  // R
    }),
    psp: makeFallbackProfile({
      0: { type: 'button', index: 0 },  // Cross
      8: { type: 'button', index: 1 },  // Circle
      1: { type: 'button', index: 2 },  // Square
      9: { type: 'button', index: 3 },  // Triangle
      10: { type: 'button', index: 4 }, // L
      11: { type: 'button', index: 5 }, // R
      16: { type: 'axis', index: 0, dir: 1 },
      17: { type: 'axis', index: 0, dir: -1 },
      18: { type: 'axis', index: 1, dir: 1 },
      19: { type: 'axis', index: 1, dir: -1 }
    })
  };

  function normalizeConsoleId(raw) {
    if (!raw) return '';
    var s = String(raw).toLowerCase().trim();
    if (!s) return '';
    // Se for caminho ou URL, tenta extrair prefixo de player/página
    if (s.indexOf('/') !== -1 || s.indexOf('.html') !== -1 || s.indexOf('?') !== -1) {
      var clean = s.split('?')[0].split('#')[0];
      var parts = clean.split('/');
      var file = parts[parts.length - 1] || '';
      var m = file.match(/^([a-z0-9_-]+)-player\.html$/i);
      if (m) s = m[1];
      else {
        var m2 = file.match(/^([a-z0-9_-]+)\.html$/i);
        if (m2 && m2[1] !== 'index' && m2[1] !== 'player') s = m2[1];
      }
    }
    var aliases = {
      snes: 'snes',
      snes9x: 'snes',
      supernintendo: 'snes',
      'super-nintendo': 'snes',
      sfc: 'snes',
      ps1: 'ps1',
      psx: 'ps1',
      playstation: 'ps1',
      pcsx: 'ps1',
      pcsx_rearmed: 'ps1',
      n64: 'n64',
      nintendo64: 'n64',
      'nintendo-64': 'n64',
      mupen64plus: 'n64',
      mupen64plus_next: 'n64',
      neogeo: 'neogeo',
      'neo-geo': 'neogeo',
      arcade: 'neogeo',
      fbneo: 'neogeo',
      fba: 'neogeo',
      sega: 'sega',
      segamd: 'sega',
      megadrive: 'sega',
      'mega-drive': 'sega',
      genesis: 'sega',
      genesis_plus_gx: 'sega',
      dreamcast: 'dreamcast',
      dc: 'dreamcast',
      flycast: 'dreamcast',
      flycast_libretro: 'dreamcast',
      reicast: 'dreamcast',
      nes: 'nes',
      nintendinho: 'nes',
      famicom: 'nes',
      fceumm: 'nes',
      gb: 'gb',
      gameboy: 'gb',
      'game-boy': 'gb',
      gambatte: 'gb',
      gbc: 'gbc',
      gameboycolor: 'gbc',
      'game-boy-color': 'gbc',
      gba: 'gba',
      gameboyadvance: 'gba',
      'game-boy-advance': 'gba',
      mgba: 'gba',
      psp: 'psp',
      ppsspp: 'psp'
    };
    return aliases[s] || (CONSOLE_2P_SUPPORT[s] ? s : '');
  }

  function detectConsoleId() {
    // 1. Variável global explícita
    try {
      if (window.__continueCurrentGame && window.__continueCurrentGame.consoleId) {
        var fromGlobal = normalizeConsoleId(window.__continueCurrentGame.consoleId);
        if (fromGlobal) return fromGlobal;
      }
    } catch (_) {}

    // 2. Iframe ativo na página pai (#game-frame ou #emulator-frame)
    try {
      if (typeof document !== 'undefined') {
        var frame = document.getElementById('game-frame') || document.getElementById('emulator-frame');
        if (frame) {
          var fsrc = frame.getAttribute('src') || frame.src || '';
          if (fsrc) {
            var fromFrame = normalizeConsoleId(fsrc);
            if (fromFrame) return fromFrame;
          }
        }
      }
    } catch (_) {}

    // 3. window.EJS_core
    try {
      if (window.EJS_core) {
        var fromCore = normalizeConsoleId(window.EJS_core);
        if (fromCore) return fromCore;
      }
    } catch (_) {}

    // 4. location.pathname
    try {
      if (typeof location !== 'undefined' && location.pathname) {
        var fromPath = normalizeConsoleId(location.pathname);
        if (fromPath) return fromPath;
      }
    } catch (_) {}

    // 5. Fallback query param
    try {
      if (typeof location !== 'undefined' && location.search && typeof URLSearchParams === 'function') {
        var q = new URLSearchParams(location.search);
        var fromQuery = normalizeConsoleId(q.get('console') || q.get('core') || '');
        if (fromQuery) return fromQuery;
      }
    } catch (_) {}

    return '';
  }

  function getConsoleSupport(consoleId) {
    var norm = normalizeConsoleId(consoleId || detectConsoleId());
    if (norm && CONSOLE_2P_SUPPORT[norm]) {
      var info = CONSOLE_2P_SUPPORT[norm];
      return {
        consoleId: info.consoleId,
        maxPlayers: info.maxPlayers,
        supports2P: info.supports2P,
        reason: info.reason
      };
    }
    return {
      consoleId: norm || '',
      maxPlayers: 2,
      supports2P: true,
      reason: ''
    };
  }

  function isPlayerPage(pathname) {
    return /(?:^|\/)(?:[a-z0-9_-]+-)?player\.html$/i.test(String(pathname || ''));
  }

  function isDreamcastPlayer(pathname) {
    return /(?:^|\/)dreamcast-player\.html$/i.test(String(pathname || ''));
  }

  function makePadKey(pad) {
    return String(pad.id || 'gamepad') + '::' + String(pad.index);
  }

  function parsePadKey(key) {
    var s = String(key || '');
    var sep = s.lastIndexOf('::');
    if (sep === -1) return { key: s, id: s, index: 0 };
    var idx = parseInt(s.slice(sep + 2), 10);
    return {
      key: s,
      id: s.slice(0, sep),
      index: isNaN(idx) ? 0 : idx
    };
  }

  function cloneSlot(slot) {
    if (!slot || typeof slot !== 'object' || !slot.key) return null;
    return {
      key: String(slot.key),
      id: String(slot.id || parsePadKey(slot.key).id),
      index: typeof slot.index === 'number' ? slot.index : parsePadKey(slot.key).index
    };
  }

  function emptyAssignments() {
    return { p1: null, p2: null, unassigned: {} };
  }

  function sanitizeAssignments(raw) {
    var out = emptyAssignments();
    if (!raw || typeof raw !== 'object') return out;
    out.p1 = cloneSlot(raw.p1);
    out.p2 = cloneSlot(raw.p2);
    // Garante que nunca existam dois slots com a mesma key
    if (out.p1 && out.p2 && out.p1.key === out.p2.key) {
      out.p2 = null;
    }
    if (raw.unassigned && typeof raw.unassigned === 'object') {
      for (var k in raw.unassigned) {
        if (Object.prototype.hasOwnProperty.call(raw.unassigned, k) && raw.unassigned[k]) {
          out.unassigned[k] = true;
        }
      }
    }
    return out;
  }

  function cloneAssignments(a) {
    var out = emptyAssignments();
    out.p1 = cloneSlot(a && a.p1);
    out.p2 = cloneSlot(a && a.p2);
    if (a && a.unassigned) {
      for (var k in a.unassigned) {
        if (Object.prototype.hasOwnProperty.call(a.unassigned, k) && a.unassigned[k]) {
          out.unassigned[k] = true;
        }
      }
    }
    return out;
  }

  function loadAssignments() {
    try {
      var raw = localStorage.getItem(ASSIGNMENTS_KEY);
      if (!raw) return emptyAssignments();
      return sanitizeAssignments(JSON.parse(raw));
    } catch (_) {
      return emptyAssignments();
    }
  }

  var assignments = loadAssignments();
  var subscribers = [];
  var modalOpen = false;

  // Estado de desconexão
  var disconnectState = {
    disconnectedPlayers: [],
    pausedByDisconnect: false,
    lastMessage: ''
  };
  var activeAssignedKeys = { p1: null, p2: null }; // keys que estavam ativas no último tick
  var hostHooks = { onPause: null, onResume: null, onClearPlayer: null };

  // Mixer multi-fonte por jogador (0 = P1, 1 = P2)
  var mixer = [
    { sources: {}, sent: {} },
    { sources: {}, sent: {} }
  ];

  function notifySubscribers() {
    var snap = getAssignments();
    for (var i = 0; i < subscribers.length; i++) {
      try { subscribers[i](snap); } catch (_) {}
    }
  }

  function broadcastConfigUpdated() {
    try {
      window.dispatchEvent(new CustomEvent('continue:gamepad-config-updated', {
        detail: { assignments: getAssignments() }
      }));
    } catch (_) {}
    try {
      if (typeof document !== 'undefined') {
        var frames = [
          document.getElementById('game-frame'),
          document.getElementById('emulator-frame')
        ];
        for (var i = 0; i < frames.length; i++) {
          var f = frames[i];
          if (f && f.contentWindow) {
            try {
              f.contentWindow.postMessage({ type: 'continue:gamepad-config-updated' }, '*');
            } catch (_) {}
          }
        }
      }
    } catch (_) {}
  }

  function persistAssignments(shouldBroadcast) {
    try {
      localStorage.setItem(ASSIGNMENTS_KEY, JSON.stringify(assignments));
    } catch (_) {}
    notifySubscribers();
    if (shouldBroadcast !== false) {
      broadcastConfigUpdated();
    }
  }

  function getConnectedGamepads() {
    var raw = [];
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
        raw = navigator.getGamepads() || [];
      }
    } catch (_) {
      raw = [];
    }
    var list = [];
    for (var i = 0; i < raw.length; i++) {
      var pad = raw[i];
      if (!pad || !pad.connected) continue;
      list.push({
        key: makePadKey(pad),
        id: String(pad.id || 'gamepad'),
        index: pad.index,
        mapping: pad.mapping || '',
        connected: true,
        buttonsCount: pad.buttons ? pad.buttons.length : 0,
        axesCount: pad.axes ? pad.axes.length : 0,
        pad: pad
      });
    }
    return list;
  }

  function getConnectedPadMap() {
    var list = getConnectedGamepads();
    var map = {};
    for (var i = 0; i < list.length; i++) {
      map[list[i].key] = list[i];
    }
    return { list: list, map: map };
  }

  function getAssignments() {
    return cloneAssignments(assignments);
  }

  function getPlayerForGamepad(key) {
    if (!key) return 0;
    if (assignments.p1 && assignments.p1.key === key) return 1;
    if (assignments.p2 && assignments.p2.key === key) return 2;
    return 0;
  }

  function assignGamepad(key, player, opts) {
    opts = opts || {};
    var padKey = String(key || '');
    if (!padKey) {
      return { ok: false, reason: 'Identificador de controle inválido.', assignments: getAssignments() };
    }
    var pNum = Number(player);
    if (pNum !== 0 && pNum !== 1 && pNum !== 2) {
      return { ok: false, reason: 'Jogador inválido.', assignments: getAssignments() };
    }

    // Impede P2 em console 1P-only
    if (pNum === 2) {
      var support = getConsoleSupport(opts.consoleId || detectConsoleId());
      if (!support.supports2P) {
        return {
          ok: false,
          reason: support.reason || 'Este console suporta apenas 1 jogador.',
          assignments: getAssignments()
        };
      }
    }

    var connected = getConnectedPadMap();
    var live = connected.map[padKey];
    var info = live
      ? { key: live.key, id: live.id, index: live.index }
      : parsePadKey(padKey);

    if (pNum === 0) {
      var clearedP1 = false;
      var clearedP2 = false;
      if (assignments.p1 && assignments.p1.key === padKey) {
        assignments.p1 = null;
        activeAssignedKeys.p1 = null;
        clearedP1 = true;
      }
      if (assignments.p2 && assignments.p2.key === padKey) {
        assignments.p2 = null;
        activeAssignedKeys.p2 = null;
        clearedP2 = true;
      }
      assignments.unassigned[padKey] = true;
      if (clearedP1) clearSource(0, 'phys');
      if (clearedP2) clearSource(1, 'phys');
      persistAssignments(true);
      return { ok: true, assignments: getAssignments() };
    }

    var slot = pNum === 1 ? 'p1' : 'p2';
    var otherSlot = pNum === 1 ? 'p2' : 'p1';
    var currentSlot = assignments[slot];

    if (currentSlot && currentSlot.key !== padKey) {
      if (!opts.force) {
        return {
          ok: false,
          conflict: true,
          existing: cloneSlot(currentSlot),
          assignments: getAssignments()
        };
      }
      // Substituição forçada: remove o ocupante anterior e coloca-o em Nenhum (unassigned)
      assignments.unassigned[currentSlot.key] = true;
      clearSource(pNum - 1, 'phys');
      activeAssignedKeys[slot] = null;
    }

    // Remove o controle do outro slot caso esteja lá
    if (assignments[otherSlot] && assignments[otherSlot].key === padKey) {
      assignments[otherSlot] = null;
      activeAssignedKeys[otherSlot] = null;
      clearSource(otherSlot === 'p1' ? 0 : 1, 'phys');
    }

    delete assignments.unassigned[padKey];
    assignments[slot] = info;
    if (connected.map[padKey]) {
      activeAssignedKeys[slot] = padKey;
    }

    persistAssignments(true);
    return { ok: true, assignments: getAssignments() };
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return function () {};
    subscribers.push(fn);
    return function () {
      var idx = subscribers.indexOf(fn);
      if (idx !== -1) subscribers.splice(idx, 1);
    };
  }

  function getAnalogSettingsSafe() {
    try {
      if (window.ContinueControls && typeof window.ContinueControls.getAnalogSettings === 'function') {
        var s = window.ContinueControls.getAnalogSettings();
        if (s && typeof s === 'object') {
          return {
            stickAsDpad: s.stickAsDpad !== false,
            deadzone: typeof s.deadzone === 'number' && s.deadzone >= 0 ? s.deadzone : DEFAULT_ANALOG_DEADZONE,
            sensitivity: typeof s.sensitivity === 'number' && s.sensitivity > 0 ? s.sensitivity : DEFAULT_ANALOG_SENSITIVITY
          };
        }
      }
    } catch (_) {}
    try {
      var raw = JSON.parse(localStorage.getItem(ANALOG_KEY) || 'null');
      if (raw && typeof raw === 'object') {
        var dzMap = { sensivel: 0.14, normal: 0.22, firme: 0.35 };
        var sensMap = { suave: 0.80, normal: 1.0, rapida: 1.25 };
        var dz = (typeof raw.deadzone === 'number' && isFinite(raw.deadzone) && raw.deadzone >= 0)
          ? raw.deadzone
          : (dzMap[raw.preset] || DEFAULT_ANALOG_DEADZONE);
        var sens = (typeof raw.sensitivity === 'number' && isFinite(raw.sensitivity) && raw.sensitivity > 0)
          ? raw.sensitivity
          : (sensMap[raw.sensPreset] || DEFAULT_ANALOG_SENSITIVITY);
        return {
          stickAsDpad: raw.stickAsDpad !== false,
          deadzone: dz,
          sensitivity: sens
        };
      }
    } catch (_) {}
    return {
      stickAsDpad: true,
      deadzone: DEFAULT_ANALOG_DEADZONE,
      sensitivity: DEFAULT_ANALOG_SENSITIVITY
    };
  }

  function getEffectiveGameConfigSafe(consoleId, playerNum) {
    var cid = normalizeConsoleId(consoleId || detectConsoleId()) || 'snes';
    var pNum = Number(playerNum) === 2 ? 2 : 1;
    try {
      var profilesApi = window.ContinueGamepadProfiles;
      if (profilesApi && typeof profilesApi.getEffectiveGameConfig === 'function') {
        var cfg = profilesApi.getEffectiveGameConfig(cid, pNum);
        if (cfg && typeof cfg === 'object') return cfg;
      }
    } catch (_) {}
    return {
      consoleId: cid,
      gameKey: cid + '::default',
      title: '',
      genre: '',
      player: pNum,
      preset: cid === 'ps1' ? 'digital' : (STRICT_ANALOG_CONSOLES[cid] ? 'analogico' : 'padrao'),
      ps1Mode: cid === 'ps1' ? 'digital' : null,
      arrowsAsStick: false,
      reason: '',
      isCustom: false
    };
  }

  function getConsoleFnMapByEjs(consoleId) {
    var map = {};
    try {
      var profilesApi = window.ContinueGamepadProfiles;
      if (profilesApi && typeof profilesApi.getConsoleFunctions === 'function') {
        var defs = profilesApi.getConsoleFunctions(consoleId) || [];
        for (var i = 0; i < defs.length; i++) {
          map[defs[i].ejsId] = defs[i];
        }
      }
    } catch (_) {}
    return map;
  }

  function normalizeProfileToEjs(rawProfile, profilesApi, consoleId) {
    if (!rawProfile || typeof rawProfile !== 'object') return null;
    var unwrapped = (rawProfile.bindings && typeof rawProfile.bindings === 'object')
      ? rawProfile.bindings
      : rawProfile;
    var rawKeys = Object.keys(unwrapped);
    if (rawKeys.length === 0) return null;

    var hasNonNumeric = false;
    for (var k = 0; k < rawKeys.length; k++) {
      if (!/^\d+$/.test(rawKeys[k])) {
        hasNonNumeric = true;
        break;
      }
    }

    var byEjs = {};
    if (hasNonNumeric && profilesApi && typeof profilesApi.getConsoleFunctions === 'function') {
      var defs = profilesApi.getConsoleFunctions(consoleId) || [];
      for (var i = 0; i < defs.length; i++) {
        var d = defs[i];
        if (Object.prototype.hasOwnProperty.call(unwrapped, d.id)) {
          // Preserva explicitamente null como não mapeado
          byEjs[d.ejsId] = unwrapped[d.id];
        }
      }
    }

    // Preserva também quaisquer chaves numéricas (ejsId) já presentes
    for (var j = 0; j < rawKeys.length; j++) {
      var rk = rawKeys[j];
      if (/^\d+$/.test(rk)) {
        byEjs[rk] = unwrapped[rk];
      }
    }

    return Object.keys(byEjs).length > 0 ? byEjs : null;
  }

  function getActiveProfileForPlayer(playerNum, pad, consoleId) {
    var cid = normalizeConsoleId(consoleId || detectConsoleId()) || 'snes';
    var padId = pad && pad.id ? String(pad.id) : '';
    try {
      var profilesApi = window.ContinueGamepadProfiles;
      if (profilesApi && typeof profilesApi.getProfile === 'function') {
        var custom = profilesApi.getProfile(padId, cid, { player: playerNum });
        var normalized = normalizeProfileToEjs(custom, profilesApi, cid);
        if (normalized) {
          return normalized;
        }
      }
    } catch (_) {}
    return FALLBACK_PROFILES[cid] || FALLBACK_PROFILES.snes;
  }

  // =========================================================================
  // Mixer Multi-Fonte (evita conflito entre touch virtual, gamepads e teclado)
  // =========================================================================
  function getGameManager() {
    try {
      var emu = window.EJS_emulator;
      return emu && emu.gameManager && typeof emu.gameManager.simulateInput === 'function'
        ? emu.gameManager
        : null;
    } catch (_) {
      return null;
    }
  }

  function applyMixedInput(playerIdx, ejsId) {
    var p = mixer[playerIdx];
    if (!p) return;
    var maxVal = 0;
    for (var src in p.sources) {
      if (!Object.prototype.hasOwnProperty.call(p.sources, src)) continue;
      var v = p.sources[src][ejsId] || 0;
      if (v > maxVal) maxVal = v;
    }
    var gm = getGameManager();
    if (!gm) {
      // Não marca como enviado se o gameManager ainda não estiver pronto
      return;
    }
    if (p.sent[ejsId] === maxVal) return;
    try {
      gm.simulateInput(playerIdx, ejsId, maxVal);
      p.sent[ejsId] = maxVal;
    } catch (_) {}
  }

  function sendSourceInput(playerIdx, source, ejsId, value) {
    if (playerIdx !== 0 && playerIdx !== 1) return;
    if (playerIdx > 0 && !getConsoleSupport(detectConsoleId()).supports2P) return;
    var p = mixer[playerIdx];
    if (!p) return;
    var srcKey = String(source || 'phys');
    if (!p.sources[srcKey]) p.sources[srcKey] = {};
    var v = Number(value);
    v = (!isNaN(v) && v > 0) ? Math.round(v) : 0;
    if ((p.sources[srcKey][ejsId] || 0) === v) return;
    p.sources[srcKey][ejsId] = v;
    applyMixedInput(playerIdx, ejsId);
  }

  function clearSource(playerIdx, source) {
    if (playerIdx !== 0 && playerIdx !== 1) return;
    var srcKey = String(source || 'phys');
    var p = mixer[playerIdx];
    if (p && p.sources[srcKey]) {
      var keys = Object.keys(p.sources[srcKey]);
      for (var i = 0; i < keys.length; i++) {
        var id = Number(keys[i]);
        if (p.sources[srcKey][id]) {
          p.sources[srcKey][id] = 0;
          applyMixedInput(playerIdx, id);
        }
      }
    }
    if (srcKey === 'phys' && typeof hostHooks.onClearPlayer === 'function') {
      try { hostHooks.onClearPlayer(playerIdx); } catch (_) {}
    }
  }

  function clearAllPhysical() {
    clearSource(0, 'phys');
    clearSource(1, 'phys');
  }

  function setModalOpen(open) {
    var next = Boolean(open);
    if (next && !modalOpen) {
      clearAllPhysical();
    }
    modalOpen = next;
    if (modalOpen) {
      clearAllPhysical();
    }
  }

  function isModalOpen() {
    return modalOpen;
  }

  function registerHostHooks(hooks) {
    if (!hooks || typeof hooks !== 'object') return;
    if (typeof hooks.onPause === 'function') hostHooks.onPause = hooks.onPause;
    if (typeof hooks.onResume === 'function') hostHooks.onResume = hooks.onResume;
    if (typeof hooks.onClearPlayer === 'function') hostHooks.onClearPlayer = hooks.onClearPlayer;
  }

  // =========================================================================
  // UX de Desconexão / Reconexão (banner não-bloqueante + toast verde)
  // =========================================================================
  var bannerEl = null;
  var bannerTextEl = null;
  var toastEl = null;
  var toastTimer = null;

  function ensureDisconnectUI() {
    if (typeof document === 'undefined' || !document.body) return;
    if (!bannerEl) {
      bannerEl = document.createElement('div');
      bannerEl.id = 'continue-pad-disconnect-banner';
      bannerEl.setAttribute('role', 'status');
      bannerEl.style.cssText = [
        'position:fixed',
        'top:14px',
        'left:50%',
        'transform:translateX(-50%)',
        'z-index:2147483000',
        'display:none',
        'align-items:center',
        'gap:12px',
        'flex-wrap:wrap',
        'justify-content:center',
        'max-width:min(92vw,680px)',
        'padding:10px 16px',
        'border-radius:12px',
        'background:rgba(15,23,42,0.94)',
        'border:1px solid rgba(245,158,11,0.65)',
        'box-shadow:0 12px 32px rgba(0,0,0,0.45)',
        'color:#fef3c7',
        'font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif',
        'font-size:13px',
        'font-weight:600',
        'line-height:1.35',
        'backdrop-filter:blur(8px)'
      ].join(';');

      bannerTextEl = document.createElement('span');
      bannerTextEl.className = 'cpad-disconnect-text';

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = '▶ Retomar jogo';
      btn.style.cssText = [
        'appearance:none',
        'border:1px solid rgba(251,191,36,0.75)',
        'background:#f59e0b',
        'color:#111827',
        'font-weight:800',
        'font-size:12px',
        'padding:6px 12px',
        'border-radius:8px',
        'cursor:pointer',
        'white-space:nowrap'
      ].join(';');
      btn.addEventListener('click', function () {
        resumeFromDisconnect();
      });

      bannerEl.appendChild(bannerTextEl);
      bannerEl.appendChild(btn);
      document.body.appendChild(bannerEl);
    }

    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.id = 'continue-pad-reconnect-toast';
      toastEl.setAttribute('role', 'status');
      toastEl.style.cssText = [
        'position:fixed',
        'top:14px',
        'left:50%',
        'transform:translateX(-50%)',
        'z-index:2147483001',
        'display:none',
        'padding:9px 16px',
        'border-radius:10px',
        'background:rgba(6,78,59,0.95)',
        'border:1px solid rgba(52,211,153,0.75)',
        'box-shadow:0 10px 28px rgba(0,0,0,0.4)',
        'color:#ecfdf5',
        'font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif',
        'font-size:13px',
        'font-weight:700',
        'pointer-events:none',
        'backdrop-filter:blur(8px)'
      ].join(';');
      document.body.appendChild(toastEl);
    }
  }

  function showDisconnectBanner(msg) {
    ensureDisconnectUI();
    disconnectState.lastMessage = msg;
    if (bannerEl && bannerTextEl) {
      bannerTextEl.textContent = msg;
      bannerEl.style.display = 'flex';
    }
  }

  function hideDisconnectBanner() {
    if (bannerEl) {
      bannerEl.style.display = 'none';
    }
  }

  function showReconnectToast(msg) {
    ensureDisconnectUI();
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.style.display = 'block';
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      if (toastEl) toastEl.style.display = 'none';
    }, 3200);
  }

  function pauseHostGame() {
    if (typeof hostHooks.onPause === 'function') {
      try {
        var r = hostHooks.onPause();
        return r !== false;
      } catch (_) {
        return false;
      }
    }
    var emu = window.EJS_emulator;
    if (emu && emu.started && !emu.paused && typeof emu.pause === 'function') {
      try {
        emu.pause();
        return true;
      } catch (_) {}
    }
    return false;
  }

  function resumeHostGame() {
    if (typeof hostHooks.onResume === 'function') {
      try {
        hostHooks.onResume();
        return true;
      } catch (_) {
        return false;
      }
    }
    var emu = window.EJS_emulator;
    if (emu && typeof emu.play === 'function') {
      try {
        emu.play();
        return true;
      } catch (_) {}
    }
    return false;
  }

  function getDisconnectState() {
    return {
      disconnectedPlayers: disconnectState.disconnectedPlayers.slice(),
      pausedByDisconnect: disconnectState.pausedByDisconnect,
      lastMessage: disconnectState.lastMessage
    };
  }

  function resumeFromDisconnect() {
    var wasPaused = disconnectState.pausedByDisconnect;
    disconnectState.disconnectedPlayers = [];
    disconnectState.pausedByDisconnect = false;
    disconnectState.lastMessage = '';
    hideDisconnectBanner();
    if (wasPaused) {
      resumeHostGame();
    }
  }

  function notifyParentDisconnect(playerNum, padId, paused) {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({
          type: 'continue:gamepad-disconnect-notice',
          player: playerNum,
          padId: padId || '',
          paused: Boolean(paused)
        }, '*');
      }
    } catch (_) {}
  }

  function handlePlayerDisconnected(playerNum, padId) {
    clearSource(playerNum - 1, 'phys');
    if (disconnectState.disconnectedPlayers.indexOf(playerNum) === -1) {
      disconnectState.disconnectedPlayers.push(playerNum);
      disconnectState.disconnectedPlayers.sort();
    }
    var didPause = pauseHostGame();
    if (didPause) {
      disconnectState.pausedByDisconnect = true;
    }
    var msg = didPause || disconnectState.pausedByDisconnect
      ? '⚠️ Controle do Jogador ' + playerNum + ' desconectado — jogo pausado. Reconecte o controle ou clique em Retomar.'
      : '⚠️ Controle do Jogador ' + playerNum + ' desconectado. Reconecte o controle para continuar usando.';
    showDisconnectBanner(msg);
    notifyParentDisconnect(playerNum, padId, didPause || disconnectState.pausedByDisconnect);
  }

  function handlePlayerReconnected(playerNum) {
    var idx = disconnectState.disconnectedPlayers.indexOf(playerNum);
    if (idx !== -1) {
      disconnectState.disconnectedPlayers.splice(idx, 1);
    }
    if (disconnectState.disconnectedPlayers.length === 0) {
      hideDisconnectBanner();
      if (disconnectState.pausedByDisconnect) {
        disconnectState.pausedByDisconnect = false;
        resumeHostGame();
      }
    } else {
      var remaining = disconnectState.disconnectedPlayers[0];
      showDisconnectBanner(
        disconnectState.pausedByDisconnect
          ? '⚠️ Controle do Jogador ' + remaining + ' desconectado — jogo pausado. Reconecte o controle ou clique em Retomar.'
          : '⚠️ Controle do Jogador ' + remaining + ' desconectado. Reconecte o controle para continuar usando.'
      );
    }
    showReconnectToast('✅ Controle do Jogador ' + playerNum + ' reconectado');
  }

  // =========================================================================
  // Reconciliação de Atribuições (Auto-assign & Restauração na Reconexão)
  // =========================================================================
  function reconcileAssignments(connectedInfo) {
    var info = connectedInfo || getConnectedPadMap();
    var list = info.list;
    var map = info.map;
    var support = getConsoleSupport(detectConsoleId());
    var changed = false;
    var reconnectedPlayers = [];

    // Helper: encontra controle conectado elegível (não atribuído e não marcado como unassigned)
    function findEligible(matchId) {
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (assignments.unassigned && assignments.unassigned[c.key]) continue;
        if (assignments.p1 && assignments.p1.key === c.key) continue;
        if (assignments.p2 && assignments.p2.key === c.key) continue;
        if (matchId !== undefined && matchId !== null && c.id !== matchId) continue;
        return c;
      }
      return null;
    }

    // 1. Restauração por mesmo ID caso o key original não esteja conectado
    if (assignments.p1 && !map[assignments.p1.key]) {
      var r1 = findEligible(assignments.p1.id);
      if (r1) {
        assignments.p1 = { key: r1.key, id: r1.id, index: r1.index };
        changed = true;
      }
    }
    if (support.supports2P && assignments.p2 && !map[assignments.p2.key]) {
      var r2 = findEligible(assignments.p2.id);
      if (r2) {
        assignments.p2 = { key: r2.key, id: r2.id, index: r2.index };
        changed = true;
      }
    }

    // 2. Auto-atribuição para slots vazios (sem ocupante conectado)
    var p1Connected = Boolean(assignments.p1 && map[assignments.p1.key]);
    var p2Connected = Boolean(assignments.p2 && map[assignments.p2.key]);

    if (!p1Connected) {
      var next1 = findEligible(null);
      if (next1) {
        assignments.p1 = { key: next1.key, id: next1.id, index: next1.index };
        p1Connected = true;
        changed = true;
      }
    }
    if (support.supports2P && !p2Connected) {
      var next2 = findEligible(null);
      if (next2) {
        assignments.p2 = { key: next2.key, id: next2.id, index: next2.index };
        p2Connected = true;
        changed = true;
      }
    }

    // 3. Detecta desconexões e reconexões em relação ao último estado ativo
    var slots = [
      { name: 'p1', num: 1, connected: p1Connected },
      { name: 'p2', num: 2, connected: support.supports2P && p2Connected }
    ];

    var runningOnPlayer = typeof location !== 'undefined' && isPlayerPage(location.pathname);

    for (var s = 0; s < slots.length; s++) {
      var slot = slots[s];
      var prevKey = activeAssignedKeys[slot.name];
      var curSlot = assignments[slot.name];
      var curKey = slot.connected && curSlot ? curSlot.key : null;

      if (prevKey && !curKey) {
        // Estava conectado neste slot e sumiu
        activeAssignedKeys[slot.name] = null;
        if (runningOnPlayer && curSlot && !(assignments.unassigned && assignments.unassigned[prevKey])) {
          handlePlayerDisconnected(slot.num, curSlot.id || parsePadKey(prevKey).id);
        } else if (runningOnPlayer) {
          clearSource(slot.num - 1, 'phys');
        }
      } else if (!prevKey && curKey) {
        activeAssignedKeys[slot.name] = curKey;
        if (runningOnPlayer && disconnectState.disconnectedPlayers.indexOf(slot.num) !== -1) {
          reconnectedPlayers.push(slot.num);
        }
      } else if (prevKey && curKey && prevKey !== curKey) {
        activeAssignedKeys[slot.name] = curKey;
        if (runningOnPlayer && disconnectState.disconnectedPlayers.indexOf(slot.num) !== -1) {
          reconnectedPlayers.push(slot.num);
        }
      }
    }

    if (changed) {
      persistAssignments(true);
    }

    for (var k = 0; k < reconnectedPlayers.length; k++) {
      handlePlayerReconnected(reconnectedPlayers[k]);
    }

    return info;
  }

  // =========================================================================
  // Avaliação de Bindings de Perfil (Botões, Eixos, Analógico, HAT fallback)
  // =========================================================================
  function isButtonPressed(pad, idx) {
    if (!pad || !pad.buttons || typeof idx !== 'number' || idx < 0) return false;
    var btn = pad.buttons[idx];
    return Boolean(btn && (btn.pressed || (typeof btn.value === 'number' && btn.value > BUTTON_THRESHOLD)));
  }

  function scaleAxisValue(rawVal, deadzone, sensitivity) {
    var mag = Math.abs(rawVal);
    var dz = typeof deadzone === 'number' && deadzone >= 0 ? deadzone : DEFAULT_ANALOG_DEADZONE;
    if (mag < dz) return 0;
    var norm = Math.min(1, (mag - dz) / Math.max(0.01, 1 - dz));
    var sens = (typeof sensitivity === 'number' && sensitivity > 0) ? sensitivity : 1;
    var scaled = Math.min(1, norm * sens);
    return Math.round(scaled * 32767);
  }

  function updateParkedAxesCalibration(pad) {
    if (!pad || pad.mapping === 'standard' || !pad.axes) return null;
    var padKey = makePadKey(pad);
    if (!parkedAxesByPad[padKey]) {
      parkedAxesByPad[padKey] = {};
    }
    var cal = parkedAxesByPad[padKey];
    for (var ai = 2; ai < pad.axes.length; ai++) {
      var v = pad.axes[ai] || 0;
      if (!Object.prototype.hasOwnProperty.call(cal, ai)) {
        cal[ai] = { blocked: v <= -0.90 };
      } else if (cal[ai].blocked && Math.abs(v) < 0.35) {
        cal[ai].blocked = false;
      }
    }
    return cal;
  }

  function bindingUsesLeftStickAxis(binding) {
    if (!binding) return false;
    if (Array.isArray(binding)) {
      for (var i = 0; i < binding.length; i++) {
        if (bindingUsesLeftStickAxis(binding[i])) return true;
      }
      return false;
    }
    return binding.type === 'axis' && (binding.index === 0 || binding.index === 1);
  }

  function evaluateBinding(pad, binding, ejsId, analogDeadzone, analogSensitivity, axisGuard) {
    if (!binding) return 0;
    if (Array.isArray(binding)) {
      var best = 0;
      for (var i = 0; i < binding.length; i++) {
        var val = evaluateBinding(pad, binding[i], ejsId, analogDeadzone, analogSensitivity, axisGuard);
        if (val > best) best = val;
      }
      return best;
    }
    var isAnalogId = ejsId >= 16 && ejsId <= 23;
    if (binding.type === 'button') {
      var pressed = isButtonPressed(pad, binding.index);
      if (!pressed) return 0;
      return isAnalogId ? 32767 : 1;
    }
    if (binding.type === 'axis') {
      if (!pad.axes || typeof binding.index !== 'number' || binding.index < 0) return 0;
      var raw = pad.axes[binding.index] || 0;
      var dir = binding.dir === -1 ? -1 : 1;
      var directed = raw * dir;
      if (axisGuard && typeof axisGuard === 'function') {
        if (axisGuard(binding.index, ejsId, raw, directed)) {
          return 0;
        }
      }
      if (isAnalogId) {
        if (directed <= 0) return 0;
        var dz = typeof analogDeadzone === 'number' ? analogDeadzone : DEFAULT_ANALOG_DEADZONE;
        var sens = (typeof analogSensitivity === 'number' && analogSensitivity > 0) ? analogSensitivity : DEFAULT_ANALOG_SENSITIVITY;
        return scaleAxisValue(directed, dz, sens);
      } else {
        return directed >= DEFAULT_DIGITAL_AXIS_DEADZONE ? 1 : 0;
      }
    }
    return 0;
  }

  function readHatDpad(pad) {
    var up = false, down = false, left = false, right = false;
    if (!pad || pad.mapping === 'standard' || !pad.axes) return { up: up, down: down, left: left, right: right };
    if (pad.axes.length >= 10) {
      var hat = pad.axes[9];
      if (hat >= -1.05 && hat <= 1.05) {
        if (hat <= -0.6 || hat >= 0.85) up = true;
        if (hat >= -0.05 && hat <= 0.55) down = true;
        if (hat >= -0.85 && hat <= -0.05) right = true;
        if (hat >= 0.3 && hat <= 1.05) left = true;
      }
    } else if (pad.axes.length >= 8) {
      var hx = pad.axes[6] || 0;
      var hy = pad.axes[7] || 0;
      if (hy < -0.5) up = true;
      if (hy > 0.5) down = true;
      if (hx < -0.5) left = true;
      if (hx > 0.5) right = true;
    }
    return { up: up, down: down, left: left, right: right };
  }

  function computePadStateForGame(playerNum, pad, consoleId, analogSettings) {
    var cid = normalizeConsoleId(consoleId || detectConsoleId()) || 'snes';
    var pNum = Number(playerNum) === 2 ? 2 : 1;
    var settings = analogSettings || cachedAnalogSettings || getAnalogSettingsSafe();
    var cfg = getEffectiveGameConfigSafe(cid, pNum);
    var profilesApi = window.ContinueGamepadProfiles;
    var padId = pad && pad.id ? String(pad.id) : '';
    var profile = getActiveProfileForPlayer(pNum, pad, cid);
    var fnMap = getConsoleFnMapByEjs(cid);
    var deadzone = (typeof settings.deadzone === 'number' && settings.deadzone >= 0) ? settings.deadzone : DEFAULT_ANALOG_DEADZONE;
    var sensitivity = (typeof settings.sensitivity === 'number' && settings.sensitivity > 0) ? settings.sensitivity : DEFAULT_ANALOG_SENSITIVITY;
    var cal = updateParkedAxesCalibration(pad);

    var values = {};
    var usedAxesForDigital = false;
    var filteredByDeadzone = false;
    var blockedAxesMap = {};

    var shouldZeroAnalogAxes = false;
    if (cid === 'ps1') {
      shouldZeroAnalogAxes = cfg.ps1Mode !== 'analog';
    } else if (cfg.preset === 'digital' && !STRICT_ANALOG_CONSOLES[cid]) {
      shouldZeroAnalogAxes = true;
    }

    function hasManual(ejsId) {
      if (!profilesApi || typeof profilesApi.hasManualOverride !== 'function') return false;
      var fnDef = fnMap[ejsId];
      if (!fnDef || !fnDef.id) return false;
      return Boolean(profilesApi.hasManualOverride(padId, cid, fnDef.id));
    }

    function axisGuard(axisIdx, ejsId, raw, directed) {
      if (cal && ejsId >= 20 && ejsId <= 23 && axisIdx >= 2 && cal[axisIdx] && cal[axisIdx].blocked && !hasManual(ejsId)) {
        if (!shouldZeroAnalogAxes) {
          blockedAxesMap[axisIdx] = true;
        }
        return true;
      }
      if (!shouldZeroAnalogAxes && ejsId >= 16 && ejsId <= 23 && directed > 0.005 && directed < deadzone) {
        filteredByDeadzone = true;
      }
      return false;
    }

    for (var key in profile) {
      if (!Object.prototype.hasOwnProperty.call(profile, key)) continue;
      var ejsId = parseInt(key, 10);
      if (isNaN(ejsId) || ejsId < 0 || ejsId > 23) continue;
      var binding = profile[key];
      if (ejsId <= 15 && bindingUsesLeftStickAxis(binding)) {
        usedAxesForDigital = true;
      }
      values[ejsId] = evaluateBinding(pad, binding, ejsId, deadzone, sensitivity, axisGuard);
    }

    function isExplicitlyNull(id) {
      return Object.prototype.hasOwnProperty.call(profile, id) && profile[id] === null;
    }

    // Fallback HAT para controles USB/BT não-standard (respeita null explícito)
    if (pad.mapping !== 'standard') {
      var hat = readHatDpad(pad);
      if (hat.up && !isExplicitlyNull(4)) values[4] = 1;
      if (hat.down && !isExplicitlyNull(5)) values[5] = 1;
      if (hat.left && !isExplicitlyNull(6)) values[6] = 1;
      if (hat.right && !isExplicitlyNull(7)) values[7] = 1;
    }

    // Roteamento inteligente por console / modo do jogo
    var shouldMirrorStickToDpad = false;

    if (cid === 'ps1') {
      if (cfg.ps1Mode === 'analog') {
        // DualShock: stick esquerdo apenas 16..19; D-Pad apenas botões 4..7; stick direito 20..23
        shouldMirrorStickToDpad = false;
      } else {
        // Digital (standard): espelha stick esquerdo no D-Pad se ativo e zera 16..23
        shouldMirrorStickToDpad = settings.stickAsDpad !== false && !usedAxesForDigital;
      }
    } else if (cfg.preset === 'digital') {
      shouldMirrorStickToDpad = !usedAxesForDigital;
    } else if (cfg.preset === 'analogico') {
      shouldMirrorStickToDpad = false;
    } else {
      // padrao / luta: preserva comportamento existente
      shouldMirrorStickToDpad = Boolean(STICK_AS_DPAD_CONSOLES[cid] && settings.stickAsDpad !== false && !usedAxesForDigital);
    }

    if (shouldMirrorStickToDpad && pad.axes && pad.axes.length >= 2) {
      var sx = pad.axes[0] || 0;
      var sy = pad.axes[1] || 0;
      var mag = Math.sqrt(sx * sx + sy * sy);
      if (!shouldZeroAnalogAxes && mag > 0.005 && mag < deadzone) {
        filteredByDeadzone = true;
      }
      if (window.ContinueControls && typeof window.ContinueControls.stickToDirections === 'function') {
        var dirs = window.ContinueControls.stickToDirections(sx, sy, deadzone);
        if (dirs.up && !isExplicitlyNull(4)) values[4] = 1;
        if (dirs.down && !isExplicitlyNull(5)) values[5] = 1;
        if (dirs.left && !isExplicitlyNull(6)) values[6] = 1;
        if (dirs.right && !isExplicitlyNull(7)) values[7] = 1;
      } else {
        if (sy < -deadzone && !isExplicitlyNull(4)) values[4] = 1;
        if (sy > deadzone && !isExplicitlyNull(5)) values[5] = 1;
        if (sx < -deadzone && !isExplicitlyNull(6)) values[6] = 1;
        if (sx > deadzone && !isExplicitlyNull(7)) values[7] = 1;
      }
    }

    if (shouldZeroAnalogAxes) {
      for (var aid = 16; aid <= 23; aid++) {
        values[aid] = 0;
      }
    }

    var rawAxes = [];
    if (pad && pad.axes) {
      for (var r = 0; r < pad.axes.length; r++) {
        rawAxes.push(Math.round((pad.axes[r] || 0) * 1000) / 1000);
      }
    }

    var idleDriftBlocked = Object.keys(blockedAxesMap).map(function (k) { return Number(k); }).sort(function (a, b) { return a - b; });

    return {
      consoleId: cid,
      config: cfg,
      values: values,
      fnMap: fnMap,
      rawAxes: rawAxes,
      filteredByDeadzone: filteredByDeadzone,
      idleDriftBlocked: idleDriftBlocked
    };
  }

  function buildActiveFunctionsList(values, fnMap) {
    var active = [];
    for (var id = 0; id <= 23; id++) {
      var val = values[id] || 0;
      if (val <= 0) continue;
      var isAnalog = id >= 16 && id <= 23;
      var def = fnMap[id];
      var pct = isAnalog ? Math.min(100, Math.round((val / 32767) * 100)) : 100;
      active.push({
        ejsId: id,
        fnId: def ? def.id : ('id_' + id),
        label: def ? def.label : ('Botão #' + id),
        shortLabel: def ? def.shortLabel : String(id),
        value: val,
        pct: pct,
        isAnalog: isAnalog
      });
    }
    return active;
  }

  function evaluatePadForGame(playerNum, pad, consoleId) {
    var cid = normalizeConsoleId(consoleId || detectConsoleId()) || 'snes';
    var pNum = Number(playerNum) === 2 ? 2 : 1;
    if (!pad) {
      return {
        config: getEffectiveGameConfigSafe(cid, pNum),
        activeFunctions: [],
        rawAxes: [],
        filteredByDeadzone: false,
        idleDriftBlocked: []
      };
    }
    var state = computePadStateForGame(pNum, pad, cid, getAnalogSettingsSafe());
    return {
      config: state.config,
      activeFunctions: buildActiveFunctionsList(state.values, state.fnMap),
      rawAxes: state.rawAxes,
      filteredByDeadzone: state.filteredByDeadzone,
      idleDriftBlocked: state.idleDriftBlocked
    };
  }

  function ejsKeyToCode(ejsKey) {
    var k = String(ejsKey || '').toLowerCase().trim();
    if (!k) return '';
    var map = {
      'up arrow': 'ArrowUp',
      'down arrow': 'ArrowDown',
      'left arrow': 'ArrowLeft',
      'right arrow': 'ArrowRight',
      'enter': 'Enter',
      'space': 'Space',
      'tab': 'Tab',
      'shift': 'ShiftLeft',
      'ctrl': 'ControlLeft',
      'alt': 'AltLeft',
      'backspace': 'Backspace',
      'page down': 'PageDown',
      'delete': 'Delete',
      'end': 'End',
      'home': 'Home'
    };
    if (map[k]) return map[k];
    if (/^[a-z]$/.test(k)) return 'Key' + k.toUpperCase();
    if (/^[0-9]$/.test(k)) return 'Digit' + k;
    return k;
  }

  function evaluateKeyboardForGame(consoleId, heldCodes) {
    var cid = normalizeConsoleId(consoleId || detectConsoleId()) || 'snes';
    var cfg = getEffectiveGameConfigSafe(cid, 1);
    var fnMap = getConsoleFnMapByEjs(cid);
    var values = {};

    var heldSet = {};
    if (heldCodes) {
      if (typeof heldCodes.forEach === 'function' && !Array.isArray(heldCodes)) {
        heldCodes.forEach(function (v) { heldSet[String(v)] = true; });
      } else if (Array.isArray(heldCodes)) {
        for (var i = 0; i < heldCodes.length; i++) {
          heldSet[String(heldCodes[i])] = true;
        }
      } else if (typeof heldCodes === 'object') {
        for (var hk in heldCodes) {
          if (Object.prototype.hasOwnProperty.call(heldCodes, hk) && heldCodes[hk]) {
            heldSet[String(hk)] = true;
          }
        }
      }
    }

    var ejsCore = cid === 'ps1' ? 'psx' : (cid === 'sega' ? 'segamd' : (cid === 'neogeo' ? 'arcade' : cid));
    var controlsObj = null;
    try {
      if (window.ContinueControls && typeof window.ContinueControls.getEJSControls === 'function') {
        var all = window.ContinueControls.getEJSControls(ejsCore);
        controlsObj = all && all[0] ? all[0] : null;
      }
    } catch (_) {}

    if (controlsObj) {
      for (var idStr in controlsObj) {
        if (!Object.prototype.hasOwnProperty.call(controlsObj, idStr)) continue;
        var ejsId = parseInt(idStr, 10);
        if (isNaN(ejsId) || ejsId < 0 || ejsId > 23) continue;
        var entry = controlsObj[idStr];
        if (!entry || !entry.value) continue;
        var code = ejsKeyToCode(entry.value);
        var valLower = String(entry.value).toLowerCase();
        var isHeld = Boolean(heldSet[code] || heldSet[valLower] || heldSet[entry.value]);
        if (isHeld) {
          values[ejsId] = (ejsId >= 16 && ejsId <= 23) ? 32767 : 1;
        }
      }
    }

    // Fallback especial PS1: Setas -> Analógico esquerdo quando ativo
    if (cid === 'ps1' && cfg.ps1Mode === 'analog' && cfg.arrowsAsStick === true) {
      if (heldSet.ArrowUp || heldSet['up arrow']) {
        delete values[4];
        values[19] = 32767;
      }
      if (heldSet.ArrowDown || heldSet['down arrow']) {
        delete values[5];
        values[18] = 32767;
      }
      if (heldSet.ArrowLeft || heldSet['left arrow']) {
        delete values[6];
        values[17] = 32767;
      }
      if (heldSet.ArrowRight || heldSet['right arrow']) {
        delete values[7];
        values[16] = 32767;
      }
    }

    return {
      config: cfg,
      activeFunctions: buildActiveFunctionsList(values, fnMap),
      rawAxes: [],
      filteredByDeadzone: false,
      idleDriftBlocked: []
    };
  }

  function pollPlayerPad(playerNum, pad, consoleId, analogSettings) {
    var playerIdx = playerNum - 1;
    var state = computePadStateForGame(playerNum, pad, consoleId, analogSettings);
    var values = state.values;

    // Envia todos os IDs 0..23 para o mixer (zera os soltos automaticamente)
    for (var id = 0; id <= 23; id++) {
      sendSourceInput(playerIdx, 'phys', id, values[id] || 0);
    }
  }

  // =========================================================================
  // Supressão do GamepadHandler nativo do EmulatorJS
  // =========================================================================
  var suppressedGamepadRef = null;
  function noopGamepadEvent() {}

  function suppressEmulatorJSGamepad(emu) {
    if (!emu) return;
    try {
      if (emu.gamepad && emu.gamepad !== suppressedGamepadRef) {
        if (typeof emu.gamepad.terminate === 'function') {
          try { emu.gamepad.terminate(); } catch (_) {}
        }
        suppressedGamepadRef = emu.gamepad;
      }
    } catch (_) {}
    try {
      if (!Array.isArray(emu.gamepadSelection) ||
          emu.gamepadSelection[0] !== '' ||
          emu.gamepadSelection[1] !== '' ||
          emu.gamepadSelection[2] !== '' ||
          emu.gamepadSelection[3] !== '') {
        emu.gamepadSelection = ['', '', '', ''];
      }
    } catch (_) {}
    try {
      if (emu.gamepadEvent !== noopGamepadEvent) {
        emu.gamepadEvent = noopGamepadEvent;
      }
    } catch (_) {}
    // NÃO desativa emu.keyChange — teclado P1 continua nativo!
  }

  // =========================================================================
  // Eventos globais (storage, postMessage, connect/disconnect, blur/visibility)
  // =========================================================================
  var isInitialized = false;
  var pollRafId = 0;
  var safetyIntervalId = 0;
  var cachedAnalogSettings = getAnalogSettingsSafe();

  function refreshFromStorage() {
    assignments = loadAssignments();
    cachedAnalogSettings = getAnalogSettingsSafe();
    notifySubscribers();
  }

  function startRuntimeLoop() {
    if (isInitialized) return;
    isInitialized = true;

    var pathname = typeof location !== 'undefined' ? location.pathname : '';
    var onPlayer = isPlayerPage(pathname);
    var onDreamcast = isDreamcastPlayer(pathname);

    window.addEventListener('gamepadconnected', function () {
      reconcileAssignments();
    });

    window.addEventListener('gamepaddisconnected', function (e) {
      var pad = e && e.gamepad;
      if (pad) {
        var key = makePadKey(pad);
        if (assignments.p1 && assignments.p1.key === key && activeAssignedKeys.p1 === key) {
          activeAssignedKeys.p1 = null;
          if (onPlayer && !(assignments.unassigned && assignments.unassigned[key])) {
            handlePlayerDisconnected(1, pad.id);
          } else {
            clearSource(0, 'phys');
          }
        } else if (assignments.p2 && assignments.p2.key === key && activeAssignedKeys.p2 === key) {
          activeAssignedKeys.p2 = null;
          if (onPlayer && !(assignments.unassigned && assignments.unassigned[key])) {
            handlePlayerDisconnected(2, pad.id);
          } else {
            clearSource(1, 'phys');
          }
        }
      }
      reconcileAssignments();
    });

    window.addEventListener('storage', function (e) {
      if (!e || !e.key) return;
      if (e.key === ASSIGNMENTS_KEY || e.key === PROFILES_KEY || e.key === GAME_PREFS_KEY || e.key === ANALOG_KEY) {
        refreshFromStorage();
      }
    });

    window.addEventListener('continue:analog-updated', function () {
      cachedAnalogSettings = getAnalogSettingsSafe();
    });

    window.addEventListener(MODE_EVENT_NAME, function () {
      cachedAnalogSettings = getAnalogSettingsSafe();
      notifySubscribers();
    });

    window.addEventListener('message', function (e) {
      if (e.origin && e.origin !== window.location.origin) return;
      var data = e && e.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'continue:gamepad-modal-state') {
        setModalOpen(Boolean(data.open));
      } else if (data.type === 'continue:gamepad-config-updated' || data.type === MODE_EVENT_NAME) {
        refreshFromStorage();
      } else if (data.type === 'continue:analog-updated') {
        cachedAnalogSettings = getAnalogSettingsSafe();
      }
    });

    // Reconcilia estado inicial
    reconcileAssignments();

    if (!onPlayer) {
      // Na página pai não há loop de emulador, apenas reconciliação leve
      return;
    }

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') {
        clearAllPhysical();
      }
    });
    window.addEventListener('blur', function () {
      clearAllPhysical();
    });
    window.addEventListener('pagehide', function () {
      clearAllPhysical();
    });

    // Verificação de segurança periódica (500ms)
    safetyIntervalId = setInterval(function () {
      reconcileAssignments();
      if (!onDreamcast && window.EJS_emulator) {
        suppressEmulatorJSGamepad(window.EJS_emulator);
      }
    }, 500);

    // No dreamcast-player.html, o polling físico é feito pelo próprio loop Flycast
    if (onDreamcast) {
      return;
    }

    function tick() {
      var connected = reconcileAssignments();
      var emu = window.EJS_emulator;
      if (emu) {
        suppressEmulatorJSGamepad(emu);
      }
      if (modalOpen || !emu || !(emu.started || emu.gameManager)) {
        clearAllPhysical();
        pollRafId = requestAnimationFrame(tick);
        return;
      }

      var consoleId = detectConsoleId() || 'snes';
      var support = getConsoleSupport(consoleId);

      // P1
      var p1PadEntry = assignments.p1 ? connected.map[assignments.p1.key] : null;
      if (p1PadEntry && p1PadEntry.pad) {
        pollPlayerPad(1, p1PadEntry.pad, consoleId, cachedAnalogSettings);
      } else {
        clearSource(0, 'phys');
      }

      // P2 (somente se console suportar 2P)
      if (support.supports2P) {
        var p2PadEntry = assignments.p2 ? connected.map[assignments.p2.key] : null;
        if (p2PadEntry && p2PadEntry.pad) {
          pollPlayerPad(2, p2PadEntry.pad, consoleId, cachedAnalogSettings);
        } else {
          clearSource(1, 'phys');
        }
      } else {
        clearSource(1, 'phys');
      }

      pollRafId = requestAnimationFrame(tick);
    }

    pollRafId = requestAnimationFrame(tick);
  }

  window.ContinueGamepadRuntime = {
    CONSOLE_2P_SUPPORT: CONSOLE_2P_SUPPORT,
    normalizeConsoleId: normalizeConsoleId,
    detectConsoleId: detectConsoleId,
    getConsoleSupport: getConsoleSupport,
    getConnectedGamepads: getConnectedGamepads,
    getAssignments: getAssignments,
    getPlayerForGamepad: getPlayerForGamepad,
    assignGamepad: assignGamepad,
    setModalOpen: setModalOpen,
    isModalOpen: isModalOpen,
    sendSourceInput: sendSourceInput,
    clearSource: clearSource,
    clearAllPhysical: clearAllPhysical,
    getActiveProfileForPlayer: getActiveProfileForPlayer,
    evaluatePadForGame: evaluatePadForGame,
    evaluateKeyboardForGame: evaluateKeyboardForGame,
    getDisconnectState: getDisconnectState,
    resumeFromDisconnect: resumeFromDisconnect,
    registerHostHooks: registerHostHooks,
    subscribe: subscribe
  };

  if (typeof document !== 'undefined' && document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startRuntimeLoop);
  } else {
    startRuntimeLoop();
  }
})();
