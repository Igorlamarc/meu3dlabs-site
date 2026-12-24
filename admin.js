/* ============================================================
   Meu 3D Labs — admin.js (Painel de Pedidos)
   ============================================================ */

/* ===== 1. CONFIGURAÇÃO ===== */
var API_URL = 'https://meu3dlabs-backend.onrender.com/api';
var LINK_AVALIACAO_GOOGLE = 'https://g.page/r/CcGSg0AxWsPnEAE/review';

/* ===== FOTO DO CLIENTE — Firebase (somente leitura) ===== */
var FB_CONFIG = {
  apiKey: "AIzaSyAZwBSpyU9KAsrvqjVaFIShbdhoPu-C11s",
  authDomain: "meu3dlabs-loja.firebaseapp.com",
  projectId: "meu3dlabs-loja",
  storageBucket: "meu3dlabs-loja.firebasestorage.app",
  messagingSenderId: "429562795244",
  appId: "1:429562795244:web:d9d54e2b30941ab8eb81c9"
};

var fdb = null;
(function iniciarFirebaseAdmin(){
  try{
    if(typeof firebase === 'undefined') return;
    if(!firebase.apps || !firebase.apps.length){
      firebase.initializeApp(FB_CONFIG);
    }
    if(typeof firebase.firestore === 'function'){
      fdb = firebase.firestore();
    }
  }catch(e){
    console.warn('admin: Firebase não iniciou', e);
  }
})();

var cacheFotos = {};
var fotosCarregando = false;
var fotosBloqueadas = false;

/* ===== 2. ESTADO GLOBAL ===== */
var orcamentos = [];
var lojaPedidos = [];
var token = (function(){
  var chaves = ['m3d_admin_token', 'm3d_token'];
  var i, t = '';
  for (i = 0; i < chaves.length; i++){
    try{ t = sessionStorage.getItem(chaves[i]) || ''; }catch(e){ t = ''; }
    if (t) return t;
  }
  for (i = 0; i < chaves.length; i++){
    try{ t = localStorage.getItem(chaves[i]) || ''; }catch(e){ t = ''; }
    if (t) return t;
  }
  return null;
})();

/* Grava e limpa o token em todas as chaves e storages,
   para os 4 painéis lerem o mesmo acesso. */
function guardarTokenGlobal(t){
  var chaves = ['m3d_admin_token', 'm3d_token'];
  chaves.forEach(function(k){
    /* Só sessionStorage: o token não sobrevive a fechar o navegador. */
    try{ sessionStorage.setItem(k, t); }catch(e){}
    /* Remove a cópia antiga que ficou gravada no localStorage. */
    try{ localStorage.removeItem(k); }catch(e){}
  });
}
function limparTokenGlobal(){
  var chaves = ['m3d_admin_token', 'm3d_token', 'm3d_img_chave'];
  chaves.forEach(function(k){
    try{ localStorage.removeItem(k); }catch(e){}
    try{ sessionStorage.removeItem(k); }catch(e){}
  });
}
var tipoAtivo = 'orcamentos';
var novosIds = [];
var filtroPrazoAtivo = 'todos';
var cacheProdutos = null;
var mensagemAtual = '';

var verCache = [];
var verSeq = 0;
var verDados = { texto: '' };

var filtroVisao = 'ativos';

var STATUS_COM_RECIBO = [
  'pago', 'Pago (Cartão)',
  'producao-itens', 'gerando nota', 'embalagem', 'saiu', 'entregue',
  'aprovado', 'producao', 'pronto',
  'consultoria-paga', 'em-atendimento', 'consultoria-finalizada',
  'finalizado'
];

function podeEmitirRecibo(status) {
  return STATUS_COM_RECIBO.indexOf(String(status || '')) !== -1;
}

try {
  window.API = API_URL;
  window.API_BASE = API_URL;
} catch (e) {}

/* ===== WEB PUSH ===== */
function urlBase64ToUint8Array(base64String) {
  var padding = '='.repeat((4 - base64String.length % 4) % 4);
  var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  var raw = atob(base64);
  var arr = new Uint8Array(raw.length);
  for (var i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

function registrarPush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    console.warn('[push] navegador sem suporte');
    return;
  }
  if (!token) {
    console.warn('[push] sem token');
    return;
  }
  Notification.requestPermission().then(function (perm) {
    if (perm !== 'granted') {
      console.warn('[push] permissão negada');
      return;
    }
    return navigator.serviceWorker.ready.then(function (reg) {
      return fetch(API_URL + '/push/vapid-public-key')
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (!d.key) throw new Error('backend sem VAPID_PUBLIC_KEY');
          return reg.pushManager.getSubscription().then(function (sub) {
            if (sub) return sub;
            return reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(d.key)
            });
          });
        })
        .then(function (sub) {
          return fetch(API_URL + '/push/subscribe', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': 'Bearer ' + token
            },
            body: JSON.stringify(sub)
          });
        })
        .then(function (r) { return r.json(); })
        .then(function (j) { console.log('[push] registrado:', j); });
    });
  }).catch(function (e) {
    console.warn('[push] falhou:', e.message);
  });
}

/* ===== 3. UTILIDADES BASE E CLASSIFICAÇÃO ===== */
function servicoTipo(p) {
  var s = String(p.servico || p.tipo_servico || p.servico_escolhido || p.tipo_peca || p.tipo || '').toLowerCase();
  if (s.indexOf('modelag') !== -1) return 'modelagem';
  if (s.indexOf('consult') !== -1) return 'consultoria';
  if (s.indexOf('assist') !== -1 || s.indexOf('manut') !== -1) return 'assistencia';
  return 'orcamentos';
}

function getListaAtiva() {
  if (tipoAtivo === 'loja') return lojaPedidos;
  return orcamentos.filter(function(p) {
    var t = servicoTipo(p);
    if (t === 'modelagem') return false;
    return t === tipoAtivo;
  });
}

function ehEncerrado(p) {
  var s = String(p.status || statusPadrao());
  return s === 'entregue' || s === 'cancelado' || s === 'sem-resposta';
}

function ehAtivo(p) {
  return !ehEncerrado(p);
}

function escapar(texto) {
  var div = document.createElement('div');
  div.textContent = texto;
  return div.innerHTML;
}

function fmtMoeda(v) {
  var n = parseFloat(v);
  if (isNaN(n)) return 'R$ 0';
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatarData(iso) {
  if (!iso) return '—';
  try {
    var d = new Date(iso);
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }) +
      ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  } catch (e) {
    return iso;
  }
}

function normalizarData(d) {
  if (d == null) return null;
  d = String(d).trim();
  if (!d || d === 'null' || d === 'undefined') return null;
  var m = d.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[3] + '/' + m[2] + '/' + m[1];
  return d;
}

function statusPadrao() {
  return tipoAtivo === 'loja' ? 'feito' : 'novo';
}

/* =====================================================================
   CORES NO PEDIDO
   Resolve o produto do item e escolhe a foto da cor comprada.
   A meta M3DVAR fica no fim da descrição: "texto|M3DVAR:{...}"
   ===================================================================== */
/* Normaliza nome de item/produto: corta o sufixo após "|",
   remove acento e pontuação. */
function _normNome(s){
  return String(s || '')
    .split('|')[0]
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
function _palavrasNome(s){
  return _normNome(s).split(' ').filter(Boolean);
}
/* Compara palavra por palavra aceitando variação de gênero/plural
   ("temáticos" casa com "temática"). Exige 4+ letras em comum. */
function _casaPalavra(a, b){
  if (a === b) return true;
  var n = Math.min(a.length, b.length, 6);
  if (n < 4) return false;
  return a.slice(0, n) === b.slice(0, n);
}
function produtoDoItem(nome){
  if (!cacheProdutos || !cacheProdutos.length || !nome) return null;
  var alvo = _normNome(nome);
  if (!alvo) return null;

  /* 1) nome idêntico (já sem o sufixo após |) */
  for (var i = 0; i < cacheProdutos.length; i++){
    if (_normNome(cacheProdutos[i].nome) === alvo) return cacheProdutos[i];
  }

  /* 2) todas as palavras do item aparecem no produto */
  var pa = _palavrasNome(nome);
  if (!pa.length) return null;

  /* Prefere o produto com imagem quando houver empate. */
  var temImg = function (p) {
    return !!(p && p.imagens && p.imagens.length && p.imagens[0]);
  };

  var primeira = pa[0];
  var melhor = null, melhorScore = 0, melhorCasadas = 0;

  for (var j = 0; j < cacheProdutos.length; j++){
    var q = cacheProdutos[j];
    var pq = _palavrasNome(q.nome);
    if (!pq.length) continue;

    /* a primeira palavra (tipo do produto) precisa casar */
    var casaPrimeira = false;
    for (var t = 0; t < pq.length; t++){
      if (_casaPalavra(primeira, pq[t])) { casaPrimeira = true; break; }
    }
    if (!casaPrimeira) continue;

    var casadas = 0;
    for (var k = 0; k < pa.length; k++){
      for (var m = 0; m < pq.length; m++){
        if (_casaPalavra(pa[k], pq[m])){ casadas++; break; }
      }
    }
    var score = casadas / pa.length;
    if (score < 0.75) continue;

    var ganha =
      score > melhorScore + 0.0001 ||
      (Math.abs(score - melhorScore) <= 0.0001 && casadas > melhorCasadas) ||
      (Math.abs(score - melhorScore) <= 0.0001 && casadas === melhorCasadas && !temImg(melhor) && temImg(q));

    if (ganha){ melhorScore = score; melhorCasadas = casadas; melhor = q; }
  }
  return melhor;
}

/* cor → [urls] a partir da meta M3DVAR */
function variacoesDoProduto(prod){
  var out = {};
  if(!prod) return out;
  var desc = String(prod.descricao||'');
  var pos = desc.indexOf('M3DVAR:');
  if(pos === -1) return out;
  try{
    var mapa = JSON.parse(decodeURIComponent(desc.slice(pos + 7).trim()));
    var imgs = (prod.imagens||[]).map(function(u){ return String(u||'').split('#')[0]; });
    Object.keys(mapa||{}).forEach(function(cor){
      var urls = (mapa[cor]||[]).map(function(idx){ return imgs[idx]; }).filter(Boolean);
      if(urls.length) out[cor] = urls;
    });
  }catch(e){}
  return out;
}

/* Foto do item respeitando a cor comprada */
function fotoDoItem(item){
  if(!item) return '';
  var propria = String(item.img||'').split('#')[0];
  if(propria) return propria;
  var prod = produtoDoItem(item.nome || item.produto || '');
  if(!prod) return '';
  var cor = String(item.cor||'').trim();
  if(cor){
    var vars = variacoesDoProduto(prod);
    if(vars[cor] && vars[cor].length) return vars[cor][0];
  }
  var imgs = prod.imagens||[];
  return imgs.length ? String(imgs[0]).split('#')[0] : '';
}

/* Swatch pintado com a cor real */
function corHexAdmin(nome){
  if(!nome) return '#ccc';
  var n = String(nome).toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/[^a-z0-9]/g,'');
  var mapa = {
    preto:'#111111', branco:'#f5f5f5', cinza:'#9e9e9e',
    prata:'#c0c0c0', prateado:'#c0c0c0',
    vermelho:'#d32f2f', rosa:'#f48fb1', laranja:'#f26522',
    marrom:'#795548', amarelo:'#fbc02d', dourado:'#d4af37', ouro:'#d4af37',
    verde:'#2e7d32', verdeclaro:'#8bc34a',
    azul:'#1565c0', azulclaro:'#42a5f5', azulmarinho:'#0d3b66',
    roxo:'#7b1fa2', violeta:'#9c27b0', lilas:'#ce93d8',
    bege:'#d6c6a8', creme:'#f5ecd9', turquesa:'#00bcd4',
    transparente:'#ffffff'
  };
  return mapa[n] || '#ccc';
}

/* Chip: cor real, ou alerta quando o produto tem cores e o pedido veio sem */
function chipCorItem(item){
  if(!item) return '';
  var cor = String(item.cor||'').trim();
  if(cor){
    return '<span class="cor-chip-admin">' +
      '<i style="background:' + corHexAdmin(cor) + '"></i>' + escapar(cor) +
    '</span>';
  }
  var prod = produtoDoItem(item.nome || item.produto || '');
  if(prod && prod.cores && prod.cores.length){
    return '<span class="cor-chip-admin sem-cor" title="Produto com cores cadastradas, mas o pedido veio sem cor definida">⚠️ sem cor</span>';
  }
  return '';
}

/* Compatibilidade: chamadas antigas continuam funcionando */
function buscarImgProduto(nome){
  return fotoDoItem({ nome: nome });
}

/* Só aceita foto de cliente em formato seguro.
   Qualquer outra coisa retorna '' e vira inicial do nome. */
function fotoSegura(v) {
  if (v == null) return '';
  var s = String(v).trim();
  if (!s) return '';
  var baixo = s.toLowerCase();

  /* data URL de imagem vindo do Firestore (base64) */
  if (baixo.indexOf('data:image/') === 0) {
    if (s.length > 273000) return '';
    if (!/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(s)) return '';
    var b64 = s.split(',')[1] || '';
    if (!b64 || !/^[A-Za-z0-9+/=]+$/.test(b64)) return '';
    return s;
  }

  /* URL https absoluta */
  if (baixo.indexOf('https://') === 0) {
    if (s.length > 600) return '';
    if (s.indexOf('"') !== -1) return '';
    if (s.indexOf("'") !== -1) return '';
    if (s.indexOf('<') !== -1) return '';
    if (s.indexOf('>') !== -1) return '';
    if (/\s/.test(s)) return '';
    return s;
  }

  return '';
}


/* ===== 4. FOTO DO CLIENTE ===== */
function iniciaisCliente(nome) {
  if (!nome) return '👤';
  var parts = String(nome).trim().split(/\s+/);
  var a = (parts[0] || '').charAt(0);
  var b = (parts[1] || '').charAt(0);
  return ((a + b).toUpperCase()) || '👤';
}

function carregarFotosClientes() {
  if (fotosCarregando) return Promise.resolve();
  fotosCarregando = true;

  var emails = [];
  lojaPedidos.forEach(function (p) {
    var e = String(p.email_cliente || p.email || '').trim().toLowerCase();
    if (e && e.indexOf('@') !== -1 && cacheFotos[e] === undefined && emails.indexOf(e) === -1) {
      emails.push(e);
    }
  });

  if (!emails.length) { fotosCarregando = false; return Promise.resolve(); }

  var lote = emails.slice(0, 50);

  return fetch(API_URL + '/admin/clientes-fotos?emails=' + encodeURIComponent(lote.join(',')), {
    headers: { 'Authorization': 'Bearer ' + token }
  })
  .then(function (r) {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  })
  .then(function (mapa) {
    lote.forEach(function (e) {
      cacheFotos[e] = fotoSegura(mapa[e] || '');
    });
  })
  .catch(function (err) {
    console.warn('admin: fotos do cliente via API falharam — ' + (err && err.message));
  })
  .then(function () { fotosCarregando = false; });
}

function celulaCliente(p) {
  var nome = p.nome_cliente || '—';
  var email = p.email_cliente || p.email || '';

  var foto = p.cliente_foto || p.foto_cliente || p.foto || '';

  if (!foto && email) {
    foto = cacheFotos[String(email).toLowerCase()] || '';
  }

  foto = fotoSegura(foto);
  var fotoHtml = foto
    ? '<img src="' + escapar(foto) + '" alt="" loading="lazy">'
    : '<span>' + escapar(iniciaisCliente(nome)) + '</span>';
  var clickAttr = foto
    ? ' data-foto-click="1" data-foto-src="' + escapar(foto) + '"'
    : '';

  return '<td class="td-cliente">' +
    '<div class="cliente-cel">' +
      '<div class="cliente-foto' + (foto ? '' : ' sem-foto') + '"' + clickAttr + '>' + fotoHtml + '</div>' +
      '<div class="cliente-info">' +
        '<div class="td-client">' + escapar(nome) + '</div>' +
        (email ? '<span class="cliente-email">' + escapar(email) + '</span>' : '') +
      '</div>' +
    '</div>' +
  '</td>';
}

function abrirFotoGrande(src) {
  src = fotoSegura(src);
  if (!src) return;
  var ov = document.getElementById('fotoOverlay');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'fotoOverlay';
    ov.className = 'foto-ov';
    ov.innerHTML = '<img alt="Foto do cliente">';
    ov.addEventListener('click', function () { ov.classList.remove('show'); });
    document.body.appendChild(ov);
  }
  ov.querySelector('img').src = src;
  ov.classList.add('show');
}

