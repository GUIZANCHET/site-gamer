/* ============================================================================
 * Continue? — PWA Controller (Registro SW + Botão "Instalar App" + Modal iOS)
 * ============================================================================ */
(function () {
  if (window.__continuePwaInit) return;
  window.__continuePwaInit = true;

  var deferredPrompt = null;
  var installBtn = null;
  var iosModal = null;

  function isStandalone() {
    try {
      return Boolean(
        (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
        (window.matchMedia && window.matchMedia('(display-mode: fullscreen)').matches) ||
        window.navigator.standalone === true ||
        (document.referrer && document.referrer.indexOf('android-app://') === 0)
      );
    } catch (_) {
      return false;
    }
  }

  function isIOS() {
    try {
      var ua = navigator.userAgent || '';
      var iosUa = /iphone|ipad|ipod/i.test(ua);
      var iPadOS = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
      return iosUa || iPadOS;
    } catch (_) {
      return false;
    }
  }

  function isPlayerOrIframe() {
    try {
      if (window.top !== window.self) return true;
      var p = (location.pathname || '').toLowerCase();
      return /(?:^|\/)(?:[^/]*-)?player(?:\.html)?$/i.test(p);
    } catch (_) {
      return true;
    }
  }

  // --------------------------------------------------------------------------
  // 1. Registro seguro do Service Worker (/sw.js)
  // --------------------------------------------------------------------------
  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (!window.isSecureContext) return;

    var doRegister = function () {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function (err) {
        if (console && console.warn) {
          console.warn('[Continue PWA] Falha ao registrar Service Worker:', err);
        }
      });
    };

    if (document.readyState === 'complete') {
      doRegister();
    } else {
      window.addEventListener('load', doRegister, { once: true });
    }
  }

  // --------------------------------------------------------------------------
  // 2. Estilos discretos integrados ao tema escuro Continue?
  // --------------------------------------------------------------------------
  function injectStyles() {
    if (document.getElementById('continue-pwa-style')) return;
    var style = document.createElement('style');
    style.id = 'continue-pwa-style';
    style.textContent = [
      '/* Evita double-tap zoom acidental em controles/botões sem bloquear zoom de acessibilidade */',
      'button, .nav-link, .console-tab, .genre-pill, .btn-play-card, .btn-mini-play, .dock-btn, .search-tag { touch-action: manipulation; }',
      '',
      '/* Botão Instalar App na topbar */',
      '.btn-pwa-install {',
      '  display: none;',
      '  align-items: center;',
      '  gap: 6px;',
      '  padding: 7px 12px;',
      '  border-radius: 999px;',
      '  border: 1px solid rgba(0, 240, 255, 0.48);',
      '  background: rgba(0, 240, 255, 0.11);',
      '  color: #e0faff;',
      '  font: 700 12px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif;',
      '  letter-spacing: 0.01em;',
      '  white-space: nowrap;',
      '  cursor: pointer;',
      '  transition: background 0.18s ease, border-color 0.18s ease, transform 0.15s ease, box-shadow 0.18s ease;',
      '  touch-action: manipulation;',
      '}',
      '.btn-pwa-install.is-visible {',
      '  display: inline-flex;',
      '}',
      '.btn-pwa-install:hover {',
      '  background: rgba(0, 240, 255, 0.22);',
      '  border-color: rgba(0, 240, 255, 0.85);',
      '  color: #ffffff;',
      '  box-shadow: 0 0 14px rgba(0, 240, 255, 0.28);',
      '  transform: translateY(-1px);',
      '}',
      '.btn-pwa-install:active {',
      '  transform: translateY(0);',
      '}',
      '.btn-pwa-install svg {',
      '  flex-shrink: 0;',
      '}',
      '@media (max-width: 640px) {',
      '  .btn-pwa-install { padding: 6px 10px; font-size: 11.5px; }',
      '}',
      '',
      '/* Modal de instrução iOS Safari */',
      '.pwa-ios-backdrop {',
      '  position: fixed;',
      '  inset: 0;',
      '  z-index: 99990;',
      '  display: none;',
      '  align-items: center;',
      '  justify-content: center;',
      '  padding: 20px;',
      '  background: rgba(6, 8, 14, 0.78);',
      '  backdrop-filter: blur(8px);',
      '  -webkit-backdrop-filter: blur(8px);',
      '}',
      '.pwa-ios-backdrop.open {',
      '  display: flex;',
      '}',
      '.pwa-ios-card {',
      '  width: 100%;',
      '  max-width: 390px;',
      '  background: linear-gradient(180deg, #161b29 0%, #0e111a 100%);',
      '  border: 1px solid rgba(0, 240, 255, 0.32);',
      '  border-radius: 16px;',
      '  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(255, 255, 255, 0.04) inset;',
      '  padding: 22px 20px 18px;',
      '  color: #f0f4fc;',
      '  font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif;',
      '  position: relative;',
      '}',
      '.pwa-ios-head {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 12px;',
      '  margin-bottom: 14px;',
      '}',
      '.pwa-ios-icon {',
      '  width: 48px;',
      '  height: 48px;',
      '  border-radius: 12px;',
      '  border: 1px solid rgba(255, 255, 255, 0.14);',
      '  flex-shrink: 0;',
      '}',
      '.pwa-ios-title {',
      '  margin: 0;',
      '  font-size: 16px;',
      '  font-weight: 800;',
      '  color: #ffffff;',
      '}',
      '.pwa-ios-sub {',
      '  margin: 2px 0 0;',
      '  font-size: 12.5px;',
      '  color: #94a3b8;',
      '}',
      '.pwa-ios-close {',
      '  position: absolute;',
      '  top: 12px;',
      '  right: 12px;',
      '  width: 30px;',
      '  height: 30px;',
      '  border-radius: 8px;',
      '  border: 1px solid rgba(255, 255, 255, 0.12);',
      '  background: rgba(255, 255, 255, 0.05);',
      '  color: #cbd5e1;',
      '  font-size: 15px;',
      '  display: grid;',
      '  place-items: center;',
      '  cursor: pointer;',
      '}',
      '.pwa-ios-close:hover { background: rgba(255, 42, 75, 0.2); border-color: rgba(255, 42, 75, 0.5); color: #fff; }',
      '.pwa-ios-steps {',
      '  list-style: none;',
      '  margin: 0 0 16px;',
      '  padding: 0;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 10px;',
      '}',
      '.pwa-ios-steps li {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 10px;',
      '  background: rgba(255, 255, 255, 0.04);',
      '  border: 1px solid rgba(255, 255, 255, 0.07);',
      '  border-radius: 10px;',
      '  padding: 10px 12px;',
      '  font-size: 13px;',
      '  line-height: 1.45;',
      '  color: #e2e8f0;',
      '}',
      '.pwa-ios-badge {',
      '  width: 24px;',
      '  height: 24px;',
      '  border-radius: 999px;',
      '  background: rgba(0, 240, 255, 0.16);',
      '  border: 1px solid rgba(0, 240, 255, 0.45);',
      '  color: #00f0ff;',
      '  font-weight: 800;',
      '  font-size: 12px;',
      '  display: grid;',
      '  place-items: center;',
      '  flex-shrink: 0;',
      '}',
      '.pwa-ios-share-ico {',
      '  display: inline-flex;',
      '  vertical-align: middle;',
      '  color: #38bdf8;',
      '  margin: 0 2px;',
      '}',
      '.pwa-ios-ok {',
      '  width: 100%;',
      '  padding: 10px 16px;',
      '  border-radius: 10px;',
      '  border: none;',
      '  background: #ff2a4b;',
      '  color: #ffffff;',
      '  font-weight: 700;',
      '  font-size: 13.5px;',
      '  cursor: pointer;',
      '}',
      '.pwa-ios-ok:hover { background: #ff4763; }',
      '',
      '/* Toast rápido pós-instalação */',
      '.pwa-toast {',
      '  position: fixed;',
      '  bottom: max(20px, env(safe-area-inset-bottom));',
      '  left: 50%;',
      '  transform: translateX(-50%) translateY(16px);',
      '  z-index: 99995;',
      '  padding: 10px 16px;',
      '  border-radius: 999px;',
      '  background: #131722;',
      '  border: 1px solid rgba(0, 230, 118, 0.55);',
      '  color: #d1fae5;',
      '  font: 700 13px "Plus Jakarta Sans", sans-serif;',
      '  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.55);',
      '  opacity: 0;',
      '  pointer-events: none;',
      '  transition: opacity 0.22s ease, transform 0.22s ease;',
      '}',
      '.pwa-toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }'
    ].join('\n');
    document.head.appendChild(style);
  }

  function showToast(msg) {
    var toast = document.createElement('div');
    toast.className = 'pwa-toast';
    toast.textContent = msg;
    document.body.appendChild(toast);
    requestAnimationFrame(function () {
      toast.classList.add('show');
    });
    setTimeout(function () {
      toast.classList.remove('show');
      setTimeout(function () { toast.remove(); }, 260);
    }, 3200);
  }

  // --------------------------------------------------------------------------
  // 3. Modal iOS Safari
  // --------------------------------------------------------------------------
  function ensureIOSModal() {
    if (iosModal) return iosModal;
    var backdrop = document.createElement('div');
    backdrop.id = 'continue-ios-install-modal';
    backdrop.className = 'pwa-ios-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'pwa-ios-modal-title');
    backdrop.innerHTML = [
      '<div class="pwa-ios-card">',
      '  <button type="button" class="pwa-ios-close" aria-label="Fechar">✕</button>',
      '  <div class="pwa-ios-head">',
      '    <img class="pwa-ios-icon" src="/assets/icons/icon-192.png" alt="Continue?">',
      '    <div>',
      '      <h3 class="pwa-ios-title" id="pwa-ios-modal-title">Instalar Continue? no iOS</h3>',
      '      <p class="pwa-ios-sub">Jogue em tela cheia direto da Tela de Início</p>',
      '    </div>',
      '  </div>',
      '  <ol class="pwa-ios-steps">',
      '    <li>',
      '      <span class="pwa-ios-badge">1</span>',
      '      <span>Toque no ícone de <b>Compartilhar</b> <span class="pwa-ios-share-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg></span> na barra do Safari.</span>',
      '    </li>',
      '    <li>',
      '      <span class="pwa-ios-badge">2</span>',
      '      <span>Role para baixo e toque em <b>"Adicionar à Tela de Início"</b>.</span>',
      '    </li>',
      '    <li>',
      '      <span class="pwa-ios-badge">3</span>',
      '      <span>Toque em <b>"Adicionar"</b> para abrir o <b>Continue?</b> como aplicativo!</span>',
      '    </li>',
      '  </ol>',
      '  <button type="button" class="pwa-ios-ok">Entendi</button>',
      '</div>'
    ].join('\n');

    var closeModal = function () {
      backdrop.classList.remove('open');
    };
    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) closeModal();
    });
    backdrop.querySelector('.pwa-ios-close').addEventListener('click', closeModal);
    backdrop.querySelector('.pwa-ios-ok').addEventListener('click', closeModal);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && backdrop.classList.contains('open')) closeModal();
    });

    document.body.appendChild(backdrop);
    iosModal = backdrop;
    return iosModal;
  }

  function showIOSModal() {
    ensureIOSModal().classList.add('open');
  }

  // --------------------------------------------------------------------------
  // 4. Botão "Instalar App" integrado à barra superior (.top-right-actions)
  // --------------------------------------------------------------------------
  function ensureInstallButton() {
    if (isPlayerOrIframe() || isStandalone()) return null;
    if (installBtn && document.body.contains(installBtn)) return installBtn;

    var container = document.querySelector('.top-right-actions');
    if (!container) return null;

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'btn-pwa-install';
    btn.className = 'btn-pwa-install';
    btn.setAttribute('title', 'Instalar o Continue? como aplicativo no seu aparelho');
    btn.setAttribute('aria-label', 'Instalar App Continue?');
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>' +
      '<polyline points="7 10 12 15 17 10"/>' +
      '<line x1="12" y1="15" x2="12" y2="3"/>' +
      '</svg>' +
      '<span>Instalar App</span>';

    btn.addEventListener('click', triggerInstall);
    container.prepend(btn);
    installBtn = btn;
    return installBtn;
  }

  function showInstallButton() {
    if (isStandalone() || isPlayerOrIframe()) return;
    var btn = ensureInstallButton();
    if (btn) btn.classList.add('is-visible');
  }

  function hideInstallButton() {
    if (installBtn) {
      installBtn.classList.remove('is-visible');
    }
  }

  function triggerInstall() {
    if (isStandalone()) {
      hideInstallButton();
      return;
    }

    if (deferredPrompt) {
      var promptEvent = deferredPrompt;
      deferredPrompt = null;
      promptEvent.prompt();
      promptEvent.userChoice
        .then(function (choice) {
          if (choice && choice.outcome === 'accepted') {
            hideInstallButton();
            showToast('Continue? instalado na tela inicial!');
          } else {
            // Se o usuário cancelou, oculta até o navegador oferecer novamente
            hideInstallButton();
          }
        })
        .catch(function () {
          hideInstallButton();
        });
      return;
    }

    if (isIOS()) {
      showIOSModal();
    }
  }

  // --------------------------------------------------------------------------
  // 5. Inicialização de eventos PWA
  // --------------------------------------------------------------------------
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    if (isStandalone()) return;
    deferredPrompt = e;
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', showInstallButton, { once: true });
    } else {
      showInstallButton();
    }
  });

  window.addEventListener('appinstalled', function () {
    deferredPrompt = null;
    hideInstallButton();
    showToast('Continue? instalado com sucesso!');
  });

  function initUI() {
    if (isPlayerOrIframe()) return;
    injectStyles();

    if (isStandalone()) {
      hideInstallButton();
      return;
    }

    // Monitora mudança para modo standalone
    if (window.matchMedia) {
      try {
        var mq = window.matchMedia('(display-mode: standalone)');
        var onChange = function (ev) {
          if (ev.matches) hideInstallButton();
        };
        if (mq.addEventListener) mq.addEventListener('change', onChange);
        else if (mq.addListener) mq.addListener(onChange);
      } catch (_) {}
    }

    // No iOS fora do standalone, exibe o botão que abre o modal instrucional do Safari
    if (isIOS()) {
      showInstallButton();
    } else if (deferredPrompt) {
      showInstallButton();
    }
  }

  registerServiceWorker();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initUI, { once: true });
  } else {
    initUI();
  }

  window.ContinuePWA = {
    isStandalone: isStandalone,
    isIOS: isIOS,
    showIOSModal: showIOSModal,
    triggerInstall: triggerInstall
  };
})();
