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
  var THUMB_MAX_WIDTH = 320;
  var THUMB_QUALITY = 0.65;

  var dbPromise = null;
  var sramRestored = false;
  var sramIntervalId = null;
  var lastSramSig = '';
  var bootWatcherId = null;
  var bootWatchTicks = 0;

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
  var dbUnavailable = false;

  function openDB() {
    if (dbUnavailable) return Promise.reject(new Error('IndexedDB indisponível'));
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) {
        dbUnavailable = true;
        reject(new Error('IndexedDB indisponível'));
        return;
      }
      try {
        var req = window.indexedDB.open(DB_NAME, DB_VERSION);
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
          dbPromise = null;
          dbUnavailable = true;
          reject(req.error || new Error('Erro ao abrir IndexedDB'));
        };
        req.onblocked = function () {
          dbPromise = null;
          reject(new Error('IndexedDB bloqueado'));
        };
      } catch (err) {
        dbPromise = null;
        dbUnavailable = true;
        reject(err);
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
  function readCurrentSramBytes(gm) {
    if (!gm || !supportsSram(gm)) return null;
    try {
      if (typeof gm.saveSaveFiles === 'function') {
        gm.saveSaveFiles();
      }
    } catch (_) {}
    try {
      var raw = gm.getSaveFile();
      var bytes = toStandaloneUint8Array(raw);
      if (bytes && bytes.byteLength > 0) {
        return bytes;
      }
    } catch (_) {}
    return null;
  }

  function restoreSramOnce() {
    if (sramRestored) return Promise.resolve(false);
    var gm = getGameManager();
    if (!gm || !supportsSram(gm)) return Promise.resolve(false);
    sramRestored = true;

    var meta = getGameMeta();
    return idbGetSram(meta.sramKey).then(function (record) {
      if (!record || !record.data) return false;
      var bytes = toStandaloneUint8Array(record.data);
      if (!bytes || bytes.byteLength === 0) return false;

      var savePath = '';
      try {
        if (typeof gm.getSaveFilePath === 'function') {
          savePath = gm.getSaveFilePath() || '';
        }
      } catch (_) {}
      if (!savePath) return false;

      var fsObj = gm.FS || (gm.Module && gm.Module.FS) || null;
      var dir = savePath.lastIndexOf('/') > 0 ? savePath.slice(0, savePath.lastIndexOf('/')) : '';
      if (fsObj && dir) {
        ensureFsDir(fsObj, dir);
      }

      if (fsObj && typeof fsObj.writeFile === 'function') {
        fsObj.writeFile(savePath, bytes);
      } else if (typeof gm.writeFile === 'function') {
        gm.writeFile(savePath, bytes);
      } else {
        return false;
      }

      if (typeof gm.loadSaveFiles === 'function') {
        gm.loadSaveFiles();
      }
      lastSramSig = bytes.byteLength + ':' + fnv1aHash(bytes);
      return true;
    }).catch(function () {
      return false;
    });
  }

  function flushSram(forceWrite) {
    var gm = getGameManager();
    if (!gm || !supportsSram(gm)) return Promise.resolve(false);

    var bytes = readCurrentSramBytes(gm);
    if (!bytes || bytes.byteLength === 0) return Promise.resolve(false);

    var sig = bytes.byteLength + ':' + fnv1aHash(bytes);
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
      return false;
    });
  }

  function startSramLifecycle() {
    if (bootWatcherId) return;
    bootWatcherId = setInterval(function () {
      bootWatchTicks++;
      if (isEmulatorReady()) {
        clearInterval(bootWatcherId);
        bootWatcherId = null;
        restoreSramOnce().finally(function () {
          if (!sramIntervalId) {
            sramIntervalId = setInterval(function () {
              flushSram(false);
            }, SRAM_INTERVAL_MS);
          }
        });
      } else if (bootWatchTicks > 240) {
        clearInterval(bootWatcherId);
        bootWatcherId = null;
      }
    }, 500);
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