document.addEventListener('click', function (e) {
  var el = e.target.closest('[data-foto-click]');
  if (!el) return;
  abrirFotoGrande(el.getAttribute('data-foto-src'));
});

/* ===== 5. MODO ESCURO ===== */
function toggleDark() {
  document.body.classList.toggle('dark');
  var escuro = document.body.classList.contains('dark');
  localStorage.setItem('m3d_dark', escuro ? '1' : '0');
  document.getElementById('darkBtn').textContent = escuro ? '☀️' : '🌙';
}

if (localStorage.getItem('m3d_dark') === '1') {
  document.body.classList.add('dark');
}

/* ===== 6. LOGIN E SESSÃO ===== */
if (token) {
  document.getElementById('loginOverlay').style.display = 'none';
  if (document.body.classList.contains('dark')) document.getElementById('darkBtn').textContent = '☀️';
  iniciar();
  registrarPush();
} else {
  document.getElementById('senhaInput').focus();
}

function tentarLogin() {
  var senha = document.getElementById('senhaInput').value;
  var btn = document.querySelector('.login-box .btn');
  btn.disabled = true;
  btn.textContent = 'Entrando...';

  fetch(API_URL + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ senha: senha })
  })
  .then(function(res) {
    if (!res.ok) throw new Error('Senha incorreta');
    return res.json();
  })
        .then(function(dados) {
            /* Autenticador ativo: a porta única é o login.html */
            if (dados && dados.requiresTotp) {
                location.href = 'login.html';
                return;
            }
            if (!dados || !dados.token) throw new Error('Senha incorreta');
            token = dados.token;
            guardarTokenGlobal(token);
    document.getElementById('loginOverlay').style.display = 'none';
    iniciar();
    registrarPush();
  })
  .catch(function(err) {
    document.getElementById('loginError').classList.add('show');
    document.getElementById('senhaInput').value = '';
    document.getElementById('senhaInput').focus();
    btn.disabled = false;
    btn.textContent = 'Entrar';
  });
}

function sair() {
  limparTokenGlobal();
  location.reload();
}

function iniciar() {
  carregarPedidos();
  setInterval(carregarPedidosSilencioso, 30000);
  /* Atualiza só o texto dos contadores, sem redesenhar a tabela */
  setInterval(atualizarContadoresPrazo, 30000);
}

/* ===== 7. CARREGAMENTO DE DADOS ===== */
function carregarPedidos() {
  var btn = document.getElementById('refreshBtn');
  if (btn) btn.disabled = true;

  var body = document.getElementById('tabelaBody');
  if (body) {
    body.innerHTML = '<tr class="loading-row"><td colspan="7"><div class="spinner"></div><br>Carregando pedidos...</td></tr>';
  }

  var h1 = { 'Authorization': 'Bearer ' + token };

  return Promise.all([
    fetch(API_URL + '/orcamentos?servico=encomenda', { headers: h1 }).then(function(res) {
      if (res.status === 401) { sair(); throw new Error('Sessão expirada'); }
      if (!res.ok) throw new Error('Erro ' + res.status);
      return res.json();
    }),
    fetch(API_URL + '/loja/pedidos', { headers: h1 }).then(function(res) {
      if (res.status === 401) { sair(); throw new Error('Sessão expirada'); }
      if (!res.ok) throw new Error('Erro ' + res.status);
      return res.json();
    })
  ])
  .then(function(resultados) {
    orcamentos = Array.isArray(resultados[0]) ? resultados[0] : [];
    lojaPedidos = Array.isArray(resultados[1]) ? resultados[1] : [];
    orcamentos = orcamentos.filter(function(p) {
      return servicoTipo(p) !== 'modelagem';
    });
    window.orcamentos = orcamentos;
    window.lojaPedidos = lojaPedidos;

    ordenarListas();
    detectarNovos();
    verificarPrazosCriticos();

    carregarFotosClientes().then(function () { renderizar(); });

    if (btn) btn.disabled = false;
    var agora = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    var elUpd = document.getElementById('lastUpdate');
    if (elUpd) elUpd.textContent = 'Atualizado às ' + agora;
    var elErr = document.getElementById('errorBox');
    if (elErr) elErr.classList.remove('show');
  })
  .catch(function(err) {
    if (btn) btn.disabled = false;
    if (body) {
      body.innerHTML = '<tr class="loading-row"><td colspan="7">⚠️ Não foi possível carregar os pedidos.</td></tr>';
    }
    var box = document.getElementById('errorBox');
    if (box) {
      box.textContent = 'Erro ao conectar com a API: ' + err.message + '. Verifique se o backend no Render está online e tente novamente.';
      box.classList.add('show');
    }
  });
}

function carregarPedidosSilencioso() {
  var h1 = { 'Authorization': 'Bearer ' + token };

  return Promise.all([
    fetch(API_URL + '/orcamentos?servico=encomenda', { headers: h1 }).then(function(r) {
      if (r.status === 401) { sair(); throw new Error('Sessão expirada'); }
      if (!r.ok) throw new Error('Erro ' + r.status);
      return r.json();
    }),
    fetch(API_URL + '/loja/pedidos', { headers: h1 }).then(function(r) {
      if (r.status === 401) { sair(); throw new Error('Sessão expirada'); }
      if (!r.ok) throw new Error('Erro ' + r.status);
      return r.json();
    })
  ])
  .then(function(resultados) {
    orcamentos = Array.isArray(resultados[0]) ? resultados[0] : [];
    lojaPedidos = Array.isArray(resultados[1]) ? resultados[1] : [];
    orcamentos = orcamentos.filter(function(p) {
      return servicoTipo(p) !== 'modelagem';
    });
    window.orcamentos = orcamentos;
    window.lojaPedidos = lojaPedidos;

    ordenarListas();
    detectarNovos();
    verificarPrazosCriticos();

    carregarFotosClientes().then(function () { renderizar(); });
  })
  .catch(function() {});
}

function carregarProdutosLoja() {
  fetch(API_URL + '/loja/produtos')
    .then(function(r) { return r.json(); })
    .then(function(d) {
      cacheProdutos = Array.isArray(d) ? d : (d.produtos || []);
      renderizar();
    })
    .catch(function() {});
}

carregarProdutosLoja();

/* ===== 8. PRAZOS ===== */
function diasAtePrazo(p) {
  if (!p || !p.prazo_desejado) return null;
  var m = String(p.prazo_desejado).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  var d = new Date(m[1] + '-' + m[2] + '-' + m[3] + 'T00:00:00');
  if (isNaN(d.getTime())) return null;
  var hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - hoje.getTime()) / 86400000);
}

function classePrazo(p) {
  var status = p.status || 'novo';
  if (status === 'pronto' || status === 'entregue') return 'azul';
  if (status === 'cancelado' || status === 'sem-resposta') return 'x';
  var d = diasAtePrazo(p);
  if (d === null) return null;
  if (d < 0) return 'atrasado';
  if (d === 0) return 'hoje';
  if (d <= 2) return 'amarelo';
  return 'verde';
}

function badgeUrgencia(p) {
  var u = String(p.urgencia || '').toLowerCase();
  if (!u || u === 'null') return '';
  if (u.indexOf('muito') !== -1) return '<div><span class="urg-badge urg-vermelho">● Muito urgente</span></div>';
  if (u.indexOf('moder') !== -1 || u.indexOf('média') !== -1 || u.indexOf('media') !== -1) return '<div><span class="urg-badge urg-amarelo">● Urgência moderada</span></div>';
  return '<div><span class="urg-badge urg-verde">● Sem urgência</span></div>';
}

/* ===== CONTADOR REGRESSIVO DE PRAZO =====
   O prazo é um dia inteiro: conta até 23:59:59 da data combinada. */
function prazoLimite(p) {
  if (!p || !p.prazo_desejado) return null;
  var m = String(p.prazo_desejado).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  var d = new Date(m[1] + '-' + m[2] + '-' + m[3] + 'T23:59:59');
  if (isNaN(d.getTime())) return null;
  return d.getTime();
}
function textoContador(limite) {
  if (!limite) return '';
  var t = limite - Date.now();
  var neg = t < 0;
  t = Math.abs(t);
  var dias = Math.floor(t / 86400000);
  var horas = Math.floor((t % 86400000) / 3600000);
  var mins = Math.floor((t % 3600000) / 60000);
  var txt;
  if (dias >= 1) txt = dias + 'd ' + horas + 'h';
  else if (horas >= 1) txt = horas + 'h ' + mins + 'min';
  else txt = mins + 'min';
  return neg ? ('atrasado · ' + txt) : ('faltam ' + txt);
}
function contadorHtml(p) {
  var lim = prazoLimite(p);
  if (!lim) return '';
  var c = classePrazo(p);
  if (c === 'azul' || c === 'x') return '';
  var cls = c === 'atrasado' ? 'c-atrasado'
          : c === 'hoje'     ? 'c-hoje'
          : c === 'amarelo'  ? 'c-amarelo'
          : 'c-verde';
  return '<span class="prazo-contador ' + cls + '" data-limite="' + lim + '">'
    + textoContador(lim) + '</span>';
}
function atualizarContadoresPrazo() {
  var els = document.querySelectorAll('.prazo-contador[data-limite]');
  for (var i = 0; i < els.length; i++) {
    var lim = parseInt(els[i].getAttribute('data-limite'), 10);
    if (lim) els[i].textContent = textoContador(lim);
  }
}

function badgePrazo(p) {
  var classe = classePrazo(p);
  if (!classe) return '<span class="prazo-none">—</span>';
  if (classe === 'azul') return '<span class="prazo-badge prazo-azul"><span class="p-dot"></span>✓ ' + (p.status === 'pronto' ? 'Pronto' : 'Entregue') + '</span>';
  if (classe === 'x') return '<span class="prazo-badge prazo-x"><span class="p-dot"></span>Encerrado</span>';
  var d = diasAtePrazo(p);
  if (classe === 'atrasado') return '<span class="prazo-badge prazo-atrasado"><span class="p-dot"></span>Atrasado há ' + Math.abs(d) + ' dia' + (Math.abs(d) > 1 ? 's' : '') + '</span>';
  if (classe === 'hoje') return '<span class="prazo-badge prazo-hoje"><span class="p-dot"></span>Vence hoje</span>';
  if (classe === 'amarelo') return '<span class="prazo-badge prazo-amarelo"><span class="p-dot"></span>Faltam ' + d + ' dia' + (d > 1 ? 's' : '') + '</span>';
  return '<span class="prazo-badge prazo-verde"><span class="p-dot"></span>Faltam ' + d + ' dias</span>';
}

function verificarPrazosCriticos() {
  var criticos = orcamentos.filter(function(p) {
    if (!ehAtivo(p)) return false;
    var c = classePrazo(p);
    return c === 'atrasado' || c === 'hoje';
  });
  if (criticos.length === 0) return;
  var jaAlertado = sessionStorage.getItem('m3d_alerta_prazo');
  var chaveAtual = criticos.length + '-' + criticos.map(function(p) { return p.id; }).sort().join(',');
  if (jaAlertado === chaveAtual) return;
  sessionStorage.setItem('m3d_alerta_prazo', chaveAtual);
  tocarAlerta();
  tocarAlerta();
  var banner = document.getElementById('notifyBanner');
  if (!banner) return;
  banner.classList.add('alerta-prazo');
  document.getElementById('notifyIcon').textContent = '⏰';
  document.getElementById('notifyTitle').textContent = criticos.length > 1 ? criticos.length + ' pedidos com prazo crítico!' : 'Pedido com prazo crítico!';
  document.getElementById('notifyText').textContent = 'Existem pedidos atrasados ou que vencem hoje. Verifique a coluna Prazo.';
  banner.classList.add('show');
  clearTimeout(banner._timer);
  banner._timer = setTimeout(fecharBanner, 10000);
  mostrarBalaoPrazo(criticos);
}

function mostrarBalaoPrazo(criticos) {
  var html = '';
  criticos.slice(0, 5).forEach(function(p) {
    var c = classePrazo(p);
    var d = diasAtePrazo(p);
    var rotulo = c === 'atrasado' ? '🔴 Atrasado há ' + Math.abs(d) + ' dia' + (Math.abs(d) > 1 ? 's' : '') : '⏰ Vence HOJE';
    html += '<div class="pm-item"><strong>' + escapar(p.pedido_id || ('#' + p.id)) + ' — ' + escapar(p.nome_cliente || 'Cliente') + '</strong>' +
            '<span>' + rotulo + ' · Prazo: ' + normalizarData(p.prazo_desejado) + '</span></div>';
  });
  if (criticos.length > 5) html += '<div class="pm-item"><span>+' + (criticos.length - 5) + ' outros pedidos críticos...</span></div>';
  document.getElementById('pmLista').innerHTML = html;
  document.getElementById('pmSub').textContent = criticos.length > 1 ? criticos.length + ' pedidos precisam da sua atenção agora.' : '1 pedido precisa da sua atenção agora.';
  document.getElementById('prazoOverlay').classList.add('show');
}

function fecharBalaoPrazo() {
  document.getElementById('prazoOverlay').classList.remove('show');
}

