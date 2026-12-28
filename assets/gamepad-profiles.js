/**
 * Continue? — Perfis de Mapeamento de Controle por Console e Controle Físico
 * Armazena bindings customizados em localStorage (continue_gamepad_profiles_v1)
 * com suporte a botões, eixos analógicos, detecção de conflitos e remoção explícita (null).
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'continue_gamepad_profiles_v1';
  var GAME_PREFS_KEY = 'continue_game_input_prefs_v1';
  var EVENT_NAME = 'continue:gamepad-config-updated';
  var MODE_EVENT_NAME = 'continue:game-input-mode-updated';

  function btn(index) {
    return { type: 'button', index: index };
  }

  function axis(index, dir) {
    return { type: 'axis', index: index, dir: dir < 0 ? -1 : 1 };
  }

  function cloneSingleBinding(binding) {
    if (!binding || typeof binding !== 'object') return undefined;
    if (binding.type === 'button' && typeof binding.index === 'number') {
      return { type: 'button', index: binding.index };
    }
    if (binding.type === 'axis' && typeof binding.index === 'number') {
      return { type: 'axis', index: binding.index, dir: binding.dir < 0 ? -1 : 1 };
    }
    return undefined;
  }

  function cloneBinding(binding) {
    if (binding === null) return null;
    if (Array.isArray(binding)) {
      var list = [];
      for (var i = 0; i < binding.length; i++) {
        var clonedItem = cloneSingleBinding(binding[i]);
        if (clonedItem !== undefined) {
          list.push(clonedItem);
        }
      }
      return list.length > 0 ? list : null;
    }
    return cloneSingleBinding(binding);
  }

  function sameSingleBinding(a, b) {
    if (!a || !b || Array.isArray(a) || Array.isArray(b)) return false;
    if (a.type !== b.type) return false;
    if (a.index !== b.index) return false;
    if (a.type === 'axis') {
      var dirA = a.dir < 0 ? -1 : 1;
      var dirB = b.dir < 0 ? -1 : 1;
      return dirA === dirB;
    }
    return true;
  }

  function sameBinding(a, b) {
    if (!a || !b) return false;
    var aIsArr = Array.isArray(a);
    var bIsArr = Array.isArray(b);
    if (aIsArr || bIsArr) {
      if (!aIsArr || !bIsArr) return false;
      if (a.length !== b.length) return false;
      var used = new Array(b.length);
      for (var i = 0; i < a.length; i++) {
        var matched = false;
        for (var j = 0; j < b.length; j++) {
          if (!used[j] && sameSingleBinding(a[i], b[j])) {
            used[j] = true;
            matched = true;
            break;
          }
        }
        if (!matched) return false;
      }
      return true;
    }
    return sameSingleBinding(a, b);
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
      fn('l', 12, 'shoulders', 'Gatilho L', 'L', [btn(6), btn(4)]),
      fn('r', 13, 'shoulders', 'Gatilho R', 'R', [btn(7), btn(5)]),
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
      fn('c', 1, 'face', 'Botão C', 'C', btn(2)),
      fn('d', 9, 'face', 'Botão D', 'D', btn(3)),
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

  var PRESET_DEFS = [
    {
      id: 'padrao',
      label: 'Padrão',
      shortLabel: 'Padrão',
      description: 'Layout padrão do console.'
    },
    {
      id: 'luta',
      label: 'Luta (Arcade)',
      shortLabel: 'Luta',
      description: 'Socos em cima (□/X, △/Y, R1) e chutes embaixo (✕/A, ○/B, R2).'
    },
    {
      id: 'analogico',
      label: 'Analógico Total',
      shortLabel: 'Analógico',
      description: 'Stick esquerdo dedicado ao movimento 360° e D-Pad independente.'
    },
    {
      id: 'digital',
      label: 'Digital / D-Pad',
      shortLabel: 'Digital',
      description: 'Setas e stick esquerdo no modo digital (compatível com clássicos 2D / pré-DualShock).'
    }
  ];

  var PRESET_VALID_MAP = {
    padrao: true,
    luta: true,
    analogico: true,
    digital: true
  };

  var LUTA_PRESET_OVERRIDES = {
    neogeo: {
      a: btn(2),
      c: btn(3),
      b: btn(0),
      d: btn(1)
    },
    sega: {
      x: btn(2),
      y: btn(3),
      z: btn(5),
      a: btn(0),
      b: btn(1),
      c: [btn(7), btn(4)]
    },
    dreamcast: {
      x: btn(2),
      y: btn(3),
      a: btn(0),
      b: btn(1),
      l: [btn(4), btn(6)],
      r: [btn(5), btn(7)]
    },
    ps1: {
      square: btn(2),
      triangle: btn(3),
      r1: btn(5),
      cross: btn(0),
      circle: btn(1),
      r2: btn(7),
      l1: btn(4),
      l2: btn(6)
    },
    snes: {
      y: btn(2),
      x: btn(3),
      l: btn(4),
      r: btn(5),
      b: btn(0),
      a: btn(1)
    }
  };

  var GAMES_JSON_BY_CONSOLE = {
    snes: 'snes-games.json',
    ps1: 'ps1-games.json',
    dreamcast: 'dreamcast-games.json',
    neogeo: 'neogeo-games.json',
    sega: 'sega-games.json',
    n64: 'n64-games.json',
    gba: 'gba-games.json',
    gb: 'gameboy-games.json',
    gbc: 'gbc-games.json',
    nes: 'nes-games.json',
    psp: 'psp-games.json'
  };

  var gamesCatalogCache = {};
  var gamesCatalogPending = {};

  function getDefaultProfile(consoleId /*, pad */) {
    var list = getConsoleFunctions(consoleId);
    var profile = {};
    for (var i = 0; i < list.length; i++) {
      profile[list[i].id] = cloneBinding(list[i].defaultInput);
    }
    return profile;
  }

  function getPresetBaseProfile(consoleId, presetId) {
    var cid = normalizeConsoleId(consoleId);
    var base = getDefaultProfile(cid);
    var pid = String(presetId || 'padrao').toLowerCase().trim();
    if (pid === 'luta' && LUTA_PRESET_OVERRIDES[cid]) {
      var overrides = LUTA_PRESET_OVERRIDES[cid];
      for (var k in overrides) {
        if (Object.prototype.hasOwnProperty.call(overrides, k)) {
          base[k] = cloneBinding(overrides[k]);
        }
      }
    }
    return base;
  }

  function slugifyGamePart(value) {
    var s = String(value || '').trim();
    if (!s) return 'default';
    try { s = decodeURIComponent(s); } catch (_) {}
    s = s.split('?')[0].split('#')[0];
    if (s.indexOf('/') !== -1) {
      var parts = s.split('/');
      var last = parts[parts.length - 1];
      if (last) s = last;
    }
    try {
      if (typeof s.normalize === 'function') {
        s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      }
    } catch (_) {}
    s = s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return s || 'default';
  }

  function safeDecode(val) {
    var s = String(val || '').trim();
    if (!s) return '';
    try { return decodeURIComponent(s); } catch (_) { return s; }
  }

  function extractBaseFile(val) {
    var s = safeDecode(val).split('?')[0].split('#')[0];
    if (s.indexOf('/') !== -1) {
      var parts = s.split('/');
      return (parts[parts.length - 1] || '').trim();
    }
    return s.trim();
  }

  function normalizeForMatch(val) {
    return slugifyGamePart(val);
  }

  function readGamePrefsStore() {
    try {
      var raw = localStorage.getItem(GAME_PREFS_KEY);
      if (!raw) return {};
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function writeGamePrefsStore(store) {
    try {
      localStorage.setItem(GAME_PREFS_KEY, JSON.stringify(store));
      return true;
    } catch (_) {
      return false;
    }
  }

  function emitNamedEvent(eventName, detail) {
    var payload = detail || {};
    try {
      window.dispatchEvent(new CustomEvent(eventName, { detail: payload }));
    } catch (_) {}

    var frameIds = ['game-frame', 'emulator-frame'];
    for (var i = 0; i < frameIds.length; i++) {
      var fr = document.getElementById(frameIds[i]);
      try {
        if (fr && fr.contentWindow && fr.src && fr.src !== 'about:blank') {
          fr.contentWindow.postMessage({
            type: eventName,
            detail: payload
          }, '*');
        }
      } catch (_) {}
    }
  }

  function emitModeUpdate(detail) {
    emitNamedEvent(MODE_EVENT_NAME, detail);
  }

  function findCatalogEntry(consoleId, ctx) {
    var list = gamesCatalogCache[consoleId];
    if (!Array.isArray(list) || list.length === 0) return null;

    var romBase = extractBaseFile(ctx.rom).toLowerCase();
    var romSlug = ctx.rom ? normalizeForMatch(ctx.rom) : '';
    var nameSlug = ctx.name ? normalizeForMatch(ctx.name) : '';
    var titleSlug = ctx.title ? normalizeForMatch(ctx.title) : '';

    for (var i = 0; i < list.length; i++) {
      var entry = list[i];
      if (!entry || typeof entry !== 'object') continue;
      if (romBase) {
        var entryUrlBase = extractBaseFile(entry.url).toLowerCase();
        var entryNameBase = extractBaseFile(entry.name).toLowerCase();
        if (entryUrlBase === romBase || entryNameBase === romBase) return entry;
        if (romSlug && (normalizeForMatch(entry.url) === romSlug || normalizeForMatch(entry.name) === romSlug)) {
          return entry;
        }
      }
      if (nameSlug && (normalizeForMatch(entry.name) === nameSlug || normalizeForMatch(entry.title) === nameSlug)) {
        return entry;
      }
      if (titleSlug && (normalizeForMatch(entry.title) === titleSlug || normalizeForMatch(entry.name) === titleSlug)) {
        return entry;
      }
    }
    return null;
  }

  function ensureGamesCatalogLoaded(consoleId) {
    var cid = normalizeConsoleId(consoleId);
    if (gamesCatalogCache[cid] || gamesCatalogPending[cid]) return;
    var jsonFile = GAMES_JSON_BY_CONSOLE[cid];
    if (!jsonFile || typeof fetch !== 'function') return;

    gamesCatalogPending[cid] = true;
    var fetchUrl = jsonFile;
    try {
      if (typeof location !== 'undefined' && location.pathname && location.pathname.indexOf('/assets/') !== -1) {
        fetchUrl = '../' + jsonFile;
      }
    } catch (_) {}

    fetch(fetchUrl, { cache: 'force-cache' })
      .then(function (res) {
        if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 0));
        return res.json();
      })
      .then(function (data) {
        gamesCatalogCache[cid] = Array.isArray(data) ? data : [];
        gamesCatalogPending[cid] = false;
        emitModeUpdate({ consoleId: cid, action: 'catalog-enriched' });
      })
      .catch(function () {
        gamesCatalogCache[cid] = [];
        gamesCatalogPending[cid] = false;
      });
  }

  function detectRawConsoleIdFromEnvironment() {
    try {
      var selfGame = window.__continueCurrentGame;
      if (selfGame && (selfGame.consoleId || selfGame.console)) {
        return normalizeConsoleId(selfGame.consoleId || selfGame.console);
      }
    } catch (_) {}

    try {
      var parentGame = window.parent && window.parent !== window && window.parent.__continueCurrentGame;
      if (parentGame && (parentGame.consoleId || parentGame.console)) {
        return normalizeConsoleId(parentGame.consoleId || parentGame.console);
      }
    } catch (_) {}

    try {
      var frame = document.getElementById('game-frame') || document.getElementById('emulator-frame');
      if (frame) {
        var fsrc = frame.getAttribute('src') || frame.src || '';
        var m = fsrc.match(/(?:^|\/)([a-z0-9_-]+)-player\.html/i);
        if (m) return normalizeConsoleId(m[1]);
      }
    } catch (_) {}

    try {
      if (window.EJS_core) {
        return normalizeConsoleId(window.EJS_core);
      }
    } catch (_) {}

    try {
      if (typeof location !== 'undefined' && location.pathname) {
        var pm = location.pathname.match(/(?:^|\/)([a-z0-9_-]+)-player\.html/i);
        if (pm) return normalizeConsoleId(pm[1]);
        var pm2 = location.pathname.match(/(?:^|\/)([a-z0-9_-]+)\.html$/i);
        if (pm2 && pm2[1] !== 'index' && pm2[1] !== 'player') {
          return normalizeConsoleId(pm2[1]);
        }
      }
    } catch (_) {}

    try {
      if (typeof location !== 'undefined' && location.search && typeof URLSearchParams === 'function') {
        var q = new URLSearchParams(location.search);
        var cq = q.get('console') || q.get('core');
        if (cq) return normalizeConsoleId(cq);
      }
    } catch (_) {}

    return 'snes';
  }

  function detectActiveGameContext(consoleIdOverride) {
    var selfGame = null;
    var parentGame = null;
    try {
      if (window.__continueCurrentGame && typeof window.__continueCurrentGame === 'object') {
        selfGame = window.__continueCurrentGame;
      }
    } catch (_) {}
    try {
      if (window.parent && window.parent !== window && window.parent.__continueCurrentGame && typeof window.parent.__continueCurrentGame === 'object') {
        parentGame = window.parent.__continueCurrentGame;
      }
    } catch (_) {}

    var qRom = '';
    var qTitle = '';
    var qGenre = '';
    var qName = '';
    try {
      if (typeof location !== 'undefined' && location.search && typeof URLSearchParams === 'function') {
        var q = new URLSearchParams(location.search);
        qRom = q.get('rom') || '';
        qTitle = q.get('title') || '';
        qGenre = q.get('genre') || '';
        qName = q.get('name') || '';
      }
    } catch (_) {}

    var cid = consoleIdOverride
      ? normalizeConsoleId(consoleIdOverride)
      : detectRawConsoleIdFromEnvironment();

    var rom = String((selfGame && selfGame.rom) || (parentGame && parentGame.rom) || qRom || '').trim();
    var name = String((selfGame && selfGame.name) || (parentGame && parentGame.name) || qName || '').trim();
    var title = String((selfGame && selfGame.title) || (parentGame && parentGame.title) || qTitle || '').trim();
    var genre = String((selfGame && selfGame.genre) || (parentGame && parentGame.genre) || qGenre || '').trim();

    var hasIdentifier = Boolean(rom || name || title);
    var ctx = { consoleId: cid, rom: rom, name: name, title: title, genre: genre };

    if (hasIdentifier && (!genre || !title)) {
      var cached = findCatalogEntry(cid, ctx);
      if (cached) {
        if (!title && cached.title) title = String(cached.title).trim();
        if (!name && cached.name) name = String(cached.name).trim();
        if (!genre && cached.genre) genre = String(cached.genre).trim();
        if (!rom && cached.url) rom = String(cached.url).trim();
      } else if (!gamesCatalogCache[cid]) {
        ensureGamesCatalogLoaded(cid);
      }
    }

    var keyBase = rom || name || title || 'default';
    return {
      consoleId: cid,
      rom: rom,
      name: name,
      title: title,
      genre: genre,
      gameKey: cid + '::' + slugifyGamePart(keyBase)
    };
  }

  function normalizeContextOverride(consoleId, gameContextOverride) {
    var cid = normalizeConsoleId(consoleId || (gameContextOverride && gameContextOverride.consoleId));
    var g = gameContextOverride || {};
    var rom = String(g.rom || '').trim();
    var name = String(g.name || '').trim();
    var title = String(g.title || '').trim();
    var genre = String(g.genre || '').trim();
    var gameKey = g.gameKey
      ? String(g.gameKey)
      : (cid + '::' + slugifyGamePart(rom || name || title || 'default'));
    return {
      consoleId: cid,
      rom: rom,
      name: name,
      title: title,
      genre: genre,
      gameKey: gameKey
    };
  }

  var FIGHTING_GENRE_RE = /\bluta\b|beat\s*'?em\s*up/i;
  var FIGHTING_TEXT_RE = /marvel\s*vs|capcom\s*vs|street\s*fighter|mortal\s*kombat|tekken|king\s*of\s*fighters|\bkof\b|fatal\s*fury|samurai\s*shodown|art\s*of\s*fighting|garou|last\s*blade|darkstalkers|marvel\s*super\s*heroes|3\s*count\s*bout|aggressors\s*of\s*dark|zatch\s*bell/i;
  var PS1_DUALSHOCK_TEXT_RE = /ape\s*escape|medal\s*of\s*honor|spider|enter\s*electro|harry\s*potter|driver\s*2|vigilante\s*8|police\s*chases|\bctr\b|crash\s*team\s*racing|crash\s*bandicoot\s*2|crash\s*bandicoot\s*3|warped|cortex\s*strikes|spyro|tony\s*hawk|jackie\s*chan|donald\s*duck|quackers|scooby|sheep\s*raider|mcgrath/i;
  var PS1_DUALSHOCK_GENRE_RE = /corrida|fps|tiro|combate\s*veicular|skate|motocross/i;

  function recommendGameDefaults(context) {
    var ctx = context || {};
    var cid = normalizeConsoleId(ctx.consoleId);
    var genre = String(ctx.genre || '');
    var text = [ctx.title || '', ctx.name || '', ctx.rom || ''].join(' ');
    var isFighting = FIGHTING_GENRE_RE.test(genre) || FIGHTING_TEXT_RE.test(text);

    if (cid === 'ps1') {
      if (PS1_DUALSHOCK_TEXT_RE.test(text) || PS1_DUALSHOCK_GENRE_RE.test(genre)) {
        return {
          preset: 'analogico',
          ps1Mode: 'analog',
          arrowsAsStick: /ape\s*escape/i.test(text),
          reason: 'Jogo 3D com suporte nativo a DualShock'
        };
      }
      if (isFighting) {
        return {
          preset: 'luta',
          ps1Mode: 'digital',
          arrowsAsStick: false,
          reason: 'Jogo de luta (layout Arcade + modo Digital)'
        };
      }
      return {
        preset: 'digital',
        ps1Mode: 'digital',
        arrowsAsStick: false,
        reason: 'Modo Digital compatível com clássicos PS1 (troque em 1 clique se o jogo pedir DualShock)'
      };
    }

    if (isFighting) {
      return {
        preset: 'luta',
        ps1Mode: null,
        arrowsAsStick: false,
        reason: 'Jogo de luta (layout Arcade)'
      };
    }
    if (cid === 'n64' || cid === 'dreamcast' || cid === 'psp') {
      return {
        preset: 'analogico',
        ps1Mode: null,
        arrowsAsStick: false,
        reason: 'Console 3D com analógico dedicado'
      };
    }
    return {
      preset: 'padrao',
      ps1Mode: null,
      arrowsAsStick: false,
      reason: 'Layout padrão recomendado para este console'
    };
  }

  function getEffectiveGameConfig(consoleId, playerNum, gameContextOverride) {
    var ctx = gameContextOverride
      ? normalizeContextOverride(consoleId, gameContextOverride)
      : detectActiveGameContext(consoleId);
    var cid = ctx.consoleId;
    var player = Number(playerNum) === 2 ? 2 : 1;
    var playerKey = player === 2 ? 'p2' : 'p1';
    var rec = recommendGameDefaults(ctx);

    var store = readGamePrefsStore();
    var savedGame = store[ctx.gameKey];
    var saved = savedGame && typeof savedGame === 'object' ? savedGame[playerKey] : null;
    var isCustom = Boolean(saved && typeof saved === 'object' && Object.keys(saved).length > 0);

    var preset = (saved && PRESET_VALID_MAP[saved.preset]) ? saved.preset : rec.preset;
    var ps1Mode = null;
    var arrowsAsStick = false;
    if (cid === 'ps1') {
      if (saved && (saved.ps1Mode === 'analog' || saved.ps1Mode === 'digital')) {
        ps1Mode = saved.ps1Mode;
      } else {
        ps1Mode = rec.ps1Mode || 'digital';
      }
      arrowsAsStick = (saved && typeof saved.arrowsAsStick === 'boolean')
        ? saved.arrowsAsStick
        : Boolean(rec.arrowsAsStick);
    }

    return {
      consoleId: cid,
      gameKey: ctx.gameKey,
      title: ctx.title,
      genre: ctx.genre,
      player: player,
      preset: preset,
      ps1Mode: ps1Mode,
      arrowsAsStick: arrowsAsStick,
      reason: isCustom ? 'Configuração personalizada para este jogo' : rec.reason,
      isCustom: isCustom
    };
  }

  function setGamePlayerConfig(consoleId, playerNum, patch, gameContextOverride) {
    var ctx = gameContextOverride
      ? normalizeContextOverride(consoleId, gameContextOverride)
      : detectActiveGameContext(consoleId);
    var cid = ctx.consoleId;
    var player = Number(playerNum) === 2 ? 2 : 1;
    var playerKey = player === 2 ? 'p2' : 'p1';

    var store = readGamePrefsStore();
    if (!store[ctx.gameKey] || typeof store[ctx.gameKey] !== 'object') {
      store[ctx.gameKey] = {};
    }
    var cur = (store[ctx.gameKey][playerKey] && typeof store[ctx.gameKey][playerKey] === 'object')
      ? store[ctx.gameKey][playerKey]
      : {};

    var p = patch && typeof patch === 'object' ? patch : {};
    if (Object.prototype.hasOwnProperty.call(p, 'preset') && PRESET_VALID_MAP[p.preset]) {
      cur.preset = p.preset;
    }
    if (cid === 'ps1') {
      if (Object.prototype.hasOwnProperty.call(p, 'ps1Mode') && (p.ps1Mode === 'analog' || p.ps1Mode === 'digital')) {
        cur.ps1Mode = p.ps1Mode;
      }
      if (Object.prototype.hasOwnProperty.call(p, 'arrowsAsStick') && typeof p.arrowsAsStick === 'boolean') {
        cur.arrowsAsStick = p.arrowsAsStick;
      }
    }
    cur.updatedAt = Date.now();
    store[ctx.gameKey][playerKey] = cur;
    writeGamePrefsStore(store);

    var updated = getEffectiveGameConfig(cid, player, ctx);
    emitModeUpdate({
      consoleId: cid,
      gameKey: ctx.gameKey,
      player: player,
      config: updated,
      action: 'set'
    });
    return updated;
  }

  function resetGamePlayerConfig(consoleId, playerNum, gameContextOverride) {
    var ctx = gameContextOverride
      ? normalizeContextOverride(consoleId, gameContextOverride)
      : detectActiveGameContext(consoleId);
    var cid = ctx.consoleId;
    var player = Number(playerNum) === 2 ? 2 : 1;
    var playerKey = player === 2 ? 'p2' : 'p1';

    var store = readGamePrefsStore();
    if (store[ctx.gameKey] && typeof store[ctx.gameKey] === 'object' && Object.prototype.hasOwnProperty.call(store[ctx.gameKey], playerKey)) {
      delete store[ctx.gameKey][playerKey];
      if (Object.keys(store[ctx.gameKey]).length === 0) {
        delete store[ctx.gameKey];
      }
      writeGamePrefsStore(store);
    }

    var updated = getEffectiveGameConfig(cid, player, ctx);
    emitModeUpdate({
      consoleId: cid,
      gameKey: ctx.gameKey,
      player: player,
      config: updated,
      action: 'reset'
    });
    return updated;
  }

  function hasManualOverride(gamepadId, consoleId, fnId) {
    var gid = normalizeGamepadId(gamepadId);
    if (!gid) return false;
    var cid = normalizeConsoleId(consoleId);
    var store = readStore();
    var entry = store[gid];
    var savedConsole = entry && entry.consoles && entry.consoles[cid];
    if (!savedConsole || typeof savedConsole !== 'object') return false;
    return Object.prototype.hasOwnProperty.call(savedConsole, fnId);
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
    emitNamedEvent(EVENT_NAME, detail);
  }

  function normalizeGamepadId(gamepadId) {
    if (gamepadId === null || gamepadId === undefined) return '';
    return String(gamepadId).trim();
  }

  function getProfile(gamepadId, consoleId, opts) {
    var cid = normalizeConsoleId(consoleId);
    var presetId = (opts && opts.preset)
      ? opts.preset
      : getEffectiveGameConfig(cid, (opts && opts.player) || 1).preset;
    var base = getPresetBaseProfile(cid, presetId);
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

  function findConflict(gamepadId, consoleId, targetFnId, input, opts) {
    if (!input || input === null) return null;
    var cid = normalizeConsoleId(consoleId);
    var profileOpts = opts ? { player: opts.player, preset: opts.preset } : undefined;
    var profile = getProfile(gamepadId, cid, profileOpts);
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
    var profileOpts = opts ? { player: opts.player, preset: opts.preset } : undefined;

    if (input === null) {
      return { ok: true, profile: clearBinding(gid, cid, fnId) };
    }

    var normalizedInput = cloneBinding(input);
    if (!normalizedInput) {
      return { ok: false, conflict: null, profile: getProfile(gid, cid, profileOpts) };
    }

    var targetDef = findFunctionDef(cid, fnId);
    if (!targetDef) {
      return { ok: false, conflict: null, profile: getProfile(gid, cid, profileOpts) };
    }

    var conflict = findConflict(gid, cid, fnId, normalizedInput, profileOpts);
    var resolution = opts && opts.resolution ? String(opts.resolution) : '';

    if (conflict && !resolution) {
      return {
        ok: false,
        conflict: conflict,
        profile: getProfile(gid, cid, profileOpts)
      };
    }

    if (!gid) {
      return { ok: false, conflict: conflict || null, profile: getProfile(gid, cid, profileOpts) };
    }

    var prevProfile = getProfile(gid, cid, profileOpts);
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

    var updatedProfile = getProfile(gid, cid, profileOpts);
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
    return getProfile(gid, cid);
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

  function formatSingleInputLabel(binding) {
    if (!binding || binding === null) return '';
    if (binding.type === 'button' && typeof binding.index === 'number') {
      var friendly = BUTTON_LABELS[binding.index];
      return friendly ? ('Botão ' + binding.index + ' (' + friendly + ')') : ('Botão ' + binding.index);
    }
    if (binding.type === 'axis' && typeof binding.index === 'number') {
      var sign = binding.dir < 0 ? '−' : '+';
      return 'Eixo ' + binding.index + ' (' + sign + ')';
    }
    return '';
  }

  function formatInputLabel(binding) {
    if (!binding || binding === null) return 'Não mapeado';
    if (Array.isArray(binding)) {
      var parts = [];
      for (var i = 0; i < binding.length; i++) {
        var lbl = formatSingleInputLabel(binding[i]);
        if (lbl) parts.push(lbl);
      }
      return parts.length > 0 ? parts.join(' ou ') : 'Não mapeado';
    }
    return formatSingleInputLabel(binding) || 'Não mapeado';
  }

  function listSavedGamepadIds() {
    var store = readStore();
    return Object.keys(store).filter(function (k) {
      return store[k] && typeof store[k] === 'object' && store[k].consoles;
    });
  }

  window.ContinueGamepadProfiles = {
    STORAGE_KEY: STORAGE_KEY,
    GAME_PREFS_KEY: GAME_PREFS_KEY,
    EVENT_NAME: EVENT_NAME,
    MODE_EVENT_NAME: MODE_EVENT_NAME,
    PRESET_DEFS: PRESET_DEFS,
    CONSOLE_META: CONSOLE_META,
    CONSOLE_FUNCTIONS: CONSOLE_FUNCTIONS,
    normalizeConsoleId: normalizeConsoleId,
    getConsoleMeta: getConsoleMeta,
    getConsoleFunctions: getConsoleFunctions,
    getDefaultProfile: getDefaultProfile,
    getPresetBaseProfile: getPresetBaseProfile,
    detectActiveGameContext: detectActiveGameContext,
    recommendGameDefaults: recommendGameDefaults,
    getEffectiveGameConfig: getEffectiveGameConfig,
    setGamePlayerConfig: setGamePlayerConfig,
    resetGamePlayerConfig: resetGamePlayerConfig,
    hasManualOverride: hasManualOverride,
    getProfile: getProfile,
    findConflict: findConflict,
    setBinding: setBinding,
    clearBinding: clearBinding,
    resetConsoleProfile: resetConsoleProfile,
    formatInputLabel: formatInputLabel,
    listSavedGamepadIds: listSavedGamepadIds
  };
})();
