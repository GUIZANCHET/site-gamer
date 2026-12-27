/* ============================================================================
 * Continue? — Player Save Bridge (Lado do iframe / emulador)
 * Comunica-se via postMessage com assets/save-manager.js e gerencia SRAM
 * automática no IndexedDB (continue_saves_db_v1, store 'sram').
 * ============================================================================ */
(function () {
  'use strict';

  if (window.__continuePlayerSaveBridgeInit) return;
  window.__continuePlayerSaveBridgeInit = true;

  var DB_NAME = 'continue_saves_db_v1';
  var DB_VERSION = 1;
  var SRAM_INTERVAL_MS = 15000;
  var BOOT_POLL_MS = 50;
  var MAX_BOOT_POLL_TICKS = 2400; // ~2 min para ROMs grandes (PS1/PSP/N64/DC)
  var SRAM_RESTORE_MAX_ATTEMPTS = 10;
  var SRAM_RESTORE_RETRY_DELAY_MS = 500;
  var THUMB_MAX_WIDTH = 320;
  var THUMB_QUALITY = 0.65;

  var dbPromise = null;
  var dbUnavailable = false;
  var sramRestoreState = 'pending'; // 'pending' | 'restoring' | 'done'
  var sramRestored = false;
  var sramRestoreAttempts = 0;
  var activeRestorePromise = null;
  var sramRestoreRetryTimer = null;
  var sramIntervalId = null;
  var lastSramSig = '';
  var lastSramPath = '';
  var bootWatcherId = null;
  var bootWatchTicks = 0;
  var saveDbHookRegistered = false;

  var preloadedSramKey = '';
  var preloadedSramPromise = null;
  var preloadedSramReady = false;
  var preloadedSramRecord = null;

  try {
    Object.defineProperty(window, '__continueSramDebug', {
      configurable: true,
      enumerable: true,
      get: function () {
        return Object.freeze({
          state: sramRestoreState,
          lastSig: lastSramSig,
          restored: sramRestored,
          path: lastSramPath,
          dbUnavailable: dbUnavailable
        });
      }
    });
  } catch (_) {}

  /* ------------------------------------------------------------------------
   * Identificação determinística de console e jogo (idêntica ao save-manager)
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

  function detectConsoleId() {
    var path = (location.pathname || '').toLowerCase();
    if (path.indexOf('snes-player') !== -1) return 'snes';
    if (path.indexOf('ps1-player') !== -1) return 'ps1';
    if (path.indexOf('sega-player') !== -1) return 'sega';
    if (path.indexOf('gameboy-player') !== -1) return 'gb';
    if (path.indexOf('gbc-player') !== -1) return 'gbc';
    if (path.indexOf('gba-player') !== -1) return 'gba';
    if (path.indexOf('n64-player') !== -1) return 'n64';
    if (path.indexOf('neogeo-player') !== -1) return 'neogeo';
    if (path.indexOf('psp-player') !== -1) return 'psp';
    if (path.indexOf('dreamcast-player') !== -1) return 'dreamcast';
    if (/(?:^|\/)player\.html$/.test(path)) return 'nes';
    return normalizeConsole(window.EJS_core);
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
    var fallback = String(name || title || document.title || 'unknown');
    return safeDecode(fallback).trim().replace(/\s+/g, ' ').toLowerCase() || 'unknown';
  }

  function getGameMeta() {
    var query = new URLSearchParams(location.search);
    var rom = query.get('rom') || (typeof window.EJS_gameUrl === 'string' ? window.EJS_gameUrl : '');
    var title = query.get('title') || window.EJS_gameName || document.title || '';
    var consoleId = detectConsoleId();
    var gameId = deriveGameId(rom, title, title);
    var gameKey = consoleId + '::' + gameId;
    return {
      consoleId: consoleId,
      gameId: gameId,
      gameKey: gameKey,
      sramKey: gameKey + '::sram',
      title: title
    };
  }

  /* ------------------------------------------------------------------------
   * IndexedDB (continue_saves_db_v1)
   * ------------------------------------------------------------------------ */
  function stopSramTimers() {
    if (sramIntervalId) {
      clearInterval(sramIntervalId);
      sramIntervalId = null;
    }
    if (sramRestoreRetryTimer) {
      clearTimeout(sramRestoreRetryTimer);
      sramRestoreRetryTimer = null;
    }
    if (bootWatcherId) {
      clearInterval(bootWatcherId);
      bootWatcherId = null;
    }
  }

  function markDbUnavailable() {
    dbUnavailable = true;
    dbPromise = null;
    stopSramTimers();
  }

  function openDB() {
    if (dbUnavailable) {
      stopSramTimers();
      return Promise.reject(new Error('IndexedDB indisponível'));
    }
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      try {
        var idb = window.indexedDB;
        if (!idb) {
          markDbUnavailable();
          reject(new Error('IndexedDB indisponível'));
          return;
        }
        var req = idb.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = function (event) {
          var db = event.target.result;
          if (!db.objectStoreNames.contains('slots')) {
            var slotsStore = db.createObjectStore('slots', { keyPath: 'key' });
            slotsStore.createIndex('byGame', 'gameKey', { unique: false });
          }
          if (!db.objectStoreNames.contains('sram')) {
            db.createObjectStore('sram', { keyPath: 'key' });
          }
        };
        req.onsuccess = function () {
          resolve(req.result);
        };
        req.onerror = function () {
          markDbUnavailable();
          reject(new Error('IndexedDB indisponível'));
        };
        req.onblocked = function () {
          dbPromise = null;
          reject(new Error('IndexedDB bloqueado'));
        };
      } catch (_) {
        markDbUnavailable();
        reject(new Error('IndexedDB indisponível'));
      }
    });
    return dbPromise;
  }

  function idbGetSram(key) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        try {
          var tx = db.transaction('sram', 'readonly');
          var store = tx.objectStore('sram');
          var req = store.get(key);
          req.onsuccess = function () { resolve(req.result || null); };
          req.onerror = function () { reject(req.error); };
        } catch (err) {
          reject(err);
        }
      });
    });
  }

  function idbPutSram(record) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        try {
          var tx = db.transaction('sram', 'readwrite');
          var store = tx.objectStore('sram');
          var req = store.put(record);
          req.onsuccess = function () { resolve(true); };
          req.onerror = function () { reject(req.error); };
        } catch (err) {
          reject(err);
        }
      });
    });
  }

  /* ------------------------------------------------------------------------
   * Helpers de bytes, hash e emulador
   * ------------------------------------------------------------------------ */
  function toStandaloneUint8Array(input) {
    if (!input) return null;
    if (input instanceof Uint8Array) {
      // Copia sempre para um buffer isolado (evita transferir WASM HEAPU8.buffer!)
      var copy = new Uint8Array(input.byteLength);
      copy.set(input);
      return copy;
    }
    if (input instanceof ArrayBuffer) {
      return new Uint8Array(input.slice(0));
    }
    if (ArrayBuffer.isView(input)) {
      var view = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
      var copy2 = new Uint8Array(view.byteLength);
      copy2.set(view);
      return copy2;
    }
    return null;
  }

  function fnv1aHash(bytes) {
    var hash = 0x811c9dc5;
    for (var i = 0; i < bytes.length; i++) {
      hash ^= bytes[i];
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16);
  }

  function getGameManager() {
    return (window.EJS_emulator && window.EJS_emulator.gameManager) || null;
  }

  function getCoreInfo() {
    var emu = window.EJS_emulator;
    var core =
      window.EJS_core ||
      (emu && emu.config && emu.config.core) ||
      (emu && emu.gameManager && emu.gameManager.core) ||
      detectConsoleId();
    var coreVersion = (emu && emu.version) || 'stable';
    return {
      core: String(core || detectConsoleId()),
      coreVersion: String(coreVersion || 'stable')
    };
  }

  function isEmulatorReady() {
    var emu = window.EJS_emulator;
    var gm = getGameManager();
    if (!emu || !gm) return false;
    if (emu.started === false) return false;
    return (
      typeof gm.getState === 'function' ||
      typeof gm.getSaveFile === 'function'
    );
  }

  function supportsState(gm) {
    if (!gm) return false;
    try {
      if (typeof gm.supportsStates === 'function') {
        return Boolean(gm.supportsStates());
      }
      if (gm.Module && typeof gm.Module._supports_states === 'function') {
        return Boolean(gm.Module._supports_states());
      }
    } catch (_) {
      return false;
    }
    return typeof gm.getState === 'function' && typeof gm.loadState === 'function';
  }

  function supportsSram(gm) {
    if (!gm) return false;
    return typeof gm.getSaveFile === 'function' && typeof gm.loadSaveFiles === 'function';
  }

  function ensureFsDir(fsObj, dirPath) {
    if (!fsObj || !dirPath) return;
    var parts = dirPath.split('/').filter(Boolean);
    var acc = '';
    for (var i = 0; i < parts.length; i++) {
      acc += '/' + parts[i];
      try {
        fsObj.mkdir(acc);
      } catch (_) {}
    }
  }

  function ensureParentDir(fsObj, filePath) {
    if (!fsObj || !filePath) return;
    var idx = filePath.lastIndexOf('/');
    if (idx <= 0) return;
    ensureFsDir(fsObj, filePath.slice(0, idx));
  }

  function getFsObj(gm) {
    if (!gm) return null;
    return gm.FS || (gm.Module && gm.Module.FS) || null;
  }

  function sramSignature(bytes) {
    if (!bytes || !bytes.byteLength) return '';
    return bytes.byteLength + ':' + fnv1aHash(bytes);
  }

  function isBlankSram(bytes) {
    if (!bytes || bytes.byteLength === 0) return true;
    var first = bytes[0];
    if (first !== 0x00 && first !== 0xff) return false;
    for (var i = 1; i < bytes.byteLength; i++) {
      if (bytes[i] !== first) return false;
    }
    return true;
  }

  function isValidSavePath(p) {
    if (!p || typeof p !== 'string') return false;
    var trimmed = p.trim();
    if (!trimmed || trimmed === '/' || trimmed.charAt(trimmed.length - 1) === '/') {
      return false;
    }
    return true;
  }

  /* ------------------------------------------------------------------------
   * Captura de miniatura (max 320px JPEG 0.65)
   * ------------------------------------------------------------------------ */
  function resizeImageToJpegDataUrl(img) {
    try {
      var w = img.naturalWidth || img.width || 0;
      var h = img.naturalHeight || img.height || 0;
      if (!w || !h) return '';
      var scale = w > THUMB_MAX_WIDTH ? THUMB_MAX_WIDTH / w : 1;
      var tw = Math.max(1, Math.round(w * scale));
      var th = Math.max(1, Math.round(h * scale));
      var off = document.createElement('canvas');
      off.width = tw;
      off.height = th;
      var ctx = off.getContext('2d');
      if (!ctx) return '';
      ctx.drawImage(img, 0, 0, tw, th);
      return off.toDataURL('image/jpeg', THUMB_QUALITY);
    } catch (_) {
      return '';
    }
  }

  function blobOrUrlToThumbnail(src, isObjectUrl) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        var out = resizeImageToJpegDataUrl(img);
        if (isObjectUrl) {
          try { URL.revokeObjectURL(src); } catch (_) {}
        }
        resolve(out);
      };
      img.onerror = function () {
        if (isObjectUrl) {
          try { URL.revokeObjectURL(src); } catch (_) {}
        }
        resolve('');
      };
      img.src = src;
    });
  }

  function captureCanvasFallback() {
    try {
      var canvas =
        document.querySelector('#game canvas') ||
        document.querySelector('#dc-canvas') ||
        document.querySelector('canvas');
      if (!canvas || !canvas.width || !canvas.height) return '';
      var scale = canvas.width > THUMB_MAX_WIDTH ? THUMB_MAX_WIDTH / canvas.width : 1;
      var tw = Math.max(1, Math.round(canvas.width * scale));
      var th = Math.max(1, Math.round(canvas.height * scale));
      var off = document.createElement('canvas');
      off.width = tw;
      off.height = th;
      var ctx = off.getContext('2d');
      if (!ctx) return '';
      ctx.drawImage(canvas, 0, 0, tw, th);
      return off.toDataURL('image/jpeg', THUMB_QUALITY);
    } catch (_) {
      return '';
    }
  }

  function captureThumbnail(gm) {
    return Promise.resolve().then(function () {
      if (gm && typeof gm.screenshot === 'function') {
        try {
          var shot = gm.screenshot();
          return Promise.resolve(shot).then(function (res) {
            if (!res) return captureCanvasFallback();
            if (typeof res === 'string' && res.indexOf('data:image/') === 0) {
              return blobOrUrlToThumbnail(res, false).then(function (t) {
                return t || captureCanvasFallback();
              });
            }
            if (res instanceof Blob) {
              var u1 = URL.createObjectURL(res);
              return blobOrUrlToThumbnail(u1, true).then(function (t) {
                return t || captureCanvasFallback();
              });
            }
            var bytes = toStandaloneUint8Array(res);
            if (bytes && bytes.byteLength > 0) {
              var blob = new Blob([bytes], { type: 'image/png' });
              var u2 = URL.createObjectURL(blob);
              return blobOrUrlToThumbnail(u2, true).then(function (t) {
                return t || captureCanvasFallback();
              });
            }
            return captureCanvasFallback();
          }).catch(function () {
            return captureCanvasFallback();
          });
        } catch (_) {
          return captureCanvasFallback();
        }
      }
      return captureCanvasFallback();
    });
  }

  /* ------------------------------------------------------------------------
   * SRAM automática (separada dos slots de save state)
   * ------------------------------------------------------------------------ */
  function preloadSram() {
    if (dbUnavailable) {
      stopSramTimers();
      preloadedSramReady = true;
      preloadedSramRecord = null;
      return Promise.resolve(null);
    }
    var meta = getGameMeta();
    if (preloadedSramPromise && preloadedSramKey === meta.sramKey) {
      return preloadedSramPromise;
    }
    preloadedSramKey = meta.sramKey;
    preloadedSramReady = false;
    preloadedSramRecord = null;

    var targetKey = meta.sramKey;
    preloadedSramPromise = idbGetSram(targetKey).then(function (record) {
      if (preloadedSramKey === targetKey) {
        preloadedSramRecord = record || null;
        preloadedSramReady = true;
      }
      return record || null;
    }).catch(function () {
      if (dbUnavailable) {
        stopSramTimers();
      }
      if (preloadedSramKey === targetKey) {
        preloadedSramRecord = null;
        preloadedSramReady = true;
      }
      return null;
    });
    return preloadedSramPromise;
  }

  function ensureSramFlushInterval() {
    if (dbUnavailable) {
      stopSramTimers();
      return;
    }
    var gm = getGameManager();
    if (!gm || !supportsSram(gm)) return;
    if (!sramIntervalId) {
      sramIntervalId = setInterval(function () {
        if (dbUnavailable) {
          stopSramTimers();
          return;
        }
        flushSram(false);
      }, SRAM_INTERVAL_MS);
    }
  }

  function scheduleRestoreRetry() {
    if (dbUnavailable || sramRestoreState === 'done') return;
    if (sramRestoreRetryTimer) return;
    sramRestoreRetryTimer = setTimeout(function () {
      sramRestoreRetryTimer = null;
      if (dbUnavailable || sramRestoreState === 'done') return;
      restoreSramOnce('retry');
    }, SRAM_RESTORE_RETRY_DELAY_MS);
  }

  function readCurrentSramBytes(gm) {
    if (!gm || !supportsSram(gm)) return null;
    try {
      // No EmulatorJS v4 e no wrapper Flycast (dreamcast-player.html),
      // getSaveFile() já chama saveSaveFiles() internamente — evita duplicação.
      var raw = gm.getSaveFile();
      var bytes = toStandaloneUint8Array(raw);
      if (bytes && bytes.byteLength > 0) {
        return bytes;
      }
    } catch (_) {}
    return null;
  }

  function applySramRecordToFs(record, trigger) {
    if (dbUnavailable) {
      stopSramTimers();
      return false;
    }
    if (sramRestoreState === 'done') {
      return false;
    }

    var savedBytes = record && record.data ? toStandaloneUint8Array(record.data) : null;
    if (!savedBytes || savedBytes.byteLength === 0 || isBlankSram(savedBytes)) {
      sramRestored = false;
      sramRestoreState = 'done';
      if (isEmulatorReady()) {
        ensureSramFlushInterval();
      }
      return false;
    }

    var gm = getGameManager();
    var fsObj = getFsObj(gm);
    var savePath = '';
    try {
      if (gm && typeof gm.getSaveFilePath === 'function') {
        savePath = gm.getSaveFilePath() || '';
      }
    } catch (_) {}

    var canWrite =
      (fsObj && typeof fsObj.writeFile === 'function') ||
      (gm && typeof gm.writeFile === 'function');

    if (!isValidSavePath(savePath) || !canWrite) {
      // savePath ou FS ainda não está pronto: não trava em 'done'.
      sramRestoreState = 'pending';
      if (isEmulatorReady() || trigger === 'retry') {
        sramRestoreAttempts++;
        if (sramRestoreAttempts < SRAM_RESTORE_MAX_ATTEMPTS) {
          scheduleRestoreRetry();
        } else {
          sramRestored = false;
          sramRestoreState = 'done';
          ensureSramFlushInterval();
        }
      }
      return false;
    }

    lastSramPath = savePath;
    var savedSig = sramSignature(savedBytes);

    // Verifica se o arquivo no Emscripten FS já tem bytes idênticos
    var existingBytes = null;
    if (fsObj) {
      try {
        var exists = false;
        if (typeof fsObj.analyzePath === 'function') {
          var info = fsObj.analyzePath(savePath);
          exists = !!(info && info.exists && (!info.object || typeof fsObj.isDir !== 'function' || !fsObj.isDir(info.object.mode)));
        }
        if (exists && typeof fsObj.readFile === 'function') {
          existingBytes = toStandaloneUint8Array(fsObj.readFile(savePath));
        }
      } catch (_) {
        existingBytes = null;
      }
    }

    if (existingBytes && existingBytes.byteLength > 0 && sramSignature(existingBytes) === savedSig) {
      lastSramSig = savedSig;
      sramRestored = true;
      sramRestoreState = 'done';
      if (isEmulatorReady()) {
        ensureSramFlushInterval();
      }
      return true;
    }

    // Escrita limpa no Emscripten FS + sincronia com IDBFS e RAM do core
    try {
      if (fsObj && typeof fsObj.unlink === 'function') {
        try { fsObj.unlink(savePath); } catch (_) {}
      }
      ensureParentDir(fsObj, savePath);
      if (fsObj && typeof fsObj.writeFile === 'function') {
        fsObj.writeFile(savePath, savedBytes);
      } else {
        gm.writeFile(savePath, savedBytes);
      }
    } catch (_) {
      sramRestoreState = 'pending';
      if (isEmulatorReady() || trigger === 'retry') {
        sramRestoreAttempts++;
        if (sramRestoreAttempts < SRAM_RESTORE_MAX_ATTEMPTS) {
          scheduleRestoreRetry();
        } else {
          sramRestored = false;
          sramRestoreState = 'done';
          ensureSramFlushInterval();
        }
      }
      return false;
    }

    if (gm && typeof gm.loadSaveFiles === 'function') {
      try { gm.loadSaveFiles(); } catch (_) {}
    }
    if (fsObj && typeof fsObj.syncfs === 'function') {
      try { fsObj.syncfs(false, function () {}); } catch (_) {}
    }

    lastSramSig = savedSig;
    sramRestored = true;
    sramRestoreState = 'done';
    if (isEmulatorReady()) {
      ensureSramFlushInterval();
    }
    return true;
  }

  function restoreSramOnce(trigger) {
    if (dbUnavailable) {
      stopSramTimers();
      return Promise.resolve(false);
    }
    if (sramRestoreState === 'done') {
      if (isEmulatorReady()) ensureSramFlushInterval();
      return Promise.resolve(false);
    }
    if (sramRestoreState === 'restoring' && activeRestorePromise) {
      return activeRestorePromise;
    }

    var gm = getGameManager();
    if (!gm || !supportsSram(gm)) {
      if (isEmulatorReady()) {
        sramRestored = false;
        sramRestoreState = 'done';
      }
      return Promise.resolve(false);
    }

    var meta = getGameMeta();

    // Caminho síncrono rápido: se o pré-carregamento já concluiu (comum em saveDatabaseLoaded),
    // grava no FS imediatamente ANTES de Module.callMain(args).
    if (preloadedSramReady && preloadedSramKey === meta.sramKey) {
      sramRestoreState = 'restoring';
      var restoredSync = applySramRecordToFs(preloadedSramRecord, trigger);
      return Promise.resolve(restoredSync);
    }

    sramRestoreState = 'restoring';
    var loadPromise = (preloadedSramPromise && preloadedSramKey === meta.sramKey)
      ? preloadedSramPromise
      : idbGetSram(meta.sramKey);

    activeRestorePromise = loadPromise.then(function (record) {
      activeRestorePromise = null;
      return applySramRecordToFs(record, trigger);
    }).catch(function () {
      activeRestorePromise = null;
      if (dbUnavailable) {
        stopSramTimers();
        return false;
      }
      sramRestoreState = 'pending';
      if (isEmulatorReady() || trigger === 'retry') {
        sramRestoreAttempts++;
        if (sramRestoreAttempts < SRAM_RESTORE_MAX_ATTEMPTS) {
          scheduleRestoreRetry();
        } else {
          sramRestored = false;
          sramRestoreState = 'done';
          ensureSramFlushInterval();
        }
      }
      return false;
    });

    return activeRestorePromise;
  }

  function flushSram(forceWrite) {
    if (dbUnavailable) {
      stopSramTimers();
      return Promise.resolve(false);
    }
    // Nunca faz flush antes da restauração inicial concluir — evita sobrescrever
    // um save válido no IndexedDB com SRAM zerada durante o boot.
    if (sramRestoreState !== 'done') {
      return Promise.resolve(false);
    }
    if (!isEmulatorReady()) {
      return Promise.resolve(false);
    }

    var gm = getGameManager();
    if (!gm || !supportsSram(gm)) return Promise.resolve(false);

    var bytes = readCurrentSramBytes(gm);
    if (!bytes || bytes.byteLength === 0) return Promise.resolve(false);
    if (isBlankSram(bytes)) return Promise.resolve(false);

    var sig = sramSignature(bytes);
    if (!forceWrite && sig === lastSramSig) {
      return Promise.resolve(false);
    }

    var meta = getGameMeta();
    var coreInfo = getCoreInfo();
    return idbPutSram({
      key: meta.sramKey,
      gameKey: meta.gameKey,
      console: meta.consoleId,
      gameId: meta.gameId,
      core: coreInfo.core,
      updatedAt: Date.now(),
      size: bytes.byteLength,
      data: bytes
    }).then(function () {
      lastSramSig = sig;
      return true;
    }).catch(function () {
      if (dbUnavailable) {
        stopSramTimers();
      }
      return false;
    });
  }

  function tryRegisterSaveDatabaseHook() {
    if (saveDbHookRegistered || dbUnavailable) return;
    var emu = window.EJS_emulator;
    if (!emu || typeof emu.on !== 'function') return;
    saveDbHookRegistered = true;
    try {
      emu.on('saveDatabaseLoaded', function () {
        if (dbUnavailable) {
          stopSramTimers();
          return;
        }
        restoreSramOnce('saveDatabaseLoaded');
      });
    } catch (_) {}
  }

  function startSramLifecycle() {
    if (dbUnavailable) {
      stopSramTimers();
      return;
    }
    preloadSram();
    tryRegisterSaveDatabaseHook();

    if (bootWatcherId) return;
    bootWatcherId = setInterval(function () {
      if (dbUnavailable) {
        stopSramTimers();
        return;
      }
      bootWatchTicks++;
      tryRegisterSaveDatabaseHook();

      if (isEmulatorReady()) {
        clearInterval(bootWatcherId);
        bootWatcherId = null;
        if (sramRestoreState === 'done') {
          ensureSramFlushInterval();
        } else {
          restoreSramOnce('ready').then(function () {
            if (dbUnavailable) {
              stopSramTimers();
              return;
            }
            if (sramRestoreState === 'pending' && !sramRestoreRetryTimer) {
              restoreSramOnce('ready');
            } else if (sramRestoreState === 'done') {
              ensureSramFlushInterval();
            }
          });
        }
      } else if (bootWatchTicks > MAX_BOOT_POLL_TICKS) {
        clearInterval(bootWatcherId);
        bootWatcherId = null;
      }
    }, BOOT_POLL_MS);
  }

  window.addEventListener('pagehide', function () {
    flushSram(false);
  });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      flushSram(false);
    }
  });

  startSramLifecycle();

  /* ------------------------------------------------------------------------
   * Protocolo postMessage com a página pai (save-manager.js)
   * ------------------------------------------------------------------------ */
  function postReply(source, payload, transfer) {
    var target = source || window.parent;
    if (!target || target === window) return;
    try {
      if (transfer && transfer.length) {
        target.postMessage(payload, '*', transfer);
      } else {
        target.postMessage(payload, '*');
      }
    } catch (_) {
      try {
        target.postMessage(payload, '*');
      } catch (__) {}
    }
  }

  window.addEventListener('message', function (event) {
    var data = event && event.data;
    if (!data || typeof data.type !== 'string') return;
    if (data.type.indexOf('continue:') !== 0) return;

    var requestId = data.requestId || '';
    var src = event.source;

    if (data.type === 'continue:ping-save-bridge') {
      var gmPing = getGameManager();
      var corePing = getCoreInfo();
      var metaPing = getGameMeta();
      postReply(src, {
        type: 'continue:ping-save-bridge-result',
        requestId: requestId,
        ready: isEmulatorReady(),
        supportsState: gmPing ? supportsState(gmPing) : false,
        supportsSram: gmPing ? supportsSram(gmPing) : false,
        core: corePing.core,
        coreVersion: corePing.coreVersion,
        console: metaPing.consoleId,
        gameId: metaPing.gameId,
        gameKey: metaPing.gameKey
      });
      return;
    }

    if (data.type === 'continue:save-capture') {
      var gmCap = getGameManager();
      if (!isEmulatorReady() || !gmCap) {
        postReply(src, {
          type: 'continue:save-capture-result',
          requestId: requestId,
          ok: false,
          code: 'NOT_READY',
          error: 'O emulador ainda está carregando. Aguarde o jogo iniciar para salvar.'
        });
        return;
      }
      if (!supportsState(gmCap)) {
        postReply(src, {
          type: 'continue:save-capture-result',
          requestId: requestId,
          ok: false,
          code: 'UNSUPPORTED',
          error: 'Save state não suportado neste core.'
        });
        return;
      }

      Promise.resolve().then(function () {
        return gmCap.getState();
      }).then(function (rawState) {
        var bytes = toStandaloneUint8Array(rawState);
        if (!bytes || bytes.byteLength === 0) {
          throw new Error('O emulador retornou um save state vazio.');
        }
        return captureThumbnail(gmCap).then(function (thumb) {
          var coreCap = getCoreInfo();
          postReply(
            src,
            {
              type: 'continue:save-capture-result',
              requestId: requestId,
              ok: true,
              state: bytes,
              thumbnail: thumb || '',
              core: coreCap.core,
              coreVersion: coreCap.coreVersion
            },
            [bytes.buffer]
          );
        });
      }).catch(function (err) {
        postReply(src, {
          type: 'continue:save-capture-result',
          requestId: requestId,
          ok: false,
          code: 'CAPTURE_FAILED',
          error: (err && err.message) ? err.message : 'Não foi possível capturar o save state.'
        });
      });
      return;
    }

    if (data.type === 'continue:save-load') {
      var gmLoad = getGameManager();
      if (!isEmulatorReady() || !gmLoad) {
        postReply(src, {
          type: 'continue:save-load-result',
          requestId: requestId,
          ok: false,
          code: 'NOT_READY',
          error: 'O emulador ainda está carregando. Aguarde o jogo iniciar.'
        });
        return;
      }
      if (!supportsState(gmLoad)) {
        postReply(src, {
          type: 'continue:save-load-result',
          requestId: requestId,
          ok: false,
          code: 'UNSUPPORTED',
          error: 'Save state não suportado neste core.'
        });
        return;
      }

      var stateBytes = toStandaloneUint8Array(data.state);
      if (!stateBytes || stateBytes.byteLength === 0) {
        postReply(src, {
          type: 'continue:save-load-result',
          requestId: requestId,
          ok: false,
          code: 'INVALID_STATE',
          error: 'Os dados deste save estão vazios ou corrompidos.'
        });
        return;
      }

      Promise.resolve().then(function () {
        return gmLoad.loadState(stateBytes);
      }).then(function () {
        postReply(src, {
          type: 'continue:save-load-result',
          requestId: requestId,
          ok: true
        });
      }).catch(function (err) {
        postReply(src, {
          type: 'continue:save-load-result',
          requestId: requestId,
          ok: false,
          code: 'LOAD_FAILED',
          error: (err && err.message) ? err.message : 'Falha ao carregar o save state.'
        });
      });
      return;
    }

    if (data.type === 'continue:flush-sram') {
      flushSram(true).then(function (saved) {
        postReply(src, {
          type: 'continue:flush-sram-done',
          requestId: requestId,
          saved: !!saved
        });
      }).catch(function () {
        postReply(src, {
          type: 'continue:flush-sram-done',
          requestId: requestId,
          saved: false
        });
      });
    }
  });
})();