function irParaCriticos() {
  fecharBalaoPrazo();
  if (tipoAtivo === 'loja') mudarAba('orcamentos');
  setFiltroPrazo('atrasados');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function setFiltroPrazo(f) {
  filtroPrazoAtivo = f;
  document.querySelectorAll('.prazo-chip').forEach(function(c) {
    c.classList.toggle('active', c.getAttribute('data-filtro') === f);
  });
  aplicarFiltros();
}

/* ===== 9. ABAS, FILTROS E RENDERIZAÇÃO ===== */
var TITULOS_ABA = {
  orcamentos: '📋 Pedidos de orçamento',
  assistencia: '🔧 Pedidos de assistência',
  consultoria: '🎓 Pedidos de consultoria',
  modelagem: '🗂️ Modelagem 3D',
  loja: '🛍️ Pedidos da loja'
};

function mudarAba(tipo) {
  tipoAtivo = tipo;
  filtroPrazoAtivo = 'todos';
  filtroVisao = 'ativos';

  var main = document.getElementById('mainContent');
  var painelMod = document.getElementById('painelModelagem');

  var idsAbas = {
    orcamentos: 'tab-orc',
    assistencia: 'tab-assist',
    consultoria: 'tab-consult',
    modelagem: 'tab-modelagem',
    loja: 'tab-loja'
  };

  Object.keys(idsAbas).forEach(function(k) {
    var btn = document.getElementById(idsAbas[k]);
    if (btn) btn.classList.toggle('active', k === tipo);
  });

  if (tipo === 'modelagem') {
    if (main) main.style.display = 'none';
    if (painelMod) painelMod.style.display = 'block';
    if (window.modModelagem && window.modModelagem.carregar) {
      window.modModelagem.carregar();
    }
    return;
  }

  if (painelMod) painelMod.style.display = 'none';
  if (main) main.style.display = '';

  document.querySelectorAll('.prazo-chip').forEach(function(c) { c.classList.remove('active'); });

  var elTitulo = document.getElementById('tituloPainel');
  if (elTitulo) elTitulo.textContent = TITULOS_ABA[tipo] || '📋 Pedidos';

  var elBusca = document.getElementById('buscaInput');
  if (elBusca) elBusca.value = '';

  var elStatus = document.getElementById('statusFilter');
  if (elStatus) elStatus.value = '';

  montarFiltroStatus();
  montarThead();
  atualizarBarraVisao();
  renderizar();
}

function atualizarBarraVisao() {
  var barra = document.getElementById('visaoChips');
  if (!barra) return;

  var lista = getListaAtiva();
  var nAtivos = lista.filter(ehAtivo).length;
  var nEntregues = lista.filter(function(p) {
    return String(p.status || statusPadrao()) === 'entregue';
  }).length;
  var nEncerrados = lista.filter(function(p) {
    var s = String(p.status || statusPadrao());
    return s === 'cancelado' || s === 'sem-resposta';
  }).length;
  var nTodos = lista.length;

  var opcoes = [
    { id: 'ativos',     rotulo: 'Ativos',     qtd: nAtivos },
    { id: 'entregues',  rotulo: 'Entregues',  qtd: nEntregues },
    { id: 'encerrados', rotulo: 'Encerrados', qtd: nEncerrados },
    { id: 'todos',      rotulo: 'Todos',      qtd: nTodos }
  ];

  barra.innerHTML = opcoes.map(function(o) {
    return '<button type="button" class="visao-chip' +
      (filtroVisao === o.id ? ' active' : '') +
      '" data-visao="' + o.id + '" onclick="setFiltroVisao(\'' + o.id + '\')">' +
      o.rotulo + ' <b>' + o.qtd + '</b></button>';
  }).join('');
}

function setFiltroVisao(v) {
  filtroVisao = v;
  atualizarBarraVisao();
  aplicarFiltros();
}

function montarFiltroStatus() {
  var sel = document.getElementById('statusFilter');
  if (!sel) return;
  sel.innerHTML = '<option value="">Todos os status</option>';
  opcoesTodas().forEach(function(item) {
    sel.innerHTML += '<option value="' + item[0] + '">' + item[1] + '</option>';
  });
}

function montarThead() {
  var head = document.getElementById('tabelaHead');
  if (!head) return;
  if (tipoAtivo === 'loja') {
    head.innerHTML = '<tr><th>ID</th><th>Cliente</th><th>Contato</th><th>Itens</th><th>Recebido em</th><th>Status</th></tr>';
  } else {
    head.innerHTML = '<tr><th>ID</th><th>Cliente</th><th>Contato</th><th>Descrição</th><th>Recebido em</th><th>Prazo</th><th>Status</th></tr>';
  }
}

function ordenarListas() {
  var novosSet = {};
  (novosIds || []).forEach(function(id) { novosSet[String(id)] = true; });

  function prioridadePrazo(p) {
    var c = classePrazo(p);
    if (c === 'atrasado') return 0;
    if (c === 'hoje') return 1;
    if (c === 'amarelo') return 2;
    if (c === 'verde') return 3;
    return 4;
  }

  orcamentos.sort(function(a, b) {
    /* 1) prazo crítico manda em tudo — atrasado, depois vence hoje */
    var pa = prioridadePrazo(a);
    var pb = prioridadePrazo(b);
    if (pa !== pb) return pa - pb;
    /* 2) dentro da mesma faixa, o recém-chegado aparece primeiro */
    var aNovo = novosSet[String(a.id)] ? 0 : 1;
    var bNovo = novosSet[String(b.id)] ? 0 : 1;
    if (aNovo !== bNovo) return aNovo - bNovo;
    /* 3) depois, o prazo mais próximo. Sem prazo vai para o fim. */
    var la = prazoLimite(a);
    var lb = prazoLimite(b);
    if (la !== null && lb === null) return -1;
    if (la === null && lb !== null) return 1;
    if (la !== null && lb !== null && la !== lb) return la - lb;
    var ta = a.created_at ? new Date(a.created_at).getTime() : 0;
    var tb = b.created_at ? new Date(b.created_at).getTime() : 0;
    return ta - tb;
  });

  lojaPedidos.sort(function(a, b) {
    var aNovo = novosSet[String(a.id)] ? 0 : 1;
    var bNovo = novosSet[String(b.id)] ? 0 : 1;
    if (aNovo !== bNovo) return aNovo - bNovo;
    var ta = a.created_at ? new Date(a.created_at).getTime() : 0;
    var tb = b.created_at ? new Date(b.created_at).getTime() : 0;
    return ta - tb;
  });
}

function filtrarPedidos() {
  var elBusca = document.getElementById('buscaInput');
  var elStatus = document.getElementById('statusFilter');
  var elIni = document.getElementById('filtroInicio');
  var elFim = document.getElementById('filtroFim');

  var busca = elBusca ? elBusca.value.toLowerCase().trim() : '';
  var filtroStatus = elStatus ? elStatus.value : '';
  var dtIni = elIni ? elIni.value : '';
  var dtFim = elFim ? elFim.value : '';

  var lista = getListaAtiva();

  if (filtroVisao === 'ativos') {
    lista = lista.filter(ehAtivo);
  } else if (filtroVisao === 'entregues') {
    lista = lista.filter(function(p) {
      return String(p.status || statusPadrao()) === 'entregue';
    });
  } else if (filtroVisao === 'encerrados') {
    lista = lista.filter(function(p) {
      var s = String(p.status || statusPadrao());
      return s === 'cancelado' || s === 'sem-resposta';
    });
  }

  return lista.filter(function(p) {
    if (filtroStatus && (p.status || statusPadrao()) !== filtroStatus) return false;

    if (dtIni || dtFim) {
      var ts = p.created_at ? new Date(p.created_at).getTime() : 0;
      if (dtIni && ts < new Date(dtIni + 'T00:00:00').getTime()) return false;
      if (dtFim && ts > new Date(dtFim + 'T23:59:59').getTime()) return false;
    }

    if (tipoAtivo !== 'loja' && filtroPrazoAtivo !== 'todos') {
      var c = classePrazo(p);
      var d = diasAtePrazo(p);
      if (filtroPrazoAtivo === 'atrasados' && c !== 'atrasado') return false;
      if (filtroPrazoAtivo === 'hoje' && c !== 'hoje') return false;
      if (filtroPrazoAtivo === 'semana' && !(d !== null && d >= 0 && d <= 7)) return false;
    }

    if (!busca) return true;

    var texto = [];
    if (tipoAtivo === 'loja') {
      texto = [p.id, p.pedido_id, p.nome_cliente, p.whatsapp, p.email, p.email_cliente, p.entrega, p.nota, JSON.stringify(p.itens || [])];
    } else {
      texto = [p.id, p.nome_cliente, p.email, p.whatsapp, p.descricao_peca, p.pedido_id, p.tipo_peca, p.servico, p.tipo_servico];
    }

    return texto.filter(Boolean).join(' ').toLowerCase().indexOf(busca) !== -1;
  });
}

function aplicarFiltros() {
  var elBusca = document.getElementById('buscaInput');
  var elStatus = document.getElementById('statusFilter');
  var busca = elBusca ? elBusca.value.toLowerCase().trim() : '';
  var filtroStatus = elStatus ? elStatus.value : '';

  var body = document.getElementById('tabelaBody');
  if (!body) return;

  var filtrados = filtrarPedidos();
  verCache = [];
  verSeq = 0;

  if (filtrados.length === 0) {
    var msgVazio = '';
    if (filtroVisao === 'ativos') msgVazio = 'Nenhum pedido ativo no momento';
    else if (filtroVisao === 'entregues') msgVazio = 'Nenhum pedido entregue';
    else if (filtroVisao === 'encerrados') msgVazio = 'Nenhum pedido encerrado';
    else msgVazio = 'Nenhum pedido encontrado';

    body.innerHTML = '<tr class="loading-row"><td colspan="7"><div style="font-size:40px;margin-bottom:12px;">📭</div><p>' +
      msgVazio + (busca || filtroStatus || filtroPrazoAtivo !== 'todos' ? ' com esses filtros' : '') + '.</p></td></tr>';
    return;
  }

  var rotuloTipo = TITULOS_ABA[tipoAtivo]
    ? TITULOS_ABA[tipoAtivo].replace('📋 Pedidos de ', '').replace('🔧 Pedidos de ', '').replace('🎓 Pedidos de ', '').replace('🛍️ Pedidos da ', '').replace('Pedidos de ', '').replace('Pedidos da ', '')
    : 'Pedido';

  var html = '';

  filtrados.forEach(function(p) {
    var status = p.status || statusPadrao();
    var statusLabel = traduzirStatus(status);
    var data = formatarData(p.created_at);
    var idExibido = p.pedido_id || ('#' + p.id);
    var contato = p.whatsapp || p.email || p.email_cliente || '—';
    var ehNovo = novosIds.indexOf(String(p.id)) !== -1;
    var waLink = montarLinkWhatsApp(p.whatsapp || p.email || p.email_cliente);
    var waBtn = waLink ? '<a class="wa-link" href="' + waLink + '" target="_blank" rel="noopener"><svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 0 0-8.6 15L2 22l5.2-1.4A10 10 0 1 0 12 2zm5 14.2c-.2.6-1.2 1.2-1.7 1.2-.4.1-1 .1-1.6-.1-.4-.1-.9-.3-1.6-.6-2.8-1.2-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1.1 2.2 1.4 2.5 1.5.3.1.5.1.7-.1l1-1.2c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.6.3.1.2.1.7-.1 1.3z"></path></svg>WhatsApp</a>' : '';

    var podeExcluir = status === 'cancelado' || status === 'entregue' || status === 'sem-resposta' || String(status).indexOf('Aguardando') === 0;
    var delBtn = podeExcluir
      ? '<div style="margin-top:6px;"><button type="button" class="del-btn" data-id="' + p.id + '" onclick="excluirPedido(' + p.id + ')"><svg viewBox="0 0 24 24"><path d="M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"></path></svg>Excluir</button></div>'
      : '';

    var reciboBtn = podeEmitirRecibo(status)
      ? '<div style="margin-top:6px;">'
        + '<button type="button" class="recibo-btn" onclick="abrirRecibo(\'' + (p.pedido_id || p.id) + '\', ' + (tipoAtivo === 'loja' ? 'true' : 'false') + ') " '
        + 'style="width:100%;padding:6px 10px;background:#f0f6ff;border:1px solid #1f6feb;border-radius:8px;color:#1f6feb;font-size:12px;font-weight:700;cursor:pointer;">🧾 Recibo</button>'
        + '</div>'
      : '';

    var detalhes = tipoAtivo === 'loja' ? montarItensLoja(p) : montarDescricao(p.descricao_peca || '');

    var extra = [];
    if (tipoAtivo !== 'loja') {
      if (p.tipo_peca) extra.push(p.tipo_peca);
      if (p.quantidade) extra.push('Qtd: ' + p.quantidade);
      if (p.urgencia) extra.push('Urgência: ' + p.urgencia);
    }

      var imgDestaque = '';
    if (tipoAtivo === 'loja' && (p.itens || []).length) {
      var imgPrimeira = fotoDoItem(p.itens[0]);
      if (imgPrimeira) imgDestaque = '<div style="text-align:center;margin-bottom:14px;"><img src="' + escapar(imgPrimeira) + '" alt="" style="max-width:100%;max-height:300px;border-radius:12px;border:1px solid var(--border);box-shadow:0 4px 14px rgba(15,30,61,.12);object-fit:contain;background:var(--light);"></div>';
    }

    var verTitulo = rotuloTipo + ' ' + idExibido;
    var verMeta = (p.nome_cliente || 'Cliente') + ' · ' + data;
    var verTemp = tipoAtivo === 'loja' ? montarTextoCompletoLoja(p) : montarTextoCompletoEncomenda(p);
    var verTxt = typeof verTemp === 'string' ? verTemp : verTemp.txt;
    var verHtml = typeof verTemp === 'string' ? escapar(verTemp).replace(/\n/g, '<br>') : verTemp.html;

    var badgeServico = '';
    if (tipoAtivo !== 'loja') {
      var svTxt = rotuloServico(p.servico || p.tipo_servico || p.tipo_peca || p.tipo || '');
      if (svTxt) badgeServico = '<div style="margin:4px 0 2px;">' + svTxt + '</div>';
    }

    if (imgDestaque) {
      if (typeof verHtml === 'string') { verHtml = imgDestaque + verHtml; }
      else { verHtml = { html: imgDestaque + verHtml.html, txt: verHtml.txt }; }
    }

        var verBtn = montarBotaoVerMais(verTitulo, verMeta, verTxt, verHtml, waLink, p.id);

            var arqBtn = '';
    if (tipoAtivo !== 'loja' && p.created_at) {
      var tsCri = new Date(p.created_at).getTime();
      if (tsCri && (Date.now() - tsCri) < 3 * 24 * 60 * 60 * 1000) {
        arqBtn = '<div style="margin-top:6px;"><button type="button" class="ver-mais-btn" onclick="abrirArquivosPedido(' + p.id + ')">📎 Arquivos do pedido</button></div>';
      }
    }

    var classePrazoLinha = tipoAtivo !== 'loja' ? classePrazo(p) : null;
    var classeTr = classePrazoLinha === 'atrasado' ? ' class="tr-atrasado' + (ehNovo ? ' row-novo' : '') + '"' : (classePrazoLinha === 'hoje' ? ' class="tr-hoje' + (ehNovo ? ' row-novo' : '') + '"' : (ehNovo ? ' class="row-novo"' : ''));

    var celulaPrazo = tipoAtivo !== 'loja'
      ? '<td>' + badgePrazo(p) + (p.prazo_desejado
          ? '<div style="font-size:11px;color:var(--gray);margin-top:3px;">' + normalizarData(p.prazo_desejado) + '</div>' + contadorHtml(p)
          : '') + '</td>'
      : '';

    html += '<tr' + classeTr + '>' +
      '<td class="td-id">' + idExibido + (ehNovo ? '<span class="novo-badge">Novo</span>' : '') + badgeUrgencia(p) + '</td>' +
      celulaCliente(p) +
      '<td class="td-contact">' + escapar(contato) + waBtn + '</td>' +
      '<td class="td-desc">' + detalhes +
        (extra.length ? '<small>' + escapar(extra.join(' · ')) + '</small>' : '') +
                badgeServico + verBtn + arqBtn +
      '</td>' +
      '<td class="td-date">' + data + '</td>' +
      celulaPrazo +
      '<td>' +
        '<span class="status-pill status-' + classeStatusPill(status) + '" id="pill-' + p.id + '">' + statusLabel + '</span>' +
        '<div style="margin-top:6px;">' +
          '<select class="status-select" onchange="mudarStatus(' + p.id + ', this.value)">' +
            opcoesStatus(status) +
          '</select>' +
        '</div>' +
        reciboBtn +
        delBtn +
      '</td>' +
    '</tr>';
  });

  body.innerHTML = html;
}

function renderizar() {
  renderizarStats();
  aplicarFiltros();
  atualizarBarraVisao();
}

/* ===== 10. ESTATÍSTICAS ===== */
function renderizarStats() {
  var grid = document.getElementById('statsGrid');
  if (!grid) return;

  var nEnc = 0, nAss = 0, nCon = 0, nMod = 0;
  orcamentos.forEach(function(p) {
    var t = servicoTipo(p);
    if (t === 'modelagem') nMod++;
    else if (t === 'assistencia') nAss++;
    else if (t === 'consultoria') nCon++;
    else nEnc++;
  });

  var elCountOrc = document.getElementById('countOrc');
  var elCountAssist = document.getElementById('countAssist');
  var elCountConsult = document.getElementById('countConsult');
  var elCountLoja = document.getElementById('countLoja');
  var elCountMod = document.getElementById('countModelagem');

  if (elCountOrc) elCountOrc.textContent = nEnc;
  if (elCountAssist) elCountAssist.textContent = nAss;
  if (elCountConsult) elCountConsult.textContent = nCon;
  if (elCountLoja) elCountLoja.textContent = lojaPedidos.length;
  if (elCountMod) elCountMod.textContent = nMod;

  var chips = document.getElementById('prazoChips');

  if (tipoAtivo === 'loja') {
    if (chips) chips.classList.remove('show');

    var totalL = lojaPedidos.length;

    var aguardando = lojaPedidos.filter(function(p) {
      return String(p.status || 'feito').indexOf('Aguardando') === 0;
    }).length;

    var feitos = lojaPedidos.filter(function(p) { return (p.status || 'feito') === 'feito'; }).length;

    var pagos = lojaPedidos.filter(function(p) {
      var s = p.status || 'feito';
      return s === 'pago' || s === 'Pago (Cartão)';
    }).length;

    var gerandoNota = lojaPedidos.filter(function(p) { return (p.status || 'feito') === 'gerando nota'; }).length;
    var embalagens = lojaPedidos.filter(function(p) { return (p.status || 'feito') === 'embalagem'; }).length;
    var saidas = lojaPedidos.filter(function(p) { return (p.status || 'feito') === 'saiu'; }).length;
    var entreguesL = lojaPedidos.filter(function(p) { return (p.status || 'feito') === 'entregue'; }).length;

        var emProducao = lojaPedidos.filter(function(p) { return (p.status || 'feito') === 'producao-itens'; }).length;
    var confirmados = lojaPedidos.filter(function(p) {
      var s = p.status || 'feito';
      return s === 'pago' || s === 'Pago (Cartão)' || s === 'producao-itens' || s === 'embalagem' || s === 'saiu' || s === 'entregue';
    });
    var faturamento = confirmados.reduce(function(a, p) { return a + parseFloat(p.total || p.subtotal || 0); }, 0);

    grid.innerHTML =
      '<div class="stat-card orange"><div class="stat-ico">📦</div><div class="stat-label">Total na loja</div><div class="stat-value">' + totalL + '</div></div>' +
      '<div class="stat-card green"><div class="stat-ico">💰</div><div class="stat-label">Faturamento</div><div class="stat-value" style="font-size:20px;">' + fmtMoeda(faturamento) + '</div><div class="stat-detail">Pagamentos confirmados</div></div>' +
      '<div class="stat-card yellow"><div class="stat-ico">⏳</div><div class="stat-label">Aguardando pagamento</div><div class="stat-value">' + aguardando + '</div><div class="stat-detail">Pix + Cartão pendentes</div></div>' +
      '<div class="stat-card blue"><div class="stat-ico">📝</div><div class="stat-label">Pedido feito</div><div class="stat-value">' + feitos + '</div><div class="stat-detail">Aguardando confirmação</div></div>' +
      '<div class="stat-card blue"><div class="stat-ico">🖨️</div><div class="stat-label">Em produção</div><div class="stat-value">' + emProducao + '</div><div class="stat-detail">Sob demanda</div></div>' +
      '<div class="stat-card yellow"><div class="stat-ico">💰</div><div class="stat-label">Pagos</div><div class="stat-value">' + pagos + '</div><div class="stat-detail">Pix + Cartão</div></div>' +
      '<div class="stat-card purple"><div class="stat-ico">🧾</div><div class="stat-label">Gerando nota</div><div class="stat-value">' + gerandoNota + '</div></div>' +
      '<div class="stat-card purple"><div class="stat-ico">🚚</div><div class="stat-label">Saiu</div><div class="stat-value">' + saidas + '</div></div>' +
      '<div class="stat-card green"><div class="stat-ico">✅</div><div class="stat-label">Entregues</div><div class="stat-value">' + entreguesL + '</div></div>';

  } else {
    if (chips) chips.classList.add('show');

    var lista = getListaAtiva();
    var listaAtiva = lista.filter(ehAtivo);
    var total = lista.length;

    var novos = listaAtiva.filter(function(p) { return (p.status || 'novo') === 'novo'; }).length;
    var atendimento = listaAtiva.filter(function(p) {
      var s = p.status || 'novo';
      return s === 'em-analise' || s === 'orcamento' || s === 'aprovado';
    }).length;
    var execucao = listaAtiva.filter(function(p) {
      var s = p.status || 'novo';
      return s === 'producao' || s === 'pronto';
    }).length;
    var concluidos = lista.filter(function(p) { return (p.status || 'novo') === 'entregue'; }).length;
    var encerrados = lista.filter(function(p) {
      var s = p.status || 'novo';
      return s === 'cancelado' || s === 'sem-resposta';
    }).length;

    var nAtrasados = listaAtiva.filter(function(p) { return classePrazo(p) === 'atrasado'; }).length;
    var nHoje = listaAtiva.filter(function(p) { return classePrazo(p) === 'hoje'; }).length;
    var nSemana = listaAtiva.filter(function(p) {
      var d = diasAtePrazo(p);
      return d !== null && d >= 0 && d <= 7;
    }).length;

    var elAtras = document.getElementById('chipAtrasados');
    var elHoje2 = document.getElementById('chipHoje');
    var elSem = document.getElementById('chipSemana');
    if (elAtras) elAtras.textContent = nAtrasados;
    if (elHoje2) elHoje2.textContent = nHoje;
    if (elSem) elSem.textContent = nSemana;

    var icoServico = tipoAtivo === 'assistencia' ? '🔧' : (tipoAtivo === 'consultoria' ? '🎓' : '📋');
    var lblServico = tipoAtivo === 'assistencia' ? 'Atendimentos' : (tipoAtivo === 'consultoria' ? 'Consultorias' : 'Total de pedidos');

    grid.innerHTML =
      '<div class="stat-card orange"><div class="stat-ico">' + icoServico + '</div><div class="stat-label">' + lblServico + '</div><div class="stat-value">' + total + '</div></div>' +
      '<div class="stat-card blue"><div class="stat-ico">🆕</div><div class="stat-label">Novos</div><div class="stat-value">' + novos + '</div><div class="stat-detail">Aguardando primeiro contato</div></div>' +
      '<div class="stat-card purple"><div class="stat-ico">🎯</div><div class="stat-label">Em atendimento</div><div class="stat-value">' + atendimento + '</div></div>' +
      '<div class="stat-card yellow"><div class="stat-ico">🛠️</div><div class="stat-label">Em execução</div><div class="stat-value">' + execucao + '</div></div>' +
      '<div class="stat-card green"><div class="stat-ico">✅</div><div class="stat-label">Concluídos</div><div class="stat-value">' + concluidos + '</div></div>' +
      '<div class="stat-card gray"><div class="stat-ico">🗃️</div><div class="stat-label">Encerrados</div><div class="stat-value">' + encerrados + '</div><div class="stat-detail">Cancelados + Sem resposta</div></div>' +
      '<div class="stat-card red"><div class="stat-ico">⏰</div><div class="stat-label">Prazo crítico</div><div class="stat-value">' + (nAtrasados + nHoje) + '</div><div class="stat-detail">Atrasados + vence hoje</div></div>';
  }

  setTimeout(function () {
    if (window.modModelagem && window.modModelagem.badge) {
      window.modModelagem.badge();
    }
  }, 60);
}

/* ===== 11. NOVOS PEDIDOS + ALERTA SONORO ===== */
function detectarNovos() {
  var chave = tipoAtivo === 'loja' ? 'm3d_vistos_loja' : 'm3d_vistos';
  var vistos = [];
  try { vistos = JSON.parse(localStorage.getItem(chave) || '[]'); } catch(e) { vistos = []; }

  var lista = tipoAtivo === 'loja' ? lojaPedidos : orcamentos;
  var idsAtuais = lista.map(function(p) { return String(p.id); });
  novosIds = idsAtuais.filter(function(id) { return vistos.indexOf(id) === -1; });

  if (novosIds.length > 0) {
    tocarAlerta();
    mostrarBanner(novosIds.length);
  }

  localStorage.setItem(chave, JSON.stringify(idsAtuais));
  ordenarListas();
}

var _ctxAudio = null;
function ctxAudio() {
  if (!_ctxAudio) {
    try { _ctxAudio = new (window.AudioContext || window.webkitAudioContext)(); } catch(e) {}
  }
  return _ctxAudio;
}

function tocarAlerta() {
  try {
    var ctx = ctxAudio();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume();
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);

    setTimeout(function() {
      var osc2 = ctx.createOscillator();
      var gain2 = ctx.createGain();
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.type = 'sine';
      osc2.frequency.value = 1100;
      gain2.gain.setValueAtTime(0.25, ctx.currentTime);
      gain2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
      osc2.start();
      osc2.stop(ctx.currentTime + 0.3);
    }, 200);
  } catch(e) {}
}

