/* ============================================================
   MEU 3D LABS — enviar-projeto.js v3.2
   + Visualizador 3D (STL/3MF) com estimativa de investimento
   ============================================================ */
(function(){
  'use strict';
  /* ==================== CONFIG ==================== */
  var API_ORCAMENTOS = 'https://meu3dlabs-backend.onrender.com/api/orcamentos';
  var API_VERIFICACAO = 'https://meu3dlabs-backend.onrender.com/api/auth/enviar-verificacao';
  var WA_NUM = '5521966594803';
    var FATOR_MULTICOR = 1.6;
  var TAXA_URGENCIA = { 'sem-urgencia': 0, 'moderada': 10, 'muito-urgente': 20 };
  var MAPA_URGENCIA = {
    'sem-urgencia': 'Sem urgência (sem taxa)',
    'moderada': 'Urgência moderada (+ R$ 10)',
    'muito-urgente': 'Muito urgente (+ R$ 20)'
  };
  var servicoAtual = 'impressao';
  var tipoCadastro = 'completo';
  var clienteLogado = null;

  /* ==================== ESTADO DO MODELO 3D ==================== */
        var m3d = { nome: '', arquivo: null, larg: 0, alt: 0, prof: 0, pronto: false, estMin: 0, estMax: 0, placas: [], alturaOrig: 0, fatorTamanho: 1 };

  /* ==================== FIREBASE ==================== */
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
  (function iniciarFirebase(){
    try{
      if(typeof firebase === 'undefined'){
        console.warn('[enviar-projeto] SDK do Firebase não carregado.');
        return;
      }
      if(!firebase.apps || !firebase.apps.length){
        firebase.initializeApp(FB_CONFIG);
      }
      if(typeof firebase.auth === 'function') fbAuth = firebase.auth();
      if(typeof firebase.firestore === 'function') fbDb = firebase.firestore();
      if(fbAuth) fbAuth.languageCode = 'pt-BR';
    }catch(e){
      console.warn('[enviar-projeto] Firebase não iniciou:', e && e.message);
    }
  })();

  /* ==================== HELPERS ==================== */
  function $(id){ return document.getElementById(id); }
  function toast(msg){
    var t = $('toastPagina');
    if(!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._t);
    t._t = setTimeout(function(){ t.classList.remove('show'); }, 2800);
  }
  function mostrarErro(campoId, msgId){
    var campo = $(campoId);
    var msg = $(msgId);
    if(campo) campo.classList.add('campo-erro');
    if(msg) msg.style.display = 'block';
  }
  function limparErro(campoId, msgId){
    var campo = $(campoId);
    var msg = $(msgId);
    if(campo) campo.classList.remove('campo-erro');
    if(msg) msg.style.display = 'none';
  }
  function dataBR(iso){
    if(!iso) return '';
    var p = String(iso).split('-');
    if(p.length !== 3) return iso;
    return p[2] + '/' + p[1] + '/' + p[0];
  }
  function hojeISO(){
    var d = new Date();
    return d.getFullYear()
      + '-' + String(d.getMonth() + 1).padStart(2, '0')
      + '-' + String(d.getDate()).padStart(2, '0');
  }

  /* ==================== MÁSCARA WHATSAPP ==================== */
  function formatarWhatsApp(input){
    var v = input.value.replace(/\D/g, '');
    if(v.length > 11) v = v.slice(0, 11);
    if(v.length <= 2){
      input.value = v.length ? '(' + v : '';
    } else if(v.length <= 6){
      input.value = '(' + v.slice(0, 2) + ') ' + v.slice(2);
    } else if(v.length <= 10){
      input.value = '(' + v.slice(0, 2) + ') ' + v.slice(2, 6) + '-' + v.slice(6);
    } else {
      input.value = '(' + v.slice(0, 2) + ') ' + v.slice(2, 7) + '-' + v.slice(7);
    }
  }
  function formatarTelefone(v){
    var d = String(v || '').replace(/\D/g, '').slice(0, 11);
    if(d.length <= 2) return d.length ? '(' + d : '';
    if(d.length <= 6) return '(' + d.slice(0,2) + ') ' + d.slice(2);
    if(d.length <= 10) return '(' + d.slice(0,2) + ') ' + d.slice(2,6) + '-' + d.slice(6);
    return '(' + d.slice(0,2) + ') ' + d.slice(2,7) + '-' + d.slice(7);
  }

  /* ==================== MÁSCARAS DO CADASTRO ==================== */
  function mascararCep(input){
    var v = input.value.replace(/\D/g, '').slice(0, 8);
    input.value = v.length > 5 ? v.slice(0, 5) + '-' + v.slice(5) : v;
  }
  function mascararCpf(input){
    var d = input.value.replace(/\D/g, '').slice(0, 11);
    if(d.length > 9){
      input.value = d.slice(0,3) + '.' + d.slice(3,6) + '.' + d.slice(6,9) + '-' + d.slice(9);
    } else if(d.length > 6){
      input.value = d.slice(0,3) + '.' + d.slice(3,6) + '.' + d.slice(6);
    } else if(d.length > 3){
      input.value = d.slice(0,3) + '.' + d.slice(3);
    } else {
      input.value = d;
    }
  }

  /* ==================== ESTADO DE LOGIN ==================== */
  function aplicarEstadoLogado(u){
    clienteLogado = u || null;
    var blocoVisitante = $('blocoVisitante');
    var blocoLogado    = $('blocoLogado');
    var lblObg         = $('lblEmailObg');
    if(u){
      if(blocoVisitante) blocoVisitante.style.display = 'none';
      if(blocoLogado) blocoLogado.style.display = 'block';
      tipoCadastro = 'logado';
      var nome  = (u.displayName || '').trim();
      var email = u.email || '';
      var lcNome   = $('lcNome');
      var lcEmail  = $('lcEmail');
      var lcAvatar = $('lcAvatar');
      if(lcNome)  lcNome.textContent = nome || 'Cliente';
      if(lcEmail) lcEmail.textContent = email || '—';
      if(lcAvatar){
        var partes = nome.split(/\s+/);
        var ini = ((partes[0] || '').charAt(0) + (partes[1] || '').charAt(0)).toUpperCase();
        lcAvatar.textContent = ini || '👤';
      }
      var nomeEl  = $('nome');
      var emailEl = $('email');
      if(nomeEl && !nomeEl.value.trim() && nome) nomeEl.value = nome;
      if(emailEl && !emailEl.value.trim() && email) emailEl.value = email;
      if(lblObg) lblObg.style.display = 'none';
      if(fbDb){
        fbDb.collection('clientes').doc(u.uid).get()
          .then(function(doc){
            if(!doc.exists) return;
            var d = doc.data() || {};
            var wEl = $('whatsapp');
            if(wEl && !wEl.value && d.whatsapp){
              wEl.value = formatarTelefone(d.whatsapp);
            }
            if(d.foto && lcAvatar){
              lcAvatar.style.background = 'none';
              lcAvatar.innerHTML = '<img src="' + d.foto + '" alt="">';
            }
            atualizarProgresso();
          })
          .catch(function(){});
      }
    } else {
      if(blocoVisitante) blocoVisitante.style.display = 'block';
      if(blocoLogado) blocoLogado.style.display = 'none';
      if(tipoCadastro === 'logado') tipoCadastro = 'completo';
    }
    atualizarProgresso();
  }

  /* ==================== TIPO DE CADASTRO ==================== */
  function selecionarCadastro(card){
    if(!card) return;
    if(clienteLogado) return;
    document.querySelectorAll('.cadastro-card').forEach(function(c){
      c.classList.remove('selected');
    });
    card.classList.add('selected');
    tipoCadastro = card.getAttribute('data-cadastro') || 'simples';
    var beneficios = $('cadastroBeneficios');
    var extra = $('cadastroExtra');
    var lblObg = $('lblEmailObg');
    if(tipoCadastro === 'completo'){
      if(beneficios) beneficios.style.display = 'block';
      if(extra) extra.style.display = 'block';
      if(lblObg) lblObg.style.display = '';
    } else {
      if(beneficios) beneficios.style.display = 'none';
      if(extra) extra.style.display = 'none';
      if(lblObg) lblObg.style.display = 'none';
    }
    atualizarProgresso();
  }
  function abrirCadastroCompleto(){
    if(clienteLogado) return;
    var cardCompleto = document.querySelector('.cadastro-card[data-cadastro="completo"]');
    if(cardCompleto) selecionarCadastro(cardCompleto);
    var extra = $('cadastroExtra');
    if(extra){
      setTimeout(function(){
        extra.scrollIntoView({ behavior:'smooth', block:'center' });
        var s = $('cadSenha');
        if(s) s.focus();
      }, 240);
    }
    toast('⭐ Preencha os dados da conta para garantir os descontos.');
  }
  function ceStatus(msg, tipo){
    var el = $('ceStatus');
    if(!el) return;
    if(!msg){
      el.className = 'ce-status';
      el.textContent = '';
      return;
    }
    el.className = 'ce-status show ' + (tipo || 'info');
    el.textContent = msg;
  }
  function cadastroComGoogle(){
    if(!fbAuth){
      ceStatus('Não foi possível iniciar o Google. Atualize a página e tente novamente.', 'err');
      return;
    }
    var btn = $('btnCadGoogle');
    var rotulo = btn ? btn.innerHTML : '';
    if(btn){ btn.disabled = true; btn.textContent = 'Conectando…'; }
    fbAuth.signInWithPopup(new firebase.auth.GoogleAuthProvider())
      .then(function(cred){
        var u = cred.user;
        var nomeEl = $('nome');
        var emailEl = $('email');
        if(u.displayName && nomeEl && !nomeEl.value.trim()) nomeEl.value = u.displayName;
        if(u.email && emailEl) emailEl.value = u.email;
        ceStatus('✓ Conectado como ' + (u.email || '') + '. Complete os dados restantes.', 'ok');
        atualizarProgresso();
      })
      .catch(function(e){
        var m = {
          'auth/popup-closed-by-user': 'Você fechou a janela antes de concluir.',
          'auth/popup-blocked': 'O navegador bloqueou a janela. Permita popups e tente novamente.',
          'auth/cancelled-popup-request': 'Operação cancelada.',
          'auth/account-exists-with-different-credential': 'Esse e-mail já tem conta com outro método.'
        };
        ceStatus(m[e && e.code] || 'Não foi possível conectar com o Google.', 'err');
      })
      .then(function(){
        if(btn){ btn.disabled = false; btn.innerHTML = rotulo; }
      });
  }

  /* ==================== SERVIÇO ==================== */
  function selecionarServico(card){
    if(!card) return;
    document.querySelectorAll('.servico-card').forEach(function(c){
      c.classList.remove('selected');
    });
    card.classList.add('selected');
    servicoAtual = card.getAttribute('data-servico') || 'impressao';
    var imp = $('campos-impressao');
    var mod = $('campos-modelagem');
    var con = $('campos-consultoria');
    var kv  = $('campos-chaveiro');
    if(imp) imp.style.display = 'none';
    if(mod) mod.style.display = 'none';
    if(con) con.style.display = 'none';
    if(kv)  kv.style.display = 'none';
    if(servicoAtual === 'impressao' && imp) imp.style.display = '';
    else if(servicoAtual === 'modelagem' && mod) mod.style.display = '';
    else if(servicoAtual === 'consultoria' && con) con.style.display = '';
    else if(servicoAtual === 'chaveiro' && kv) kv.style.display = '';
    document.querySelectorAll('.campo-erro').forEach(function(el){
      el.classList.remove('campo-erro');
    });
    document.querySelectorAll('.erro-msg').forEach(function(el){
      el.style.display = 'none';
    });
    atualizarProgresso();
  }

  /* ==================== RADIO PILLS ==================== */
  function marcarPill(input){
    if(!input) return;
    var name = input.name;
    document.querySelectorAll('input[name="' + name + '"]').forEach(function(r){
      var label = r.closest('.radio-pill');
      if(label) label.classList.toggle('selected', r.checked);
    });
    atualizarProgresso();
  }

  /* ==================== COR DA MODELAGEM ==================== */
  function marcarCorTipo(input){
    if(!input) return;
    document.querySelectorAll('input[name="mdCorTipo"]').forEach(function(r){
      var label = r.closest('.radio-pill');
      if(label) label.classList.toggle('selected', r.checked);
    });
    var campo = $('md-cor');
    var dica  = $('md-cor-dica');
    if(input.value === 'multi'){
      if(campo) campo.placeholder = 'Ex.: vermelho, azul e branco';
      if(dica)  dica.textContent = 'Informe as cores que devem aparecer na peça.';
    } else {
      if(campo) campo.placeholder = 'Ex.: azul marinho';
      if(dica)  dica.textContent = 'Uma cor só na peça.';
    }
    atualizarProgresso();
  }

  /* ==================== ARQUIVO 3D ==================== */
  function marcarArquivo(input){
    if(!input) return;
    document.querySelectorAll('.arquivo-card').forEach(function(c){
      c.classList.remove('selected');
    });
    var card = input.closest('.arquivo-card');
    if(card) card.classList.add('selected');
    var errArq = $('err-arquivo');
    if(errArq) errArq.style.display = 'none';
    var blocoM = $('campoModelo3d');
    if(blocoM) blocoM.style.display = (input.value === 'nao') ? 'none' : '';
    if(input.value === 'nao'){
      abrirModalModelagem();
    } else {
      fecharModalModelagem();
    }
    atualizarProgresso();
  }
  function abrirModalModelagem(){
    var m = $('modalModelagem');
    if(!m) return;
    m.classList.add('show');
    document.body.style.overflow = 'hidden';
  }
  function fecharModalModelagem(){
    var m = $('modalModelagem');
    if(!m) return;
    m.classList.remove('show');
    document.body.style.overflow = '';
  }
  function temArquivoPronto(){
    var sel = document.querySelector('input[name="temArquivo"]:checked');
    return sel ? sel.value === 'sim' : false;
  }

  /* ==================== VISUALIZADOR 3D + ESTIMATIVA ==================== */
  function fmtCm(v){
    var n = Number(v) || 0;
    return n.toFixed(1).replace('.', ',');
  }
  function m3dErro(txt){
    var el = $('m3dErro');
    if(!el) return;
    if(!txt){ el.style.display = 'none'; el.textContent = ''; return; }
    el.textContent = txt;
    el.style.display = 'block';
  }
  function m3dLimpar(){
                        m3d = { nome:'', arquivo:null, larg:0, alt:0, prof:0, pronto:false, estMin:0, estMax:0, placas:[], alturaOrig:0, fatorTamanho:1 };
    var caL = $('campoAltura'); if(caL) caL.style.display = 'none';
    var avL = $('alturaDesejada'); if(avL) avL.value = '';
    var palco = $('m3dPalco');
    if(palco) palco.style.display = 'none';
    var drop = $('m3dDrop');
    if(drop){ drop.classList.remove('oculto'); drop.classList.remove('carregando'); }
    var inp = $('m3dFile');
    if(inp) inp.value = '';
        m3dLoading(false);
    var box = $('m3dEstimativa');
    if(box) box.style.display = 'none';
    m3dErro('');
        m3dStatus('');
    if(window.M3LViewer && typeof window.M3LViewer.fechar === 'function'){
      try{ window.M3LViewer.fechar(); }catch(e){}
    }
  }
  function m3dTrocar(){
    m3dLimpar();
    var inp = $('m3dFile');
    if(inp) inp.click();
  }
  var M3D_BASE = 10;         /* taxa fixa do orçamento (R$) */
  var M3D_POR_GRAMA = 0.62;  /* preço por grama de filamento (R$) */
  var M3D_OCUPACAO = 0.35;   /* fração do volume sólido que vira plástico */
  var M3D_DENSIDADE = 1.24;  /* PLA, g/cm³ */
  function m3dRecalcular(){
    if(!m3d.pronto) return;
    var fator = 1;
    var av = $('alturaDesejada');
    if(m3d.alturaOrig > 0 && av && String(av.value).trim() !== ''){
      var des = parseFloat(String(av.value).replace(',', '.'));
      if(des > 0) fator = des / m3d.alturaOrig;
    }
    var vol = 0;
    (m3d.placas || []).forEach(function(p){
      var v = Number(p.vol) || 0;
      if(p.multicolor) v = v * FATOR_MULTICOR;
      vol += v;
    });
    var qtdEl = $('quantidade');
    var qtd = parseInt(qtdEl ? qtdEl.value : 1, 10) || 1;
    var urgEl = document.querySelector('input[name="urgencia"]:checked');
    var taxa = urgEl ? (TAXA_URGENCIA[urgEl.value] || 0) : 0;
    var preco;
    if(vol > 0){
      var vf = vol * Math.pow(fator, 3);
      var occ = 0.35;                                   /* peça pequena ≈ sólida */
      if(vf > 300) occ = Math.max(0.18, 0.35 - (vf - 300) * (0.15 / 2200)); /* peça grande = casca + infill */
      var gramas = vf * M3D_DENSIDADE * occ;
      preco = M3D_BASE + M3D_POR_GRAMA * gramas * qtd;
    } else {
      var base = 0;
      (m3d.placas || []).forEach(function(p){
        var maior = Math.max(p.x, p.y, p.z) * fator;
        base += maior <= 10 ? 25 : (maior <= 20 ? 50 : 100);
      });
      if(!base){
        var maior0 = Math.max(m3d.larg, m3d.alt, m3d.prof) * fator;
        base = maior0 <= 10 ? 25 : (maior0 <= 20 ? 50 : 100);
      }
      preco = base * qtd;
    }
    preco += taxa;
    var min = Math.max(1, Math.round(preco * 0.87 / 5) * 5);
    var max = Math.max(min, Math.round(preco * 1.15 / 5) * 5);
    m3d.estMin = min;
    m3d.estMax = max;
    m3d.fatorTamanho = fator;
    var box = $('m3dEstimativa');
    var val = $('m3dEstValor');
    if(val) val.textContent = 'R$ ' + min + ' a R$ ' + max;
    if(box) box.style.display = 'block';
  }
  var M3D_LIMITE_MB = 300;
    function m3dLoading(ligar){
    var el = $('m3dLoad');
    if(!el) return;
    el.classList.toggle('on', !!ligar);
  }
  function m3dStatus(txt){
    var el = $('m3dStatus');
    if(!el) return;
    if(!txt){ el.style.display = 'none'; el.textContent = ''; return; }
    el.textContent = txt;
    el.style.display = 'block';
  }
  function m3dSelecionar(file){
    if(!file) return;
    var nome = String(file.name || '').toLowerCase();
    if(!/\.(stl|3mf)$/.test(nome)){
      m3dErro('Formato não suportado. Envie um arquivo STL ou 3MF.');
      return;
    }
    if(file.size > M3D_LIMITE_MB * 1024 * 1024){
      m3dErro('Arquivo muito grande (limite de ' + M3D_LIMITE_MB + ' MB). Se precisar, cole o link do arquivo no campo abaixo.');
      return;
    }
    if(!window.M3LViewer || typeof window.M3LViewer.abrir !== 'function'){
      m3dErro('O visualizador 3D não carregou. Verifique sua conexão e tente novamente.');
      return;
    }
    m3dErro('');
    m3dStatus('Lendo o arquivo… isso pode levar alguns segundos em arquivos grandes.');
        m3dLoading(true);
    var drop = $('m3dDrop');
    if(drop) drop.classList.add('carregando');
    var palco = $('m3dPalco');
    if(palco) palco.style.display = 'flex';
    var viewer = $('m3dViewer');
    window.M3LViewer.abrir(viewer, file)
      .then(function(r){
        m3d.nome = file.name;
                m3d.arquivo = file;
        m3d.larg = r.x;
        m3d.alt  = r.y;
        m3d.prof = r.z;
        m3d.pronto = true;
        m3dStatus('');
                m3dLoading(false);
        if(drop){ drop.classList.remove('carregando'); drop.classList.add('oculto'); }
        var nomeEl = $('m3dArqNome');
        if(nomeEl) nomeEl.textContent = file.name;
        var med = $('m3dMedidas');
        if(med){
          var nPl = (r.plates && r.plates.length) ? r.plates.length : 1;
          var p1 = (r.plates && r.plates[0]) ? r.plates[0] : null;
          if(nPl > 1 && p1){
            med.textContent = nPl + ' placas · área da Mesa 1: ' + fmtCm(p1.x) + ' × ' + fmtCm(p1.y) + ' × ' + fmtCm(p1.z) + ' cm' + (r.plates.some(function(pp){ return pp.multicolor; }) ? ' · multicolor' : '');
          } else {
            med.textContent = 'Medidas: ' + fmtCm(r.x) + ' × ' + fmtCm(r.y) + ' × ' + fmtCm(r.z) + ' cm';
          }
        }
        m3d.placas = r.plates || [];
                var maiorCm = 0;
        m3d.placas.forEach(function(p){ maiorCm = Math.max(maiorCm, p.x, p.y, p.z); });
        m3d.alturaOrig = maiorCm;
        var ao = $('alturaOriginal'); if(ao) ao.textContent = fmtCm(maiorCm);
        var avEl = $('alturaDesejada'); if(avEl) avEl.value = fmtCm(maiorCm);
        var caEl = $('campoAltura'); if(caEl) caEl.style.display = '';
        m3dRecalcular();
        atualizarProgresso();
      })
      .catch(function(e){
        m3dStatus('');
                m3dLoading(false);
        if(drop) drop.classList.remove('carregando');
        if(palco) palco.style.display = 'none';
        m3d.pronto = false;
        m3dErro((e && e.message) ? e.message : 'Não foi possível ler o arquivo. Confira se é um STL ou 3MF válido.');
      });
  }

  /* ==================== ATALHO: SOLICITAR MODELAGEM ==================== */
  function solicitarModelagemAqui(){
    fecharModalModelagem();
    var radioNao = document.querySelector('input[name="temArquivo"][value="nao"]');
    if(radioNao){
      radioNao.checked = true;
      document.querySelectorAll('.arquivo-card').forEach(function(c){
        c.classList.remove('selected');
      });
      var cardNao = radioNao.closest('.arquivo-card');
      if(cardNao) cardNao.classList.add('selected');
    }
    var blocoM = $('campoModelo3d');
    if(blocoM) blocoM.style.display = 'none';
    var alvo = $('campoDescricao');
    if(alvo){
      setTimeout(function(){
        alvo.scrollIntoView({ behavior:'smooth', block:'center' });
        var txt = $('descricao');
        if(txt) txt.focus();
      }, 260);
    }
    toast('📐 Continue aqui: descreva a peça e orçamos a modelagem junto.');
    atualizarProgresso();
  }

  /* ==================== URGÊNCIA ==================== */
  function marcarUrgencia(input){
    if(!input) return;
    document.querySelectorAll('.urgencia-card').forEach(function(c){
      c.classList.remove('selected');
    });
    var card = input.closest('.urgencia-card');
    if(card) card.classList.add('selected');
    var errU = $('err-urgencia');
    if(errU) errU.style.display = 'none';
    m3dRecalcular();
    atualizarProgresso();
  }

  /* ==================== SELECT "OUTRO" ==================== */
  function atualizarOutro(sel){
    var box = $('cons-outro-box');
    if(box) box.style.display = (sel && sel.value === 'outro') ? 'block' : 'none';
  }

  /* ==================== LINKS DINÂMICOS ==================== */
  var linkCount = 1;
  function adicionarLink(){
    var container = $('links-container');
    if(!container) return;
    if(linkCount >= 5){
      toast('Máximo de 5 links.');
      return;
    }
    linkCount++;
    var div = document.createElement('div');
    div.className = 'link-item';
    div.innerHTML = '<input type="url" name="link-' + linkCount + '" placeholder="https://makerworld.com/…" oninput="atualizarProgresso()">'
      + '<button type="button" onclick="removerLink(this)" aria-label="Remover link">✕</button>';
    container.appendChild(div);
    atualizarProgresso();
  }
  function removerLink(btn){
    var item = btn.closest('.link-item');
    if(item) item.remove();
    atualizarProgresso();
  }

  /* ==================== PROGRESSO ==================== */
  function atualizarProgresso(){
    var campos = [];
    var nome = $('nome');
    var whats = $('whatsapp');
    if(nome) campos.push(nome.value.trim().length >= 2);
    if(whats) campos.push(whats.value.replace(/\D/g, '').length >= 10);
    if(tipoCadastro === 'completo'){
      var em = $('email');
      if(em) campos.push(!!em.value.trim());
    }
    if(servicoAtual === 'impressao'){
      var qtd = $('quantidade');
      var desc = $('descricao');
      var prazoEl = $('prazo');
      var arqSel = document.querySelector('input[name="temArquivo"]:checked');
      var urgSel = document.querySelector('input[name="urgencia"]:checked');
      if(qtd) campos.push(parseInt(qtd.value, 10) > 0);
      if(desc) campos.push(desc.value.trim().length >= 10);
      if(prazoEl) campos.push(prazoEl.value !== '');
      if(arqSel) campos.push(true);
      if(urgSel) campos.push(true);
    } else if(servicoAtual === 'modelagem'){
      var mdTipo = $('md-tipo');
      var mdRef  = $('md-ref');
      if(mdTipo) campos.push(!!mdTipo.value);
      if(mdRef)  campos.push(mdRef.value.trim().length >= 10);
    } else if(servicoAtual === 'consultoria'){
      var horas = $('horas');
      var tema = $('cons-tema');
      if(horas) campos.push(horas.value !== '');
      if(tema) campos.push(tema.value.trim().length >= 10);
    } else if(servicoAtual === 'chaveiro'){
      var kdP = kvDados();
      var temNomeP = kdP.semNome || (kdP.nomes || []).some(function(n){ return n.texto && n.texto.length >= 2; });
      campos.push(!!temNomeP);
      var kvQp = $('kvQtd');
      var kvPp = $('kvPrazo');
      if(kvQp) campos.push(parseInt(kvQp.value, 10) > 0);
      if(kvPp) campos.push(kvPp.value !== '');
    }
    var preenchidos = campos.filter(Boolean).length;
    var pct = campos.length ? Math.round((preenchidos / campos.length) * 100) : 0;
    var barra = $('progressoBarra');
    if(barra) barra.style.width = pct + '%';
  }

  /* ==================== VALIDAÇÃO ==================== */
  function validarCampos(){
    var ok = true;
    var nome = $('nome');
    if(!nome || !nome.value.trim() || nome.value.trim().length < 2){
      mostrarErro('campoNome', 'err-nome');
      ok = false;
    } else limparErro('campoNome', 'err-nome');
    var whats = $('whatsapp');
    var whatsNums = whats ? whats.value.replace(/\D/g, '') : '';
    if(whatsNums.length < 10 || whatsNums.length > 11){
      mostrarErro('campoWhatsapp', 'err-whatsapp');
      ok = false;
    } else limparErro('campoWhatsapp', 'err-whatsapp');
    var emailEl = $('email');
    var emailVal = emailEl ? emailEl.value.trim() : '';
    var emailOk = !emailVal || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal);
    if(!emailVal){
      mostrarErro('campoEmail', 'err-email');
      var errEm = $('err-email');
      if(errEm) errEm.textContent = 'Informe um e-mail — é por ele que enviamos o orçamento e o acompanhamento.';
      ok = false;
    } else if(!emailOk){
      mostrarErro('campoEmail', 'err-email');
      var errEm2 = $('err-email');
      if(errEm2) errEm2.textContent = 'E-mail inválido.';
      ok = false;
    } else {
      limparErro('campoEmail', 'err-email');
    }
    if(servicoAtual === 'impressao'){
      var qtd = $('quantidade');
      if(!qtd || !qtd.value || parseInt(qtd.value, 10) < 1){
        mostrarErro('campoQuantidade', 'err-quantidade');
        ok = false;
      } else limparErro('campoQuantidade', 'err-quantidade');
      var desc = $('descricao');
      if(!desc || !desc.value.trim() || desc.value.trim().length < 10){
        mostrarErro('campoDescricao', 'err-descricao');
        ok = false;
      } else limparErro('campoDescricao', 'err-descricao');
      var prazo = $('prazo');
      if(!prazo || !prazo.value){
        mostrarErro('campoPrazo', 'err-prazo');
        ok = false;
      } else if(prazo.value < hojeISO()){
        mostrarErro('campoPrazo', 'err-prazo');
        var errP = $('err-prazo');
        if(errP) errP.textContent = 'A data não pode ser anterior a hoje.';
        ok = false;
      } else limparErro('campoPrazo', 'err-prazo');
      var arqSel = document.querySelector('input[name="temArquivo"]:checked');
      if(!arqSel){
        var errArq = $('err-arquivo');
        if(errArq) errArq.style.display = 'block';
        ok = false;
      } else {
        var errArq2 = $('err-arquivo');
        if(errArq2) errArq2.style.display = 'none';
      }
      var urgSel = document.querySelector('input[name="urgencia"]:checked');
      if(!urgSel){
        var errU = $('err-urgencia');
        if(errU) errU.style.display = 'block';
        ok = false;
      } else {
        var errU2 = $('err-urgencia');
        if(errU2) errU2.style.display = 'none';
      }
    }
    if(servicoAtual === 'modelagem'){
      var mdTipo = $('md-tipo');
      if(!mdTipo || !mdTipo.value){
        mostrarErro('campoMdTipo', 'err-md-tipo');
        ok = false;
      } else limparErro('campoMdTipo', 'err-md-tipo');
      var mdRef = $('md-ref');
      if(!mdRef || mdRef.value.trim().length < 10){
        mostrarErro('campoMdRef', 'err-md-ref');
        ok = false;
      } else limparErro('campoMdRef', 'err-md-ref');
    }
    if(servicoAtual === 'consultoria'){
      var horas = $('horas');
      if(!horas || !horas.value){
        mostrarErro('campoHoras', 'err-horas');
        ok = false;
      } else limparErro('campoHoras', 'err-horas');
      var tema = $('cons-tema');
      if(!tema || !tema.value.trim() || tema.value.trim().length < 10){
        mostrarErro('campoConsTema', 'err-cons-tema');
        ok = false;
      } else limparErro('campoConsTema', 'err-cons-tema');
    }

    if(servicoAtual === 'chaveiro'){
      var kdV = kvDados();
      var temNomeV = kdV.semNome || (kdV.nomes || []).some(function(n){ return n.texto && n.texto.length >= 2; });
      if(!temNomeV){
        mostrarErro('campoKvNome', 'err-kv-nome');
        ok = false;
      } else limparErro('campoKvNome', 'err-kv-nome');
      var kvQV = $('kvQtd');
      if(!kvQV || parseInt(kvQV.value, 10) < 1){
        mostrarErro('campoKvQtd', 'err-kv-qtd');
        ok = false;
      } else limparErro('campoKvQtd', 'err-kv-qtd');
      var kvPV = $('kvPrazo');
      if(!kvPV || !kvPV.value){
        mostrarErro('campoKvPrazo', 'err-kv-prazo');
        ok = false;
      } else limparErro('campoKvPrazo', 'err-kv-prazo');
      var faltaLogo = (kdV.orns || []).some(function(o){ return o.tipo === 'logo' && !o.logoNome; });
      var errLV = $('err-kv-logo');
      if(faltaLogo){
        if(errLV) errLV.style.display = 'block';
        ok = false;
      } else if(errLV) errLV.style.display = 'none';
    }

    if(tipoCadastro === 'completo'){
      var s1 = $('cadSenha') ? $('cadSenha').value : '';
      var s2 = $('cadSenha2') ? $('cadSenha2').value : '';
      if(s1.length < 6){
        ceStatus('A senha da conta precisa de pelo menos 6 caracteres. Se preferir não criar conta, escolha "Cadastro simples".', 'err');
        var exC = $('cadastroExtra');
        if(exC) exC.scrollIntoView({ behavior:'smooth', block:'center' });
        ok = false;
      } else if(s1 !== s2){
        ceStatus('As senhas não conferem.', 'err');
        var exC2 = $('cadastroExtra');
        if(exC2) exC2.scrollIntoView({ behavior:'smooth', block:'center' });
        ok = false;
      } else {
        ceStatus('');
      }
    }
    if(!ok){
      var primeiroErro = document.querySelector('.campo-erro');
      if(primeiroErro) primeiroErro.scrollIntoView({ behavior:'smooth', block:'center' });
    }
    return ok;
  }

  /* ==================== CHAVEIRO PERSONALIZADO ==================== */
    var MAPA_KV_FMT = { retangular:'Retangular', coracao:'Coração', redondo:'Redondo', triangulo:'Triângulo', hexagono:'Hexágono', losango:'Losango', escudo:'Escudo', oval:'Oval' };
    var MAPA_KV_ORN = { flor:'Florzinha', coracao:'Coração', estrela:'Estrela', nenhum:'Sem ornamento', logo:'Logo enviada', outros:'Outros' };
  function kvDados(){
    if(window.KV && typeof window.KV.dados === 'function'){
      try{
        var d = window.KV.dados();
        if(d) return d;
      }catch(e){}
    }
    return { semNome:false, nomes:[], orns:[], formatoLabel:'', furoLabel:'', corNome:'' };
  }
  function kvAtualizarPreco(){
    var el = $('kvPreco');
    if(!el) return;
    var q = parseInt(($('kvQtd') && $('kvQtd').value) || 1, 10) || 1;
    var nfc = $('kvNfc') && $('kvNfc').checked;
    var base = nfc ? 24.90 : 14.90;
    var min = (base * q).toFixed(2).replace('.', ',');
    el.textContent = 'Estimativa para ' + q + ' un.: R$ ' + min + '.';
  }
  window.kvAtualizarPreco = kvAtualizarPreco;

  /* ==================== MONTAR DESCRIÇÃO ==================== */
  function montarDescricao(){
    var linhas = [];
    if(servicoAtual === 'impressao'){
      linhas.push('Quantidade: ' + $('quantidade').value);
      linhas.push('Descrição: ' + $('descricao').value.trim());
      var prazoEl = $('prazo');
      if(prazoEl && prazoEl.value){
        linhas.push('Prazo desejado: ' + dataBR(prazoEl.value));
      }
      var urgEl = document.querySelector('input[name="urgencia"]:checked');
      if(urgEl){
        linhas.push('Nível de urgência: ' + (MAPA_URGENCIA[urgEl.value] || urgEl.value));
      }
      if(temArquivoPronto()){
        linhas.push('Já possui arquivo 3D: sim');
      } else {
        linhas.push('Já possui arquivo 3D: não — precisa de modelagem (serviço pago, orçado separadamente)');
      }
      var matEl = $('material');
      if(matEl && matEl.value) linhas.push('Material desejado: ' + matEl.value);
      if(m3d.pronto){
        linhas.push('Arquivo 3D: ' + m3d.nome + ' (' + fmtCm(m3d.larg) + ' × ' + fmtCm(m3d.alt) + ' × ' + fmtCm(m3d.prof) + ' cm)');
        if(m3d.estMin) linhas.push('Estimativa pelo tamanho: R$ ' + m3d.estMin + ' a R$ ' + m3d.estMax + ' (valor estimado — orçamento final após análise)');
      }

        var avT = $('alturaDesejada');
        if(avT && String(avT.value).trim() !== '' && m3d.alturaOrig){
          linhas.push('Tamanho desejado: ' + String(avT.value).replace('.', ',') + ' cm (original do arquivo: ' + fmtCm(m3d.alturaOrig) + ' cm)');
        }

      var links = [];
      document.querySelectorAll('#links-container input').forEach(function(inp){
        if(inp.value.trim()) links.push(inp.value.trim());
      });
      if(links.length) linhas.push('Links: ' + links.join(' | '));
    }
    if(servicoAtual === 'modelagem'){
      var mapTipo = {
        'chaveiro':'Chaveiro com nome', 'letra':'Letra / nome em relevo',
        'lembranca':'Lembrancinha personalizada', 'personagem':'Personagem ou boneco',
        'retrato':'Retrato / busto', 'decorativa':'Peça decorativa',
        'brinde':'Brinde para empresa', 'prototipo':'Protótipo / peça funcional',
        'ajuste':'Ajuste em arquivo existente', 'outro':'Outro'
      };
      var tipoVal = $('md-tipo') ? $('md-tipo').value : '';
      linhas.push('Tipo de projeto: ' + (mapTipo[tipoVal] || tipoVal));
      linhas.push('Briefing: ' + $('md-ref').value.trim());
      var corTipoSel = document.querySelector('input[name="mdCorTipo"]:checked');
      var corTipo = corTipoSel ? corTipoSel.value : 'mono';
      var corVal = $('md-cor') ? $('md-cor').value.trim() : '';
      if(corVal){
        linhas.push('Cor: ' + (corTipo === 'multi' ? 'multicolor — ' : 'monocromático — ') + corVal);
      }
      var mdPrazo = $('md-prazo');
      if(mdPrazo && mdPrazo.value) linhas.push('Prazo desejado: ' + dataBR(mdPrazo.value));
      var mdObs = $('md-obs');
      if(mdObs && mdObs.value.trim()) linhas.push('Observação: ' + mdObs.value.trim());
      linhas.push('Ciente: modelagem é serviço pago, paga antes do início');
    }
    if(servicoAtual === 'chaveiro'){
      var kvd = kvDados();
      linhas.push('Peça: Chaveiro personalizado');
      linhas.push('Formato: ' + kvd.formatoLabel);
      linhas.push('Tamanho do furo: ' + kvd.furoLabel);
            linhas.push('Encaixe: ' + (kvd.encaixe || 'Furo passante (frontal)'));
                  if(kvd.nfc) linhas.push('Tag NFC: sim (sujeito ao tamanho do chaveiro — avaliar)');
            if(kvd.dim) linhas.push('Tamanho do chaveiro: ' + kvd.dim.larg + ' × ' + kvd.dim.alt + ' × ' + kvd.dim.esp + ' mm (largura × altura × espessura)');
      linhas.push('Cor do chaveiro: ' + kvd.corNome);
      if(kvd.semNome){
        linhas.push('Nome: sem nome (somente ornamento/logo)');
      } else {
        (kvd.nomes || []).forEach(function(n, i){
          linhas.push('Nome ' + (i + 1) + ': ' + (n.texto || '—') + ' | fonte: ' + n.fonteLabel + ' | cor: ' + n.corNome + ' | tamanho: ' + n.tam + '% | profundidade: ' + n.prof + ' | giro: ' + (n.giro || 0) + '°');
        });
      }
      (kvd.orns || []).forEach(function(o, i){
                linhas.push('Ornamento ' + (i + 1) + ': ' + o.tipoLabel + ' | cor: ' + o.corNome + ' | tamanho: ' + o.tam + '% | profundidade: ' + o.prof + ' | giro: ' + (o.giro || 0) + '°');
        if(o.logoNome) linhas.push('Arquivo da logo ' + (i + 1) + ': ' + o.logoNome);
      });
      linhas.push('Quantidade: ' + ($('kvQtd') ? $('kvQtd').value : '1'));
      var kvPr = $('kvPrazo');
      if(kvPr && kvPr.value) linhas.push('Prazo desejado: ' + dataBR(kvPr.value));
    }
    if(servicoAtual === 'consultoria'){
      var horasVal = $('horas').value;
      if(horasVal === 'outro'){
        var extra = $('cons-outro-texto');
        horasVal = (extra && extra.value.trim()) ? extra.value.trim() : 'período a combinar';
      } else {
        horasVal = horasVal + ' hora(s)';
      }
      linhas.push('Período: ' + horasVal);
      linhas.push('Tema: ' + $('cons-tema').value.trim());
      var nivel = document.querySelector('input[name="nivel"]:checked');
      if(nivel){
        var mapNivel = { 'iniciante':'Iniciante', 'intermediario':'Intermediário', 'avancado':'Avançado' };
        linhas.push('Nível: ' + (mapNivel[nivel.value] || nivel.value));
      }
    }
    if(tipoCadastro === 'completo'){
      linhas.push('Cadastro: completo (cupom 10% 1ª compra na loja + 5% no 1º projeto)');
    } else if(tipoCadastro === 'logado'){
      linhas.push('Cliente: já cadastrado');
    } else {
      linhas.push('Cadastro: simples');
    }
    return linhas.join('\n');
  }

  /* ==================== TEXTO WHATSAPP ==================== */
  function montarTextoWhatsApp(pedidoId){
    var nome = $('nome').value.trim();
    var whats = $('whatsapp').value.trim();
    var email = $('email').value.trim();
    var servicoNome = {
      'impressao':'Impressão 3D',
      'modelagem':'Modelagem 3D',
      'consultoria':'Consultoria 3D',
            'chaveiro':'Chaveiro personalizado',
    }[servicoAtual] || servicoAtual;
    var txt = '🆕 *Novo projeto — ' + servicoNome + '*\n';
    txt += '\n*Pedido:* ' + pedidoId;
    txt += '\n*Nome:* ' + nome;
    txt += '\n*WhatsApp:* ' + whats;
    if(email) txt += '\n*E-mail:* ' + email;
    if(tipoCadastro === 'completo'){
      txt += '\n*Cadastro:* completo 🎁 (cupom 10% 1ª compra na loja + 5% 1º projeto)';
    } else if(tipoCadastro === 'logado'){
      txt += '\n*Cliente:* já cadastrado';
    }
    txt += '\n\n' + montarDescricao();
    txt += '\n\n_Enviado pelo site meu3dlabs.com.br_';
    return txt;
  }

  /* ==================== GERAR ID ==================== */
  function gerarPedidoId(){
    var d = new Date();
    var dia = String(d.getDate()).padStart(2, '0');
    var mes = String(d.getMonth() + 1).padStart(2, '0');
    var aleat = Math.floor(Math.random() * 9000) + 1000;
    return 'M3D-' + aleat + '-' + dia + mes;
  }

  /* ==================== CONTA (CADASTRO COMPLETO) ==================== */
  function criarContaSeCompleto(){
    if(clienteLogado) return Promise.resolve(clienteLogado);
    if(tipoCadastro !== 'completo') return Promise.resolve(null);
    if(!fbAuth) return Promise.resolve(null);
    var emailCad = $('email') ? $('email').value.trim() : '';
    var senha    = $('cadSenha') ? $('cadSenha').value : '';
    var senha2   = $('cadSenha2') ? $('cadSenha2').value : '';
    var nomeCli  = $('nome') ? $('nome').value.trim() : '';
    if(fbAuth.currentUser) return Promise.resolve(fbAuth.currentUser);
    if(!emailCad) return Promise.reject(new Error('Informe um e-mail para criar a conta.'));
    if(senha.length < 6) return Promise.reject(new Error('A senha precisa ter pelo menos 6 caracteres.'));
    if(senha !== senha2) return Promise.reject(new Error('As senhas não conferem.'));
    return fbAuth.createUserWithEmailAndPassword(emailCad, senha)
      .then(function(cred){
        return cred.user.updateProfile({ displayName: nomeCli })
          .then(function(){ return cred.user; });
      })
      .then(function(user){
        user.getIdToken(true)
          .then(function(tk){
            return fetch(API_VERIFICACAO, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ idToken: tk })
            });
          })
          .catch(function(){ user.sendEmailVerification().catch(function(){}); });
        return user;
      })
      .catch(function(e){
        if(e && e.code === 'auth/email-already-in-use'){
          return fbAuth.signInWithEmailAndPassword(emailCad, senha)
            .then(function(c){ return c.user; });
        }
        if(e && e.code === 'auth/weak-password'){
          throw new Error('A senha precisa ter pelo menos 6 caracteres.');
        }
        if(e && e.code === 'auth/invalid-email'){
          throw new Error('E-mail inválido.');
        }
        throw e;
      });
  }
  function salvarPerfilFirestore(usuario){
    if(!usuario || !fbDb) return Promise.resolve();
    if(clienteLogado){
      var w = $('whatsapp').value.replace(/\D/g, '');
      if(!w) return Promise.resolve();
      return fbDb.collection('clientes').doc(usuario.uid)
        .set({ whatsapp: w }, { merge: true })
        .catch(function(){});
    }
    var dados = {
      nome: $('nome').value.trim(),
      email: usuario.email || ($('email') ? $('email').value.trim() : ''),
      whatsapp: $('whatsapp').value.replace(/\D/g, '')
    };
    var dia = $('cadDia') ? parseInt($('cadDia').value, 10) : null;
    var mes = $('cadMes') ? parseInt($('cadMes').value, 10) : null;
    var cep = $('cadCep') ? $('cadCep').value.replace(/\D/g, '') : '';
    var cpf = $('cadCpf') ? $('cadCpf').value.replace(/\D/g, '') : '';
    if(dia) dados.nascimentoDia = dia;
    if(mes) dados.nascimentoMes = mes;
    if(cep) dados.cep = cep;
    if(cpf) dados.cpf = cpf;
    return fbDb.collection('clientes').doc(usuario.uid)
      .set(dados, { merge: true })
      .then(function(){
        return fbDb.collection('clientes_publico').doc(usuario.uid)
          .set({ email: String(dados.email || '').toLowerCase(), foto: '' }, { merge: true })
          .catch(function(){});
      })
      .catch(function(err){
        console.warn('[enviar-projeto] perfil não salvo:', err && err.message);
      });
  }

  /* ==================== ARQUIVOS DO PEDIDO (3MF/STL/logo) ==================== */
  function montarArquivosPedido(){
    var lista = [];
    if(servicoAtual === 'impressao' && m3d && m3d.arquivo){
      lista.push({ nome: m3d.arquivo.name || 'arquivo', blob: m3d.arquivo });
    }
    if(servicoAtual === 'chaveiro'){
      var extras = [];
      try{ if(window.KV && window.KV.arquivosExtras) extras = window.KV.arquivosExtras() || []; }catch(e){}
      extras.forEach(function(a){ lista.push({ nome: a.nome, blob: a.blob }); });
      if(window.KV && typeof window.KV.gerar3MF === 'function'){
        return window.KV.gerar3MF()
          .then(function(blob){
            if(blob) lista.unshift({ nome: 'chaveiro-personalizado.3mf', blob: blob });
            return lista;
          })
          .catch(function(){ return lista; });
      }
    }
    return Promise.resolve(lista);
  }
  function enviarArquivosPedido(id){
    return montarArquivosPedido().then(function(lista){
      if(!lista || !lista.length) return null;
      var fd = new FormData();
      lista.forEach(function(a){
        var f = (a.blob instanceof Blob) ? a.blob : new Blob([a.blob]);
        fd.append('arquivos', f, a.nome || 'arquivo');
      });
      return fetch(API_ORCAMENTOS + '/' + id + '/arquivos', { method: 'POST', body: fd })
        .then(function(r){ if(!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
    });
  }

  /* ==================== ENVIAR ==================== */
  function enviarProjeto(ev){
    if(ev) ev.preventDefault();
    if(!validarCampos()) return;
    var btn = $('btnEnviar');
    var btnTxt = btn ? btn.querySelector('.btn-txt') : null;
    if(btn){
      btn.disabled = true;
      btn.classList.add('loading');
    }
    if(btnTxt) btnTxt.textContent = 'Enviando…';
    var payload = {
      nome: $('nome').value.trim(),
      whatsapp: $('whatsapp').value.trim(),
      email: $('email').value.trim() || null,
      servico: servicoAtual,
      descricao: montarDescricao(),
      tipo_cadastro: tipoCadastro,
      cliente_novo: tipoCadastro === 'completo'
    };
    if(servicoAtual === 'impressao'){
      var urgVal = document.querySelector('input[name="urgencia"]:checked');
      var urgKey = urgVal ? urgVal.value : 'sem-urgencia';
      payload.quantidade = parseInt($('quantidade').value, 10) || 1;
      payload.prazo = $('prazo').value || null;
      payload.urgencia = urgKey;
      payload.taxa_urgencia = TAXA_URGENCIA[urgKey] || 0;
      payload.tem_arquivo = temArquivoPronto();
      payload.precisa_modelagem = !temArquivoPronto();
      payload.material = $('material') ? ($('material').value || null) : null;
      if(m3d.pronto){
        payload.arquivo_nome = m3d.nome;
        payload.arquivo_dimensoes_cm = fmtCm(m3d.larg) + 'x' + fmtCm(m3d.alt) + 'x' + fmtCm(m3d.prof);
        payload.estimativa_min = m3d.estMin;
        payload.estimativa_max = m3d.estMax;
      }
      var links = [];
      document.querySelectorAll('#links-container input').forEach(function(inp){
        if(inp.value.trim()) links.push(inp.value.trim());
      });
      payload.links = links;
    }
    if(servicoAtual === 'modelagem'){
      var corTipoPay = document.querySelector('input[name="mdCorTipo"]:checked');
      payload.modelagem_tipo = $('md-tipo') ? $('md-tipo').value : '';
      payload.modelagem_briefing = $('md-ref') ? $('md-ref').value.trim() : '';
      payload.modelagem_cor_tipo = corTipoPay ? corTipoPay.value : 'mono';
      payload.cor = $('md-cor') ? ($('md-cor').value.trim() || null) : null;
      payload.prazo = $('md-prazo') ? ($('md-prazo').value || null) : null;
      payload.observacao = $('md-obs') ? ($('md-obs').value.trim() || null) : null;
      payload.precisa_modelagem = true;
    }
    if(servicoAtual === 'consultoria'){
      payload.horas = $('horas').value;
      payload.tema = $('cons-tema').value.trim();
      var nivelSel = document.querySelector('input[name="nivel"]:checked');
      payload.nivel = nivelSel ? nivelSel.value : 'iniciante';
          }
    if(servicoAtual === 'chaveiro'){
      var kvdPay = kvDados();
      payload.quantidade = parseInt($('kvQtd').value, 10) || 1;
      payload.prazo = $('kvPrazo').value || null;
      payload.tipo_peca = 'chaveiro';
      payload.chaveiro_formato = kvdPay.formatoLabel;
      payload.chaveiro_furo = kvdPay.furoLabel;
            if(kvdPay.dim){
        payload.chaveiro_larg_mm = kvdPay.dim.larg;
        payload.chaveiro_alt_mm = kvdPay.dim.alt;
        payload.chaveiro_esp_mm = kvdPay.dim.esp;
      }
      payload.chaveiro_cor = kvdPay.corNome;
      payload.chaveiro_sem_nome = !!kvdPay.semNome;
      payload.chaveiro_nome = (kvdPay.nomes && kvdPay.nomes[0]) ? kvdPay.nomes[0].texto : null;
      payload.chaveiro_ornamento = (kvdPay.orns && kvdPay.orns[0]) ? kvdPay.orns[0].tipoLabel : null;
      payload.chaveiro_nomes = kvdPay.nomes || [];
      payload.chaveiro_ornamentos = kvdPay.orns || [];
      payload.precisa_modelagem = false;
    }
    criarContaSeCompleto()
      .then(function(usuario){
        if(usuario){
          payload.uid = usuario.uid;
          return salvarPerfilFirestore(usuario).then(function(){ return usuario; });
        }
        return null;
      })
      .catch(function(err){
        if(err && err.message){
          ceStatus(err.message + ' Enviando como cadastro simples.', 'err');
          toast('⚠️ ' + err.message);
        }
        payload.tipo_cadastro = 'simples';
        payload.cliente_novo = false;
        return null;
      })
      .then(function(){
        return fetch(API_ORCAMENTOS, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      })
      .then(function(r){
        if(!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function(res){
        var idRes = res && (res.pedido_id || res.id || res.numero);
        var pedidoId = (idRes && String(idRes).trim()) ? String(idRes).trim() : gerarPedidoId();
        var idNum = res && res.id;
        if(idNum){
          if(btnTxt) btnTxt.textContent = 'Gerando e enviando arquivo…';
          return enviarArquivosPedido(idNum).then(
            function(){ sucesso(pedidoId, false); },
            function(err){
              console.warn('[enviar-projeto] arquivo não enviado:', err && err.message);
              toast('⚠️ O arquivo não subiu automaticamente — envie pelo WhatsApp.');
              sucesso(pedidoId, false);
            }
          );
        }
        sucesso(pedidoId, false);
      })
      .catch(function(err){
        if(window.console && console.warn){
          console.warn('[enviar-projeto] Falha ao registrar:', err && err.message);
        }
        var pedidoId = gerarPedidoId();
        sucesso(pedidoId, true);
      })
      .then(function(){
        if(btn){
          btn.disabled = false;
          btn.classList.remove('loading');
        }
        if(btnTxt) btnTxt.textContent = 'Enviar projeto e falar no WhatsApp';
      });
  }

  /* ==================== SUCESSO ==================== */
  function sucesso(pedidoId, offline){
    var txt = montarTextoWhatsApp(pedidoId);
    var waUrl = 'https://wa.me/' + WA_NUM + '?text=' + encodeURIComponent(txt);
    var overlay = $('successOverlay');
    var idEl = $('successPedidoId');
    var btnWa = $('btnSucessoWa');
    if(idEl) idEl.textContent = pedidoId;
    if(btnWa) btnWa.href = waUrl;
    if(overlay) overlay.classList.add('show');

    if(offline){
      toast('Projeto preparado. Se o WhatsApp não abrir, clique no botão.');
    }
    var form = $('projetoForm');
    if(form) form.reset();
    var prazoReset = $('prazo');
    if(prazoReset){
      prazoReset.value = '';
      prazoReset.setAttribute('min', hojeISO());
    }
    fecharModalModelagem();
    m3dLimpar();
    var matReset = $('material');
    if(matReset) matReset.value = '';
    document.querySelectorAll('.servico-card').forEach(function(c){
      c.classList.remove('selected');
    });
    var primeiro = document.querySelector('.servico-card[data-servico="impressao"]');
    if(primeiro){
      primeiro.classList.add('selected');
      servicoAtual = 'impressao';
    }
    var imp = $('campos-impressao');
    var con = $('campos-consultoria');
    var kvReset = $('campos-chaveiro');
    if(kvReset) kvReset.style.display = 'none';
    var kvQ2 = $('kvQtd'); if(kvQ2) kvQ2.value = '1';
    var kvPz2 = $('kvPrazo'); if(kvPz2) kvPz2.value = '';
    var kvSemEl = $('kvSemNome'); if(kvSemEl) kvSemEl.checked = false;
    if(window.KV && typeof window.KV.reset === 'function') window.KV.reset();
    if(typeof kvAtualizarPreco === 'function') kvAtualizarPreco();
    if(imp) imp.style.display = '';
    if(con) con.style.display = 'none';
    var modR = $('campos-modelagem');
    if(modR) modR.style.display = 'none';
    ['md-tipo','md-ref','md-cor','md-prazo','md-obs'].forEach(function(id){
      var el = $(id);
      if(el) el.value = '';
    });
    var corMono = document.querySelector('input[name="mdCorTipo"][value="mono"]');
    if(corMono){
      corMono.checked = true;
      document.querySelectorAll('input[name="mdCorTipo"]').forEach(function(r){
        var lb = r.closest('.radio-pill');
        if(lb) lb.classList.toggle('selected', r.checked);
      });
    }
    var mdCorInput = $('md-cor');
    if(mdCorInput) mdCorInput.placeholder = 'Ex.: azul marinho';
    var mdCorDica = $('md-cor-dica');
    if(mdCorDica) mdCorDica.textContent = 'Uma cor só na peça.';
    document.querySelectorAll('.arquivo-card').forEach(function(c){
      c.classList.remove('selected');
    });
    var primeiroArq = document.querySelector('.arquivo-card input[value="sim"]');
    if(primeiroArq){
      primeiroArq.checked = true;
      var cardArq = primeiroArq.closest('.arquivo-card');
      if(cardArq) cardArq.classList.add('selected');
    }
    var blocoMReset = $('campoModelo3d');
    if(blocoMReset) blocoMReset.style.display = '';
    document.querySelectorAll('.urgencia-card').forEach(function(c){
      c.classList.remove('selected');
    });
    var urgPadrao = document.querySelector('.urgencia-card input[value="sem-urgencia"]');
    if(urgPadrao){
      urgPadrao.checked = true;
      var cardUrg = urgPadrao.closest('.urgencia-card');
      if(cardUrg) cardUrg.classList.add('selected');
    }
    document.querySelectorAll('.radio-pill').forEach(function(p){
      var inp = p.querySelector('input');
      p.classList.toggle('selected', !!(inp && inp.checked));
    });
    var container = $('links-container');
    if(container){
      var itens = container.querySelectorAll('.link-item');
      for(var i = itens.length - 1; i > 0; i--){
        itens[i].remove();
      }
      var primeiroInput = container.querySelector('input');
      if(primeiroInput) primeiroInput.value = '';
      linkCount = 1;
    }
    var consOutro = $('cons-outro-box');
    if(consOutro) consOutro.style.display = 'none';
    var consOutroTxt = $('cons-outro-texto');
    if(consOutroTxt) consOutroTxt.value = '';
    if(clienteLogado){
      tipoCadastro = 'logado';
      var bVis = $('blocoVisitante');
      var bLog = $('blocoLogado');
      if(bVis) bVis.style.display = 'none';
      if(bLog) bLog.style.display = 'block';
    } else {
      document.querySelectorAll('.cadastro-card').forEach(function(c){
        c.classList.remove('selected');
      });
      var cadCompleto = document.querySelector('.cadastro-card[data-cadastro="completo"]');
      if(cadCompleto){
        cadCompleto.classList.add('selected');
        tipoCadastro = 'completo';
      }
      var beneficios = $('cadastroBeneficios');
      if(beneficios) beneficios.style.display = 'block';
      var extraCad = $('cadastroExtra');
      if(extraCad) extraCad.style.display = 'block';
      var lblObg = $('lblEmailObg');
      if(lblObg) lblObg.style.display = '';
    }
    ['cadSenha','cadSenha2','cadDia','cadCep','cadCpf'].forEach(function(id){
      var elx = $(id);
      if(elx) elx.value = '';
    });
    var cadMesEl = $('cadMes');
    if(cadMesEl) cadMesEl.value = '';
    ceStatus('');
    document.querySelectorAll('.campo-erro').forEach(function(el){
      el.classList.remove('campo-erro');
    });
    document.querySelectorAll('.erro-msg').forEach(function(el){
      el.style.display = 'none';
    });
    var progresso = $('progressoBarra');
    if(progresso) progresso.style.width = '0%';
  }
  function fecharSucesso(){
    var overlay = $('successOverlay');
    if(overlay) overlay.classList.remove('show');
  }

  /* ==================== EXPOR PARA O HTML ==================== */
  window.enviarProjeto = enviarProjeto;
  window.selecionarServico = selecionarServico;
  window.selecionarCadastro = selecionarCadastro;
  window.abrirCadastroCompleto = abrirCadastroCompleto;
  window.cadastroComGoogle = cadastroComGoogle;
  window.mascararCep = mascararCep;
  window.mascararCpf = mascararCpf;
  window.marcarPill = marcarPill;
  window.marcarCorTipo = marcarCorTipo;
  window.marcarArquivo = marcarArquivo;
  window.abrirModalModelagem = abrirModalModelagem;
  window.fecharModalModelagem = fecharModalModelagem;
  window.solicitarModelagemAqui = solicitarModelagemAqui;
  window.marcarUrgencia = marcarUrgencia;
  window.atualizarOutro = atualizarOutro;
  window.adicionarLink = adicionarLink;
  window.removerLink = removerLink;
  window.formatarWhatsApp = formatarWhatsApp;
  window.atualizarProgresso = atualizarProgresso;
  window.fecharSucesso = fecharSucesso;
  window.m3dSelecionar = m3dSelecionar;
  window.m3dTrocar = m3dTrocar;

  /* ==================== EVENTOS GLOBAIS ==================== */
  document.addEventListener('keydown', function(e){
    if(e.key === 'Escape'){
      fecharSucesso();
      fecharModalModelagem();
    }
  });
  var overlay = document.getElementById('successOverlay');
  if(overlay){
    overlay.addEventListener('click', function(e){
      if(e.target === overlay) fecharSucesso();
    });
  }
  var modalMod = document.getElementById('modalModelagem');
  if(modalMod){
    modalMod.addEventListener('click', function(e){
      if(e.target === modalMod) fecharModalModelagem();
    });
  }

  /* ==================== INICIALIZAÇÃO ==================== */
  function iniciar(){
    (function(){
      var q = new URLSearchParams(window.location.search);
      var s = q.get('servico');
      if(s && ['impressao','modelagem','consultoria','chaveiro'].indexOf(s) !== -1){
        var card = document.querySelector('.servico-card[data-servico="' + s + '"]');
        if(card) selecionarServico(card);
      }
    })();
    var p = $('prazo');
    if(p){
      p.setAttribute('min', hojeISO());
      p.addEventListener('click', function(e){
        if(typeof p.showPicker !== 'function') return;
        if(e.target === p) return;
        try{ p.showPicker(); }catch(err){}
      });
      p.addEventListener('change', function(){
        if(p.value && p.value < hojeISO()){
          var errP = $('err-prazo');
          toast('A data não pode ser anterior a hoje.');
          p.value = '';
          if(errP){
            errP.textContent = 'A data não pode ser anterior a hoje.';
            errP.style.display = 'block';
          }
        }
      });
    }
    var mapaErros = {
      'nome': ['campoNome', 'err-nome'],
      'whatsapp': ['campoWhatsapp', 'err-whatsapp'],
      'email': ['campoEmail', 'err-email']
    };
    Object.keys(mapaErros).forEach(function(id){
      var el = $(id);
      if(!el) return;
      el.addEventListener('input', function(){
        var par = mapaErros[id];
        limparErro(par[0], par[1]);
      });
    });
    var prazoEl = $('prazo');
    if(prazoEl){
      prazoEl.addEventListener('change', function(){
        var campo = $('campoPrazo');
        if(campo) campo.classList.remove('campo-erro');
        var errP = $('err-prazo');
        if(errP) errP.style.display = 'none';
      });
    }

    var altEl = $('alturaDesejada');
    if(altEl) altEl.addEventListener('input', function(){ m3dRecalcular(); });

    /* ===== Quantidade → recalcula estimativa ===== */
    var qtdEl = $('quantidade');
    if(qtdEl){
      qtdEl.addEventListener('input', function(){ m3dRecalcular(); });
      qtdEl.addEventListener('change', function(){ m3dRecalcular(); });
    }
    /* ===== Upload do arquivo 3D (clique + arrastar e soltar) ===== */
    var drop = $('m3dDrop');
    if(drop){
      drop.addEventListener('click', function(){
        var inp = $('m3dFile');
        if(inp) inp.click();
      });
      ['dragenter','dragover'].forEach(function(ev){
        drop.addEventListener(ev, function(e){
          e.preventDefault();
          e.stopPropagation();
          drop.classList.add('arrastando');
        });
      });
      ['dragleave','dragend'].forEach(function(ev){
        drop.addEventListener(ev, function(e){
          e.preventDefault();
          e.stopPropagation();
          drop.classList.remove('arrastando');
        });
      });
      drop.addEventListener('drop', function(e){
        e.preventDefault();
        e.stopPropagation();
        drop.classList.remove('arrastando');
        var files = e.dataTransfer && e.dataTransfer.files;
        if(files && files.length) m3dSelecionar(files[0]);
      });
    }

    var kvPz = $('kvPrazo');
    if(kvPz) kvPz.setAttribute('min', hojeISO());
    if(typeof kvAtualizarPreco === 'function') kvAtualizarPreco();

    /* Estado de login */
    if(fbAuth){
      fbAuth.onAuthStateChanged(function(u){
        aplicarEstadoLogado(u);
      });
    } else {
      aplicarEstadoLogado(null);
    }
    atualizarProgresso();
  }
  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', iniciar);
  } else {
    iniciar();
  }
})();