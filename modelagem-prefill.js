/* ============================================================
   modelagem-prefill.js
   Preenche nome, e-mail e WhatsApp na página de modelagem
   quando o cliente já está logado (Firebase).
   Se não estiver logado, não faz nada.
   ============================================================ */
(function () {
  'use strict';
  if (window.__m3dPrefill) return;
  window.__m3dPrefill = true;

  var FB_CONFIG = {
    apiKey: "AIzaSyAZwBSpyU9KAsrvqjVaFIShbdhoPu-C11s",
    authDomain: "meu3dlabs-loja.firebaseapp.com",
    projectId: "meu3dlabs-loja",
    storageBucket: "meu3dlabs-loja.firebasestorage.app",
    messagingSenderId: "429562795244",
    appId: "1:429562795244:web:d9d54e2b30941ab8eb81c9"
  };

  var fbAuth = null;
  var fbDb = null;

  try {
    if (typeof firebase === 'undefined' || !firebase.initializeApp) {
      console.warn('[prefill] Firebase não carregado nesta página.');
      return;
    }
    if (!firebase.apps || !firebase.apps.length) firebase.initializeApp(FB_CONFIG);
    if (typeof firebase.auth === 'function') fbAuth = firebase.auth();
    if (typeof firebase.firestore === 'function') fbDb = firebase.firestore();
  } catch (e) {
    console.warn('[prefill] falha ao iniciar Firebase:', e && e.message);
    return;
  }
  if (!fbAuth) return;

  function $(id) { return document.getElementById(id); }

  function preencher(u) {
    if (!u) return;

    var nome = String(u.displayName || '').trim();
    var email = String(u.email || '').trim();

    var elNome = $('fNome');
    var elEmail = $('fEmail');
    var elWhats = $('fWhats');

    if (elNome && !elNome.value.trim() && nome) elNome.value = nome;
    if (elEmail && !elEmail.value.trim() && email) elEmail.value = email;

    /* WhatsApp vem do Firestore */
    if (elWhats && !elWhats.value.trim() && fbDb) {
      fbDb.collection('clientes').doc(u.uid).get()
        .then(function (doc) {
          if (!doc.exists) return;
          var w = String((doc.data() || {}).whatsapp || '').replace(/\D/g, '');
          if (!w || elWhats.value.trim()) return;
          if (w.length === 11) {
            elWhats.value = '(' + w.slice(0, 2) + ') ' + w.slice(2, 7) + '-' + w.slice(7);
          } else if (w.length === 10) {
            elWhats.value = '(' + w.slice(0, 2) + ') ' + w.slice(2, 6) + '-' + w.slice(6);
          } else {
            elWhats.value = w;
          }
        })
        .catch(function () {});
    }

    /* Aviso discreto de que os dados vieram da conta */
    if (email && !document.getElementById('prefillAviso')) {
      var alvo = elEmail ? elEmail.parentNode : null;
      if (alvo) {
        var p = document.createElement('p');
        p.id = 'prefillAviso';
        p.className = 'form-hint';
        p.style.color = '#0f7a44';
        p.textContent = '✓ Dados preenchidos com a sua conta.';
        alvo.appendChild(p);
      }
    }
  }

  fbAuth.onAuthStateChanged(function (u) {
    if (u) preencher(u);
  });

  console.log('[prefill] ativo');
})();