function mostrarBanner(qtd) {
  var banner = document.getElementById('notifyBanner');
  if (!banner) return;
  banner.classList.remove('alerta-prazo');
  document.getElementById('notifyIcon').textContent = '🔔';
  document.getElementById('notifyTitle').textContent = qtd > 1 ? qtd + ' novos pedidos recebidos!' : 'Novo pedido recebido!';
  document.getElementById('notifyText').textContent = qtd > 1 ? 'Clientes acabaram de enviar pedidos. Responda em ordem de chegada.' : 'Um cliente acabou de enviar um pedido.';
  banner.classList.add('show');
  clearTimeout(banner._timer);
  banner._timer = setTimeout(fecharBanner, 8000);
}

function fecharBanner() {
  var b = document.getElementById('notifyBanner');
  if (b) b.classList.remove('show');
}

/* ===== 12. VER DETALHES (MODAL) ===== */
function montarBotaoVerMais(titulo, meta, texto, html, wa, idPedido) {
  verCache[verSeq] = {
    t: titulo == null ? '' : String(titulo),
    m: meta == null ? '' : String(meta),
    x: texto == null ? '' : String(texto),
    h: html || '',
    w: wa || '',
    i: idPedido || null
  };
  var i = verSeq;
  verSeq++;
  return '<button type="button" class="ver-mais-btn" onclick="abrirVerMais(' + i + ')">Ver detalhes</button>';
}

function abrirVerMais(i) {
  var d = verCache[i] || {};
  verDados.texto = d.x || '';
  document.getElementById('vmTitulo').textContent = d.t || '';
  document.getElementById('vmMeta').textContent = d.m || '';
  var el = document.getElementById('vmTexto');
  if (d.h) { el.innerHTML = d.h; }
  else { el.textContent = verDados.texto || '(sem mensagem)'; }
  var link = document.getElementById('vmWa');
  if (d.w) { link.href = d.w; link.style.display = ''; }
  else { link.style.display = 'none'; }
    /* Histórico de e-mails — só para orçamentos/encomendas */
  var evBox = document.getElementById('vmEventos');
  if (!evBox) {
    evBox = document.createElement('div');
    evBox.id = 'vmEventos';
    evBox.style.marginTop = '18px';
    var elTxt = document.getElementById('vmTexto');
    elTxt.parentNode.insertBefore(evBox, elTxt.nextSibling);
  }
  evBox.innerHTML = '';
  if (d.i && tipoAtivo !== 'loja') {
    var btnEv = document.createElement('button');
    btnEv.type = 'button';
    btnEv.className = 'ver-mais-btn';
    btnEv.textContent = '📧 Ver e-mails enviados ao cliente';
    btnEv.onclick = function () { carregarEventosPedido(d.i); };
    evBox.appendChild(btnEv);
  }

  document.getElementById('verOverlay').classList.add('show');
}

/* Busca o histórico de e-mails do pedido e mostra no modal */
function carregarEventosPedido(id) {
  var box = document.getElementById('vmEventos');
  if (!box || !id) return;
  box.innerHTML = '<div style="font-size:12px;color:#8a94a8;padding:10px 0;">Carregando histórico…</div>';
  fetch(API_URL + '/orcamentos/' + id + '/eventos', {
    headers: { 'Authorization': 'Bearer ' + token }
  })
  .then(function (r) {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  })
  .then(function (lista) {
    if (!lista.length) {
      box.innerHTML = '<div class="vm-rotulo">E-mails ao cliente</div>'
        + '<div style="font-size:12.5px;color:#8a94a8;line-height:1.6;padding:4px 0;">Nenhum e-mail registrado para este pedido ainda.</div>';
      return;
    }
    var h = '<div class="vm-rotulo">E-mails ao cliente</div>';
    lista.forEach(function (ev) {
      var quando = formatarData(ev.criado_em || ev.created_at || '');
      var marca = ev.email_enviado ? '✅ enviado' : '⚠️ não enviado';
      var cor = ev.email_enviado ? '#1d8a4f' : '#c0392b';
      var obs = ev.email_erro ? ' · ' + escapar(ev.email_erro) : '';
      h += '<div style="display:flex;justify-content:space-between;gap:10px;padding:7px 0;border-bottom:1px solid rgba(15,30,61,.08);font-size:12.5px;">'
        + '<span style="color:#0f1e3d;font-weight:700;">' + escapar(String(ev.tipo || '—')) + '</span>'
        + '<span style="color:' + cor + ';font-weight:700;white-space:nowrap;">' + marca + obs + '</span>'
        + '</div>'
        + '<div style="font-size:11px;color:#8a94a8;padding:0 0 8px;">' + escapar(quando) + '</div>';
    });
    box.innerHTML = h;
  })
  .catch(function (e) {
    box.innerHTML = '<div class="vm-rotulo">E-mails ao cliente</div>'
      + '<div style="font-size:12.5px;color:#c0392b;">Não foi possível carregar: ' + escapar(e.message) + '</div>';
  });
}
window.carregarEventosPedido = carregarEventosPedido;


function fecharVerMais() {
  document.getElementById('verOverlay').classList.remove('show');
}

function copiarVerMais() {
  copiarTexto(verDados.texto, function() {
    var el = document.getElementById('vmTexto');
    var ant = el.style.background;
    el.style.background = '#e3f5ec';
    setTimeout(function() { el.style.background = ant; }, 900);
  });
}

function rotuloServico(s) {
  s = String(s == null ? '' : s).toLowerCase().trim();
  if (!s || s === 'null') return '';
  if (s.indexOf('modelag') !== -1) return '🗂️ Modelagem 3D';
  if (s.indexOf('consult') !== -1) return '🎓 Consultoria 3D';
  if (s.indexOf('assist') !== -1 || s.indexOf('manut') !== -1) return '🔧 Assistência Creality';
    if (s.indexOf('chaveiro') !== -1) return '🔑 Chaveiro personalizado';
  if (s.indexOf('outros') !== -1) return 'Outros';
  return '🖨️ Impressão 3D';
}

function camposEncomenda(p) {
  p = p || {};
  function pega(sources) {
    for (var i = 0; i < sources.length; i++) {
      if (sources[i] != null && String(sources[i]).trim() !== '') return String(sources[i]).trim();
    }
    return null;
  }
  function v(d) {
    if (d === null || d === undefined) return 'Pendente';
    d = String(d).trim();
    return (d === '' || d === 'null' || d === 'undefined') ? 'Pendente' : d;
  }
  var servico = rotuloServico(pega([p.servico, p.tipo_servico, p.servico_escolhido, p.tipo_peca, p.tipo])) || '🖨️ Impressão 3D';
  var desc = pega([p.descricao_peca, p.descricao, p.observacoes, p.nota, p.mensagem]) || '';
  var descMain = desc.split('|')[0].trim();
  var linksExtra = [];
  var partes = desc.split('|');
  for (var i = 1; i < partes.length; i++) {
    var x = partes[i].trim();
    if (x.indexOf('Links:') === 0 || x.indexOf('links:') === 0) {
      x.replace(/^links?:/i, '').split(',').forEach(function(u) { u = u.trim(); if (u) linksExtra.push(u); });
    }
  }
  return [
    ['Serviço solicitado', servico],
    ['Nome do cliente', v(pega([p.nome_cliente, p.nome, p.cliente]))],
    ['WhatsApp / Telefone', v(pega([p.whatsapp, p.telefone, p.celular, p.contato]))],
    ['E-mail', v(pega([p.email]))],
    ['Quantidade (peças)', v(pega([p.quantidade, p.qtd, p.pecas]))],
    ['O que quer criar', v(descMain)],
    ['Prazo desejado', v(normalizarData(pega([p.prazo_desejado, p.prazo, p.prazo_entrega, p.data_entrega])))],
    ['Nível de urgência', v(pega([p.urgencia, p.nivel_urgencia, p.urgente]))],
    ['Links de referência', v(linksExtra.length ? linksExtra.join(', ') : pega([p.links, p.links_referencia, p.referencias]))],
    ['Nº do pedido', v(pega([p.pedido_id, p.numero_pedido, p.n_pedido, p.codigo]))]
  ];
}

function montarTextoCompletoEncomenda(p) {
  var campos = camposEncomenda(p);
  var html = '<div class="vm-lista">';
  campos.forEach(function(c) {
    var pend = c[1] === 'Pendente';
    html += '<div class="vm-campo"><span class="vm-rot">' + escapar(c[0]) + '</span>' +
            (pend ? '<span class="vm-pendente">Pendente</span>' : '<span class="vm-valor">' + escapar(c[1]) + '</span>') + '</div>';
  });
  html += '</div>';
  var txt = campos.map(function(c) { return c[0] + ': ' + c[1]; }).join('\n');
  return { html: html, txt: txt };
}

