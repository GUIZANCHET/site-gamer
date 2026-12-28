/**
 * Continue? — Interface de Mapeamento de Botões por Controle Físico e Console
 * Montável dentro do painel de controles (ou qualquer container).
 * Suporta botões digitais, eixos analógicos, baseline anti-disparo falso e
 * resolução explícita de conflitos (trocar, mover e limpar, manter nos dois, cancelar).
 */
(function () {
  'use strict';

  var STYLE_ID = 'continue-mapper-ui-styles';
  var BUTTON_THRESHOLD = 0.5;
  var AXIS_THRESHOLD = 0.65;
  var BUTTON_RELEASE_THRESHOLD = 0.35;
  var AXIS_RELEASE_THRESHOLD = 0.4;

  var GROUP_ORDER = ['dpad', 'face', 'shoulders', 'system', 'analog'];
  var GROUP_LABELS = {
    dpad: 'Direcional',
    face: 'Botões de Ação',
    shoulders: 'Ombros / Gatilhos',
    system: 'Sistema',
    analog: 'Analógicos / C-Buttons'
  };

  var CONSOLE_ORDER = [
    'snes', 'ps1', 'n64', 'neogeo', 'sega', 'dreamcast',
    'nes', 'gb', 'gbc', 'gba', 'psp'
  ];

  var state = {
    container: null,
    gamepadKey: null,
    gamepadId: '',
    onSelectGamepad: null,
    consoleId: 'snes',
    listeningFnId: null,
    listeningPadIndex: null,
    baselineButtons: {},
    baselineAxes: {},
    pendingConflict: null,
    notice: null, // { kind: 'ok'|'warn'|'info', text: string }
    noticeTimer: null,
    rafId: null,
    listenersBound: false
  };

  function getProfilesAPI() {
    return window.ContinueGamepadProfiles || null;
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '.cp-mapper { display: flex; flex-direction: column; gap: 12px; color: #f0f4fc; font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif; width: 100%; max-width: 100%; box-sizing: border-box; }',
      '.cp-mapper *, .cp-mapper *::before, .cp-mapper *::after { box-sizing: border-box; }',
      '.cp-mapper-selectors { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }',
      '.cp-mapper-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }',
      '.cp-mapper-label { font-size: 11px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: #94a3b8; }',
      '.cp-mapper-select { width: 100%; min-width: 0; padding: 9px 11px; border-radius: 8px; border: 1px solid #334155; background: #0f172a; color: #f8fafc; font-size: 13px; font-weight: 600; outline: none; }',
      '.cp-mapper-select:focus { border-color: #00f0ff; box-shadow: 0 0 0 2px rgba(0, 240, 255, 0.2); }',
      '.cp-mapper-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }',
      '.cp-mapper-toolbar-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; flex: 1 1 200px; }',
      '.cp-mapper-status { font-size: 12px; color: #94a3b8; min-width: 0; }',
      '.cp-mapper-status strong { color: #e2e8f0; }',
      '.cp-mapper-preset-chip { display: inline-flex; align-items: center; gap: 5px; padding: 4px 9px; border-radius: 999px; background: rgba(230, 0, 18, 0.14); border: 1px solid rgba(230, 0, 18, 0.48); color: #fecdd3; font-size: 11px; font-weight: 800; letter-spacing: 0.02em; max-width: 100%; overflow-wrap: anywhere; }',
      '.cp-mapper-preset-chip strong { color: #ffffff; }',
      '.cp-mapper-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 36px; padding: 7px 11px; border-radius: 7px; border: 1px solid #334155; background: #1e293b; color: #f1f5f9; font-size: 12px; font-weight: 700; cursor: pointer; transition: background 0.15s, border-color 0.15s, color 0.15s; white-space: nowrap; }',
      '.cp-mapper-btn:hover:not(:disabled) { background: #334155; border-color: #475569; }',
      '.cp-mapper-btn:disabled { opacity: 0.45; cursor: not-allowed; }',
      '.cp-mapper-btn-primary { background: rgba(0, 240, 255, 0.14); border-color: rgba(0, 240, 255, 0.5); color: #e0faff; }',
      '.cp-mapper-btn-primary:hover:not(:disabled) { background: rgba(0, 240, 255, 0.24); border-color: #00f0ff; }',
      '.cp-mapper-btn-danger { background: rgba(255, 42, 75, 0.12); border-color: rgba(255, 42, 75, 0.45); color: #fecdd3; }',
      '.cp-mapper-btn-danger:hover:not(:disabled) { background: rgba(255, 42, 75, 0.24); border-color: #ff2a4b; }',
      '.cp-mapper-btn-active { background: rgba(255, 184, 0, 0.2); border-color: #ffb800; color: #fef3c7; }',
      '.cp-mapper-banner { padding: 10px 12px; border-radius: 9px; font-size: 12.5px; line-height: 1.45; border: 1px solid #334155; background: #111827; color: #e2e8f0; }',
      '.cp-mapper-banner.is-ok { background: rgba(16, 185, 129, 0.14); border-color: rgba(16, 185, 129, 0.5); color: #d1fae5; }',
      '.cp-mapper-banner.is-warn { background: rgba(245, 158, 11, 0.14); border-color: rgba(245, 158, 11, 0.55); color: #fef3c7; }',
      '.cp-mapper-banner.is-info { background: rgba(0, 240, 255, 0.12); border-color: rgba(0, 240, 255, 0.45); color: #cffafe; }',
      '.cp-mapper-banner.is-listen { background: rgba(255, 184, 0, 0.16); border-color: #ffb800; color: #fef3c7; display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }',
      '.cp-mapper-conflict { padding: 12px; border-radius: 10px; border: 1px solid rgba(255, 184, 0, 0.7); background: rgba(245, 158, 11, 0.14); color: #fef3c7; display: flex; flex-direction: column; gap: 10px; font-size: 13px; line-height: 1.45; }',
      '.cp-mapper-conflict-actions { display: flex; flex-wrap: wrap; gap: 8px; }',
      '.cp-mapper-groups { display: flex; flex-direction: column; gap: 12px; }',
      '.cp-mapper-group { border: 1px solid #222a3d; border-radius: 10px; background: rgba(15, 23, 42, 0.65); overflow: hidden; }',
      '.cp-mapper-group-title { margin: 0; padding: 8px 12px; font-size: 11px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; color: #00f0ff; background: rgba(0, 240, 255, 0.06); border-bottom: 1px solid #222a3d; }',
      '.cp-mapper-list { display: flex; flex-direction: column; }',
      '.cp-mapper-row { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr) auto; align-items: center; gap: 8px; padding: 9px 12px; border-bottom: 1px solid rgba(51, 65, 85, 0.45); }',
      '.cp-mapper-row:last-child { border-bottom: none; }',
      '.cp-mapper-row.is-listening { background: rgba(255, 184, 0, 0.12); }',
      '.cp-mapper-fn { display: flex; align-items: center; gap: 8px; min-width: 0; font-size: 13px; font-weight: 700; color: #f8fafc; }',
      '.cp-mapper-fn-tag { display: inline-flex; align-items: center; justify-content: center; min-width: 28px; height: 24px; padding: 0 6px; border-radius: 6px; background: #1e293b; border: 1px solid #334155; font-size: 11px; font-weight: 800; color: #cbd5e1; flex-shrink: 0; }',
      '.cp-mapper-fn-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }',
      '.cp-mapper-src-badge { display: inline-flex; align-items: center; padding: 2px 6px; border-radius: 999px; font-size: 10px; font-weight: 800; letter-spacing: 0.03em; text-transform: uppercase; flex-shrink: 0; margin-left: auto; border: 1px solid #334155; }',
      '.cp-mapper-src-badge.is-manual { background: rgba(245, 158, 11, 0.16); border-color: rgba(245, 158, 11, 0.55); color: #fcd34d; }',
      '.cp-mapper-src-badge.is-profile { background: rgba(148, 163, 184, 0.12); border-color: rgba(148, 163, 184, 0.3); color: #94a3b8; }',
      '.cp-mapper-binding { font-size: 12px; font-weight: 600; color: #a7f3d0; background: rgba(16, 185, 129, 0.12); border: 1px solid rgba(16, 185, 129, 0.35); border-radius: 6px; padding: 4px 8px; text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.cp-mapper-binding.is-empty { color: #fca5a5; background: rgba(239, 68, 68, 0.1); border-color: rgba(239, 68, 68, 0.3); }',
      '.cp-mapper-binding.is-listening { color: #fef3c7; background: rgba(255, 184, 0, 0.2); border-color: #ffb800; }',
      '.cp-mapper-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }',
      '.cp-mapper-empty { padding: 14px; border-radius: 9px; border: 1px dashed #334155; background: rgba(15, 23, 42, 0.5); color: #94a3b8; font-size: 13px; text-align: center; line-height: 1.5; }',
      '@media (max-width: 560px) {',
      '  .cp-mapper-selectors { grid-template-columns: 1fr; }',
      '  .cp-mapper-row { grid-template-columns: 1fr; gap: 7px; padding: 10px 11px; }',
      '  .cp-mapper-binding { text-align: left; }',
      '  .cp-mapper-actions { width: 100%; }',
      '  .cp-mapper-actions .cp-mapper-btn { flex: 1; }',
      '  .cp-mapper-conflict-actions .cp-mapper-btn { flex: 1 1 calc(50% - 4px); }',
      '}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getConnectedPads() {
    var result = [];
    if (!navigator || typeof navigator.getGamepads !== 'function') return result;
    var pads;
    try {
      pads = navigator.getGamepads() || [];
    } catch (_) {
      return result;
    }
    for (var i = 0; i < pads.length; i++) {
      var p = pads[i];
      if (p && p.connected && p.id) {
        var pid = String(p.id).trim();
        result.push({
          key: pid + '::' + p.index,
          index: p.index,
          id: pid,
          connected: true
        });
      }
    }
    return result;
  }

  function getGamepadOptions() {
    var api = getProfilesAPI();
    var connected = getConnectedPads();
    var options = [];
    var seenIds = {};

    for (var i = 0; i < connected.length; i++) {
      var c = connected[i];
      seenIds[c.id] = true;
      options.push({
        value: c.key,
        key: c.key,
        index: c.index,
        id: c.id,
        connected: true,
        label: 'Controle ' + (c.index + 1) + ' — ' + shortenId(c.id)
      });
    }

    if (api && typeof api.listSavedGamepadIds === 'function') {
      var savedIds = api.listSavedGamepadIds();
      for (var j = 0; j < savedIds.length; j++) {
        var sid = String(savedIds[j] || '').trim();
        if (!sid || seenIds[sid]) continue;
        seenIds[sid] = true;
        options.push({
          value: 'saved::' + sid,
          key: 'saved-' + j,
          index: -1,
          id: sid,
          connected: false,
          label: shortenId(sid) + ' (desconectado)'
        });
      }
    }

    return options;
  }

  function shortenId(id) {
    var s = String(id || '').trim();
    if (s.length <= 44) return s;
    return s.slice(0, 41) + '…';
  }

  function parsePadKeyIndex(keyStr) {
    if (keyStr === null || keyStr === undefined) return -1;
    var s = String(keyStr).trim();
    if (!s) return -1;
    var sep = s.lastIndexOf('::');
    if (sep !== -1) {
      var tail = s.slice(sep + 2);
      if (/^\d+$/.test(tail)) return parseInt(tail, 10);
    }
    var m = /^pad-(\d+)$/.exec(s);
    if (m) return parseInt(m[1], 10);
    if (/^\d+$/.test(s)) return parseInt(s, 10);
    return -1;
  }

  function findConnectedPadForSelection() {
    var connected = getConnectedPads();
    if (!state.gamepadId && !state.gamepadKey) return null;

    // 1. Tenta casar pelo key unificado (${id}::${index}) ou índice legado (pad-N / N)
    if (state.gamepadKey !== null && state.gamepadKey !== undefined) {
      var keyStr = String(state.gamepadKey);
      for (var k = 0; k < connected.length; k++) {
        if (connected[k].key === keyStr) {
          return connected[k];
        }
      }
      var idx = parsePadKeyIndex(keyStr);
      if (idx >= 0) {
        for (var i = 0; i < connected.length; i++) {
          if (connected[i].index === idx && (!state.gamepadId || connected[i].id === state.gamepadId)) {
            return connected[i];
          }
        }
      }
    }

    // 2. Caso contrário casa pelo gamepadId
    if (state.gamepadId) {
      for (var j = 0; j < connected.length; j++) {
        if (connected[j].id === state.gamepadId) {
          return connected[j];
        }
      }
    }
    return null;
  }

  function ensureValidSelection() {
    var options = getGamepadOptions();
    if (options.length === 0) {
      if (state.gamepadId) {
        options.push({
          value: 'saved::' + state.gamepadId,
          key: state.gamepadKey || 'saved-current',
          index: -1,
          id: state.gamepadId,
          connected: false,
          label: shortenId(state.gamepadId) + ' (desconectado)'
        });
        return options;
      }
      state.gamepadKey = null;
      state.gamepadId = '';
      return options;
    }

    if (state.gamepadId) {
      var desiredIdx = parsePadKeyIndex(state.gamepadKey);
      // Verifica se ainda existe opção compatível (priorizando match exato de key+id)
      for (var i = 0; i < options.length; i++) {
        if (options[i].id === state.gamepadId && state.gamepadKey && options[i].key === state.gamepadKey) {
          return options;
        }
      }
      // Fallback para key legada (pad-N ou N) mantendo o índice exato
      if (desiredIdx >= 0) {
        for (var m = 0; m < options.length; m++) {
          if (options[m].connected && options[m].id === state.gamepadId && options[m].index === desiredIdx) {
            state.gamepadKey = options[m].key;
            return options;
          }
        }
      }
      for (var k = 0; k < options.length; k++) {
        if (options[k].id === state.gamepadId) {
          state.gamepadKey = options[k].key;
          return options;
        }
      }
      // Mantém perfil selecionado mesmo se ainda não salvo/conectado
      var stillConnected = findConnectedPadForSelection();
      if (stillConnected) {
        state.gamepadKey = stillConnected.key;
        return options;
      }
      options.unshift({
        value: 'saved::' + state.gamepadId,
        key: 'saved-current',
        index: -1,
        id: state.gamepadId,
        connected: false,
        label: shortenId(state.gamepadId) + ' (desconectado)'
      });
      return options;
    }

    state.gamepadKey = options[0].key;
    state.gamepadId = options[0].id;
    return options;
  }

  function setNotice(kind, text, ms) {
    if (state.noticeTimer) {
      clearTimeout(state.noticeTimer);
      state.noticeTimer = null;
    }
    state.notice = text ? { kind: kind || 'info', text: text } : null;
    if (text && ms && ms > 0) {
      state.noticeTimer = setTimeout(function () {
        state.notice = null;
        state.noticeTimer = null;
        render();
      }, ms);
    }
  }

  function getNativePadByIndex(index) {
    if (index === null || index === undefined || index < 0) return null;
    if (!navigator || typeof navigator.getGamepads !== 'function') return null;
    var pads;
    try {
      pads = navigator.getGamepads() || [];
    } catch (_) {
      return null;
    }
    var p = pads[index];
    return (p && p.connected) ? p : null;
  }

  function captureBaseline(pad) {
    var btns = {};
    var axes = {};
    if (pad) {
      if (pad.buttons) {
        for (var i = 0; i < pad.buttons.length; i++) {
          var b = pad.buttons[i];
          var pressed = !!(b && (b.pressed || b.value > BUTTON_THRESHOLD));
          btns[i] = pressed;
        }
      }
      if (pad.axes) {
        for (var j = 0; j < pad.axes.length; j++) {
          var v = Number(pad.axes[j]) || 0;
          axes[j] = Math.abs(v) > AXIS_THRESHOLD ? (v > 0 ? 1 : -1) : 0;
        }
      }
    }
    state.baselineButtons = btns;
    state.baselineAxes = axes;
  }

  function stopListening(skipRender) {
    state.listeningFnId = null;
    state.listeningPadIndex = null;
    state.baselineButtons = {};
    state.baselineAxes = {};
    stopRaf();
    if (!skipRender) render();
  }

  function stopRaf() {
    if (state.rafId !== null) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
  }

  function startRaf() {
    stopRaf();
    state.rafId = requestAnimationFrame(pollListeningPad);
  }

  function startListening(fnId) {
    var api = getProfilesAPI();
    if (!api) return;
    if (!state.gamepadId) {
      setNotice('warn', 'Conecte um controle USB ou Bluetooth para mapear os botões.', 4500);
      render();
      return;
    }

    var connectedPad = findConnectedPadForSelection();
    if (!connectedPad) {
      setNotice('warn', 'Este controle está desconectado. Conecte-o e pressione qualquer botão para mapear.', 5000);
      render();
      return;
    }

    var nativePad = getNativePadByIndex(connectedPad.index);
    if (!nativePad) {
      setNotice('warn', 'Não foi possível ler o controle selecionado. Pressione um botão nele e tente novamente.', 4500);
      render();
      return;
    }

    state.pendingConflict = null;
    state.notice = null;
    state.listeningFnId = fnId;
    state.listeningPadIndex = connectedPad.index;
    captureBaseline(nativePad);
    render();
    startRaf();
  }

  function handleDetectedInput(input) {
    var api = getProfilesAPI();
    var targetFnId = state.listeningFnId;
    if (!api || !targetFnId || !state.gamepadId) {
      stopListening();
      return;
    }

    var fns = api.getConsoleFunctions(state.consoleId);
    var targetLabel = targetFnId;
    for (var i = 0; i < fns.length; i++) {
      if (fns[i].id === targetFnId) {
        targetLabel = fns[i].label;
        break;
      }
    }

    stopListening(true);

    var activePlayer = getAssignedPlayer();
    var res = api.setBinding(state.gamepadId, state.consoleId, targetFnId, input, { player: activePlayer });
    if (!res.ok && res.conflict) {
      state.pendingConflict = {
        fnId: targetFnId,
        fnLabel: targetLabel,
        input: input,
        inputLabel: api.formatInputLabel(input),
        conflictFnId: res.conflict.fnId,
        conflictLabel: res.conflict.label,
        player: activePlayer
      };
      render();
      return;
    }

    if (res.ok) {
      setNotice('ok', 'Salvo: ' + targetLabel + ' → ' + api.formatInputLabel(input), 3200);
    } else {
      setNotice('warn', 'Não foi possível salvar este mapeamento.', 3500);
    }
    render();
  }

  function pollListeningPad() {
    if (!state.listeningFnId || state.listeningPadIndex === null) {
      state.rafId = null;
      return;
    }

    var pad = getNativePadByIndex(state.listeningPadIndex);
    if (!pad) {
      stopListening(true);
      setNotice('warn', 'O controle selecionado foi desconectado durante o mapeamento.', 4500);
      render();
      return;
    }

    // 1. Detecta botões físicos (respeitando baseline de botões já segurados)
    if (pad.buttons) {
      for (var i = 0; i < pad.buttons.length; i++) {
        var b = pad.buttons[i];
        var val = b ? Number(b.value) || 0 : 0;
        var isPressed = !!(b && (b.pressed || val > BUTTON_THRESHOLD));
        if (state.baselineButtons[i]) {
          // Só libera baseline quando o usuário soltar o botão
          if (!isPressed && val < BUTTON_RELEASE_THRESHOLD) {
            state.baselineButtons[i] = false;
          }
          continue;
        }
        if (isPressed) {
          handleDetectedInput({ type: 'button', index: i });
          return;
        }
      }
    }

    // 2. Detecta eixos analógicos (|valor| > 0.65, respeitando baseline)
    if (pad.axes) {
      for (var j = 0; j < pad.axes.length; j++) {
        var av = Number(pad.axes[j]) || 0;
        var dir = av > AXIS_THRESHOLD ? 1 : (av < -AXIS_THRESHOLD ? -1 : 0);
        var baseDir = state.baselineAxes[j] || 0;
        if (baseDir !== 0) {
          if (Math.abs(av) < AXIS_RELEASE_THRESHOLD) {
            state.baselineAxes[j] = 0;
          }
          continue;
        }
        if (dir !== 0) {
          handleDetectedInput({ type: 'axis', index: j, dir: dir });
          return;
        }
      }
    }

    state.rafId = requestAnimationFrame(pollListeningPad);
  }

  function resolveConflict(resolution) {
    var api = getProfilesAPI();
    var c = state.pendingConflict;
    state.pendingConflict = null;
    if (!api || !c || resolution === 'cancel') {
      setNotice('info', 'Alteração cancelada.', 2200);
      render();
      return;
    }

    var activePlayer = (c.player === 1 || c.player === 2) ? c.player : getAssignedPlayer();
    var res = api.setBinding(state.gamepadId, state.consoleId, c.fnId, c.input, { resolution: resolution, player: activePlayer });
    if (res.ok) {
      var msg = 'Conflito resolvido: ';
      if (resolution === 'swap') {
        msg += c.fnLabel + ' e ' + c.conflictLabel + ' trocaram de botão.';
      } else if (resolution === 'reassign') {
        msg += c.inputLabel + ' movido para ' + c.fnLabel + ' (' + c.conflictLabel + ' limpo).';
      } else {
        msg += c.inputLabel + ' mantido em ' + c.fnLabel + ' e ' + c.conflictLabel + '.';
      }
      setNotice('ok', msg, 3800);
    } else {
      setNotice('warn', 'Não foi possível aplicar a resolução do conflito.', 3500);
    }
    render();
  }

  function onKeyDown(e) {
    if (!state.container) return;
    if (e.key === 'Escape') {
      if (state.listeningFnId) {
        e.preventDefault();
        e.stopPropagation();
        stopListening(true);
        setNotice('info', 'Mapeamento cancelado.', 2000);
        render();
      } else if (state.pendingConflict) {
        e.preventDefault();
        e.stopPropagation();
        resolveConflict('cancel');
      }
    }
  }

  var FALLBACK_PRESET_LABELS = {
    padrao: 'Padrão',
    luta: 'Luta (Arcade)',
    analogico: 'Analógico Total',
    digital: 'Digital / D-Pad'
  };

  function getAssignedPlayer() {
    var rt = window.ContinueGamepadRuntime;
    if (rt && typeof rt.getPlayerForGamepad === 'function' && state.gamepadKey) {
      try {
        var assigned = rt.getPlayerForGamepad(state.gamepadKey);
        if (assigned === 1 || assigned === 2) return assigned;
      } catch (_) {}
    }
    return 1;
  }

  function resolvePresetLabel(api, presetId) {
    var pid = String(presetId || 'padrao').toLowerCase();
    if (FALLBACK_PRESET_LABELS[pid]) return FALLBACK_PRESET_LABELS[pid];
    if (api && api.PRESET_DEFS) {
      var defs = api.PRESET_DEFS;
      if (Array.isArray(defs)) {
        for (var i = 0; i < defs.length; i++) {
          if (defs[i] && defs[i].id === pid) {
            return defs[i].shortLabel || defs[i].label || pid;
          }
        }
      } else if (typeof defs === 'object' && defs[pid]) {
        return defs[pid].shortLabel || defs[pid].label || pid;
      }
    }
    return 'Padrão';
  }

  function getBasePresetInfo(api, consoleId, playerNum) {
    var cfg = null;
    if (api && typeof api.getEffectiveGameConfig === 'function') {
      try {
        cfg = api.getEffectiveGameConfig(consoleId, playerNum);
      } catch (_) {
        cfg = null;
      }
    }
    var presetId = (cfg && cfg.preset) ? cfg.preset : 'padrao';
    var label = resolvePresetLabel(api, presetId);
    var modeSuffix = '';
    if (consoleId === 'ps1' && cfg && cfg.ps1Mode) {
      modeSuffix = cfg.ps1Mode === 'analog' ? ' • DualShock' : ' • Digital';
    }
    return {
      presetId: presetId,
      label: label,
      modeSuffix: modeSuffix,
      player: playerNum
    };
  }

  function onGamepadChange() {
    if (!state.container) return;
    if (!state.listeningFnId) {
      render();
    }
  }

  function onGameInputModeUpdated() {
    if (!state.container) return;
    if (isListening()) return;
    render();
  }

  function bindGlobalListeners() {
    if (state.listenersBound) return;
    state.listenersBound = true;
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('gamepadconnected', onGamepadChange);
    window.addEventListener('gamepaddisconnected', onGamepadChange);
    window.addEventListener('continue:game-input-mode-updated', onGameInputModeUpdated);
  }

  function unbindGlobalListeners() {
    if (!state.listenersBound) return;
    state.listenersBound = false;
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('gamepadconnected', onGamepadChange);
    window.removeEventListener('gamepaddisconnected', onGamepadChange);
    window.removeEventListener('continue:game-input-mode-updated', onGameInputModeUpdated);
  }

  function render() {
    if (!state.container) return;
    var api = getProfilesAPI();
    if (!api) {
      state.container.innerHTML = '<div class="cp-mapper-empty">Erro: módulo de perfis de controle não foi carregado.</div>';
      return;
    }

    var padOptions = ensureValidSelection();
    var meta = api.getConsoleMeta(state.consoleId);
    state.consoleId = meta.id;
    var functions = api.getConsoleFunctions(state.consoleId);
    var assignedPlayer = getAssignedPlayer();
    var profile = api.getProfile(state.gamepadId, state.consoleId, { player: assignedPlayer });
    var basePreset = getBasePresetInfo(api, state.consoleId, assignedPlayer);
    var connectedPad = findConnectedPadForSelection();
    var isConnected = !!connectedPad;

    // Monta options do select de controle físico
    var padOptsHtml = '';
    if (padOptions.length === 0) {
      padOptsHtml = '<option value="">Nenhum controle conectado</option>';
    } else {
      for (var i = 0; i < padOptions.length; i++) {
        var opt = padOptions[i];
        var selected = (opt.id === state.gamepadId && (
          !state.gamepadKey || opt.key === state.gamepadKey || !padOptions.some(function (o) { return o.key === state.gamepadKey && o.id === state.gamepadId; })
        ));
        padOptsHtml += '<option value="' + escapeHtml(opt.value) + '" data-cm-key="' + escapeHtml(opt.key) + '" data-cm-id="' + escapeHtml(opt.id) + '"' + (selected ? ' selected' : '') + '>' + escapeHtml(opt.label) + '</option>';
      }
    }

    // Monta options do select de console (todos os 11)
    var consoleOptsHtml = '';
    for (var j = 0; j < CONSOLE_ORDER.length; j++) {
      var cid = CONSOLE_ORDER[j];
      var cMeta = api.getConsoleMeta(cid);
      consoleOptsHtml += '<option value="' + escapeHtml(cid) + '"' + (cid === state.consoleId ? ' selected' : '') + '>' + escapeHtml(cMeta.name) + '</option>';
    }

    // Status / hint line
    var statusHtml = '';
    if (!state.gamepadId) {
      statusHtml = 'Conecte um controle USB/Bluetooth e aperte qualquer botão para personalizar.';
    } else if (!isConnected) {
      statusHtml = 'Perfil salvo <strong>(desconectado)</strong> — você pode limpar ou restaurar; conecte para mapear.';
    } else {
      statusHtml = 'Editando <strong>' + escapeHtml(meta.name) + '</strong> no Controle ' + (connectedPad.index + 1) + ' (J' + assignedPlayer + ').';
    }
    var presetChipHtml = '<span class="cp-mapper-preset-chip" title="Preset base aplicado neste jogo e jogador">Base: <strong>' + escapeHtml(basePreset.label + basePreset.modeSuffix) + '</strong></span>';

    // Banners (escuta, conflito, aviso)
    var bannerHtml = '';
    if (state.listeningFnId) {
      var listenLabel = state.listeningFnId;
      for (var k = 0; k < functions.length; k++) {
        if (functions[k].id === state.listeningFnId) {
          listenLabel = functions[k].label;
          break;
        }
      }
      bannerHtml +=
        '<div class="cp-mapper-banner is-listen" role="status" aria-live="polite">' +
        '<span>🎮 Pressione um botão ou mova um analógico para <strong>' + escapeHtml(listenLabel) + '</strong> (ESC cancela)...</span>' +
        '<button type="button" class="cp-mapper-btn" data-cm-action="cancel-listen">Cancelar</button>' +
        '</div>';
    } else if (state.pendingConflict) {
      var c = state.pendingConflict;
      bannerHtml +=
        '<div class="cp-mapper-conflict" role="alert">' +
        '<div><strong>⚠️ Conflito de botão:</strong> <strong>' + escapeHtml(c.inputLabel) + '</strong> já está sendo usado em <strong>' + escapeHtml(c.conflictLabel) + '</strong>. O que deseja fazer para <strong>' + escapeHtml(c.fnLabel) + '</strong>?</div>' +
        '<div class="cp-mapper-conflict-actions">' +
        '<button type="button" class="cp-mapper-btn cp-mapper-btn-primary" data-cm-conflict="swap">⇄ Trocar vínculos</button>' +
        '<button type="button" class="cp-mapper-btn" data-cm-conflict="reassign">Mover e limpar anterior</button>' +
        '<button type="button" class="cp-mapper-btn" data-cm-conflict="keep_both">Manter nos dois</button>' +
        '<button type="button" class="cp-mapper-btn cp-mapper-btn-danger" data-cm-conflict="cancel">Cancelar</button>' +
        '</div>' +
        '</div>';
    } else if (state.notice) {
      var nCls = state.notice.kind === 'ok' ? 'is-ok' : (state.notice.kind === 'warn' ? 'is-warn' : 'is-info');
      bannerHtml += '<div class="cp-mapper-banner ' + nCls + '" role="status" aria-live="polite">' + escapeHtml(state.notice.text) + '</div>';
    }

    // Agrupa funções do console selecionado (exibindo apenas grupos existentes)
    var groupsMap = {};
    for (var f = 0; f < functions.length; f++) {
      var fnItem = functions[f];
      if (!groupsMap[fnItem.group]) groupsMap[fnItem.group] = [];
      groupsMap[fnItem.group].push(fnItem);
    }

    var groupsHtml = '';
    for (var g = 0; g < GROUP_ORDER.length; g++) {
      var gk = GROUP_ORDER[g];
      var items = groupsMap[gk];
      if (!items || items.length === 0) continue;

      var rowsHtml = '';
      for (var r = 0; r < items.length; r++) {
        var item = items[r];
        var binding = Object.prototype.hasOwnProperty.call(profile, item.id) ? profile[item.id] : null;
        var isThisListening = state.listeningFnId === item.id;
        var isManual = false;
        if (state.gamepadId && typeof api.hasManualOverride === 'function') {
          try {
            isManual = !!api.hasManualOverride(state.gamepadId, state.consoleId, item.id);
          } catch (_) {
            isManual = false;
          }
        }
        var srcBadgeHtml = '<span class="cp-mapper-src-badge ' + (isManual ? 'is-manual' : 'is-profile') + '">' + (isManual ? 'Manual' : 'Perfil') + '</span>';
        var bindingText = isThisListening ? 'Aguardando entrada…' : api.formatInputLabel(binding);
        var bindingCls = 'cp-mapper-binding' + (isThisListening ? ' is-listening' : (!binding ? ' is-empty' : ''));

        rowsHtml +=
          '<div class="cp-mapper-row' + (isThisListening ? ' is-listening' : '') + '">' +
          '  <div class="cp-mapper-fn">' +
          '    <span class="cp-mapper-fn-tag">' + escapeHtml(item.shortLabel) + '</span>' +
          '    <span class="cp-mapper-fn-name">' + escapeHtml(item.label) + '</span>' +
          '    ' + srcBadgeHtml +
          '  </div>' +
          '  <div class="' + bindingCls + '" title="' + escapeHtml(bindingText) + '">' + escapeHtml(bindingText) + '</div>' +
          '  <div class="cp-mapper-actions">' +
          (isThisListening
            ? '    <button type="button" class="cp-mapper-btn cp-mapper-btn-active" data-cm-action="cancel-listen">Cancelar</button>'
            : '    <button type="button" class="cp-mapper-btn cp-mapper-btn-primary" data-cm-map="' + escapeHtml(item.id) + '"' + (!isConnected ? ' disabled title="Conecte o controle para mapear"' : '') + '>Mapear</button>') +
          '    <button type="button" class="cp-mapper-btn cp-mapper-btn-danger" data-cm-clear="' + escapeHtml(item.id) + '"' + (!state.gamepadId || !binding ? ' disabled' : '') + '>Limpar</button>' +
          '  </div>' +
          '</div>';
      }

      groupsHtml +=
        '<section class="cp-mapper-group">' +
        '  <h4 class="cp-mapper-group-title">' + escapeHtml(GROUP_LABELS[gk] || gk) + '</h4>' +
        '  <div class="cp-mapper-list">' + rowsHtml + '</div>' +
        '</section>';
    }

    state.container.innerHTML =
      '<div class="cp-mapper">' +
      '  <div class="cp-mapper-selectors">' +
      '    <label class="cp-mapper-field">' +
      '      <span class="cp-mapper-label">Controle físico</span>' +
      '      <select class="cp-mapper-select" data-cm-select="gamepad"' + (padOptions.length === 0 ? ' disabled' : '') + '>' + padOptsHtml + '</select>' +
      '    </label>' +
      '    <label class="cp-mapper-field">' +
      '      <span class="cp-mapper-label">Console</span>' +
      '      <select class="cp-mapper-select" data-cm-select="console">' + consoleOptsHtml + '</select>' +
      '    </label>' +
      '  </div>' +
      '  <div class="cp-mapper-toolbar">' +
      '    <div class="cp-mapper-toolbar-left">' +
      '      <div class="cp-mapper-status">' + statusHtml + '</div>' +
      '      ' + presetChipHtml +
      '    </div>' +
      '    <button type="button" class="cp-mapper-btn" data-cm-action="reset-console"' + (!state.gamepadId ? ' disabled' : '') + '>🔄 Restaurar Padrão do Console</button>' +
      '  </div>' +
      bannerHtml +
      '  <div class="cp-mapper-groups">' + groupsHtml + '</div>' +
      '</div>';

    bindContainerEvents();
  }

  function bindContainerEvents() {
    if (!state.container) return;

    var padSelect = state.container.querySelector('[data-cm-select="gamepad"]');
    if (padSelect) {
      padSelect.addEventListener('change', function () {
        var optEl = padSelect.options && padSelect.options[padSelect.selectedIndex];
        var key = optEl && optEl.getAttribute ? optEl.getAttribute('data-cm-key') : null;
        var id = optEl && optEl.getAttribute ? optEl.getAttribute('data-cm-id') : null;
        var nextKey = null;
        var nextId = '';
        if (key !== null && id !== null && id !== '') {
          nextKey = key;
          nextId = id;
        } else {
          var val = padSelect.value || '';
          var sep = val.lastIndexOf('::');
          if (sep === -1) return;
          if (val.indexOf('saved::') === 0) {
            nextKey = val;
            nextId = val.slice(7);
          } else {
            var maybeId = val.slice(0, sep);
            var maybeIdx = val.slice(sep + 2);
            if (/^\d+$/.test(maybeIdx)) {
              nextKey = val;
              nextId = maybeId;
            } else {
              nextKey = maybeId;
              nextId = maybeIdx;
            }
          }
        }
        selectGamepad(nextKey, nextId);
        if (typeof state.onSelectGamepad === 'function') {
          try {
            state.onSelectGamepad(state.gamepadKey, state.gamepadId);
          } catch (_) {}
        }
      });
    }

    var consoleSelect = state.container.querySelector('[data-cm-select="console"]');
    if (consoleSelect) {
      consoleSelect.addEventListener('change', function () {
        selectConsole(consoleSelect.value);
      });
    }

    var mapBtns = state.container.querySelectorAll('[data-cm-map]');
    for (var i = 0; i < mapBtns.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          startListening(btn.getAttribute('data-cm-map'));
        });
      })(mapBtns[i]);
    }

    var clearBtns = state.container.querySelectorAll('[data-cm-clear]');
    for (var j = 0; j < clearBtns.length; j++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var api = getProfilesAPI();
          var fnId = btn.getAttribute('data-cm-clear');
          if (!api || !state.gamepadId || !fnId) return;
          stopListening(true);
          state.pendingConflict = null;
          api.clearBinding(state.gamepadId, state.consoleId, fnId);
          setNotice('info', 'Botão limpo (não mapeado).', 2600);
          render();
        });
      })(clearBtns[j]);
    }

    var cancelListenBtns = state.container.querySelectorAll('[data-cm-action="cancel-listen"]');
    for (var k = 0; k < cancelListenBtns.length; k++) {
      cancelListenBtns[k].addEventListener('click', function () {
        stopListening(true);
        setNotice('info', 'Mapeamento cancelado.', 2000);
        render();
      });
    }

    var resetBtn = state.container.querySelector('[data-cm-action="reset-console"]');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        var api = getProfilesAPI();
        if (!api || !state.gamepadId) return;
        stopListening(true);
        state.pendingConflict = null;
        api.resetConsoleProfile(state.gamepadId, state.consoleId);
        var meta = api.getConsoleMeta(state.consoleId);
        setNotice('ok', 'Padrão restaurado para ' + meta.name + '.', 3000);
        render();
      });
    }

    var conflictBtns = state.container.querySelectorAll('[data-cm-conflict]');
    for (var m = 0; m < conflictBtns.length; m++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          resolveConflict(btn.getAttribute('data-cm-conflict'));
        });
      })(conflictBtns[m]);
    }
  }

  function mount(containerEl, opts) {
    if (!containerEl) return;
    injectStyles();
    stopListening(true);
    state.pendingConflict = null;
    state.notice = null;
    state.container = containerEl;

    var o = opts || {};
    var api = getProfilesAPI();
    if (o.consoleId && api) {
      state.consoleId = api.normalizeConsoleId(o.consoleId);
    } else if (o.consoleId) {
      state.consoleId = String(o.consoleId).toLowerCase();
    } else {
      state.consoleId = 'snes';
    }

    state.gamepadKey = (o.gamepadKey !== undefined && o.gamepadKey !== null) ? String(o.gamepadKey) : null;
    state.gamepadId = o.gamepadId ? String(o.gamepadId).trim() : '';
    state.onSelectGamepad = typeof o.onSelectGamepad === 'function' ? o.onSelectGamepad : null;

    bindGlobalListeners();
    render();
  }

  function unmount() {
    stopListening(true);
    if (state.noticeTimer) {
      clearTimeout(state.noticeTimer);
      state.noticeTimer = null;
    }
    state.pendingConflict = null;
    state.notice = null;
    state.onSelectGamepad = null;
    state.container = null;
    unbindGlobalListeners();
  }

  function selectGamepad(gamepadKey, gamepadId) {
    stopListening(true);
    state.pendingConflict = null;
    state.notice = null;
    state.gamepadKey = (gamepadKey !== undefined && gamepadKey !== null) ? String(gamepadKey) : null;
    state.gamepadId = gamepadId ? String(gamepadId).trim() : '';
    render();
  }

  function selectConsole(consoleId) {
    var api = getProfilesAPI();
    stopListening(true);
    state.pendingConflict = null;
    state.notice = null;
    state.consoleId = api ? api.normalizeConsoleId(consoleId) : String(consoleId || 'snes').toLowerCase();
    render();
  }

  function isListening() {
    return !!(state.listeningFnId || state.pendingConflict);
  }

  window.ContinueButtonMapperUI = {
    mount: mount,
    unmount: unmount,
    selectGamepad: selectGamepad,
    selectConsole: selectConsole,
    isListening: isListening
  };
})();
