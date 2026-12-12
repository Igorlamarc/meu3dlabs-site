/* ============================================================
   MEU 3D LABS — loja-lazy.js v2
   Carrega sob demanda os scripts pesados da loja.
   v2: detecção de sessão no IndexedDB, botão provisório neutro,
       espera o Firebase responder antes de abrir o modal.
   ============================================================ */
(function(){
  'use strict';

  var MARCA = 'm3l_tem_sessao';
  var cache = {};

  function carregar(url){
    if(cache[url]) return cache[url];
    cache[url] = new Promise(function(resolve, reject){
      var s = document.createElement('script');
      s.src = url;
      s.async = true;
      s.onload = function(){ resolve(url); };
      s.onerror = function(){
        delete cache[url];
        reject(new Error('falha ao carregar: ' + url));
      };
      document.head.appendChild(s);
    });
    return cache[url];
  }

  function emSequencia(lista){
    return lista.reduce(function(p, url){
      return p.then(function(){ return carregar(url); });
    }, Promise.resolve());
  }

  var URL_MP = 'https://sdk.mercadopago.com/js/v2';
  var URL_FB = [
    'https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js',
    'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js',
    'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js'
  ];

  /* ---------- Mercado Pago ---------- */
  window.m3lGarantirMercadoPago = function(){
    if(typeof window.MercadoPago === 'function') return Promise.resolve();
    return carregar(URL_MP);
  };

  /* ---------- Detecção de sessão ---------- */
  function marcadorLocal(){
    try{ return localStorage.getItem(MARCA) === '1'; }catch(e){ return false; }
  }

  function sessaoNoIndexedDB(){
    return new Promise(function(resolve){
      try{
        if(!window.indexedDB || typeof indexedDB.databases !== 'function') return resolve(false);
        indexedDB.databases().then(function(lista){
          if(!lista || !lista.length) return resolve(false);
          for(var i = 0; i < lista.length; i++){
            var n = lista[i] && lista[i].name;
            if(n && n.indexOf('firebaseLocalStorage') === 0) return resolve(true);
          }
          resolve(false);
        }).catch(function(){ resolve(false); });
      }catch(e){ resolve(false); }
    });
  }

  function temSessao(){
    if(marcadorLocal()) return Promise.resolve(true);
    return sessaoNoIndexedDB();
  }

  /* ---------- Firebase + loja-login ---------- */
  var promessaLogin = null;
  var loginCarregado = false;

  var _authResolver = null;
  window.m3lAuthPronto = new Promise(function(res){
    _authResolver = res;
    window.__m3lAuthResolver = res;
  });

  function esperarAuth(){
    var p = window.m3lAuthPronto || Promise.resolve();
    var limite = new Promise(function(r){ setTimeout(r, 2500); });
    return Promise.race([p, limite]);
  }

  function stubLogin(){
    if(loginCarregado) return;
    return window.m3lGarantirLogin('login');
  }
  function stubCadastro(){
    if(loginCarregado) return;
    return window.m3lGarantirLogin('cadastro');
  }
  window.m3lAbrirLogin = stubLogin;
  window.m3lAbrirCadastro = stubCadastro;
  window.m3lEmailVerificado = function(){ return true; };

  window.m3lGarantirLogin = function(modo){
    if(!promessaLogin){
      promessaLogin = emSequencia(URL_FB)
        .then(function(){ return carregar('loja-login.js'); })
        .then(function(){ loginCarregado = true; })
        .catch(function(e){
          promessaLogin = null;
          throw e;
        });
    }
    return promessaLogin.then(function(){
      var ph = document.getElementById('m3lLoginBtnPH');
      if(ph) ph.remove();
      if(modo === 'silencioso') return;
      return esperarAuth().then(function(){
        var abrirLogin = (window.m3lAbrirLogin !== stubLogin) ? window.m3lAbrirLogin : null;
        var abrirCadastro = (window.m3lAbrirCadastro !== stubCadastro) ? window.m3lAbrirCadastro : null;
        if(modo === 'cadastro' && abrirCadastro) return abrirCadastro();
        if(abrirLogin) return abrirLogin();
      });
    });
  };

  /* ---------- Botão provisório neutro ---------- */
  function criarBotaoProvisorio(){
    if(document.getElementById('m3lLoginBtnPH')) return;
    var alvo = document.querySelector('.header-inner') || document.querySelector('header');
    if(!alvo) return;
    var b = document.createElement('button');
    b.type = 'button';
    b.id = 'm3lLoginBtnPH';
    b.setAttribute('aria-label', 'Conta');
    b.title = 'Conta';
    b.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;gap:6px;background:#fff;border:1.5px solid #fff;border-radius:999px;padding:8px 16px;min-width:46px;height:34px;cursor:progress;font-family:inherit;box-shadow:0 2px 6px rgba(0,0,0,.14);margin-left:12px;';
    b.innerHTML = '<span style="display:inline-block;width:14px;height:14px;border-radius:50%;background:#dfe4ee;"></span>';
    b.onclick = function(){
      b.style.cursor = 'pointer';
      window.m3lGarantirLogin('login').catch(function(){
        b.style.cursor = 'progress';
        alert('Não foi possível carregar a conta agora. Verifique sua conexão e tente novamente.');
      });
    };
    alvo.appendChild(b);
  }

  /* ---------- Aquecimento ---------- */
  function aquecerLogin(){
    temSessao().then(function(tem){
      if(tem) return window.m3lGarantirLogin('silencioso');
      var rodar = function(){ window.m3lGarantirLogin('silencioso').catch(function(){}); };
      if('requestIdleCallback' in window){
        requestIdleCallback(rodar, { timeout: 3500 });
      }else{
        setTimeout(rodar, 2500);
      }
    }).catch(function(){});
  }

  function aquecerPagamento(){
    window.m3lGarantirMercadoPago().catch(function(){});
  }

  /* ---------- Inicialização ---------- */
  var jaIniciou = false;

  function iniciar(){
    if(jaIniciou) return;
    jaIniciou = true;

    criarBotaoProvisorio();

    var _abrir = window.abrirCarrinho;
    if(typeof _abrir === 'function'){
      window.abrirCarrinho = function(){
        aquecerPagamento();
        return _abrir.apply(this, arguments);
      };
    }
    var _flutuar = window.flutuanteAbrir;
    if(typeof _flutuar === 'function'){
      window.flutuanteAbrir = function(){
        aquecerPagamento();
        return _flutuar.apply(this, arguments);
      };
    }

    aquecerLogin();
  }

  if(document.readyState === 'interactive' || document.readyState === 'complete'){
    setTimeout(iniciar, 0);
  }else{
    document.addEventListener('DOMContentLoaded', iniciar);
  }

  window.addEventListener('pageshow', function(ev){
    if(ev.persisted){
      jaIniciou = false;
      iniciar();
    }
  });
})();