function montarTextoCompletoLoja(p) {
  var linhas = [];
  var blocos = '';
  var itens = p.itens || [];

  if (itens.length) {
    blocos += '<div class="vm-itens">';
    itens.forEach(function(item) {
      var qtd = item.qtd || item.quantidade || item.quant || 1;
      var nome = item.nome || item.produto || item.descricao || 'Item';
      var preco = parseFloat(item.preco || item.valor || 0);
      var img = fotoDoItem(item);
      blocos += '<div class="vm-item">' +
        (img ? '<img src="' + escapar(img) + '" alt="" loading="lazy">'
             : '<span class="vm-item-noimg">📦</span>') +
        '<div class="vm-item-info">' +
          '<div class="vm-item-nome">' + escapar(String(qtd) + 'x ' + nome) + '</div>' +
          chipCorItem(item) +
        '</div>' +
        '<div class="vm-item-preco">' + fmtMoeda(preco * qtd) + '</div>' +
      '</div>';
      linhas.push(qtd + 'x ' + nome + (item.cor ? ' (' + item.cor + ')' : '') + ' — ' + fmtMoeda(preco * qtd));
    });
    blocos += '</div>';
  }
  if (!linhas.length) linhas.push('Itens: Pendente');

  var resumo = '<div class="vm-lista">';
  var subtotalV = parseFloat(p.subtotal) || 0;
  var descCupom = parseFloat(p.desconto) || 0;
  var descPix   = parseFloat(p.desconto_pix) || 0;
  var totalDesc = descCupom + descPix;
  var totalV    = (p.total !== null && p.total !== undefined && String(p.total) !== '')
    ? parseFloat(p.total) : (subtotalV - totalDesc);

  linhas.push('Subtotal: ' + fmtMoeda(subtotalV));
  resumo += '<div class="vm-campo"><span class="vm-rot">Subtotal</span>' +
    '<span class="vm-valor">' + fmtMoeda(subtotalV) + '</span></div>';

  if (descCupom > 0) {
    var rotCupom = 'Cupom' + (p.cupom ? ' ' + p.cupom : '');
    linhas.push(rotCupom + ': -' + fmtMoeda(descCupom));
    resumo += '<div class="vm-campo"><span class="vm-rot">' + escapar(rotCupom) + '</span>' +
      '<span class="vm-valor" style="color:#0f7a44;">-' + fmtMoeda(descCupom) + '</span></div>';
  }

  if (descPix > 0) {
    linhas.push('Desconto Pix (5%): -' + fmtMoeda(descPix));
    resumo += '<div class="vm-campo"><span class="vm-rot">Desconto Pix (5%)</span>' +
      '<span class="vm-valor" style="color:#0f7a44;">-' + fmtMoeda(descPix) + '</span></div>';
  }

  if (totalDesc > 0) {
    linhas.push('Total de descontos: -' + fmtMoeda(totalDesc));
    resumo += '<div class="vm-campo" style="border-top:1px dashed rgba(15,30,61,.14);margin-top:4px;padding-top:6px;">' +
      '<span class="vm-rot"><strong>Total de descontos</strong></span>' +
      '<span class="vm-valor" style="color:#0f7a44;font-weight:800;">-' + fmtMoeda(totalDesc) + '</span></div>';
  }

  linhas.push('Pagamento: ' + formaPagamentoPedido(p));
  resumo += '<div class="vm-campo"><span class="vm-rot">Pagamento</span>' +
    '<span class="vm-valor">' + escapar(formaPagamentoPedido(p)) + '</span></div>';

  var prodInfo = pecasSobDemanda(p);
  if (prodInfo.sobDemanda > 0) {
    linhas.push('Produção sob demanda: ' + prodInfo.sobDemanda + ' de ' + prodInfo.total + ' peça(s)');
    resumo += '<div class="vm-campo"><span class="vm-rot">Produção sob demanda</span>' +
      '<span class="vm-valor" style="color:#c2410c;font-weight:800;">' + prodInfo.sobDemanda + ' de ' + prodInfo.total + ' peça(s)</span></div>';
  }

  linhas.push('Total: ' + fmtMoeda(totalV));
  resumo += '<div class="vm-campo" style="border-top:2px solid rgba(15,30,61,.14);margin-top:6px;padding-top:8px;">' +
    '<span class="vm-rot"><strong>Total</strong></span>' +
    '<span class="vm-valor"><strong style="color:#f26522;font-size:17px;">' + fmtMoeda(totalV) + '</strong></span></div>';

  linhas.push('Entrega: ' + (etiquetaEntrega(p.entrega) || 'Pendente'));
  resumo += '<div class="vm-campo"><span class="vm-rot">Entrega</span><span class="vm-valor">' +
    escapar(etiquetaEntrega(p.entrega) || 'Pendente') + '</span></div>';

  var tipoE = String(p.entrega || '').toLowerCase();
  if (tipoE.indexOf('correio') !== -1) {
    linhas.push('Endereço: ' + (p.endereco || 'Pendente'));
    resumo += '<div class="vm-campo"><span class="vm-rot">Endereço</span><span class="vm-valor">' +
      escapar(p.endereco || 'Pendente') + '</span></div>';
  }
  if (tipoE.indexOf('retirada') !== -1 || tipoE.indexOf('uber') !== -1) {
    linhas.push('Horário: ' + (p.horario || 'Pendente'));
    resumo += '<div class="vm-campo"><span class="vm-rot">Horário</span><span class="vm-valor">' +
      escapar(p.horario || 'Pendente') + '</span></div>';
  }
  resumo += '</div>';

  return { html: blocos + resumo, txt: linhas.join('\n') };
}

function montarDescricao(texto) {
  if (!texto) return '<span style="color:var(--gray)">—</span>';
  var partes = texto.split('|');
  var principal = partes[0].trim();
  var links = [];
  for (var i = 1; i < partes.length; i++) {
    var p = partes[i].trim();
    if (p.indexOf('Links:') === 0) {
      p.replace('Links:', '').split(',').forEach(function(u) {
        u = u.trim();
        if (u) links.push(u);
      });
    }
  }
  var html = '<span class="desc-text" title="' + escapar(texto) + '">' + escapar(principal) + '</span>';
  if (links.length) {
    html += '<small>' + links.map(function(l) {
      return '<a href="' + escapar(l) + '" target="_blank" rel="noopener">Ver referência</a>';
    }).join(' · ') + '</small>';
  }
  return html;
}

function montarItensLoja(p) {
  var itens = p.itens || [];
  if (!itens.length) return '<span style="color:var(--gray)">—</span>';
  var html = '';
  itens.forEach(function(item) {
    var qtd = item.qtd || item.quantidade || item.quant || 1;
    var nome = item.nome || item.produto || item.descricao || 'Item';
    var preco = parseFloat(item.preco || item.valor || 0);
    var img = fotoDoItem(item);
    var thumb = img
      ? '<img class="item-thumb" src="' + escapar(img) + '" alt="" loading="lazy">'
      : '<span class="item-thumb vazio">📦</span>';
    html += '<span class="item-linha">' + thumb +
      '<span class="item-nome">' + escapar(String(qtd) + 'x ' + nome) + chipCorItem(item) + '</span> · ' + fmtMoeda(preco * qtd) + '</span>';
  });
  var _sub = parseFloat(p.subtotal) || 0;
  var _cup = parseFloat(p.desconto) || 0;
  var _pix = parseFloat(p.desconto_pix) || 0;
  var _tds = _cup + _pix;
  if (_cup > 0) {
    html += '<span class="item-linha" style="color:var(--gray);">Cupom ' + escapar(p.cupom || '') + ': -' + fmtMoeda(_cup) + '</span>';
  }
  if (_pix > 0) {
    html += '<span class="item-linha" style="color:#0f7a44;font-weight:700;">Desconto Pix (5%): -' + fmtMoeda(_pix) + '</span>';
  }
  if (_tds > 0) {
    html += '<span class="item-linha" style="color:#0f7a44;font-weight:800;">Total de descontos: -' + fmtMoeda(_tds) + '</span>';
  }
  html += '<span class="total-loja">Total: ' + fmtMoeda((p.total !== null && p.total !== undefined && String(p.total) !== '') ? parseFloat(p.total) : (_sub - _tds)) + '</span>';
  if (String(p.status || '') === 'producao-itens') {
    var _prodL = pecasSobDemanda(p);
    if (_prodL.sobDemanda > 0) {
      html += '<span class="item-linha" style="color:#c2410c;font-weight:800;">🖨️ ' + _prodL.sobDemanda + ' peça(s) em produção sob demanda</span>';
    }
  }
  html += '<span class="entrega-loja">' + etiquetaEntrega(p.entrega) + '</span>';
  if (p.nota) {
    html += '<small style="display:block;margin-top:4px;color:var(--gray);font-size:11px;">Obs: ' + escapar(p.nota) + '</small>';
  }
  return html;
}

function etiquetaEntrega(e) {
  var s = String(e || '').toLowerCase();
  if (s.indexOf('uber') > -1) return 'Entrega por aplicativo';
  if (s.indexOf('correio') > -1) return 'Envio pelos Correios';
  if (s.indexOf('retirada') > -1) return 'Retirada na loja';
  return s || 'Retirada na loja';
}

/* Conta peças do pedido: total, separadas (pronta entrega) e sob demanda */
function pecasSobDemanda(p) {
  var total = 0, pronta = 0, sob = 0, temDado = false;
  (p && p.itens ? p.itens : []).forEach(function (i) {
    var q = parseInt(i.qtd || i.quantidade || i.quant || 1, 10) || 1;
    total += q;
    if (i.sob_encomenda !== undefined && i.sob_encomenda !== null) {
      temDado = true;
      sob += parseInt(i.sob_encomenda, 10) || 0;
    }
    if (i.pronta !== undefined && i.pronta !== null) {
      pronta += parseInt(i.pronta, 10) || 0;
    }
  });
  if (temDado) return { total: total, sobDemanda: sob, separadas: Math.max(0, total - sob), temDado: true };
  if (pronta > 0) return { total: total, sobDemanda: Math.max(0, total - pronta), separadas: pronta, temDado: true };
  return { total: total, sobDemanda: 0, separadas: total, temDado: false };
}
/* Forma de pagamento deduzida do status e do desconto Pix */
function formaPagamentoPedido(p) {
  if (!p) return 'não informado';
  var s = String(p.status || '').toLowerCase();
  var pix = parseFloat(p.desconto_pix) || 0;
  if (s.indexOf('cartão') !== -1 || s.indexOf('cartao') !== -1) return 'Cartão (Mercado Pago)';
  if (pix > 0) return 'Pix (5% de desconto)';
  if (s.indexOf('pix') !== -1) return 'Pix';
  return 'não informado';
}

function montarLinkWhatsApp(contato) {
  if (!contato) return '';
  var digitos = String(contato).replace(/\D/g, '');
  if (digitos.length < 10) return '';
  if (digitos.length === 10 || digitos.length === 11) {
    if (digitos.indexOf('55') !== 0) digitos = '55' + digitos;
  }
  return 'https://wa.me/' + digitos;
}

/* ===== 13. STATUS: PILLS, OPÇÕES, MENSAGENS E BALCÃO ===== */
function classeStatusPill(s) {
  if (!s) s = statusPadrao();
    if (s === 'producao-itens') return 'producao';
  if (s === 'Pago (Cartão)') return 'pagocartao';
  if (String(s).indexOf('Aguardando') === 0) return 'aguardando';
  if (s === 'sem-resposta') return 'semresposta';
  if (s === 'Pagamento em verificação (Pix)') return 'verificacao';
  if (s === 'Pix aguardando compensação') return 'verificacao';
  if (s === 'Pix não identificado') return 'recusado';
  return s;
}

function opcoesTodas() {
  if (tipoAtivo === 'loja') {
    return [
      ['Aguardando pagamento (Pix)', '⏳ Aguardando pagamento (Pix)'],
      ['Aguardando pagamento (Cartão)', '⏳ Aguardando pagamento (Cartão)'],
      ['Pagamento em verificação (Pix)', '🔍 Pix em verificação'],
      ['Pix aguardando compensação', '⏳ Pix aguardando compensação'],
      ['Pix não identificado', '⚠️ Pix não identificado'],
      ['pago', '💰 Pago no Pix'],
      ['Pago (Cartão)', '✅ Pago no cartão'],
            ['producao-itens', '🖨️ Produção sob demanda'],
      ['gerando nota', '🧾 Gerando nota fiscal'],
      ['embalagem', '📦 Em processo de embalagem'],
      ['saiu', '🚚 Saiu para entrega'],
      ['entregue', '🔵 Entregue'],
      ['cancelado', '✕ Cancelado']
    ];
  }

  if (tipoAtivo === 'consultoria') {
    return [
      ['novo', 'Novo'],
      ['em-analise', 'Em análise'],
      ['aguardando-pagamento', '⏳ Aguardando pagamento'],
      ['consultoria-paga', '💰 Consultoria paga'],
      ['agendado', '📅 Agendamento realizado'],
      ['em-atendimento', '💻 Em atendimento'],
      ['consultoria-finalizada', '✅ Consultoria finalizada'],
      ['sem-resposta', '📭 Sem resposta'],
      ['cancelado', '✕ Cancelado']
    ];
  }

  if (tipoAtivo === 'assistencia') {
    return [
      ['novo', 'Novo'],
      ['em-analise', 'Em análise'],
      ['agendado', '📅 Agendamento realizado'],
      ['a-caminho', '🚗 A caminho do atendimento'],
      ['aguardando-peca', '🔧 Aguardando peça'],
      ['finalizado', '✅ Finalizado'],
      ['sem-resposta', '📭 Sem resposta'],
      ['cancelado', '✕ Cancelado']
    ];
  }

  return [
    ['novo', 'Novo'],
    ['em-analise', 'Em análise'],
    ['orcamento', 'Em orçamento'],
    ['aprovado', 'Aprovado'],
    ['producao', 'Em produção'],
    ['pronto', 'Pronto'],
    ['entregue', 'Entregue'],
    ['sem-resposta', '📭 Sem resposta'],
    ['cancelado', '✕ Cancelado']
  ];
}

function opcoesStatus(atual) {
  return opcoesTodas().map(function(item) {
    return '<option value="' + item[0] + '"' + (item[0] === atual ? ' selected' : '') + '>' + item[1] + '</option>';
  }).join('');
}

function traduzirStatus(s) {
  if (tipoAtivo === 'loja') {
    var mapLoja = {
      'Aguardando pagamento (Pix)': '⏳ Aguardando (Pix)',
      'Aguardando pagamento (Cartão)': '⏳ Aguardando (Cartão)',
      'Pix aguardando compensação': '⏳ Aguardando compensação',
      'Pix não identificado': '⚠️ Pix não identificado',
      'Pagamento em verificação (Pix)': '🔍 Pix em verificação',
      'feito': '📝 Pedido feito',
      'pago': '💰 Pago no Pix',
      'producao-itens': '🖨️ Produção sob demanda',
      'Pago (Cartão)': '✅ Pago no cartão',
      'gerando nota': '🧾 Gerando nota',
      'embalagem': '📦 Em embalagem',
      'saiu': '🚚 Saiu para entrega',
      'entregue': '🔵 Entregue',
      'cancelado': '✕ Cancelado'
    };
    return mapLoja[s] || s;
  }

  if (tipoAtivo === 'consultoria') {
    var mapCon = {
      'novo': 'Novo',
      'em-analise': 'Em análise',
      'aguardando-pagamento': '⏳ Aguardando pagamento',
      'consultoria-paga': '💰 Consultoria paga',
      'agendado': '📅 Agendada',
      'em-atendimento': '💻 Em atendimento',
      'consultoria-finalizada': '✅ Finalizada',
      'sem-resposta': '📭 Sem resposta',
      'cancelado': '✕ Cancelado'
    };
    return mapCon[s] || s;
  }

  if (tipoAtivo === 'assistencia') {
    var mapAss = {
      'novo': 'Novo',
      'em-analise': 'Em análise',
      'agendado': '📅 Agendada',
      'a-caminho': '🚗 A caminho',
      'aguardando-peca': '🔧 Aguardando peça',
      'finalizado': '✅ Finalizado',
      'sem-resposta': '📭 Sem resposta',
      'cancelado': '✕ Cancelado'
    };
    return mapAss[s] || s;
  }

  var map = {
    novo: 'Novo',
    'em-analise': 'Em análise',
    orcamento: 'Em orçamento',
    aprovado: 'Aprovado',
    producao: 'Em produção',
    pronto: '🔵 Pronto',
    entregue: '🔵 Entregue',
    'sem-resposta': '📭 Sem resposta',
    cancelado: '✕ Cancelado'
  };
  return map[s] || s;
}

function excluirPedido(id) {
  var p = getListaAtiva().find(function(x) { return x.id === id; });
  var ref = p && p.pedido_id ? p.pedido_id : ('#' + id);

  if (!confirm('Excluir o pedido ' + ref + '?\n\nEsta ação não pode ser desfeita.')) return;

  var btn = document.querySelector('.del-btn[data-id="' + id + '"]');
  if (btn) { btn.disabled = true; btn.textContent = 'Excluindo...'; }

  var endpoint = tipoAtivo === 'loja' ? '/loja/pedidos/' : '/orcamentos/';

  fetch(API_URL + endpoint + id, {
    method: 'DELETE',
    headers: { 'Authorization': 'Bearer ' + token }
  })
  .then(function(res) {
    if (res.status === 401) { sair(); throw new Error('Sessão expirada'); }
    if (!res.ok) throw new Error('Erro ' + res.status);
    return res.json();
  })
  .then(function() {
    if (tipoAtivo === 'loja') {
      lojaPedidos = lojaPedidos.filter(function(x) { return x.id !== id; });
      window.lojaPedidos = lojaPedidos;
    } else {
      orcamentos = orcamentos.filter(function(x) { return x.id !== id; });
      window.orcamentos = orcamentos;
    }
    renderizar();
  })
  .catch(function(err) {
    alert('Erro ao excluir: ' + err.message);
    carregarPedidos();
  });
}

