/**
 * Continue? Virtual Gamepad & Unified HUD / Drawer (Multi-Touch Real)
 * - Rastreamento independente por Touch.identifier (permite 2+ botões direitos simultâneos)
 * - Thumb-Rolling / Slide-Across inteligente nos clusters de face buttons
 * - D-Pad vetorial 8 direções + Stick Analógico suave (0..32767)
 * - HUD + Barra Lateral (Drawer) no canto superior esquerdo (zero colisão com ≡ do EmulatorJS)
 * - Fullscreen + Fallback pseudo-fullscreen para iOS Safari via postMessage
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'continue_vg_prefs_v1';
  var DEFAULT_PREFS = {
    size: 'normal',       // 'compact' | 'normal' | 'large'
    opacity: 0.82,        // 0.30 .. 0.95 (landscape)
    slideCombo: true,     // ativar botões vizinhos ao rolar o polegar
    haptics: true,        // navigator.vibrate(8)
    showTouch: false,     // desativado por padrão (ativado sob demanda pelo botão Controle Virtual)
    wakeLock: true,
    autoLandscapeFs: true,
    screenFit: 'auto',    // 'auto' | 'tv' | 'compact' | 'full'
    crispPixels: true,
    perfMode: 'auto',     // 'auto' | 'turbo' | 'quality'
    leftModeByConsole: {
      n64: 'analog',
      psx: 'dpad',
      psp: 'analog',
      dreamcast: 'analog'
    }
  };

  var SIZE_SCALE = {
    compact: 0.88,
    normal: 1.0,
    large: 1.14
  };

  var CONSOLE_VIDEO_PROFILES = {
    nes:       { w: 256, h: 240, dar: 256 / 240, is3d: false },
    snes:      { w: 256, h: 224, dar: 256 / 224, is3d: false },
    gb:        { w: 160, h: 144, dar: 160 / 144, is3d: false },
    gbc:       { w: 160, h: 144, dar: 160 / 144, is3d: false },
    gba:       { w: 240, h: 160, dar: 240 / 160, is3d: false },
    sega:      { w: 320, h: 224, dar: 320 / 224, is3d: false },
    neogeo:    { w: 320, h: 224, dar: 320 / 224, is3d: false },
    psx:       { w: 320, h: 240, dar: 4 / 3,     is3d: true },
    n64:       { w: 320, h: 240, dar: 4 / 3,     is3d: true },
    psp:       { w: 480, h: 272, dar: 16 / 9,    is3d: true },
    dreamcast: { w: 640, h: 480, dar: 4 / 3,     is3d: true }
  };

  var CONSOLE_ASPECT_RATIOS = {
    gba: 3 / 2,
    gb: 10 / 9,
    gbc: 10 / 9,
    snes: 4 / 3,
    nes: 4 / 3,
    sega: 4 / 3,
    psx: 4 / 3,
    n64: 4 / 3,
    neogeo: 4 / 3,
    dreamcast: 4 / 3,
    psp: 16 / 9
  };

  var CONSOLE_PROFILES = {
    snes: {
      brand: 'SUPER NINTENDO',
      accent: '#ff4757',
      shouldersLeft: [{ id: 10, label: 'L' }],
      shouldersRight: [{ id: 11, label: 'R' }],
      leftType: 'dpad',
      system: [
        { id: 2, label: 'SELECT' },
        { id: 3, label: 'START' }
      ],
      cluster: {
        type: 'diamond',
        buttons: [
          { id: 9, label: 'X', cls: 'pos-n cvg-c-blue' },
          { id: 1, label: 'Y', cls: 'pos-w cvg-c-green' },
          { id: 8, label: 'A', cls: 'pos-e cvg-c-red' },
          { id: 0, label: 'B', cls: 'pos-s cvg-c-yellow' }
        ]
      }
    },
    n64: {
      brand: 'NINTENDO 64',
      accent: '#00e5ff',
      shouldersLeft: [
        { id: 10, label: 'L' },
        { id: 12, label: 'Z', extraCls: 'is-z' }
      ],
      shouldersRight: [{ id: 11, label: 'R' }],
      leftType: 'switchable',
      defaultLeft: 'analog',
      system: [{ id: 3, label: 'START' }],
      cluster: {
        type: 'n64',
        buttons: [
          { id: 23, label: '▲', cls: 'cvg-btn-c pos-cu', analogDir: true },
          { id: 22, label: '▼', cls: 'cvg-btn-c pos-cd', analogDir: true },
          { id: 21, label: '◀', cls: 'cvg-btn-c pos-cl', analogDir: true },
          { id: 20, label: '▶', cls: 'cvg-btn-c pos-cr', analogDir: true },
          { id: 1, label: 'B', cls: 'cvg-btn-b cvg-c-green' },
          { id: 0, label: 'A', cls: 'cvg-btn-a cvg-c-blue' }
        ]
      }
    },
    psx: {
      brand: 'PLAYSTATION',
      accent: '#3b82f6',
      shouldersLeft: [
        { id: 12, label: 'L2' },
        { id: 10, label: 'L1' }
      ],
      shouldersRight: [
        { id: 11, label: 'R1' },
        { id: 13, label: 'R2' }
      ],
      leftType: 'switchable',
      defaultLeft: 'dpad',
      system: [
        { id: 2, label: 'SELECT' },
        { id: 3, label: 'START' }
      ],
      cluster: {
        type: 'diamond',
        buttons: [
          { id: 9, label: '△', cls: 'pos-n cvg-sym-tri' },
          { id: 1, label: '□', cls: 'pos-w cvg-sym-squ' },
          { id: 8, label: '○', cls: 'pos-e cvg-sym-cir' },
          { id: 0, label: '✕', cls: 'pos-s cvg-sym-cro' }
        ]
      }
    },
    psp: {
      brand: 'PLAYSTATION PORTABLE',
      accent: '#00e5ff',
      shouldersLeft: [{ id: 10, label: 'L' }],
      shouldersRight: [{ id: 11, label: 'R' }],
      leftType: 'switchable',
      defaultLeft: 'analog',
      system: [
        { id: 2, label: 'SELECT' },
        { id: 3, label: 'START' }
      ],
      cluster: {
        type: 'diamond',
        buttons: [
          { id: 9, label: '△', cls: 'pos-n cvg-sym-tri' },
          { id: 1, label: '□', cls: 'pos-w cvg-sym-squ' },
          { id: 8, label: '○', cls: 'pos-e cvg-sym-cir' },
          { id: 0, label: '✕', cls: 'pos-s cvg-sym-cro' }
        ]
      }
    },
    neogeo: {
      brand: 'NEO GEO ARCADE',
      accent: '#f59e0b',
      shouldersLeft: [],
      shouldersRight: [],
      leftType: 'dpad',
      system: [
        { id: 2, label: 'COIN' },
        { id: 3, label: 'START' }
      ],
      cluster: {
        type: 'neogeo',
        buttons: [
          { id: 0, label: 'A', cls: 'pos-a cvg-c-red' },
          { id: 8, label: 'B', cls: 'pos-b cvg-c-yellow' },
          { id: 9, label: 'C', cls: 'pos-c cvg-c-green' },
          { id: 1, label: 'D', cls: 'pos-d cvg-c-blue' }
        ]
      }
    },
    sega: {
      brand: 'MEGA DRIVE',
      accent: '#38bdf8',
      shouldersLeft: [],
      shouldersRight: [],
      leftType: 'dpad',
      system: [
        { id: 2, label: 'MODE' },
        { id: 3, label: 'START' }
      ],
      cluster: {
        type: 'sega6',
        buttons: [
          { id: 10, label: 'X', cls: 'cvg-btn-top pos-x' },
          { id: 9, label: 'Y', cls: 'cvg-btn-top pos-y' },
          { id: 11, label: 'Z', cls: 'cvg-btn-top pos-z' },
          { id: 1, label: 'A', cls: 'cvg-btn-bot pos-a cvg-c-red' },
          { id: 0, label: 'B', cls: 'cvg-btn-bot pos-b cvg-c-yellow' },
          { id: 8, label: 'C', cls: 'cvg-btn-bot pos-c cvg-c-blue' }
        ]
      }
    },
    gb: {
      brand: 'GAME BOY',
      accent: '#84cc16',
      shouldersLeft: [],
      shouldersRight: [],
      leftType: 'dpad',
      system: [
        { id: 2, label: 'SELECT' },
        { id: 3, label: 'START' }
      ],
      cluster: {
        type: 'duo',
        buttons: [
          { id: 0, label: 'B', cls: 'pos-b cvg-c-magenta' },
          { id: 8, label: 'A', cls: 'pos-a cvg-c-magenta' }
        ]
      }
    },
    gbc: {
      brand: 'GAME BOY COLOR',
      accent: '#a855f7',
      shouldersLeft: [],
      shouldersRight: [],
      leftType: 'dpad',
      system: [
        { id: 2, label: 'SELECT' },
        { id: 3, label: 'START' }
      ],
      cluster: {
        type: 'duo',
        buttons: [
          { id: 0, label: 'B', cls: 'pos-b cvg-c-magenta' },
          { id: 8, label: 'A', cls: 'pos-a cvg-c-magenta' }
        ]
      }
    },
    gba: {
      brand: 'GAME BOY ADVANCE',
      accent: '#6366f1',
      shouldersLeft: [{ id: 10, label: 'L' }],
      shouldersRight: [{ id: 11, label: 'R' }],
      leftType: 'dpad',
      system: [
        { id: 2, label: 'SELECT' },
        { id: 3, label: 'START' }
      ],
      cluster: {
        type: 'duo',
        buttons: [
          { id: 0, label: 'B', cls: 'pos-b cvg-c-blue' },
          { id: 8, label: 'A', cls: 'pos-a cvg-c-blue' }
        ]
      }
    },
    dreamcast: {
      brand: 'SEGA DREAMCAST',
      accent: '#ff6b00',
      shouldersLeft: [{ id: 12, label: 'L' }],
      shouldersRight: [{ id: 13, label: 'R' }],
      leftType: 'switchable',
      defaultLeft: 'analog',
      system: [
        { id: 3, label: 'START' }
      ],
      cluster: {
        type: 'diamond',
        buttons: [
          { id: 9, label: 'Y', cls: 'pos-n cvg-c-green' },
          { id: 1, label: 'X', cls: 'pos-w cvg-c-yellow' },
          { id: 8, label: 'B', cls: 'pos-e cvg-c-blue' },
          { id: 0, label: 'A', cls: 'pos-s cvg-c-red' }
        ]
      }
    },
    nes: {
      brand: 'NINTENDO 8-BIT',
      accent: '#ef4444',
      shouldersLeft: [],
      shouldersRight: [],
      leftType: 'dpad',
      system: [
        { id: 2, label: 'SELECT' },
        { id: 3, label: 'START' }
      ],
      cluster: {
        type: 'duo',
        buttons: [
          { id: 0, label: 'B', cls: 'pos-b cvg-c-red' },
          { id: 8, label: 'A', cls: 'pos-a cvg-c-red' }
        ]
      }
    }
  };

  function isTouchDevice() {
    try {
      return (
        (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
        navigator.maxTouchPoints > 0 ||
        'ontouchstart' in window
      );
    } catch (_) {
      return false;
    }
  }

  function isSmartTVOrWeakDevice() {
    try {
      var ua = navigator.userAgent || '';
      if (/Tizen|Web0S|WebOS|SmartTV|SMART-TV|BRAVIA|AppleTV|FireTV|AFT|Android TV|GoogleTV|HbbTV|NetCast|Viera|CrKey/i.test(ua)) {
        return true;
      }
      var cores = navigator.hardwareConcurrency || 0;
      var mem = navigator.deviceMemory || 0;
      if ((cores > 0 && cores <= 4) || (mem > 0 && mem <= 4)) {
        return true;
      }
    } catch (_) {}
    return false;
  }

  function getPerfProfile() {
    var prefs = loadPrefs();
    var prefMode = prefs.perfMode || 'auto';
    var isTV = isSmartTVOrWeakDevice();
    var mode = prefMode === 'auto' ? (isTV ? 'turbo' : 'quality') : prefMode;
    return {
      prefMode: prefMode,
      mode: mode,
      isTV: isTV,
      threadsSafe: typeof SharedArrayBuffer !== 'undefined' && window.crossOriginIsolated === true
    };
  }

  function loadPrefs() {
    var base = JSON.parse(JSON.stringify(DEFAULT_PREFS));
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          Object.assign(base, parsed);
          base.leftModeByConsole = Object.assign({}, DEFAULT_PREFS.leftModeByConsole, parsed.leftModeByConsole || {});
        }
      }
      // Sincroniza preferencia antiga do gamepad-mapper se nunca escolheu aqui
      if (!raw && window.ContinueControls && typeof window.ContinueControls.getTouchSettings === 'function') {
        var legacy = window.ContinueControls.getTouchSettings();
        if (legacy && legacy.size === 'large') base.size = 'large';
        else if (legacy && legacy.size === 'normal') base.size = 'normal';
      }
    } catch (_) {}
    return base;
  }

  function savePrefs(prefs) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch (_) {}
  }

  function vibrateTap(prefs) {
    if (!prefs.haptics) return;
    try {
      if (navigator.vibrate) navigator.vibrate(8);
    } catch (_) {}
  }

  // =========================================================================
  // Motor de Input Multi-Touch com Contagem de Referência (InputManager)
  // =========================================================================
  function createInputManager() {
    var digitalSources = new Map(); // sourceKey -> Set<ejsId>
    var analogSources = new Map();  // sourceKey -> { 16: v, 17: v, 18: v, 19: v }
    var activeDigitalIds = new Set();
    var analogDirIds = new Set([20, 21, 22, 23]);
    var currentAnalogValues = { 16: 0, 17: 0, 18: 0, 19: 0 };
    var btnElementsById = new Map(); // ejsId -> HTMLElement[]

    function getGameManager() {
      var emu = window.EJS_emulator;
      return emu && emu.gameManager ? emu.gameManager : null;
    }

    function sendSim(id, value) {
      if (window.ContinueGamepadRuntime && typeof window.ContinueGamepadRuntime.sendSourceInput === 'function') {
        window.ContinueGamepadRuntime.sendSourceInput(0, 'vg', id, value);
        return;
      }
      var gm = getGameManager();
      if (gm && typeof gm.simulateInput === 'function') {
        try {
          gm.simulateInput(0, id, value);
        } catch (_) {}
      }
    }

    function registerButtonEl(id, el) {
      if (!btnElementsById.has(id)) btnElementsById.set(id, []);
      btnElementsById.get(id).push(el);
    }

    function syncVisuals() {
      btnElementsById.forEach(function (els, id) {
        var pressed = activeDigitalIds.has(id);
        for (var i = 0; i < els.length; i++) {
          els[i].classList.toggle('is-pressed', pressed);
        }
      });
    }

    function recomputeDigital() {
      var next = new Set();
      digitalSources.forEach(function (set) {
        set.forEach(function (id) {
          next.add(id);
        });
      });

      // Solta os que saíram
      activeDigitalIds.forEach(function (id) {
        if (!next.has(id)) {
          sendSim(id, 0);
        }
      });

      // Pressiona os novos
      var newlyPressed = false;
      next.forEach(function (id) {
        if (!activeDigitalIds.has(id)) {
          newlyPressed = true;
          sendSim(id, analogDirIds.has(id) ? 32767 : 1);
        }
      });

      activeDigitalIds = next;
      syncVisuals();
      return newlyPressed;
    }

    function recomputeAnalog() {
      var next = { 16: 0, 17: 0, 18: 0, 19: 0 };
      analogSources.forEach(function (vals) {
        for (var k = 16; k <= 19; k++) {
          if (vals[k] > next[k]) next[k] = vals[k];
        }
      });
      for (var axis = 16; axis <= 19; axis++) {
        if (next[axis] !== currentAnalogValues[axis]) {
          currentAnalogValues[axis] = next[axis];
          sendSim(axis, next[axis]);
        }
      }
    }

    function setSourceButtons(sourceKey, idsArray) {
      if (!idsArray || idsArray.length === 0) {
        digitalSources.delete(sourceKey);
      } else {
        digitalSources.set(sourceKey, new Set(idsArray));
      }
      return recomputeDigital();
    }

    function setAnalogSource(sourceKey, axesObj) {
      if (!axesObj) {
        analogSources.delete(sourceKey);
      } else {
        analogSources.set(sourceKey, axesObj);
      }
      recomputeAnalog();
    }

    function releaseAll() {
      digitalSources.clear();
      analogSources.clear();
      recomputeDigital();
      recomputeAnalog();
    }

    return {
      registerButtonEl: registerButtonEl,
      setSourceButtons: setSourceButtons,
      setAnalogSource: setAnalogSource,
      releaseAll: releaseAll,
      getActiveDigitalIds: function () { return new Set(activeDigitalIds); },
      getAnalogValues: function () { return Object.assign({}, currentAnalogValues); }
    };
  }

  // =========================================================================
  // Configuração oficial da barra nativa do EmulatorJS (window.EJS_Buttons)
  // - Oculta itens duplicados da fileira superior e itens substituídos pelo painel de SAVE
  // - Mantém apenas utilidades exclusivas do core sem duplicação
  // =========================================================================
  var EJS_BUTTONS_CONFIG = {
    // Mantidos (itens úteis e sem duplicação na fileira superior)
    playPause: true,
    restart: true,
    mute: true,
    volume: true,
    screenshot: true,
    cheat: true,
    settings: true,
    // Ocultados (duplicam a fileira superior ou substituídos pelo painel de SAVE)
    fullscreen: false,
    gamepad: false,
    exitEmulation: false,
    saveState: false,
    loadState: false,
    quickSave: false,
    quickLoad: false,
    saveSavFiles: false,
    loadSavFiles: false,
    cacheManager: false,
    screenRecord: false,
    netplay: false
  };

  // =========================================================================
  // Instância Principal
  // =========================================================================
  var instance = null;

  function prepareEJS() {
    // Suprime sempre o gamepad virtual nativo do EmulatorJS para evitar sobreposição/poluição
    window.EJS_VirtualGamepadSettings = [];
    // Configura a barra nativa do EmulatorJS pela API oficial (sem gambiarra de CSS)
    window.EJS_Buttons = Object.assign({}, EJS_BUTTONS_CONFIG);
  }

  var activeStageObserver = null;

  function init(options) {
    options = options || {};
    var consoleId = String(options.console || 'snes').toLowerCase();
    var profile = CONSOLE_PROFILES[consoleId] || CONSOLE_PROFILES.snes;
    var videoProfile = CONSOLE_VIDEO_PROFILES[consoleId] || CONSOLE_VIDEO_PROFILES.snes;
    var gameTitle = options.title || document.title || profile.brand;
    var extraActions = Array.isArray(options.extraActions) ? options.extraActions : [];

    if (activeStageObserver) {
      try { activeStageObserver.disconnect(); } catch (_) {}
      activeStageObserver = null;
    }

    var prefs = loadPrefs();
    var input = createInputManager();
    var deckEnabled = prefs.showTouch === true;
    var turboActive = false; // Nunca persiste entre jogos/sessoes (comeca sempre em 1x)
    var parentPseudoFs = false;
    var wakeLockSentinel = null;

    // Suprime sempre o gamepad virtual nativo do EmulatorJS; o ContinueVirtualGamepad controla 100% da visibilidade
    window.EJS_VirtualGamepadSettings = [];

    // Garante container #player-shell e #player-stage
    var shell = document.getElementById('player-shell');
    var stage = document.getElementById('player-stage');
    if (!shell) {
      shell = document.createElement('div');
      shell.id = 'player-shell';
      stage = document.createElement('div');
      stage.id = 'player-stage';
      var gameEl = document.getElementById('game');
      var noticeEl = document.getElementById('notice');
      document.body.prepend(shell);
      shell.appendChild(stage);
      if (gameEl) stage.appendChild(gameEl);
      if (noticeEl) stage.appendChild(noticeEl);
    }

    // Remove instância anterior se init for chamado novamente
    ['cvg-hud', 'cvg-drawer-backdrop', 'cvg-drawer', 'cvg-deck'].forEach(function (id) {
      var old = document.getElementById(id);
      if (old) old.remove();
    });

    // Cria Deck
    var deck = document.createElement('div');
    deck.id = 'cvg-deck';
    deck.className = 'cvg-deck';
    deck.setAttribute('data-console', consoleId);
    deck.style.setProperty('--cvg-accent', profile.accent);
    shell.appendChild(deck);

    // Cria Backdrop + Drawer Lateral
    var backdrop = document.createElement('div');
    backdrop.id = 'cvg-drawer-backdrop';
    backdrop.className = 'cvg-drawer-backdrop';
    shell.appendChild(backdrop);

    var drawer = document.createElement('aside');
    drawer.id = 'cvg-drawer';
    drawer.className = 'cvg-drawer';
    drawer.setAttribute('aria-label', 'Configurações de Controle e Tela');
    drawer.style.setProperty('--cvg-accent', profile.accent);

    var extraHtml = '';
    if (extraActions.length > 0) {
      extraHtml =
        '<div class="cvg-drawer-section">' +
          '<div class="cvg-drawer-section-title">Opções do Console</div>' +
          '<div id="cvg-extra-actions" style="display:flex;flex-direction:column;gap:8px;"></div>' +
        '</div>';
    }

    var leftSwitchHtml = '';
    if (profile.leftType === 'switchable') {
      leftSwitchHtml =
        '<div class="cvg-row">' +
          '<span>Controle Esquerdo<small>Alterne entre Stick e Setas</small></span>' +
          '<div class="cvg-seg" id="cvg-seg-leftmode">' +
            '<button type="button" data-val="analog">Stick</button>' +
            '<button type="button" data-val="dpad">D-Pad</button>' +
          '</div>' +
        '</div>';
    }

    drawer.innerHTML =
      '<div class="cvg-drawer-head">' +
        '<div class="cvg-drawer-title">' +
          '<span class="cvg-drawer-badge">' + escapeHtml(profile.brand) + '</span>' +
          '<span class="cvg-drawer-gamename">' + escapeHtml(gameTitle) + '</span>' +
        '</div>' +
        '<button type="button" class="cvg-drawer-close" id="cvg-close-drawer" aria-label="Fechar barra lateral">✕</button>' +
      '</div>' +

      '<button type="button" class="cvg-drawer-fs-btn" id="cvg-drawer-fs">⛶ Entrar em Tela Cheia</button>' +

      '<div class="cvg-drawer-section">' +
        '<div class="cvg-drawer-section-title">Controle na Tela (Multi-Touch)</div>' +
        '<label class="cvg-row">' +
          '<span>Mostrar controle virtual<small>Desative se usar controle Bluetooth</small></span>' +
          '<span class="cvg-switch"><input type="checkbox" id="cvg-opt-show"><span class="cvg-switch-track"></span></span>' +
        '</label>' +
        leftSwitchHtml +
        '<div class="cvg-row">' +
          '<span>Tamanho dos botões</span>' +
          '<div class="cvg-seg" id="cvg-seg-size">' +
            '<button type="button" data-val="compact">P</button>' +
            '<button type="button" data-val="normal">M</button>' +
            '<button type="button" data-val="large">G</button>' +
          '</div>' +
        '</div>' +
        '<label class="cvg-row">' +
          '<span>Slide com 1 polegar<small>Aperta 2 botões ao deslizar entre eles</small></span>' +
          '<span class="cvg-switch"><input type="checkbox" id="cvg-opt-slide"><span class="cvg-switch-track"></span></span>' +
        '</label>' +
        '<div class="cvg-row" style="flex-direction:column;align-items:stretch;gap:6px;">' +
          '<div style="display:flex;justify-content:space-between;"><span>Opacidade (celular deitado)</span><span id="cvg-opacity-val">82%</span></div>' +
          '<input type="range" class="cvg-range" id="cvg-opt-opacity" min="30" max="95" step="1">' +
        '</div>' +
        '<label class="cvg-row">' +
          '<span>Vibração ao tocar</span>' +
          '<span class="cvg-switch"><input type="checkbox" id="cvg-opt-haptics"><span class="cvg-switch-track"></span></span>' +
        '</label>' +
      '</div>' +

      '<div class="cvg-drawer-section">' +
        '<div class="cvg-drawer-section-title">Tela &amp; Desempenho (TV / PC)</div>' +
        '<div class="cvg-row" style="flex-direction:column;align-items:stretch;gap:8px;">' +
          '<span>Perfil de Desempenho<small>Turbo reduz peso da GPU/CPU em TVs e celulares</small></span>' +
          '<div class="cvg-seg" id="cvg-seg-perf" style="width:100%;justify-content:space-between;">' +
            '<button type="button" data-val="auto" style="flex:1">Auto</button>' +
            '<button type="button" data-val="turbo" style="flex:1">Turbo (TV)</button>' +
            '<button type="button" data-val="quality" style="flex:1">Qualidade</button>' +
          '</div>' +
        '</div>' +
        '<div class="cvg-row" style="flex-direction:column;align-items:stretch;gap:8px;">' +
          '<span>Enquadramento (TV / PC)<small>Evita corte na TV e melhora o FPS</small></span>' +
          '<div class="cvg-seg" id="cvg-seg-fit" style="width:100%;justify-content:space-between;">' +
            '<button type="button" data-val="auto" style="flex:1">Auto</button>' +
            '<button type="button" data-val="tv" style="flex:1">TV 84%</button>' +
            '<button type="button" data-val="compact" style="flex:1">72%</button>' +
            '<button type="button" data-val="full" style="flex:1">100%</button>' +
          '</div>' +
        '</div>' +
        '<label class="cvg-row"' + (videoProfile.is3d ? ' style="opacity:0.55;"' : '') + '>' +
          '<span>Pixel Nítido (Mais FPS)<small>' + (videoProfile.is3d ? 'Para consoles 2D (suavização ativa em 3D)' : 'Visual retrô nítido e mais leve na TV') + '</small></span>' +
          '<span class="cvg-switch"><input type="checkbox" id="cvg-opt-crisp"' + (videoProfile.is3d ? ' disabled' : '') + '><span class="cvg-switch-track"></span></span>' +
        '</label>' +
        '<label class="cvg-row">' +
          '<span>Girar para horizontal<small>Tenta travar em paisagem na tela cheia</small></span>' +
          '<span class="cvg-switch"><input type="checkbox" id="cvg-opt-autoland"><span class="cvg-switch-track"></span></span>' +
        '</label>' +
        '<label class="cvg-row">' +
          '<span>Manter tela acesa</span>' +
          '<span class="cvg-switch"><input type="checkbox" id="cvg-opt-wakelock"><span class="cvg-switch-track"></span></span>' +
        '</label>' +
        '<button type="button" class="cvg-extra-btn" id="cvg-direct-mode-btn"></button>' +
      '</div>' +

      extraHtml;

    shell.appendChild(drawer);

    if (extraActions.length > 0) {
      var extraContainer = document.getElementById('cvg-extra-actions');
      extraActions.forEach(function (act) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'cvg-extra-btn';
        if (act.id) b.id = act.id;
        b.textContent = typeof act.getLabel === 'function' ? act.getLabel() : act.label;
        b.addEventListener('click', function () {
          if (typeof act.onClick === 'function') act.onClick(b);
          if (typeof act.getLabel === 'function') b.textContent = act.getLabel();
        });
        extraContainer.appendChild(b);
      });
    }

    function escapeHtml(s) {
      return String(s || '').replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    }

    // =========================================================================
    // Construção do Deck Visual
    // =========================================================================
    function createButtonElement(btnCfg, extraClass) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cvg-btn ' + (extraClass || '') + ' ' + (btnCfg.cls || '') + ' ' + (btnCfg.extraCls || '');
      btn.setAttribute('data-ejs-id', String(btnCfg.id));
      btn.setAttribute('aria-label', btnCfg.label);
      var span = document.createElement('span');
      span.textContent = btnCfg.label;
      btn.appendChild(span);
      input.registerButtonEl(btnCfg.id, btn);
      return btn;
    }

    function getLeftMode() {
      if (profile.leftType !== 'switchable') return profile.leftType;
      return (prefs.leftModeByConsole && prefs.leftModeByConsole[consoleId]) || profile.defaultLeft || 'dpad';
    }

    // Controle de toque por ID
    var touchHandlers = new Map(); // touchId -> { move(touch), end(touch) }
    var mouseHandler = null;

    function bindSingleButton(btn, ejsId) {
      var activeTouchIds = new Set();

      function sync(sourcePrefix, touchId, isDown) {
        var key = sourcePrefix + ':' + touchId;
        var newly = input.setSourceButtons(key, isDown ? [ejsId] : []);
        if (newly) vibrateTap(prefs);
      }

      btn.addEventListener('touchstart', function (e) {
        e.preventDefault();
        e.stopPropagation();
        for (var i = 0; i < e.changedTouches.length; i++) {
          var t = e.changedTouches[i];
          activeTouchIds.add(t.identifier);
          sync('btn-' + ejsId, t.identifier, true);
          (function (tid) {
            touchHandlers.set(tid, {
              move: function () {},
              end: function () {
                activeTouchIds.delete(tid);
                sync('btn-' + ejsId, tid, false);
              }
            });
          })(t.identifier);
        }
      }, { passive: false });

      btn.addEventListener('mousedown', function (e) {
        if (e.button !== 0) return;
        e.preventDefault();
        sync('mouse-btn-' + ejsId, 'm', true);
        mouseHandler = {
          move: function () {},
          end: function () { sync('mouse-btn-' + ejsId, 'm', false); }
        };
      });
    }

    function bindDPad(dpadEl) {
      var armUp = dpadEl.querySelector('.cvg-dpad-arm.up');
      var armDown = dpadEl.querySelector('.cvg-dpad-arm.down');
      var armLeft = dpadEl.querySelector('.cvg-dpad-arm.left');
      var armRight = dpadEl.querySelector('.cvg-dpad-arm.right');

      function updateVisualArms() {
        var active = input.getActiveDigitalIds();
        if (armUp) armUp.classList.toggle('active', active.has(4));
        if (armDown) armDown.classList.toggle('active', active.has(5));
        if (armLeft) armLeft.classList.toggle('active', active.has(6));
        if (armRight) armRight.classList.toggle('active', active.has(7));
      }

      function evalDPad(clientX, clientY) {
        var rect = dpadEl.getBoundingClientRect();
        var cx = rect.left + rect.width / 2;
        var cy = rect.top + rect.height / 2;
        var dx = clientX - cx;
        var dy = clientY - cy;
        var r = Math.min(rect.width, rect.height) / 2;
        var dist = Math.hypot(dx, dy);
        if (dist < r * 0.18) return [];

        var angle = Math.atan2(dy, dx) * (180 / Math.PI); // -180..180, 0=right
        var sector = Math.round(angle / 45);
        if (sector < 0) sector += 8; // 0=R, 1=DR, 2=D, 3=DL, 4=L, 5=UL, 6=U, 7=UR

        var ids = [];
        if (sector === 0 || sector === 1 || sector === 7) ids.push(7); // RIGHT
        if (sector === 1 || sector === 2 || sector === 3) ids.push(5); // DOWN
        if (sector === 3 || sector === 4 || sector === 5) ids.push(6); // LEFT
        if (sector === 5 || sector === 6 || sector === 7) ids.push(4); // UP
        return ids;
      }

      dpadEl.addEventListener('touchstart', function (e) {
        e.preventDefault();
        e.stopPropagation();
        for (var i = 0; i < e.changedTouches.length; i++) {
          var t = e.changedTouches[i];
          var key = 'dpad:' + t.identifier;
          if (input.setSourceButtons(key, evalDPad(t.clientX, t.clientY))) vibrateTap(prefs);
          updateVisualArms();
          (function (tid, k) {
            touchHandlers.set(tid, {
              move: function (mt) {
                input.setSourceButtons(k, evalDPad(mt.clientX, mt.clientY));
                updateVisualArms();
              },
              end: function () {
                input.setSourceButtons(k, []);
                updateVisualArms();
              }
            });
          })(t.identifier, key);
        }
      }, { passive: false });

      dpadEl.addEventListener('mousedown', function (e) {
        if (e.button !== 0) return;
        e.preventDefault();
        var key = 'dpad:mouse';
        input.setSourceButtons(key, evalDPad(e.clientX, e.clientY));
        updateVisualArms();
        mouseHandler = {
          move: function (me) {
            input.setSourceButtons(key, evalDPad(me.clientX, me.clientY));
            updateVisualArms();
          },
          end: function () {
            input.setSourceButtons(key, []);
            updateVisualArms();
          }
        };
      });
    }

    function bindAnalogStick(stickEl, knobEl) {
      function evalStick(clientX, clientY) {
        var rect = stickEl.getBoundingClientRect();
        var cx = rect.left + rect.width / 2;
        var cy = rect.top + rect.height / 2;
        var maxR = Math.min(rect.width, rect.height) * 0.34;
        var dx = clientX - cx;
        var dy = clientY - cy;
        var dist = Math.hypot(dx, dy);

        var clampedX = dx;
        var clampedY = dy;
        if (dist > maxR && dist > 0) {
          clampedX = (dx / dist) * maxR;
          clampedY = (dy / dist) * maxR;
        }
        knobEl.style.transform = 'translate3d(' + clampedX.toFixed(1) + 'px, ' + clampedY.toFixed(1) + 'px, 0)';

        var normX = maxR > 0 ? clampedX / maxR : 0;
        var normY = maxR > 0 ? clampedY / maxR : 0;
        var mag = Math.hypot(normX, normY);
        var dead = 0.12;
        if (mag < dead) {
          return { 16: 0, 17: 0, 18: 0, 19: 0 };
        }
        var scaled = Math.min(1, (mag - dead) / (1 - dead)) / mag;
        var sx = normX * scaled;
        var sy = normY * scaled;
        return {
          16: sx > 0 ? Math.round(sx * 32767) : 0,  // RIGHT
          17: sx < 0 ? Math.round(-sx * 32767) : 0, // LEFT
          18: sy > 0 ? Math.round(sy * 32767) : 0,  // DOWN
          19: sy < 0 ? Math.round(-sy * 32767) : 0  // UP
        };
      }

      function resetStick(key) {
        stickEl.classList.remove('is-active');
        knobEl.style.transform = 'translate3d(0px, 0px, 0)';
        input.setAnalogSource(key, null);
      }

      stickEl.addEventListener('touchstart', function (e) {
        e.preventDefault();
        e.stopPropagation();
        stickEl.classList.add('is-active');
        vibrateTap(prefs);
        for (var i = 0; i < e.changedTouches.length; i++) {
          var t = e.changedTouches[i];
          var key = 'stick:' + t.identifier;
          input.setAnalogSource(key, evalStick(t.clientX, t.clientY));
          (function (tid, k) {
            touchHandlers.set(tid, {
              move: function (mt) { input.setAnalogSource(k, evalStick(mt.clientX, mt.clientY)); },
              end: function () { resetStick(k); }
            });
          })(t.identifier, key);
        }
      }, { passive: false });

      stickEl.addEventListener('mousedown', function (e) {
        if (e.button !== 0) return;
        e.preventDefault();
        stickEl.classList.add('is-active');
        var key = 'stick:mouse';
        input.setAnalogSource(key, evalStick(e.clientX, e.clientY));
        mouseHandler = {
          move: function (me) { input.setAnalogSource(key, evalStick(me.clientX, me.clientY)); },
          end: function () { resetStick(key); }
        };
      });
    }

    function bindFaceCluster(clusterEl, buttonsCfg) {
      function measureButtons() {
        var items = [];
        var children = clusterEl.querySelectorAll('[data-ejs-id]');
        for (var i = 0; i < children.length; i++) {
          var el = children[i];
          var rect = el.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) continue;
          items.push({
            id: Number(el.getAttribute('data-ejs-id')),
            cx: rect.left + rect.width / 2,
            cy: rect.top + rect.height / 2,
            r: Math.max(rect.width, rect.height) / 2
          });
        }
        return items;
      }

      function resolveClusterHits(clientX, clientY) {
        var items = measureButtons();
        if (items.length === 0) return [];

        // Calcula distância ao centro de cada botão
        var scored = items.map(function (it) {
          var d = Math.hypot(clientX - it.cx, clientY - it.cy);
          return { item: it, d: d, norm: d / it.r };
        });
        scored.sort(function (a, b) { return a.norm - b.norm; });

        var hits = [];
        for (var i = 0; i < scored.length; i++) {
          if (scored[i].norm <= 1.06) {
            hits.push(scored[i].item.id);
          }
        }

        // Slide / Ponte entre dois botões adjacentes com 1 polegar
        if (prefs.slideCombo && scored.length >= 2 && hits.length < 2) {
          var a = scored[0];
          var b = scored[1];
          var centerDist = Math.hypot(a.item.cx - b.item.cx, a.item.cy - b.item.cy);
          var maxNeighborDist = (a.item.r + b.item.r) * 1.65;

          if (centerDist > 0 && centerDist <= maxNeighborDist) {
            // Verifica se o toque está na zona de ponte entre A e B
            var vx = b.item.cx - a.item.cx;
            var vy = b.item.cy - a.item.cy;
            var len2 = vx * vx + vy * vy;
            var tProj = ((clientX - a.item.cx) * vx + (clientY - a.item.cy) * vy) / len2;
            var px = a.item.cx + Math.max(0, Math.min(1, tProj)) * vx;
            var py = a.item.cy + Math.max(0, Math.min(1, tProj)) * vy;
            var perpDist = Math.hypot(clientX - px, clientY - py);
            var minR = Math.min(a.item.r, b.item.r);

            var inBridge = tProj >= 0.22 && tProj <= 0.78 && perpDist <= minR * 0.95;
            var straddlingEdge = a.norm <= 1.15 && b.norm <= 1.24;

            if (inBridge || straddlingEdge) {
              if (hits.indexOf(a.item.id) === -1) hits.push(a.item.id);
              if (hits.indexOf(b.item.id) === -1) hits.push(b.item.id);
            }
          }
        }

        return hits;
      }

      clusterEl.addEventListener('touchstart', function (e) {
        e.preventDefault();
        e.stopPropagation();
        for (var i = 0; i < e.changedTouches.length; i++) {
          var t = e.changedTouches[i];
          var key = 'cluster:' + t.identifier;
          var hits = resolveClusterHits(t.clientX, t.clientY);
          if (input.setSourceButtons(key, hits)) vibrateTap(prefs);
          (function (tid, k) {
            touchHandlers.set(tid, {
              move: function (mt) {
                var moveHits = resolveClusterHits(mt.clientX, mt.clientY);
                if (input.setSourceButtons(k, moveHits)) vibrateTap(prefs);
              },
              end: function () {
                input.setSourceButtons(k, []);
              }
            });
          })(t.identifier, key);
        }
      }, { passive: false });

      clusterEl.addEventListener('mousedown', function (e) {
        if (e.button !== 0) return;
        e.preventDefault();
        var key = 'cluster:mouse';
        input.setSourceButtons(key, resolveClusterHits(e.clientX, e.clientY));
        mouseHandler = {
          move: function (me) { input.setSourceButtons(key, resolveClusterHits(me.clientX, me.clientY)); },
          end: function () { input.setSourceButtons(key, []); }
        };
      });
    }

    // Listeners globais de movimento/soltura de toque para garantir zero botão preso mesmo arrastando fora da área
    function onGlobalTouchMove(e) {
      var handled = false;
      for (var i = 0; i < e.changedTouches.length; i++) {
        var t = e.changedTouches[i];
        var h = touchHandlers.get(t.identifier);
        if (h) {
          handled = true;
          h.move(t);
        }
      }
      if (handled) e.preventDefault();
    }

    function onGlobalTouchEnd(e) {
      var handled = false;
      for (var i = 0; i < e.changedTouches.length; i++) {
        var t = e.changedTouches[i];
        var h = touchHandlers.get(t.identifier);
        if (h) {
          handled = true;
          h.end(t);
          touchHandlers.delete(t.identifier);
        }
      }
      if (handled) e.preventDefault();
    }

    function onGlobalMouseMove(e) {
      if (mouseHandler) mouseHandler.move(e);
    }

    function onGlobalMouseUp(e) {
      if (mouseHandler) {
        mouseHandler.end(e);
        mouseHandler = null;
      }
    }

    document.addEventListener('touchmove', onGlobalTouchMove, { passive: false });
    document.addEventListener('touchend', onGlobalTouchEnd, { passive: false });
    document.addEventListener('touchcancel', onGlobalTouchEnd, { passive: false });
    document.addEventListener('mousemove', onGlobalMouseMove);
    document.addEventListener('mouseup', onGlobalMouseUp);

    function syncTurboBtn() {
      var btn = document.getElementById('cvg-turbo-btn');
      if (!btn) return;
      btn.classList.toggle('is-active', !!turboActive);
      btn.setAttribute('aria-pressed', turboActive ? 'true' : 'false');
    }

    function setTurbo(active) {
      var next = !!active;
      var emu = window.EJS_emulator;
      var gm = emu && emu.gameManager;
      if (gm && typeof gm.toggleFastForward === 'function') {
        try {
          if (next && typeof gm.setFastForwardRatio === 'function') {
            gm.setFastForwardRatio(3.0);
          }
          gm.toggleFastForward(next ? 1 : 0);
          emu.isFastForward = next;
          turboActive = next;
        } catch (_) {
          turboActive = false;
        }
      } else {
        turboActive = false;
      }
      syncTurboBtn();
    }

    function updateLandscapeLetterboxLayout() {
      if (!deck) return;
      var isLandscape = window.innerWidth > window.innerHeight;
      if (!deckEnabled || !isLandscape) {
        deck.style.removeProperty('--cvg-land-left-scale');
        deck.style.removeProperty('--cvg-land-right-scale');
        deck.style.removeProperty('--cvg-land-bar-max');
        return;
      }

      var stageRect = stage.getBoundingClientRect();
      var W = stageRect.width;
      var H = stageRect.height;
      if (W <= 0 || H <= 0) return;

      var barLeft = 0;
      var barRight = 0;
      var canvasEl = document.querySelector('#game canvas');
      var canvasRect = canvasEl ? canvasEl.getBoundingClientRect() : null;
      if (canvasRect && canvasRect.width > 0 && canvasRect.width < W - 2) {
        barLeft = Math.max(0, canvasRect.left - stageRect.left);
        barRight = Math.max(0, stageRect.right - canvasRect.right);
      } else {
        var dar = (videoProfile && videoProfile.dar) || CONSOLE_ASPECT_RATIOS[consoleId] || (4 / 3);
        var gameW = Math.min(W, H * dar);
        barLeft = Math.max(0, (W - gameW) / 2);
        barRight = barLeft;
      }

      var cs = window.getComputedStyle(deck);
      var padLeft = parseFloat(cs.paddingLeft) || 0;
      var padRight = parseFloat(cs.paddingRight) || 0;
      var availLeft = Math.max(0, barLeft - padLeft - 2);
      var availRight = Math.max(0, barRight - padRight - 2);

      var zoneLeft = deck.querySelector('.cvg-zone-left');
      var zoneRight = deck.querySelector('.cvg-zone-right');
      var leftW = zoneLeft ? zoneLeft.offsetWidth : 0;
      var rightW = zoneRight ? zoneRight.offsetWidth : 0;

      // Só aplica redução se houver faixa preta real (>= 48px) para evitar miniaturas em telas 16:9 sem faixa
      var leftScale = 1;
      if (leftW > 0 && barLeft >= 48 && availLeft < leftW) {
        leftScale = Math.max(0.58, availLeft / leftW);
      }

      var rightScale = 1;
      if (rightW > 0 && barRight >= 48 && availRight < rightW) {
        rightScale = Math.max(0.58, availRight / rightW);
      }

      deck.style.setProperty('--cvg-land-left-scale', leftScale.toFixed(3));
      deck.style.setProperty('--cvg-land-right-scale', rightScale.toFixed(3));
      if (barRight >= 48) {
        deck.style.setProperty('--cvg-land-bar-max', Math.floor(availRight) + 'px');
      } else {
        deck.style.removeProperty('--cvg-land-bar-max');
      }
    }

    function renderDeck() {
      input.releaseAll();
      deck.innerHTML = '';

      // 1. Ombros + Botao Turbo 3x (sempre presente para manter 3x acessivel em todos os consoles)
      var shoulders = document.createElement('div');
      shoulders.className = 'cvg-shoulders';

      var gLeft = document.createElement('div');
      gLeft.className = 'cvg-shoulder-group';
      profile.shouldersLeft.forEach(function (cfg) {
        var b = createButtonElement(cfg, 'cvg-btn-shoulder');
        bindSingleButton(b, cfg.id);
        gLeft.appendChild(b);
      });

      var brand = document.createElement('div');
      brand.className = 'cvg-console-brand';
      brand.textContent = profile.brand;

      var gRight = document.createElement('div');
      gRight.className = 'cvg-shoulder-group';

      var turboBtn = document.createElement('button');
      turboBtn.type = 'button';
      turboBtn.id = 'cvg-turbo-btn';
      turboBtn.className = 'cvg-btn cvg-btn-turbo' + (turboActive ? ' is-active' : '');
      turboBtn.setAttribute('aria-label', 'Acelerar jogo 3x (Fast Forward)');
      turboBtn.setAttribute('aria-pressed', turboActive ? 'true' : 'false');
      var turboSpan = document.createElement('span');
      turboSpan.textContent = '⏩ 3x';
      turboBtn.appendChild(turboSpan);
      turboBtn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        vibrateTap(prefs);
        setTurbo(!turboActive);
      });
      gRight.appendChild(turboBtn);

      profile.shouldersRight.forEach(function (cfg) {
        var b = createButtonElement(cfg, 'cvg-btn-shoulder');
        bindSingleButton(b, cfg.id);
        gRight.appendChild(b);
      });

      shoulders.appendChild(gLeft);
      shoulders.appendChild(brand);
      shoulders.appendChild(gRight);
      deck.appendChild(shoulders);

      // 2. Linha principal: Controle Esquerdo + Cluster Direito
      var mainRow = document.createElement('div');
      mainRow.className = 'cvg-main-row';

      var zoneLeft = document.createElement('div');
      zoneLeft.className = 'cvg-zone-left';

      var leftWrap = document.createElement('div');
      leftWrap.className = 'cvg-left-wrap';

      var leftMode = getLeftMode();
      if (leftMode === 'analog') {
        var stick = document.createElement('div');
        stick.className = 'cvg-stick';
        stick.innerHTML = '<div class="cvg-stick-gate"></div><div class="cvg-stick-knob"></div>';
        var knob = stick.querySelector('.cvg-stick-knob');
        bindAnalogStick(stick, knob);
        leftWrap.appendChild(stick);
      } else {
        var dpad = document.createElement('div');
        dpad.className = 'cvg-dpad';
        dpad.innerHTML =
          '<div class="cvg-dpad-cross-v"></div>' +
          '<div class="cvg-dpad-cross-h"></div>' +
          '<div class="cvg-dpad-center"></div>' +
          '<div class="cvg-dpad-arm up">▲</div>' +
          '<div class="cvg-dpad-arm down">▼</div>' +
          '<div class="cvg-dpad-arm left">◀</div>' +
          '<div class="cvg-dpad-arm right">▶</div>';
        bindDPad(dpad);
        leftWrap.appendChild(dpad);
      }

      if (profile.leftType === 'switchable') {
        var chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'cvg-mode-chip';
        chip.textContent = leftMode === 'analog' ? '🕹️ Stick ⇄ D-Pad' : '✚ D-Pad ⇄ Stick';
        chip.addEventListener('click', function () {
          var next = getLeftMode() === 'analog' ? 'dpad' : 'analog';
          prefs.leftModeByConsole[consoleId] = next;
          savePrefs(prefs);
          renderDeck();
          syncPrefsUI();
        });
        leftWrap.appendChild(chip);
      }

      zoneLeft.appendChild(leftWrap);

      var zoneRight = document.createElement('div');
      zoneRight.className = 'cvg-zone-right';
      var cluster = document.createElement('div');
      cluster.className = 'cvg-face-cluster cvg-cluster-' + profile.cluster.type;
      profile.cluster.buttons.forEach(function (cfg) {
        var b = createButtonElement(cfg, 'cvg-btn-face');
        cluster.appendChild(b);
      });
      bindFaceCluster(cluster, profile.cluster.buttons);
      zoneRight.appendChild(cluster);

      mainRow.appendChild(zoneLeft);
      mainRow.appendChild(zoneRight);
      deck.appendChild(mainRow);

      // 3. Sistema (SELECT / COIN / MODE / START)
      if (profile.system && profile.system.length > 0) {
        var sysRow = document.createElement('div');
        sysRow.className = 'cvg-system-row';
        profile.system.forEach(function (cfg) {
          var b = createButtonElement(cfg, 'cvg-btn-sys');
          bindSingleButton(b, cfg.id);
          sysRow.appendChild(b);
        });
        deck.appendChild(sysRow);
      }

      updateLandscapeLetterboxLayout();
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(updateLandscapeLetterboxLayout);
      }
    }

    // =========================================================================
    // Sincronização de Preferências, Wake Lock e Tela Cheia
    // =========================================================================
    function resolveEffectiveFit() {
      var mode = prefs.screenFit || 'auto';
      if (mode !== 'auto') return mode;
      if (!isTouchDevice() && window.innerWidth >= 1024 && (isAnyFullscreen() || window.innerWidth >= 1280)) {
        return 'tv';
      }
      return 'full';
    }

    var lastGameW = 0;
    var lastGameH = 0;
    var isDispatchingResize = false;
    var resizeDispatchTimer = null;

    function dispatchGameResize() {
      if (isDispatchingResize) return;
      isDispatchingResize = true;
      try {
        window.dispatchEvent(new Event('resize'));
      } catch (_) {}
      setTimeout(function () {
        isDispatchingResize = false;
      }, 0);
      if (resizeDispatchTimer) clearTimeout(resizeDispatchTimer);
      resizeDispatchTimer = setTimeout(function () {
        if (isDispatchingResize) return;
        isDispatchingResize = true;
        try {
          window.dispatchEvent(new Event('resize'));
        } catch (_) {}
        setTimeout(function () {
          isDispatchingResize = false;
        }, 0);
      }, 120);
    }

    function enforce2dCanvasCrisp() {
      if (videoProfile.is3d) return;
      var canvases = document.querySelectorAll('#game canvas');
      for (var i = 0; i < canvases.length; i++) {
        try {
          var ctx = canvases[i].getContext('2d');
          if (ctx && ctx.imageSmoothingEnabled !== undefined) {
            ctx.imageSmoothingEnabled = false;
          }
        } catch (_) {}
      }
    }

    function applyScreenFit(triggerResize) {
      var eff = resolveEffectiveFit();
      shell.classList.remove('cvg-fit-tv', 'cvg-fit-compact', 'cvg-fit-full');
      shell.classList.add('cvg-fit-' + eff);
      document.body.classList.toggle('cvg-pixel-crisp', !videoProfile.is3d && prefs.crispPixels !== false);

      var rect = stage.getBoundingClientRect();
      var stageW = rect.width;
      var stageH = rect.height;
      var changed = false;

      if (stageW > 0 && stageH > 0) {
        var availW = stageW;
        var availH = stageH;
        if (eff === 'tv') {
          availW = Math.min(stageW * 0.88, 1440);
          availH = Math.min(stageH * 0.88, 880);
        } else if (eff === 'compact') {
          availW = Math.min(stageW * 0.70, 1120);
          availH = Math.min(stageH * 0.72, 740);
        }

        var targetW;
        var targetH;
        if (!videoProfile.is3d) {
          var k = Math.floor(Math.min(availW / videoProfile.w, availH / videoProfile.h));
          if (k >= 1 && Math.max((videoProfile.w * k) / availW, (videoProfile.h * k) / availH) >= 0.50) {
            targetW = videoProfile.w * k;
            targetH = videoProfile.h * k;
          } else {
            var s2d = Math.min(availW / videoProfile.w, availH / videoProfile.h);
            targetW = Math.max(1, Math.floor(videoProfile.w * s2d));
            targetH = Math.max(1, Math.floor(videoProfile.h * s2d));
          }
        } else {
          var s3d = Math.min(availW / videoProfile.dar, availH);
          targetW = Math.max(1, Math.round(s3d * videoProfile.dar));
          targetH = Math.max(1, Math.round(s3d));
        }

        if (targetW !== lastGameW || targetH !== lastGameH) {
          lastGameW = targetW;
          lastGameH = targetH;
          shell.style.setProperty('--cvg-game-w', targetW + 'px');
          shell.style.setProperty('--cvg-game-h', targetH + 'px');
          changed = true;
        }
      }

      enforce2dCanvasCrisp();

      if (changed || triggerResize) {
        dispatchGameResize();
      }
    }

    function notifyParentDeckState() {
      if (window.self !== window.top) {
        try {
          window.parent.postMessage({ type: 'continue:virtual-gamepad-state', enabled: !!deckEnabled }, '*');
        } catch (_) {}
      }
    }

    function applyPrefsToDOM() {
      var scale = SIZE_SCALE[prefs.size] || 1.0;
      document.documentElement.style.setProperty('--cvg-scale', String(scale));
      document.documentElement.style.setProperty('--cvg-opacity', String(prefs.opacity));

      deckEnabled = prefs.showTouch === true;
      document.body.classList.toggle('cvg-active', deckEnabled);
      window.EJS_VirtualGamepadSettings = [];
      if (!deckEnabled) {
        input.releaseAll();
      }
      applyScreenFit(false);
      updateLandscapeLetterboxLayout();
    }

    function setDeckEnabled(enabled, persist) {
      var next = !!enabled;
      prefs.showTouch = next;
      if (persist !== false) {
        savePrefs(prefs);
      }
      applyPrefsToDOM();
      renderDeck();
      syncPrefsUI();
      notifyParentDeckState();
    }

    function syncPrefsUI() {
      var showInput = document.getElementById('cvg-opt-show');
      var slideInput = document.getElementById('cvg-opt-slide');
      var hapticsInput = document.getElementById('cvg-opt-haptics');
      var opacityInput = document.getElementById('cvg-opt-opacity');
      var opacityVal = document.getElementById('cvg-opacity-val');
      var crispInput = document.getElementById('cvg-opt-crisp');
      var autolandInput = document.getElementById('cvg-opt-autoland');
      var wakeInput = document.getElementById('cvg-opt-wakelock');

      if (showInput) showInput.checked = deckEnabled;
      if (slideInput) slideInput.checked = !!prefs.slideCombo;
      if (hapticsInput) hapticsInput.checked = !!prefs.haptics;
      if (opacityInput) opacityInput.value = String(Math.round(prefs.opacity * 100));
      if (opacityVal) opacityVal.textContent = Math.round(prefs.opacity * 100) + '%';
      if (crispInput) {
        crispInput.checked = !videoProfile.is3d && prefs.crispPixels !== false;
        crispInput.disabled = !!videoProfile.is3d;
      }
      if (autolandInput) autolandInput.checked = !!prefs.autoLandscapeFs;
      if (wakeInput) wakeInput.checked = !!prefs.wakeLock;

      document.querySelectorAll('#cvg-seg-size button').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-val') === prefs.size);
      });
      var currentFit = prefs.screenFit || 'auto';
      document.querySelectorAll('#cvg-seg-fit button').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-val') === currentFit);
      });
      var currentPerf = prefs.perfMode || 'auto';
      document.querySelectorAll('#cvg-seg-perf button').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-val') === currentPerf);
      });
      var lm = getLeftMode();
      document.querySelectorAll('#cvg-seg-leftmode button').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-val') === lm);
      });
    }

    async function requestWakeLockIfNeeded() {
      if (!prefs.wakeLock || document.visibilityState !== 'visible') {
        releaseWakeLock();
        return;
      }
      if ('wakeLock' in navigator && !wakeLockSentinel) {
        try {
          wakeLockSentinel = await navigator.wakeLock.request('screen');
          wakeLockSentinel.addEventListener('release', function () {
            wakeLockSentinel = null;
          });
        } catch (_) {}
      }
    }

    function releaseWakeLock() {
      if (wakeLockSentinel) {
        try { wakeLockSentinel.release(); } catch (_) {}
        wakeLockSentinel = null;
      }
    }

    function isNativeFullscreen() {
      return !!(document.fullscreenElement || document.webkitFullscreenElement);
    }

    function isAnyFullscreen() {
      return isNativeFullscreen() || parentPseudoFs;
    }

    function updateFullscreenButtons() {
      var active = isAnyFullscreen();
      var drawerFsBtn = document.getElementById('cvg-drawer-fs');
      if (drawerFsBtn) {
        drawerFsBtn.textContent = active ? '✕ Sair da Tela Cheia' : '⛶ Entrar em Tela Cheia';
        drawerFsBtn.classList.toggle('is-active', active);
      }
    }

    async function toggleFullscreen() {
      if (isNativeFullscreen()) {
        try {
          if (document.exitFullscreen) await document.exitFullscreen();
          else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
        } catch (_) {}
        try {
          if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock();
        } catch (_) {}
        updateFullscreenButtons();
        return;
      }

      if (parentPseudoFs && window.self !== window.top) {
        try {
          window.parent.postMessage({ type: 'continue:toggle-fullscreen', active: false }, '*');
        } catch (_) {}
        return;
      }

      var target = document.documentElement;
      var enteredNative = false;
      try {
        if (target.requestFullscreen) {
          await target.requestFullscreen({ navigationUI: 'hide' });
          enteredNative = true;
        } else if (target.webkitRequestFullscreen) {
          target.webkitRequestFullscreen();
          enteredNative = true;
        }
      } catch (_) {
        enteredNative = false;
      }

      if (enteredNative) {
        if (prefs.autoLandscapeFs && screen.orientation && typeof screen.orientation.lock === 'function') {
          try { await screen.orientation.lock('landscape'); } catch (_) {}
        }
        updateFullscreenButtons();
        return;
      }

      // Fallback para iOS Safari / iframes sem Fullscreen API
      if (window.self !== window.top) {
        try {
          window.parent.postMessage({ type: 'continue:toggle-fullscreen' }, '*');
        } catch (_) {}
      }
    }

    function openDrawer() {
      drawer.classList.add('open');
      backdrop.classList.add('open');
      syncPrefsUI();
      updateFullscreenButtons();
    }

    function closeDrawer() {
      drawer.classList.remove('open');
      backdrop.classList.remove('open');
    }

    // Bind Drawer events
    document.getElementById('cvg-close-drawer').addEventListener('click', closeDrawer);
    backdrop.addEventListener('click', closeDrawer);

    document.getElementById('cvg-drawer-fs').addEventListener('click', function () {
      closeDrawer();
      toggleFullscreen();
    });

    document.getElementById('cvg-opt-show').addEventListener('change', function (e) {
      setDeckEnabled(!!e.target.checked, true);
    });

    document.getElementById('cvg-opt-slide').addEventListener('change', function (e) {
      prefs.slideCombo = !!e.target.checked;
      savePrefs(prefs);
    });

    document.getElementById('cvg-opt-haptics').addEventListener('change', function (e) {
      prefs.haptics = !!e.target.checked;
      savePrefs(prefs);
      if (prefs.haptics) vibrateTap(prefs);
    });

    document.getElementById('cvg-opt-opacity').addEventListener('input', function (e) {
      prefs.opacity = Math.max(0.3, Math.min(0.95, Number(e.target.value) / 100));
      savePrefs(prefs);
      applyPrefsToDOM();
      syncPrefsUI();
    });

    document.getElementById('cvg-opt-crisp').addEventListener('change', function (e) {
      prefs.crispPixels = !!e.target.checked;
      savePrefs(prefs);
      applyScreenFit(false);
    });

    document.querySelectorAll('#cvg-seg-fit button').forEach(function (b) {
      b.addEventListener('click', function () {
        prefs.screenFit = b.getAttribute('data-val') || 'auto';
        savePrefs(prefs);
        applyScreenFit(true);
        syncPrefsUI();
      });
    });

    document.querySelectorAll('#cvg-seg-perf button').forEach(function (b) {
      b.addEventListener('click', function () {
        var nextPerf = b.getAttribute('data-val') || 'auto';
        var prevEffective = getPerfProfile().mode;
        prefs.perfMode = nextPerf;
        savePrefs(prefs);
        syncPrefsUI();
        if (getPerfProfile().mode !== prevEffective) {
          window.location.reload();
        }
      });
    });

    // Botão de Abertura Direta (Sem Iframe / Mais FPS) ou Voltar ao Catálogo
    var directBtn = document.getElementById('cvg-direct-mode-btn');
    if (directBtn) {
      var backParam = '';
      try {
        backParam = new URLSearchParams(location.search).get('back') || '';
      } catch (_) {}
      var inIframe = window.top !== window.self;
      if (inIframe) {
        directBtn.textContent = '⚡ Modo Direto (Sem Iframe / Mais FPS)';
        directBtn.addEventListener('click', function () {
          try {
            var directUrl = new URL(window.location.href);
            if (!directUrl.searchParams.get('back') && document.referrer) {
              var refUrl = new URL(document.referrer);
              if (refUrl.origin === window.location.origin) {
                directUrl.searchParams.set('back', refUrl.pathname);
              }
            }
            window.top.location.href = directUrl.toString();
          } catch (_) {
            window.open(window.location.href, '_blank', 'noopener,noreferrer');
          }
        });
      } else if (backParam && backParam.startsWith('/')) {
        directBtn.textContent = '← Voltar ao Catálogo';
        directBtn.addEventListener('click', function () {
          window.location.href = backParam;
        });
      } else {
        directBtn.textContent = '🏠 Voltar ao Início';
        directBtn.addEventListener('click', function () {
          window.location.href = 'index.html';
        });
      }
    }

    document.getElementById('cvg-opt-autoland').addEventListener('change', function (e) {
      prefs.autoLandscapeFs = !!e.target.checked;
      savePrefs(prefs);
    });

    document.getElementById('cvg-opt-wakelock').addEventListener('change', function (e) {
      prefs.wakeLock = !!e.target.checked;
      savePrefs(prefs);
      requestWakeLockIfNeeded();
    });

    document.querySelectorAll('#cvg-seg-size button').forEach(function (b) {
      b.addEventListener('click', function () {
        prefs.size = b.getAttribute('data-val') || 'normal';
        savePrefs(prefs);
        applyPrefsToDOM();
        syncPrefsUI();
      });
    });

    document.querySelectorAll('#cvg-seg-leftmode button').forEach(function (b) {
      b.addEventListener('click', function () {
        prefs.leftModeByConsole[consoleId] = b.getAttribute('data-val') || 'dpad';
        savePrefs(prefs);
        renderDeck();
        syncPrefsUI();
      });
    });

    // Listeners de sistema
    function onFullscreenOrResizeChange() {
      updateFullscreenButtons();
      applyScreenFit(false);
      updateLandscapeLetterboxLayout();
    }
    document.addEventListener('fullscreenchange', onFullscreenOrResizeChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenOrResizeChange);
    window.addEventListener('resize', function () {
      if (isDispatchingResize) return;
      applyScreenFit(false);
      updateLandscapeLetterboxLayout();
    });
    window.addEventListener('orientationchange', function () {
      setTimeout(function () {
        applyScreenFit(false);
        updateLandscapeLetterboxLayout();
      }, 120);
    });
    if (typeof ResizeObserver !== 'undefined' && stage) {
      activeStageObserver = new ResizeObserver(function () {
        applyScreenFit(false);
        updateLandscapeLetterboxLayout();
      });
      activeStageObserver.observe(stage);
    }

    window.addEventListener('message', function (e) {
      if (!e || !e.data) return;
      if (e.data.type === 'continue:fullscreen-state') {
        parentPseudoFs = !!e.data.active;
        onFullscreenOrResizeChange();
      } else if (e.data.type === 'continue:set-virtual-gamepad') {
        setDeckEnabled(!!e.data.enabled, true);
      } else if (e.data.type === 'continue:toggle-virtual-gamepad') {
        setDeckEnabled(!deckEnabled, true);
      } else if (e.data.type === 'continue:query-virtual-gamepad') {
        notifyParentDeckState();
      }
    });

    window.addEventListener('storage', function (e) {
      if (e && e.key === STORAGE_KEY) {
        prefs = loadPrefs();
        applyPrefsToDOM();
        renderDeck();
        syncPrefsUI();
        notifyParentDeckState();
      }
    });

    // Controle virtual permanece disponível no mobile mesmo com gamepad físico conectado
    // (o mixer multi-fonte em gamepad-runtime.js combina touch 'vg' e controle físico 'phys' sem conflito)

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') {
        input.releaseAll();
        releaseWakeLock();
      } else {
        requestWakeLockIfNeeded();
      }
    });
    window.addEventListener('blur', function () { input.releaseAll(); });
    window.addEventListener('pagehide', function () { input.releaseAll(); releaseWakeLock(); });

    // Inicializa estado
    applyPrefsToDOM();
    renderDeck();
    syncPrefsUI();
    updateFullscreenButtons();
    notifyParentDeckState();
    requestWakeLockIfNeeded();

    instance = {
      input: input,
      toggleFullscreen: toggleFullscreen,
      openDrawer: openDrawer,
      closeDrawer: closeDrawer,
      releaseAll: input.releaseAll,
      renderDeck: renderDeck,
      setTurbo: setTurbo,
      isTurboActive: function () { return !!turboActive; },
      setVirtualGamepad: function (enabled) { setDeckEnabled(enabled, true); },
      toggleVirtualGamepad: function () { setDeckEnabled(!deckEnabled, true); },
      isVirtualGamepadEnabled: function () { return !!deckEnabled; },
      getPrefs: function () { return prefs; }
    };
    return instance;
  }

  window.ContinueVirtualGamepad = {
    prepareEJS: prepareEJS,
    init: init,
    getInstance: function () { return instance; },
    getPerfProfile: getPerfProfile,
    isSmartTVOrWeakDevice: isSmartTVOrWeakDevice,
    CONSOLE_PROFILES: CONSOLE_PROFILES,
    CONSOLE_VIDEO_PROFILES: CONSOLE_VIDEO_PROFILES,
    EJS_BUTTONS_CONFIG: EJS_BUTTONS_CONFIG
  };
})();
