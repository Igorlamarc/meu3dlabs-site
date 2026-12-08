/* ============================================================
   MEU 3D LABS — consent.js
   Consentimento de cookies + carregamento condicional do
   Google Analytics. Um único arquivo para todo o site.
   ------------------------------------------------------------
   COMO USAR
   Em cada página, antes de </body>:
       <script src="consent.js"></script>

   O QUE ELE FAZ
   1. Lê a escolha salva em localStorage (chave m3l_consent_v1).
   2. Se "aceito"   -> carrega o Google Analytics.
   3. Se "recusado" -> não carrega nada.
   4. Sem escolha   -> injeta o banner com Aceitar / Recusar.
   5. Esconde qualquer banner antigo ("Entendi") que ainda
      exista na página, evitando banner duplicado.
   ============================================================ */
(function () {
  'use strict';

  /* ==================== CONFIG ==================== */
  var GA_ID     = 'G-NZTH0ZSLV0';
  var CHAVE     = 'm3l_consent_v1';
  var BANNER_ID = 'm3lConsentBanner';
  var ESTILO_ID = 'm3lConsentEstilo';
  var carregado = false;

  /* ==================== PERSISTÊNCIA ==================== */
  function ler() {
    try { return localStorage.getItem(CHAVE); } catch (e) { return null; }
  }
  function gravar(v) {
    try { localStorage.setItem(CHAVE, v); } catch (e) {}
  }

  /* ==================== GOOGLE ANALYTICS ==================== */
  function gaJaCarregadoNaPagina() {
    if (window.__m3lGA) return true;
    var tags = document.querySelectorAll('script[src*="googletagmanager.com/gtag/js"]');
    return tags.length > 0;
  }

  function carregarAnalytics() {
    if (carregado) return;
    carregado = true;

    /* Proteção: se a página ainda tem o GA fixo no <head>,
       não injetamos de novo — apenas avisamos no console. */
    if (gaJaCarregadoNaPagina()) {
      console.warn(
        '[consent] Google Analytics já estava carregado no <head> desta página. ' +
        'Remova o script fixo para que o consentimento funcione de verdade.'
      );
      return;
    }

    window.__m3lGA = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };

    window.gtag('js', new Date());
    window.gtag('config', GA_ID, { anonymize_ip: true });

    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
    document.head.appendChild(s);
  }

  /* ==================== ESTILO DO BANNER ==================== */
  function injetarEstilo() {
    if (document.getElementById(ESTILO_ID)) return;
    var css = document.createElement('style');
    css.id = ESTILO_ID;
    css.textContent =
      '.m3lc-banner{position:fixed;left:0;right:0;bottom:0;z-index:500000;' +
        'background:#0a1428;border-top:3px solid #f26522;color:rgba(255,255,255,.9);' +
        'padding:18px 20px 20px;box-shadow:0 -8px 30px rgba(0,0,0,.35);' +
        'font-family:Inter,system-ui,-apple-system,Arial,sans-serif;' +
        'animation:m3lcSobe .35s cubic-bezier(.4,0,.2,1);}' +
      '@keyframes m3lcSobe{from{transform:translateY(100%)}to{transform:translateY(0)}}' +
      '.m3lc-inner{max-width:800px;margin:0 auto;display:flex;' +
        'align-items:center;justify-content:space-between;gap:18px;flex-wrap:wrap;}' +
      '.m3lc-txt{flex:1;min-width:240px;}' +
      '.m3lc-txt strong{display:block;color:#fff;font-size:14px;font-weight:800;' +
        'margin-bottom:4px;line-height:1.4;}' +
      '.m3lc-txt p{font-size:12.5px;color:rgba(255,255,255,.72);line-height:1.6;margin:0;}' +
      '.m3lc-txt a{color:#ff8a3d;font-weight:700;text-decoration:underline;}' +
      '.m3lc-btns{display:flex;gap:9px;flex-wrap:wrap;flex-shrink:0;}' +
      '.m3lc-btn{border:none;border-radius:999px;padding:11px 24px;font-size:13px;' +
        'font-weight:800;cursor:pointer;white-space:nowrap;letter-spacing:.2px;' +
        'font-family:inherit;transition:background .2s,transform .2s,border-color .2s,color .2s;}' +
      '.m3lc-aceitar{background:#f26522;color:#fff;}' +
      '.m3lc-aceitar:hover{background:#ff8a3d;transform:translateY(-1px);}' +
      '.m3lc-recusar{background:transparent;color:rgba(255,255,255,.85);' +
        'border:1.5px solid rgba(255,255,255,.28);}' +
      '.m3lc-recusar:hover{border-color:rgba(255,255,255,.55);color:#fff;}' +
      '@media(max-width:700px){' +
        '.m3lc-inner{flex-direction:column;align-items:stretch;gap:14px;}' +
        '.m3lc-btns{width:100%;}' +
        '.m3lc-btn{flex:1;padding:12px 16px;}' +
      '}' +
      '@media (prefers-reduced-motion: reduce){.m3lc-banner{animation:none;}}';
    document.head.appendChild(css);
  }

  /* ==================== BANNER ==================== */
  function mostrarBanner() {
    if (document.getElementById(BANNER_ID)) {
      document.getElementById(BANNER_ID).style.display = '';
      return;
    }
    injetarEstilo();

    var el = document.createElement('div');
    el.id = BANNER_ID;
    el.className = 'm3lc-banner';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('aria-label', 'Preferências de cookies');
    el.innerHTML =
      '<div class="m3lc-inner">' +
        '<div class="m3lc-txt">' +
          '<strong>\ud83c\udf6a Escolha sobre os cookies</strong>' +
          '<p>Usamos cookies essenciais para o site funcionar e, com o seu consentimento, ' +
            'cookies analíticos do Google para entender como as pessoas navegam. ' +
            'Você pode aceitar ou recusar. ' +
            '<a href="privacidade.html">Política de Privacidade</a></p>' +
        '</div>' +
        '<div class="m3lc-btns">' +
          '<button type="button" class="m3lc-btn m3lc-recusar" data-m3lc="recusar">Recusar</button>' +
          '<button type="button" class="m3lc-btn m3lc-aceitar" data-m3lc="aceitar">Aceitar</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(el);

    el.addEventListener('click', function (ev) {
      var alvo = ev.target.closest ? ev.target.closest('[data-m3lc]') : null;
      if (!alvo) return;
      var acao = alvo.getAttribute('data-m3lc');
      if (acao === 'aceitar') window.m3lConsentAceitar();
      else if (acao === 'recusar') window.m3lConsentRecusar();
    });
  }

  function esconderBanner() {
    var el = document.getElementById(BANNER_ID);
    if (el) el.style.display = 'none';
  }

  /* ==================== BANNER ANTIGO ==================== */
  function esconderBannerLegado() {
    /* index.html, loja.html e outras páginas ainda trazem o banner
       antigo ("Entendi"). Escondemos para não duplicar. */
    var antigos = document.querySelectorAll('#cookieBanner, .cookie-banner');
    for (var i = 0; i < antigos.length; i++) {
      if (antigos[i].id === BANNER_ID) continue;
      antigos[i].style.display = 'none';
      antigos[i].setAttribute('data-m3lc-oculto', '1');
    }
  }

  /* ==================== API PÚBLICA ==================== */
  window.m3lConsentAceitar = function () {
    gravar('aceito');
    esconderBanner();
    carregarAnalytics();
    if (typeof window.gtag === 'function') {
      try { window.gtag('event', 'consent_granted', { event_category: 'privacidade' }); } catch (e) {}
    }
  };

  window.m3lConsentRecusar = function () {
    gravar('recusado');
    esconderBanner();
  };

  window.m3lReabrirConsent = function () {
    mostrarBanner();
  };

  window.m3lConsentStatus = function () {
    return ler();
  };

  /* ==================== COMPATIBILIDADE ==================== */
  /* Botões antigos com onclick="aceitarCookies()" continuam funcionando. */
  window.aceitarCookies = function () { window.m3lConsentAceitar(); };
  window.recusarCookies = function () { window.m3lConsentRecusar(); };

  /* ==================== INICIALIZAÇÃO ==================== */
  function iniciar() {
    esconderBannerLegado();

    var escolha = ler();

    if (escolha === 'aceito') {
      carregarAnalytics();
      return;
    }
    if (escolha === 'recusado') {
      return; /* nenhum script de rastreamento é carregado */
    }
    mostrarBanner();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciar);
  } else {
    iniciar();
  }
})();