function mudarStatus(id, novoStatus, extras) {
  var p = getListaAtiva().find(function(x) { return x.id === id; });
  var nome = p ? (p.nome_cliente || '') : '';
  var pedidoRef = p && p.pedido_id ? p.pedido_id : ('#' + id);
  var contato = p ? (p.whatsapp || p.email || '') : '';
  var statusAnterior = p ? (p.status || statusPadrao()) : '';

  var endpoint = tipoAtivo === 'loja' ? '/loja/pedidos/' : '/orcamentos/';
  var corpo = { status: novoStatus };
  if (extras) {
    if (extras.data_agendamento) corpo.data_agendamento = extras.data_agendamento;
    if (extras.hora_agendamento) corpo.hora_agendamento = extras.hora_agendamento;
        if (extras.qtd_producao) corpo.qtd_producao = extras.qtd_producao;
  }

  fetch(API_URL + endpoint + id, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + token
    },
    body: JSON.stringify(corpo)
  })
  .then(function(res) {
    if (res.status === 401) { sair(); throw new Error('Sessão expirada'); }
    if (!res.ok) throw new Error('Erro ' + res.status);
    return res.json();
  })
  .then(function(dados) {
    if (p) {
      p.status = novoStatus;
      if (extras && extras.data_agendamento) p.data_agendamento = extras.data_agendamento;
      if (extras && extras.hora_agendamento) p.hora_agendamento = extras.hora_agendamento;
    }
    renderizar();
    if (novoStatus !== statusAnterior || (extras && extras.qtd_producao)) {
      mostrarBalcao(nome, pedidoRef, contato, novoStatus, extras);
    }
  })
  .catch(function(err) {
    alert('Erro ao atualizar o status: ' + err.message);
    carregarPedidos();
  });
}

function montarMensagemEntregue(primeiroNome, id) {
  var msg = 'Olá, *' + primeiroNome + '*! Seu pedido *' + id + '* foi entregue 🎉\n'
    + 'Obrigado demais pela confiança — foi um prazer produzir sua peça! ⭐\n';
  if (LINK_AVALIACAO_GOOGLE) {
    msg += 'Se puder, deixe sua avaliação no Google — ajuda demais a nossa loja:\n' + LINK_AVALIACAO_GOOGLE + '\n';
  }
  msg += 'Se precisar de algo, ou quiser encomendar uma nova peça, é só chamar! 💛';
  return msg;
}

function statusExigeAgendamento(status) {
  return status === 'agendado';
}

function blocoInputsAgendamento(p) {
  var dataAtual = p && p.data_agendamento ? String(p.data_agendamento).slice(0, 10) : '';
  var horaAtual = p && p.hora_agendamento ? String(p.hora_agendamento).slice(0, 5) : '';
  return '<div style="margin:14px 0;padding:14px;background:#f0f6ff;border:2px solid #1f6feb;border-radius:12px;">'
    + '<div style="font-size:12px;font-weight:800;color:#0f1e3d;text-transform:uppercase;letter-spacing:1px;margin-bottom:10px;">📅 Data e hora do agendamento</div>'
    + '<div style="display:flex;gap:10px;">'
    + '<div style="flex:1;"><label style="display:block;font-size:11px;color:#5a6472;margin-bottom:4px;">Data</label>'
    + '<input type="date" id="encAgData" value="' + dataAtual + '" style="width:100%;padding:9px;border:1px solid #cfd6e4;border-radius:8px;font-size:14px;"></div>'
    + '<div style="flex:1;"><label style="display:block;font-size:11px;color:#5a6472;margin-bottom:4px;">Hora</label>'
    + '<input type="time" id="encAgHora" value="' + horaAtual + '" style="width:100%;padding:9px;border:1px solid #cfd6e4;border-radius:8px;font-size:14px;"></div>'
    + '</div></div>';
}

function montarMensagemStatus(nome, id, status, extras) {
  var primeiroNome = (nome || '').trim().split(' ')[0] || 'Cliente';
  var _qp = (extras && (extras.qtdProducao !== undefined ? extras.qtdProducao : extras.qtd_producao)) || 0;
  var qtdProd = parseInt(_qp, 10) > 0 ? parseInt(_qp, 10) : 0;
  var qtdSep  = (extras && extras.separadas !== undefined) ? (parseInt(extras.separadas, 10) || 0) : 0;
  var msgProducao = (function () {
    if (!qtdProd) {
      return 'Olá, *' + primeiroNome + '*! Sobre o pedido *' + id + '*: alguns itens da sua compra são produzidos sob demanda, então já começamos a produção deles por aqui 🖨️\nAssim que tudo estiver pronto, emitimos a sua nota e combinamos a entrega. Te aviso a cada etapa. Qualquer dúvida, é só chamar!';
    }
    var peca = function (n) { return n === 1 ? 'peça' : 'peças'; };
    var t = 'Olá, *' + primeiroNome + '*! Sobre o pedido *' + id + '*: ';
    if (qtdSep > 0) {
      t += qtdSep + ' ' + peca(qtdSep) + (qtdSep === 1 ? ' já está separada' : ' já estão separadas') + ' (pronta entrega) e ';
    }
    t += 'já começamos a produção de ' + qtdProd + ' ' + peca(qtdProd) + ' sob demanda 🖨️\n';
    t += 'Assim que tudo estiver pronto, emitimos a sua nota e combinamos a entrega. Te aviso a cada etapa. Qualquer dúvida, é só chamar!';
    return t;
  })();
  var msgEntregue = montarMensagemEntregue(primeiroNome, id);

  var msgSemResposta = 'Olá, *' + primeiroNome + '*! Passando por aqui para saber se ainda tem interesse no pedido *' + id + '* 😊\n'
    + 'Se quiser dar continuidade, é só responder esta mensagem que retomamos tudo do ponto onde paramos. '
    + 'Se preferir deixar para depois, sem problema nenhum! 💛';

  if (tipoAtivo === 'loja') {
    var mapLoja = {
      feito: 'Olá, *' + primeiroNome + '*! Recebemos seu pedido *' + id + '* ✅\nVamos conferir tudo e combinar com você por aqui o pagamento e a entrega. Qualquer dúvida, chama!',
      'Aguardando pagamento (Pix)': 'Olá, *' + primeiroNome + '*! Recebemos seu pedido *' + id + '* ✅\nPara concluir, realize o pagamento via PIX (5% de desconto) e envie o comprovante aqui junto com o número do pedido. Qualquer dúvida, chama!',
      'Aguardando pagamento (Cartão)': 'Olá, *' + primeiroNome + '*! Recebemos seu pedido *' + id + '* ✅\nFalta concluir o pagamento no cartão pelo link do Mercado Pago. Você pode retomar em Minha conta > Meus pedidos, ou pedir o link aqui.',
      pago: 'Olá, *' + primeiroNome + '*! Recebemos a confirmação do pagamento do pedido *' + id + '* via PIX 🎉\nAgora é só aguardar, vamos preparar tudo com capricho. Qualquer dúvida, é só chamar!',
      'Pago (Cartão)': 'Olá, *' + primeiroNome + '*! Confirmamos o pagamento do pedido *' + id + '* no cartão 🎉\nAgora é só aguardar, vamos preparar tudo com capricho. Qualquer dúvida, é só chamar!',
      'producao-itens': msgProducao,
      embalagem: 'Olá, *' + primeiroNome + '*! Boa notícia: seu pedido *' + id + '* já está em processo de embalagem 📦\nEm breve ele sai para entrega. Qualquer dúvida, é só chamar!',
      saiu: 'Olá, *' + primeiroNome + '*! Seu pedido *' + id + '* saiu para entrega! 🚚\nFique de olho: em breve ele chega até você.',
      entregue: msgEntregue,
      'sem-resposta': msgSemResposta,
      cancelado: 'Olá, *' + primeiroNome + '*! Uma atualização sobre o pedido *' + id + '*: ele foi cancelado.\nSe quiser refazer o pedido, ajustar algo ou tirar qualquer dúvida, é só nos chamar — vamos adorar te atender! 💛'
    };
    return mapLoja[status] || '';
  }

  var map = {
    'em-analise': 'Olá, *' + primeiroNome + '*! Recebemos seu pedido *' + id + '* ✅\nEle já está em análise pela nossa equipe. Assim que tivermos o orçamento, retornamos aqui pelo WhatsApp. Fica de olho!',
    orcamento: 'Olá, *' + primeiroNome + '*! Recebemos seu pedido *' + id + '* ✅\nJá estamos preparando o orçamento e retornamos em breve aqui mesmo, pelo WhatsApp. Fica de olho!',
    aprovado: 'Olá, *' + primeiroNome + '*! Seu pedido *' + id + '* foi aprovado. 🎉\nEm breve iniciamos a produção. Qualquer dúvida, é só chamar!',
    producao: 'Olá, *' + primeiroNome + '*! Boa notícia: seu pedido *' + id + '* entrou em produção! 🖨️\n'
      + 'Se surgir qualquer dúvida, é só chamar a gente por aqui.\n\n'
      + 'Enquanto a sua peça fica pronta, dá uma olhada na nossa loja de pronta entrega — '
      + 'as peças saem no mesmo dia, com retirada aqui em Nilópolis ou entrega por aplicativo: '
      + 'https://meu3dlabs.com.br/loja\n\n'
      + 'Só o envio pelos Correios leva um pouco mais de tempo por causa da embalagem.',
    pronto: 'Olá, *' + primeiroNome + '*! Seu pedido *' + id + '* está pronto para retirada ou envio! 🎉\nÉ só combinar com a gente o melhor jeito de receber. 😉',
    entregue: msgEntregue,
    'sem-resposta': msgSemResposta,
    cancelado: 'Olá, *' + primeiroNome + '*! Uma atualização sobre o pedido *' + id + '*: ele foi cancelado.\nSe quiser refazer o pedido, ajustar algo ou tirar qualquer dúvida, é só nos chamar — vamos adorar te atender! 💛'
  };
  return map[status] || '';
}

function mostrarBalcao(nome, id, contato, status, extras) {
  mensagemAtual = montarMensagemStatus(nome, id, status, extras);
  if (!mensagemAtual) return;

  document.getElementById('sbTitulo').textContent = 'Status: ' + traduzirStatus(status);

  var boxAg = document.getElementById('sbAgendamento');
  if (!boxAg) {
    boxAg = document.createElement('div');
    boxAg.id = 'sbAgendamento';
    document.getElementById('sbMensagem').parentNode.insertBefore(boxAg, document.getElementById('sbMensagem'));
  }
  var pedidoAtual = getListaAtiva().find(function(x) { return (x.pedido_id || ('#' + x.id)) === id; });
  boxAg.innerHTML = statusExigeAgendamento(status) ? blocoInputsAgendamento(pedidoAtual) : '';

  document.getElementById('sbMensagem').textContent = mensagemAtual;

  var wa = montarLinkWhatsApp(contato);
  var link = document.getElementById('sbWaLink');
  if (wa) {
    link.href = wa + '?text=' + encodeURIComponent(mensagemAtual);
    link.style.display = '';
  } else {
    link.style.display = 'none';
  }

  document.getElementById('statusOverlay').classList.add('show');
}

function fecharBalcao() {
  document.getElementById('statusOverlay').classList.remove('show');
}

function copiarMensagem() {
  copiarTexto(mensagemAtual, mostrarCopiado);
}

function mostrarCopiado() {
  var el = document.getElementById('sbCopiado');
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(function() { el.classList.remove('show'); }, 2000);
}

/* ===== 14. EXPORTAR CSV E RELATÓRIO PARA IA ===== */
function csvEscape(v) {
  v = String(v == null ? '' : v);
  /* Célula que começa com = + - @ (ou tab/CR) vira fórmula no Excel.
     O apóstrofo na frente neutraliza. */
  if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
  return '"' + v.replace(/"/g, '""') + '"';
}

function exportarCSV() {
  var filtrados = filtrarPedidos();
  if (!filtrados.length) { alert('Nenhum pedido para exportar com os filtros atuais.'); return; }

  var linhas;

  if (tipoAtivo === 'loja') {
    linhas = [['ID', 'Pedido', 'Cliente', 'WhatsApp', 'Itens', 'Total', 'Entrega', 'Endereco', 'Horario', 'Status', 'Data']];
    filtrados.forEach(function(p) {
      var itens = (p.itens || []).map(function(i) { return (i.qtd || 1) + 'x ' + (i.nome || '') + (i.cor ? ' (' + i.cor + ')' : ''); }).join(' | ');
      linhas.push([p.id, p.pedido_id || '', p.nome_cliente || '', p.whatsapp || '', itens, p.total != null ? p.total : p.subtotal, p.entrega || '', p.endereco || '', p.horario || '', p.status || '', p.created_at || '']);
    });
  } else {
    linhas = [['ID', 'Pedido', 'Cliente', 'WhatsApp', 'Email', 'Servico', 'Qtd', 'Descricao', 'Urgencia', 'Prazo', 'Status', 'Data']];
    filtrados.forEach(function(p) {
      linhas.push([p.id, p.pedido_id || '', p.nome_cliente || '', p.whatsapp || '', p.email || '', p.tipo_peca || p.servico || '', p.quantidade || '', (p.descricao_peca || '').split('|')[0].trim(), p.urgencia || '', p.prazo_desejado || '', p.status || '', p.created_at || '']);
    });
  }

  var csv = linhas.map(function(r) { return r.map(csvEscape).join(';'); }).join('\r\n');
  var blob = new Blob(["\uFEFF" + csv], { type: 'text/csv;charset=utf-8;' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  var rotuloCsv = tipoAtivo === 'loja' ? 'pedidos-loja' : (tipoAtivo === 'assistencia' ? 'assistencias' : (tipoAtivo === 'consultoria' ? 'consultorias' : 'encomendas'));
  a.download = rotuloCsv + '-' + new Date().toISOString().slice(0, 10) + '.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(function() { URL.revokeObjectURL(url); }, 2000);
}

function abrirRelatorioIA() {
  var lista = filtrarPedidos();
  if (!lista.length) { alert('Nenhum pedido para gerar relatório com os filtros atuais.'); return; }

  var linhas = [];
  linhas.push('=== RELATÓRIO DE PEDIDOS — MEU 3D LABS ===');
  linhas.push('Aba: ' + (TITULOS_ABA[tipoAtivo] || 'Pedidos'));
  linhas.push('Visão: ' + filtroVisao);
  linhas.push('Gerado em: ' + new Date().toLocaleString('pt-BR'));
  linhas.push('Total de pedidos (com filtros atuais): ' + lista.length);
  linhas.push('');

  lista.forEach(function(p) {
    linhas.push('--- Pedido ' + (p.pedido_id || ('#' + p.id)) + ' ---');
    linhas.push('Cliente: ' + (p.nome_cliente || '—'));
    linhas.push('Contato: ' + (p.whatsapp || p.email || '—'));
    if (tipoAtivo !== 'loja') {
      linhas.push('Serviço: ' + (rotuloServico(p.servico || p.tipo_servico || p.tipo_peca || p.tipo) || '—'));
      linhas.push('O que quer criar: ' + ((p.descricao_peca || '').split('|')[0].trim() || '—'));
      linhas.push('Quantidade: ' + (p.quantidade || '—'));
      linhas.push('Prazo desejado: ' + (normalizarData(p.prazo_desejado) || '—'));
      linhas.push('Urgência: ' + (p.urgencia || 'Pendente'));
      linhas.push('Status: ' + traduzirStatus(p.status || 'novo'));
      linhas.push('Recebido em: ' + formatarData(p.created_at));
    } else {
      (p.itens || []).forEach(function(i) {
        linhas.push('Item: ' + (i.qtd || 1) + 'x ' + (i.nome || '') + (i.cor ? ' (' + i.cor + ')' : '') + ' — ' + fmtMoeda(parseFloat(i.preco || 0) * (i.qtd || 1)));
      });
      linhas.push('Total: ' + fmtMoeda(p.total || p.subtotal));
      linhas.push('Entrega: ' + (etiquetaEntrega(p.entrega) || '—'));
      var tipoR = String(p.entrega || '').toLowerCase();
      if (tipoR.indexOf('correio') !== -1) linhas.push('Endereço: ' + (p.endereco || 'Pendente'));
      if (tipoR.indexOf('retirada') !== -1 || tipoR.indexOf('uber') !== -1) linhas.push('Horário: ' + (p.horario || 'Pendente'));
      linhas.push('Status: ' + traduzirStatus(p.status || 'feito'));
      linhas.push('Recebido em: ' + formatarData(p.created_at));
    }
    linhas.push('');
  });

  linhas.push('=== FIM DO RELATÓRIO ===');
  document.getElementById('relatorioTexto').value = linhas.join('\n');
  document.getElementById('relatorioOverlay').classList.add('show');
}

function fecharRelatorio() {
  document.getElementById('relatorioOverlay').classList.remove('show');
}

function copiarRelatorio() {
  copiarTexto(document.getElementById('relatorioTexto').value, mostrarCopiado);
}

/* ===== 15. CÓPIA PARA A ÁREA DE TRANSFERÊNCIA ===== */
function copiarTexto(t, aoConcluir) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(t).then(function() { if (aoConcluir) aoConcluir(); }).catch(function() { fbCopia(t); if (aoConcluir) aoConcluir(); });
  } else {
    fbCopia(t);
    if (aoConcluir) aoConcluir();
  }
}

function fbCopia(t) {
  var ta = document.createElement('textarea');
  ta.value = t;
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); } catch(e) {}
  document.body.removeChild(ta);
}

