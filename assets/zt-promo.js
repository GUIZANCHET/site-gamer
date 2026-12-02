/**
 * ZT-Connect Fibra Óptica — Promoção & Lightbox do Panfleto Oficial
 * Injeta a faixa de oferecimento nos catálogos, a barra discreta acima do rodapé
 * em todas as páginas e controla o modal/lightbox do panfleto original.
 */
(function () {
  'use strict';

  if (window.__ztPromoInit) return;
  window.__ztPromoInit = true;

  var FLYER_SRC = 'assets/zt-connect-panfleto.jpg';
  var SITE_URL = 'https://www.ztconnect.com.br';
  var WA_PRIMARY_NUM = '5547988502746';
  var WA_SECONDARY_NUM = '5547999057617';

  function makeWaUrl(num, text) {
    return 'https://wa.me/' + num + '?text=' + encodeURIComponent(text);
  }

  var WA_DEFAULT_1 = makeWaUrl(
    WA_PRIMARY_NUM,
    'Olá! Vi a propaganda no site Continue? e quero consultar cobertura da ZT-Connect na minha rua!'
  );
  var WA_DEFAULT_2 = makeWaUrl(
    WA_SECONDARY_NUM,
    'Olá! Vi a propaganda no site Continue? e quero consultar cobertura da ZT-Connect na minha rua!'
  );

  var WA_ICON_SVG =
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">' +
      '<path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.5 0 .16 5.34.16 11.9c0 2.1.55 4.15 1.59 5.96L0 24l6.31-1.65a11.87 11.87 0 0 0 5.75 1.47h.01c6.56 0 11.9-5.34 11.9-11.9 0-3.18-1.24-6.17-3.45-8.44Zm-8.46 18.33h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.84 9.84 0 0 1-1.51-5.28c0-5.45 4.44-9.89 9.9-9.89 2.64 0 5.12 1.03 6.99 2.9a9.82 9.82 0 0 1 2.9 6.99c0 5.45-4.44 9.91-9.9 9.91Zm5.43-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.21 5.09 4.5.71.31 1.27.49 1.7.63.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35Z"/>' +
    '</svg>';

  var WORDMARK_HTML =
    '<span class="zt-wordmark-zt">ZT-</span>' +
    '<span class="zt-wordmark-conne">Conne</span>' +
    '<span class="zt-wordmark-ct">ct</span>';

  function injectCatalogStrip() {
    if (document.getElementById('zt-connect')) return;
    if (document.querySelector('.zt-catalog-strip')) return;

    var main = document.querySelector('main');
    if (!main) return;

    var strip = document.createElement('aside');
    strip.className = 'zt-catalog-strip';
    strip.setAttribute('aria-label', 'Oferecimento ZT-Connect Fibra Óptica');
    strip.innerHTML =
      '<div class="zt-strip-info">' +
        '<span class="zt-strip-badge">Oferecimento</span>' +
        '<span class="zt-strip-brand">' + WORDMARK_HTML + '</span>' +
        '<span class="zt-strip-text">' +
          'Fibra Óptica • <strong>200 Mega</strong> R$ 79,90 | <strong>Gamer 300 Mega</strong> R$ 99,90 • Instalação Grátis' +
        '</span>' +
      '</div>' +
      '<div class="zt-strip-actions">' +
        '<button type="button" class="zt-strip-btn zt-strip-btn-flyer" data-zt-open-flyer>Ver Panfleto</button>' +
        '<a class="zt-strip-btn zt-strip-btn-wa" href="' + WA_DEFAULT_1 + '" target="_blank" rel="noopener noreferrer">' +
          WA_ICON_SVG + ' WhatsApp' +
        '</a>' +
        '<a class="zt-strip-btn zt-strip-btn-site" href="' + SITE_URL + '" target="_blank" rel="noopener noreferrer">ztconnect.com.br ↗</a>' +
      '</div>';

    main.insertBefore(strip, main.firstChild);
  }

  function injectFooterBar() {
    var footer = document.querySelector('footer.footer');
    if (!footer || !footer.parentNode) return;
    if (document.querySelector('.zt-footer-bar')) return;

    var bar = document.createElement('aside');
    bar.className = 'zt-footer-bar';
    bar.setAttribute('aria-label', 'Parceiro Oficial ZT-Connect Fibra Óptica');
    bar.innerHTML =
      '<div class="zt-footer-brand">' +
        '<div class="zt-footer-top">' +
          '<span class="zt-strip-badge">Parceiro Oficial</span>' +
          '<span class="zt-strip-brand">' + WORDMARK_HTML + ' <span style="color:#94a3b8;font-weight:600;font-size:13px">Fibra Óptica</span></span>' +
        '</div>' +
        '<div class="zt-footer-sub">' +
          '<strong>Instalação Grátis + Wi-Fi Incluso</strong> • 200 Mega R$ 79,90/mês | Gamer 300 Mega R$ 99,90/mês • Consulte cobertura na sua rua!' +
        '</div>' +
      '</div>' +
      '<div class="zt-footer-links">' +
        '<a class="zt-strip-btn zt-strip-btn-wa" href="' + WA_DEFAULT_1 + '" target="_blank" rel="noopener noreferrer">' +
          WA_ICON_SVG + ' (47) 98850-2746' +
        '</a>' +
        '<a class="zt-strip-btn zt-btn-wa-outline" href="' + WA_DEFAULT_2 + '" target="_blank" rel="noopener noreferrer">' +
          WA_ICON_SVG + ' (47) 99905-7617' +
        '</a>' +
        '<button type="button" class="zt-strip-btn zt-strip-btn-flyer" data-zt-open-flyer>Ver Panfleto</button>' +
        '<a class="zt-strip-btn zt-strip-btn-site" href="' + SITE_URL + '" target="_blank" rel="noopener noreferrer">www.ztconnect.com.br ↗</a>' +
      '</div>';

    footer.parentNode.insertBefore(bar, footer);
  }

  function createFlyerModal() {
    var existing = document.getElementById('zt-flyer-modal');
    if (existing) return existing;

    var modal = document.createElement('div');
    modal.id = 'zt-flyer-modal';
    modal.className = 'zt-flyer-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'zt-flyer-modal-title');
    modal.innerHTML =
      '<div class="zt-flyer-dialog">' +
        '<div class="zt-flyer-dialog-head">' +
          '<h3 class="zt-flyer-dialog-title" id="zt-flyer-modal-title"><span>ZT-Connect</span> • Panfleto Oficial</h3>' +
          '<button type="button" class="zt-flyer-close" data-zt-close-flyer aria-label="Fechar panfleto">✕ Fechar</button>' +
        '</div>' +
        '<div class="zt-flyer-img-box">' +
          '<img src="' + FLYER_SRC + '" alt="Panfleto oficial ZT-Connect Fibra Óptica — Plano Casa 200 Mega e Plano Gamer 300 Mega" loading="lazy" decoding="async">' +
        '</div>' +
        '<div class="zt-flyer-dialog-actions">' +
          '<a class="zt-btn zt-btn-wa" href="' + WA_DEFAULT_1 + '" target="_blank" rel="noopener noreferrer">' +
            WA_ICON_SVG + ' (47) 98850-2746' +
          '</a>' +
          '<a class="zt-btn zt-btn-wa-outline" href="' + WA_DEFAULT_2 + '" target="_blank" rel="noopener noreferrer">' +
            WA_ICON_SVG + ' (47) 99905-7617' +
          '</a>' +
          '<a class="zt-btn zt-btn-flyer" href="' + SITE_URL + '" target="_blank" rel="noopener noreferrer">www.ztconnect.com.br ↗</a>' +
        '</div>' +
      '</div>';

    document.body.appendChild(modal);
    return modal;
  }

  var prevBodyOverflow = '';

  function openFlyerModal() {
    var modal = createFlyerModal();
    if (!modal.classList.contains('open')) {
      prevBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      modal.classList.add('open');
    }
  }

  function closeFlyerModal() {
    var modal = document.getElementById('zt-flyer-modal');
    if (modal && modal.classList.contains('open')) {
      modal.classList.remove('open');
      document.body.style.overflow = prevBodyOverflow;
    }
  }

  function bindEvents() {
    document.addEventListener('click', function (ev) {
      var openBtn = ev.target && ev.target.closest ? ev.target.closest('[data-zt-open-flyer]') : null;
      if (openBtn) {
        ev.preventDefault();
        openFlyerModal();
        return;
      }

      var closeBtn = ev.target && ev.target.closest ? ev.target.closest('[data-zt-close-flyer]') : null;
      if (closeBtn) {
        ev.preventDefault();
        closeFlyerModal();
        return;
      }

      var modal = document.getElementById('zt-flyer-modal');
      if (modal && ev.target === modal) {
        closeFlyerModal();
      }
    });

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        closeFlyerModal();
      }
    });
  }

  function init() {
    injectCatalogStrip();
    injectFooterBar();
    createFlyerModal();
    bindEvents();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
