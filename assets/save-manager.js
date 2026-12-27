/* ============================================================================
 * Continue? — Save Manager (Lado da página pai)
 * IndexedDB (continue_saves_db_v1), Painel de Save (3 slots), Banner
 * "Continuar de onde parei", Exportar/Importar validado e flush de SRAM.
 * ============================================================================ */
(function () {
  'use strict';

  if (window.__continueSaveManagerInit) return;
  window.__continueSaveManagerInit = true;
  window.__continueSaveManagerHandlesTrigger = true;

  var DB_NAME = 'continue_saves_db_v1';
  var DB_VERSION = 1;
  var BACKUP_FORMAT = 'continue-save-v1';
  var BRIDGE_TIMEOUT_MS = 12000;
  var FLUSH_CLOSE_TIMEOUT_MS = 500;

  var CONSOLE_LABELS = {
    snes: 'Super Nintendo',
    ps1: 'PlayStation 1',
    sega: 'Mega Drive',
    gb: 'Game Boy',
    gbc: 'Game Boy Color',
    gba: 'Game Boy Advance',
    n64: 'Nintendo 64',
    neogeo: 'Neo Geo',
    psp: 'PSP',
    dreamcast: 'Dreamcast',
    nes: 'NES',
    builtin: 'Mini-Jogo'
  };

  /* ------------------------------------------------------------------------
   * Estado interno
   * ------------------------------------------------------------------------ */
  var dbPromise = null;
  var dbUnavailable = false;
  var dbUnavailableReason = '';

  var currentGame = null;
  var currentSlots = {}; // { 1: record|null, 2: record|null, 3: record|null }
  var bridgeInfo = null; // última resposta de ping do iframe
  var panelOpen = false;
  var busyAction = false;
  var pendingConfirm = null; // { type: 'overwrite'|'delete', slot: 1|2|3 }
  var statusMsg = null; // { kind: 'info'|'success'|'warn'|'error', text: string }
  var importTargetSlot = 'auto';
  var bannerDismissedForKey = '';
  var activeResumeToken = 0;

  var pendingRequests = {};
  var reqSeq = 0;

  /* ------------------------------------------------------------------------
   * Persistência de storage (não-bloqueante)
   * ------------------------------------------------------------------------ */
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      navigator.storage.persist().catch(function () {});
    }
  } catch (_) {}

  /* ------------------------------------------------------------------------
   * Normalização determinística de console & jogo (idêntica à bridge)
   * ------------------------------------------------------------------------ */
  function normalizeConsole(raw) {
    var v = String(raw || '').trim().toLowerCase();
    if (!v) return 'snes';
    if (v === 'gameboy' || v === 'gb' || v === 'gambatte') return 'gb';
    if (v === 'gbc') return 'gbc';
    if (v === 'gba' || v === 'mgba' || v === 'vba_next') return 'gba';
    if (v === 'ps1' || v === 'psx' || v === 'playstation' || v === 'pcsx_rearmed' || v === 'mednafen_psx_hw') return 'ps1';
    if (v === 'sega' || v === 'segamd' || v === 'megadrive' || v === 'genesis' || v === 'genesis_plus_gx') return 'sega';
    if (v === 'n64' || v === 'mupen64plus_next' || v === 'parallel_n64') return 'n64';
    if (v === 'neogeo' || v === 'arcade' || v === 'fbneo' || v === 'fba') return 'neogeo';
    if (v === 'psp' || v === 'ppsspp') return 'psp';
    if (v === 'dreamcast' || v === 'dc' || v === 'flycast' || v === 'reicast') return 'dreamcast';
    if (v === 'nes' || v === 'fceumm' || v === 'nestopia') return 'nes';
    if (v === 'snes' || v === 'snes9x') return 'snes';
    return v;
  }

  function safeDecode(str) {
    var out = String(str || '');
    for (var i = 0; i < 2; i++) {
      try {
        var decoded = decodeURIComponent(out);
        if (decoded === out) break;
        out = decoded;
      } catch (_) {
        break;
      }
    }
    return out;
  }

  function deriveGameId(rom, name, title) {
    var romStr = typeof rom === 'string' ? rom.trim() : '';
    if (romStr && !/^blob:/i.test(romStr)) {
      var clean = romStr.split('#')[0].split('?')[0];
      var parts = clean.split(/[\\/]/);
      var base = parts[parts.length - 1] || '';
      base = safeDecode(base).trim().replace(/\s+/g, ' ').toLowerCase();
      if (base) return base;
    }
    var fallback = String(name || title || 'unknown');
    return safeDecode(fallback).trim().replace(/\s+/g, ' ').toLowerCase() || 'unknown';
  }

  function normalizeGameDescriptor(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var consoleId = normalizeConsole(raw.console);
    var gameId = deriveGameId(raw.rom, raw.name, raw.title);
    var gameKey = consoleId + '::' + gameId;
    return {
      consoleId: consoleId,
      consoleLabel: CONSOLE_LABELS[consoleId] || consoleId.toUpperCase(),
      gameId: gameId,
      gameKey: gameKey,
      title: String(raw.title || raw.name || 'Jogo').trim(),
      name: String(raw.name || raw.title || 'Jogo').trim(),
      rom: String(raw.rom || ''),
      cover: String(raw.cover || ''),
      frameId: raw.frameId !== undefined ? String(raw.frameId) : 'game-frame',
      supportsSave: raw.supportsSave !== false,
      saveUnsupportedReason: String(raw.saveUnsupportedReason || '')
    };
  }

  function isSaveUnsupported() {
    return !!(currentGame && currentGame.supportsSave === false);
  }

  function getSaveUnsupportedMessage() {
    return (currentGame && currentGame.saveUnsupportedReason) || 'Este jogo não suporta save state.';
  }

  function makeSlotKey(gameKey, slot) {
    return gameKey + '::slot' + slot;
  }

  function getActiveFrame() {
    if (currentGame && currentGame.frameId) {
      var byId = document.getElementById(currentGame.frameId);
      if (byId) return byId;
    }
    return document.getElementById('game-frame') || document.getElementById('emulator-frame') || null;
  }

  /* ------------------------------------------------------------------------
   * Utilitários de formatação, escape, CRC32 e Base64 em chunks
   * ------------------------------------------------------------------------ */
  function escapeHtml(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function formatDateTime(ts, shortYear) {
    if (!ts) return '';
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    var datePart = shortYear
      ? pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1)
      : pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear();
    return datePart + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function formatBytes(n) {
    var num = Number(n) || 0;
    if (num < 1024) return num + ' B';
    if (num < 1024 * 1024) return (num / 1024).toFixed(1) + ' KB';
    return (num / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function slugify(str) {
    return String(str || 'jogo')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'jogo';
  }

  var CRC32_TABLE = (function () {
    var table = new Uint32Array(256);
    for (var i = 0; i < 256; i++) {
      var c = i;
      for (var k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[i] = c >>> 0;
    }
    return table;
  })();

  function crc32Hex(bytes) {
    var crc = 0xffffffff;
    for (var i = 0; i < bytes.length; i++) {
      crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
  }

  function bytesToBase64(bytes) {
    var chunkSize = 0x8000;
    var parts = [];
    for (var i = 0; i < bytes.length; i += chunkSize) {
      var sub = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
      parts.push(String.fromCharCode.apply(null, sub));
    }
    return btoa(parts.join(''));
  }

  function base64ToBytes(b64) {
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }

  function toUint8Array(val) {
    if (!val) return null;
    if (val instanceof Uint8Array) return val;
    if (val instanceof ArrayBuffer) return new Uint8Array(val);
    if (ArrayBuffer.isView(val)) {
      return new Uint8Array(val.buffer, val.byteOffset, val.byteLength);
    }
    return null;
  }

  function isQuotaError(err) {
    if (!err) return false;
    return (
      err.name === 'QuotaExceededError' ||
      err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      err.code === 22 ||
      err.code === 1014
    );
  }

  /* ------------------------------------------------------------------------
   * IndexedDB (continue_saves_db_v1)
   * ------------------------------------------------------------------------ */
  function markDbUnavailable(reason) {
    dbUnavailable = true;
    dbUnavailableReason =
      reason ||
      'Armazenamento local (IndexedDB) indisponível nesta aba/navegador (ex.: modo anônimo restrito). Você ainda pode jogar normalmente, mas os saves não serão gravados.';
  }

  function openDB() {
    if (dbUnavailable) {
      return Promise.reject(new Error(dbUnavailableReason));
    }
    if (dbPromise) return dbPromise;

    dbPromise = new Promise(function (resolve, reject) {
      try {
        var idb = window.indexedDB;
        if (!idb || typeof idb.open !== 'function') {
          dbPromise = null;
          markDbUnavailable();
          reject(new Error(dbUnavailableReason));
          return;
        }
        var req = idb.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = function (event) {
          var db = event.target.result;
          if (!db.objectStoreNames.contains('slots')) {
            var store = db.createObjectStore('slots', { keyPath: 'key' });
            store.createIndex('byGame', 'gameKey', { unique: false });
          }
          if (!db.objectStoreNames.contains('sram')) {
            db.createObjectStore('sram', { keyPath: 'key' });
          }
        };
        req.onsuccess = function () {
          resolve(req.result);
        };
        req.onerror = function () {
          dbPromise = null;
          markDbUnavailable();
          reject(new Error(dbUnavailableReason));
        };
        req.onblocked = function () {
          dbPromise = null;
          reject(new Error('O banco de saves está temporariamente bloqueado por outra aba.'));
        };
      } catch (_) {
        dbPromise = null;
        markDbUnavailable();
        reject(new Error(dbUnavailableReason));
      }
    });
    return dbPromise;
  }

  function dbGetSlotsByGame(gameKey) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        try {
          var tx = db.transaction('slots', 'readonly');
          var index = tx.objectStore('slots').index('byGame');
          var req = index.getAll(IDBKeyRange.only(gameKey));
          req.onsuccess = function () {
            resolve(Array.isArray(req.result) ? req.result : []);
          };
          req.onerror = function () {
            reject(req.error);
          };
        } catch (err) {
          reject(err);
        }
      });
    });
  }

  function dbPutSlot(record) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        try {
          var tx = db.transaction('slots', 'readwrite');
          var store = tx.objectStore('slots');
          var req = store.put(record);
          req.onsuccess = function () { resolve(true); };
          req.onerror = function () { reject(req.error); };
          tx.onerror = function () { reject(tx.error || req.error); };
          tx.onabort = function () { reject(tx.error || new Error('Transação abortada ao gravar save.')); };
        } catch (err) {
          reject(err);
        }
      });
    });
  }

  function dbDeleteSlot(key) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        try {
          var tx = db.transaction('slots', 'readwrite');
          var req = tx.objectStore('slots').delete(key);
          req.onsuccess = function () { resolve(true); };
          req.onerror = function () { reject(req.error); };
        } catch (err) {
          reject(err);
        }
      });
    });
  }

  /* ------------------------------------------------------------------------
   * Mensageria com o iframe (player-save-bridge.js)
   * ------------------------------------------------------------------------ */
  function sendToFrame(frame, payload, timeoutMs, transfer) {
    return new Promise(function (resolve, reject) {
      if (!frame || !frame.contentWindow || !frame.src || frame.src === 'about:blank') {
        reject(new Error('Emulador não está aberto.'));
        return;
      }
      var requestId = 'csave_' + (++reqSeq) + '_' + Date.now();
      var fullPayload = Object.assign({}, payload, { requestId: requestId });
      var timer = setTimeout(function () {
        delete pendingRequests[requestId];
        reject(new Error('Tempo esgotado aguardando resposta do emulador.'));
      }, timeoutMs || BRIDGE_TIMEOUT_MS);

      pendingRequests[requestId] = {
        resolve: function (res) {
          clearTimeout(timer);
          resolve(res);
        },
        reject: function (err) {
          clearTimeout(timer);
          reject(err);
        }
      };

      try {
        if (transfer && transfer.length) {
          frame.contentWindow.postMessage(fullPayload, '*', transfer);
        } else {
          frame.contentWindow.postMessage(fullPayload, '*');
        }
      } catch (err) {
        clearTimeout(timer);
        delete pendingRequests[requestId];
        reject(err);
      }
    });
  }

  window.addEventListener('message', function (event) {
    var data = event && event.data;
    if (!data || typeof data.type !== 'string' || !data.requestId) return;
    var entry = pendingRequests[data.requestId];
    if (!entry) return;
    delete pendingRequests[data.requestId];
    entry.resolve(data);
  });

  function pingBridge(timeoutMs) {
    var frame = getActiveFrame();
    if (!frame) return Promise.resolve(null);
    return sendToFrame(frame, { type: 'continue:ping-save-bridge' }, timeoutMs || 1500)
      .then(function (res) {
        bridgeInfo = res;
        return res;
      })
      .catch(function () {
        return null;
      });
  }

  /* ------------------------------------------------------------------------
   * Helpers de slots & DOM
   * ------------------------------------------------------------------------ */
  function getLatestSlot() {
    var best = null;
    for (var s = 1; s <= 3; s++) {
      var rec = currentSlots[s];
      if (rec && (!best || (rec.updatedAt || 0) > (best.updatedAt || 0))) {
        best = rec;
      }
    }
    return best;
  }

  function getPanelEl() {
    var el = document.getElementById('continue-save-panel');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'continue-save-panel';
    el.className = 'continue-save-panel';
    el.setAttribute('hidden', '');
    el.setAttribute('aria-hidden', 'true');
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'false');
    el.setAttribute('aria-label', 'Saves do jogo');
    document.body.appendChild(el);
    return el;
  }

  function getBannerEl() {
    var existing = document.getElementById('continue-resume-banner');
    if (existing) return existing;
    var panel = getPanelEl();
    var banner = document.createElement('div');
    banner.id = 'continue-resume-banner';
    banner.className = 'continue-resume-banner';
    banner.setAttribute('hidden', '');
    banner.setAttribute('role', 'region');
    banner.setAttribute('aria-label', 'Continuar de onde parei');
    if (panel && panel.parentNode) {
      panel.parentNode.insertBefore(banner, panel);
    } else {
      document.body.appendChild(banner);
    }
    return banner;
  }

  function syncSaveButtons(isOpen) {
    var btns = document.querySelectorAll('[data-open-save-panel]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      btns[i].classList.toggle('save-open', !!isOpen);
    }
  }

  function setStatus(kind, text) {
    statusMsg = text ? { kind: kind || 'info', text: String(text) } : null;
    if (panelOpen) renderPanel();
  }

  function loadSlotsForCurrentGame() {
    currentSlots = { 1: null, 2: null, 3: null };
    if (!currentGame || isSaveUnsupported()) return Promise.resolve(currentSlots);
    if (dbUnavailable) {
      statusMsg = { kind: 'warn', text: dbUnavailableReason };
      return Promise.resolve(currentSlots);
    }
    var requestedKey = currentGame.gameKey;
    return dbGetSlotsByGame(requestedKey)
      .then(function (list) {
        if (!currentGame || currentGame.gameKey !== requestedKey) {
          return currentSlots;
        }
        var map = { 1: null, 2: null, 3: null };
        for (var i = 0; i < list.length; i++) {
          var rec = list[i];
          if (rec && (rec.slot === 1 || rec.slot === 2 || rec.slot === 3)) {
            map[rec.slot] = rec;
          }
        }
        currentSlots = map;
        return map;
      })
      .catch(function (err) {
        if (dbUnavailable) {
          statusMsg = { kind: 'warn', text: dbUnavailableReason };
        } else if (err && err.message) {
          statusMsg = { kind: 'error', text: err.message };
        }
        return currentSlots;
      });
  }

  /* ------------------------------------------------------------------------
   * Banner "Continuar de onde parei"
   * ------------------------------------------------------------------------ */
  function hideBanner() {
    var banner = document.getElementById('continue-resume-banner');
    if (banner) {
      banner.setAttribute('hidden', '');
      banner.innerHTML = '';
    }
  }

  function renderBanner() {
    if (!currentGame || isSaveUnsupported() || dbUnavailable || bannerDismissedForKey === currentGame.gameKey) {
      hideBanner();
      return;
    }
    var latest = getLatestSlot();
    if (!latest) {
      hideBanner();
      return;
    }
    var banner = getBannerEl();
    var when = formatDateTime(latest.updatedAt, true);
    banner.innerHTML =
      '<div class="continue-resume-info">' +
        '<span class="continue-resume-dot" aria-hidden="true"></span>' +
        '<span class="continue-resume-text">Save encontrado (<strong>Slot ' + latest.slot + '</strong> · ' + escapeHtml(when) + ')</span>' +
      '</div>' +
      '<div class="continue-resume-actions">' +
        '<button type="button" class="continue-resume-btn" data-csave-banner-resume="' + latest.slot + '">▶ Continuar de onde parei</button>' +
        '<button type="button" class="continue-resume-dismiss" data-csave-banner-dismiss aria-label="Fechar aviso">✕</button>' +
      '</div>';
    banner.removeAttribute('hidden');
  }

  function waitForEmulatorReady(token, maxWaitMs) {
    var deadline = Date.now() + (maxWaitMs || 30000);
    return new Promise(function (resolve, reject) {
      function tick() {
        if (token !== activeResumeToken || !currentGame) {
          reject(new Error('Operação cancelada.'));
          return;
        }
        pingBridge(1200).then(function (info) {
          if (token !== activeResumeToken || !currentGame) {
            reject(new Error('Operação cancelada.'));
            return;
          }
          if (info && info.ready) {
            resolve(info);
            return;
          }
          if (Date.now() >= deadline) {
            reject(new Error('O emulador demorou para responder. Tente novamente pelo botão 💾 Save.'));
            return;
          }
          setTimeout(tick, 450);
        });
      }
      tick();
    });
  }

  function handleBannerResume(slotNum) {
    if (!currentGame) return;
    var rec = currentSlots[slotNum] || getLatestSlot();
    if (!rec) {
      hideBanner();
      return;
    }
    var btn = document.querySelector('[data-csave-banner-resume]');
    if (btn) {
      btn.disabled = true;
      btn.textContent = '⏳ Aguardando emulador…';
    }
    var token = ++activeResumeToken;
    waitForEmulatorReady(token, 30000)
      .then(function () {
        if (btn) btn.textContent = '⏳ Carregando save…';
        return executeLoadSlot(rec.slot, true);
      })
      .then(function (ok) {
        if (ok) {
          bannerDismissedForKey = currentGame ? currentGame.gameKey : '';
          hideBanner();
        } else if (btn) {
          btn.disabled = false;
          btn.textContent = '▶ Continuar de onde parei';
        }
      })
      .catch(function (err) {
        if (btn) {
          btn.disabled = false;
          btn.textContent = '▶ Continuar de onde parei';
        }
        if (currentGame && err && err.message && err.message !== 'Operação cancelada.') {
          open();
          setStatus('error', err.message);
        }
      });
  }

  /* ------------------------------------------------------------------------
   * Ações de Save / Load / Delete / Export / Import
   * ------------------------------------------------------------------------ */
  function validateSlotRecordForCurrentGame(rec) {
    if (!currentGame) return 'Nenhum jogo aberto no momento.';
    if (!rec || typeof rec !== 'object') return 'Save não encontrado.';
    var bytes = toUint8Array(rec.state);
    if (!bytes || bytes.byteLength === 0) {
      return 'Save corrompido ou incompleto (dados ausentes). Não foi possível carregar.';
    }
    if (normalizeConsole(rec.console) !== currentGame.consoleId || rec.gameId !== currentGame.gameId) {
      return 'Incompatibilidade: este save pertence a outro jogo ou console.';
    }
    if (bridgeInfo && bridgeInfo.core && rec.core) {
      var c1 = String(bridgeInfo.core).toLowerCase();
      var c2 = String(rec.core).toLowerCase();
      if (c1 !== c2) {
        return 'Incompatibilidade de core: save gravado no core "' + rec.core + '", mas o emulador atual usa "' + bridgeInfo.core + '".';
      }
    }
    return null;
  }

  function executeSaveSlot(slotNum) {
    if (!currentGame || busyAction) return Promise.resolve(false);
    if (isSaveUnsupported()) {
      setStatus('warn', getSaveUnsupportedMessage());
      return Promise.resolve(false);
    }
    if (dbUnavailable) {
      setStatus('warn', dbUnavailableReason);
      return Promise.resolve(false);
    }

    busyAction = true;
    pendingConfirm = null;
    setStatus('info', 'Salvando no Slot ' + slotNum + '…');

    var frame = getActiveFrame();
    return sendToFrame(frame, { type: 'continue:save-capture' }, BRIDGE_TIMEOUT_MS)
      .then(function (res) {
        if (!res || !res.ok) {
          throw new Error((res && res.error) || 'Não foi possível capturar o save do emulador.');
        }
        var stateBytes = toUint8Array(res.state);
        if (!stateBytes || stateBytes.byteLength === 0) {
          throw new Error('O emulador retornou dados de save vazios.');
        }
        var record = {
          key: makeSlotKey(currentGame.gameKey, slotNum),
          gameKey: currentGame.gameKey,
          console: currentGame.consoleId,
          gameId: currentGame.gameId,
          slot: slotNum,
          gameName: currentGame.title,
          core: String(res.core || (bridgeInfo && bridgeInfo.core) || currentGame.consoleId),
          coreVersion: String(res.coreVersion || (bridgeInfo && bridgeInfo.coreVersion) || 'stable'),
          updatedAt: Date.now(),
          thumbnail: typeof res.thumbnail === 'string' ? res.thumbnail : '',
          size: stateBytes.byteLength,
          state: stateBytes
        };
        return dbPutSlot(record).then(function () {
          currentSlots[slotNum] = record;
          setStatus('success', 'Slot ' + slotNum + ' salvo com sucesso (' + formatBytes(record.size) + ').');
          return true;
        });
      })
      .catch(function (err) {
        if (dbUnavailable) {
          setStatus('warn', dbUnavailableReason);
        } else if (isQuotaError(err)) {
          setStatus(
            'error',
            'Espaço de armazenamento cheio (QuotaExceededError). Apague slots antigos ou use Exportar para fazer backup antes de salvar.'
          );
        } else {
          setStatus('error', (err && err.message) ? err.message : 'Erro ao salvar o jogo.');
        }
        return false;
      })
      .finally(function () {
        busyAction = false;
        if (panelOpen) renderPanel();
      });
  }

  function executeLoadSlot(slotNum, fromBanner) {
    if (!currentGame || busyAction) return Promise.resolve(false);
    if (isSaveUnsupported()) {
      setStatus('warn', getSaveUnsupportedMessage());
      return Promise.resolve(false);
    }
    var rec = currentSlots[slotNum];
    var validationError = validateSlotRecordForCurrentGame(rec);
    if (validationError) {
      if (fromBanner) open();
      setStatus('error', validationError);
      return Promise.resolve(false);
    }

    busyAction = true;
    pendingConfirm = null;
    if (panelOpen) setStatus('info', 'Carregando Slot ' + slotNum + '…');

    var rawBytes = toUint8Array(rec.state);
    var copy = new Uint8Array(rawBytes.byteLength);
    copy.set(rawBytes);

    var frame = getActiveFrame();
    return sendToFrame(
      frame,
      { type: 'continue:save-load', state: copy },
      BRIDGE_TIMEOUT_MS,
      [copy.buffer]
    )
      .then(function (res) {
        if (!res || !res.ok) {
          throw new Error((res && res.error) || 'Não foi possível carregar o save.');
        }
        statusMsg = { kind: 'success', text: 'Slot ' + slotNum + ' carregado!' };
        if (panelOpen) {
          close();
        }
        return true;
      })
      .catch(function (err) {
        if (fromBanner) open();
        if (dbUnavailable) {
          setStatus('warn', dbUnavailableReason);
        } else {
          setStatus('error', (err && err.message) ? err.message : 'Erro ao carregar o save.');
        }
        return false;
      })
      .finally(function () {
        busyAction = false;
        if (panelOpen) renderPanel();
      });
  }

  function executeDeleteSlot(slotNum) {
    if (!currentGame || busyAction) return Promise.resolve(false);
    if (isSaveUnsupported()) {
      setStatus('warn', getSaveUnsupportedMessage());
      return Promise.resolve(false);
    }
    if (dbUnavailable) {
      setStatus('warn', dbUnavailableReason);
      return Promise.resolve(false);
    }
    busyAction = true;
    pendingConfirm = null;
    var key = makeSlotKey(currentGame.gameKey, slotNum);
    return dbDeleteSlot(key)
      .then(function () {
        currentSlots[slotNum] = null;
        setStatus('success', 'Slot ' + slotNum + ' apagado.');
        if (!getLatestSlot()) hideBanner();
        return true;
      })
      .catch(function (err) {
        if (dbUnavailable) {
          setStatus('warn', dbUnavailableReason);
        } else {
          setStatus('error', (err && err.message) ? err.message : 'Erro ao apagar o slot.');
        }
        return false;
      })
      .finally(function () {
        busyAction = false;
        if (panelOpen) renderPanel();
      });
  }

  function executeExportSlot(slotNum) {
    if (!currentGame) return;
    if (isSaveUnsupported()) {
      setStatus('warn', getSaveUnsupportedMessage());
      return;
    }
    var rec = currentSlots[slotNum];
    var bytes = rec ? toUint8Array(rec.state) : null;
    if (!rec || !bytes || bytes.byteLength === 0) {
      setStatus('error', 'Slot ' + slotNum + ' está vazio ou corrompido.');
      return;
    }

    try {
      var now = new Date();
      var dateStr = now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());
      var fileName =
        slugify(rec.console || currentGame.consoleId) +
        '-' +
        slugify(rec.gameName || currentGame.title) +
        '-slot' +
        slotNum +
        '-' +
        dateStr +
        '.csave.json';

      var payload = {
        format: BACKUP_FORMAT,
        console: rec.console || currentGame.consoleId,
        gameId: rec.gameId || currentGame.gameId,
        gameKey: rec.gameKey || currentGame.gameKey,
        gameName: rec.gameName || currentGame.title,
        core: rec.core || currentGame.consoleId,
        coreVersion: rec.coreVersion || 'stable',
        slot: slotNum,
        updatedAt: rec.updatedAt || Date.now(),
        thumbnail: rec.thumbnail || '',
        byteLength: bytes.byteLength,
        checksum: crc32Hex(bytes),
        stateBase64: bytesToBase64(bytes)
      };

      var blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () {
        try { URL.revokeObjectURL(url); } catch (_) {}
      }, 2000);

      setStatus('success', 'Backup do Slot ' + slotNum + ' exportado (' + fileName + ').');
    } catch (err) {
      setStatus('error', 'Falha ao exportar backup: ' + ((err && err.message) || 'erro desconhecido'));
    }
  }

  function handleImportFile(file) {
    if (!file || !currentGame) return;
    if (isSaveUnsupported()) {
      setStatus('warn', getSaveUnsupportedMessage());
      return;
    }
    if (dbUnavailable) {
      setStatus('warn', dbUnavailableReason);
      return;
    }

    var reader = new FileReader();
    reader.onerror = function () {
      setStatus('error', 'Não foi possível ler o arquivo selecionado.');
    };
    reader.onload = function () {
      var parsed;
      try {
        parsed = JSON.parse(String(reader.result || ''));
      } catch (_) {
        setStatus('error', 'Arquivo inválido: não é um JSON de backup válido.');
        return;
      }

      if (!parsed || typeof parsed !== 'object' || parsed.format !== BACKUP_FORMAT) {
        setStatus('error', 'Formato de backup inválido ou não suportado (esperado "' + BACKUP_FORMAT + '").');
        return;
      }

      if (typeof parsed.stateBase64 !== 'string' || !parsed.stateBase64.length) {
        setStatus('error', 'Backup corrompido: dados de save ausentes.');
        return;
      }

      var bytes;
      try {
        bytes = base64ToBytes(parsed.stateBase64);
      } catch (_) {
        setStatus('error', 'Backup corrompido: falha ao decodificar os dados (Base64 inválido).');
        return;
      }

      if (!bytes.byteLength || (typeof parsed.byteLength === 'number' && bytes.byteLength !== parsed.byteLength)) {
        setStatus('error', 'Backup corrompido: tamanho dos dados não confere com o arquivo.');
        return;
      }

      if (typeof parsed.checksum !== 'string' || crc32Hex(bytes) !== parsed.checksum.toLowerCase()) {
        setStatus('error', 'Backup corrompido: checksum inválido (arquivo alterado ou incompleto).');
        return;
      }

      var fileConsole = normalizeConsole(parsed.console);
      var fileGameId = String(parsed.gameId || '').trim().toLowerCase();
      if (fileConsole !== currentGame.consoleId || fileGameId !== currentGame.gameId) {
        var otherLabel = CONSOLE_LABELS[fileConsole] || fileConsole.toUpperCase();
        var otherName = parsed.gameName || fileGameId || 'outro jogo';
        setStatus(
          'error',
          'Backup recusado por incompatibilidade: este arquivo é de "' +
            otherName +
            '" (' +
            otherLabel +
            '), diferente do jogo aberto agora.'
        );
        return;
      }

      if (bridgeInfo && bridgeInfo.core && parsed.core) {
        if (String(bridgeInfo.core).toLowerCase() !== String(parsed.core).toLowerCase()) {
          setStatus(
            'error',
            'Backup recusado por incompatibilidade de core: arquivo do core "' +
              parsed.core +
              '", mas o emulador usa "' +
              bridgeInfo.core +
              '".'
          );
          return;
        }
      }

      var destSlot = importTargetSlot === 'auto'
        ? (parsed.slot === 1 || parsed.slot === 2 || parsed.slot === 3 ? parsed.slot : 1)
        : Number(importTargetSlot);
      if (destSlot !== 1 && destSlot !== 2 && destSlot !== 3) destSlot = 1;

      var record = {
        key: makeSlotKey(currentGame.gameKey, destSlot),
        gameKey: currentGame.gameKey,
        console: currentGame.consoleId,
        gameId: currentGame.gameId,
        slot: destSlot,
        gameName: currentGame.title,
        core: String(parsed.core || (bridgeInfo && bridgeInfo.core) || currentGame.consoleId),
        coreVersion: String(parsed.coreVersion || 'stable'),
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
        thumbnail: typeof parsed.thumbnail === 'string' ? parsed.thumbnail : '',
        size: bytes.byteLength,
        state: bytes
      };

      busyAction = true;
      renderPanel();
      dbPutSlot(record)
        .then(function () {
          currentSlots[destSlot] = record;
          setStatus('success', 'Backup importado com sucesso no Slot ' + destSlot + '!');
        })
        .catch(function (err) {
          if (dbUnavailable) {
            setStatus('warn', dbUnavailableReason);
          } else if (isQuotaError(err)) {
            setStatus(
              'error',
              'Espaço de armazenamento cheio (QuotaExceededError). Apague slots antigos antes de importar.'
            );
          } else {
            setStatus('error', (err && err.message) ? err.message : 'Erro ao importar backup.');
          }
        })
        .finally(function () {
          busyAction = false;
          if (panelOpen) renderPanel();
        });
    };
    reader.readAsText(file);
  }

  /* ------------------------------------------------------------------------
   * Renderização do Painel de Save (#continue-save-panel)
   * ------------------------------------------------------------------------ */
  function renderSlotCard(slotNum, latestSlotNum) {
    var rec = currentSlots[slotNum];
    var occupied = Boolean(rec);
    var isLatest = occupied && latestSlotNum === slotNum;
    var confirming = pendingConfirm && pendingConfirm.slot === slotNum ? pendingConfirm : null;

    var thumbHtml;
    if (occupied && rec.thumbnail) {
      thumbHtml = '<img class="csave-thumb" src="' + escapeHtml(rec.thumbnail) + '" alt="Miniatura do Slot ' + slotNum + '" loading="lazy">';
    } else if (occupied && currentGame && currentGame.cover) {
      thumbHtml = '<img class="csave-thumb" src="' + escapeHtml(currentGame.cover) + '" alt="Capa do jogo" loading="lazy">';
    } else {
      thumbHtml =
        '<div class="csave-thumb-empty">' +
          '<span class="csave-thumb-empty-icon" aria-hidden="true">💾</span>' +
          '<span>' + (occupied ? 'Sem prévia' : 'Slot vazio') + '</span>' +
        '</div>';
    }

    var metaHtml = occupied
      ? '<span>' + escapeHtml(formatDateTime(rec.updatedAt, false)) + '</span><span>' + escapeHtml(formatBytes(rec.size)) + '</span>'
      : '<span class="csave-card-meta-empty">Vazio</span><span>—</span>';

    var confirmHtml = '';
    if (confirming) {
      var isDel = confirming.type === 'delete';
      var promptText = isDel
        ? 'Apagar o Slot ' + slotNum + '? Esta ação não pode ser desfeita.'
        : 'Sobrescrever o save atual do Slot ' + slotNum + '?';
      confirmHtml =
        '<div class="csave-confirm-bar' + (isDel ? ' csave-confirm-bar--danger' : '') + '">' +
          '<div>' + escapeHtml(promptText) + '</div>' +
          '<div class="csave-confirm-actions">' +
            '<button type="button" class="csave-btn csave-btn--confirm" data-csave-confirm-yes="' + slotNum + '" data-csave-confirm-type="' + confirming.type + '"' + (busyAction ? ' disabled' : '') + '>Confirmar</button>' +
            '<button type="button" class="csave-btn csave-btn--cancel" data-csave-confirm-no' + (busyAction ? ' disabled' : '') + '>Cancelar</button>' +
          '</div>' +
        '</div>';
    }

    var unsupported = isSaveUnsupported();
    var disableSave = busyAction || unsupported;
    var disableDelete = busyAction || dbUnavailable || !occupied || unsupported;
    var disableLoad = busyAction || !occupied || unsupported;
    var disableExport = !occupied || unsupported;

    return (
      '<div class="csave-card' + (occupied ? ' csave-card--occupied' : '') + (isLatest ? ' csave-card--latest' : '') + '">' +
        '<div class="csave-thumb-wrap">' +
          thumbHtml +
          '<span class="csave-slot-badge">SLOT ' + slotNum + '</span>' +
          (isLatest ? '<span class="csave-latest-pill">Recente</span>' : '') +
        '</div>' +
        '<div class="csave-card-body">' +
          '<div class="csave-card-meta">' + metaHtml + '</div>' +
          confirmHtml +
          '<div class="csave-actions">' +
            '<button type="button" class="csave-btn csave-btn--save" data-csave-save="' + slotNum + '"' + (disableSave ? ' disabled' : '') + '>💾 Salvar</button>' +
            '<button type="button" class="csave-btn csave-btn--load" data-csave-load="' + slotNum + '"' + (disableLoad ? ' disabled' : '') + '>▶ Continuar</button>' +
            '<button type="button" class="csave-btn csave-btn--danger" data-csave-delete="' + slotNum + '"' + (disableDelete ? ' disabled' : '') + '>🗑 Apagar</button>' +
            '<button type="button" class="csave-btn" data-csave-export="' + slotNum + '"' + (disableExport ? ' disabled' : '') + '>⬇ Exportar</button>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderPanel() {
    var panel = getPanelEl();
    if (!panel) return;

    var unsupported = isSaveUnsupported();
    var gameTitle = currentGame ? currentGame.title : 'Nenhum jogo ativo';
    var consoleLabel = currentGame ? currentGame.consoleLabel : 'SAVE';
    var latest = unsupported ? null : getLatestSlot();
    var latestNum = latest ? latest.slot : 0;

    var activeStatus = statusMsg;
    if (!activeStatus && unsupported) {
      activeStatus = { kind: 'warn', text: getSaveUnsupportedMessage() };
    } else if (!activeStatus && dbUnavailable) {
      activeStatus = { kind: 'warn', text: dbUnavailableReason };
    }

    var statusHtml = activeStatus
      ? '<div class="csave-status csave-status--' + escapeHtml(activeStatus.kind) + '" role="status">' + escapeHtml(activeStatus.text) + '</div>'
      : '<div class="csave-status" hidden></div>';

    var quickResumeHtml = latest
      ? '<div class="csave-quick-resume">' +
          '<div class="csave-quick-meta">' +
            '<span class="csave-quick-label">Último save disponível</span>' +
            '<span class="csave-quick-sub">Slot ' + latest.slot + ' · ' + escapeHtml(formatDateTime(latest.updatedAt, false)) + ' · ' + escapeHtml(formatBytes(latest.size)) + '</span>' +
          '</div>' +
          '<button type="button" class="csave-quick-btn" data-csave-load="' + latest.slot + '"' + (busyAction ? ' disabled' : '') + '>▶ Continuar de onde parei</button>' +
        '</div>'
      : '<div class="csave-quick-resume" hidden></div>';

    var slotsHtml =
      '<div class="csave-slots-grid">' +
        renderSlotCard(1, latestNum) +
        renderSlotCard(2, latestNum) +
        renderSlotCard(3, latestNum) +
      '</div>';

    panel.innerHTML =
      '<div class="csave-inner">' +
        '<div class="csave-header">' +
          '<div class="csave-title-group">' +
            '<div class="csave-kicker">' +
              '<span class="csave-console-badge">' + escapeHtml(consoleLabel) + '</span>' +
              '<span>// GERENCIADOR DE SAVES</span>' +
            '</div>' +
            '<h4 class="csave-game-title">' + escapeHtml(gameTitle) + '</h4>' +
          '</div>' +
          '<button type="button" class="csave-close-btn" data-csave-close>✕ Voltar ao jogo</button>' +
        '</div>' +
        statusHtml +
        quickResumeHtml +
        slotsHtml +
        '<div class="csave-footer">' +
          '<div class="csave-import-group">' +
            '<select class="csave-select" data-csave-import-target aria-label="Slot de destino da importação"' + (unsupported ? ' disabled' : '') + '>' +
              '<option value="auto"' + (importTargetSlot === 'auto' ? ' selected' : '') + '>Destino: Auto (do backup)</option>' +
              '<option value="1"' + (importTargetSlot === '1' ? ' selected' : '') + '>Destino: Slot 1</option>' +
              '<option value="2"' + (importTargetSlot === '2' ? ' selected' : '') + '>Destino: Slot 2</option>' +
              '<option value="3"' + (importTargetSlot === '3' ? ' selected' : '') + '>Destino: Slot 3</option>' +
            '</select>' +
            '<button type="button" class="csave-btn" data-csave-import-trigger' + (busyAction || unsupported ? ' disabled' : '') + '>⬆ Importar backup</button>' +
            '<input type="file" id="csave-import-input" accept=".json,.csave.json,application/json" hidden>' +
          '</div>' +
          '<p class="csave-note">Saves ficam salvos neste navegador/aparelho. Use Exportar para fazer backup.</p>' +
        '</div>' +
      '</div>';
  }

  /* ------------------------------------------------------------------------
   * API Pública: window.ContinueSaveUI = { open, close, toggle, refresh }
   * ------------------------------------------------------------------------ */
  function open() {
    window.__continuePendingOpenSavePanel = false;
    if (!currentGame && window.__continueCurrentGame) {
      currentGame = normalizeGameDescriptor(window.__continueCurrentGame);
    }
    var panel = getPanelEl();
    panelOpen = true;
    pendingConfirm = null;
    panel.removeAttribute('hidden');
    panel.setAttribute('aria-hidden', 'false');
    panel.classList.add('open');
    syncSaveButtons(true);

    if (isSaveUnsupported()) {
      statusMsg = { kind: 'warn', text: getSaveUnsupportedMessage() };
      renderPanel();
      window.dispatchEvent(new CustomEvent('continue:save-panel-toggled', { detail: { open: true } }));
      return true;
    }

    if (dbUnavailable && !statusMsg) {
      statusMsg = { kind: 'warn', text: dbUnavailableReason };
    }

    renderPanel();

    if (currentGame) {
      Promise.all([loadSlotsForCurrentGame(), pingBridge(1500)]).then(function () {
        if (panelOpen) {
          if (dbUnavailable) {
            statusMsg = { kind: 'warn', text: dbUnavailableReason };
          } else if (bridgeInfo && bridgeInfo.ready && bridgeInfo.supportsState === false && !statusMsg) {
            statusMsg = { kind: 'warn', text: 'Save state não suportado neste core.' };
          }
          renderPanel();
        }
      });
    }

    window.dispatchEvent(new CustomEvent('continue:save-panel-toggled', { detail: { open: true } }));
    return true;
  }

  function close() {
    window.__continuePendingOpenSavePanel = false;
    var panel = document.getElementById('continue-save-panel');
    panelOpen = false;
    pendingConfirm = null;
    if (panel) {
      panel.setAttribute('hidden', '');
      panel.setAttribute('aria-hidden', 'true');
      panel.classList.remove('open');
    }
    syncSaveButtons(false);
    window.dispatchEvent(new CustomEvent('continue:save-panel-toggled', { detail: { open: false } }));
    return false;
  }

  function toggle() {
    return panelOpen ? close() : open();
  }

  function refresh() {
    if (!currentGame && window.__continueCurrentGame) {
      currentGame = normalizeGameDescriptor(window.__continueCurrentGame);
    }
    return loadSlotsForCurrentGame().then(function () {
      if (panelOpen) renderPanel();
      renderBanner();
    });
  }

  window.ContinueSaveUI = {
    open: open,
    close: close,
    toggle: toggle,
    refresh: refresh
  };

  /* ------------------------------------------------------------------------
   * Eventos delegados (Painel, Banner e Tecla Escape em fase capture)
   * ------------------------------------------------------------------------ */
  document.addEventListener('click', function (e) {
    var target = e.target;
    if (!target || !target.closest) return;

    // Botão de abrir/fechar painel de Save (#dock-save / #modal-save)
    var triggerBtn = target.closest('[data-open-save-panel]');
    if (triggerBtn) {
      e.preventDefault();
      toggle(triggerBtn);
      return;
    }

    // Banner: Continuar de onde parei
    var bannerResumeBtn = target.closest('[data-csave-banner-resume]');
    if (bannerResumeBtn) {
      e.preventDefault();
      handleBannerResume(Number(bannerResumeBtn.getAttribute('data-csave-banner-resume')));
      return;
    }

    // Banner: Dispensar
    if (target.closest('[data-csave-banner-dismiss]')) {
      e.preventDefault();
      activeResumeToken++;
      bannerDismissedForKey = currentGame ? currentGame.gameKey : '__dismissed__';
      hideBanner();
      return;
    }

    // Painel: Fechar (voltar ao jogo sem recarregar iframe)
    if (target.closest('[data-csave-close]')) {
      e.preventDefault();
      close();
      return;
    }

    // Painel: Salvar
    var saveBtn = target.closest('[data-csave-save]');
    if (saveBtn) {
      e.preventDefault();
      var slotS = Number(saveBtn.getAttribute('data-csave-save'));
      if (currentSlots[slotS]) {
        pendingConfirm = { type: 'overwrite', slot: slotS };
        renderPanel();
      } else {
        executeSaveSlot(slotS);
      }
      return;
    }

    // Painel: Carregar / Continuar
    var loadBtn = target.closest('[data-csave-load]');
    if (loadBtn) {
      e.preventDefault();
      executeLoadSlot(Number(loadBtn.getAttribute('data-csave-load')), false);
      return;
    }

    // Painel: Apagar (pede confirmação inline)
    var delBtn = target.closest('[data-csave-delete]');
    if (delBtn) {
      e.preventDefault();
      var slotD = Number(delBtn.getAttribute('data-csave-delete'));
      if (currentSlots[slotD]) {
        pendingConfirm = { type: 'delete', slot: slotD };
        renderPanel();
      }
      return;
    }

    // Painel: Confirmar ação inline
    var confirmYes = target.closest('[data-csave-confirm-yes]');
    if (confirmYes) {
      e.preventDefault();
      var slotC = Number(confirmYes.getAttribute('data-csave-confirm-yes'));
      var cType = confirmYes.getAttribute('data-csave-confirm-type');
      if (cType === 'delete') {
        executeDeleteSlot(slotC);
      } else {
        executeSaveSlot(slotC);
      }
      return;
    }

    // Painel: Cancelar confirmação inline
    if (target.closest('[data-csave-confirm-no]')) {
      e.preventDefault();
      pendingConfirm = null;
      renderPanel();
      return;
    }

    // Painel: Exportar
    var expBtn = target.closest('[data-csave-export]');
    if (expBtn) {
      e.preventDefault();
      executeExportSlot(Number(expBtn.getAttribute('data-csave-export')));
      return;
    }

    // Painel: Importar (dispara file picker)
    if (target.closest('[data-csave-import-trigger]')) {
      e.preventDefault();
      if (isSaveUnsupported()) {
        setStatus('warn', getSaveUnsupportedMessage());
        return;
      }
      if (dbUnavailable) {
        setStatus('warn', dbUnavailableReason);
        return;
      }
      var fileInput = document.getElementById('csave-import-input');
      if (fileInput) {
        fileInput.value = '';
        fileInput.click();
      }
    }
  });

  document.addEventListener('change', function (e) {
    var target = e.target;
    if (!target) return;
    if (target.matches && target.matches('[data-csave-import-target]')) {
      importTargetSlot = target.value || 'auto';
      return;
    }
    if (target.id === 'csave-import-input' && target.files && target.files[0]) {
      handleImportFile(target.files[0]);
      target.value = '';
    }
  });

  // Escape em fase CAPTURE: fecha APENAS o painel de save, nunca o jogo!
  window.addEventListener(
    'keydown',
    function (e) {
      if (e.key === 'Escape' && panelOpen) {
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
      }
    },
    true
  );

  /* ------------------------------------------------------------------------
   * Integração com o contrato da Onda 1
   * ------------------------------------------------------------------------ */
  var closeInProgress = false;
  var gameSessionToken = 0;

  window.addEventListener('continue:game-opened', function (e) {
    gameSessionToken++;
    closeInProgress = false;
    var detail = (e && e.detail) || window.__continueCurrentGame;
    currentGame = normalizeGameDescriptor(detail);
    bridgeInfo = null;
    statusMsg = null;
    pendingConfirm = null;
    bannerDismissedForKey = '';
    activeResumeToken++;
    close();
    hideBanner();

    if (!currentGame || isSaveUnsupported()) return;
    loadSlotsForCurrentGame().then(function () {
      renderBanner();
    });
  });

  window.addEventListener('continue:game-closed', function () {
    closeInProgress = false;
    activeResumeToken++;
    close();
    hideBanner();
    currentGame = null;
    currentSlots = { 1: null, 2: null, 3: null };
    bridgeInfo = null;
    statusMsg = null;
    pendingConfirm = null;
    bannerDismissedForKey = '';
  });

  // Flush de SRAM antes de fechar o iframe (timeout máximo de 500ms)
  window.__continueBeforeCloseGame = function (frame, finishClose) {
    if (closeInProgress) return;
    closeInProgress = true;
    var tokenAtClose = gameSessionToken;
    var finished = false;
    var done = function () {
      if (finished) return;
      finished = true;
      closeInProgress = false;
      clearTimeout(timer);
      if (tokenAtClose === gameSessionToken && typeof finishClose === 'function') {
        finishClose();
      }
    };

    var timer = setTimeout(done, FLUSH_CLOSE_TIMEOUT_MS);

    if (isSaveUnsupported() || !frame || !frame.contentWindow || !frame.src || frame.src === 'about:blank') {
      done();
      return;
    }

    sendToFrame(frame, { type: 'continue:flush-sram' }, FLUSH_CLOSE_TIMEOUT_MS)
      .then(done)
      .catch(done);
  };

  // Se o jogo já estiver aberto quando o script carregar
  var existingPanel = document.getElementById('continue-save-panel');
  var panelAlreadyVisible = !!(existingPanel && !existingPanel.hasAttribute('hidden'));
  if (window.__continueCurrentGame) {
    currentGame = normalizeGameDescriptor(window.__continueCurrentGame);
    if (currentGame && !isSaveUnsupported()) {
      loadSlotsForCurrentGame().then(function () {
        renderBanner();
      });
    }
  }
  if (window.__continuePendingOpenSavePanel || panelAlreadyVisible) {
    window.__continuePendingOpenSavePanel = false;
    open();
  }
})();