/* ===== 16. TECLA ESCAPE ===== */
document.addEventListener('keydown', function(e) {
  if (e.key === 'Escape') {
    fecharRecibo();
    fecharVerMais();
    fecharRelatorio();
    fecharBalaoPrazo();
    var fov = document.getElementById('fotoOverlay');
    if (fov) fov.classList.remove('show');
    if (window.modFecharStatus) window.modFecharStatus();
    if (window.modFecharDetalhe) window.modFecharDetalhe();
    if (window.encFecharStatus) window.encFecharStatus();
  }
});

/* ============================================================
   RECIBO EM PDF — modal dentro do admin (sem aba nova)
   ============================================================ */
function abrirRecibo(codigo, ehLoja) {
  if (!codigo) return;

  var tokenAtual = token || sessionStorage.getItem('m3d_admin_token') || '';
  var url = ehLoja
    ? API_URL + '/loja/pedidos/' + encodeURIComponent(codigo) + '/recibo'
    : API_URL + '/orcamentos/' + encodeURIComponent(codigo) + '/recibo';

  var overlay = document.getElementById('reciboOverlay');

  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'reciboOverlay';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,30,61,.55);backdrop-filter:blur(3px);display:none;align-items:center;justify-content:center;z-index:99999;padding:20px;';
    overlay.innerHTML =
      '<div id="reciboBox" style="background:#fff;border-radius:18px;box-shadow:0 20px 60px rgba(15,30,61,.3);max-width:420px;width:100%;padding:34px 28px;text-align:center;font-family:Arial,Helvetica,sans-serif;position:relative;">' +
        '<button type="button" id="reciboFechar" style="position:absolute;top:14px;right:16px;background:none;border:none;font-size:22px;color:#8a94a8;cursor:pointer;line-height:1;">&times;</button>' +
        '<div style="font-size:44px;margin-bottom:10px;">🧾</div>' +
        '<h2 id="reciboCodigo" style="margin:0 0 6px;color:#0f1e3d;font-size:20px;font-weight:800;"></h2>' +
        '<p style="margin:0 0 22px;color:#5a6472;font-size:13.5px;line-height:1.6;">Escolha como deseja obter o recibo em PDF.</p>' +
        '<button type="button" id="reciboBaixar" style="display:block;width:100%;padding:13px;border-radius:10px;font-weight:700;font-size:14px;cursor:pointer;border:none;margin:0 0 10px;background:#f26522;color:#fff;">📥 Baixar PDF</button>' +
        '<button type="button" id="reciboEnviar" style="display:block;width:100%;padding:13px;border-radius:10px;font-weight:700;font-size:14px;cursor:pointer;background:#f0f6ff;color:#1f6feb;border:1px solid #1f6feb;">✉️ Enviar por e-mail</button>' +
        '<div id="reciboMsg" style="font-size:12.5px;color:#8a94a8;margin-top:16px;min-height:18px;line-height:1.5;"></div>' +
      '</div>';
    document.body.appendChild(overlay);
    document.getElementById('reciboFechar').onclick = fecharRecibo;
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) fecharRecibo();
    });
  }

  overlay.style.display = 'flex';
  document.getElementById('reciboCodigo').textContent = 'Recibo ' + codigo;

  var msg = document.getElementById('reciboMsg');
  var btnBaixar = document.getElementById('reciboBaixar');
  var btnEnviar = document.getElementById('reciboEnviar');

  msg.textContent = '';
  msg.style.color = '#8a94a8';
  btnBaixar.disabled = false;
  btnEnviar.disabled = false;
  btnBaixar.textContent = '📥 Baixar PDF';
  btnEnviar.textContent = '✉️ Enviar por e-mail';

  btnBaixar.onclick = function () {
    btnBaixar.disabled = true;
    btnBaixar.textContent = 'Gerando...';
    msg.textContent = '';
    msg.style.color = '#8a94a8';

    fetch(url, { headers: { 'Authorization': 'Bearer ' + tokenAtual } })
      .then(function (r) {
        if (r.status === 401) {
          msg.textContent = 'Sessão expirada. Faça login novamente.';
          msg.style.color = '#d93636';
          throw new Error('401');
        }
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.blob();
      })
      .then(function (blob) {
        var u = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = u;
        a.download = 'recibo-' + codigo + '.pdf';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(u); }, 2000);
        msg.textContent = 'Download iniciado.';
        msg.style.color = '#1d8a4f';
      })
      .catch(function () {
        if (!msg.textContent) {
          msg.textContent = 'Não foi possível gerar o recibo.';
          msg.style.color = '#d93636';
        }
      })
      .finally(function () {
        btnBaixar.disabled = false;
        btnBaixar.textContent = '📥 Baixar PDF';
      });
  };

  btnEnviar.onclick = function () {
    btnEnviar.disabled = true;
    btnEnviar.textContent = 'Enviando...';
    msg.textContent = '';
    msg.style.color = '#8a94a8';

    fetch(url + '/enviar', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + tokenAtual,
        'Content-Type': 'application/json'
      },
      body: '{}'
    })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (x) {
        if (x.ok) {
          msg.textContent = 'Recibo enviado para ' + x.d.enviadoPara;
          msg.style.color = '#1d8a4f';
        } else {
          msg.textContent = 'Erro: ' + (x.d.error || 'tente novamente');
          msg.style.color = '#d93636';
        }
      })
      .catch(function () {
        msg.textContent = 'Falha ao enviar.';
        msg.style.color = '#d93636';
      })
      .finally(function () {
        btnEnviar.disabled = false;
        btnEnviar.textContent = '✉️ Enviar por e-mail';
      });
  };
}

function fecharRecibo() {
  var o = document.getElementById('reciboOverlay');
  if (o) o.style.display = 'none';
}

/* ===== ARQUIVOS ENVIADOS PELO CLIENTE NO PEDIDO ===== */
function fecharArquivosPedido() {
  var o = document.getElementById('arqOverlay');
  if (o) o.style.display = 'none';
}
function abrirArquivosPedido(id) {
  var ov = document.getElementById('arqOverlay');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'arqOverlay';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(15,30,61,.55);backdrop-filter:blur(3px);display:none;align-items:center;justify-content:center;z-index:99999;padding:20px;';
    ov.innerHTML =
      '<div style="background:#fff;border-radius:18px;box-shadow:0 20px 60px rgba(15,30,61,.3);max-width:480px;width:100%;padding:28px 24px;font-family:Inter,Arial,sans-serif;position:relative;max-height:86vh;overflow:auto;">' +
      '<button type="button" onclick="fecharArquivosPedido()" style="position:absolute;top:12px;right:14px;background:none;border:none;font-size:22px;color:#8a94a8;cursor:pointer;">&times;</button>' +
      '<h3 id="arqTitulo" style="margin:0 0 4px;color:#0f1e3d;font-size:18px;font-weight:800;">📎 Arquivos do pedido</h3>' +
      '<p style="margin:0 0 16px;color:#5a6472;font-size:12.5px;">Arquivos enviados pelo cliente. Ficam disponíveis por 2 dias e depois são apagados automaticamente.</p>' +
      '<div id="arqLista" style="font-size:13px;color:#5a6472;">Carregando…</div>' +
      '</div>';
    document.body.appendChild(ov);
    ov.addEventListener('click', function (e) { if (e.target === ov) fecharArquivosPedido(); });
  }
  ov.style.display = 'flex';
  document.getElementById('arqTitulo').textContent = '📎 Arquivos do pedido #' + id;
  var lista = document.getElementById('arqLista');
  lista.innerHTML = 'Carregando…';
  fetch(API_URL + '/orcamentos/' + id + '/arquivos', { headers: { 'Authorization': 'Bearer ' + token } })
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function (arr) {
      if (!arr.length) {
        lista.innerHTML = '<div style="color:#8a94a8;">Nenhum arquivo foi enviado para este pedido (ou os 2 dias já expiraram).</div>';
        return;
      }
      var h = '';
      arr.forEach(function (a, idx) {
        var mb = ((a.tamanho || 0) / 1048576).toFixed(1).replace('.', ',');
        h += '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid rgba(15,30,61,.08);">' +
          '<span style="color:#0f1e3d;font-weight:700;word-break:break-all;">' + escapar(a.nome) + ' <small style="color:#8a94a8;font-weight:600;">(' + mb + ' MB)</small></span>' +
          '<button type="button" onclick="baixarArquivoPedido(' + id + ',' + a.id + ',' + idx + ')" style="flex-shrink:0;padding:8px 12px;border:none;border-radius:8px;background:#f26522;color:#fff;font-weight:700;font-size:12px;cursor:pointer;">📥 Baixar</button>' +
          '</div>';
      });
      window.__arqPedido = arr;
      lista.innerHTML = h;
    })
    .catch(function (e) {
      lista.innerHTML = '<div style="color:#c0392b;">Não foi possível carregar: ' + escapar(e.message) + '</div>';
    });
}

function baixarArquivoPedido(id, arqId, idx) {
  var nome = 'arquivo.3mf';
  var arr = window.__arqPedido || [];
  if (idx !== undefined && arr[idx] && arr[idx].nome) nome = arr[idx].nome;
  fetch(API_URL + '/orcamentos/' + id + '/arquivos/' + arqId, { headers: { 'Authorization': 'Bearer ' + token } })
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      var cd = r.headers.get('Content-Disposition') || '';
      var m = /filename="([^"]+)"/.exec(cd);
      if (m && m[1]) nome = m[1];
      return r.blob();
    })
    .then(function (b) {
      var u = URL.createObjectURL(b);
      var a = document.createElement('a');
      a.href = u;
      a.download = nome;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 2000);
    })
    .catch(function (e) { alert('Não foi possível baixar: ' + e.message); });
}

/* ===== 17. EXPOSIÇÃO GLOBAL ===== */
try {
  window.abrirRecibo = abrirRecibo;
  window.fecharRecibo = fecharRecibo;
  window.orcamentos = orcamentos;
  window.lojaPedidos = lojaPedidos;
  window.mudarAba = mudarAba;
  window.carregarPedidos = carregarPedidos;
  window.renderizarStats = renderizarStats;
  window.renderizar = renderizar;
  window.aplicarFiltros = aplicarFiltros;
  window.filtrarPedidos = filtrarPedidos;
  window.servicoTipo = servicoTipo;
  window.mostrarBalcao = mostrarBalcao;
  window.montarMensagemStatus = montarMensagemStatus;
  window.traduzirStatus = traduzirStatus;
  window.fmtMoeda = fmtMoeda;
  window.escapar = escapar;
  window.opcoesTodas = opcoesTodas;
  window.classePrazo = classePrazo;
  window.getListaAtiva = getListaAtiva;
  window.ehEncerrado = ehEncerrado;
  window.ehAtivo = ehAtivo;
  window.setFiltroVisao = setFiltroVisao;
  window.celulaCliente = celulaCliente;
  window.abrirFotoGrande = abrirFotoGrande;
  window.carregarFotosClientes = carregarFotosClientes;
} catch (e) {}

/* =====================================================================
   BALCÃO DE STATUS DA ENCOMENDA (padrão visual da Modelagem)
   ===================================================================== */
