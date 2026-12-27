/**
 * Continue? — Perfis de Mapeamento de Controle por Console e Controle Físico
 * Armazena bindings customizados em localStorage (continue_gamepad_profiles_v1)
 * com suporte a botões, eixos analógicos, detecção de conflitos e remoção explícita (null).
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'continue_gamepad_profiles_v1';
  var EVENT_NAME = 'continue:gamepad-config-updated';

  function btn(index) {
    return { type: 'button', index: index };
  }

  function axis(index, dir) {
    return { type: 'axis', index: index, dir: dir < 0 ? -1 : 1 };
  }

  function cloneBinding(binding) {
    if (binding === null) return null;
    if (!binding || typeof binding !== 'object') return undefined;
    if (binding.type === 'button' && typeof binding.index === 'number') {
      return { type: 'button', index: binding.index };
    }
    if (binding.type === 'axis' && typeof binding.index === 'number') {
      return { type: 'axis', index: binding.index, dir: binding.dir < 0 ? -1 : 1 };
    }
    return undefined;
  }

  function sameBinding(a, b) {
    if (!a || !b) return false;
    if (a.type !== b.type) return false;
    if (a.index !== b.index) return false;
    if (a.type === 'axis') {
      var dirA = a.dir < 0 ? -1 : 1;
      var dirB = b.dir < 0 ? -1 : 1;
      return dirA === dirB;
    }
    return true;
  }

  function fn(id, ejsId, group, label, shortLabel, defaultInput, extra) {
    var def = {
      id: id,
      ejsId: ejsId,
      group: group,
      label: label,
      shortLabel: shortLabel,
      defaultInput: cloneBinding(defaultInput)
    };
    if (extra) {
      if (extra.analog) def.analog = true;
      if (extra.analogDir) def.analogDir = true;
    }
    return def;
  }

  var DPAD_FUNCTIONS = [
    fn('up', 4, 'dpad', 'Cima', '▲', btn(12)),
    fn('down', 5, 'dpad', 'Baixo', '▼', btn(13)),
    fn('left', 6, 'dpad', 'Esquerda', '◀', btn(14)),
    fn('right', 7, 'dpad', 'Direita', '▶', btn(15))
  ];

  function withDpad(list) {
    return DPAD_FUNCTIONS.map(function (d) {
      return {
        id: d.id,
        ejsId: d.ejsId,
        group: d.group,
        label: d.label,
        shortLabel: d.shortLabel,
        defaultInput: cloneBinding(d.defaultInput)
      };
    }).concat(list);
  }

  var CONSOLE_META = {
    snes: {
      id: 'snes',
      name: 'Super Nintendo',
      shortName: 'SNES',
      core: 'snes9x',
      maxPlayers: 2,
      supports2P: true,
      no2PReason: ''
    },
    ps1: {
      id: 'ps1',
      name: 'PlayStation 1',
      shortName: 'PS1',
      core: 'pcsx_rearmed',
      maxPlayers: 2,
      supports2P: true,
      no2PReason: ''
    },
    n64: {
      id: 'n64',
      name: 'Nintendo 64',
      shortName: 'N64',
      core: 'mupen64plus_next',
      maxPlayers: 2,
      supports2P: true,
      no2PReason: ''
    },
    neogeo: {
      id: 'neogeo',
      name: 'Neo Geo Arcade',
      shortName: 'Neo Geo',
      core: 'fbneo',
      maxPlayers: 2,
      supports2P: true,
      no2PReason: ''
    },
    sega: {
      id: 'sega',
      name: 'Sega Mega Drive',
      shortName: 'Mega Drive',
      core: 'genesis_plus_gx',
      maxPlayers: 2,
      supports2P: true,
      no2PReason: ''
    },
    dreamcast: {
      id: 'dreamcast',
      name: 'Sega Dreamcast',
      shortName: 'Dreamcast',
      core: 'flycast',
      maxPlayers: 2,
      supports2P: true,
      no2PReason: ''
    },
    nes: {
      id: 'nes',
      name: 'NES (Nintendinho)',
      shortName: 'NES',
      core: 'fceumm',
      maxPlayers: 2,
      supports2P: true,
      no2PReason: 'O emulador suporta 2 jogadores, mas o jogo embutido (CodeMaster) é apenas 1 jogador.'
    },
    gb: {
      id: 'gb',
      name: 'Game Boy',
      shortName: 'GB',
      core: 'gambatte',
      maxPlayers: 1,
      supports2P: false,
      no2PReason: 'O Game Boy original é um portátil de 1 jogador (sem modo 2P local no mesmo aparelho).'
    },
    gbc: {
      id: 'gbc',
      name: 'Game Boy Color',
      shortName: 'GBC',
      core: 'gambatte',
      maxPlayers: 1,
      supports2P: false,
      no2PReason: 'O Game Boy Color é um portátil de 1 jogador (sem modo 2P local no mesmo aparelho).'
    },
    gba: {
      id: 'gba',
      name: 'Game Boy Advance',
      shortName: 'GBA',
      core: 'mgba',
      maxPlayers: 1,
      supports2P: false,
      no2PReason: 'O Game Boy Advance é um portátil de 1 jogador (sem modo 2P local no mesmo aparelho).'
    },
    psp: {
      id: 'psp',
      name: 'PlayStation Portable',
      shortName: 'PSP',
      core: 'ppsspp',
      maxPlayers: 1,
      supports2P: false,
      no2PReason: 'O PSP é um portátil de 1 jogador por tela (multijogador exigia Ad-Hoc entre consoles).'
    }
  };

  var CONSOLE_ALIASES = {
    snes: 'snes',
    snes9x: 'snes',
    'super-nintendo': 'snes',
    supernintendo: 'snes',
    ps1: 'ps1',
    psx: 'ps1',
    pcsx: 'ps1',
    playstation: 'ps1',
    pcsx_rearmed: 'ps1',
    n64: 'n64',
    nintendo64: 'n64',
    mupen64plus_next: 'n64',
    parallel_n64: 'n64',
    neogeo: 'neogeo',
    'neo-geo': 'neogeo',
    arcade: 'neogeo',
    mame: 'neogeo',
    fbneo: 'neogeo',
    fba: 'neogeo',
    sega: 'sega',
    segamd: 'sega',
    md: 'sega',
    megadrive: 'sega',
    'mega-drive': 'sega',
    genesis: 'sega',
    genesis_plus_gx: 'sega',
    segagenisi: 'sega',
    dreamcast: 'dreamcast',
    dc: 'dreamcast',
    flycast: 'dreamcast',
    reicast: 'dreamcast',
    nes: 'nes',
    player: 'nes',
    nintendinho: 'nes',
    fceumm: 'nes',
    nestopia: 'nes',
    gb: 'gb',
    gameboy: 'gb',
    'game-boy': 'gb',
    gambatte: 'gb',
    gbc: 'gbc',
    'gameboy-color': 'gbc',
    gameboycolor: 'gbc',
    gba: 'gba',
    'gameboy-advance': 'gba',
    gameboyadvance: 'gba',
    mgba: 'gba',
    psp: 'psp',
    ppsspp: 'psp'
  };

  var CONSOLE_FUNCTIONS = {
    snes: withDpad([
      fn('b', 0, 'face', 'Botão B', 'B', btn(0)),
      fn('a', 8, 'face', 'Botão A', 'A', btn(1)),
      fn('y', 1, 'face', 'Botão Y', 'Y', btn(2)),
      fn('x', 9, 'face', 'Botão X', 'X', btn(3)),
      fn('l', 10, 'shoulders', 'Ombro L', 'L', btn(4)),
      fn('r', 11, 'shoulders', 'Ombro R', 'R', btn(5)),
      fn('select', 2, 'system', 'Select', 'SEL', btn(8)),
      fn('start', 3, 'system', 'Start', 'START', btn(9))
    ]),
    ps1: withDpad([
      fn('cross', 0, 'face', 'Cruz (✕)', '✕', btn(0)),
      fn('circle', 8, 'face', 'Círculo (○)', '○', btn(1)),
      fn('square', 1, 'face', 'Quadrado (□)', '□', btn(2)),
      fn('triangle', 9, 'face', 'Triângulo (△)', '△', btn(3)),
      fn('l1', 10, 'shoulders', 'Ombro L1', 'L1', btn(4)),
      fn('r1', 11, 'shoulders', 'Ombro R1', 'R1', btn(5)),
      fn('l2', 12, 'shoulders', 'Gatilho L2', 'L2', btn(6)),
      fn('r2', 13, 'shoulders', 'Gatilho R2', 'R2', btn(7)),
      fn('select', 2, 'system', 'Select', 'SEL', btn(8)),
      fn('start', 3, 'system', 'Start', 'START', btn(9)),
      fn('lstick_left', 17, 'analog', 'Analógico Esq. ◀', 'L◀', axis(0, -1), { analog: true }),
      fn('lstick_right', 16, 'analog', 'Analógico Esq. ▶', 'L▶', axis(0, 1), { analog: true }),
      fn('lstick_up', 19, 'analog', 'Analógico Esq. ▲', 'L▲', axis(1, -1), { analog: true }),
      fn('lstick_down', 18, 'analog', 'Analógico Esq. ▼', 'L▼', axis(1, 1), { analog: true }),
      fn('rstick_left', 21, 'analog', 'Analógico Dir. ◀', 'R◀', axis(2, -1), { analog: true }),
      fn('rstick_right', 20, 'analog', 'Analógico Dir. ▶', 'R▶', axis(2, 1), { analog: true }),
      fn('rstick_up', 23, 'analog', 'Analógico Dir. ▲', 'R▲', axis(3, -1), { analog: true }),
      fn('rstick_down', 22, 'analog', 'Analógico Dir. ▼', 'R▼', axis(3, 1), { analog: true })
    ]),
    n64: withDpad([
      fn('a', 0, 'face', 'Botão A', 'A', btn(1)),
      fn('b', 1, 'face', 'Botão B', 'B', btn(0)),
      fn('z', 12, 'shoulders', 'Gatilho Z', 'Z', btn(6)),
      fn('l', 10, 'shoulders', 'Ombro L', 'L', btn(4)),
      fn('r', 11, 'shoulders', 'Ombro R', 'R', btn(5)),
      fn('start', 3, 'system', 'Start', 'START', btn(9)),
      fn('stick_left', 17, 'analog', 'Analógico ◀', 'A◀', axis(0, -1), { analog: true }),
      fn('stick_right', 16, 'analog', 'Analógico ▶', 'A▶', axis(0, 1), { analog: true }),
      fn('stick_up', 19, 'analog', 'Analógico ▲', 'A▲', axis(1, -1), { analog: true }),
      fn('stick_down', 18, 'analog', 'Analógico ▼', 'A▼', axis(1, 1), { analog: true }),
      fn('c_left', 21, 'analog', 'C-Button ◀', 'C◀', axis(2, -1), { analogDir: true }),
      fn('c_right', 20, 'analog', 'C-Button ▶', 'C▶', axis(2, 1), { analogDir: true }),
      fn('c_up', 23, 'analog', 'C-Button ▲', 'C▲', axis(3, -1), { analogDir: true }),
      fn('c_down', 22, 'analog', 'C-Button ▼', 'C▼', axis(3, 1), { analogDir: true })
    ]),
    dreamcast: withDpad([
      fn('a', 0, 'face', 'Botão A', 'A', btn(0)),
      fn('b', 8, 'face', 'Botão B', 'B', btn(1)),
      fn('x', 1, 'face', 'Botão X', 'X', btn(2)),
      fn('y', 9, 'face', 'Botão Y', 'Y', btn(3)),
      fn('l', 12, 'shoulders', 'Gatilho L', 'L', btn(6)),
      fn('r', 13, 'shoulders', 'Gatilho R', 'R', btn(7)),
      fn('start', 3, 'system', 'Start', 'START', btn(9)),
      fn('stick_left', 17, 'analog', 'Analógico ◀', 'A◀', axis(0, -1), { analog: true }),
      fn('stick_right', 16, 'analog', 'Analógico ▶', 'A▶', axis(0, 1), { analog: true }),
      fn('stick_up', 19, 'analog', 'Analógico ▲', 'A▲', axis(1, -1), { analog: true }),
      fn('stick_down', 18, 'analog', 'Analógico ▼', 'A▼', axis(1, 1), { analog: true })
    ]),
    psp: withDpad([
      fn('cross', 0, 'face', 'Cruz (✕)', '✕', btn(0)),
      fn('circle', 8, 'face', 'Círculo (○)', '○', btn(1)),
      fn('square', 1, 'face', 'Quadrado (□)', '□', btn(2)),
      fn('triangle', 9, 'face', 'Triângulo (△)', '△', btn(3)),
      fn('l', 10, 'shoulders', 'Ombro L', 'L', btn(4)),
      fn('r', 11, 'shoulders', 'Ombro R', 'R', btn(5)),
      fn('select', 2, 'system', 'Select', 'SEL', btn(8)),
      fn('start', 3, 'system', 'Start', 'START', btn(9)),
      fn('stick_left', 17, 'analog', 'Analógico ◀', 'A◀', axis(0, -1), { analog: true }),
      fn('stick_right', 16, 'analog', 'Analógico ▶', 'A▶', axis(0, 1), { analog: true }),
      fn('stick_up', 19, 'analog', 'Analógico ▲', 'A▲', axis(1, -1), { analog: true }),
      fn('stick_down', 18, 'analog', 'Analógico ▼', 'A▼', axis(1, 1), { analog: true })
    ]),
    neogeo: withDpad([
      fn('a', 0, 'face', 'Botão A', 'A', btn(0)),
      fn('b', 8, 'face', 'Botão B', 'B', btn(1)),
      fn('c', 9, 'face', 'Botão C', 'C', btn(2)),
      fn('d', 1, 'face', 'Botão D', 'D', btn(3)),
      fn('coin', 2, 'system', 'Coin / Select', 'COIN', btn(8)),
      fn('start', 3, 'system', 'Start', 'START', btn(9))
    ]),
    sega: withDpad([
      fn('a', 1, 'face', 'Botão A', 'A', btn(2)),
      fn('b', 0, 'face', 'Botão B', 'B', btn(0)),
      fn('c', 8, 'face', 'Botão C', 'C', btn(1)),
      fn('x', 10, 'face', 'Botão X', 'X', btn(4)),
      fn('y', 9, 'face', 'Botão Y', 'Y', btn(3)),
      fn('z', 11, 'face', 'Botão Z', 'Z', btn(5)),
      fn('mode', 2, 'system', 'Mode', 'MODE', btn(8)),
      fn('start', 3, 'system', 'Start', 'START', btn(9))
    ]),
    gb: withDpad([
      fn('b', 0, 'face', 'Botão B', 'B', btn(0)),
      fn('a', 8, 'face', 'Botão A', 'A', btn(1)),
      fn('select', 2, 'system', 'Select', 'SEL', btn(8)),
      fn('start', 3, 'system', 'Start', 'START', btn(9))
    ]),
    gbc: withDpad([
      fn('b', 0, 'face', 'Botão B', 'B', btn(0)),
      fn('a', 8, 'face', 'Botão A', 'A', btn(1)),
      fn('select', 2, 'system', 'Select', 'SEL', btn(8)),
      fn('start', 3, 'system', 'Start', 'START', btn(9))
    ]),
    gba: withDpad([
      fn('b', 0, 'face', 'Botão B', 'B', btn(0)),
      fn('a', 8, 'face', 'Botão A', 'A', btn(1)),
      fn('l', 10, 'shoulders', 'Ombro L', 'L', btn(4)),
      fn('r', 11, 'shoulders', 'Ombro R', 'R', btn(5)),
      fn('select', 2, 'system', 'Select', 'SEL', btn(8)),
      fn('start', 3, 'system', 'Start', 'START', btn(9))
    ]),
    nes: withDpad([
      fn('b', 0, 'face', 'Botão B', 'B', btn(0)),
      fn('a', 8, 'face', 'Botão A', 'A', btn(1)),
      fn('select', 2, 'system', 'Select', 'SEL', btn(8)),
      fn('start', 3, 'system', 'Start', 'START', btn(9))
    ])
  };

  function normalizeConsoleId(raw) {
    if (!raw && raw !== 0) return 'snes';
    var key = String(raw).trim().toLowerCase();
    if (CONSOLE_ALIASES[key]) return CONSOLE_ALIASES[key];
    var stripped = key.replace(/[^a-z0-9]/g, '');
    if (CONSOLE_ALIASES[stripped]) return CONSOLE_ALIASES[stripped];
    if (CONSOLE_META[key]) return key;
    return 'snes';
  }

  function getConsoleMeta(consoleId) {
    var id = normalizeConsoleId(consoleId);
    return CONSOLE_META[id] || CONSOLE_META.snes;
  }

  function getConsoleFunctions(consoleId) {
    var id = normalizeConsoleId(consoleId);
    var list = CONSOLE_FUNCTIONS[id] || CONSOLE_FUNCTIONS.snes;
    return list.map(function (item) {
      var copy = {
        id: item.id,
        ejsId: item.ejsId,
        group: item.group,
        label: item.label,
        shortLabel: item.shortLabel,
        defaultInput: cloneBinding(item.defaultInput)
      };
      if (item.analog) copy.analog = true;
      if (item.analogDir) copy.analogDir = true;
      return copy;
    });
  }

  function getDefaultProfile(consoleId /*, pad */) {
    var list = getConsoleFunctions(consoleId);
    var profile = {};
    for (var i = 0; i < list.length; i++) {
      profile[list[i].id] = cloneBinding(list[i].defaultInput);
    }
    return profile;
  }

  function readStore() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return {};
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function writeStore(store) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
      return true;
    } catch (_) {
      return false;
    }
  }

  function emitUpdate(detail) {
    var payload = detail || {};
    try {
      window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: payload }));
    } catch (_) {}

    var frameIds = ['game-frame', 'emulator-frame'];
    for (var i = 0; i < frameIds.length; i++) {
      var fr = document.getElementById(frameIds[i]);
      try {
        if (fr && fr.contentWindow && fr.src && fr.src !== 'about:blank') {
          fr.contentWindow.postMessage({
            type: EVENT_NAME,
            detail: payload
          }, '*');
        }
      } catch (_) {}
    }
  }

  function normalizeGamepadId(gamepadId) {
    if (gamepadId === null || gamepadId === undefined) return '';
    return String(gamepadId).trim();
  }

  function getProfile(gamepadId, consoleId) {
    var cid = normalizeConsoleId(consoleId);
    var base = getDefaultProfile(cid);
    var gid = normalizeGamepadId(gamepadId);
    if (!gid) return base;

    var store = readStore();
    var entry = store[gid];
    var savedConsole = entry && entry.consoles && entry.consoles[cid];
    if (!savedConsole || typeof savedConsole !== 'object') return base;

    var fns = CONSOLE_FUNCTIONS[cid] || [];
    for (var i = 0; i < fns.length; i++) {
      var fid = fns[i].id;
      if (Object.prototype.hasOwnProperty.call(savedConsole, fid)) {
        var val = savedConsole[fid];
        if (val === null) {
          // Explicitamente limpo/desmapeado pelo usuário — NÃO volta pro padrão
          base[fid] = null;
        } else {
          var cloned = cloneBinding(val);
          if (cloned !== undefined) {
            base[fid] = cloned;
          }
        }
      }
    }
    return base;
  }

  function findFunctionDef(consoleId, fnId) {
    var cid = normalizeConsoleId(consoleId);
    var list = CONSOLE_FUNCTIONS[cid] || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === fnId) return list[i];
    }
    return null;
  }

  function findConflict(gamepadId, consoleId, targetFnId, input) {
    if (!input || input === null) return null;
    var cid = normalizeConsoleId(consoleId);
    var profile = getProfile(gamepadId, cid);
    var list = CONSOLE_FUNCTIONS[cid] || [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (item.id === targetFnId) continue;
      if (sameBinding(profile[item.id], input)) {
        return { fnId: item.id, label: item.label };
      }
    }
    return null;
  }

  function ensureConsoleOverrides(store, gid, cid) {
    if (!store[gid] || typeof store[gid] !== 'object') {
      store[gid] = { updatedAt: Date.now(), consoles: {} };
    }
    if (!store[gid].consoles || typeof store[gid].consoles !== 'object') {
      store[gid].consoles = {};
    }
    if (!store[gid].consoles[cid] || typeof store[gid].consoles[cid] !== 'object') {
      store[gid].consoles[cid] = {};
    }
    return store[gid].consoles[cid];
  }

  function clearBinding(gamepadId, consoleId, fnId) {
    var cid = normalizeConsoleId(consoleId);
    var gid = normalizeGamepadId(gamepadId);
    if (!gid) return getProfile(gid, cid);

    var store = readStore();
    var overrides = ensureConsoleOverrides(store, gid, cid);
    overrides[fnId] = null;
    store[gid].updatedAt = Date.now();
    writeStore(store);

    var profile = getProfile(gid, cid);
    emitUpdate({ gamepadId: gid, consoleId: cid, fnId: fnId, action: 'clear' });
    return profile;
  }

  function setBinding(gamepadId, consoleId, fnId, input, opts) {
    var cid = normalizeConsoleId(consoleId);
    var gid = normalizeGamepadId(gamepadId);

    if (input === null) {
      return { ok: true, profile: clearBinding(gid, cid, fnId) };
    }

    var normalizedInput = cloneBinding(input);
    if (!normalizedInput) {
      return { ok: false, conflict: null, profile: getProfile(gid, cid) };
    }

    var targetDef = findFunctionDef(cid, fnId);
    if (!targetDef) {
      return { ok: false, conflict: null, profile: getProfile(gid, cid) };
    }

    var conflict = findConflict(gid, cid, fnId, normalizedInput);
    var resolution = opts && opts.resolution ? String(opts.resolution) : '';

    if (conflict && !resolution) {
      return {
        ok: false,
        conflict: conflict,
        profile: getProfile(gid, cid)
      };
    }

    if (!gid) {
      return { ok: false, conflict: conflict || null, profile: getProfile(gid, cid) };
    }

    var prevProfile = getProfile(gid, cid);
    var prevTargetBinding = Object.prototype.hasOwnProperty.call(prevProfile, fnId)
      ? cloneBinding(prevProfile[fnId])
      : null;

    var store = readStore();
    var overrides = ensureConsoleOverrides(store, gid, cid);

    if (conflict) {
      if (resolution === 'swap') {
        overrides[conflict.fnId] = prevTargetBinding === undefined ? null : prevTargetBinding;
        overrides[fnId] = normalizedInput;
      } else if (resolution === 'reassign') {
        overrides[conflict.fnId] = null;
        overrides[fnId] = normalizedInput;
      } else if (resolution === 'keep_both') {
        overrides[fnId] = normalizedInput;
      } else {
        return {
          ok: false,
          conflict: conflict,
          profile: prevProfile
        };
      }
    } else {
      overrides[fnId] = normalizedInput;
    }

    store[gid].updatedAt = Date.now();
    writeStore(store);

    var updatedProfile = getProfile(gid, cid);
    emitUpdate({
      gamepadId: gid,
      consoleId: cid,
      fnId: fnId,
      action: resolution || 'set',
      binding: normalizedInput
    });
    return { ok: true, profile: updatedProfile };
  }

  function resetConsoleProfile(gamepadId, consoleId) {
    var cid = normalizeConsoleId(consoleId);
    var gid = normalizeGamepadId(gamepadId);
    if (gid) {
      var store = readStore();
      if (store[gid] && store[gid].consoles && Object.prototype.hasOwnProperty.call(store[gid].consoles, cid)) {
        delete store[gid].consoles[cid];
        if (Object.keys(store[gid].consoles).length === 0) {
          delete store[gid];
        } else {
          store[gid].updatedAt = Date.now();
        }
        writeStore(store);
      }
      emitUpdate({ gamepadId: gid, consoleId: cid, action: 'reset' });
    }
    return getDefaultProfile(cid);
  }

  var BUTTON_LABELS = {
    0: 'A / ✕',
    1: 'B / ○',
    2: 'X / □',
    3: 'Y / △',
    4: 'LB / L1',
    5: 'RB / R1',
    6: 'LT / L2',
    7: 'RT / R2',
    8: 'Back / Select',
    9: 'Start / Options',
    10: 'L3',
    11: 'R3',
    12: 'D-Pad ↑',
    13: 'D-Pad ↓',
    14: 'D-Pad ←',
    15: 'D-Pad →',
    16: 'Home / Guide'
  };

  function formatInputLabel(binding) {
    if (!binding || binding === null) return 'Não mapeado';
    if (binding.type === 'button' && typeof binding.index === 'number') {
      var friendly = BUTTON_LABELS[binding.index];
      return friendly ? ('Botão ' + binding.index + ' (' + friendly + ')') : ('Botão ' + binding.index);
    }
    if (binding.type === 'axis' && typeof binding.index === 'number') {
      var sign = binding.dir < 0 ? '−' : '+';
      return 'Eixo ' + binding.index + ' (' + sign + ')';
    }
    return 'Não mapeado';
  }

  function listSavedGamepadIds() {
    var store = readStore();
    return Object.keys(store).filter(function (k) {
      return store[k] && typeof store[k] === 'object' && store[k].consoles;
    });
  }

  window.ContinueGamepadProfiles = {
    STORAGE_KEY: STORAGE_KEY,
    EVENT_NAME: EVENT_NAME,
    CONSOLE_META: CONSOLE_META,
    CONSOLE_FUNCTIONS: CONSOLE_FUNCTIONS,
    normalizeConsoleId: normalizeConsoleId,
    getConsoleMeta: getConsoleMeta,
    getConsoleFunctions: getConsoleFunctions,
    getDefaultProfile: getDefaultProfile,
    getProfile: getProfile,
    findConflict: findConflict,
    setBinding: setBinding,
    clearBinding: clearBinding,
    resetConsoleProfile: resetConsoleProfile,
    formatInputLabel: formatInputLabel,
    listSavedGamepadIds: listSavedGamepadIds
  };
})();
