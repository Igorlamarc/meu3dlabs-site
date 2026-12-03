/* ============================================================
   ocultar-assistencia.js
   Esconde o card "Assistência Técnica" do formulário público.
   NÃO apaga nada — o admin continua gerenciando pedidos antigos.
   Para reverter, basta remover este script do HTML.
   ============================================================ */
(function () {
  'use strict';

  function esconder() {
    document.querySelectorAll('.servico-card').forEach(function (c) {
      var s = String(c.getAttribute('data-servico') || '').toLowerCase();
      if (s.indexOf('assist') !== -1) c.remove();
    });

    document.querySelectorAll('input[name="servico"], option').forEach(function (el) {
      var v = String(el.value || '').toLowerCase();
      if (v.indexOf('assist') !== -1) el.remove();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(esconder, 400); });
  } else {
    setTimeout(esconder, 400);
  }
})();