(function () {

function statusDoContexto() {
  if (tipoAtivo === 'loja') {
    return [
      { id: 'Aguardando pagamento (Pix)',      label: 'Aguardando (Pix)',        classe: 'status-aguardando' },
      { id: 'Aguardando pagamento (Cartão)',   label: 'Aguardando (Cartão)',     classe: 'status-aguardando' },
      { id: 'Pagamento em verificação (Pix)',  label: 'Pix em verificação',      classe: 'status-verificacao' },
      { id: 'Pix aguardando compensação',      label: 'Pix aguardando comp.',    classe: 'status-verificacao' },
      { id: 'Pix não identificado',            label: 'Pix não identificado',    classe: 'status-recusado' },
      { id: 'pago',                            label: 'Pago no Pix',             classe: 'status-pago' },
      { id: 'Pago (Cartão)',                   label: 'Pago no cartão',          classe: 'status-pagocartao' },
            { id: 'producao-itens',                  label: 'Produção sob demanda',    classe: 'status-producao' },
      { id: 'gerando nota',                    label: 'Gerando nota',            classe: 'status-embalagem' },
      { id: 'embalagem',                       label: 'Em embalagem',            classe: 'status-embalagem' },
      { id: 'saiu',                            label: 'Saiu para entrega',       classe: 'status-saiu' },
      { id: 'entregue',                        label: 'Entregue',                classe: 'status-entregue' },
      { id: 'cancelado',                       label: 'Cancelado',               classe: 'status-cancelado' }
    ];
  }

  if (tipoAtivo === 'consultoria') {
    return [
      { id: 'novo',                  label: 'Novo',                  classe: 'status-novo' },
      { id: 'em-analise',            label: 'Em análise',            classe: 'status-em-analise' },
      { id: 'aguardando-pagamento',  label: 'Aguardando pagamento',  classe: 'status-aguardando' },
      { id: 'consultoria-paga',      label: 'Consultoria paga',      classe: 'status-pago' },
      { id: 'agendado',              label: 'Agendamento realizado', classe: 'status-em-analise' },
      { id: 'em-atendimento',        label: 'Em atendimento',        classe: 'status-producao' },
      { id: 'consultoria-finalizada', label: 'Consultoria finalizada', classe: 'status-entregue' },
      { id: 'sem-resposta',          label: 'Sem resposta',          classe: 'status-semresposta' },
      { id: 'cancelado',             label: 'Cancelado',             classe: 'status-cancelado' }
    ];
  }

  if (tipoAtivo === 'assistencia') {
    return [
      { id: 'novo',            label: 'Novo',                    classe: 'status-novo' },
      { id: 'em-analise',      label: 'Em análise',              classe: 'status-em-analise' },
      { id: 'agendado',        label: 'Agendamento realizado',   classe: 'status-em-analise' },
      { id: 'a-caminho',       label: 'A caminho do atendimento', classe: 'status-producao' },
      { id: 'aguardando-peca', label: 'Aguardando peça',         classe: 'status-aguardando' },
      { id: 'finalizado',      label: 'Finalizado',              classe: 'status-entregue' },
      { id: 'sem-resposta',    label: 'Sem resposta',            classe: 'status-semresposta' },
      { id: 'cancelado',       label: 'Cancelado',               classe: 'status-cancelado' }
    ];
  }

  return [
    { id: 'novo',         label: 'Novo',         classe: 'status-novo' },
    { id: 'em-analise',   label: 'Em análise',   classe: 'status-em-analise' },
    { id: 'orcamento',    label: 'Em orçamento', classe: 'status-orcamento' },
    { id: 'aprovado',     label: 'Aprovado',     classe: 'status-aprovado' },
    { id: 'producao',     label: 'Em produção',  classe: 'status-producao' },
    { id: 'pronto',       label: 'Pronto',       classe: 'status-pronto' },
    { id: 'entregue',     label: 'Entregue',     classe: 'status-entregue' },
    { id: 'sem-resposta', label: 'Sem resposta', classe: 'status-semresposta' },
    { id: 'cancelado',    label: 'Cancelado',    classe: 'status-cancelado' }
  ];
}

var encAtual = null;
var encAcao = null;

function info(id) {
  var lista = statusDoContexto();
  for (var i = 0; i < lista.length; i++) {
    if (lista[i].id === id) return lista[i];
  }
  return { id: id, label: id, classe: 'status-novo' };
}

function atualizarProducaoEnc() {
  var inp = document.getElementById('encQtdProducao');
  var prev = document.getElementById('encProdPreview');
  var ta = document.getElementById('encMensagem');
  if (!inp) return;
  var total = (window.__encProd && window.__encProd.total) || 0;
  var n = parseInt(inp.value, 10);
  if (isNaN(n) || n < 1) {
    if (prev) prev.innerHTML = '<span style="color:#c0392b;font-weight:700;">Digite a quantidade de peças que vão para a produção.</span>';
    if (ta) ta.value = '';
    return;
  }
  if (total > 0 && n > total) { n = total; inp.value = total; }
  var sep = Math.max(0, total - n);
  if (prev) {
    prev.innerHTML = (sep > 0 ? '✅ <strong>' + sep + ' peça(s) já separada(s)</strong>, prontas para envio.<br>' : '')
      + '🖨️ <strong>' + n + ' peça(s)</strong> entrando em produção sob demanda.';
  }
  if (ta && window.montarMensagemStatus && window.__encProd) {
    ta.value = window.montarMensagemStatus(
      window.__encProd.nome, window.__encProd.ref, 'producao-itens',
      { qtdProducao: n, separadas: sep }
    );
  }
}
window.atualizarProducaoEnc = atualizarProducaoEnc;

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

var _aplicarOriginal = window.aplicarFiltros;
if (typeof _aplicarOriginal === 'function') {
  window.aplicarFiltros = function () {
    var r = _aplicarOriginal.apply(this, arguments);
    trocarSelectPorBotao();
    return r;
  };
}

function trocarSelectPorBotao() {
  var selects = document.querySelectorAll('.status-select');
  for (var i = 0; i < selects.length; i++) {
    var sel = selects[i];
    if (sel.dataset.trocado === '1') continue;
    sel.dataset.trocado = '1';
    sel.style.display = 'none';
    var m = (sel.getAttribute('onchange') || '').match(/mudarStatus\((\d+)/);
    if (!m) continue;
    var id = m[1];
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mod-btn st';
    btn.textContent = 'Status';
    btn.setAttribute('data-enc-status', id);
    btn.addEventListener('click', function () {
      abrirBalcaoEncomenda(this.getAttribute('data-enc-status'));
    });
    sel.parentNode.appendChild(btn);
  }
}

function buscarPedido(id) {
  var lista = window.getListaAtiva ? window.getListaAtiva() : [];
  for (var i = 0; i < lista.length; i++) {
    if (String(lista[i].id) === String(id)) return lista[i];
  }
  return null;
}

function abrirBalcaoEncomenda(id) {
  var p = buscarPedido(id);
  if (!p) return;

  encAtual = p;
  encAcao = null;

  var overlay = document.getElementById('encStatusOverlay');
  var corpo = document.getElementById('encStatusCorpo');
  var titulo = document.getElementById('encStatusTitulo');

  if (!overlay || !corpo) {
    if (window.mostrarBalcao) window.mostrarBalcao(p.nome_cliente, p.pedido_id || ('#' + p.id), p.whatsapp || p.email, p.status || 'novo');
    return;
  }

  if (titulo) {
    titulo.textContent = 'Status — ' + (p.pedido_id || ('#' + p.id)) + ' · ' + (p.nome_cliente || '');
  }

  var st = info(p.status || 'novo');
  var html = '';

  html += '<div class="m3d-transf-bloco">';
  html += '<div class="m3d-transf-linha"><strong>Status atual</strong><span>' +
    '<span class="status-pill ' + st.classe + '">' + esc(st.label) + '</span></span></div>';
  html += '</div>';

  html += '<div class="m3d-transf-bloco"><h4>Alterar para</h4><div class="mod-status-grid">';
  var listaStatus = statusDoContexto();
  for (var i = 0; i < listaStatus.length; i++) {
    var s = listaStatus[i];
    html += '<button type="button" class="mod-status-opt' +
      (s.id === (p.status || 'novo') ? ' atual' : '') +
      '" data-enc-set="' + s.id + '">' +
      '<span class="status-pill ' + s.classe + '">' + esc(s.label) + '</span>' +
      '</button>';
  }
  html += '</div></div>';

  html += '<div id="encDinamico"></div>';

  corpo.innerHTML = html;
  overlay.classList.add('aberto');
  overlay.style.display = 'flex';
  overlay.style.opacity = '1';
  overlay.style.visibility = 'visible';
  overlay.style.pointerEvents = 'auto';
  overlay.style.zIndex = '9999';

  var opts = corpo.querySelectorAll('[data-enc-set]');
  for (var j = 0; j < opts.length; j++) {
    opts[j].addEventListener('click', function () {
      selecionarStatusEncomenda(this.getAttribute('data-enc-set'));
    });
  }
}

function selecionarStatusEncomenda(statusId) {
  if (!encAtual) return;
  encAcao = statusId;

  var box = document.getElementById('encDinamico');
  if (!box) return;

  var opts = document.querySelectorAll('[data-enc-set]');
  for (var i = 0; i < opts.length; i++) {
    opts[i].classList.toggle('sel', opts[i].getAttribute('data-enc-set') === statusId);
  }

  var p = encAtual;
  var msg = window.montarMensagemStatus
    ? window.montarMensagemStatus(p.nome_cliente, p.pedido_id || ('#' + p.id), statusId)
    : '';

  var html = '';

  if (statusId === 'agendado') {
    var dataAtual = p.data_agendamento ? String(p.data_agendamento).slice(0, 10) : '';
    var horaAtual = p.hora_agendamento ? String(p.hora_agendamento).slice(0, 5) : '';
    html += '<div class="enc-agendamento" style="margin:14px 0;padding:14px;background:#f0f6ff;border:2px solid #1f6feb;border-radius:12px;">';
    html += '<div style="font-size:12px;font-weight:800;color:#0f1e3d;text-transform:uppercase;letter-spacing:1px;margin-bottom:10px;">📅 Data e hora do agendamento</div>';
    html += '<div style="display:flex;gap:10px;">';
    html += '<div style="flex:1;"><label style="display:block;font-size:11px;color:#5a6472;margin-bottom:4px;">Data</label>';
    html += '<input type="date" id="encDataAg" value="' + dataAtual + '" style="width:100%;padding:9px;border:1px solid #cfd6e4;border-radius:8px;font-size:14px;box-sizing:border-box;">';
    html += '</div>';
    html += '<div style="flex:1;"><label style="display:block;font-size:11px;color:#5a6472;margin-bottom:4px;">Hora</label>';
    html += '<input type="time" id="encHoraAg" value="' + horaAtual + '" style="width:100%;padding:9px;border:1px solid #cfd6e4;border-radius:8px;font-size:14px;box-sizing:border-box;">';
    html += '</div>';
    html += '</div></div>';
  }

  /* ---- PRODUÇÃO SOB DEMANDA: contador de peças ---- */
  if (statusId === 'producao-itens') {
    var _calc = pecasSobDemanda(p);
    var _totPecas = _calc.total || 0;
    var _sug = _calc.sobDemanda > 0 ? _calc.sobDemanda : '';
    window.__encProd = {
      nome: p.nome_cliente,
      ref: p.pedido_id || ('#' + p.id),
      total: _totPecas
    };
    html += '<div style="margin:14px 0;padding:16px;background:#fff8f4;border:2px solid #f26522;border-radius:12px;">';
    html +=   '<div style="font-size:12px;font-weight:800;color:#0f1e3d;text-transform:uppercase;letter-spacing:1px;margin-bottom:10px;">🖨️ Quantas peças vão para produção?</div>';
    html +=   '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">';
    html +=     '<input type="number" id="encQtdProducao" min="1" max="' + _totPecas + '" step="1" value="' + _sug + '" oninput="atualizarProducaoEnc()" '
      + 'style="width:100px;padding:10px;border:2px solid #f26522;border-radius:8px;font-size:17px;font-weight:800;color:#0f1e3d;text-align:center;box-sizing:border-box;font-family:inherit;">';
    html +=     '<span style="font-size:13px;color:#5a6472;">de <strong>' + _totPecas + '</strong> peça(s) no pedido</span>';
    html +=   '</div>';
    html +=   '<div id="encProdPreview" style="font-size:13px;color:#5a6472;line-height:1.7;"></div>';
    html += '</div>';
  }

  if (msg) {
    html += '<div class="mod-msg-box">';
    html += '<div class="mod-msg-head">';
    html += '<span class="mod-msg-titulo">Mensagem para o cliente</span>';
    html += '<button type="button" class="mod-msg-copiar" id="encCopiar">📋 Copiar</button>';
    html += '</div>';
    html += '<textarea id="encMensagem" readonly rows="10">' + esc(msg) + '</textarea>';
    html += '</div>';
  }

  html += '<div class="mod-status-acoes">';
  html += '<button type="button" class="mod-btn-cancel" id="encCancelar">Cancelar</button>';
  html += '<button type="button" class="mod-btn-aplicar" id="encAplicar">' +
    'Confirmar "' + esc(info(statusId).label) + '"</button>';
  html += '</div>';

  box.innerHTML = html;

    if (statusId === 'producao-itens') atualizarProducaoEnc();

  var copiar = document.getElementById('encCopiar');
  if (copiar) copiar.addEventListener('click', function () {
    var ta = document.getElementById('encMensagem');
    if (!ta) return;
    ta.removeAttribute('readonly');
    ta.select();
    ta.setSelectionRange(0, 99999);
    try { document.execCommand('copy'); } catch (e) {}
    ta.setAttribute('readonly', 'readonly');
  });

  var cancelar = document.getElementById('encCancelar');
  if (cancelar) cancelar.addEventListener('click', function () {
    var d = document.getElementById('encDinamico');
    if (d) d.innerHTML = '';
    encAcao = null;
    var ops = document.querySelectorAll('[data-enc-set]');
    for (var k = 0; k < ops.length; k++) ops[k].classList.remove('sel');
  });

  var aplicar = document.getElementById('encAplicar');
  if (aplicar) aplicar.addEventListener('click', function () {
    if (!encAtual || !encAcao) return;
    var idAtual = encAtual.id;
    var acao = encAcao;
    var dadosAg = null;
    if (acao === 'producao-itens') {
      var elQ = document.getElementById('encQtdProducao');
      var nQ = elQ ? parseInt(elQ.value, 10) : 0;
      if (!nQ || nQ < 1) {
        alert('Informe quantas peças vão para produção sob demanda.');
        if (elQ) elQ.focus();
        return;
      }
      dadosAg = {
        qtd_producao: nQ,
        separadas: Math.max(0, ((window.__encProd && window.__encProd.total) || 0) - nQ)
      };
    }

    if (acao === 'agendado') {
      var elData = document.getElementById('encDataAg');
      var elHora = document.getElementById('encHoraAg');
      if (!elData || !elData.value) {
        alert('Informe a data do agendamento.');
        return;
      }
      if (!elHora || !elHora.value) {
        alert('Informe a hora do agendamento.');
        return;
      }
      dadosAg = {
        data_agendamento: elData.value,
        hora_agendamento: elHora.value
      };
    }

    fecharBalcaoEncomenda();
    if (typeof window.mudarStatus === 'function') {
      window.mudarStatus(idAtual, acao, dadosAg);
    }
  });
}

function fecharBalcaoEncomenda() {
  var o = document.getElementById('encStatusOverlay');
  if (!o) return;
  o.classList.remove('aberto');
  o.style.display = 'none';
}

window.encFecharStatus = fecharBalcaoEncomenda;

document.addEventListener('click', function () {
  setTimeout(trocarSelectPorBotao, 120);
});

})();

/* ============================================================
   PIX — 3 AÇÕES DO ADMIN (verde / amarelo / vermelho)
   ============================================================ */
function ehPixPendente(status) {
  var s = String(status || '').toLowerCase();
  return s.indexOf('verifica') !== -1
      || s.indexOf('aguardando compensa') !== -1
      || s.indexOf('não identificado') !== -1
      || s.indexOf('nao identificado') !== -1
      || s === 'em_verificacao';
}

function acaoPix(codigo, acao, btn) {
  if (!codigo) return;

  var rotulo = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = '...'; }

  fetch(API_URL + '/loja/pedidos/' + encodeURIComponent(codigo) + '/' + acao, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + token
    },
    body: JSON.stringify({})
  })
  .then(function(res) {
    if (res.status === 401) { sair(); throw new Error('Sessão expirada'); }
    if (!res.ok) return res.json().then(function(d) {
      throw new Error((d && (d.erro || d.error)) || ('HTTP ' + res.status));
    });
    return res.json();
  })
  .then(function(dados) {
    var p = dados.pedido || {};
    var local = lojaPedidos.filter(function(x) {
      return String(x.pedido_id) === String(codigo) || String(x.id) === String(codigo);
    })[0];

    if (local && p.status) local.status = p.status;

    var pill = document.getElementById('pill-' + (local ? local.id : ''));
    if (pill) {
      if (acao === 'confirmar') {
        pill.className = 'status-pill status-pago';
        pill.textContent = '💰 Pago no Pix';
      } else if (acao === 'aguardar') {
        pill.className = 'status-pill status-verificacao';
        pill.textContent = '⏳ Aguardando compensação';
      } else if (acao === 'recusar') {
        pill.className = 'status-pill status-recusado';
        pill.textContent = '⚠️ Pix não identificado';
      }
    }

    var tr = btn ? btn.closest('tr') : null;
    if (tr) {
      tr.querySelectorAll('.pix-acao-btn').forEach(function(b) { b.remove(); });
    }

    renderizar();

    if (local && window.mostrarBalcao) {
      var stMap = { confirmar: 'pago', aguardar: 'Pix aguardando compensação', recusar: 'Pix não identificado' };
      mostrarBalcao(local.nome_cliente, local.pedido_id || ('#' + local.id), local.whatsapp || local.email, stMap[acao] || '');
    }
  })
  .catch(function(e) {
    if (btn) { btn.disabled = false; btn.textContent = rotulo; }
    alert('Não foi possível agora: ' + ((e && e.message) || 'erro'));
    console.error('acaoPix:', e);
  });
}

/* Injeta os 3 botões nas linhas com Pix pendente */
(function() {

  function injetarBotoesPix() {
    if (tipoAtivo !== 'loja') return;

    document.querySelectorAll('#tabelaBody tr').forEach(function(tr) {
      if (tr.querySelector('.pix-acao-btn')) return;

      var sel = tr.querySelector('select.status-select');
      if (!sel) return;

      var match = String(sel.getAttribute('onchange') || '').match(/mudarStatus\((\d+)/);
      if (!match) return;

      var id = match[1];
      var p = lojaPedidos.filter(function(x) { return String(x.id) === String(id); })[0];
      if (!p || !ehPixPendente(p.status)) return;

      var codigo = p.pedido_id || p.id;
      var td = sel.closest('td');
      if (!td) return;

      var box = document.createElement('div');
      box.className = 'pix-acoes';

      function criarBtn(classe, texto, acao) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'pix-acao-btn ' + classe;
        b.textContent = texto;
        b.onclick = function() { acaoPix(codigo, acao, b); };
        return b;
      }

      box.appendChild(criarBtn('pix-confirmar', '✅ Confirmar Pix', 'confirmar'));
      box.appendChild(criarBtn('pix-aguardar', '⏳ Ainda não caiu', 'aguardar'));
      box.appendChild(criarBtn('pix-recusar', '❌ Não identifiquei', 'recusar'));

      td.appendChild(box);
    });
  }

  var _renderOriginal = window.renderizar;
  if (typeof _renderOriginal === 'function') {
    window.renderizar = function() {
      var r = _renderOriginal.apply(this, arguments);
      setTimeout(injetarBotoesPix, 60);
      return r;
    };
  }

  var _aplicarOriginal2 = window.aplicarFiltros;
  if (typeof _aplicarOriginal2 === 'function') {
    window.aplicarFiltros = function() {
      var r = _aplicarOriginal2.apply(this, arguments);
      setTimeout(injetarBotoesPix, 60);
      return r;
    };
  }

  window.acaoPix = acaoPix;
  window.addEventListener('load', function() { setTimeout(injetarBotoesPix, 300); });

})();