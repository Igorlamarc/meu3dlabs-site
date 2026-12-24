const API = 'https://meu3dlabs-backend.onrender.com/api';
const CATEGORIAS = ['chaveiros','religiosos','decoracao','miniaturas','colecionaveis','articulados','sensoriais','utilitarios','outros'];
const MATERIAIS = ['PLA','PETG','TPU','ABS'];
const SLUG_MAX = 70;
const ACEITA_ARQUIVO = 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm,video/x-m4v';
var CHAVES_TOKEN = ['m3d_admin_token', 'm3d_token'];
function lerTokenGlobal(){
  var i, t = '';
  for (i = 0; i < CHAVES_TOKEN.length; i++){
    try{ t = sessionStorage.getItem(CHAVES_TOKEN[i]) || ''; }catch(e){ t = ''; }
    if (t) return t;
  }
  for (i = 0; i < CHAVES_TOKEN.length; i++){
    try{ t = localStorage.getItem(CHAVES_TOKEN[i]) || ''; }catch(e){ t = ''; }
    if (t) return t;
  }
  return '';
}
function guardarTokenGlobal(t){
  CHAVES_TOKEN.forEach(function(k){
    /* Só sessionStorage: o token não sobrevive a fechar o navegador. */
    try{ sessionStorage.setItem(k, t); }catch(e){}
    /* Remove a cópia antiga gravada no localStorage. */
    try{ localStorage.removeItem(k); }catch(e){}
  });
}
function limparTokenGlobal(){
  var chaves = CHAVES_TOKEN.concat(['m3d_img_chave']);
  chaves.forEach(function(k){
    try{ localStorage.removeItem(k); }catch(e){}
    try{ sessionStorage.removeItem(k); }catch(e){}
  });
}
let token = lerTokenGlobal();
let produtos = [];
let editandoId = null;
let imagensTemp = [];
let mesclando = false;
let modoLote = false;
let selecionados = [];
let filtroCategoria = '';
let filtroRapido = '';
let buscaTimer = null;
let slugEditadoManual = false;

/* ===== VÍNCULO FOTO ↔ COR =====
   A API não tem campo "variacoes" (confirmado: 21 campos, sem ele).
   O vínculo é gravado no fim do campo "descricao", após um "|", com a marca M3DVAR.
   produto.html e vitrine já fazem descricao.split('|')[0], então nada aparece no site.
   Guardamos ÍNDICES das imagens (não URLs): curto e sempre consistente com imagens[].
   ================================================================= */
var MARCA_VAR = 'M3DVAR:';
var MARCA_REL = 'M3DREL:';
var MARCA_COR = 'M3DCOR:';   /* nomes → hex das cores personalizadas */

function lerCoresDaDescricao(desc){
  var s = String(desc || '');
  var i = s.indexOf(MARCA_COR);
  if(i === -1) return {};
  try{
    var bruto = s.slice(i + MARCA_COR.length).split('|')[0].trim();
    var obj = JSON.parse(decodeURIComponent(bruto));
    return (obj && typeof obj === 'object') ? obj : {};
  }catch(e){ return {}; }
}
let variacoesTemp = {};   /* cor → [urls limpas] (a primeira é a principal) */
let relacoesTemp = [];    /* slugs de peças relacionadas (cross-sell do carrinho) */
let corPendente = null;

function urlLimpa(u){ return String(u || '').split('#')[0]; }
function descricaoLimpa(d){ return String(d || '').split('|')[0].trim(); }

function lerVariacoesDaDescricao(desc){
  var s = String(desc || '');
  var i = s.indexOf(MARCA_VAR);
  if(i === -1) return null;
  try{
    /* corta no próximo | para não engolir M3DREL / M3DCOR */
    var bruto = s.slice(i + MARCA_VAR.length).split('|')[0].trim();
    return JSON.parse(decodeURIComponent(bruto));
  }catch(e){ return null; }
}

/* ===== PEÇAS RELACIONADAS =====
   Gravadas no fim da descrição como lista de slugs:
   "texto|M3DREL:harry-potter,rony-weasley"
   O carrinho lê dos dois lados (direto + reverso), então basta
   cadastrar a relação em um produto só. */
function lerRelacoesDaDescricao(desc){
  var s = String(desc || '');
  var i = s.indexOf(MARCA_REL);
  if(i === -1) return [];
  var bruto = s.slice(i + MARCA_REL.length).split('|')[0].trim();
  if(!bruto) return [];
  return bruto.split(',').map(function(x){ return x.trim(); }).filter(Boolean);
}


function corDaFoto(u){
  var alvo = urlLimpa(u);
  var achou = '';
  Object.keys(variacoesTemp).forEach(function(c){
    if(!achou && (variacoesTemp[c] || []).indexOf(alvo) > -1) achou = c;
  });
  return achou;
}

/* ============================================================
   UTILITÁRIOS
   ============================================================ */
function gerarSlug(t){
  return String(t || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX)
    .replace(/-+$/g, '')
    .replace(/^-+/g, '') || '';
}

async function api(path, opts, body){
  const conf = { method: opts || 'GET', headers: {} };
  if(token) conf.headers['Authorization'] = 'Bearer ' + token;
  if(body !== undefined){
    conf.headers['Content-Type'] = 'application/json';
    conf.body = JSON.stringify(body);
  }
  const r = await fetch(API + path, conf);
  const t = await r.json().catch(() => ({}));
  if(!r.ok) throw new Error(t.error || 'Erro na requisição');
  return t;
}

function mostrarToast(msg, tipo){
  const t = document.getElementById('toast');
  t.className = '';
  t.textContent = msg;
  if(tipo) t.classList.add(tipo);
  t.classList.add('show');
  clearTimeout(t._t);
  t._t = setTimeout(function(){ t.classList.remove('show'); }, 3200);
}

function esc(s){
  return String(s == null ? '' : s).replace(/[&<>"]/g, c => (
    {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]
  ));
}

function fmt(n){
  n = parseFloat(n) || 0;
  return n.toFixed(2).replace('.', ',');
}

/* ============================================================
   MÍDIA: imagem ou vídeo
   ============================================================ */
function urlEhVideo(u){
  return /\.(webm|mp4|mov|m4v)(\?|#|$)/i.test(urlLimpa(u));
}

function previewMidia(u){
  var src = urlLimpa(u);
  if(urlEhVideo(src)){
    return '<video src="' + esc(src) + '" muted loop playsinline autoplay preload="metadata" style="width:100%;height:100%;object-fit:cover;display:block;"></video>';
  }
  return '<img src="' + esc(src) + '" alt="">';
}

/* ============================================================
   MODO NOTURNO
   ============================================================ */
function alternarNoturno(){
  document.body.classList.toggle('dark');
  const ativo = document.body.classList.contains('dark');
  localStorage.setItem('m3d_adminloja_noturno', ativo ? '1' : '0');
  document.getElementById('btnNoturno').textContent = ativo ? '☀️ Claro' : '🌙 Noturno';
}

if(localStorage.getItem('m3d_adminloja_noturno') === '1'){
  document.addEventListener('DOMContentLoaded', function(){
    document.body.classList.add('dark');
    const b = document.getElementById('btnNoturno');
    if(b) b.textContent = '☀️ Claro';
  });
}

/* ============================================================
   LOGIN
   ============================================================ */
function fazerLogin(){
  const senha = document.getElementById('senha').value.trim();
  if(!senha) return;
  const btn = document.getElementById('btnLogin');
  btn.disabled = true; btn.textContent = 'Entrando...';

  fetch(API + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ senha })
  })
  .then(r => r.json().then(t => ({ ok: r.ok, t })))
  .then(({ok, t}) => {
    if(t && t.requiresTotp){
      location.href = 'login.html';
      return;
    }
    if(!ok || !t.token){
      document.getElementById('loginErr').style.display = 'block';
      btn.disabled = false; btn.textContent = 'Entrar';
      return;
    }
    token = t.token;
    guardarTokenGlobal(token);
    entrar();
  })
  .catch(() => {
    document.getElementById('loginErr').textContent = 'Erro de conexão com o servidor';
    document.getElementById('loginErr').style.display = 'block';
    btn.disabled = false; btn.textContent = 'Entrar';
  });
}

function sair(){
  token = '';
  limparTokenGlobal();
  document.getElementById('senha').value = '';
  document.getElementById('loginErr').style.display = 'none';
  document.getElementById('painel').classList.add('hidden');
  document.getElementById('telaLogin').classList.remove('hidden');
}

function entrar(){
  document.getElementById('telaLogin').classList.add('hidden');
  document.getElementById('painel').classList.remove('hidden');
  carregar();
  setTimeout(injetarBotoesFerramentas, 400);
}

/* ============================================================
   CARREGAMENTO
   ============================================================ */
async function carregar(){
  const g = document.getElementById('grade');
  g.innerHTML = '<div class="carregando">Carregando produtos...</div>';
  try{
    const t = await api('/loja/produtos/admin');
    produtos = t.produtos || [];
    render();
  }catch(e){
    if(String(e.message).indexOf('Não autorizado') !== -1){
      sair();
      document.getElementById('loginErr').textContent = 'Sessão expirada. Entre novamente.';
      document.getElementById('loginErr').style.display = 'block';
    }else{
      g.innerHTML = '<div class="carregando">Erro ao carregar: ' + esc(e.message) + '</div>';
    }
  }
}

/* ============================================================
   RESUMO / FILTRO
   ============================================================ */
function badgeEstoque(q){
  q = parseInt(q) || 0;
  if(q <= 0) return '<span class="badge zero">Sem estoque</span>';
  if(q <= 3) return '<span class="badge ult">Últimas ' + q + ' un.</span>';
  return '<span class="badge ok">Em estoque (' + q + ')</span>';
}

function badgeFicha(p){
  var tem = 0;
  if((parseFloat(p.altura) || 0) > 0) tem++;
  if((parseFloat(p.largura) || 0) > 0) tem++;
  if((parseFloat(p.profundidade) || 0) > 0) tem++;
  if((parseFloat(p.peso) || 0) > 0) tem++;
  if(tem === 4){
    return ' <span class="badge ficha-ok" title="Ficha técnica completa">📐 Completa</span>';
  }
  if(tem === 0){
    return ' <span class="badge ficha-zero" title="Sem dimensões cadastradas">📐 Sem ficha</span>';
  }
  return ' <span class="badge ficha-parcial" title="Ficha incompleta">📐 ' + tem + '/4</span>';
}

function renderResumo(){
  const r = document.getElementById('resumo');
  const total = produtos.length;
  const ativos = produtos.filter(p => p.ativo).length;
  const inativos = total - ativos;
  const semEstoque = produtos.filter(p => !(parseInt(p.estoque) > 0)).length;
  const promos = produtos.filter(p => p.promo && parseFloat(p.precoPromo) > 0).length;

  let html = '';
  html += '<div class="resumo-item' + (filtroRapido === '' ? ' ativo' : '') + '" onclick="setFiltroRapido(\'\')"><span class="num">' + total + '</span><span class="rot">total</span></div>';
  html += '<div class="resumo-item' + (filtroRapido === 'ativos' ? ' ativo' : '') + '" onclick="setFiltroRapido(\'ativos\')"><span class="num num-verde">' + ativos + '</span><span class="rot">ativos</span></div>';
  if(inativos) html += '<div class="resumo-item' + (filtroRapido === 'inativos' ? ' ativo' : '') + '" onclick="setFiltroRapido(\'inativos\')"><span class="num num-laranja">' + inativos + '</span><span class="rot">inativos</span></div>';
  if(semEstoque) html += '<div class="resumo-item' + (filtroRapido === 'semEstoque' ? ' ativo' : '') + '" onclick="setFiltroRapido(\'semEstoque\')"><span class="num num-vermelho">' + semEstoque + '</span><span class="rot">sem estoque</span></div>';
  if(promos) html += '<div class="resumo-item' + (filtroRapido === 'promo' ? ' ativo' : '') + '" onclick="setFiltroRapido(\'promo\')"><span class="num num-vermelho">🏷️ ' + promos + '</span><span class="rot">em promoção</span></div>';

    const semFicha = produtos.filter(p => {
    var t = 0;
    if((parseFloat(p.altura) || 0) > 0) t++;
    if((parseFloat(p.largura) || 0) > 0) t++;
    if((parseFloat(p.profundidade) || 0) > 0) t++;
    if((parseFloat(p.peso) || 0) > 0) t++;
    return t < 4;
  }).length;
  if(semFicha) html += '<div class="resumo-item' + (filtroRapido === 'semFicha' ? ' ativo' : '') + '" onclick="setFiltroRapido(\'semFicha\')"><span class="num num-laranja">📐 ' + semFicha + '</span><span class="rot">ficha incompleta</span></div>';

  r.innerHTML = html;
}

function setFiltroRapido(f){
  filtroRapido = (filtroRapido === f) ? '' : f;
  renderResumo();
  renderGrade();
}

function renderFiltroCat(){
  const f = document.getElementById('filtroCat');
  let html = '<button class="' + (filtroCategoria === '' ? 'ativo' : '') + '" onclick="filtrarCat(\'\')">Todas</button>';
  CATEGORIAS.forEach(c => {
    const qtd = produtos.filter(p => p.categoria === c).length;
    if(qtd) html += '<button class="' + (filtroCategoria === c ? 'ativo' : '') + '" onclick="filtrarCat(\'' + c + '\')">' + c.charAt(0).toUpperCase() + c.slice(1) + ' (' + qtd + ')</button>';
  });
  f.innerHTML = html;
}

function filtrarCat(cat){
  filtroCategoria = cat;
  renderFiltroCat();
  renderGrade();
}

function render(){
  renderResumo();
  renderFiltroCat();
  renderGrade();
}

/* ============================================================
   BUSCA
   ============================================================ */
function buscaComDebounce(){
  clearTimeout(buscaTimer);
  buscaTimer = setTimeout(renderGrade, 220);
}

/* ============================================================
   GRADE
   ============================================================ */
function renderGrade(){
  const g = document.getElementById('grade');
  const termo = (document.getElementById('buscaInput') ? document.getElementById('buscaInput').value : '').toLowerCase().trim();
  const ordem = document.getElementById('ordemSelect') ? document.getElementById('ordemSelect').value : 'padrao';

  let lista = produtos.slice();

  if(filtroCategoria) lista = lista.filter(p => p.categoria === filtroCategoria);
  if(filtroRapido === 'ativos') lista = lista.filter(p => p.ativo);
  if(filtroRapido === 'inativos') lista = lista.filter(p => !p.ativo);
  if(filtroRapido === 'semEstoque') lista = lista.filter(p => !(parseInt(p.estoque) > 0));
  if(filtroRapido === 'promo') lista = lista.filter(p => p.promo && parseFloat(p.precoPromo) > 0);
    if(filtroRapido === 'semFicha'){
    lista = lista.filter(p => {
      var t = 0;
      if((parseFloat(p.altura) || 0) > 0) t++;
      if((parseFloat(p.largura) || 0) > 0) t++;
      if((parseFloat(p.profundidade) || 0) > 0) t++;
      if((parseFloat(p.peso) || 0) > 0) t++;
      return t < 4;
    });
  }

  if(termo){
    lista = lista.filter(p =>
      (p.nome||'').toLowerCase().indexOf(termo) !== -1 ||
      (p.categoria||'').toLowerCase().indexOf(termo) !== -1
    );
  }

  document.getElementById('vazio').classList.toggle('hidden', lista.length > 0);
  g.innerHTML = '';
  if(!lista.length){
    if(produtos.length){
      g.innerHTML = '<div class="carregando" style="grid-column:1/-1;">Nenhum produto encontrado para "' + esc(termo) + '".</div>';
    }
    return;
  }

  lista.sort((a, b) => {
    if(ordem === 'nome') return (a.nome||'').localeCompare(b.nome||'');
    if(ordem === 'preco-asc') return (parseFloat(a.preco)||0) - (parseFloat(b.preco)||0);
    if(ordem === 'preco-desc') return (parseFloat(b.preco)||0) - (parseFloat(a.preco)||0);
    if(ordem === 'estoque-asc') return (parseInt(a.estoque)||0) - (parseInt(b.estoque)||0);
    if(ordem === 'recentes') return String(b.id||'').localeCompare(String(a.id||''));
    if(a.destaque && !b.destaque) return -1;
    if(!a.destaque && b.destaque) return 1;
    return (a.nome || '').localeCompare(b.nome || '');
  });

  const fragment = document.createDocumentFragment();
  lista.forEach(p => {
    const img = (p.imagens && p.imagens.length) ? urlLimpa(p.imagens[0]) : null;
    const totalImgs = (p.imagens && p.imagens.length) ? p.imagens.length : 0;
    const emPromo = !!p.promo && parseFloat(p.precoPromo) > 0 && parseFloat(p.precoPromo) < parseFloat(p.preco);

    const card = document.createElement('div');
    card.className = 'card';

    let selHtml = '';
    const marcado = selecionados.indexOf(p.id) !== -1;
    if(mesclando || modoLote){
      card.style.outline = marcado ? '2px solid #f26522' : '1px solid #dde3ee';
      selHtml = '<div class="sel-check" style="' + (marcado ? 'background:#f26522;color:#fff;' : '') + '" onclick="toggleSel(\'' + p.id + '\', event)">' + (marcado ? '✓' : '') + '</div>';
    }

    const tagPromo = emPromo
      ? '<span class="tag-promo">-' + Math.round((1 - parseFloat(p.precoPromo) / parseFloat(p.preco)) * 100) + '%</span>'
      : '';

    let fotoHtml;
    if(!img){
      fotoHtml = '<div class="sem-foto">📷 Sem foto<br>adicione no produto</div>';
    }else if(urlEhVideo(img)){
      fotoHtml = '<video src="' + esc(img) + '" muted loop playsinline autoplay preload="metadata" style="width:100%;height:100%;object-fit:cover;display:block;"></video>';
    }else{
      fotoHtml = '<img src="' + img + '" loading="lazy" alt="' + esc(p.nome) + '">';
    }

    const countHtml = totalImgs > 1 ? '<span class="foto-count">🖼️ ' + totalImgs + '</span>' : '';
    const coresHtml = (p.cores && p.cores.length)
      ? '<div style="font-size:11px;color:#8a94a8;font-weight:600;margin-top:2px;">🎨 ' + esc(p.cores.join(' · ')) + '</div>'
      : '';

    const acoesHtml = (mesclando || modoLote)
      ? '<div style="flex:1;text-align:center;color:#8a94a8;font-size:12px;padding:6px;">Toque na bolinha para selecionar</div>'
      : '<button style="background:#0f1e3d;color:#fff" onclick="abrirForm(\'' + p.id + '\')">Editar</button>' +
        '<button style="background:#eef1f6;color:#0f1e3d" onclick="abrirForm(\'' + p.id + '\',true)">Duplicar</button>' +
        '<button style="background:#E1306C;color:#fff" onclick="abrirStoryProduto(\'' + p.id + '\')" title="Gerar card para o Instagram">📲 Story</button>' +
        '<button style="background:#fde8e5;color:#c0392b" onclick="excluirProduto(\'' + p.id + '\')">Excluir</button>';

    card.innerHTML =
      selHtml + tagPromo +
      '<div class="foto">' + fotoHtml + countHtml + '</div>' +
      '<div class="info">' +
        '<div class="nome">' + esc(p.nome) + (p.destaque ? ' ⭐' : '') + '</div>' +
        '<div class="cat">' + esc(p.categoria || 'outros') + (p.ativo ? '' : ' · <b style="color:#c0392b">inativo</b>') + '</div>' +
        coresHtml +
        (emPromo
          ? '<div class="preco"><span class="preco-antigo">R$ ' + fmt(p.preco) + '</span>R$ ' + fmt(p.precoPromo) + '</div>'
          : '<div class="preco">R$ ' + fmt(p.preco) + '</div>') +
        '<div class="badge-linha">' + badgeEstoque(p.estoque) + (emPromo ? ' <span class="badge promo">Promoção</span>' : '') + badgeFicha(p) + '</div>' +
      '</div>' +
      '<div class="acoes">' + acoesHtml + '</div>';

    fragment.appendChild(card);
  });

  g.appendChild(fragment);
  atualizarBarraLote();
}

/* ============================================================
   AÇÕES EM LOTE
   ============================================================ */
function toggleLote(){
  modoLote = !modoLote;
  selecionados = [];
  if(modoLote && mesclando){
    mesclando = false;
    document.getElementById('barraMesclar').classList.add('hidden');
    document.getElementById('btnMesclar').textContent = '🔗 Mesclar';
  }
  document.getElementById('formArea').innerHTML = '';
  editandoId = null;
  imagensTemp = [];

  if(modoLote){
    document.getElementById('tituloLista').textContent = 'Selecione os produtos';
    document.getElementById('btnLote').textContent = '✕ Cancelar';
    document.getElementById('btnLote').classList.add('btn-laranja');
  }else{
    document.getElementById('tituloLista').textContent = 'Produtos da loja';
    document.getElementById('btnLote').textContent = '☑️ Selecionar';
    document.getElementById('btnLote').classList.remove('btn-laranja');
  }
  atualizarBarraLote();
  renderGrade();
}

function atualizarBarraLote(){
  const barra = document.getElementById('barraLot');
  const count = document.getElementById('blCount');
  if(!barra) return;
  if(modoLote && selecionados.length > 0){
    barra.classList.add('show');
    if(count) count.textContent = selecionados.length;
  }else{
    barra.classList.remove('show');
  }
}

async function loteAcao(acao){
  if(!selecionados.length){
    mostrarToast('Selecione ao menos um produto.', 'erro');
    return;
  }
  const qtd = selecionados.length;
  let msg = '';
  if(acao === 'ativar') msg = 'Ativar ' + qtd + ' produto(s) na loja?';
  if(acao === 'desativar') msg = 'Desativar ' + qtd + ' produto(s) da loja?';
  if(acao === 'excluir') msg = 'Excluir ' + qtd + ' produto(s) permanentemente?\n\nEssa ação não pode ser desfeita.';
  if(!confirm(msg)) return;

  let ok = 0, falhas = 0;
  for(const id of selecionados.slice()){
    const p = produtos.find(x => x.id === id);
    if(!p) continue;
    try{
      if(acao === 'excluir'){
        await api('/loja/produtos/' + id, 'DELETE');
      }else{
        /* preserva a descrição completa, que carrega a meta M3DVAR */
        await api('/loja/produtos/' + id, 'PUT', {
          nome: p.nome,
          slug: p.slug || gerarSlug(p.nome),
          descricao: p.descricao || '',
          preco: p.preco,
          estoque: p.estoque,
          categoria: p.categoria || 'outros',
          cores: p.cores || [],
          imagens: (p.imagens || []).map(urlLimpa),
          destaque: p.destaque || false,
          ativo: (acao === 'ativar'),
          promo: p.promo || false,
          precoPromo: p.precoPromo || 0,
          material: p.material || '',
          altura: p.altura != null ? p.altura : null,
          largura: p.largura != null ? p.largura : null,
          profundidade: p.profundidade != null ? p.profundidade : null,
          peso: p.peso != null ? p.peso : null
        });
      }
      ok++;
    }catch(e){
      falhas++;
    }
  }

  selecionados = [];
  modoLote = false;
  document.getElementById('btnLote').textContent = '☑️ Selecionar';
  document.getElementById('btnLote').classList.remove('btn-laranja');
  document.getElementById('tituloLista').textContent = 'Produtos da loja';
  atualizarBarraLote();
  await carregar();

  if(falhas){
    mostrarToast('✅ ' + ok + ' produto(s) processado(s) · ❌ ' + falhas + ' falhou(ram)', 'erro');
  }else{
    mostrarToast('✅ ' + ok + ' produto(s) processado(s)!', 'ok');
  }
}

/* ============================================================
   SELEÇÃO
   ============================================================ */
function toggleSel(id, ev){
  if(ev) ev.stopPropagation();
  const i = selecionados.indexOf(id);
  if(i === -1) selecionados.push(id);
  else selecionados.splice(i, 1);
  if(mesclando) atualizarBarraMesclar();
  atualizarBarraLote();
  renderGrade();
}

/* ============================================================
   SELETOR DE CORES
   ============================================================ */
var CORES_USADAS = [
  ['Preto','#111111'],['Grafite','#39414d'],['Cinza','#9aa4b8'],['Prata','#c0c6cf'],
  ['Branco','#f7f7f7'],['Bege','#e6d5b8'],['Nude','#d9b8a5'],['Caramelo','#b87333'],
  ['Marrom','#8a5a2b'],['Vinho','#7b1e2b'],['Vermelho','#d73a49'],['Coral','#ff6b5a'],
  ['Salmão','#fa8072'],['Laranja','#f26522'],['Amarelo','#e8c33a'],['Mostarda','#c9a227'],
  ['Dourado','#d4af37'],['Verde Limão','#8bc34a'],['Verde','#25a858'],['Verde Água','#7fd1c1'],
  ['Turquesa','#1abc9c'],['Ciano','#00bcd4'],['Azul Bebê','#a7c7e7'],['Azul','#1f6feb'],
  ['Azul Marinho','#1b2a4a'],['Lilás','#c8a2c8'],['Violeta','#7d5ba6'],['Roxo','#8250df'],
  ['Rosa Bebê','#f4c2c2'],['Rosa','#e066a8'],['Pink','#ff2d95'],['Transparente','#e9edf3']
];

/* nome (minúsculo) → hex. Base para a bolinha exata. */
var MAPA_CORES = {};
CORES_USADAS.forEach(function(c){ MAPA_CORES[String(c[0]).toLowerCase()] = c[1]; });

/* cores personalizadas: { 'azul metalico': '#4a6fa5' } */
var coresHexTemp = {};

/* Cor visual de um nome: hex custom → hex da paleta → HSL estável do nome */
function hslDoNome(nome){
  var s = String(nome || '');
  var h = 0;
  for(var i = 0; i < s.length; i++){ h = (h * 31 + s.charCodeAt(i)) % 360; }
  if(h < 0) h += 360;
  var sat = 58 + (s.length * 7) % 18;   /* 58–75% */
  return 'hsl(' + h + ', ' + sat + '%, 55%)';
}
function corVisual(nome){
  var k = String(nome || '').toLowerCase();
  if(coresHexTemp[k]) return coresHexTemp[k];
  if(MAPA_CORES[k])   return MAPA_CORES[k];
  return hslDoNome(nome);
}
function hexValido(v){
  return /^#[0-9a-f]{6}$/i.test(String(v || '').trim());
}

function coresAtuais(){
  try{
    return (document.getElementById('fCores').value || '').split(',').map(s => s.trim()).filter(Boolean);
  }catch(e){ return []; }
}

function renderCoresPick(){
  var box = document.getElementById('coresPick');
  if(!box) return;
  var atuais = coresAtuais();
  var html = '';

  /* 1. paleta fixa */
  CORES_USADAS.forEach(function(c){
    var sel = atuais.indexOf(c[0]) !== -1;
    html += '<span class="cor-chip' + (sel ? ' sel' : '') + '" data-cor="' + esc(c[0]) + '"'
      + ' onclick="toggleCorChip(this.getAttribute(\'data-cor\'))" title="' + esc(c[1]) + '">'
      + '<span class="dot" style="background:' + c[1] + ';box-shadow:inset 0 0 0 1px rgba(0,0,0,.16);"></span>'
      + esc(c[0]) + '</span>';
  });

  /* 2. cores personalizadas que não estão na paleta */
  atuais.forEach(function(nome){
    var naPaleta = Object.prototype.hasOwnProperty.call(MAPA_CORES, String(nome).toLowerCase());
    if(naPaleta) return;
    var cor = corVisual(nome);
    html += '<span class="cor-chip sel" data-cor="' + esc(nome) + '"'
      + ' onclick="toggleCorChip(this.getAttribute(\'data-cor\'))" title="' + esc(cor) + '">'
      + '<span class="dot" style="background:' + cor + ';box-shadow:inset 0 0 0 1px rgba(0,0,0,.16);"></span>'
      + esc(nome) + '</span>';
  });

  box.innerHTML = html;
  atualizarCoresPreview();
  renderFotosPorCor();
}

/* ============================================================
   VÍNCULO FOTO ↔ COR (usa a galeria, sem reenviar)
   ============================================================ */
function renderFotosPorCor(){
  var box = document.getElementById('fotosPorCor');
  if(!box) return;

  var cores = coresAtuais();
  if(!cores.length){
    box.innerHTML = '<div style="font-size:12.5px;color:#8a94a8;padding:6px 0;">Selecione ao menos uma cor acima para vincular as fotos.</div>';
    return;
  }
  if(!imagensTemp.length){
    box.innerHTML = '<div style="font-size:12.5px;color:#b26a00;background:#fff4d6;border-radius:10px;padding:10px 12px;line-height:1.5;">📷 A galeria está vazia. Envie as fotos no bloco <b>Fotos do produto</b> logo abaixo e volte aqui — as fotos aparecem automaticamente para você vincular, sem reenviar.</div>';
    return;
  }

  var semVinculo = cores.filter(function(c){ return !(variacoesTemp[c] || []).length; });

  var html = '';
  html += '<div style="font-size:12px;color:#5a6472;line-height:1.55;margin-bottom:10px;">Toque numa foto para dizer a qual cor ela pertence. A <b>primeira marcada</b> é a principal daquela cor (★). Toque de novo em outra marcada para promovê-la. Cada foto pertence a uma cor só.</div>';
  html += '<div style="font-size:11.5px;color:#0f1e3d;background:#eef1f6;border-radius:8px;padding:7px 10px;margin-bottom:10px;font-weight:600;">🖼️ ' + imagensTemp.length + ' foto(s) na galeria · ' + (cores.length - semVinculo.length) + ' de ' + cores.length + ' cor(es) com foto vinculada</div>';

  cores.forEach(function(cor){
    var vinculadas = variacoesTemp[cor] || [];

    html += '<div style="border:1.5px solid #e2e6ee;border-radius:12px;padding:12px;margin-bottom:10px;background:#fff;">';
    html += '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:9px;flex-wrap:wrap;">';
    html += '<strong style="font-size:13.5px;color:#0f1e3d;">' + esc(cor) + '</strong>';
    if(vinculadas.length){
      html += '<span style="font-size:11.5px;font-weight:700;color:#0f7a44;">✓ ' + vinculadas.length + ' foto(s) · principal definida</span>';
    }else{
      html += '<span style="font-size:11.5px;font-weight:700;color:#b26a00;">sem foto — usa a galeria geral</span>';
    }
    html += '</div>';

    html += '<div style="display:flex;gap:8px;flex-wrap:wrap;">';
    imagensTemp.forEach(function(u){
      var alvo = urlLimpa(u);
      var idxV = vinculadas.indexOf(alvo);
      var on = idxV > -1;
      var principal = (idxV === 0);
      var borda = principal ? '#f26522' : (on ? '#0f7a44' : '#e2e6ee');

      html += '<div style="position:relative;width:78px;height:78px;border-radius:9px;overflow:hidden;border:2.5px solid ' + borda + ';opacity:' + (on ? '1' : '.45') + ';background:#f8f9fc;">';
      html += '<button type="button" data-acao="vinc" data-cor="' + esc(cor) + '" data-url="' + esc(alvo) + '" title="' + (on ? (principal ? 'Principal desta cor' : 'Tornar principal') : 'Marcar como ' + esc(cor)) + '" style="position:absolute;inset:0;border:none;padding:0;background:none;cursor:pointer;display:block;width:100%;height:100%;z-index:2;">';
      html += '</button>';
      html += previewMidia(alvo);
      if(on){
        html += '<span style="position:absolute;top:0;left:0;background:' + (principal ? '#f26522' : '#0f7a44') + ';color:#fff;font-size:11px;font-weight:800;padding:1px 7px;border-bottom-right-radius:8px;pointer-events:none;z-index:3;">' + (principal ? '★' : '#' + idxV) + '</span>';
        html += '<button type="button" data-acao="rem" data-cor="' + esc(cor) + '" data-url="' + esc(alvo) + '" title="Desvincular" style="position:absolute;top:0;right:0;width:20px;height:20px;border:none;background:rgba(15,30,61,.9);color:#fff;font-size:13px;line-height:1;cursor:pointer;padding:0;z-index:4;">×</button>';
      }
      html += '</div>';
    });
    html += '</div>';

    html += '<div style="margin-top:8px;"><button type="button" data-acao="add" data-cor="' + esc(cor) + '" style="background:none;border:none;color:#f26522;font-weight:700;font-size:12px;cursor:pointer;font-family:inherit;padding:0;">+ Enviar foto nova para ' + esc(cor) + '</button></div>';
    html += '</div>';
  });

  if(semVinculo.length && imagensTemp.length){
    html += '<div style="font-size:11.5px;color:#8a94a8;line-height:1.5;margin-top:2px;">Cor sem foto continua mostrando a galeria geral para o cliente — nada quebra.</div>';
  }

  box.innerHTML = html;
}

document.addEventListener('click', function(e){
  var btn = e.target.closest('#fotosPorCor [data-acao][data-cor]');
  if(!btn) return;
  var cor = btn.getAttribute('data-cor');
  var acao = btn.getAttribute('data-acao');
  var url = btn.getAttribute('data-url');
  if(acao === 'vinc') vincularFotoCor(cor, url);
  if(acao === 'rem') desvincularFotoCor(cor, url);
  if(acao === 'add') escolherFotoCor(cor);
});

function vincularFotoCor(cor, url){
  if(!cor || !url) return;
  var alvo = urlLimpa(url);

  /* cada foto pertence a uma cor só — remove das outras */
  Object.keys(variacoesTemp).forEach(function(c){
    if(c === cor) return;
    var k = (variacoesTemp[c] || []).indexOf(alvo);
    if(k > -1) variacoesTemp[c].splice(k, 1);
    if(!variacoesTemp[c].length) delete variacoesTemp[c];
  });

  if(!variacoesTemp[cor]) variacoesTemp[cor] = [];
  var arr = variacoesTemp[cor];
  var i = arr.indexOf(alvo);

  if(i === -1){
    arr.push(alvo);
    mostrarToast('📌 ' + cor + ': foto vinculada' + (arr.length === 1 ? ' como principal ★' : ''), 'ok');
  }else if(i > 0){
    arr.splice(i, 1);
    arr.unshift(alvo);
    mostrarToast('★ ' + cor + ': nova foto principal', 'ok');
  }
  renderFotosPorCor();
}

function desvincularFotoCor(cor, url){
  if(!variacoesTemp[cor]) return;
  var alvo = urlLimpa(url);
  var i = variacoesTemp[cor].indexOf(alvo);
  if(i > -1) variacoesTemp[cor].splice(i, 1);
  if(!variacoesTemp[cor].length) delete variacoesTemp[cor];
  renderFotosPorCor();
}

function escolherFotoCor(cor){
  corPendente = cor;
  var inp = document.getElementById('fileInputCor');
  if(!inp) return;
  inp.value = '';
  inp.click();
}

async function enviarFotosCor(fonte){
  var cor = corPendente;
  if(!cor) return;

  var arquivos = fonte && fonte.files ? Array.from(fonte.files) : [];
  if(!arquivos.length){ corPendente = null; return; }

  for(var ai = 0; ai < arquivos.length; ai++){
    var original = arquivos[ai];
    var url = await processarMidia(original);
    if(!url) continue;
    if(imagensTemp.indexOf(url) === -1) imagensTemp.push(url);
    if(!variacoesTemp[cor]) variacoesTemp[cor] = [];
    if(variacoesTemp[cor].indexOf(url) === -1) variacoesTemp[cor].push(url);
    mostrarToast('📷 Enviada e vinculada em ' + cor, 'ok');
  }

  if(fonte) fonte.value = '';
  corPendente = null;
  renderPreview();
}

/* Meta gravada na descrição: cor → índices das imagens */
function montarVariacoesMeta(){
  var mapa = {};
  coresAtuais().forEach(function(c){
    var idx = (variacoesTemp[c] || []).map(function(u){
      return imagensTemp.indexOf(urlLimpa(u));
    }).filter(function(i){ return i > -1; });
    if(idx.length) mapa[c] = idx;
  });
  return mapa;
}

function montarCoresMeta(){
  var mapa = {};
  coresAtuais().forEach(function(nome){
    var k = String(nome).toLowerCase();
    var hex = coresHexTemp[k];
    if(!hex) return;                       /* sem custom → não grava nada */
    var padrao = MAPA_CORES[k] || '';
    if(padrao && padrao.toLowerCase() === hex.toLowerCase()) return;
    mapa[nome] = hex;
  });
  return mapa;
}

function montarDescricaoComMeta(textoBase){
  var base = descricaoLimpa(textoBase);
  var partes = [];

  var mapa = montarVariacoesMeta();
  if(Object.keys(mapa).length){
    partes.push(MARCA_VAR + encodeURIComponent(JSON.stringify(mapa)));
  }

  var rel = relacoesTemp.filter(Boolean);
  if(rel.length){
    partes.push(MARCA_REL + rel.join(','));
  }

  var coresCustom = montarCoresMeta();
  if(Object.keys(coresCustom).length){
    partes.push(MARCA_COR + encodeURIComponent(JSON.stringify(coresCustom)));
  }

  if(!partes.length) return base;
  return base + '|' + partes.join('|');
}

function toggleCorChip(nome){
  const atuais = coresAtuais();
  const i = atuais.indexOf(nome);
  if(i === -1){
    atuais.push(nome);
  }else{
    atuais.splice(i, 1);
    delete variacoesTemp[nome];
  }
  document.getElementById('fCores').value = atuais.join(', ');
  renderCoresPick();
}

function toggleOutraCor(){
  var box = document.getElementById('corNovaBox');
  if(!box) return;
  var abrir = (box.style.display !== 'flex');
  box.style.display = abrir ? 'flex' : 'none';
  if(abrir){
    var nome = document.getElementById('fCorNovaNome');
    if(nome) nome.focus();
  }
}

function adicionarCorDigitada(){
  var inpNome = document.getElementById('fCorNovaNome');
  var inpHex  = document.getElementById('fCorNovaHex');
  if(!inpNome) return;

  var nome = String(inpNome.value || '').replace(/\s+/g, ' ').trim();
  if(!nome){
    inpNome.focus();
    mostrarToast('Escreva o nome da cor.', 'erro');
    return;
  }
  if(nome.length > 24) nome = nome.slice(0, 24).trim();

  var atual = coresAtuais();

  /* Já existe com esse nome exato? só avisa */
  var jaIgual = atual.filter(function(c){ return c.toLowerCase() === nome.toLowerCase(); })[0];
  if(jaIgual){
    mostrarToast('A cor "' + jaIgual + '" já está selecionada.', 'erro');
    inpNome.value = '';
    return;
  }

  /* Nome é de uma cor da paleta? usa o nome canônico da paleta */
  var canonico = null;
  CORES_USADAS.forEach(function(c){
    if(String(c[0]).toLowerCase() === nome.toLowerCase()) canonico = c[0];
  });

  var hex = inpHex ? String(inpHex.value || '').trim() : '';
  if(!hexValido(hex)) hex = '#1f6feb';

  var nomeFinal = canonico || nome;
  atual.push(nomeFinal);

  /* Guarda o hex sempre que ele diferir do padrão da paleta */
  var padrao = MAPA_CORES[String(nomeFinal).toLowerCase()] || '';
  if(!canonico || padrao.toLowerCase() !== hex.toLowerCase()){
    coresHexTemp[String(nomeFinal).toLowerCase()] = hex;
  }

  document.getElementById('fCores').value = atual.join(', ');
  inpNome.value = '';

  renderCoresPick();          /* ← o chip agora aparece */
  atualizarCoresPreview();
  mostrarToast('🎨 Cor "' + nomeFinal + '" adicionada.', 'ok');
}

function atualizarCoresPreview(){
  const pv = document.getElementById('coresPreview');
  if(!pv) return;
  const a = coresAtuais();
  pv.textContent = a.length ? ('Selecionadas: ' + a.join(', ')) : 'Nenhuma cor selecionada ainda.';
}

/* ============================================================
   FORMULÁRIO
   ============================================================ */
function abrirForm(id, duplicar){
  editandoId = (id && !duplicar) ? id : null;
  imagensTemp = [];
  variacoesTemp = {};
  relacoesTemp = [];
  coresHexTemp = {};
  corPendente = null;
  slugEditadoManual = false;
  if(modoLote){ modoLote = false; selecionados = []; atualizarBarraLote(); document.getElementById('btnLote').textContent = '☑️ Selecionar'; document.getElementById('btnLote').classList.remove('btn-laranja'); }
  if(mesclando){ mesclando = false; document.getElementById('barraMesclar').classList.add('hidden'); document.getElementById('btnMesclar').textContent = '🔗 Mesclar'; }

  const p = id ? produtos.find(x => x.id === id) : null;
  const ehDup = !!(id && duplicar && p);
  const fa = document.getElementById('formArea');

  document.getElementById('tituloLista').textContent = ehDup
    ? ('Duplicando: ' + p.nome)
    : (p ? 'Editando: ' + p.nome : 'Novo produto');

  const slugInicial = p ? (ehDup ? gerarSlug(p.nome) : (p.slug || gerarSlug(p.nome))) : '';
  const descBase = p ? descricaoLimpa(p.descricao || '') : '';

  fa.innerHTML =
    '<div class="form-wrap">' +
      '<h3>' + (ehDup ? '📄 Duplicar produto' : (p ? '✏️ Editar produto' : '➕ Postar novo produto')) + '</h3>' +
      (ehDup ? '<p style="font-size:13px;color:#7a5c00;background:#fff4d6;padding:10px 12px;border-radius:8px;margin:-8px 0 16px;">Cópia de <b>' + esc(p.nome) + '</b>. Altere o nome, a cor ou a foto e clique em Salvar. O original não é alterado.</p>' : '') +
      '<div class="campos">' +
        '<div class="campo full"><label>Nome do produto *</label><input id="fNome" maxlength="80" placeholder="Ex.: Chaveiro personalizado" oninput="atualizarSlugPreview();document.getElementById(\'contadorNome\').textContent=this.value.length+\' / 80\';" value="' + (p ? esc(p.nome) : '') + '"></div>' +
        '<div class="campo full"><div class="slug-preview" id="contadorNome">0 / 80</div></div>' +
        '<div class="campo full">' +
          '<label for="fSlug">Slug (link do produto) <span style="font-weight:400;color:#8a94a8;">— gerado do nome, editável</span></label>' +
          '<div style="display:flex;gap:8px;align-items:center;">' +
            '<input id="fSlug" type="text" maxlength="70" placeholder="sera-gerado-do-nome" value="' + esc(slugInicial) + '" oninput="slugEditadoManual=true;atualizarSlugPreview();" style="flex:1;min-width:0;padding:12px 14px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13.5px;color:#0f1e3d;font-family:inherit;">' +
            '<button type="button" onclick="regerarSlugDoNome()" title="Gerar novamente a partir do nome" style="flex-shrink:0;padding:12px 14px;border:1.5px solid #dde3ee;border-radius:9px;background:#f0f3f8;color:#0f1e3d;font-weight:700;font-size:12.5px;cursor:pointer;font-family:inherit;white-space:nowrap;">↻ Regerar</button>' +
          '</div>' +
          '<div class="slug-preview" id="slugPreview">🔗 /loja/<span id="slugTexto">' + esc(slugInicial || 'será gerado do nome') + '</span></div>' +
        '</div>' +
        '<div class="campo full"><label>Descrição</label><textarea id="fDesc" maxlength="900" placeholder="Detalhes, material, tamanho..." oninput="document.getElementById(\'contadorDesc\').textContent=this.value.length+\' / 900\';" style="padding:12px 14px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13.5px;color:#0f1e3d;font-family:inherit;">' + esc(descBase) + '</textarea><div class="slug-preview" id="contadorDesc">0 / 900</div></div>' +
        '<div class="campo"><label>Preço (R$) *</label><input id="fPreco" type="number" step="0.01" min="0" placeholder="0,00" value="' + (p ? p.preco : '') + '" oninput="validarPrecoAoVivo()"></div>' +
        '<div class="campo"><label>Estoque (unidades)</label><input id="fEstoque" type="number" min="0" step="1" placeholder="0 = sem estoque" value="' + (p ? p.estoque : 0) + '"></div>' +
        '<div class="campo"><label>Material</label><select id="fMaterial">' +
          '<option value=""' + (p && !p.material ? ' selected' : '') + '>Não informado</option>' +
          MATERIAIS.map(m => '<option value="' + m + '"' + (p && p.material === m ? ' selected' : '') + '>' + m + '</option>').join('') +
        '</select></div>' +
        '<div class="campo"><label>Peso (gramas) <span style="font-weight:400;color:#8a94a8;">(opcional)</span></label><input id="fPeso" type="number" step="0.1" min="0" placeholder="Ex.: 15" value="' + (p && p.peso != null ? p.peso : '') + '"></div>' +
        '<div class="campo full" style="margin-top:6px;">' +
          '<div class="specs-toggle" onclick="toggleSpecs(this)">' +
            '<span>📐 Dimensões da peça (cm)</span>' +
            '<span class="seta">▼</span>' +
          '</div>' +
          '<div class="specs-corpo">' +
            '<div class="campo-mini"><span class="mini-label">Altura</span><input id="fAltura" type="number" step="0.1" min="0" placeholder="0,0" value="' + (p && p.altura != null ? p.altura : '') + '"></div>' +
            '<div class="campo-mini"><span class="mini-label">Largura</span><input id="fLargura" type="number" step="0.1" min="0" placeholder="0,0" value="' + (p && p.largura != null ? p.largura : '') + '"></div>' +
            '<div class="campo-mini"><span class="mini-label">Profundidade</span><input id="fProfundidade" type="number" step="0.1" min="0" placeholder="0,0" value="' + (p && p.profundidade != null ? p.profundidade : '') + '"></div>' +
          '</div>' +
        '</div>' +
        '<div class="campo"><label>Categoria</label><select id="fCategoria">' +
          CATEGORIAS.map(c => '<option value="' + c + '"' + (p && p.categoria === c ? ' selected' : '') + '>' + c.charAt(0).toUpperCase() + c.slice(1) + '</option>').join('') +
        '</select></div>' +
        '<div class="campo full"><label>Cores (toque para selecionar)</label>' +
          '<div class="cores-pick" id="coresPick"></div>' +
          '<div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;"><button type="button" class="btn-cinza-mini" onclick="toggleOutraCor()">+ Nova cor</button></div>' +
          '<div id="corNovaBox" style="display:none;margin-top:8px;align-items:center;gap:8px;flex-wrap:wrap;background:#f8f9fc;border:1.5px solid #dde3ee;border-radius:10px;padding:10px;">' +
            '<input type="color" id="fCorNovaHex" value="#1f6feb" title="Escolha a cor exata" style="width:52px;height:44px;border:none;background:none;padding:0;cursor:pointer;flex-shrink:0;">' +
            '<input id="fCorNovaNome" type="text" maxlength="24" placeholder="Nome da cor (ex.: Azul Bebê)" style="flex:1;min-width:150px;padding:10px 12px;border:1px solid #dde3ee;border-radius:8px;font-family:inherit;font-size:13px;color:#0f1e3d;" onkeydown="if(event.key===\'Enter\'){event.preventDefault();adicionarCorDigitada();}">' +
            '<button type="button" onclick="adicionarCorDigitada()" style="background:#0f1e3d;color:#fff;border:none;border-radius:8px;padding:11px 18px;font-weight:800;font-size:12.5px;cursor:pointer;font-family:inherit;white-space:nowrap;">Adicionar</button>' +
          '</div>' +
          '<input type="hidden" id="fCores">' +
          '<div class="slug-preview" id="coresPreview"></div>' +
        '</div>' +
        '<div class="campo full">' +
          '<label>🎨 Qual foto é de cada cor <span style="font-weight:400;color:#8a94a8;">— marque na galeria, sem reenviar</span></label>' +
          '<div id="fotosPorCor"></div>' +
          '<input type="file" id="fileInputCor" accept="' + ACEITA_ARQUIVO + '" multiple class="hidden" onchange="enviarFotosCor(this)">' +
        '</div>' +
        '<div class="campo full promo-box">' +
          '<div class="promo-linha"><input type="checkbox" id="fPromo"' + (p && p.promo ? ' checked' : '') + ' onchange="document.getElementById(\'promoPrecoWrap\').style.display=this.checked?\'block\':\'none\';validarPrecoAoVivo();"> 🏷️ Produto em promoção</div>' +
          '<div id="promoPrecoWrap" style="display:' + (p && p.promo ? 'block' : 'none') + ';">' +
            '<label style="font-size:12px;font-weight:600;color:#4a5670;margin-bottom:5px;">Preço promocional (R$) — deve ser MENOR que o preço cheio</label>' +
            '<input id="fPrecoPromo" type="number" step="0.01" min="0" placeholder="0,00" value="' + (p && p.precoPromo != null ? p.precoPromo : '') + '" oninput="validarPrecoAoVivo()">' +
            '<div class="slug-preview" id="promoFeedback"></div>' +
          '</div>' +
        '</div>' +
        '<div class="campo full"><label>Fotos e vídeos do produto <span style="font-weight:400;color:#8a94a8;">(a 1ª é a principal da vitrine — toque na ⭐ para definir)</span></label>' +
          '<div class="upload-area" onclick="document.getElementById(\'fileInput\').click()">' +
            '<div class="icone">📷</div>' +
            '<div class="txt">Toque para escolher foto, GIF ou vídeo (ou vários)<br>JPG, PNG, WEBP, GIF, MP4 ou MOV — vídeo vira loop sem som</div>' +
          '</div>' +
          '<input type="file" id="fileInput" accept="' + ACEITA_ARQUIVO + '" multiple class="hidden" onchange="enviarFotos(this)">' +
          '<div class="imgs-preview" id="preview"></div>' +
        '</div>' +
        '<div class="campo full">' +
          '<label>🔗 Peças relacionadas <span style="font-weight:400;color:#8a94a8;">— aparecem em "Complete seu pedido" no carrinho</span></label>' +
          '<div id="relSelecionadas" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;"></div>' +
          '<input id="relBusca" type="text" placeholder="Clique aqui para ver todas as peças, ou digite para filtrar..." onfocus="buscarRelacao()" oninput="buscarRelacao()" style="padding:11px 14px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:inherit;color:#0f1e3d;">' +
          '<div id="relResultados" style="margin-top:6px;max-height:320px;overflow-y:auto;padding-right:4px;"></div>' +
          '<div id="relVinculadas"></div>' +
          '<div style="font-size:11.5px;color:#8a94a8;margin-top:6px;line-height:1.5;">Basta cadastrar de um lado: se o Harry aponta para o Rony, o Rony também puxa o Harry.</div>' +
        '</div>' +
        '<div class="campo"><label><input type="checkbox" id="fDestaque"' + (p && p.destaque ? ' checked' : '') + '> ⭐ Destaque (aparece primeiro)</label></div>' +
        '<div class="campo"><label><input type="checkbox" id="fAtivo"' + (p === null || p.ativo ? ' checked' : '') + '> Ativo na loja</label></div>' +
      '</div>' +
      '<div class="form-acoes">' +
        '<button class="btn btn-verde" id="btnSalvar" onclick="salvarProduto()">💾 Salvar produto</button>' +
        '<button class="btn btn-cinza" onclick="fecharForm()">Cancelar</button>' +
      '</div>' +
      '<div class="sub-msg" id="subMsg"></div>' +
    '</div>';

  fa.scrollIntoView({ behavior: 'smooth', block: 'start' });

  /* Reconstrói galeria e vínculos */
  if(p){
    imagensTemp = (p.imagens || []).map(urlLimpa);
    var mapa = lerVariacoesDaDescricao(p.descricao);
    if(mapa){
      Object.keys(mapa).forEach(function(c){
        var urls = (mapa[c] || []).map(function(i){ return imagensTemp[i]; }).filter(Boolean);
        if(urls.length) variacoesTemp[c] = urls;
      });
    }
  }

  relacoesTemp = p ? lerRelacoesDaDescricao(p.descricao) : [];

  /* recupera os hex das cores personalizadas deste produto */
  coresHexTemp = {};
  if(p){
    var mapaCores = lerCoresDaDescricao(p.descricao);
    Object.keys(mapaCores).forEach(function(nome){
      var hex = mapaCores[nome];
      if(hexValido(hex)) coresHexTemp[String(nome).toLowerCase()] = hex;
    });
  }

  document.getElementById('fCores').value = p ? (p.cores || []).join(', ') : '';
  renderPreview();
  renderCoresPick();
  renderRelacoes();

  const cd = document.getElementById('contadorDesc');
  if(cd) cd.textContent = (descBase.length) + ' / 500';
  const cn = document.getElementById('contadorNome');
  if(cn) cn.textContent = String(document.getElementById('fNome').value.length) + ' / 80';
}

/* ===== UI DE PEÇAS RELACIONADAS ===== */
function renderRelacoes(){
  var box = document.getElementById('relSelecionadas');
  if(!box) return;
  if(!relacoesTemp.length){
    box.innerHTML = '<span style="font-size:12px;color:#8a94a8;">Nenhuma peça relacionada ainda.</span>';
    renderVinculadas();
    return;
  }
  var html = '';
  relacoesTemp.forEach(function(sg){
    var p = produtos.filter(function(x){ return x.slug === sg; })[0];
    var nome = p ? p.nome : sg;
    html += '<span style="display:inline-flex;align-items:center;gap:6px;background:#eef1f6;border:1px solid #dde3ee;border-radius:20px;padding:5px 8px 5px 12px;font-size:12px;font-weight:600;color:#0f1e3d;">'
      + esc(nome)
      + '<button type="button" onclick="removerRelacao(\'' + sg.replace(/'/g, "\\'") + '\')" style="border:none;background:#0f1e3d;color:#fff;width:18px;height:18px;border-radius:50%;cursor:pointer;font-size:11px;line-height:1;padding:0;font-family:inherit;">×</button>'
      + '</span>';
  });
  box.innerHTML = html;
  renderVinculadas();
}

/* ===== Slug do produto que está sendo editado ===== */
function slugDoEditando(){
  if(!editandoId) return '';
  var p = produtos.filter(function(x){ return String(x.id) === String(editandoId); })[0];
  return p ? String(p.slug) : '';
}

function nomeDoSlug(sg){
  var p = produtos.filter(function(x){ return String(x.slug) === String(sg); })[0];
  return p ? p.nome : sg;
}

/* ===== GRUPO (direto + reverso + transitivo) =====
   Mesmo cálculo do carrinho: se o Harry aponta para 12 peças,
   qualquer uma delas enxerga as 12.
   Aqui é só visualização — não grava nada. */
function m3dGrupoAdmin(meuSlug){
  if(!meuSlug) return [];
  var adj = {};
  produtos.forEach(function(p){
    if(!p || !p.slug) return;
    var s = String(p.slug);
    var rel = lerRelacoesDaDescricao(p.descricao);
    if(!rel.length) return;
    if(!adj[s]) adj[s] = {};
    rel.forEach(function(o){
      o = String(o);
      if(!o) return;
      if(!adj[o]) adj[o] = {};
      adj[s][o] = 1;
      adj[o][s] = 1;
    });
  });
  if(!adj[meuSlug]) return [];
  var fila = [meuSlug];
  var visto = {};
  visto[meuSlug] = 1;
  var ordem = [];
  while(fila.length){
    var cur = fila.shift();
    var viz = adj[cur] || {};
    Object.keys(viz).forEach(function(v){
      if(visto[v]) return;
      visto[v] = 1;
      ordem.push(v);
      fila.push(v);
    });
  }
  return ordem;
}

/* ===== Painel "No mesmo grupo" (somente leitura) ===== */
function renderVinculadas(){
  var box = document.getElementById('relVinculadas');
  if(!box) return;
  var meuSlug = slugDoEditando();
  if(!meuSlug){ box.innerHTML = ''; return; }

  var faltando = m3dGrupoAdmin(meuSlug).filter(function(sg){
    return relacoesTemp.indexOf(sg) === -1;
  });

  if(!faltando.length){ box.innerHTML = ''; return; }

  var html = '<div style="background:#f0f7ff;border:1px solid #cfe3ff;border-radius:10px;padding:10px 12px;margin-top:10px;">'
    + '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap;">'
      + '<span style="font-size:11px;font-weight:800;letter-spacing:.4px;text-transform:uppercase;color:#1f6feb;">'
        + '🔗 No mesmo grupo (' + faltando.length + ')'
      + '</span>'
      + '<button type="button" onclick="copiarGrupoRelacoes()" style="background:#1f6feb;color:#fff;border:none;border-radius:8px;padding:5px 10px;font-size:11.5px;font-weight:700;cursor:pointer;font-family:inherit;">'
        + '+ Marcar todas aqui'
      + '</button>'
    + '</div>'
    + '<div style="display:flex;gap:6px;flex-wrap:wrap;">';

  faltando.forEach(function(sg){
    html += '<span style="display:inline-flex;align-items:center;background:#fff;border:1px solid #cfe3ff;border-radius:20px;padding:5px 12px;font-size:12px;font-weight:600;color:#0f1e3d;">'
      + esc(nomeDoSlug(sg))
      + '</span>';
  });

  html += '</div>'
    + '<div style="font-size:11px;color:#5a6472;margin-top:8px;line-height:1.5;">'
      + 'Já ligadas por outro cadastro do grupo. Não precisa marcar em cada uma — o carrinho puxa todas.'
    + '</div></div>';

  box.innerHTML = html;
}

/* Botão opcional: materializa o grupo neste produto (chips editáveis) */
function copiarGrupoRelacoes(){
  var meuSlug = slugDoEditando();
  if(!meuSlug) return;
  m3dGrupoAdmin(meuSlug).forEach(function(sg){
    if(relacoesTemp.indexOf(sg) === -1) relacoesTemp.push(sg);
  });
  renderRelacoes();
  mostrarToast('🔗 Grupo marcado neste produto.', 'ok');
}

function buscarRelacao(){
  var inp = document.getElementById('relBusca');
  var box = document.getElementById('relResultados');
  if(!inp || !box) return;
  var termo = String(inp.value || '').toLowerCase().trim();

  var res = produtos.filter(function(p){
    if(!p || !p.slug) return false;
    if(p.slug === slugDoEditando()) return false;
    if(relacoesTemp.indexOf(p.slug) !== -1) return false;
    if(!termo) return true;
    var nome = String(p.nome || '').toLowerCase();
    var cat = String(p.categoria || '').toLowerCase();
    var norm = function(s){
      return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    };
    return norm(nome).indexOf(norm(termo)) !== -1 || cat.indexOf(termo) !== -1;
  });

  res.sort(function(a, b){
    return String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR');
  });

  var total = res.length;
  var MAX = 80;
  res = res.slice(0, MAX);

  if(!res.length){
    box.innerHTML = '<div style="font-size:12px;color:#8a94a8;padding:8px 2px;">Nenhuma peça encontrada'
      + (termo ? ' para "' + esc(termo) + '"' : '') + '.</div>';
    return;
  }

  var html = '<div style="font-size:11px;color:#8a94a8;padding:2px 2px 6px;">'
    + (termo ? total + ' peça(s) encontrada(s)' : total + ' peça(s) — role para ver todas')
    + (total > MAX ? ' · mostrando ' + MAX : '')
    + '</div>';

  res.forEach(function(p){
    var img = (p.imagens && p.imagens.length) ? urlLimpa(p.imagens[0]) : '';
    var thumb = img
      ? '<img src="' + esc(img) + '" style="width:36px;height:36px;border-radius:7px;object-fit:cover;flex-shrink:0;" alt="" loading="lazy">'
      : '<span style="width:36px;height:36px;border-radius:7px;background:#f0f3f8;display:flex;align-items:center;justify-content:center;font-size:15px;flex-shrink:0;">📦</span>';
    var cat = String(p.categoria || '');
    html += '<button type="button" onclick="adicionarRelacao(\'' + String(p.slug).replace(/'/g, "\\'") + '\')" style="display:flex;align-items:center;gap:9px;width:100%;text-align:left;background:#fff;border:1px solid #e2e6ee;border-radius:9px;padding:7px 9px;margin-bottom:5px;cursor:pointer;font-family:inherit;">'
      + thumb
      + '<span style="flex:1;min-width:0;">'
        + '<span style="display:block;font-size:12.5px;font-weight:600;color:#0f1e3d;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(p.nome) + '</span>'
        + (cat ? '<span style="display:block;font-size:10.5px;color:#8a94a8;text-transform:capitalize;">' + esc(cat) + '</span>' : '')
      + '</span>'
      + '<span style="font-size:17px;font-weight:800;color:#f26522;line-height:1;">+</span>'
      + '</button>';
  });

  box.innerHTML = html;
}

function adicionarRelacao(slug){
  if(!slug) return;
  if(relacoesTemp.indexOf(slug) === -1) relacoesTemp.push(slug);
  var inp = document.getElementById('relBusca');
  var box = document.getElementById('relResultados');
  if(inp) inp.value = '';
  if(box) box.innerHTML = '';
  renderRelacoes();
  mostrarToast('🔗 Peça relacionada adicionada.', 'ok');
}

function removerRelacao(slug){
  var i = relacoesTemp.indexOf(slug);
  if(i > -1) relacoesTemp.splice(i, 1);
  renderRelacoes();
  var box = document.getElementById('relResultados');
  if(box) box.innerHTML = '';
}


function toggleSpecs(el){
  el.classList.toggle('aberto');
  const corpo = el.nextElementSibling;
  if(corpo) corpo.classList.toggle('aberto');
}

function validarPrecoAoVivo(){
  const promoOn = document.getElementById('fPromo') && document.getElementById('fPromo').checked;
  const fb = document.getElementById('promoFeedback');
  if(!promoOn || !fb) return;
  const preco = parseFloat(document.getElementById('fPreco').value) || 0;
  const promo = parseFloat(document.getElementById('fPrecoPromo').value) || 0;
  if(!promo) { fb.textContent = ''; return; }
  if(preco > 0 && promo >= preco){
    fb.style.color = '#c0392b';
    fb.textContent = '⚠️ O preço promocional deve ser MENOR que o preço cheio.';
  }else if(preco > 0){
    const desc = Math.round((1 - promo / preco) * 100);
    fb.style.color = '#1d8a4f';
    fb.textContent = '✅ Desconto de ' + desc + '% — de R$ ' + fmt(preco) + ' por R$ ' + fmt(promo);
  }
}

function atualizarSlugPreview(){
  var nome = document.getElementById('fNome').value.trim();
  var inp = document.getElementById('fSlug');
  var sp = document.getElementById('slugTexto');
  var auto = gerarSlug(nome);
  if(inp && !slugEditadoManual) inp.value = auto;
  var atual = inp ? (inp.value || auto) : auto;
  if(sp) sp.textContent = atual || 'será gerado do nome';
}

function regerarSlugDoNome(){
  var inp = document.getElementById('fSlug');
  if(inp){ inp.value = gerarSlug(document.getElementById('fNome').value.trim()); }
  slugEditadoManual = false;
  atualizarSlugPreview();
  mostrarToast('🔗 Slug regerado a partir do nome.', 'ok');
}

function fecharForm(){
  document.getElementById('formArea').innerHTML = '';
  document.getElementById('tituloLista').textContent = 'Produtos da loja';
  editandoId = null;
  imagensTemp = [];
  variacoesTemp = {};
  relacoesTemp = [];
  coresHexTemp = {};
  corPendente = null;
  slugEditadoManual = false;
}

/* ============================================================
   COMPRESSÃO / CONVERSÃO DE IMAGEM — WebP
   - GIF passa intacto (canvas mataria a animação)
   - demais: redimensiona para no máx. 1200px no maior lado
     e converte para WebP q0.82 (preserva transparência)
   - navegador sem suporte a WebP → cai para JPEG
   - USAR_WEBP = false → volta ao comportamento antigo (JPEG)
   ============================================================ */
var USAR_WEBP = true;
var _suportaWebp = null;

function navegadorGeraWebp(){
  if(_suportaWebp !== null) return _suportaWebp;
  try{
    var c = document.createElement('canvas');
    c.width = 1; c.height = 1;
    _suportaWebp = (c.toDataURL('image/webp').indexOf('data:image/webp') === 0);
  }catch(e){
    _suportaWebp = false;
  }
  return _suportaWebp;
}

function comprimirImagem(arquivo){
  return new Promise(function(resolve){
    /* não é imagem → sobe como veio */
    if(!arquivo.type || arquivo.type.indexOf('image/') !== 0){ resolve(arquivo); return; }
    /* GIF animado → canvas mataria a animação */
    if(arquivo.type === 'image/gif'){ resolve(arquivo); return; }

    var usaWebp = USAR_WEBP && navegadorGeraWebp();
    var formato = usaWebp ? 'image/webp' : 'image/jpeg';

    var img = new Image();
    var url = URL.createObjectURL(arquivo);

    img.onload = function(){
      URL.revokeObjectURL(url);
      var MAX = 1200;
      var w = img.width, h = img.height;
      var esc = (w > MAX || h > MAX) ? Math.min(MAX / w, MAX / h) : 1;

      var cv = document.createElement('canvas');
      cv.width  = Math.max(1, Math.round(w * esc));
      cv.height = Math.max(1, Math.round(h * esc));
      var cx = cv.getContext('2d');

      /* fundo branco só quando vira JPEG — WebP guarda transparência */
      if(formato === 'image/jpeg'){
        cx.fillStyle = '#ffffff';
        cx.fillRect(0, 0, cv.width, cv.height);
      }
      cx.imageSmoothingEnabled = true;
      cx.imageSmoothingQuality = 'high';
      cx.drawImage(img, 0, 0, cv.width, cv.height);

      var base = (arquivo.name || 'foto').replace(/\.[^.]+$/, '');

      cv.toBlob(function(blob){
        if(!blob){ resolve(arquivo); return; }
        var tipoFinal = blob.type || formato;
        var extFinal  = (tipoFinal.indexOf('webp') !== -1) ? '.webp' : '.jpg';
        resolve(new File([blob], base + extFinal, { type: tipoFinal }));
      }, formato, 0.82);
    };

    img.onerror = function(){ URL.revokeObjectURL(url); resolve(arquivo); };
    img.src = url;
  });
}

/* ============================================================
   VÍDEO / GIF → WEBM (loop, sem áudio, estilo GIF)
   ============================================================ */
var VIDEO_MAX_SEG    = 10;        /* duração máxima gerada */
var VIDEO_MAX_LADO   = 720;       /* maior lado em px */
var VIDEO_FPS        = 25;
var VIDEO_BITRATE    = 1200000;   /* ~1,2 Mbps */
var VIDEO_MAX_ORIG_MB = 200;      /* limite do arquivo enviado */

function ehVideoArquivo(f){
  return !!(f && /^video\//i.test(f.type || ''));
}
function ehGifArquivo(f){
  return !!(f && (f.type === 'image/gif' || /\.gif$/i.test(f.name || '')));
}
function mimeWebmSuportado(){
  if(typeof MediaRecorder === 'undefined') return '';
  var lista = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  for(var i = 0; i < lista.length; i++){
    try{ if(MediaRecorder.isTypeSupported(lista[i])) return lista[i]; }catch(e){}
  }
  return '';
}

/* lê dimensão e duração do vídeo */
function dimensaoVideo(file){
  return new Promise(function(resolve, reject){
    var url = URL.createObjectURL(file);
    var v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    v.onloadedmetadata = function(){
      var w = v.videoWidth, h = v.videoHeight, d = v.duration;
      URL.revokeObjectURL(url);
      if(!w || !h){ reject(new Error('vídeo sem dimensão')); return; }
      resolve({ w: w, h: h, dur: isFinite(d) ? d : 0 });
    };
    v.onerror = function(){
      URL.revokeObjectURL(url);
      reject(new Error('o navegador não abriu este formato de vídeo'));
    };
    v.src = url;
  });
}

/* MP4 / MOV / WEBM → WEBM curto em loop */
async function videoParaWebm(file){
  var mime = mimeWebmSuportado();
  if(!mime) throw new Error('este navegador não grava WebM (use Chrome ou Edge)');

  var info = await dimensaoVideo(file);
  var dur  = info.dur > 0 ? Math.min(info.dur, VIDEO_MAX_SEG) : VIDEO_MAX_SEG;
  var esc  = Math.min(1, VIDEO_MAX_LADO / Math.max(info.w, info.h));

  var cv = document.createElement('canvas');
  cv.width  = Math.max(2, Math.round(info.w * esc));
  cv.height = Math.max(2, Math.round(info.h * esc));
  var cx = cv.getContext('2d');

  var url = URL.createObjectURL(file);
  var v = document.createElement('video');
  v.src = url; v.muted = true; v.playsInline = true; v.preload = 'auto';

  await new Promise(function(res, rej){
    v.onloadeddata = res;
    v.onerror = function(){ rej(new Error('não consegui abrir o vídeo')); };
  });

  var stream = cv.captureStream(VIDEO_FPS);
  var chunks = [];
  var rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: VIDEO_BITRATE });
  rec.ondataavailable = function(e){ if(e.data && e.data.size) chunks.push(e.data); };
  var fim = new Promise(function(res){ rec.onstop = res; });

  rec.start();
  await v.play();

  var inicio = performance.now();
  await new Promise(function(res){
    function tick(){
      if(v.ended || (performance.now() - inicio) / 1000 >= dur){ res(); return; }
      cx.drawImage(v, 0, 0, cv.width, cv.height);
      requestAnimationFrame(tick);
    }
    tick();
  });

  try{ v.pause(); }catch(e){}
  await new Promise(function(r){ setTimeout(r, 120); });
  try{ rec.stop(); }catch(e){}
  await fim;
  stream.getTracks().forEach(function(t){ try{ t.stop(); }catch(e){} });
  URL.revokeObjectURL(url);

  var blob = new Blob(chunks, { type: 'video/webm' });
  if(!blob.size) throw new Error('gravação vazia');
  var base = String(file.name || 'video').replace(/\.[^.]+$/, '').slice(0, 40);
  return new File([blob], base + '.webm', { type: 'video/webm' });
}

/* GIF animado → WEBM */
async function gifParaWebm(file){
  if(typeof ImageDecoder === 'undefined'){
    throw new Error('este navegador não decodifica GIF animado (use Chrome ou Edge)');
  }
  var mime = mimeWebmSuportado();
  if(!mime) throw new Error('este navegador não grava WebM');

  var data = await file.arrayBuffer();
  var dec = new ImageDecoder({ data: data, type: 'image/gif' });
  await dec.tracks.ready;
  var info = dec.tracks.selectedTrack;
  var total = info ? info.frameCount : 0;
  if(!total) throw new Error('GIF sem quadros');

  var frames = [];
  var acumulado = 0;
  for(var i = 0; i < total && acumulado < VIDEO_MAX_SEG; i++){
    var r = await dec.decode({ frameIndex: i, completeFramesOnly: true });
    var img = r.image;
    var seg = (img.duration || 100000) / 1e6;
    if(!(seg > 0)) seg = 0.1;
    frames.push({ img: img, seg: seg });
    acumulado += seg;
  }
  if(!frames.length) throw new Error('GIF vazio');

  var w0 = frames[0].img.displayWidth  || frames[0].img.codedWidth;
  var h0 = frames[0].img.displayHeight || frames[0].img.codedHeight;
  var esc = Math.min(1, VIDEO_MAX_LADO / Math.max(w0, h0));

  var cv = document.createElement('canvas');
  cv.width  = Math.max(2, Math.round(w0 * esc));
  cv.height = Math.max(2, Math.round(h0 * esc));
  var cx = cv.getContext('2d');

  var stream = cv.captureStream(VIDEO_FPS);
  var chunks = [];
  var rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: VIDEO_BITRATE });
  rec.ondataavailable = function(e){ if(e.data && e.data.size) chunks.push(e.data); };
  var fim = new Promise(function(res){ rec.onstop = res; });

  rec.start();
  var inicio = performance.now();
  var idx = 0, limite = 0;

  await new Promise(function(res){
    function tick(){
      var decorrido = (performance.now() - inicio) / 1000;
      while(limite < decorrido && idx < frames.length - 1){
        limite += frames[idx].seg;
        idx++;
      }
      cx.drawImage(frames[idx].img, 0, 0, cv.width, cv.height);
      if(decorrido < acumulado) requestAnimationFrame(tick);
      else res();
    }
    tick();
  });

  await new Promise(function(r){ setTimeout(r, 120); });
  try{ rec.stop(); }catch(e){}
  await fim;
  stream.getTracks().forEach(function(t){ try{ t.stop(); }catch(e){} });
  frames.forEach(function(f){ try{ f.img.close(); }catch(e){} });

  var blob = new Blob(chunks, { type: 'video/webm' });
  if(!blob.size) throw new Error('gravação vazia');
  var base = String(file.name || 'gif').replace(/\.[^.]+$/, '').slice(0, 40);
  return new File([blob], base + '.webm', { type: 'video/webm' });
}

async function converterParaWebm(file){
  if(ehVideoArquivo(file)) return videoParaWebm(file);
  if(ehGifArquivo(file))   return gifParaWebm(file);
  return null;
}

/* ============================================================
   UPLOAD
   ============================================================ */
async function subirArquivo(arq){
  var fd = new FormData();
  fd.append('imagem', arq);
  var r = await fetch(API + '/loja/produtos/upload', {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + token },
    body: fd
  });
  var t = await r.json().catch(function(){ return {}; });
  if(!r.ok){
    var msg = t.error || ('Falha no upload (HTTP ' + r.status + ')');
    if(/formato n[ãa]o permitido/i.test(msg)){
      msg = ehVideoArquivo(arq)
        ? 'O servidor recusou o vídeo. Libere video/webm e video/mp4 na rota /loja/produtos/upload e no bucket de storage.'
        : msg;
    }
    throw new Error(msg);
  }
  if(!t.url) throw new Error('O servidor não devolveu a URL do arquivo.');
  return urlLimpa(t.url);
}

/* Trata qualquer arquivo: vídeo/GIF → WebM, imagem → WebP.
   Devolve a URL final ou '' em caso de falha. */
async function processarMidia(original){
  var LIMITE_FINAL    = 8 * 1024 * 1024;
  var LIMITE_ORIGINAL = VIDEO_MAX_ORIG_MB * 1024 * 1024;
  var ehMidia = ehVideoArquivo(original) || ehGifArquivo(original);

  if(ehMidia){
    if(original.size > LIMITE_ORIGINAL){
      mostrarToast('"' + (original.name || 'arquivo') + '" passou de ' + VIDEO_MAX_ORIG_MB + ' MB.', 'erro');
      return '';
    }
    mostrarToast('🎞️ Convertendo "' + (original.name || 'vídeo') + '"… leva alguns segundos.', 'ok');
    var convertido = null;
    try{
      convertido = await converterParaWebm(original);
    }catch(e){
      if(ehVideoArquivo(original)){
        mostrarToast('Não deu para converter: ' + e.message, 'erro');
        return '';
      }
      convertido = original; /* GIF: se falhar, sobe o original */
    }
    if(convertido.size > LIMITE_FINAL){
      mostrarToast('O WebM ficou com ' + (convertido.size / 1048576).toFixed(1) + ' MB. Grave um vídeo mais curto.', 'erro');
      return '';
    }
    try{
      var okM = await subirArquivo(convertido);
      mostrarToast('🎞️ "' + convertido.name + '" enviado!', 'ok');
      return okM;
    }catch(e){
      mostrarToast('Erro no upload: ' + e.message, 'erro');
      return '';
    }
  }

  if(original.size > LIMITE_FINAL){
    mostrarToast('❌ "' + (original.name || 'arquivo') + '" tem ' + (original.size / 1048576).toFixed(1) + ' MB — o limite é 8 MB.', 'erro');
    return '';
  }
  var arq = await comprimirImagem(original);
  try{
    var ok = await subirArquivo(arq);
    mostrarToast('📷 "' + (arq.name || 'Foto') + '" enviada!', 'ok');
    return ok;
  }catch(e){
    mostrarToast('Erro no upload de "' + (arq.name || 'arquivo') + '": ' + e.message, 'erro');
    return '';
  }
}

async function enviarFotos(fonte){
  var arquivos = fonte && fonte.files ? Array.from(fonte.files) : Array.from(fonte || []);
  if(!arquivos.length) return;

  for(var i = 0; i < arquivos.length; i++){
    var url = await processarMidia(arquivos[i]);
    if(url) imagensTemp.push(url);
  }

  if(fonte && fonte.value !== undefined) fonte.value = '';
  renderPreview();
}

function renderPreview(){
  const pr = document.getElementById('preview');
  if(!pr) return;
  pr.innerHTML = '';

  imagensTemp.forEach((u, i) => {
    const d = document.createElement('div');
    d.className = 'mini' + (i === 0 ? ' sel-principal' : '');
    const cor = corDaFoto(u);
    const ehVid = urlEhVideo(u);

    d.innerHTML = previewMidia(u) +
      (cor ? '<div style="position:absolute;bottom:0;left:0;right:0;background:rgba(15,30,61,.85);color:#fff;font-size:9.5px;font-weight:800;text-align:center;padding:2px 0;z-index:2;">' + esc(cor) + '</div>' : '') +
      (ehVid ? '<div style="position:absolute;top:2px;left:2px;background:rgba(15,30,61,.85);color:#fff;font-size:9px;font-weight:800;padding:1px 5px;border-radius:6px;z-index:2;">🎞️</div>' : '') +
      '<div class="mini-btns">' +
        (i > 0 ? '<button class="btn-star" title="Definir como principal da vitrine" onclick="definirPrincipal(' + i + ')">★</button>' : '') +
        '<button title="Remover" onclick="removerImg(' + i + ')">×</button>' +
      '</div>' +
      (i === 0 ? '<div class="lb-principal">PRINCIPAL</div>' : '');

    pr.appendChild(d);
  });

  renderFotosPorCor();
}

function definirPrincipal(i){
  if(i <= 0) return;
  const u = imagensTemp.splice(i, 1)[0];
  imagensTemp.unshift(u);
  renderPreview();
  mostrarToast('⭐ Foto principal da vitrine atualizada!', 'ok');
}

function removerImg(i){
  const url = urlLimpa(imagensTemp[i]);
  imagensTemp.splice(i, 1);
  if(url){
    Object.keys(variacoesTemp).forEach(function(c){
      const k = (variacoesTemp[c] || []).indexOf(url);
      if(k > -1) variacoesTemp[c].splice(k, 1);
      if(!variacoesTemp[c].length) delete variacoesTemp[c];
    });
  }
  renderPreview();
}

function mostrarMsg(txt, ok){
  const m = document.getElementById('subMsg');
  if(!m) return;
  m.className = 'sub-msg ' + (ok ? 'ok' : 'erro');
  m.textContent = txt;
  setTimeout(() => { m.className = 'sub-msg'; m.textContent = ''; }, 4000);
}

function lerEspecificacao(){
  return {
    material: document.getElementById('fMaterial').value || '',
    altura: parseFloat(document.getElementById('fAltura').value) || null,
    largura: parseFloat(document.getElementById('fLargura').value) || null,
    profundidade: parseFloat(document.getElementById('fProfundidade').value) || null,
    peso: parseFloat(document.getElementById('fPeso').value) || null
  };
}

/* ============================================================
   SALVAR
   ============================================================ */
async function salvarProduto(){
  const nome = document.getElementById('fNome').value.trim();
  if(!nome){ mostrarToast('Digite o nome do produto.', 'erro'); return; }

  const preco = parseFloat(document.getElementById('fPreco').value) || 0;
  const promoOn = document.getElementById('fPromo').checked;
  const precoPromo = promoOn ? (parseFloat(document.getElementById('fPrecoPromo').value) || 0) : 0;

  if(promoOn && precoPromo <= 0){ mostrarToast('Informe um preço promocional válido.', 'erro'); return; }
  if(promoOn && preco > 0 && precoPromo >= preco){ mostrarToast('O preço promocional deve ser MENOR que o preço cheio.', 'erro'); return; }

  /* Trava de segurança: nunca apagar todas as fotos por acidente */
  if(imagensTemp.length === 0 && editandoId){
    const orig = produtos.find(x => x.id === editandoId);
    if(orig && (orig.imagens || []).length){
      if(!confirm('Atenção: este produto tinha ' + orig.imagens.length + ' foto(s) e você está salvando sem nenhuma imagem.\n\nDeseja continuar mesmo assim?')) return;
    }
  }

  const btn = document.getElementById('btnSalvar');
  btn.disabled = true; btn.textContent = 'Salvando...';

  const esp = lerEspecificacao();
  const slugCampo = document.getElementById('fSlug') ? document.getElementById('fSlug').value.trim() : '';
  const descBase = document.getElementById('fDesc').value;

  const dados = {
    nome: nome,
    slug: slugCampo || gerarSlug(nome),
    descricao: montarDescricaoComMeta(descBase),
    preco: preco,
    estoque: parseInt(document.getElementById('fEstoque').value) || 0,
    categoria: document.getElementById('fCategoria').value,
    cores: coresAtuais(),
    imagens: imagensTemp.map(urlLimpa),
    destaque: document.getElementById('fDestaque').checked,
    ativo: document.getElementById('fAtivo').checked,
    promo: promoOn,
    precoPromo: precoPromo,
    material: esp.material,
    altura: esp.altura,
    largura: esp.largura,
    profundidade: esp.profundidade,
    peso: esp.peso
  };

  const tinhaMeta = variacoesTemp && Object.keys(variacoesTemp).length;

  try{
    if(editandoId){
      await api('/loja/produtos/' + editandoId, 'PUT', dados);
    }else{
      await api('/loja/produtos', 'POST', dados);
    }
    fecharForm();
    await carregar();

    /* Confere se a meta voltou do servidor */
    if(tinhaMeta){
      var salvo = produtos.find(function(x){ return x.slug === dados.slug; });
      if(salvo && lerVariacoesDaDescricao(salvo.descricao)){
        mostrarToast('✅ Produto salvo com os vínculos de cor!', 'ok');
      }else{
        mostrarToast('⚠️ Produto salvo, mas o vínculo de cor não voltou. Verifique com o suporte.', 'erro');
      }
    }else{
      mostrarToast('✅ Produto salvo!', 'ok');
    }
  }catch(e){
    mostrarToast('Erro ao salvar: ' + e.message, 'erro');
  }

  btn.disabled = false; btn.textContent = '💾 Salvar produto';
}

async function excluirProduto(id){
  const p = produtos.find(x => x.id === id);
  if(!confirm('Excluir o produto "' + (p ? p.nome : '') + '"? Essa ação não pode ser desfeita.')) return;
  try{
    await api('/loja/produtos/' + id, 'DELETE');
    await carregar();
    mostrarToast('🗑️ Produto excluído.', 'ok');
  }catch(e){
    mostrarToast('Erro ao excluir: ' + e.message, 'erro');
  }
}

/* ============================================================
   MESCLAR
   ============================================================ */
function toggleMesclar(){
  mesclando = !mesclando;
  selecionados = [];
  if(mesclando && modoLote){
    modoLote = false;
    document.getElementById('btnLote').textContent = '☑️ Selecionar';
    document.getElementById('btnLote').classList.remove('btn-laranja');
    atualizarBarraLote();
  }
  document.getElementById('formArea').innerHTML = '';
  editandoId = null;
  imagensTemp = [];

  if(mesclando){
    document.getElementById('tituloLista').textContent = 'Selecione os produtos para mesclar';
    document.getElementById('btnMesclar').textContent = '✕ Cancelar';
    document.getElementById('barraMesclar').classList.remove('hidden');
  }else{
    document.getElementById('tituloLista').textContent = 'Produtos da loja';
    document.getElementById('btnMesclar').textContent = '🔗 Mesclar';
    document.getElementById('barraMesclar').classList.add('hidden');
  }
  atualizarBarraMesclar();
  renderGrade();
}

function atualizarBarraMesclar(){
  const sel = document.getElementById('selPrincipal');
  const ct = document.getElementById('ctSel');
  if(!sel) return;
  ct.textContent = '(' + selecionados.length + ')';
  sel.innerHTML = '';
  selecionados.forEach(id => {
    const p = produtos.find(x => x.id === id);
    if(p){
      const o = document.createElement('option');
      o.value = id;
      o.textContent = p.nome + (p.cores && p.cores.length ? '  ·  ' + p.cores.join(', ') : '');
      sel.appendChild(o);
    }
  });
}

async function mesclarSelecionados(){
  if(selecionados.length < 2){
    mostrarToast('Selecione pelo menos 2 produtos para mesclar.', 'erro');
    return;
  }
  const sel = document.getElementById('selPrincipal');
  const principalId = sel.value;
  const principal = produtos.find(x => x.id === principalId);
  if(!principal){ mostrarToast('Selecione o produto principal.', 'erro'); return; }

  const secundarios = selecionados
    .filter(id => id !== principalId)
    .map(id => produtos.find(x => x.id === id))
    .filter(Boolean);

  if(!secundarios.length){
    mostrarToast('Selecione pelo menos 2 produtos diferentes.', 'erro');
    return;
  }

  if(!confirm('Mesclar ' + (secundarios.length + 1) + ' produtos em "' + principal.nome + '"?\n\nFotos e cores serão unidas no produto principal, o estoque será somado e os demais produtos serão excluídos.')) return;

  let imagens = (principal.imagens || []).map(urlLimpa);
  let cores = (principal.cores || []).slice();
  let metaCor = {};   /* cor → [índices no array final de imagens] */

  /* 1ª passada: empilha imagens na ordem final */
  [principal].concat(secundarios).forEach(function(prod){
    (prod.imagens || []).forEach(function(raw){
      var limpa = urlLimpa(raw);
      if(imagens.indexOf(limpa) === -1) imagens.push(limpa);
    });
    (prod.cores || []).forEach(function(c){ if(cores.indexOf(c) === -1) cores.push(c); });
  });

  /* 2ª passada: traduz a meta de cada produto para índices do array final */
  [principal].concat(secundarios).forEach(function(prod){
    var mat = lerVariacoesDaDescricao(prod.descricao);
    if(!mat) return;
    var imgsProd = (prod.imagens || []).map(urlLimpa);
    Object.keys(mat).forEach(function(c){
      if(!metaCor[c]) metaCor[c] = [];
      (mat[c] || []).forEach(function(i){
        var u = imgsProd[i];
        var pos = imagens.indexOf(u);
        if(pos > -1 && metaCor[c].indexOf(pos) === -1) metaCor[c].push(pos);
      });
    });
  });

  var descricaoFinal = descricaoLimpa(principal.descricao || '');
  if(Object.keys(metaCor).length){
    descricaoFinal += '|' + MARCA_VAR + encodeURIComponent(JSON.stringify(metaCor));
  }

  const dados = {
    nome: principal.nome,
    slug: principal.slug || gerarSlug(principal.nome),
    descricao: descricaoFinal,
    preco: principal.preco,
    estoque: (parseInt(principal.estoque) || 0) + secundarios.reduce((a, s) => a + (parseInt(s.estoque) || 0), 0),
    categoria: principal.categoria || 'outros',
    cores: cores,
    imagens: imagens,
    destaque: principal.destaque || false,
    ativo: principal.ativo,
    promo: principal.promo || false,
    precoPromo: principal.precoPromo || 0,
    material: principal.material || '',
    altura: principal.altura != null ? principal.altura : null,
    largura: principal.largura != null ? principal.largura : null,
    profundidade: principal.profundidade != null ? principal.profundidade : null,
    peso: principal.peso != null ? principal.peso : null
  };

  try{
    await api('/loja/produtos/' + principalId, 'PUT', dados);
    for(const s of secundarios){
      await api('/loja/produtos/' + s.id, 'DELETE');
    }
    mesclando = false;
    selecionados = [];
    document.getElementById('btnMesclar').textContent = '🔗 Mesclar';
    document.getElementById('barraMesclar').classList.add('hidden');
    document.getElementById('tituloLista').textContent = 'Produtos da loja';
    await carregar();
    mostrarToast('✅ Produtos mesclados em "' + principal.nome + '"!', 'ok');
  }catch(e){
    mostrarToast('Erro ao mesclar: ' + e.message, 'erro');
  }
}

/* ============================================================
   FERRAMENTAS: REOTIMIZAR FOTOS / GIFS → VÍDEO
   ============================================================ */
var reotimizando = false;

function injetarBotoesFerramentas(){
  if(!document.getElementById('btnReotimizar')){
    var btn = document.createElement('button');
    btn.id = 'btnReotimizar';
    btn.type = 'button';
    btn.textContent = '⚡ Reotimizar fotos';
    btn.title = 'Converte todas as fotos da loja para WebP e reduz o peso do site';
    btn.style.cssText = 'background:#f26522;border:none;color:#fff;padding:10px 16px;border-radius:8px;font-weight:700;font-size:13px;cursor:pointer;font-family:inherit;white-space:nowrap;';
    btn.onclick = reotimizarTodasImagens;

    var alvo = document.getElementById('btnNoturno');
    if(alvo && alvo.parentNode){
      alvo.parentNode.insertBefore(btn, alvo.nextSibling);
    }else{
      var alvo2 = document.getElementById('btnLote');
      if(alvo2 && alvo2.parentNode) alvo2.parentNode.insertBefore(btn, alvo2);
      else {
        var painel = document.getElementById('painel');
        if(painel) painel.insertBefore(btn, painel.firstChild);
      }
    }
  }

  if(!document.getElementById('btnReotimizarMidia')){
    var btn2 = document.createElement('button');
    btn2.id = 'btnReotimizarMidia';
    btn2.type = 'button';
    btn2.textContent = '🎞️ GIFs → vídeo';
    btn2.title = 'Converte os GIFs antigos em WebM em loop, sem som';
    btn2.style.cssText = 'background:#0f7a44;border:none;color:#fff;padding:10px 16px;border-radius:8px;font-weight:700;font-size:13px;cursor:pointer;font-family:inherit;white-space:nowrap;';
    btn2.onclick = reotimizarMidia;

    var base = document.getElementById('btnReotimizar');
    if(base && base.parentNode) base.parentNode.insertBefore(btn2, base.nextSibling);
  }
}

function _painelReotimizar(titulo){
  if(document.getElementById('reoptOverlay')) return;
  var ov = document.createElement('div');
  ov.id = 'reoptOverlay';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(15,30,61,.62);backdrop-filter:blur(3px);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px;';
  ov.innerHTML =
    '<div style="background:#fff;border-radius:18px;max-width:470px;width:100%;padding:28px 24px;box-shadow:0 20px 60px rgba(15,30,61,.35);font-family:inherit;">' +
      '<div style="font-size:18px;font-weight:800;color:#0f1e3d;margin-bottom:6px;">' + esc(titulo || 'Reotimizar') + '</div>' +
      '<div id="reoptStatus" style="font-size:13px;color:#5a6472;line-height:1.6;margin-bottom:14px;">Preparando…</div>' +
      '<div style="height:10px;background:#eef1f6;border-radius:20px;overflow:hidden;margin-bottom:14px;">' +
        '<div id="reoptBar" style="height:100%;width:0%;background:linear-gradient(90deg,#f26522,#ff8a3d);transition:width .25s;"></div>' +
      '</div>' +
      '<div id="reoptLog" style="font-size:11.5px;color:#8a94a8;max-height:130px;overflow-y:auto;line-height:1.55;font-family:monospace;"></div>' +
      '<div id="reoptAcoes" style="margin-top:18px;display:none;">' +
        '<button type="button" id="reoptFechar" style="width:100%;padding:12px;border:none;border-radius:10px;background:#0f1e3d;color:#fff;font-weight:700;font-size:14px;cursor:pointer;font-family:inherit;">Fechar</button>' +
      '</div>' +
    '</div>';
  document.body.appendChild(ov);
  document.getElementById('reoptFechar').onclick = function(){
    var o = document.getElementById('reoptOverlay');
    if(o) o.remove();
  };
}

function _reoptStatus(txt){
  var el = document.getElementById('reoptStatus');
  if(el) el.textContent = txt;
}

function _reoptBarra(pct){
  var el = document.getElementById('reoptBar');
  if(el) el.style.width = Math.max(0, Math.min(100, pct)) + '%';
}

function _reoptLog(txt){
  var box = document.getElementById('reoptLog');
  if(!box) return;
  var linha = document.createElement('div');
  linha.textContent = txt;
  box.appendChild(linha);
  box.scrollTop = box.scrollHeight;
}

function _reoptFim(titulo, logFinal){
  _reoptStatus(titulo);
  _reoptBarra(100);
  if(logFinal) _reoptLog(logFinal);
  var ac = document.getElementById('reoptAcoes');
  if(ac) ac.style.display = 'block';
}

function baixarImagemComoFile(url){
  return fetch(url, { mode: 'cors', cache: 'no-store' })
    .then(function(r){
      if(!r.ok) throw new Error('HTTP ' + r.status);
      return r.blob();
    })
    .then(function(blob){
      var nome = String(url).split('?')[0].split('/').pop() || 'foto.jpg';
      return new File([blob], nome, { type: blob.type || 'image/jpeg' });
    });
}

async function subirImagemOtimizada(arq){
  return await subirArquivo(arq);
}

async function reotimizarTodasImagens(){
  if(reotimizando) return;

  var totalFotos = produtos.reduce(function(a, p){ return a + ((p.imagens || []).length); }, 0);
  if(!totalFotos){
    mostrarToast('Nenhuma foto encontrada para reotimizar.', 'erro');
    return;
  }

  var jaWebp = produtos.reduce(function(a, p){
    return a + (p.imagens || []).filter(function(u){ return /\.webp($|\?)/i.test(urlLimpa(u)); }).length;
  }, 0);
  var videos = produtos.reduce(function(a, p){
    return a + (p.imagens || []).filter(urlEhVideo).length;
  }, 0);

  var msg = 'Reotimizar TODAS as fotos da loja para WebP?\n\n' +
            '• ' + totalFotos + ' foto(s) no catálogo\n' +
            '• ' + jaWebp + ' já estão em WebP e serão puladas\n' +
            (videos ? '• ' + videos + ' vídeo(s) serão pulados\n' : '') +
            '\nCada foto é baixada, convertida e enviada de novo.\n' +
            'Pode levar vários minutos. Não feche esta aba.';
  if(!confirm(msg)) return;

  reotimizando = true;
  _painelReotimizar('⚡ Reotimizar fotos');
  _reoptBarra(0);
  _reoptStatus('Iniciando…');

  var feitas = 0, convertidas = 0, puladas = 0, falhas = 0, produtosAlterados = 0;

  try{
    for(var pi = 0; pi < produtos.length; pi++){
      var p = produtos[pi];
      var imgs = (p.imagens || []).map(urlLimpa);
      if(!imgs.length) continue;

      _reoptStatus('Produto ' + (pi + 1) + ' de ' + produtos.length + ' · ' + p.nome);

      var novas = imgs.slice();
      var mudouProduto = false;

      for(var ii = 0; ii < imgs.length; ii++){
        var antiga = imgs[ii];
        feitas++;

        if(/\.webp($|\?)/i.test(antiga) || urlEhVideo(antiga)){
          puladas++;
          _reoptBarra((feitas / totalFotos) * 100);
          continue;
        }

        _reoptLog('→ ' + p.nome + ' · foto ' + (ii + 1) + '/' + imgs.length);

        try{
          var file = await baixarImagemComoFile(antiga);
          var comp = await comprimirImagem(file);
          var novaUrl = await subirImagemOtimizada(comp);

          if(novaUrl && novaUrl !== antiga){
            novas[ii] = novaUrl;
            mudouProduto = true;
            convertidas++;
            _reoptLog('   ✓ ok');
          }else{
            puladas++;
            _reoptLog('   · sem alteração');
          }
        }catch(e){
          falhas++;
          _reoptLog('   ✗ ' + (e.message || 'erro'));
          /* mantém a original nesta posição — a ordem nunca muda */
        }

        _reoptBarra((feitas / totalFotos) * 100);
      }

      if(mudouProduto){
        try{
          await api('/loja/produtos/' + p.id, 'PUT', {
            nome: p.nome,
            slug: p.slug || gerarSlug(p.nome),
            descricao: p.descricao || '',
            preco: p.preco,
            estoque: p.estoque,
            categoria: p.categoria || 'outros',
            cores: p.cores || [],
            imagens: novas,
            destaque: p.destaque || false,
            ativo: p.ativo,
            promo: p.promo || false,
            precoPromo: p.promo ? (p.precoPromo || 0) : 0,
            material: p.material || '',
            altura: p.altura != null ? p.altura : null,
            largura: p.largura != null ? p.largura : null,
            profundidade: p.profundidade != null ? p.profundidade : null,
            peso: p.peso != null ? p.peso : null
          });
          p.imagens = novas;
          produtosAlterados++;
          _reoptLog('   ✅ produto atualizado');
        }catch(e){
          falhas++;
          _reoptLog('   ✗ erro ao salvar produto: ' + (e.message || 'erro'));
        }
      }
    }

    _reoptFim('Concluído.', '✅ ' + convertidas + ' convertida(s) · ' + puladas + ' pulada(s) · ❌ ' + falhas + ' falha(s) · ' + produtosAlterados + ' produto(s) atualizado(s)');

    if(convertidas){
      mostrarToast('✅ ' + convertidas + ' foto(s) convertidas para WebP!', 'ok');
      await carregar();
    }else if(falhas){
      mostrarToast('⚠️ Nenhuma foto convertida. ' + falhas + ' falha(s).', 'erro');
    }else{
      mostrarToast('Tudo já estava otimizado.', 'ok');
    }
  }catch(e){
    _reoptFim('Interrompido.', '❌ ' + (e.message || 'erro inesperado'));
    mostrarToast('Reotimização interrompida: ' + e.message, 'erro');
  }

  reotimizando = false;
}

/* ============================================================
   REOTIMIZAR GIFs ANTIGOS → WEBM
   ============================================================ */
async function reotimizarMidia(){
  if(reotimizando) return;

  var alvos = [];
  produtos.forEach(function(p){
    (p.imagens || []).forEach(function(u, i){
      var limpa = urlLimpa(u);
      if(/\.gif($|\?)/i.test(limpa)) alvos.push({ prod: p, indice: i, url: limpa });
    });
  });

  if(!alvos.length){
    mostrarToast('Nenhum GIF no catálogo. Tudo já está em vídeo.', 'ok');
    return;
  }
  if(typeof ImageDecoder === 'undefined' || !mimeWebmSuportado()){
    mostrarToast('Este navegador não converte GIF. Use Chrome ou Edge.', 'erro');
    return;
  }
  if(!confirm('Converter ' + alvos.length + ' GIF(s) para WebM (loop sem som)?\n\nO peso cai cerca de 90%. Não feche a aba.')) return;

  reotimizando = true;
  _painelReotimizar('🎞️ GIFs → vídeo');
  _reoptBarra(0);
  _reoptStatus('Iniciando…');

  var convertidos = 0, falhas = 0, produtosAlterados = 0;
  var tocados = {};

  try{
    for(var a = 0; a < alvos.length; a++){
      var alvo = alvos[a];
      _reoptStatus('GIF ' + (a + 1) + ' de ' + alvos.length);
      _reoptLog('→ ' + alvo.prod.nome + ' · ' + alvo.url.split('/').pop());

      try{
        var file = await baixarImagemComoFile(alvo.url);
        var webm = await gifParaWebm(file);
        var nova = await subirImagemOtimizada(webm);
        if(!nova) throw new Error('upload vazio');

        alvo.prod.imagens[alvo.indice] = nova;
        tocados[alvo.prod.id] = alvo.prod;
        convertidos++;
        _reoptLog('   ✓ ' + (webm.size / 1024).toFixed(0) + ' kB');
      }catch(e){
        falhas++;
        _reoptLog('   ✗ ' + (e.message || 'erro'));
      }

      _reoptBarra(((a + 1) / alvos.length) * 100);
    }

    for(var id in tocados){
      var p = tocados[id];
      try{
        await api('/loja/produtos/' + p.id, 'PUT', {
          nome: p.nome,
          slug: p.slug || gerarSlug(p.nome),
          descricao: p.descricao || '',
          preco: p.preco,
          estoque: p.estoque,
          categoria: p.categoria || 'outros',
          cores: p.cores || [],
          imagens: (p.imagens || []).map(urlLimpa),
          destaque: p.destaque || false,
          ativo: p.ativo,
          promo: p.promo || false,
          precoPromo: p.promo ? (p.precoPromo || 0) : 0,
          material: p.material || '',
          altura: p.altura != null ? p.altura : null,
          largura: p.largura != null ? p.largura : null,
          profundidade: p.profundidade != null ? p.profundidade : null,
          peso: p.peso != null ? p.peso : null
        });
        produtosAlterados++;
      }catch(e){
        falhas++;
        _reoptLog('   ✗ salvar ' + p.nome + ': ' + e.message);
      }
    }

    _reoptFim('Concluído.', '🎞️ ' + convertidos + ' convertido(s) · ❌ ' + falhas + ' falha(s) · ' + produtosAlterados + ' produto(s) atualizado(s)');

    if(convertidos){
      mostrarToast('✅ ' + convertidos + ' GIF(s) viraram vídeo!', 'ok');
      await carregar();
    }else{
      mostrarToast('Nenhum GIF convertido.', 'erro');
    }
  }catch(e){
    _reoptFim('Interrompido.', '❌ ' + (e.message || 'erro'));
  }

  reotimizando = false;
}

/* ============================================================
   DRAG & DROP
   ============================================================ */
document.addEventListener('dragover', function(e){
  const area = e.target.closest('.upload-area');
  if(area){ e.preventDefault(); area.style.borderColor = '#f26522'; area.style.background = '#fff8f4'; }
});

document.addEventListener('dragleave', function(e){
  const area = e.target.closest('.upload-area');
  if(area){ area.style.borderColor = '#c6cfdd'; area.style.background = ''; }
});

document.addEventListener('drop', function(e){
  const area = e.target.closest('.upload-area');
  if(!area) return;
  e.preventDefault(); e.stopPropagation();
  area.style.borderColor = '#c6cfdd'; area.style.background = '';
  const files = e.dataTransfer && e.dataTransfer.files;
  if(files && files.length) enviarFotos(files);
});

/* ============================================================
   INICIALIZAÇÃO
   ============================================================ */
if(token) entrar();

function irParaAdmin(){
  const t = lerTokenGlobal();
  if(t) guardarTokenGlobal(t);
  window.location.href = 'admin.html';
}

/* ============================================================
   COMPARTILHAR PRODUTO NO INSTAGRAM STORIES
   ============================================================ */
let produtoStoryAtual = null;
let storyProdutoBlobUrl = null;

/* ============================================================
   STORY — MÍDIA DE PRODUTO (imagem / GIF / vídeo)  [v2]
   Correções desta versão:
   - vídeo só é aceito quando realmente está reproduzindo
   - re-play automático a cada quadro (fim do frame congelado)
   - videoWidth/videoHeight lidos no loadedmetadata
   - detecta canvas contaminado por CORS e avisa em vez de gerar preto
   - fallback para poster/imagem se o vídeo falhar
   ============================================================ */
/* Duração do vídeo do Story. */
var STORY_DURACAO_PADRAO = 7;
var STORY_DURACAO_SEG = STORY_DURACAO_PADRAO;
var STORY_DURACAO_MAX = 20;
var STORY_FPS = 30;

/* Qualidade: 14 Mbps em 1080x1920 dá ~3,5 MB/s.
   8 Mbps era baixo demais e o Android entregava ~2 Mbps reais. */
var STORY_BITRATE_MBPS = 14;

/* Keyframe a cada 1s. Sem isso o Instagram corta no primeiro keyframe. */
var STORY_KEYFRAME_MS = 1000;

var STORY_TIMEOUT_MIDIA_MS = 15000;

/* ============================================================
   STORY — ESCOLHA DE MÍDIA POR CONTEXTO
   modo 'card'  → PNG do card: usa FOTO (nunca vídeo)
   modo ausente → vídeo: mantém vídeo > GIF > imagem
   ============================================================ */
function storyMidiaDoCard(p, modo){
  if(modo !== 'card') return storyEscolherMidia(p);
  var urls = (p && p.imagens) ? p.imagens.map(urlLimpa) : [];
  var i, u;
  /* 1ª escolha: foto real (ignora vídeo e GIF) */
  for(i = 0; i < urls.length; i++){
    u = urls[i];
    if(u && !urlEhVideo(u) && !/\.gif(\?|#|$)/i.test(u)) return { url: u, tipo: 'imagem' };
  }
  /* 2ª escolha: GIF — no PNG entra o primeiro quadro, como imagem */
  for(i = 0; i < urls.length; i++){
    u = urls[i];
    if(u && !urlEhVideo(u)) return { url: u, tipo: 'imagem' };
  }
  /* 3ª escolha: só existe vídeo — usa o frame do vídeo */
  for(i = 0; i < urls.length; i++){
    u = urls[i];
    if(u && urlEhVideo(u)) return { url: u, tipo: 'video' };
  }
  return { url: null, tipo: 'none' };
}

function storyCarregarImagem(src){
  return new Promise(function(resolve, reject){
    var img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = function(){ resolve(img); };
    img.onerror = function(){ reject(new Error('img')); };
    img.src = src;
  });
}

/* ---------- VÍDEO ---------- */
function storyCarregarVideo(src, tentativaCors){
  var comCors = (tentativaCors !== false);
  return new Promise(function(resolve, reject){
    var v = document.createElement('video');
    if(comCors) v.crossOrigin = 'anonymous';
    v.muted = true;
    v.defaultMuted = true;
    v.loop = true;
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.setAttribute('webkit-playsinline', '');
    v.setAttribute('muted', '');
    v.preload = 'auto';

    var finalizado = false;
    var timer = setTimeout(function(){ falhar(new Error('timeout ao abrir o vídeo')); }, STORY_TIMEOUT_MIDIA_MS);

    function limpar(){
      clearTimeout(timer);
    }
    function falhar(e){
      if(finalizado) return;
      finalizado = true;
      limpar();
      try{ v.removeAttribute('src'); v.load(); }catch(_){}
      reject(e);
    }
    function sucesso(){
      if(finalizado) return;
      if(!v.videoWidth || !v.videoHeight){
        falhar(new Error('vídeo sem dimensão'));
        return;
      }
      finalizado = true;
      limpar();
      resolve(v);
    }

    v.addEventListener('loadedmetadata', function(){
      /* ainda não dá para desenhar: espera o primeiro frame */
      if(v.readyState >= 2){ tocar(); }
    });
    v.addEventListener('loadeddata', tocar);

    function tocar(){
      if(finalizado) return;
      if(!v.videoWidth || !v.videoHeight) return;
      var p;
      try{ p = v.play(); }catch(e){ p = null; }
      if(p && typeof p.then === 'function'){
        p.then(sucesso).catch(function(){
          /* autoplay barrado: o adapter re-tenta durante a gravação,
             mas só vale continuar se já existe frame decodificado */
          if(v.readyState >= 2) sucesso();
          else falhar(new Error('autoplay bloqueado'));
        });
      }else{
        sucesso();
      }
    }

    v.addEventListener('error', function(){
      falhar(new Error(comCors ? 'erro de CORS/vídeo' : 'formato de vídeo não suportado'));
    });

    v.src = src;
    try{ v.load(); }catch(_){}
  }).catch(function(e){
    /* se falhou com CORS, tenta sem — pode ser só header faltando no bucket.
       O canvas vai ficar contaminado, então só usamos como último recurso. */
    if(comCors) return storyCarregarVideo(src, false);
    throw e;
  });
}

/* ---------- GIF ---------- */
function storyDecodificarGif(src){
  return new Promise(function(resolve, reject){
    if(typeof ImageDecoder === 'undefined'){ reject(new Error('sem ImageDecoder')); return; }
    fetch(src, { mode: 'cors', cache: 'force-cache' })
      .then(function(r){ if(!r.ok) throw new Error('http ' + r.status); return r.arrayBuffer(); })
      .then(function(buf){
        var dec = new ImageDecoder({ data: buf, type: 'image/gif' });
        dec.tracks.ready.then(function(){
          var info = dec.tracks.selectedTrack;
          var total = info ? info.frameCount : 0;
          var frames = [];
          var acumulado = 0;
          function passo(i){
            if(i >= total || acumulado >= STORY_DURACAO_SEG){
              resolve({ frames: frames, duracao: acumulado });
              return;
            }
            dec.decode({ frameIndex: i, completeFramesOnly: true })
              .then(function(r){
                var im = r.image;
                var seg = (im.duration || 100000) / 1e6;
                if(!(seg > 0)) seg = 0.1;
                frames.push({ img: im, seg: seg });
                acumulado += seg;
                passo(i + 1);
              })
              .catch(function(){ resolve({ frames: frames, duracao: acumulado }); });
          }
          if(!total){ reject(new Error('GIF vazio')); return; }
          passo(0);
        }).catch(reject);
      })
      .catch(reject);
  });
}

/* ---------- adaptadores ---------- */
function storyMidiaImagem(img){
  return {
    tipo: 'imagem', animado: false,
    largura: img.width, altura: img.height,
    garantirPlay: function(){},
    desenhar: function(ctx, x, y, w, h, t){
      var k = 1 + 0.05 * (Math.min(t || 0, STORY_DURACAO_SEG) / STORY_DURACAO_SEG);
      var dw = w * k, dh = h * k;
      ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    },
    desenharFundo: function(ctx, x, y, w, h){
      var esc = Math.max(w / img.width, h / img.height);
      var dw = img.width * esc, dh = img.height * esc;
      ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    },
    dispose: function(){}
  };
}

function storyMidiaGif(g){
  var f0 = g.frames[0].img;
  var w = f0.displayWidth || f0.codedWidth;
  var h = f0.displayHeight || f0.codedHeight;
  var dur = g.duracao > 0 ? g.duracao : 1;
  function quadro(t){
    var alvo = ((t || 0) % dur);
    var acc = 0;
    for(var i = 0; i < g.frames.length; i++){
      acc += g.frames[i].seg;
      if(alvo < acc) return g.frames[i].img;
    }
    return g.frames[g.frames.length - 1].img;
  }
  return {
    tipo: 'gif', animado: true,
    largura: w, altura: h,
    garantirPlay: function(){},
    desenhar: function(ctx, x, y, ww, hh, t){
      try{ ctx.drawImage(quadro(t), x, y, ww, hh); }catch(e){}
    },
    desenharFundo: function(ctx, x, y, ww, hh, t){
      try{ ctx.drawImage(quadro(t), x, y, ww, hh); }catch(e){}
    },
    dispose: function(){
      g.frames.forEach(function(f){ try{ f.img.close(); }catch(e){} });
    }
  };
}

function storyMidiaVideo(v){
  var w = v.videoWidth || 720;
  var h = v.videoHeight || 720;

  function garantirPlay(){
    /* religa o vídeo quando chega ao fim — assim 3 s de origem
       preenchem 10 s de card, repetindo quantas vezes precisar */
    var dur = isFinite(v.duration) ? v.duration : 0;
    if(dur > 0){
      if(v.ended || v.currentTime >= dur - 0.06){
        try{ v.currentTime = 0; }catch(e){}
      }
    }else if(v.ended){
      try{ v.currentTime = 0; }catch(e){}
    }
    if(v.paused){
      var p;
      try{ p = v.play(); }catch(e){ p = null; }
      if(p && typeof p.catch === 'function') p.catch(function(){});
    }
  }

  return {
    tipo: 'video', animado: true,
    elemento: v,
    largura: w, altura: h,
    garantirPlay: garantirPlay,
    reiniciar: function(){
      try{ v.currentTime = 0; }catch(e){}
      garantirPlay();
    },
    desenhar: function(ctx, x, y, ww, hh){
      garantirPlay();
      try{ ctx.drawImage(v, x, y, ww, hh); }catch(e){}
    },
    desenharFundo: function(ctx, x, y, ww, hh){
      garantirPlay();
      try{ ctx.drawImage(v, x, y, ww, hh); }catch(e){}
    },
    dispose: function(){
      try{ v.pause(); }catch(e){}
      try{ v.removeAttribute('src'); v.load(); }catch(e){}
    }
  };
}

/* ============================================================
   STORY — SELEÇÃO DE MÍDIA
   Regra: vídeo > GIF > imagem. Procura o vídeo em QUALQUER campo
   do produto, não só em imagens[0].
   ============================================================ */
var STORY_EXT_VIDEO = /\.(webm|mp4|mov|m4v|ogv|ogg)(\?|#|$)/i;
var STORY_EXT_IMG   = /\.(jpe?g|png|webp|avif|bmp)(\?|#|$)/i;

function storyListaUrls(obj, saida){
  var urls = saida || [];
  function push(v){
    if(!v) return;
    if(typeof v === 'string'){
      if(/^(https?:|\/\/|data:)/i.test(v.trim())) urls.push(v.trim());
      return;
    }
    if(Array.isArray(v)){ v.forEach(push); return; }
    if(typeof v === 'object'){
      ['url','src','arquivo','file','caminho','href','publicUrl','public_url','path']
        .forEach(function(k){ if(v[k]) push(v[k]); });
    }
  }
  if(!obj) return urls;
  [
    /* campos de vídeo primeiro */
    'video','videoUrl','video_url','videoPrincipal','video_story','storyVideo',
    'midia','midiaUrl','midia_url','webm','mp4','arquivoVideo','arquivos',
    /* depois imagem/gif */
    'imagens','imagem','imagemUrl','imagem_url','fotos','galeria','thumbnail','capa'
  ].forEach(function(k){ push(obj[k]); });
  return urls;
}

function storyEscolherMidia(p){
  var urls = storyListaUrls(p);
  var video = null, gif = null, img = null, desconhecido = null;

  for(var i = 0; i < urls.length; i++){
    var u = urlLimpa(urls[i]);
    if(video) continue;
    if(STORY_EXT_VIDEO.test(u)){ video = u; continue; }
    if(/\.gif(\?|#|$)/i.test(u)){ if(!gif) gif = u; continue; }
    if(STORY_EXT_IMG.test(u)){ if(!img) img = u; continue; }
    if(!desconhecido) desconhecido = u;
  }

  if(video) return { url: video, tipo: 'video' };
  if(gif)   return { url: gif,   tipo: 'gif' };
  if(img)   return { url: img,   tipo: 'imagem' };

  /* sem extensão reconhecível: tenta vídeo primeiro, o loader cai para imagem */
  if(desconhecido) return { url: desconhecido, tipo: 'auto' };
  return { url: null, tipo: 'none' };
}

/* diagnóstico — rode no console do admin: storyDebugMidia() */
function storyDebugMidia(){
  if(!produtoStoryAtual){ console.log('Abra o Story de um produto primeiro.'); return; }
  var todas = storyListaUrls(produtoStoryAtual);
  var escolha = storyEscolherMidia(produtoStoryAtual);
  console.table(todas.map(function(u){
    return {
      url: u,
      video: STORY_EXT_VIDEO.test(u),
      gif: /\.gif(\?|#|$)/i.test(u),
      imagem: STORY_EXT_IMG.test(u)
    };
  }));
  console.log('ESCOLHIDA →', escolha.tipo, escolha.url);
  return escolha;
}

function storyCarregarMidia(url, tipoDica){
  var vazio = {
    tipo: 'none', animado: false, largura: 0, altura: 0,
    garantirPlay: function(){}, desenhar: function(){}, desenharFundo: null,
    dispose: function(){}
  };
  if(!url) return Promise.resolve(vazio);

  var limpa = urlLimpa(url);

  if(tipoDica === 'gif' || /\.gif(\?|#|$)/i.test(limpa)){
    /* ... bloco GIF igual ao atual ... */
  }

  if(tipoDica === 'video' || tipoDica === 'auto' || urlEhVideo(limpa)){
    return storyCarregarVideo(limpa)
      .then(storyMidiaVideo)
      .catch(function(){
        if(tipoDica !== 'auto') return storyCarregarImagem(limpa).then(storyMidiaImagem).catch(function(){ return vazio; });
        /* 'auto' sem extensão: se não é vídeo, tenta imagem */
        return storyCarregarImagem(limpa).then(storyMidiaImagem).catch(function(){ return vazio; });
      });
  }

  if(urlEhVideo(limpa)){
    return storyCarregarVideo(limpa)
      .then(storyMidiaVideo)
      .catch(function(){
        /* último recurso: usa a imagem/poster para não gravar tela vazia */
        return storyCarregarImagem(limpa)
          .then(storyMidiaImagem)
          .catch(function(){ return vazio; });
      });
  }

  return storyCarregarImagem(limpa)
    .then(storyMidiaImagem)
    .catch(function(){ return vazio; });
}

/* ============================================================
   STORY — DESENHO DO CARD
   ============================================================ */
function storyQuebrarLinhas(ctx, texto, maxLargura){
  var palavras = String(texto || '').split(/\s+/);
  var linhas = [];
  var atual = '';
  for(var i = 0; i < palavras.length; i++){
    var teste = atual ? atual + ' ' + palavras[i] : palavras[i];
    if(ctx.measureText(teste).width > maxLargura && atual){
      linhas.push(atual);
      atual = palavras[i];
    }else{
      atual = teste;
    }
  }
  if(atual) linhas.push(atual);
  return linhas;
}

function storyPathArredondado(ctx, x, y, w, h, r){
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function storyNomeCategoria(cat){
  var c = String(cat || 'outros');
  return c.charAt(0).toUpperCase() + c.slice(1);
}

function storyDimensoes(p){
  var partes = [];
  var alt = parseFloat(p.altura) || 0;
  if(alt > 0) partes.push(String(alt).replace('.', ',') + ' cm');
  var peso = parseFloat(p.peso) || 0;
  if(peso > 0){
    var pesoTxt = peso >= 1000
      ? (peso / 1000).toFixed(2).replace('.', ',') + ' kg'
      : String(peso).replace('.', ',') + ' g';
    partes.push(pesoTxt);
  }
  return partes.join('  ·  ');
}

/* ===== SELOS DO STORY: ALTURA · PESO · MATERIAL ===== */
function storySelos(p){
  var out=[];
  var alt=parseFloat(p&&p.altura)||0;
  if(!(alt>0)){
    var comp=parseFloat(p&&p.profundidade!=null?p.profundidade:p&&p.comprimento)||0;
    if(comp>0) alt=comp;
  }
  if(alt>0) out.push({rot:'Altura',val:String(alt).replace('.',',')+' cm'});
  var peso=parseFloat(p&&p.peso)||0;
  if(peso>0){
    var ptxt=(peso>=1000)?((peso/1000).toFixed(2).replace('.',',')+' kg'):(Math.round(peso)+' g');
    out.push({rot:'Peso',val:ptxt});
  }
  var mat=String((p&&p.material)||'').trim().toUpperCase();
  if(mat) out.push({rot:'Material',val:mat});
  return out;
}


function storyDesenharQuadro(ctx, W, H, p, midia, imgLogo, t, cache){
  var preco      = parseFloat(p.preco) || 0;
  var precoPromo = parseFloat(p.precoPromo) || 0;
  var emPromo    = !!p.promo && precoPromo > 0 && precoPromo < preco;
  var precoFinal = emPromo ? precoPromo : preco;
  var desconto   = emPromo ? Math.round((1 - precoPromo / preco) * 100) : 0;
  var catTxt     = storyNomeCategoria(p.categoria);

  var g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#0f1e3d');
  g.addColorStop(0.55, '#16294f');
  g.addColorStop(1, '#1d3a6b');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  var rg = ctx.createRadialGradient(W * 0.85, H * 0.12, 0, W * 0.85, H * 0.12, W * 0.9);
  rg.addColorStop(0, 'rgba(242,101,34,0.26)');
  rg.addColorStop(1, 'rgba(242,101,34,0)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(255,255,255,0.045)';
  ctx.lineWidth = 1;
  for(var x = 0; x <= W; x += 60){ ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for(var y = 0; y <= H; y += 60){ ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

  var rx = 60, ry = 210, rw = W - 120, rh = 720, raio = 32;

  if(midia && midia.tipo !== 'none'){
    ctx.save();
    storyPathArredondado(ctx, rx, ry, rw, rh, raio);
    ctx.clip();
    if(cache && cache.fundo){
      ctx.drawImage(cache.fundo, rx, ry, rw, rh);
    }else if(midia.desenharFundo){
      midia.desenharFundo(ctx, rx, ry, rw, rh, t);
    }else{
      midia.desenhar(ctx, rx, ry, rw, rh, t);
    }
    ctx.fillStyle = 'rgba(10,20,40,0.58)';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.restore();

    var escC = Math.min(rw / midia.largura, rh / midia.altura);
    var dwC = midia.largura * escC;
    var dhC = midia.altura * escC;
    var dxC = rx + (rw - dwC) / 2;
    var dyC = ry + (rh - dhC) / 2;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 44;
    ctx.shadowOffsetY = 14;
    ctx.fillStyle = 'rgba(0,0,0,0)';
    storyPathArredondado(ctx, dxC, dyC, dwC, dhC, 20);
    ctx.fill();
    ctx.restore();

    ctx.save();
    storyPathArredondado(ctx, dxC, dyC, dwC, dhC, 20);
    ctx.clip();
    midia.desenhar(ctx, dxC, dyC, dwC, dhC, t);
    ctx.restore();

    ctx.save();
    storyPathArredondado(ctx, dxC, dyC, dwC, dhC, 20);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    /* ===== SELOS EMPILHADOS: ALTURA · PESO · MATERIAL ===== */
    var selosStory = storySelos(p);
    if(selosStory.length){
      var sX = rx + 22;
      var sY = ry + 22;
      var gapS = 10;
      var boxH = 92;
      selosStory.forEach(function(s){
        ctx.font = '800 34px Inter, Arial, sans-serif';
        var wVal = ctx.measureText(s.val).width;
        ctx.font = '800 19px Inter, Arial, sans-serif';
        var wRot = ctx.measureText(s.rot.toUpperCase()).width + 4;
        var boxW = Math.max(wVal, wRot) + 46;
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 16;
        ctx.shadowOffsetY = 4;
        var gradS = ctx.createLinearGradient(sX, sY, sX + boxW, sY + boxH);
        gradS.addColorStop(0, '#f26522');
        gradS.addColorStop(1, '#e05512');
        ctx.fillStyle = gradS;
        ctx.beginPath();
        if(ctx.roundRect){ ctx.roundRect(sX, sY, boxW, boxH, 16); }
        else { ctx.rect(sX, sY, boxW, boxH); }
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = 'rgba(255,255,255,0.86)';
        ctx.font = '800 19px Inter, Arial, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(s.rot.toUpperCase(), sX + 23, sY + 17);
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 34px Inter, Arial, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(s.val, sX + 23, sY + 72);
        sY += boxH + gapS;
      });
    }

  }else{
    ctx.save();
    storyPathArredondado(ctx, rx, ry, rw, rh, raio);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    ctx.font = '180px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('📷', W / 2, ry + rh / 2);
  }

  ctx.font = 'bold 30px Inter, Arial, sans-serif';
  var largCat = ctx.measureText(catTxt.toUpperCase()).width + 56;
  var catX = 60, catY = 990;
  ctx.fillStyle = 'rgba(242,101,34,0.20)';
  ctx.beginPath();
  if(ctx.roundRect){ ctx.roundRect(catX, catY, largCat, 58, 29); }
  else { ctx.rect(catX, catY, largCat, 58); }
  ctx.fill();
  ctx.strokeStyle = 'rgba(242,101,34,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#ff8a3d';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(catTxt.toUpperCase(), catX + 28, catY + 30);

  if(emPromo){
    ctx.font = 'bold 32px Inter, Arial, sans-serif';
    var txtDesc = '-' + desconto + '% OFF';
    var largDesc = ctx.measureText(txtDesc).width + 52;
    var descX = W - 60 - largDesc;
    ctx.fillStyle = '#c0392b';
    ctx.beginPath();
    if(ctx.roundRect){ ctx.roundRect(descX, catY, largDesc, 58, 29); }
    else { ctx.rect(descX, catY, largDesc, 58); }
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txtDesc, descX + largDesc / 2, catY + 30);
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 58px Inter, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  var linhas = storyQuebrarLinhas(ctx, p.nome, W - 120);
  var maxLinhas = 3;
  if(linhas.length > maxLinhas){
    linhas = linhas.slice(0, maxLinhas);
    linhas[maxLinhas - 1] = linhas[maxLinhas - 1].replace(/\s+\S*$/, '') + '…';
  }
  var yNome = catY + 92;
  linhas.forEach(function(l, i){
    ctx.fillText(l, 60, yNome + i * 72);
  });

  var yPreco = yNome + linhas.length * 72 + 34;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  if(emPromo){
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = '600 36px Inter, Arial, sans-serif';
    var txtAntigo = 'R$ ' + fmt(preco);
    ctx.fillText(txtAntigo, 60, yPreco);
    var wAntigo = ctx.measureText(txtAntigo).width;
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(60, yPreco + 26);
    ctx.lineTo(60 + wAntigo, yPreco + 26);
    ctx.stroke();
    yPreco += 56;
  }
  ctx.fillStyle = '#ff8a3d';
  ctx.font = 'bold 108px Inter, Arial, sans-serif';
  ctx.fillText('R$ ' + fmt(precoFinal), 60, yPreco);

  var yPag = yPreco + 122;
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.font = '600 32px Inter, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('Pix com 5% OFF  ·  Cartão em até 12x', 60, yPag);

  var yRodape = H - 155;
  var tamLogo = 88;
  var yLogoCentro = yRodape + 26;
  var yLinha = yLogoCentro - (tamLogo / 2) - 34;
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(60, yLinha);
  ctx.lineTo(W - 60, yLinha);
  ctx.stroke();

  var xLogo = 100;
  if(imgLogo){
    try{ ctx.drawImage(imgLogo, xLogo, yLogoCentro - tamLogo / 2, tamLogo, tamLogo); }catch(e){}
  }
  var xTexto = xLogo + (imgLogo ? tamLogo + 22 : 0);
  ctx.font = 'bold 54px Inter, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('Meu', xTexto, yLogoCentro);
  var wMeu = ctx.measureText('Meu').width;
  ctx.fillStyle = '#ff8a3d';
  ctx.fillText('3D', xTexto + wMeu, yLogoCentro);
  var w3D = ctx.measureText('3D').width;
  ctx.fillStyle = '#ffffff';
  ctx.fillText('Labs', xTexto + wMeu + w3D, yLogoCentro);

  ctx.font = '600 34px Inter, Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText('meu3dlabs.com.br', W - 60, yLogoCentro);
}

/* ============================================================
   STORY — PREPARAR CENA
   ============================================================ */
function storyCanvasContaminado(ctx){
  try{
    ctx.getImageData(0, 0, 1, 1);
    return false;
  }catch(e){
    return true;
  }
}

function storyPrepararCena(p, modo){
  return new Promise(function(resolve, reject){
    var W = 1080, H = 1920;
    var cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    var ctx = cv.getContext('2d', { colorSpace: 'srgb', alpha: false });
        /* Canvas fora do DOM não é composto no Android: o captureStream
       entrega frames irregulares. Mantemos no DOM, invisível. */
    cv.style.cssText = 'position:fixed;top:0;left:0;width:2px;height:2px;opacity:.02;pointer-events:none;z-index:-9999;';
    document.body.appendChild(cv);
    var imgLogo = null;
    var midia = null;
    var liberado = false;

    var pLogo = fetch(API + '/logo-base64')
      .then(function(r){ return r.json(); })
      .then(function(t){
        if(!t || !t.dataUrl) throw new Error('sem-logo');
        return storyCarregarImagem(t.dataUrl);
      })
      .then(function(i){ imgLogo = i; })
      .catch(function(){
        return storyCarregarImagem('img/logo/logo.png')
          .then(function(i){ imgLogo = i; })
          .catch(function(){});
      });

       var escolhaMidia = storyMidiaDoCard(p, modo);
    console.log('[story] mídia escolhida:', escolhaMidia.tipo, escolhaMidia.url);

    var pMidia = storyCarregarMidia(escolhaMidia.url, escolhaMidia.tipo)
      .then(function(m){ midia = m; })
      .catch(function(){
        midia = {
          tipo: 'none', animado: false, largura: 0, altura: 0,
          garantirPlay: function(){}, desenhar: function(){},
          desenharFundo: null, dispose: function(){}
        };
      });

    Promise.all([pLogo, pMidia]).then(function(){
      var cache = { fundo: null };

      /* fundo desfocado em cache — mantém 30 fps no celular */
      if(midia && midia.tipo !== 'none'){
        try{
          var bk = document.createElement('canvas');
          bk.width = 360;
          bk.height = 240;
          var bx = bk.getContext('2d');
          if(bx.filter !== undefined){
            try{ bx.filter = 'blur(16px)'; }catch(e){}
          }
          if(midia.desenharFundo){
            midia.desenharFundo(bx, -20, -20, bk.width + 40, bk.height + 40, 0);
          }else{
            midia.desenhar(bx, -20, -20, bk.width + 40, bk.height + 40, 0);
          }
          if(bx.filter !== undefined){
            try{ bx.filter = 'none'; }catch(e){}
          }
          if(!storyCanvasContaminado(bx)) cache.fundo = bk;
        }catch(e){ cache.fundo = null; }
      }

      resolve({
        canvas: cv,
        ctx: ctx,
        W: W,
        H: H,
        temAnimacao: !!(midia && midia.animado),
        duracao: STORY_DURACAO_SEG,
        garantirPlay: function(){
          if(midia && midia.garantirPlay) midia.garantirPlay();
        },
        reiniciarMidia: function(){
          if(midia && midia.reiniciar) midia.reiniciar();
        },
        desenhar: function(t){
          storyDesenharQuadro(ctx, W, H, p, midia, imgLogo, t || 0, cache);
        },
        canvasLimpo: function(){ return !storyCanvasContaminado(ctx); },
        dispose: function(){
          if(liberado) return;
          liberado = true;
          if(midia && midia.dispose) midia.dispose();
                    try{ if(cv.parentNode) cv.parentNode.removeChild(cv); }catch(e){}
        }
      });
    }).catch(reject);
  });
}

function storyDesenharCard(p){
   return storyPrepararCena(p, 'card').then(function(cena){
    cena.desenhar(0);
    var cv = cena.canvas;
    try{ cena.dispose(); }catch(e){}
    return cv;
  });
}

/* ============================================================
   STORY — GRAVAÇÃO DO VÍDEO
   ============================================================ */
var STORY_MIME_CACHE = null;
function storyMimeVideo(){
  if(STORY_MIME_CACHE !== null) return STORY_MIME_CACHE;
  STORY_MIME_CACHE = '';
  if(typeof MediaRecorder === 'undefined') return '';
  var lista = [
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4;codecs=avc1',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm'
  ];
  for(var i = 0; i < lista.length; i++){
    try{
      if(MediaRecorder.isTypeSupported(lista[i])){ STORY_MIME_CACHE = lista[i]; break; }
    }catch(e){}
  }
  return STORY_MIME_CACHE;
}

/* ============================================================
   STORY — GRAVAÇÃO DO VÍDEO  [v4]
   Correções:
   1. parada por timer no fps alvo (não por rAF)
   2. captureStream(0) + track.requestFrame() → entrega um frame
      por desenho, sem depender do compositor do celular
   3. fallback para captureStream(fps) em navegadores sem
      requestFrame (Safari iOS antigo)
   ============================================================ */
function storyGravarVideo(cena){
  return new Promise(function(resolve, reject){
    var mime = storyMimeVideo();
    if(!mime){ reject(new Error('este navegador não grava vídeo')); return; }
    if(!cena.canvas.captureStream){
      reject(new Error('captureStream indisponível neste navegador'));
      return;
    }

    var fps = STORY_FPS;
    var durSeg = Math.max(1, Math.min(Number(STORY_DURACAO_SEG) || STORY_DURACAO_PADRAO, STORY_DURACAO_MAX));
    var intervalo = 1000 / fps;

    var stream = null, track = null, manual = false;

    try{
      stream = cena.canvas.captureStream(0);
      track = stream.getVideoTracks()[0];
      if(track && typeof track.requestFrame === 'function') manual = true;
      else throw new Error('sem requestFrame');
    }catch(e){
      try{
        stream = cena.canvas.captureStream(fps);
        track = stream.getVideoTracks()[0];
        manual = false;
      }catch(e2){
        reject(new Error('não foi possível capturar o canvas'));
        return;
      }
    }

    /* ---- opções do encoder ---- */
    var bitrate = STORY_BITRATE_MBPS * 1000000;
    var excesso = {
      mimeType: mime,
      videoBitsPerSecond: bitrate,
      videoKeyFrameIntervalDuration: STORY_KEYFRAME_MS,
      videoKeyFrameIntervalCount: fps
    };
    var simples = { mimeType: mime, videoBitsPerSecond: bitrate };

    var rec;
    try{
      rec = new MediaRecorder(stream, excesso);
    }catch(e){
      try{ rec = new MediaRecorder(stream, simples); }
      catch(e2){
        try{ rec = new MediaRecorder(stream); }
        catch(e3){ reject(new Error('MediaRecorder recusou o formato')); return; }
      }
    }

    var chunks = [];
    rec.ondataavailable = function(e){
      if(e.data && e.data.size) chunks.push(e.data);
    };

    var parou = new Promise(function(res){ rec.onstop = res; });

    if(cena.reiniciarMidia) cena.reiniciarMidia();
    if(cena.garantirPlay) cena.garantirPlay();
    cena.desenhar(0);
    if(manual && track){ try{ track.requestFrame(); }catch(e){} }

    var timer = null;
    var encerrando = false;

    try{ rec.start(250); }
    catch(e){ reject(new Error('não foi possível iniciar a gravação')); return; }

    var inicio = performance.now();
    var framesDesenhados = 1;

    function tick(){
      if(encerrando) return;

      var t = (performance.now() - inicio) / 1000;

      if(t >= durSeg){
        encerrando = true;
        cena.desenhar(durSeg);
        if(manual && track){ try{ track.requestFrame(); }catch(e){} }
        /* 400ms de folga: garante que o último chunk seja emitido */
        timer = setTimeout(function(){ try{ rec.stop(); }catch(e){} }, 400);
        return;
      }

      if(cena.garantirPlay) cena.garantirPlay();
      cena.desenhar(t);
      framesDesenhados++;
      if(manual && track){ try{ track.requestFrame(); }catch(e){} }

      timer = setTimeout(tick, intervalo);
    }

    tick();

    parou.then(function(){
      if(timer){ clearTimeout(timer); timer = null; }
      stream.getTracks().forEach(function(tr){ try{ tr.stop(); }catch(e){} });

      var tipoFinal = (rec.mimeType || mime).split(';')[0];
      var blob = new Blob(chunks, { type: tipoFinal });

      if(!blob.size){
        reject(new Error('gravação vazia — mantenha a aba visível durante a geração'));
        return;
      }

      var tempoReal = (performance.now() - inicio) / 1000;
      var kbps = Math.round((blob.size * 8 / 1000) / Math.max(tempoReal, 0.1));

      console.log('[story] gravado', {
        mime: tipoFinal,
        tamanhoMB: (blob.size / 1048576).toFixed(2),
        duracaoRealS: tempoReal.toFixed(2),
        duracaoAlvoS: durSeg,
        bitrateKbps: kbps,
        frames: framesDesenhados,
        manual: manual
      });

           /* 2500 kbps é o piso real para 1080x1920 ficar nítido.
         4 Mbps do encoder MP4 do desktop já é adequado. */
      var bitrateBaixo = kbps < 2500;

      resolve({
        blob: blob,
        mime: tipoFinal,
        ext: (tipoFinal.indexOf('mp4') !== -1) ? 'mp4' : 'webm',
        duracao: durSeg,
        tempoReal: tempoReal,
        kbps: kbps,
        bitrateBaixo: bitrateBaixo,
        manual: manual
      });
    });
  });
}

/* ============================================================
   STORY — UI
   ============================================================ */
var storyVideoBlobUrl = null;
var storyGravando = false;

function nomeArquivoStory(p){
  return 'meu3dlabs-' + String((p && p.nome) || 'produto')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
}

function baixarBlobUrl(url, nome){
  var a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function storyInjetarBotoesVideo(){
  var ov = document.getElementById('storyOverlay');
  if(!ov) return;
  if(document.getElementById('btnStoryVideo')) return;

  var ref = document.getElementById('btnStoryProduto');
  var pai = (ref && ref.parentNode) ? ref.parentNode : ov;

  var btn = document.createElement('button');
  btn.id = 'btnStoryVideo';
  btn.type = 'button';
  btn.textContent = '🎬 Baixar vídeo (Stories)';
  btn.title = 'Gera o mesmo card com a imagem, GIF ou vídeo do produto animado';
  btn.style.cssText = 'margin-left:8px;background:#0f1e3d;border:none;color:#fff;padding:12px 18px;border-radius:10px;font-weight:700;font-size:13.5px;cursor:pointer;font-family:inherit;';
  btn.onclick = storyGerarVideo;
  if(ref && ref.parentNode) ref.parentNode.insertBefore(btn, ref.nextSibling);
  else pai.appendChild(btn);

  /* Seletor de duração do vídeo */
  if(!document.getElementById('storyDurSel')){
    var dur = document.createElement('select');
    dur.id = 'storyDurSel';
    dur.title = 'Duração do vídeo do Story';
    dur.style.cssText = 'margin-left:8px;background:#fff;border:1.5px solid #dde3ee;color:#0f1e3d;border-radius:10px;padding:12px 10px;font-weight:700;font-size:13px;font-family:inherit;cursor:pointer;';
    [5, 7, 10, 15, 20].forEach(function(s){
      var o = document.createElement('option');
      o.value = String(s);
      o.textContent = s + 's';
      if(s === STORY_DURACAO_PADRAO) o.selected = true;
      dur.appendChild(o);
    });
    dur.onchange = function(){
      var v = parseInt(this.value, 10);
      if(v > 0) STORY_DURACAO_SEG = Math.min(v, STORY_DURACAO_MAX);
    };
    if(btn.parentNode) btn.parentNode.insertBefore(dur, btn.nextSibling);
  }

  var box = document.createElement('div');
  box.id = 'storyVideoBox';
  box.style.cssText = 'display:none;margin-top:14px;text-align:center;';
  box.innerHTML =
    '<video id="storyPreviewVideo" playsinline muted loop controls ' +
      'style="width:100%;max-width:260px;border-radius:14px;background:#0f1e3d;display:block;margin:0 auto 10px;"></video>' +
    '<div id="storyVideoInfo" style="font-size:12px;color:#5a6472;line-height:1.5;margin-bottom:8px;"></div>' +
    '<button type="button" id="storyVideoBaixar" ' +
      'style="display:inline-block;background:#0f7a44;color:#fff;padding:10px 18px;border-radius:9px;font-weight:700;font-size:13px;border:none;cursor:pointer;font-family:inherit;">⬇️ Baixar vídeo</button>';
  pai.appendChild(box);

  document.getElementById('storyVideoBaixar').onclick = function(){
    if(!storyVideoBlobUrl || !produtoStoryAtual) return;
    var vid = document.getElementById('storyPreviewVideo');
    var ext = (vid && /webm/i.test(vid.src)) ? 'webm' : 'mp4';
    baixarBlobUrl(storyVideoBlobUrl, nomeArquivoStory(produtoStoryAtual) + '-story.' + ext);
  };
}

function storyGerarVideo(){
  if(!produtoStoryAtual) return;
  if(storyGravando){ mostrarToast('Aguarde a gravação terminar.', 'erro'); return; }
  if(!storyMimeVideo()){
    mostrarToast('Este navegador não grava vídeo. Use Chrome, Edge ou Safari.', 'erro');
    return;
  }

  var btn  = document.getElementById('btnStoryVideo');
  var hint = document.getElementById('storyHint');

  var selDur = document.getElementById('storyDurSel');
  if(selDur){
    var durEscolhida = parseInt(selDur.value, 10);
    if(durEscolhida > 0) STORY_DURACAO_SEG = Math.min(durEscolhida, STORY_DURACAO_MAX);
  }

  storyGravando = true;
  if(btn){ btn.disabled = true; btn.textContent = '🎬 Gravando…'; }
  if(hint) hint.textContent = 'Gravando ' + STORY_DURACAO_SEG + 's. Mantenha esta aba visível.';

  var copia = Object.assign({}, produtoStoryAtual);
  var campo = document.getElementById('storyNome');
  if(campo && campo.value.trim()) copia.nome = campo.value.trim();

  storyPrepararCena(copia)
    .then(function(cena){
      if(!cena.canvasLimpo()){
        try{ cena.dispose(); }catch(e){}
        throw new Error('o arquivo de mídia bloqueia a leitura do canvas (CORS). Libere o domínio meu3dlabs.com.br no bucket e tente de novo.');
      }
      return storyGravarVideo(cena).then(function(res){
        try{ cena.dispose(); }catch(e){}
        return res;
      });
    })
    .then(function(res){
      /* 1º ffmpeg do servidor: reescreve o container de verdade.
         2º se falhar, corrige o header localmente.
         WebM no celular só funciona no Instagram depois do remux. */
  return storyRemuxar(res.blob, res.duracao).then(function(final){
        if(final) return { blob: final, ext: 'mp4', info: res };
        return storyCorrigirDuracao(res.blob, res.duracao).then(function(corrigido){
          return { blob: corrigido, ext: res.ext, info: res };
        });
      });
    })
    .then(function(out){
      var res    = out.info;
      var final  = out.blob;
      var ext    = out.ext;

      if(storyVideoBlobUrl) URL.revokeObjectURL(storyVideoBlobUrl);
      storyVideoBlobUrl = URL.createObjectURL(final);

      var nome = nomeArquivoStory(copia) + '-story.' + ext;
      var box  = document.getElementById('storyVideoBox');
      var vid  = document.getElementById('storyPreviewVideo');
      var info = document.getElementById('storyVideoInfo');

      if(box) box.style.display = 'block';
      if(vid){ vid.src = storyVideoBlobUrl; try{ vid.play(); }catch(e){} }

      var mb = (final.size / 1048576).toFixed(1);

      if(info){
        if(ext === 'mp4'){
          info.innerHTML = '✅ MP4 pronto · ' + mb + ' MB · ' + res.kbps + ' kbps' +
            (res.bitrateBaixo ? '<br><span style="color:#b26a00">⚠️ Bitrate abaixo do ideal. Se a imagem sair tremida, gere pelo PC.</span>' : '');
        }else{
          info.innerHTML = '⚠️ WebM · ' + mb + ' MB · ' + res.kbps + ' kbps<br>' +
            '<span style="color:#c0392b">O Instagram não aceita WebM de forma confiável no celular. ' +
            'Se o story cortar, gere este vídeo pelo PC.</span>';
        }
      }

      if(hint){
        hint.textContent = (ext === 'mp4')
          ? 'Vídeo pronto para o Stories.'
          : 'Vídeo pronto, mas gere pelo PC para postar no Instagram.';
      }

      baixarBlobUrl(storyVideoBlobUrl, nome);
      mostrarToast('🎬 Vídeo do card gerado!', 'ok');
    })
    .catch(function(e){
      if(hint) hint.textContent = 'Não foi possível gerar o vídeo: ' + e.message;
      mostrarToast('Falha no vídeo: ' + e.message, 'erro');
    })
    .then(function(){
      storyGravando = false;
      if(btn){ btn.disabled = false; btn.textContent = '🎬 Baixar vídeo (Stories)'; }
    });
}

function ajustarBotaoStory(){
  var btn = document.getElementById('btnStoryProduto');
  if(!btn) return;
  btn.textContent = '🔗 Copiar link do produto';
  btn.setAttribute('title', 'Copia o link da página do produto para colar no Instagram');
  btn.onclick = function(ev){
    if(ev && ev.preventDefault) ev.preventDefault();
    copiarLinkProduto();
    return false;
  };
  if(btn.tagName === 'A') btn.setAttribute('href', 'javascript:void(0)');
  storyInjetarBotoesVideo();
}

function abrirStoryProduto(id){
  var p = produtos.find(function(x){ return x.id === id; });
  if(!p){ mostrarToast('Produto não encontrado.', 'erro'); return; }
  produtoStoryAtual = p;

  var overlay = document.getElementById('storyOverlay');
  var preview = document.getElementById('storyPreview');
  var hint    = document.getElementById('storyHint');
  var campo   = document.getElementById('storyNome');
  if(!overlay) return;

  overlay.classList.add('show');
  document.body.style.overflow = 'hidden';
  if(hint) hint.textContent = 'Gerando card…';
  if(preview) preview.removeAttribute('src');

  if(campo){
    campo.value = p.nome || '';
    campo.setAttribute('data-normal', p.nome || '');
  }

  if(storyVideoBlobUrl){
    URL.revokeObjectURL(storyVideoBlobUrl);
    storyVideoBlobUrl = null;
  }
  var box = document.getElementById('storyVideoBox');
  if(box) box.style.display = 'none';
  var vid = document.getElementById('storyPreviewVideo');
  if(vid) vid.removeAttribute('src');

  ajustarBotaoStory();
  storyRegenerar();
}

function storyRegenerar(){
  if(!produtoStoryAtual) return;
  var preview = document.getElementById('storyPreview');
  var hint    = document.getElementById('storyHint');
  var btn     = document.getElementById('btnStoryProduto');

  if(hint) hint.textContent = 'Gerando card…';
  if(preview) preview.removeAttribute('src');
  if(storyProdutoBlobUrl){
    URL.revokeObjectURL(storyProdutoBlobUrl);
    storyProdutoBlobUrl = null;
  }

  var copia = Object.assign({}, produtoStoryAtual);
  var campo = document.getElementById('storyNome');
  if(campo && campo.value.trim()) copia.nome = campo.value.trim();

  storyDesenharCard(copia)
    .then(function(canvas){
      return new Promise(function(res){
        try{
          canvas.toBlob(function(blob){
            if(!blob){ res(null); return; }
            storyProdutoBlobUrl = URL.createObjectURL(blob);
            if(preview) preview.src = storyProdutoBlobUrl;
            res(blob);
          }, 'image/png', 1);
        }catch(e){
          res(null);
        }
      });
    })
    .then(function(){
      if(hint) hint.textContent = 'Card 1080×1920 pronto. Baixe o card ou gere a versão em vídeo. O nome acima vale só para este card — a loja não muda.';
      if(btn) btn.style.display = storyProdutoBlobUrl ? 'inline-flex' : 'none';
      storyInjetarBotoesVideo();
    })
    .catch(function(){
      if(hint) hint.textContent = 'Não foi possível gerar o card. Tente novamente.';
      mostrarToast('Não foi possível gerar o card.', 'erro');
    });
}

var storyNomeTimer = null;
function storyAtualizarNome(valor){
  clearTimeout(storyNomeTimer);
  storyNomeTimer = setTimeout(function(){ storyRegenerar(); }, 450);
}

function storyResetarNome(){
  var campo = document.getElementById('storyNome');
  if(!campo || !produtoStoryAtual) return;
  campo.value = produtoStoryAtual.nome || '';
  storyRegenerar();
}

function fecharStoryProduto(){
  var overlay = document.getElementById('storyOverlay');
  if(!overlay) return;
  overlay.classList.remove('show');
  document.body.style.overflow = '';

  if(storyProdutoBlobUrl){ URL.revokeObjectURL(storyProdutoBlobUrl); storyProdutoBlobUrl = null; }
  if(storyVideoBlobUrl){ URL.revokeObjectURL(storyVideoBlobUrl); storyVideoBlobUrl = null; }

  var vid = document.getElementById('storyPreviewVideo');
  if(vid) vid.removeAttribute('src');
  var box = document.getElementById('storyVideoBox');
  if(box) box.style.display = 'none';

  produtoStoryAtual = null;
}

function baixarStoryProduto(){
  if(!storyProdutoBlobUrl || !produtoStoryAtual){
    mostrarToast('Card ainda não está pronto.', 'erro');
    return;
  }
  baixarBlobUrl(storyProdutoBlobUrl, nomeArquivoStory(produtoStoryAtual) + '-story.png');
  mostrarToast('Card baixado! Poste no Stories.', 'ok');
}

/* ============================================================
   COPIAR LINK DO PRODUTO
   ============================================================ */
function urlPublicaProduto(p){
  if(!p) return '';
  var slug = String(p.slug || gerarSlug(p.nome) || '').trim();
  if(!slug) return 'https://meu3dlabs.com.br/loja';
  return 'https://meu3dlabs.com.br/produto/' + encodeURIComponent(slug);
}

function copiarLinkProduto(){
  if(!produtoStoryAtual){
    feedbackStory('Produto não identificado.', true);
    return;
  }
  var link = urlPublicaProduto(produtoStoryAtual);
  var btn = document.getElementById('btnStoryProduto');

  function confirmar(){
    if(btn){
      btn.textContent = '✅ Link copiado!';
      btn.disabled = true;
      setTimeout(function(){
        btn.textContent = '🔗 Copiar link do produto';
        btn.disabled = false;
      }, 2200);
    }
    feedbackStory('Link copiado: ' + link, false);
    mostrarToast('🔗 Link copiado!', 'ok');
  }

  function fallback(){
    var ta = document.createElement('textarea');
    ta.value = link;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, 99999);
    var ok = false;
    try{ ok = document.execCommand('copy'); }catch(e){ ok = false; }
    document.body.removeChild(ta);
    if(ok){ confirmar(); }
    else { feedbackStory('Não foi possível copiar automaticamente. Link: ' + link, true); }
  }

  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(link).then(confirmar).catch(fallback);
  }else{
    fallback();
  }
}

function feedbackStory(msg, erro){
  var el = document.getElementById('storyFeedback');
  if(!el){
    var alvo = document.getElementById('storyHint') || document.getElementById('storyPreview');
    var b = document.getElementById('btnStoryProduto');
    var pai = alvo ? alvo.parentNode : (b ? b.parentNode : document.getElementById('storyOverlay'));
    if(!pai) return;
    el = document.createElement('div');
    el.id = 'storyFeedback';
    el.style.cssText = 'margin-top:10px;font-size:12.5px;line-height:1.5;word-break:break-all;padding:8px 10px;border-radius:8px;transition:background .2s;';
    if(alvo) alvo.parentNode.insertBefore(el, alvo.nextSibling);
    else pai.appendChild(el);
  }
  el.textContent = msg;
  el.style.background = erro ? '#fdecea' : '#e8f5ec';
  el.style.color = erro ? '#a93226' : '#0f7a44';
  el.style.border = '1px solid ' + (erro ? '#f4c7c3' : '#b7e0c6');
  clearTimeout(el._t);
  el._t = setTimeout(function(){
    el.textContent = '';
    el.style.background = 'transparent';
    el.style.border = '1px solid transparent';
  }, 6000);
}

(function(){
  var ov = document.getElementById('storyOverlay');
  if(ov){
    ov.addEventListener('click', function(e){
      if(e.target === ov) fecharStoryProduto();
    });
  }
  document.addEventListener('keydown', function(e){
    if(e.key === 'Escape') fecharStoryProduto();
  });
  document.addEventListener('DOMContentLoaded', function(){
    setTimeout(injetarBotoesFerramentas, 300);
    setTimeout(storyInjetarBotoesVideo, 700);
  });
})();

/* ============================================================
   BANNER OG 1200x630 — preview grande no WhatsApp
   Bloco aditivo: nenhuma função existente é modificada.
   ============================================================ */
var OG_MARCA = 'M3DOG:';

function ogDescricaoSemBanner(desc){
  return String(desc || '').split('|').filter(function(s){
    return s.trim().indexOf(OG_MARCA) !== 0;
  }).join('|').replace(/\|+$/, '');
}

function ogDescricaoComBanner(desc, url){
  return ogDescricaoSemBanner(desc) + '|' + OG_MARCA + encodeURIComponent(url);
}

function ogQuebrar(ctx, texto, max){
  var palavras = String(texto || '').split(/\s+/);
  var linhas = [], atual = '';
  for (var i = 0; i < palavras.length; i++){
    var t = atual ? atual + ' ' + palavras[i] : palavras[i];
    if (ctx.measureText(t).width > max && atual){ linhas.push(atual); atual = palavras[i]; }
    else { atual = t; }
  }
  if (atual) linhas.push(atual);
  return linhas;
}

function ogDesenharBanner(p, img){
  return new Promise(function(resolve){
    var W = 1200, H = 630;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var cx = cv.getContext('2d');

    var g = cx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#0f1e3d');
    g.addColorStop(0.6, '#16294f');
    g.addColorStop(1, '#1d3a6b');
    cx.fillStyle = g; cx.fillRect(0, 0, W, H);

    var rg = cx.createRadialGradient(W * 0.86, H * 0.1, 0, W * 0.86, H * 0.1, W * 0.9);
    rg.addColorStop(0, 'rgba(242,101,34,.22)');
    rg.addColorStop(1, 'rgba(242,101,34,0)');
    cx.fillStyle = rg; cx.fillRect(0, 0, W, H);

    cx.strokeStyle = 'rgba(255,255,255,.04)';
    cx.lineWidth = 1;
    for (var x = 0; x <= W; x += 60){ cx.beginPath(); cx.moveTo(x, 0); cx.lineTo(x, H); cx.stroke(); }
    for (var y = 0; y <= H; y += 60){ cx.beginPath(); cx.moveTo(0, y); cx.lineTo(W, y); cx.stroke(); }

    var temFoto = false;
    if (img && img.width && img.height){
      try{
        var mx = 636, my = 58, mw = 506, mh = 514, r = 28;
        cx.save();
        cx.beginPath();
        if (cx.roundRect) cx.roundRect(mx, my, mw, mh, r); else cx.rect(mx, my, mw, mh);
        cx.clip();
        cx.fillStyle = 'rgba(255,255,255,.05)';
        cx.fillRect(mx, my, mw, mh);
        var esc2 = Math.max(mw / img.width, mh / img.height);
        var dw = img.width * esc2, dh = img.height * esc2;
        cx.drawImage(img, mx + (mw - dw) / 2, my + (mh - dh) / 2, dw, dh);
        cx.restore();
        cx.save();
        cx.beginPath();
        if (cx.roundRect) cx.roundRect(mx, my, mw, mh, r); else cx.rect(mx, my, mw, mh);
        cx.strokeStyle = 'rgba(255,255,255,.14)';
        cx.lineWidth = 2;
        cx.stroke();
        cx.restore();
        temFoto = true;
      }catch(e){ temFoto = false; }
    }

    var esq = 70;
    var largTxt = temFoto ? 520 : 1060;

    cx.textAlign = 'left';
    cx.textBaseline = 'alphabetic';
    cx.font = '800 34px Inter, Arial, sans-serif';
    cx.fillStyle = '#ffffff'; cx.fillText('Meu', esq, 112);
    var w1 = cx.measureText('Meu').width;
    cx.fillStyle = '#ff8a3d'; cx.fillText('3D', esq + w1, 112);
    var w2 = cx.measureText('3D').width;
    cx.fillStyle = '#ffffff'; cx.fillText('Labs', esq + w1 + w2, 112);

    var yNome = 196;
    var cat = String(p.categoria || '').toUpperCase();
    if (cat){
      cx.font = '800 20px Inter, Arial, sans-serif';
      var lc = cx.measureText(cat).width + 34;
      cx.fillStyle = 'rgba(242,101,34,.18)';
      cx.beginPath();
      if (cx.roundRect) cx.roundRect(esq, 142, lc, 38, 19); else cx.rect(esq, 142, lc, 38);
      cx.fill();
      cx.strokeStyle = 'rgba(242,101,34,.55)';
      cx.lineWidth = 1.5;
      cx.stroke();
      cx.fillStyle = '#ff8a3d';
      cx.textBaseline = 'middle';
      cx.fillText(cat, esq + 17, 162);
      cx.textBaseline = 'alphabetic';
      yNome = 236;
    }

    cx.font = '800 48px Inter, Arial, sans-serif';
    cx.fillStyle = '#ffffff';
    var linhas = ogQuebrar(cx, p.nome || '', largTxt);
    if (linhas.length > 3){
      linhas = linhas.slice(0, 3);
      linhas[2] = linhas[2].replace(/\s+\S*$/, '') + '…';
    }
    for (var i = 0; i < linhas.length; i++) cx.fillText(linhas[i], esq, yNome + i * 58);

    var yBase = yNome + (linhas.length - 1) * 58;
    var preco = parseFloat(p.preco) || 0;
    var promo = parseFloat(p.precoPromo) || 0;
    var emPromo = !!p.promo && promo > 0 && promo < preco;
    var val = emPromo ? promo : preco;
    var txtVal = 'R$ ' + val.toFixed(2).replace('.', ',');

    var yPreco = yBase + 96;
    cx.font = '800 64px Inter, Arial, sans-serif';
    cx.fillStyle = '#ff8a3d';
    cx.fillText(txtVal, esq, yPreco);
    if (emPromo){
      var wv = cx.measureText(txtVal).width;
      cx.font = '700 26px Inter, Arial, sans-serif';
      cx.fillStyle = 'rgba(255,255,255,.55)';
      cx.fillText('R$ ' + preco.toFixed(2).replace('.', ','), esq + wv + 18, yPreco - 6);
    }

    cx.font = '600 26px Inter, Arial, sans-serif';
    cx.fillStyle = 'rgba(255,255,255,.75)';
    cx.fillText('Pix com 5% OFF · Cartão em até 12x', esq, 556);

    cx.font = '700 24px Inter, Arial, sans-serif';
    cx.fillStyle = 'rgba(255,255,255,.9)';
    cx.fillText('meu3dlabs.com.br', esq, 598);

    cv.toBlob(function(blob){ resolve(blob); }, 'image/jpeg', 0.9);
  });
}

async function gerarBannerOG(id){
  var p = produtos.find(function(x){ return x.id === id; });
  if (!p){ mostrarToast('Produto não encontrado.', 'erro'); return; }

  mostrarToast('🖼️ Gerando banner 1200x630…', 'ok');

  var urlFoto = '';
  var imgs = (p.imagens || []).map(urlLimpa);
  for (var i = 0; i < imgs.length; i++){
    var u = imgs[i];
    if (u && !urlEhVideo(u) && !/\.gif(\?|#|$)/i.test(u)){ urlFoto = u; break; }
  }

  var img = null;
  if (urlFoto){
    try{ img = await storyCarregarImagem(urlFoto); }catch(e){ img = null; }
  }

  var blob = await ogDesenharBanner(p, img);
  if (!blob){ mostrarToast('Não foi possível desenhar o banner.', 'erro'); return; }

  var arq = new File([blob], 'og-' + String(p.slug || p.id) + '.jpg', { type: 'image/jpeg' });
  var novaUrl = '';
  try{
    novaUrl = await subirArquivo(arq);
  }catch(e){
    mostrarToast('Erro no upload do banner: ' + e.message, 'erro');
    return;
  }

  try{
    await api('/loja/produtos/' + p.id, 'PUT', {
      nome: p.nome,
      slug: p.slug || gerarSlug(p.nome),
      descricao: ogDescricaoComBanner(p.descricao || '', novaUrl),
      preco: p.preco,
      estoque: p.estoque,
      categoria: p.categoria || 'outros',
      cores: p.cores || [],
      imagens: (p.imagens || []).map(urlLimpa),
      destaque: !!p.destaque,
      ativo: !!p.ativo,
      promo: !!p.promo,
      precoPromo: p.promo ? (p.precoPromo || 0) : 0,
      material: p.material || '',
      altura: p.altura != null ? p.altura : null,
      largura: p.largura != null ? p.largura : null,
      profundidade: p.profundidade != null ? p.profundidade : null,
      peso: p.peso != null ? p.peso : null
    });
    mostrarToast('✅ Banner salvo! O preview do WhatsApp ficará grande.', 'ok');
    await carregar();
  }catch(e){
    mostrarToast('Erro ao salvar o banner: ' + e.message, 'erro');
  }
}

/* ============================================================
   STORY — CORREÇÃO DA DURAÇÃO NO CONTAINER  [v5]
   O Android grava os quadros certos, mas declara uma duração
   menor no cabeçalho (mvhd/mdhd/mehd). A galeria toca até o fim
   dos dados; o Instagram confia no cabeçalho e corta antes.
   Aqui reescrevemos a duração declarada com o tempo real.
   ============================================================ */

function _acharAssinatura(u8, texto, inicio){
  var n = texto.length, lim = u8.length - n, i, j, ok;
  for(i = inicio || 0; i <= lim; i++){
    ok = true;
    for(j = 0; j < n; j++){
      if(u8[i + j] !== texto.charCodeAt(j)){ ok = false; break; }
    }
    if(ok) return i;
  }
  return -1;
}

/* Lê um VINT do EBML a partir de pos. */
function _ebmlVint(u8, pos){
  if(pos >= u8.length) return null;
  var b = u8[pos];
  if(!b) return null;
  var len = 1, mask = 0x80;
  while(len <= 8 && !(b & mask)){ mask >>= 1; len++; }
  if(len > 8) return null;
  var valor = b & (mask - 1);
  for(var i = 1; i < len; i++){
    if(pos + i >= u8.length) return null;
    valor = valor * 256 + u8[pos + i];
  }
  return { valor: valor, bytes: len };
}

/* TimecodeScale do WebM, em nanossegundos. Default 1000000 (1 ms). */
function _webmTimecodeScale(u8){
  var i = _acharAssinatura(u8, String.fromCharCode(0x2A, 0xD7, 0xB1), 0);
  if(i === -1) return 1000000;

  var v = _ebmlVint(u8, i + 2);
  if(!v) return 1000000;

  var ini = i + 2 + v.bytes;
  var escala = 0;
  for(var k = 0; k < v.valor; k++){
    if(ini + k >= u8.length) break;
    escala = escala * 256 + u8[ini + k];
  }
  return escala > 0 ? escala : 1000000;
}

/* Duration no WebM: ID 0x4489 (2 bytes) + Size 0x88 (1 byte) + float64 (8).
   O dado começa em iDur + 3 — era aqui que estava o bug. */
function _webmEscreverDuration(u8, dv, seg){
  var i = _acharAssinatura(u8, String.fromCharCode(0x44, 0x89), 0);
  if(i === -1) return 0;

  if(u8[i + 2] !== 0x88) return 0;

  var dataOff = i + 3;
  if(dataOff + 8 > u8.length) return 0;

  var escala = _webmTimecodeScale(u8);
  var unidades = seg * 1e9 / escala;

  dv.setFloat64(dataOff, unidades);
  console.log('[story] Duration WebM:', unidades, 'unid. (escala', escala, 'ns)');
  return 1;
}

/* MP4: mvhd / mdhd / mehd. */
function _gravarDuracao(dv, u8, tipo, seg, timescaleFixa){
  var i = _acharAssinatura(u8, tipo, 0);
  var total = 0;

  while(i !== -1){
    var p = i + 4;
    var ver = u8[p];
    var tcOff  = (ver === 1) ? p + 20 : p + 12;
    var durOff = (ver === 1) ? p + 24 : p + 16;
    var tam    = (ver === 1) ? 8 : 4;

    if(durOff + tam <= u8.length){
      var tc = timescaleFixa || dv.getUint32(tcOff);
      if(tc > 0 && tc < 100000000){
        var val = Math.round(seg * tc);
        if(tam === 8){
          dv.setUint32(durOff, 0);
          dv.setUint32(durOff + 4, val);
        }else{
          dv.setUint32(durOff, val > 0xFFFFFFFF ? 0xFFFFFFFF : val);
        }
        total++;
      }
    }
    i = _acharAssinatura(u8, tipo, i + 4);
  }
  return total;
}

async function storyCorrigirDuracao(blob, segundos){
  var seg = Number(segundos);
  if(!isFinite(seg) || seg <= 0) return blob;

  var buf;
  try{ buf = await blob.arrayBuffer(); }catch(e){ return blob; }

  var u8 = new Uint8Array(buf);
  var dv = new DataView(buf);
  var tipo = String(blob.type || '');
  var aplicados = 0;

  if(tipo.indexOf('mp4') !== -1 || tipo.indexOf('mov') !== -1 || tipo.indexOf('avc') !== -1){
    var iMvhd = _acharAssinatura(u8, 'mvhd', 0);
    var tsMovie = 0;
    if(iMvhd !== -1){
      var p = iMvhd + 4;
      var ver = u8[p];
      tsMovie = dv.getUint32(ver === 1 ? p + 20 : p + 12);
    }
    aplicados += _gravarDuracao(dv, u8, 'mvhd', seg, 0);
    aplicados += _gravarDuracao(dv, u8, 'mdhd', seg, 0);
    if(tsMovie > 0) aplicados += _gravarDuracao(dv, u8, 'mehd', seg, tsMovie);

  }else if(tipo.indexOf('webm') !== -1 || tipo.indexOf('matroska') !== -1){
    aplicados += _webmEscreverDuration(u8, dv, seg);
  }

  if(!aplicados){
    console.warn('[story] duração não corrigida — container:', tipo);
    return blob;
  }

  console.log('[story] duração corrigida para', seg.toFixed(2), 's · boxes:', aplicados);
  return new Blob([u8], { type: blob.type });
}

/* ============================================================
   CARD — botões em 2 linhas + contador de fotos e vídeos
   Substitui o IIFE anterior do botão Banner.
   ============================================================ */
(function(){
  var original = renderGrade;

  renderGrade = function(){
    original.apply(this, arguments);

    var cards = document.querySelectorAll('#grade .card');

    for (var i = 0; i < cards.length; i++){
      var card = cards[i];
      var ac = card.querySelector('.acoes');
      if (!ac) continue;

      var btnEd = ac.querySelector('button[onclick*="abrirForm("]');
      if (!btnEd) continue;
      var mx = /abrirForm\('([^']+)'\)/.exec(btnEd.getAttribute('onclick') || '');
      if (!mx) continue;
      var idProd = mx[1];

      /* ---------- 1. Botões: 3 por linha ---------- */
      if (ac.getAttribute('data-og') !== '1'){
        ac.setAttribute('data-og', '1');
        ac.style.gridTemplateColumns = 'repeat(3, 1fr)';
        ac.style.gap = '5px';

        var btnBanner = document.createElement('button');
        btnBanner.type = 'button';
        btnBanner.style.cssText = 'background:#7c4dd6;color:#fff';
        btnBanner.textContent = '🖼️ Banner';
        btnBanner.title = 'Gera a imagem 1200x630 usada no preview do WhatsApp';
        btnBanner.setAttribute('onclick', "gerarBannerOG('" + idProd + "')");
        ac.appendChild(btnBanner);

        var todos = ac.querySelectorAll('button');
        for (var k = 0; k < todos.length; k++){
          todos[k].style.fontSize = '10.5px';
          todos[k].style.padding = '8px 3px';
          todos[k].style.whiteSpace = 'nowrap';
          todos[k].style.overflow = 'hidden';
          todos[k].style.textOverflow = 'ellipsis';
        }
      }

      /* ---------- 2. Contador de fotos e vídeos ---------- */
      var prod = null;
      for (var q = 0; q < produtos.length; q++){
        if (String(produtos[q].id) === String(idProd)){ prod = produtos[q]; break; }
      }
      if (!prod) continue;

      var lista = (prod.imagens || []).map(urlLimpa);
      var vids = 0;
      for (var v = 0; v < lista.length; v++){
        if (urlEhVideo(lista[v])) vids++;
      }
      var fotos = lista.length - vids;

      var texto = '';
      if (fotos > 0 && vids > 0) texto = '🖼️ ' + fotos + ' · ▶ ' + vids;
      else if (vids > 0)         texto = '▶ ' + vids;
      else if (fotos > 1)        texto = '🖼️ ' + fotos;

      var fotoBox = card.querySelector('.foto');
      if (!fotoBox) continue;

      if (window.getComputedStyle(fotoBox).position === 'static'){
        fotoBox.style.position = 'relative';
      }

      var badge = fotoBox.querySelector('.foto-count');

      if (!texto){
        if (badge) badge.remove();
        continue;
      }

      if (!badge){
        badge = document.createElement('span');
        badge.className = 'foto-count';
        badge.style.cssText =
          'position:absolute;bottom:8px;right:8px;background:rgba(15,30,61,.84);' +
          'color:#fff;font-size:11px;font-weight:800;padding:3px 9px;' +
          'border-radius:20px;z-index:3;letter-spacing:.3px;pointer-events:none;';
        fotoBox.appendChild(badge);
      }
      badge.textContent = texto;
    }
  };
})();

/* ============================================================
   CARD — botões em 2 linhas + contador de fotos e vídeos  [v2]
   CSS com !important: vence inline e folha de estilo.
   Guard próprio (não usa data-og).
   ============================================================ */
(function () {

  /* ---------- 1. CSS ---------- */
  if (!document.getElementById('m3d-acoes-css')) {
    var st = document.createElement('style');
    st.id = 'm3d-acoes-css';
    st.textContent =
      '#grade .card .acoes{' +
        'display:flex !important;' +
        'flex-wrap:wrap !important;' +
        'gap:5px !important;' +
        'padding:10px 10px 12px !important;' +
        'grid-template-columns:none !important;' +
      '}' +
      '#grade .card .acoes > button{' +
        'flex:1 1 calc(33.333% - 4px) !important;' +
        'min-width:0 !important;' +
        'max-width:none !important;' +
        'font-size:10.5px !important;' +
        'font-weight:700 !important;' +
        'padding:8px 3px !important;' +
        'white-space:nowrap !important;' +
        'overflow:hidden !important;' +
        'text-overflow:ellipsis !important;' +
        'border-radius:8px !important;' +
      '}' +
      '@media(max-width:640px){' +
        '#grade .card .acoes > button{' +
          'flex:1 1 calc(50% - 3px) !important;' +
          'font-size:11px !important;' +
          'padding:10px 4px !important;' +
        '}' +
      '}';
    document.head.appendChild(st);
  }

  /* ---------- 2. Reforço no render ---------- */
  var original = renderGrade;

  renderGrade = function () {
    original.apply(this, arguments);

    var cards = document.querySelectorAll('#grade .card');

    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var ac = card.querySelector('.acoes');
      if (!ac) continue;

      /* Guard próprio: só age se o banner ainda não existe */
      if (!ac.querySelector('button[onclick*="gerarBannerOG"]')) {
        var btnEd = ac.querySelector('button[onclick*="abrirForm("]');
        if (!btnEd) continue;

        var mx = /abrirForm\('([^']+)'\)/.exec(btnEd.getAttribute('onclick') || '');
        if (!mx) continue;

        var b = document.createElement('button');
        b.type = 'button';
        b.style.cssText = 'background:#7c4dd6;color:#fff';
        b.textContent = '🖼️ Banner';
        b.title = 'Gera a imagem 1200x630 usada no preview do WhatsApp';
        b.setAttribute('onclick', "gerarBannerOG('" + mx[1] + "')");
        ac.appendChild(b);
      }

      /* ---------- Contador de fotos e vídeos ---------- */
      var btnBase = ac.querySelector('button[onclick*="abrirForm("]');
      if (!btnBase) continue;
      var m2 = /abrirForm\('([^']+)'\)/.exec(btnBase.getAttribute('onclick') || '');
      if (!m2) continue;

      var prod = null;
      for (var q = 0; q < produtos.length; q++) {
        if (String(produtos[q].id) === String(m2[1])) { prod = produtos[q]; break; }
      }
      if (!prod) continue;

      var lista = (prod.imagens || []).map(urlLimpa);
      var vids = 0;
      for (var v = 0; v < lista.length; v++) {
        if (urlEhVideo(lista[v])) vids++;
      }
      var fotos = lista.length - vids;

      var texto = '';
      if (fotos > 0 && vids > 0) texto = '🖼️ ' + fotos + ' · ▶ ' + vids;
      else if (vids > 0)         texto = '▶ ' + vids;
      else if (fotos > 1)        texto = '🖼️ ' + fotos;

      var fotoBox = card.querySelector('.foto');
      if (!fotoBox) continue;

      if (window.getComputedStyle(fotoBox).position === 'static') {
        fotoBox.style.position = 'relative';
      }

      var badge = fotoBox.querySelector('.foto-count');

      if (!texto) {
        if (badge) badge.remove();
        continue;
      }

      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'foto-count';
        badge.style.cssText =
          'position:absolute;bottom:8px;right:8px;background:rgba(15,30,61,.84);' +
          'color:#fff;font-size:11px;font-weight:800;padding:3px 9px;' +
          'border-radius:20px;z-index:3;letter-spacing:.3px;pointer-events:none;';
        fotoBox.appendChild(badge);
      }
      badge.textContent = texto;
    }
  };

  if (document.getElementById('grade')) renderGrade();
})();

/* ============================================================
   STORY — REMUX NO SERVIDOR  [v6]
   O ffmpeg reescreve o container com a duração correta.
   Se falhar, mantém o arquivo local (nunca quebra).
   ============================================================ */
/* Removido: a chave não fica mais no frontend (item B).
   O remux agora usa o token do admin no header Authorization. */

/* Retorna Blob MP4 em sucesso, ou null em falha.
   null = o chamador aplica a correção local do header.
   O ffmpeg do servidor é quem gera MP4 de verdade — o WebM
   do Android não é aceito pelo Instagram. */
async function storyRemuxar(blob, duracaoSeg){
  try{
    var ctrl = new AbortController();
    var t = setTimeout(function(){ try{ ctrl.abort(); }catch(e){} }, 60000);

    var r = await fetch(API + '/story/remux', {
      method: 'POST',
      headers: {
        'Content-Type': blob.type || 'application/octet-stream',
        'Authorization': 'Bearer ' + token,
        'x-story-ext': (String(blob.type).indexOf('mp4') !== -1) ? 'mp4' : 'webm',
        'x-story-dur': String(duracaoSeg || 0)
      },
      body: blob,
      signal: ctrl.signal
    });

    clearTimeout(t);

      if(!r.ok){
      var detalhe = '';
      try{
        var j = await r.json();
        detalhe = j.log || j.logNivel1 || j.erro || '';
      }catch(e){
        detalhe = await r.text().catch(function(){ return ''; });
      }
      console.warn('[story] remux HTTP', r.status, detalhe);
      return null;
    }

    var b = await r.blob();
    if(!b.size){
      console.warn('[story] remux devolveu vazio');
      return null;
    }

    console.log('[story] remux ok ·', (b.size / 1048576).toFixed(2), 'MB');
    return new Blob([b], { type: 'video/mp4' });

  }catch(e){
    console.warn('[story] remux falhou:', e.message);
    return null;
  }
}

/* ============================================================
   AVALIAÇÕES — painel de respostas da loja
   Lista as avaliações publicadas e permite responder.
   Firebase carregado sob demanda + login anônimo para escrever.
   ============================================================ */
(function(){
  var VER='10.12.2';
  var CFG={
    apiKey:"AIzaSyAZwBSpyU9KAsrvqjVaFIShbdhoPu-C11s",
    authDomain:"meu3dlabs-loja.firebaseapp.com",
    projectId:"meu3dlabs-loja",
    storageBucket:"meu3dlabs-loja.firebasestorage.app",
    messagingSenderId:"429562795244",
    appId:"1:429562795244:web:d9d54e2b30941ab8eb81c9"
  };
  var pronto=false, carregando=false, db=null, todas=[], soSemResposta=true, appCrm=null;

  function fb(cb){
    if(pronto){ cb(); return; }
    if(carregando){ setTimeout(function(){ fb(cb); },150); return; }
    carregando=true;
    var urls=[
      'https://www.gstatic.com/firebasejs/'+VER+'/firebase-app-compat.js',
      'https://www.gstatic.com/firebasejs/'+VER+'/firebase-auth-compat.js',
      'https://www.gstatic.com/firebasejs/'+VER+'/firebase-firestore-compat.js'
    ];
    var i=0;
    (function next(){
      if(i>=urls.length){
        try{
          var nomeApp='m3dCrm';
          var existente=null;
          for(var k=0;k<firebase.apps.length;k++){
            if(firebase.apps[k].name===nomeApp){ existente=firebase.apps[k]; break; }
          }
          appCrm = existente || firebase.initializeApp(CFG,nomeApp);
        }catch(e){
          try{ appCrm=firebase.app(nomeApp); }catch(e2){ appCrm=null; }
        }
        db=appCrm.firestore();
        pronto=true; carregando=false; cb();
        return;
      }
      var s=document.createElement('script');
      s.src=urls[i++];
      s.onload=next;
      s.onerror=function(){ carregando=false; };
      document.head.appendChild(s);
    })();
  }

  function garantirAuth(){
    var a=appCrm.auth();
    if(a.currentUser) return Promise.resolve(a.currentUser);
    return a.signInAnonymously().then(function(c){ return c.user; });
  }

  function injetar(){
    if(document.getElementById('btnAvaliacoes')) return true;
    var alvo=document.getElementById('btnNoturno')||document.getElementById('btnLote');
    if(!alvo||!alvo.parentNode) return false;
    var b=document.createElement('button');
    b.id='btnAvaliacoes';
    b.type='button';
    b.textContent='⭐ Avaliações';
    b.title='Ver as avaliações dos clientes e responder';
    b.style.cssText='background:#f5b301;border:none;color:#3a2a00;padding:10px 16px;border-radius:8px;font-weight:800;font-size:13px;cursor:pointer;font-family:inherit;white-space:nowrap;';
    b.onclick=abrirPainel;
    alvo.parentNode.insertBefore(b, alvo.nextSibling);
    return true;
  }
  var tent=0;
  var timer=setInterval(function(){
    if(injetar()||++tent>40) clearInterval(timer);
  },600);

  function abrirPainel(){
    if(document.getElementById('avalOverlay')) return;
    var ov=document.createElement('div');
    ov.id='avalOverlay';
    ov.style.cssText='position:fixed;inset:0;background:rgba(15,30,61,.66);backdrop-filter:blur(3px);z-index:99998;display:flex;align-items:flex-start;justify-content:center;padding:24px 16px;overflow-y:auto;';
    ov.innerHTML=
      '<div style="background:#fff;border-radius:18px;max-width:820px;width:100%;padding:24px 22px;box-shadow:0 22px 64px rgba(15,30,61,.4);font-family:inherit;">'
      + '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:6px;">'
        + '<div style="font-size:19px;font-weight:800;color:#0f1e3d;">⭐ Avaliações dos clientes</div>'
        + '<button type="button" id="avalFechar" style="width:36px;height:36px;border-radius:50%;border:1px solid #e2e6ee;background:#fff;font-size:17px;cursor:pointer;color:#0f1e3d;">✕</button>'
      + '</div>'
      + '<div id="avalFiltros" style="display:flex;gap:8px;margin:10px 0 14px;flex-wrap:wrap;">'
        + '<button type="button" data-f="sem" style="background:#0f1e3d;color:#fff;border:none;border-radius:20px;padding:7px 14px;font-size:12.5px;font-weight:700;cursor:pointer;font-family:inherit;">Sem resposta</button>'
        + '<button type="button" data-f="todas" style="background:#eef1f6;color:#0f1e3d;border:none;border-radius:20px;padding:7px 14px;font-size:12.5px;font-weight:700;cursor:pointer;font-family:inherit;">Todas</button>'
      + '</div>'
      + '<div id="avalCorpo" style="font-size:13px;color:#5a6472;line-height:1.6;">Carregando…</div>'
      + '</div>';
    document.body.appendChild(ov);
    ov.addEventListener('click',function(e){ if(e.target===ov) ov.remove(); });
    document.getElementById('avalFechar').onclick=function(){ ov.remove(); };
    ov.querySelectorAll('#avalFiltros button').forEach(function(b){
      b.onclick=function(){
        soSemResposta=(b.getAttribute('data-f')==='sem');
        ov.querySelectorAll('#avalFiltros button').forEach(function(x){
          var on=(x.getAttribute('data-f')==='sem')===soSemResposta;
          x.style.background=on?'#0f1e3d':'#eef1f6';
          x.style.color=on?'#fff':'#0f1e3d';
        });
        pintar();
      };
    });
    fb(function(){
      carregar();
    });
  }

  function carregar(){
    var corpo=document.getElementById('avalCorpo');
    if(corpo) corpo.textContent='Carregando avaliações…';
    garantirAuth().then(function(){
      return db.collection('avaliacoes').orderBy('data','desc').limit(200).get();
    }).then(function(snap){
      todas=[];
      snap.forEach(function(d){
        var o=d.data()||{};
        o.__id=d.id;
        todas.push(o);
      });
      pintar();
    }).catch(function(e){
      console.error('avaliações admin:',e);
      if(corpo){
        corpo.innerHTML='<div style="background:#fdecea;border:1px solid #f4c7c3;border-radius:10px;padding:12px 14px;color:#a93226;font-weight:600;">'
        + 'Não foi possível carregar. Verifique se o login anônimo está ativo no Firebase e se as regras do Firestore foram publicadas.</div>';
      }
    });
  }

  function escT(v){
    return String(v==null?'':v).replace(/[&<>"]/g,function(c){
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];
    });
  }

  /* Só aceita foto de avaliação em formato seguro. */
  function fotoSegura(v){
    if(v == null) return '';
    var s = String(v).trim();
    if(!s) return '';
    var b = s.toLowerCase();
    if(b.indexOf('data:image/') === 0){
      if(s.length > 273000) return '';
      if(!/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(s)) return '';
      var p = s.split(',')[1] || '';
      if(!p || !/^[A-Za-z0-9+/=]+$/.test(p)) return '';
      return s;
    }
    if(b.indexOf('https://') === 0){
      if(s.length > 600) return '';
      if(s.indexOf('"') !== -1) return '';
      if(s.indexOf("'") !== -1) return '';
      if(s.indexOf('<') !== -1) return '';
      if(s.indexOf('>') !== -1) return '';
      if(/\s/.test(s)) return '';
      return s;
    }
    return '';
  }


  var JANELA_APAGAR = 7*24*60*60*1000;   /* 7 dias */
  function podeApagar(a){
    var t=parseInt(a&&a.data,10)||0;
    if(!t) return false;
    return (Date.now()-t) < JANELA_APAGAR;
  }

  function estrelas(n){
    n=Math.max(0,Math.min(5,parseInt(n,10)||0));
    return '★★★★★'.slice(0,n)+'☆☆☆☆☆'.slice(0,5-n);
  }
  function dataBr(ts){
    if(!ts) return '';
    try{
      return new Date(ts).toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric'})+
             ' · '+new Date(ts).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
    }catch(e){ return ''; }
  }

  function pintar(){
    var corpo=document.getElementById('avalCorpo');
    if(!corpo) return;
    var lista=todas.filter(function(a){ return soSemResposta ? !a.resposta : true; });
    if(!lista.length){
      corpo.innerHTML='<div style="background:#eaf6ee;border:1px solid #cbe5d2;border-radius:10px;padding:14px 16px;color:#186a35;font-weight:700;">'
        + (soSemResposta?'Tudo respondido. Nenhuma avaliação pendente. 🎉':'Nenhuma avaliação publicada ainda.')+'</div>';
      return;
    }
    var h='';
    lista.forEach(function(a){
      var fotos=(a.fotos||[]);
      h+='<div style="border:1px solid #e2e6ee;border-radius:13px;padding:14px 15px;margin-bottom:11px;background:#fff;">'
        + '<div style="display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin-bottom:6px;">'
          + '<strong style="font-size:13.5px;color:#0f1e3d;">'+escT(a.nomeExibicao||'Cliente')+'</strong>'
          + '<span style="color:#f5b301;font-size:13px;letter-spacing:1px;">'+estrelas(a.nota)+'</span>'
          + '<span style="font-size:10.5px;font-weight:800;color:#0f7a44;">✅ verificada</span>'
          + '<span style="font-size:11.5px;color:#8a94a8;margin-left:auto;display:flex;align-items:center;gap:8px;">'
            + dataBr(a.data)
            + (podeApagar(a)
                ? '<button type="button" data-apagar="'+a.__id+'" title="Apagar esta avaliação (até 7 dias)" style="border:1px solid #f4c7c3;background:#fdecea;color:#a93226;border-radius:7px;padding:3px 9px;font-size:11px;font-weight:800;cursor:pointer;font-family:inherit;">🗑️ Apagar</button>'
                : '')
          + '</span>'
        + '</div>'
        + '<div style="font-size:12px;font-weight:700;color:#0f1e3d;margin-bottom:6px;">'+escT(a.produtoNome||a.produtoSlug||'')+'</div>'
        + (a.texto?'<div style="font-size:13px;color:#3d4856;line-height:1.6;margin-bottom:8px;">'+escT(a.texto)+'</div>':'')
        + (function(){
            var ok = fotos.map(fotoSegura).filter(Boolean);
            if(!ok.length) return '';
            return '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">'
              + ok.map(function(f){return '<img src="'+escT(f)+'" style="width:60px;height:60px;object-fit:cover;border-radius:8px;border:1px solid #e2e6ee;" alt="">';}).join('')
              + '</div>';
          })()
        + (a.resposta
            ? '<div style="background:#f0f7ff;border:1px solid #cfe3ff;border-radius:9px;padding:9px 11px;">'
                + '<div style="font-size:10.5px;font-weight:800;text-transform:uppercase;letter-spacing:.5px;color:#1f6feb;margin-bottom:3px;">Sua resposta</div>'
                + '<div style="font-size:12.5px;color:#0f1e3d;line-height:1.55;">'+escT(a.resposta)+'</div>'
              + '</div>'
            : '<textarea id="resp_'+a.__id+'" placeholder="Escreva um agradecimento ou um comentário..." style="width:100%;box-sizing:border-box;min-height:64px;border:1.5px solid #e2e6ee;border-radius:9px;padding:10px 12px;font-size:12.5px;font-family:inherit;color:#0f1e3d;resize:vertical;"></textarea>'
              + '<button type="button" data-responder="'+a.__id+'" style="margin-top:7px;background:#1f6feb;color:#fff;border:none;border-radius:8px;padding:8px 14px;font-size:12px;font-weight:800;cursor:pointer;font-family:inherit;">Responder</button>')
      + '</div>';
    });
    corpo.innerHTML=h;
        corpo.querySelectorAll('[data-apagar]').forEach(function(b){
      b.onclick=function(){
        var id=b.getAttribute('data-apagar');
        var alvo=null;
        todas.forEach(function(a){ if(a.__id===id) alvo=a; });
        if(!alvo) return;
        if(!podeApagar(alvo)){
          alert('Só é possível apagar avaliações com menos de 7 dias.');
          return;
        }
        if(!confirm('Apagar a avaliação de '+(alvo.nomeExibicao||'cliente')+' ('+alvo.nota+' estrela'+(alvo.nota>1?'s':'')+')?\n\nEssa ação não pode ser desfeita.')) return;
        b.disabled=true; b.textContent='...';
        db.collection('avaliacoes').doc(id).delete()
          .then(function(){
            todas=todas.filter(function(a){ return a.__id!==id; });
            pintar();
          })
          .catch(function(e){
            console.error('apagar avaliação:',e);
            b.disabled=false; b.textContent='🗑️ Apagar';
            alert('Não foi possível apagar. Confira se as regras do Firestore foram publicadas com allow delete.');
          });
      };
    });

    corpo.querySelectorAll('[data-responder]').forEach(function(b){
      b.onclick=function(){
        var id=b.getAttribute('data-responder');
        var ta=document.getElementById('resp_'+id);
        var txt=ta?(ta.value||'').trim():'';
        if(txt.length<2){ if(ta) ta.focus(); return; }
        b.disabled=true; b.textContent='Enviando...';
        db.collection('avaliacoes').doc(id)
          .set({resposta:txt,respostaData:Date.now()},{merge:true})
          .then(function(){
            todas.forEach(function(a){ if(a.__id===id){ a.resposta=txt; a.respostaData=Date.now(); } });
            pintar();
          })
          .catch(function(e){
            console.error('resposta:',e);
            b.disabled=false; b.textContent='Responder';
            alert('Não foi possível salvar a resposta.');
          });
      };
    });
  }
})();

/* ============================================================
   ADMIN CARRINHOS — CRM de carrinhos abandonados
   Lê a coleção "carrinhos" do Firestore.
   Marcação de "contatado" fica no navegador do admin.
   ============================================================ */
(function(){
  var VER='10.12.2';
  var CFG={
    apiKey:"AIzaSyAZwBSpyU9KAsrvqjVaFIShbdhoPu-C11s",
    authDomain:"meu3dlabs-loja.firebaseapp.com",
    projectId:"meu3dlabs-loja",
    storageBucket:"meu3dlabs-loja.firebasestorage.app",
    messagingSenderId:"429562795244",
    appId:"1:429562795244:web:d9d54e2b30941ab8eb81c9"
  };
  var CHAVE_CONTATO='m3d_carrinhos_contatados';
  var pronto=false, carregando=false, db=null, todos=[], filtro='abertos';

  function fb(cb){
    if(pronto){ cb(); return; }
    if(carregando){ setTimeout(function(){ fb(cb); },150); return; }
    carregando=true;
    var urls=[
      'https://www.gstatic.com/firebasejs/'+VER+'/firebase-app-compat.js',
      'https://www.gstatic.com/firebasejs/'+VER+'/firebase-auth-compat.js',
      'https://www.gstatic.com/firebasejs/'+VER+'/firebase-firestore-compat.js'
    ];
    var i=0;
    (function next(){
      if(i>=urls.length){
        try{
          var nomeApp='m3dCrm';
          var existente=null;
          for(var k=0;k<firebase.apps.length;k++){
            if(firebase.apps[k].name===nomeApp){ existente=firebase.apps[k]; break; }
          }
          appCrm = existente || firebase.initializeApp(CFG,nomeApp);
        }catch(e){
          try{ appCrm=firebase.app(nomeApp); }catch(e2){ appCrm=null; }
        }
        db=appCrm.firestore();
        pronto=true; carregando=false; cb();
        return;
      }
      var s=document.createElement('script');
      s.src=urls[i++];
      s.onload=next;
      s.onerror=function(){ carregando=false; };
      document.head.appendChild(s);
    })();
  }

  var appCrm=null;
  function garantirAuth(){
    var a=appCrm.auth();
    if(a.currentUser) return Promise.resolve(a.currentUser);
    return a.signInAnonymously().then(function(c){ return c.user; });
  }
  function contatados(){
    try{ var l=JSON.parse(localStorage.getItem(CHAVE_CONTATO)||'{}'); return l&&typeof l==='object'?l:{}; }
    catch(e){ return {}; }
  }
  function marcarContatado(uid){
    var m=contatados(); m[uid]=Date.now();
    try{ localStorage.setItem(CHAVE_CONTATO,JSON.stringify(m)); }catch(e){}
  }

  function injetar(){
    if(document.getElementById('btnCarrinhos')) return true;
    var alvo=document.getElementById('btnAvaliacoes')||document.getElementById('btnNoturno');
    if(!alvo||!alvo.parentNode) return false;
    var b=document.createElement('button');
    b.id='btnCarrinhos';
    b.type='button';
    b.textContent='🛒 Carrinhos';
    b.title='Ver carrinhos abandonados e recuperar clientes';
    b.style.cssText='background:#1f6feb;border:none;color:#fff;padding:10px 16px;border-radius:8px;font-weight:800;font-size:13px;cursor:pointer;font-family:inherit;white-space:nowrap;';
    b.onclick=abrir;
    alvo.parentNode.insertBefore(b, alvo.nextSibling);
    return true;
  }
  var tent=0;
  var timer=setInterval(function(){ if(injetar()||++tent>40) clearInterval(timer); },600);

  function escT(v){
    return String(v==null?'':v).replace(/[&<>"]/g,function(c){
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];
    });
  }
  function money(v){
    v=parseFloat(v)||0;
    return 'R$ '+v.toFixed(2).replace('.',',');
  }
  function quando(ts){
    var d=Math.floor((Date.now()-(parseInt(ts,10)||0))/60000);
    if(d<1) return 'agora';
    if(d<60) return 'há '+d+' min';
    var h=Math.floor(d/60);
    if(h<24) return 'há '+h+'h';
    var di=Math.floor(h/24);
    return 'há '+di+(di>1?' dias':' dia');
  }
  function foneFmt(f){
    var d=String(f||'').replace(/\D/g,'');
    if(d.length<10) return d||'sem telefone';
    return '('+d.slice(0,2)+') '+d.slice(2,7)+'-'+d.slice(7,11);
  }

  /* Envia o e-mail de carrinho abandonado direto pelo backend (1 clique) */
  function enviarEmailCarrinho(id, btn){
    var c=null;
    todos.forEach(function(x){ if(x.__id===id) c=x; });
    if(!c || !c.email) return;
    var rotulo=btn.textContent;
    btn.disabled=true;
    btn.textContent='Enviando...';
    var itens=(c.itens||[]).map(function(i){
      return { nome:i.nome||'', cor:i.cor||'', qtd:parseInt(i.qtd,10)||1, preco:parseFloat(i.preco)||0 };
    });
    fetch(API + '/admin/email/carrinho', {
      method:'POST',
      headers:{
        'Content-Type':'application/json',
        'Authorization':'Bearer '+token
      },
      body: JSON.stringify({ para:c.email, nome:c.nome, itens:itens, total:c.total })
    })
    .then(function(r){
      return r.json().then(function(j){ return { ok:r.ok, d:j||{} }; })
                    .catch(function(){ return { ok:r.ok, d:{} }; });
    })
    .then(function(res){
      if(!res.ok || !res.d.ok){
        var motivo=(res.d && (res.d.erro||res.d.error)) || ('HTTP '+res.status);
        throw new Error(motivo);
      }
      btn.textContent='✅ Enviado';
      marcarContatado(id);
      setTimeout(function(){
        btn.disabled=false;
        btn.textContent=rotulo;
        pintar();
      }, 1400);
    })
    .catch(function(e){
      console.error('envio de carrinho:',e);
      btn.disabled=false;
      btn.textContent=rotulo;
      alert('Não foi possível enviar o e-mail: ' + (e.message||'erro'));
    });
  }


  function abrir(){
    if(document.getElementById('carOverlay')) return;
    var ov=document.createElement('div');
    ov.id='carOverlay';
    ov.style.cssText='position:fixed;inset:0;background:rgba(15,30,61,.66);backdrop-filter:blur(3px);z-index:99998;display:flex;align-items:flex-start;justify-content:center;padding:24px 16px;overflow-y:auto;';
    ov.innerHTML=
      '<div style="background:#fff;border-radius:18px;max-width:880px;width:100%;padding:24px 22px;box-shadow:0 22px 64px rgba(15,30,61,.4);font-family:inherit;">'
      + '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:6px;">'
        + '<div style="font-size:19px;font-weight:800;color:#0f1e3d;">🛒 Carrinhos abandonados</div>'
        + '<div style="display:flex;gap:8px;align-items:center;">'
          + '<button type="button" id="carAtualizar" style="border:1px solid #dde3ee;background:#fff;color:#0f1e3d;border-radius:8px;padding:8px 12px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;">↻ Atualizar</button>'
          + '<button type="button" id="carFechar" style="width:36px;height:36px;border-radius:50%;border:1px solid #e2e6ee;background:#fff;font-size:17px;cursor:pointer;color:#0f1e3d;">✕</button>'
        + '</div>'
      + '</div>'
      + '<div style="font-size:12.5px;color:#5a6472;line-height:1.55;margin-bottom:12px;">Clientes logados que montaram carrinho e não finalizaram. Só aparecem carrinhos com mais de 30 minutos.</div>'
      + '<div id="carFiltros" style="display:flex;gap:8px;margin:0 0 14px;flex-wrap:wrap;">'
        + '<button type="button" data-f="abertos" style="background:#0f1e3d;color:#fff;border:none;border-radius:20px;padding:7px 14px;font-size:12.5px;font-weight:700;cursor:pointer;font-family:inherit;">Abertos</button>'
        + '<button type="button" data-f="contatados" style="background:#eef1f6;color:#0f1e3d;border:none;border-radius:20px;padding:7px 14px;font-size:12.5px;font-weight:700;cursor:pointer;font-family:inherit;">Contatados</button>'
        + '<button type="button" data-f="convertidos" style="background:#eef1f6;color:#0f1e3d;border:none;border-radius:20px;padding:7px 14px;font-size:12.5px;font-weight:700;cursor:pointer;font-family:inherit;">Convertidos</button>'
        + '<button type="button" data-f="todos" style="background:#eef1f6;color:#0f1e3d;border:none;border-radius:20px;padding:7px 14px;font-size:12.5px;font-weight:700;cursor:pointer;font-family:inherit;">Todos</button>'
      + '</div>'
      + '<div id="carCorpo" style="font-size:13px;color:#5a6472;line-height:1.6;">Carregando…</div>'
      + '</div>';
    document.body.appendChild(ov);
    ov.addEventListener('click',function(e){ if(e.target===ov) ov.remove(); });
    document.getElementById('carFechar').onclick=function(){ ov.remove(); };
    document.getElementById('carAtualizar').onclick=function(){ carregar(); };
    ov.querySelectorAll('#carFiltros button').forEach(function(b){
      b.onclick=function(){
        filtro=b.getAttribute('data-f');
        ov.querySelectorAll('#carFiltros button').forEach(function(x){
          var on=x.getAttribute('data-f')===filtro;
          x.style.background=on?'#0f1e3d':'#eef1f6';
          x.style.color=on?'#fff':'#0f1e3d';
        });
        pintar();
      };
    });
    fb(function(){ carregar(); });
  }

  function carregar(){
    var corpo=document.getElementById('carCorpo');
    if(corpo) corpo.textContent='Carregando carrinhos…';
    garantirAuth().then(function(){
      return db.collection('carrinhos').orderBy('atualizado','desc').limit(200).get();
    }).then(function(snap){
      todos=[];
      snap.forEach(function(d){
        var o=d.data()||{};
        o.__id=d.id;
        todos.push(o);
      });
      pintar();
    }).catch(function(e){
      console.error('carrinhos:',e);
      if(corpo){
        corpo.innerHTML='<div style="background:#fdecea;border:1px solid #f4c7c3;border-radius:10px;padding:12px 14px;color:#a93226;font-weight:600;">'
        + 'Não foi possível carregar. Confira se as regras do Firestore para a coleção <b>carrinhos</b> foram publicadas e se o login anônimo está ativo.</div>';
      }
    });
  }

  function mensagem(c){
    var itens=(c.itens||[]);
    var lista=itens.map(function(i){
      return i.qtd+'x '+i.nome+(i.cor?' ('+i.cor+')':'');
    }).join(', ');
    var primeiro=(itens[0]&&itens[0].nome)||'sua peça';
    var nome=String(c.nome||'').trim().split(/\s+/)[0]||'tudo bem';
    return 'Oi, '+nome+'! Vi que você deixou '+primeiro+' no carrinho aqui na Meu 3D Labs. '
      + (itens.length>1?'Junto com '+lista+'. ':'')
      + 'Ainda está disponível — quer que eu reserve para você?';
  }

  function pintar(){
    var corpo=document.getElementById('carCorpo');
    if(!corpo) return;
    var map=contatados();
    var MIN=30*60*1000;
    var lista=todos.filter(function(c){
      var idade=Date.now()-(parseInt(c.atualizado,10)||0);
      var feito=!!c.convertido;
      var cont=!!map[c.__id];
      if(filtro==='convertidos') return feito;
      if(filtro==='contatados') return !feito && cont;
      if(filtro==='abertos') return !feito && !cont && idade>MIN;
      return true;
    });

    if(!lista.length){
      corpo.innerHTML='<div style="background:#eaf6ee;border:1px solid #cbe5d2;border-radius:10px;padding:14px 16px;color:#186a35;font-weight:700;">'
        + (filtro==='abertos'?'Nenhum carrinho abandonado agora. 🎉':'Nada nesta aba.')+'</div>';
      return;
    }

    var h='';
    lista.forEach(function(c){
      var itens=(c.itens||[]);
      var cont=!!map[c.__id];
      var feito=!!c.convertido;
      var zap=String(c.fone||'').replace(/\D/g,'');
      var msg=mensagem(c);
      var etq = feito
        ? '<span style="background:#eaf6ee;color:#186a35;font-size:10.5px;font-weight:800;padding:3px 9px;border-radius:9px;">✅ Convertido</span>'
        : (cont?'<span style="background:#fff4d6;color:#8a5a00;font-size:10.5px;font-weight:800;padding:3px 9px;border-radius:9px;">📨 Contatado</span>':'');

      h+='<div style="border:1px solid #e2e6ee;border-radius:13px;padding:14px 15px;margin-bottom:11px;background:#fff;">'
        + '<div style="display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin-bottom:6px;">'
          + '<strong style="font-size:13.5px;color:#0f1e3d;">'+escT(c.nome||'Cliente sem nome')+'</strong>'
          + etq
          + '<span style="font-size:11.5px;color:#8a94a8;margin-left:auto;">'+quando(c.atualizado)+'</span>'
        + '</div>'
        + '<div style="font-size:12.5px;color:#5a6472;margin-bottom:6px;">'+escT(foneFmt(c.fone))+(c.email?' · '+escT(c.email):'')+'</div>'
        + '<div style="font-size:12.5px;color:#3d4856;line-height:1.6;margin-bottom:6px;">'
          + itens.map(function(i){
              return escT(i.qtd+'x '+i.nome+(i.cor?' ('+i.cor+')':''));
            }).join(' · ')
        + '</div>'
        + '<div style="font-size:14px;font-weight:800;color:#f26522;margin-bottom:10px;">'+money(c.total)+'</div>';

      if(!feito && (zap || c.email)){
        h+='<div style="display:flex;gap:7px;flex-wrap:wrap;">';
        if(zap){
          h+='<a href="https://wa.me/55'+zap+'?text='+encodeURIComponent(msg)+'" target="_blank" rel="noopener" '
            + 'style="background:#25d366;color:#fff;border-radius:8px;padding:9px 14px;font-size:12px;font-weight:800;text-decoration:none;">📱 Abrir WhatsApp</a>';
        }
        if(c.email){
          h+='<button type="button" data-email="'+c.__id+'" '
            + 'style="background:#0f1e3d;color:#fff;border:none;border-radius:8px;padding:9px 14px;font-size:12px;font-weight:800;cursor:pointer;font-family:inherit;">✉️ Enviar e-mail</button>';
        }
        h+='<button type="button" data-copiar="'+c.__id+'" style="border:1px solid #dde3ee;background:#fff;color:#0f1e3d;border-radius:8px;padding:9px 12px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;">Copiar mensagem</button>'
          + (cont?'':'<button type="button" data-contatar="'+c.__id+'" style="border:1px solid #0f7e44;background:#eaf6ee;color:#186a35;border-radius:8px;padding:9px 12px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;">Marcar contatado</button>')
          + '</div>';
      }
      h+='</div>';
    });
    corpo.innerHTML=h;

    corpo.querySelectorAll('[data-copiar]').forEach(function(b){
      b.onclick=function(){
        var id=b.getAttribute('data-copiar');
        var c=null;
        todos.forEach(function(x){ if(x.__id===id) c=x; });
        if(!c) return;
        var txt=mensagem(c);
        function ok(){ b.textContent='✅ Copiado'; setTimeout(function(){ b.textContent='Copiar mensagem'; },1800); }
        if(navigator.clipboard&&navigator.clipboard.writeText){
          navigator.clipboard.writeText(txt).then(ok).catch(function(){ alert(txt); });
        }else{ alert(txt); }
      };
    });
    corpo.querySelectorAll('[data-email]').forEach(function(b){
      b.onclick=function(){ enviarEmailCarrinho(b.getAttribute('data-email'), b); };
    });

    corpo.querySelectorAll('[data-contatar]').forEach(function(b){
      b.onclick=function(){
        marcarContatado(b.getAttribute('data-contatar'));
        pintar();
      };
    });
  }
})();

/* ============================================================
   ADMIN ANIVERSARIANTES — CRM de aniversário
   Lê clientes_crm. Mês inteiro. Botão de WhatsApp e e-mail.
   ============================================================ */
(function(){
  var VER='10.12.2';
  var CFG={
    apiKey:"AIzaSyAZwBSpyU9KAsrvqjVaFIShbdhoPu-C11s",
    authDomain:"meu3dlabs-loja.firebaseapp.com",
    projectId:"meu3dlabs-loja",
    storageBucket:"meu3dlabs-loja.firebasestorage.app",
    messagingSenderId:"429562795244",
    appId:"1:429562795244:web:d9d54e2b30941ab8eb81c9"
  };
  var CUPOM='MEUANIVERSARIO3D';
  var MESES=['janeiro','fevereiro','março','abril','maio','junho',
             'julho','agosto','setembro','outubro','novembro','dezembro'];
  var CHAVE_ENVIO='m3d_aniversario_enviados';
  var pronto=false, carregando=false, db=null, todos=[], mesSel=new Date().getMonth()+1;

  function fb(cb){
    if(pronto){ cb(); return; }
    if(carregando){ setTimeout(function(){ fb(cb); },150); return; }
    carregando=true;
    var urls=[
      'https://www.gstatic.com/firebasejs/'+VER+'/firebase-app-compat.js',
      'https://www.gstatic.com/firebasejs/'+VER+'/firebase-auth-compat.js',
      'https://www.gstatic.com/firebasejs/'+VER+'/firebase-firestore-compat.js'
    ];
    var i=0;
    (function next(){
      if(i>=urls.length){
        try{
          var nomeApp='m3dCrm';
          var existente=null;
          for(var k=0;k<firebase.apps.length;k++){
            if(firebase.apps[k].name===nomeApp){ existente=firebase.apps[k]; break; }
          }
          appCrm = existente || firebase.initializeApp(CFG,nomeApp);
        }catch(e){
          try{ appCrm=firebase.app(nomeApp); }catch(e2){ appCrm=null; }
        }
        db=appCrm.firestore();
        pronto=true; carregando=false; cb();
        return;
      }
      var s=document.createElement('script');
      s.src=urls[i++];
      s.onload=next;
      s.onerror=function(){ carregando=false; };
      document.head.appendChild(s);
    })();
  }

  var appCrm=null;
  function garantirAuth(){
    var a=appCrm.auth();
    if(a.currentUser) return Promise.resolve(a.currentUser);
    return a.signInAnonymously().then(function(c){ return c.user; });
  }
  function enviados(){
    try{ var l=JSON.parse(localStorage.getItem(CHAVE_ENVIO)||'{}'); return l&&typeof l==='object'?l:{}; }
    catch(e){ return {}; }
  }
  function marcarEnviado(uid){
    var m=enviados(); m[uid]=Date.now();
    try{ localStorage.setItem(CHAVE_ENVIO,JSON.stringify(m)); }catch(e){}
  }

  function injetar(){
    if(document.getElementById('btnAniversario')) return true;
    var alvo=document.getElementById('btnCarrinhos')||document.getElementById('btnAvaliacoes');
    if(!alvo||!alvo.parentNode) return false;
    var b=document.createElement('button');
    b.id='btnAniversario';
    b.type='button';
    b.textContent='🎂 Aniversariantes';
    b.title='Clientes que fazem aniversário no mês';
    b.style.cssText='background:#c2185b;border:none;color:#fff;padding:10px 16px;border-radius:8px;font-weight:800;font-size:13px;cursor:pointer;font-family:inherit;white-space:nowrap;';
    b.onclick=abrir;
    alvo.parentNode.insertBefore(b, alvo.nextSibling);
    return true;
  }
  var tent=0;
  var timer=setInterval(function(){ if(injetar()||++tent>40) clearInterval(timer); },600);

  function escT(v){
    return String(v==null?'':v).replace(/[&<>"]/g,function(c){
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];
    });
  }
  function foneFmt(f){
    var d=String(f||'').replace(/\D/g,'');
    if(d.length<10) return 'sem telefone';
    return '('+d.slice(0,2)+') '+d.slice(2,7)+'-'+d.slice(7,11);
  }
  function primeiroNome(n){
    return String(n||'').trim().split(/\s+/)[0] || 'cliente';
  }

  /* Emojis gerados por código Unicode — imunes a erro de encoding do arquivo */
  var EMOJI_BOLO    = String.fromCodePoint(0x1F382);        /* 🎂 bolo */
  var EMOJI_PRESENTE = String.fromCodePoint(0x1F381);       /* 🎁 presente */

  function msgWhats(c){
    return EMOJI_BOLO + ' Feliz mês de aniversário, '+primeiroNome(c.nome)+'!\n\n'
      + 'A Meu 3D Labs separou um presente: 10% de desconto em qualquer peça da loja durante todo o mês de '
      + MESES[mesSel-1]+'.\n\n'
      + EMOJI_PRESENTE + ' Cupom: '+CUPOM+'\n'
      + 'Vale uma vez, até o último dia do mês.\n\n'
      + 'meu3dlabs.com.br/loja';
  }
  function msgEmail(c){
    return 'Olá, '+primeiroNome(c.nome)+'!\n\n'
      + 'Passando para desejar um feliz mês de aniversário! ' + EMOJI_BOLO + '\n\n'
      + 'A Meu 3D Labs separou um presente para você: 10% de desconto em qualquer peça da loja durante todo o mês de '
      + MESES[mesSel-1]+'.\n\n'
      + 'Cupom: '+CUPOM+'\n'
      + 'Use no checkout em meu3dlabs.com.br/loja\n'
      + 'Vale uma vez, até o último dia do mês.\n\n'
      + 'Qualquer dúvida, é só responder este e-mail ou chamar no WhatsApp.\n\n'
      + 'Meu 3D Labs';
  }

  /* Envia o e-mail de aniversário direto pelo backend (1 clique) */
  function enviarEmailAniversario(id, btn){
    var c=null;
    todos.forEach(function(x){ if(x.__id===id) c=x; });
    if(!c || !c.email) return;
    var rotulo=btn.textContent;
    btn.disabled=true;
    btn.textContent='Enviando...';
    fetch(API + '/admin/email/aniversario', {
      method:'POST',
      headers:{
        'Content-Type':'application/json',
        'Authorization':'Bearer '+token
      },
      body: JSON.stringify({ para:c.email, nome:c.nome, mes:mesSel })
    })
    .then(function(r){
      return r.json().then(function(j){ return { ok:r.ok, d:j||{} }; })
                    .catch(function(){ return { ok:r.ok, d:{} }; });
    })
    .then(function(res){
      if(!res.ok || !res.d.ok){
        var motivo=(res.d && (res.d.erro||res.d.error)) || ('HTTP '+res.status);
        throw new Error(motivo);
      }
      btn.textContent='✅ Enviado';
      marcarEnviado(id);
      setTimeout(function(){
        btn.disabled=false;
        btn.textContent=rotulo;
        pintar();
      }, 1400);
    })
    .catch(function(e){
      console.error('envio de aniversário:',e);
      btn.disabled=false;
      btn.textContent=rotulo;
      alert('Não foi possível enviar o e-mail: ' + (e.message||'erro'));
    });
  }


  function abrir(){
    if(document.getElementById('anivOverlay')) return;
    var opts='';
    for(var m=1;m<=12;m++){
      opts+='<option value="'+m+'"'+(m===mesSel?' selected':'')+'>'+MESES[m-1].charAt(0).toUpperCase()+MESES[m-1].slice(1)+'</option>';
    }
    var ov=document.createElement('div');
    ov.id='anivOverlay';
    ov.style.cssText='position:fixed;inset:0;background:rgba(15,30,61,.66);backdrop-filter:blur(3px);z-index:99998;display:flex;align-items:flex-start;justify-content:center;padding:24px 16px;overflow-y:auto;';
    ov.innerHTML=
      '<div style="background:#fff;border-radius:18px;max-width:880px;width:100%;padding:24px 22px;box-shadow:0 22px 64px rgba(15,30,61,.4);font-family:inherit;">'
      + '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:6px;">'
        + '<div style="font-size:19px;font-weight:800;color:#0f1e3d;">🎂 Aniversariantes</div>'
        + '<div style="display:flex;gap:8px;align-items:center;">'
          + '<button type="button" id="anivAtualizar" style="border:1px solid #dde3ee;background:#fff;color:#0f1e3d;border-radius:8px;padding:8px 12px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;">↻ Atualizar</button>'
          + '<button type="button" id="anivFechar" style="width:36px;height:36px;border-radius:50%;border:1px solid #e2e6ee;background:#fff;font-size:17px;cursor:pointer;color:#0f1e3d;">✕</button>'
        + '</div>'
      + '</div>'
      + '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:10px 0 14px;">'
        + '<label style="font-size:12.5px;font-weight:700;color:#5a6472;">Mês:</label>'
        + '<select id="anivMes" style="padding:9px 12px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:inherit;color:#0f1e3d;font-weight:700;">'+opts+'</select>'
        + '<span id="anivResumo" style="font-size:12.5px;color:#8a94a8;"></span>'
      + '</div>'
      + '<div style="background:#f0f7ff;border:1px solid #cfe3ff;border-radius:10px;padding:11px 13px;font-size:12.5px;color:#1f6feb;font-weight:600;line-height:1.5;margin-bottom:14px;">'
        + 'Cupom liberado: <b>'+CUPOM+'</b> · 10% · vale o mês inteiro, uma vez.'
      + '</div>'
      + '<div id="anivCorpo" style="font-size:13px;color:#5a6472;line-height:1.6;">Carregando…</div>'
      + '</div>';
    document.body.appendChild(ov);
    ov.addEventListener('click',function(e){ if(e.target===ov) ov.remove(); });
    document.getElementById('anivFechar').onclick=function(){ ov.remove(); };
    document.getElementById('anivAtualizar').onclick=function(){ carregar(); };
    document.getElementById('anivMes').onchange=function(){
      mesSel=parseInt(this.value,10)||1;
      carregar();
    };
    fb(function(){ carregar(); });
  }

  function carregar(){
    var corpo=document.getElementById('anivCorpo');
    var resumo=document.getElementById('anivResumo');
    if(corpo) corpo.textContent='Carregando aniversariantes…';
    garantirAuth().then(function(){
      return db.collection('clientes_crm').limit(1000).get();
    }).then(function(snap){
      var todosBrutos=[];
      snap.forEach(function(d){
        var o=d.data()||{};
        o.__id=d.id;
        todosBrutos.push(o);
      });

      window.__m3dCRMTotal = todosBrutos.length;

      /* filtro no navegador: aceita número ou texto */
      todos=todosBrutos.filter(function(c){
        return parseInt(c.nascimentoMes,10)===mesSel;
      });

      todos.sort(function(a,b){
        return (parseInt(a.nascimentoDia,10)||0)-(parseInt(b.nascimentoDia,10)||0);
      });

      /* diagnóstico visível quando a coleção está vazia */
      if(!todosBrutos.length){
        var corpoVazio=document.getElementById('anivCorpo');
        if(corpoVazio){
          corpoVazio.innerHTML='<div style="background:#fff4d6;border:1px solid #f0dca8;border-radius:10px;'
            + 'padding:14px 16px;color:#8a5a00;font-weight:600;line-height:1.6;">'
            + 'A coleção <b>clientes_crm</b> está vazia no Firestore. '
            + 'O espelho de CRM é gravado quando o cliente entra na loja ou em Minha conta. '
            + 'Confira também se as regras de <b>clientes_crm</b> foram publicadas.</div>';
        }
        if(resumo) resumo.textContent='coleção vazia';
        return;
      }

      pintar();
    }).catch(function(e){
      console.error('aniversariantes:',e);
      if(corpo){
        corpo.innerHTML='<div style="background:#fdecea;border:1px solid #f4c7c3;border-radius:10px;padding:12px 14px;color:#a93226;font-weight:600;">'
        + 'Não foi possível carregar. Confira se as regras da coleção <b>clientes_crm</b> foram publicadas.</div>';
      }
    });
  }

  function pintar(){
    var corpo=document.getElementById('anivCorpo');
    var resumo=document.getElementById('anivResumo');
    if(!corpo) return;
    var map=enviados();

    if(resumo){
      resumo.textContent = todos.length
        ? todos.length + (todos.length>1?' aniversariantes':' aniversariante') + ' em ' + MESES[mesSel-1]
        : 'nenhum aniversariante em ' + MESES[mesSel-1];
    }

    if(!todos.length){
      corpo.innerHTML='<div style="background:#eaf6ee;border:1px solid #cbe5d2;border-radius:10px;padding:14px 16px;color:#186a35;font-weight:700;">'
        + 'Nenhum cliente cadastrado com aniversário em '+MESES[mesSel-1]+'.</div>';
      return;
    }

    var h='';
    todos.forEach(function(c){
      var enviado=!!map[c.__id];
      var zap=String(c.whatsapp||'').replace(/\D/g,'');
      var dia=parseInt(c.nascimentoDia,10)||0;

      h+='<div style="border:1px solid #e2e6ee;border-radius:13px;padding:14px 15px;margin-bottom:11px;background:#fff;">'
        + '<div style="display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin-bottom:6px;">'
          + '<strong style="font-size:13.5px;color:#0f1e3d;">'+escT(c.nome||'Cliente sem nome')+'</strong>'
          + '<span style="background:#fce4ec;color:#c2185b;font-size:10.5px;font-weight:800;padding:3px 9px;border-radius:9px;">🎂 dia '+dia+'</span>'
          + (enviado?'<span style="background:#fff4d6;color:#8a5a00;font-size:10.5px;font-weight:800;padding:3px 9px;border-radius:9px;">📨 Enviado</span>':'')
          + (c.email?'':'<span style="background:#eef1f6;color:#5a6472;font-size:10.5px;font-weight:800;padding:3px 9px;border-radius:9px;">sem e-mail</span>')
        + '</div>'
        + '<div style="font-size:12.5px;color:#5a6472;margin-bottom:10px;">'
          + escT(foneFmt(c.whatsapp)) + (c.email?' · '+escT(c.email):'')
        + '</div>'
        + '<div style="display:flex;gap:7px;flex-wrap:wrap;">';

      if(zap){
        h+='<a href="https://wa.me/55'+zap+'?text='+encodeURIComponent(msgWhats(c))+'" target="_blank" rel="noopener" '
          + 'data-enviado="'+c.__id+'" '
          + 'style="background:#25d366;color:#fff;border-radius:8px;padding:9px 14px;font-size:12px;font-weight:800;text-decoration:none;">📱 WhatsApp</a>';
      }
      if(c.email){
        h+='<button type="button" data-email="'+c.__id+'" '
          + 'style="background:#0f1e3d;color:#fff;border:none;border-radius:8px;padding:9px 14px;font-size:12px;font-weight:800;cursor:pointer;font-family:inherit;">✉️ Enviar e-mail</button>';
      }
      h+='<button type="button" data-copiar="'+c.__id+'" style="border:1px solid #dde3ee;background:#fff;color:#0f1e3d;border-radius:8px;padding:9px 12px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;">Copiar</button>'
        + '</div></div>';
    });
    corpo.innerHTML=h;

    corpo.querySelectorAll('[data-enviado]').forEach(function(a){
      a.addEventListener('click',function(){ marcarEnviado(a.getAttribute('data-enviado')); });
    });

    corpo.querySelectorAll('[data-email]').forEach(function(b){
      b.onclick=function(){ enviarEmailAniversario(b.getAttribute('data-email'), b); };
    });

    corpo.querySelectorAll('[data-copiar]').forEach(function(b){
      b.onclick=function(){
        var id=b.getAttribute('data-copiar');
        var c=null;
        todos.forEach(function(x){ if(x.__id===id) c=x; });
        if(!c) return;
        var txt=msgWhats(c);
        function ok(){ b.textContent='✅ Copiado'; setTimeout(function(){ b.textContent='Copiar'; },1800); }
        if(navigator.clipboard&&navigator.clipboard.writeText){
          navigator.clipboard.writeText(txt).then(ok).catch(function(){ alert(txt); });
        }else{ alert(txt); }
      };
    });
  }
})();

/* ============================================================
   ADMIN CUPONS — painel com 3 abas: Cupons | Uso | Afiliados
   ============================================================ */
(function(){
  var tent = 0;
  var afiliados = [];
  var abaAtual = 'cupons';
  var cupomEditandoId = null;

  function injetar(){
    if(document.getElementById('btnCupons')) return true;
    var alvo = document.getElementById('btnAniversario')
            || document.getElementById('btnCarrinhos')
            || document.getElementById('btnAvaliacoes')
            || document.getElementById('btnReotimizarMidia')
            || document.getElementById('btnNoturno');
    if(!alvo || !alvo.parentNode) return false;
    var b = document.createElement('button');
    b.id = 'btnCupons';
    b.type = 'button';
    b.textContent = '🎟️ Cupons';
    b.title = 'Cupons, uso e afiliados';
    b.style.cssText = 'background:#0f7a44;border:none;color:#fff;padding:10px 16px;border-radius:8px;font-weight:800;font-size:13px;cursor:pointer;font-family:inherit;white-space:nowrap;';
    b.onclick = abrir;
    alvo.parentNode.insertBefore(b, alvo.nextSibling);
    return true;
  }
  var timer = setInterval(function(){ if(injetar() || ++tent > 40) clearInterval(timer); }, 600);

  function money(v){ v = parseFloat(v) || 0; return 'R$ ' + v.toFixed(2).replace('.', ','); }
  function dataBr(iso){
    if(!iso) return '';
    try{
      var d = new Date(iso);
      return d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric'})
        + ' ' + d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
    }catch(e){ return ''; }
  }
  function aviso(txt, erro){
    var m = document.getElementById('cupMsg');
    if(!m) return;
    if(!txt){ m.style.display = 'none'; m.textContent = ''; return; }
    m.style.display = 'block';
    m.style.color = erro ? '#a93226' : '#0f7a44';
    m.textContent = txt;
  }

  function abrir(){
    if(document.getElementById('cupOverlay')) return;
    var ov = document.createElement('div');
    ov.id = 'cupOverlay';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(15,30,61,.66);backdrop-filter:blur(3px);z-index:99998;display:flex;align-items:flex-start;justify-content:center;padding:24px 16px;overflow-y:auto;';
    ov.innerHTML =
      '<div style="background:#fff;border-radius:18px;max-width:820px;width:100%;padding:24px 22px;box-shadow:0 22px 64px rgba(15,30,61,.4);font-family:inherit;">'
      + '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px;">'
        + '<div style="font-size:19px;font-weight:800;color:#0f1e3d;">🎟️ Cupons e afiliados</div>'
        + '<button type="button" id="cupFechar" style="width:36px;height:36px;border-radius:50%;border:1px solid #e2e6ee;background:#fff;font-size:17px;cursor:pointer;color:#0f1e3d;">✕</button>'
      + '</div>'
      + '<div id="cupAbas" style="display:flex;gap:6px;background:#f0f2f6;border-radius:999px;padding:4px;margin-bottom:16px;">'
        + '<button type="button" data-aba="cupons" style="flex:1;padding:9px 6px;border:none;border-radius:999px;font-weight:700;font-size:12.5px;cursor:pointer;font-family:inherit;">Cupons</button>'
        + '<button type="button" data-aba="uso" style="flex:1;padding:9px 6px;border:none;border-radius:999px;font-weight:700;font-size:12.5px;cursor:pointer;font-family:inherit;">Uso</button>'
        + '<button type="button" data-aba="afiliados" style="flex:1;padding:9px 6px;border:none;border-radius:999px;font-weight:700;font-size:12.5px;cursor:pointer;font-family:inherit;">Afiliados</button>'
        + '<button type="button" data-aba="candidaturas" style="flex:1;padding:9px 6px;border:none;border-radius:999px;font-weight:700;font-size:12.5px;cursor:pointer;font-family:inherit;position:relative;">Candidaturas<span id="cupCandBadge" style="display:none;position:absolute;top:2px;right:4px;background:#c0392b;color:#fff;font-size:9px;font-weight:900;border-radius:9px;padding:1px 5px;"></span></button>'
      + '</div>'
      + '<div id="cupMsg" style="font-size:12px;font-weight:700;margin-bottom:10px;display:none;"></div>'
      + '<div id="cupCorpo"></div>'
      + '</div>';
    document.body.appendChild(ov);
    ov.addEventListener('click', function(e){ if(e.target === ov) ov.remove(); });
    document.getElementById('cupFechar').onclick = function(){ ov.remove(); };
    ov.querySelectorAll('#cupAbas button').forEach(function(b){
      b.onclick = function(){ trocarAba(b.getAttribute('data-aba')); };
    });
    carregarAfiliados().then(function(){ trocarAba('cupons'); });
  }

  function trocarAba(a){
    abaAtual = a;
    var ov = document.getElementById('cupOverlay');
    if(!ov) return;
    ov.querySelectorAll('#cupAbas button').forEach(function(b){
      var on = b.getAttribute('data-aba') === a;
      b.style.background = on ? '#0f1e3d' : 'transparent';
      b.style.color = on ? '#fff' : '#5a6472';
    });
    aviso('');
    var corpo = document.getElementById('cupCorpo');
    if(!corpo) return;
    if(a === 'cupons') pintarCupons(corpo);
    if(a === 'uso') pintarUso(corpo);
    if(a === 'afiliados') pintarAfiliados(corpo);
        if(a === 'candidaturas') pintarCandidaturas(corpo);
  }

  function carregarAfiliados(){
    return api('/loja/afiliados')
      .then(function(r){ afiliados = Array.isArray(r) ? r : []; })
      .catch(function(){ afiliados = []; });
  }

  /* ================= ABA CUPONS ================= */
  function pintarCupons(corpo){
    var optsAfil = '<option value="">Sem afiliado (cupom da loja)</option>';
    afiliados.forEach(function(a){
      if(!a.ativo) return;
      optsAfil += '<option value="' + a.id + '">' + esc(a.nome) + ' · ' + (parseFloat(a.comissao)||0) + '%</option>';
    });

    corpo.innerHTML =
      '<div style="background:#f8f9fc;border:1.5px solid #e2e6ee;border-radius:12px;padding:14px;margin-bottom:16px;">'
      + '<div style="font-size:11px;font-weight:800;letter-spacing:.5px;text-transform:uppercase;color:#8a94a8;margin-bottom:10px;">Novo cupom</div>'
      + '<div style="display:flex;gap:8px;flex-wrap:wrap;">'
        + '<input id="cupCodigo" type="text" maxlength="24" placeholder="CODIGO" style="flex:1;min-width:130px;padding:11px 12px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:monospace;font-weight:700;text-transform:uppercase;color:#0f1e3d;">'
        + '<select id="cupTipo" style="padding:11px 8px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:inherit;color:#0f1e3d;font-weight:700;"><option value="porcentagem">%</option><option value="fixo">R$</option></select>'
        + '<input id="cupValor" type="number" step="0.01" min="0" placeholder="10" style="width:86px;padding:11px 12px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:inherit;color:#0f1e3d;">'
        + '<input id="cupMinimo" type="number" step="0.01" min="0" placeholder="mín. R$" style="width:94px;padding:11px 12px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:inherit;color:#0f1e3d;">'
      + '</div>'
      + '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px;background:#fff8f4;border:1.5px dashed #f2b28f;border-radius:9px;padding:10px 12px;">'
        + '<span style="font-size:11.5px;font-weight:800;color:#b26a00;white-space:nowrap;">🎁 Na 1ª compra do cliente</span>'
        + '<input id="cupPrimeira" type="number" step="0.01" min="0" placeholder="ex.: 12" style="width:100px;padding:9px 11px;border:1.5px solid #f2b28f;border-radius:8px;font-size:13px;font-family:inherit;color:#0f1e3d;font-weight:700;">'
        + '<span style="font-size:11px;color:#8a5a00;line-height:1.4;">vazio = sem bônus</span>'
      + '</div>'
      + '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:10px;">'
        + '<select id="cupAfiliado" style="flex:1;min-width:180px;padding:9px 10px;border:1.5px solid #dde3ee;border-radius:8px;font-size:12px;font-family:inherit;color:#0f1e3d;font-weight:700;">' + optsAfil + '</select>'
        + '<input id="cupComissao" type="number" step="0.5" min="0" max="100" placeholder="comissão %" style="width:112px;padding:9px 10px;border:1.5px solid #dde3ee;border-radius:8px;font-size:12px;font-family:inherit;color:#0f1e3d;">'
      + '</div>'
      + '<div style="display:flex;gap:14px;flex-wrap:wrap;align-items:center;margin-top:10px;">'
        + '<label style="font-size:12px;font-weight:700;color:#5a6472;cursor:pointer;"><input type="checkbox" id="cupUnico" checked> Uso único por cliente</label>'
        + '<label style="font-size:12px;font-weight:700;color:#5a6472;">Regra: '
          + '<select id="cupRegra" style="padding:7px 8px;border:1.5px solid #dde3ee;border-radius:8px;font-size:12px;font-family:inherit;color:#0f1e3d;font-weight:700;">'
            + '<option value="">nenhuma</option><option value="aniversario">só no mês do aniversário</option>'
          + '</select>'
        + '</label>'
      + '</div>'
      + '<button type="button" id="cupCriar" style="margin-top:12px;width:100%;padding:12px;border:none;border-radius:9px;background:#0f1e3d;color:#fff;font-weight:800;font-size:13.5px;cursor:pointer;font-family:inherit;">Criar cupom</button>'
      + '<button type="button" id="cupCancelarEdicao" style="display:none;margin-top:8px;width:100%;padding:11px;border:1.5px solid #dde3ee;border-radius:9px;background:#fff;color:#0f1e3d;font-weight:800;font-size:13px;cursor:pointer;font-family:inherit;">Cancelar edição</button>'
      + '</div>'
      + '<div id="cupLista" style="font-size:13px;color:#5a6472;">Carregando…</div>';

    document.getElementById('cupCriar').onclick = criarCupom;
    document.getElementById('cupCancelarEdicao').onclick = cancelarEdicao;
    document.getElementById('cupCodigo').addEventListener('keydown', function(e){
      if(e.key === 'Enter'){ e.preventDefault(); criarCupom(); }
    });
    carregarCupons();
  }

  async function criarCupom(){
    var cod = (document.getElementById('cupCodigo').value || '').trim().toUpperCase().replace(/\s+/g, '');
    var tipo = document.getElementById('cupTipo').value;
    var valor = parseFloat(document.getElementById('cupValor').value) || 0;
    var minimo = parseFloat(document.getElementById('cupMinimo').value) || 0;
    var unico = document.getElementById('cupUnico').checked;
    var regra = document.getElementById('cupRegra').value || null;
    var afiliado_id = document.getElementById('cupAfiliado').value || null;
    var comissao = document.getElementById('cupComissao').value;
        var valorPrimeira = parseFloat(document.getElementById('cupPrimeira').value) || 0;
    var editando = cupomEditandoId;

    if(cod.length < 3){ aviso('O código precisa de ao menos 3 caracteres.', true); return; }
    if(!/^[A-Z0-9_-]+$/.test(cod)){ aviso('Use só letras, números, hífen e underline.', true); return; }
    if(valor <= 0){ aviso('Informe um valor maior que zero.', true); return; }
    if(tipo === 'porcentagem' && valor > 100){ aviso('O percentual não pode passar de 100.', true); return; }
        if(valorPrimeira > 0 && tipo === 'porcentagem' && valorPrimeira > 100){ aviso('O bônus da 1ª compra não pode passar de 100%.', true); return; }
    if(valorPrimeira > 0 && valorPrimeira <= valor){ aviso('O bônus da 1ª compra precisa ser MAIOR que o desconto normal.', true); return; }
    if(!afiliado_id && comissao !== ''){ aviso('Comissão só vale com afiliado selecionado.', true); return; }

    var btn = document.getElementById('cupCriar');
    btn.disabled = true;
    btn.textContent = editando ? 'Salvando...' : 'Criando...';
    aviso('');

    var corpoCupom = {
      codigo: cod, tipo: tipo, valor: valor, minimo: minimo,
      uso_unico: unico, regra: regra,
            afiliado_id: afiliado_id, comissao: comissao === '' ? null : comissao,
      valor_primeira: valorPrimeira > 0 ? valorPrimeira : null
    };

    try{
      if(editando){
        await api('/loja/cupons/' + editando, 'PUT', corpoCupom);
        cancelarEdicao();
        aviso('✅ Cupom ' + cod + ' atualizado.', false);
      }else{
        corpoCupom.ativo = true;
        await api('/loja/cupons', 'POST', corpoCupom);
        document.getElementById('cupCodigo').value = '';
        document.getElementById('cupValor').value = '';
        document.getElementById('cupMinimo').value = '';
                document.getElementById('cupPrimeira').value = '';
        document.getElementById('cupComissao').value = '';
        aviso('✅ Cupom ' + cod + ' criado e já ativo na loja.', false);
      }
      carregarCupons();
    }catch(e){
      aviso('Erro: ' + e.message, true);
    }

    btn.disabled = false;
    btn.textContent = cupomEditandoId ? '💾 Salvar alterações' : 'Criar cupom';
  }

  async function carregarCupons(){
    var box = document.getElementById('cupLista');
    if(!box) return;
    box.textContent = 'Carregando…';
    try{
      var rows = await api('/loja/cupons');
      var lista = Array.isArray(rows) ? rows : [];
      if(!lista.length){
        box.innerHTML = '<div style="background:#fff4d6;border:1px solid #f0dca8;border-radius:10px;padding:14px 16px;color:#8a5a00;font-weight:600;">Nenhum cupom cadastrado ainda.</div>';
        return;
      }
      var h = '';
      lista.forEach(function(c){
        var etqAtivo = c.ativo
          ? '<span style="background:#eaf6ee;color:#186a35;font-size:10.5px;font-weight:800;padding:3px 9px;border-radius:9px;">Ativo</span>'
          : '<span style="background:#eef1f6;color:#5a6472;font-size:10.5px;font-weight:800;padding:3px 9px;border-radius:9px;">Inativo</span>';
        var etqUnico = c.uso_unico
          ? '<span style="background:#f0f7ff;color:#1f6feb;font-size:10.5px;font-weight:800;padding:3px 9px;border-radius:9px;">uso único</span>'
          : '<span style="background:#fff4d6;color:#8a5a00;font-size:10.5px;font-weight:800;padding:3px 9px;border-radius:9px;">multiuso</span>';
                  var etqPrim = (parseFloat(c.valor_primeira) || 0) > 0
          ? '<span style="background:#fff4d6;color:#8a5a00;font-size:10.5px;font-weight:800;padding:3px 9px;border-radius:9px;">🎁 1ª compra ' + (parseFloat(c.valor_primeira)||0) + (String(c.tipo).toLowerCase()==='fixo'?' R$':'%') + '</span>'
          : '';
        var etqReg = c.regra
          ? '<span style="background:#fce4ec;color:#c2185b;font-size:10.5px;font-weight:800;padding:3px 9px;border-radius:9px;">' + esc(c.regra) + '</span>'
          : '';
        var etqAfil = c.afiliado_id
          ? '<span style="background:#f3e8ff;color:#7c3aed;font-size:10.5px;font-weight:800;padding:3px 9px;border-radius:9px;">🤝 ' + esc(c.afiliado_nome || 'afiliado') + '</span>'
          : '';
        var valorTxt = (String(c.tipo).toLowerCase() === 'fixo')
          ? money(c.valor)
          : (parseFloat(c.valor)||0).toFixed(0) + '% OFF';
        var minTxt = (parseFloat(c.minimo)||0) > 0 ? ' · mínimo ' + money(c.minimo) : '';

        h += '<div style="border:1px solid #e2e6ee;border-radius:12px;padding:13px 14px;margin-bottom:9px;background:#fff;">'
          + '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">'
            + '<strong style="font-size:14px;color:#0f1e3d;font-family:monospace;letter-spacing:.5px;">' + esc(c.codigo) + '</strong>'
                        + etqAtivo + etqUnico + etqPrim + etqReg + etqAfil
          + '</div>'
          + '<div style="font-size:12.5px;color:#5a6472;margin-bottom:10px;"><b style="color:#f26522;">' + esc(valorTxt) + '</b>' + esc(minTxt) + '</div>'
          + '<div style="display:flex;gap:7px;flex-wrap:wrap;">'
            + '<button type="button" data-edit="' + c.id + '" style="border:1px solid #1f6feb;background:#f0f7ff;color:#1f6feb;border-radius:8px;padding:8px 12px;font-size:12px;font-weight:800;cursor:pointer;font-family:inherit;">✏️ Editar</button>'
            + '<button type="button" data-toggle="' + c.id + '" style="border:1px solid #dde3ee;background:#fff;color:#0f1e3d;border-radius:8px;padding:8px 12px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;">' + (c.ativo ? 'Desativar' : 'Ativar') + '</button>'
            + '<button type="button" data-del="' + c.id + '" data-cod="' + esc(c.codigo) + '" style="border:1px solid #f4c7c3;background:#fdecea;color:#a93226;border-radius:8px;padding:8px 12px;font-size:12px;font-weight:800;cursor:pointer;font-family:inherit;">✕ Excluir</button>'
          + '</div>'
        + '</div>';
      });
      box.innerHTML = h;

      box.querySelectorAll('[data-toggle]').forEach(function(btn){
        btn.onclick = async function(){
          var id = btn.getAttribute('data-toggle');
          var alvo = null;
          lista.forEach(function(c){ if(String(c.id) === String(id)) alvo = c; });
          if(!alvo) return;
          btn.disabled = true;
          try{ await api('/loja/cupons/' + id, 'PUT', { ativo: !alvo.ativo }); carregarCupons(); }
          catch(e){ aviso('Erro: ' + e.message, true); btn.disabled = false; }
        };
      });

      box.querySelectorAll('[data-edit]').forEach(function(btn){
        btn.onclick = function(){
          var id = btn.getAttribute('data-edit');
          var c = null;
          lista.forEach(function(x){ if(String(x.id) === String(id)) c = x; });
          if(!c) return;
          cupomEditandoId = c.id;
          document.getElementById('cupCodigo').value = c.codigo || '';
          document.getElementById('cupTipo').value = (String(c.tipo).toLowerCase() === 'fixo') ? 'fixo' : 'porcentagem';
          document.getElementById('cupValor').value = parseFloat(c.valor) || '';
          document.getElementById('cupMinimo').value = (parseFloat(c.minimo) || 0) > 0 ? c.minimo : '';
                    document.getElementById('cupPrimeira').value = (parseFloat(c.valor_primeira) || 0) > 0 ? c.valor_primeira : '';
          document.getElementById('cupUnico').checked = c.uso_unico !== false;
          document.getElementById('cupRegra').value = c.regra || '';
          document.getElementById('cupAfiliado').value = c.afiliado_id ? String(c.afiliado_id) : '';
          document.getElementById('cupComissao').value = (c.comissao === null || c.comissao === undefined) ? '' : c.comissao;
          document.getElementById('cupCriar').textContent = '💾 Salvar alterações';
          document.getElementById('cupCancelarEdicao').style.display = 'block';
          aviso('Editando o cupom ' + c.codigo + '.', false);
          var corpo = document.getElementById('cupCorpo');
          if(corpo) corpo.scrollIntoView({behavior:'smooth', block:'start'});
        };
      });

      
      box.querySelectorAll('[data-del]').forEach(function(btn){
        btn.onclick = async function(){
          var id = btn.getAttribute('data-del');
          var cod = btn.getAttribute('data-cod');
          if(!confirm('Excluir o cupom "' + cod + '"?\n\nO histórico de uso continua no relatório. Pedidos já feitos não mudam.')) return;
          btn.disabled = true; btn.textContent = '...';
          try{ await api('/loja/cupons/' + id, 'DELETE'); aviso('🗑️ Cupom ' + cod + ' excluído.', false); carregarCupons(); }
          catch(e){ aviso('Erro: ' + e.message, true); btn.disabled = false; btn.textContent = '✕ Excluir'; }
        };
      });
    }catch(e){
      box.innerHTML = '<div style="background:#fdecea;border:1px solid #f4c7c3;border-radius:10px;padding:12px 14px;color:#a93226;font-weight:600;">Não foi possível carregar. ' + esc(e.message) + '</div>';
    }
  }

  function abrirEditarAfiliado(a){
    var antigo = document.getElementById('aflEditOv');
    if(antigo) antigo.remove();

    var dias = ['', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
    var opts = '<option value="">Não definido</option>';
    for(var d = 1; d <= 6; d++){
      opts += '<option value="' + d + '"' + (parseInt(a.dia_pagamento, 10) === d ? ' selected' : '') + '>' + dias[d] + '</option>';
    }

    var ov = document.createElement('div');
    ov.id = 'aflEditOv';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(15,30,61,.72);z-index:99999;display:flex;align-items:flex-start;justify-content:center;padding:20px;overflow-y:auto;font-family:inherit;';
    ov.innerHTML =
      '<div style="background:#fff;border-radius:16px;max-width:480px;width:100%;padding:24px 22px;box-shadow:0 20px 60px rgba(15,30,61,.4);">'
      + '<div style="font-size:18px;font-weight:800;color:#0f1e3d;margin-bottom:4px;">✏️ Editar afiliado</div>'
      + '<div style="font-size:12.5px;color:#5a6472;line-height:1.55;margin-bottom:16px;">Corrija os dados sem perder o histórico de comissão de <b>' + esc(a.nome) + '</b>.</div>'

      + '<label style="display:block;font-size:11px;font-weight:800;color:#5a6472;margin-bottom:5px;">Nome</label>'
      + '<input id="edNome" type="text" maxlength="60" value="' + esc(a.nome || '') + '" style="width:100%;box-sizing:border-box;padding:11px 12px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:inherit;color:#0f1e3d;margin-bottom:11px;">'

      + '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:11px;">'
        + '<div style="flex:1;min-width:130px;">'
          + '<label style="display:block;font-size:11px;font-weight:800;color:#5a6472;margin-bottom:5px;">WhatsApp</label>'
          + '<input id="edZap" type="tel" maxlength="16" value="' + esc(a.whatsapp || '') + '" style="width:100%;box-sizing:border-box;padding:11px 12px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:inherit;color:#0f1e3d;">'
        + '</div>'
        + '<div style="flex:1;min-width:130px;">'
          + '<label style="display:block;font-size:11px;font-weight:800;color:#5a6472;margin-bottom:5px;">Comissão %</label>'
          + '<input id="edComissao" type="number" step="0.5" min="0" max="100" value="' + (parseFloat(a.comissao) || 0) + '" style="width:100%;box-sizing:border-box;padding:11px 12px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:inherit;color:#0f1e3d;">'
        + '</div>'
      + '</div>'

      + '<label style="display:block;font-size:11px;font-weight:800;color:#5a6472;margin-bottom:5px;">E-mail</label>'
      + '<input id="edEmail" type="email" value="' + esc(a.email || '') + '" style="width:100%;box-sizing:border-box;padding:11px 12px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:inherit;color:#0f1e3d;margin-bottom:11px;">'

      + '<label style="display:block;font-size:11px;font-weight:800;color:#5a6472;margin-bottom:5px;">Chave PIX</label>'
      + '<input id="edPix" type="text" maxlength="120" value="' + esc(a.chave_pix || '') + '" style="width:100%;box-sizing:border-box;padding:11px 12px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:inherit;color:#0f1e3d;margin-bottom:11px;">'

      + '<label style="display:block;font-size:11px;font-weight:800;color:#5a6472;margin-bottom:5px;">Dia de pagamento</label>'
      + '<select id="edDia" style="width:100%;box-sizing:border-box;padding:11px 12px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:inherit;color:#0f1e3d;font-weight:700;margin-bottom:11px;">' + opts + '</select>'

      + '<label style="display:flex;align-items:center;gap:8px;font-size:12px;font-weight:700;color:#5a6472;cursor:pointer;margin-bottom:14px;">'
        + '<input type="checkbox" id="edAtivo"' + (a.ativo ? ' checked' : '') + '> Afiliado ativo'
      + '</label>'

      + '<div style="background:#fff8f4;border:1px solid #f0c4ad;border-radius:9px;padding:10px 12px;font-size:11.5px;color:#7a3a12;line-height:1.55;margin-bottom:14px;">'
        + '⚠️ Alterar a comissão aqui <b>não</b> muda o nível automático. Se o nível calculado for maior que o gravado, a promoção automática reajusta para o piso do nível.'
      + '</div>'

      + '<div id="edMsg" style="font-size:12px;font-weight:700;margin-bottom:10px;display:none;"></div>'
      + '<button type="button" id="edSalvar" style="width:100%;padding:13px;border:none;border-radius:10px;background:#7c3aed;color:#fff;font-weight:800;font-size:13.5px;cursor:pointer;font-family:inherit;margin-bottom:8px;">Salvar alterações</button>'
      + '<button type="button" id="edFechar" style="width:100%;padding:11px;border:1.5px solid #dde3ee;border-radius:10px;background:#fff;color:#0f1e3d;font-weight:800;font-size:13px;cursor:pointer;font-family:inherit;">Cancelar</button>'
      + '</div>';

    document.body.appendChild(ov);
    document.getElementById('edFechar').onclick = function(){ ov.remove(); };
    ov.addEventListener('click', function(e){ if(e.target === ov) ov.remove(); });

    document.getElementById('edSalvar').onclick = async function(){
      var bt = document.getElementById('edSalvar');
      var m = document.getElementById('edMsg');
      var nome = (document.getElementById('edNome').value || '').trim();
      var com = parseFloat(document.getElementById('edComissao').value) || 0;

      m.style.display = 'none';
      if(nome.length < 3){
        m.style.display = 'block'; m.style.color = '#a93226'; m.textContent = 'Informe o nome do afiliado.';
        return;
      }
      if(com <= 0 || com > 100){
        m.style.display = 'block'; m.style.color = '#a93226'; m.textContent = 'Comissão entre 0 e 100.';
        return;
      }

      bt.disabled = true; bt.textContent = 'Salvando...';

      try{
        await api('/loja/afiliados/' + a.id, 'PUT', {
          nome: nome,
          whatsapp: (document.getElementById('edZap').value || '').replace(/\D/g, ''),
          email: (document.getElementById('edEmail').value || '').trim(),
          chave_pix: (document.getElementById('edPix').value || '').trim(),
          comissao: com,
          dia_pagamento: document.getElementById('edDia').value || null,
          ativo: document.getElementById('edAtivo').checked
        });
        ov.remove();
        aviso('✅ Afiliado ' + nome + ' atualizado.', false);
        carregarListaAfiliados();
      }catch(e){
        m.style.display = 'block'; m.style.color = '#a93226'; m.textContent = 'Erro: ' + e.message;
        bt.disabled = false; bt.textContent = 'Salvar alterações';
      }
    };
  }


  function mostrarAcessoAfiliado(nome, codigo, senha, whatsapp, cupom){
    var antigo = document.getElementById('aflAcessoOv');
    if(antigo) antigo.remove();

    var zap = String(whatsapp || '').replace(/\D/g, '');
    var codCupom = String(cupom || '').trim().toUpperCase();

    var textoWpp =
      'Olá, ' + (nome || '') + '! Seu acesso ao Portal do Afiliado da Meu 3D Labs está pronto. 🎉\n\n'
      + '🔑 CÓDIGO DE ACESSO (é o seu login)\n'
      + codigo + '\n'
      + 'Senha provisória: ' + senha + '\n\n'
      + (codCupom
          ? '🎟️ SEU CUPOM DE DIVULGAÇÃO (é este que você passa para os clientes)\n'
            + codCupom + '\n\n'
            + 'São duas coisas diferentes:\n'
            + '• O código ' + codigo + ' serve só para você entrar no portal.\n'
            + '• O cupom ' + codCupom + ' é o que o cliente digita no checkout da loja — e é ele que registra a sua comissão.\n\n'
          : '')
      + 'Portal: meu3dlabs.com.br/afiliado.html\n'
      + 'No primeiro acesso você cria a sua própria senha.\n\n'
      + 'Qualquer dúvida, é só chamar aqui. 💛';

    var textoCopia =
      'Meu 3D Labs — Portal do Afiliado\n\n'
      + 'CÓDIGO DE ACESSO (login): ' + codigo + '\n'
      + 'Senha provisória: ' + senha + '\n'
      + (codCupom ? 'CUPOM DE DIVULGAÇÃO (para clientes): ' + codCupom + '\n' : '')
      + '\nLink: meu3dlabs.com.br/afiliado.html\n'
      + 'No primeiro acesso você cria sua senha.';

    var ov = document.createElement('div');
    ov.id = 'aflAcessoOv';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(15,30,61,.72);z-index:99999;display:flex;align-items:flex-start;justify-content:center;padding:20px;overflow-y:auto;font-family:inherit;';

    var botoes = '';
    if(zap.length >= 10){
      botoes += '<a id="aflAcessoZap" href="https://wa.me/55' + zap + '?text=' + encodeURIComponent(textoWpp) + '" target="_blank" rel="noopener" '
        + 'style="display:block;text-align:center;text-decoration:none;width:100%;box-sizing:border-box;padding:13px;border:none;border-radius:10px;background:#25d366;color:#fff;font-weight:800;font-size:13.5px;font-family:inherit;margin-bottom:8px;">💬 Enviar no WhatsApp do afiliado</a>';
    }

    ov.innerHTML =
      '<div style="background:#fff;border-radius:16px;max-width:470px;width:100%;padding:24px 22px;box-shadow:0 20px 60px rgba(15,30,61,.4);">'
      + '<div style="font-size:18px;font-weight:800;color:#0f1e3d;margin-bottom:6px;">🔑 Acesso do afiliado</div>'
      + '<div style="font-size:13px;color:#5a6472;line-height:1.55;margin-bottom:16px;">Envie estes dados para <b>' + esc(nome) + '</b>. A senha é provisória e ele troca no primeiro acesso. <b>Copie agora</b> — ela não aparece de novo.</div>'

      + '<div style="background:#f8f9fc;border:1.5px solid #e2e6ee;border-radius:11px;padding:14px;margin-bottom:12px;">'
        + '<div style="font-size:10px;font-weight:900;text-transform:uppercase;letter-spacing:.7px;color:#7c3aed;margin-bottom:2px;">🔑 Código do portal (login)</div>'
        + '<div style="font-size:11px;color:#8a94a8;line-height:1.45;margin-bottom:5px;">Serve só para ele entrar no portal.</div>'
        + '<div style="font-size:17px;font-weight:800;color:#0f1e3d;font-family:monospace;letter-spacing:1px;margin-bottom:12px;">' + esc(codigo) + '</div>'
        + '<div style="font-size:10px;font-weight:900;text-transform:uppercase;letter-spacing:.7px;color:#7c3aed;margin-bottom:2px;">Senha provisória</div>'
        + '<div style="font-size:17px;font-weight:800;color:#7c3aed;font-family:monospace;letter-spacing:1px;">' + esc(senha) + '</div>'
      + '</div>'

      + (codCupom
          ? '<div style="background:#fff8f4;border:1.5px solid #f2b28f;border-radius:11px;padding:14px;margin-bottom:12px;">'
              + '<div style="font-size:10px;font-weight:900;text-transform:uppercase;letter-spacing:.7px;color:#b26a00;margin-bottom:2px;">🎟️ Cupom de divulgação (clientes)</div>'
              + '<div style="font-size:11px;color:#8a5a00;line-height:1.45;margin-bottom:5px;">É este que o cliente digita no checkout — e o que gera a comissão.</div>'
              + '<div style="font-size:17px;font-weight:800;color:#f26522;font-family:monospace;letter-spacing:1px;">' + esc(codCupom) + '</div>'
            + '</div>'
          : '<div style="background:#fff4d6;border:1px solid #f0dca8;border-radius:11px;padding:11px 13px;margin-bottom:12px;font-size:12px;color:#8a5a00;line-height:1.5;">⚠️ Este afiliado não tem cupom vinculado. Crie um na aba <b>Cupons</b> e escolha o nome dele no seletor de afiliado.</div>')

      + '<div style="font-size:12px;color:#5a6472;line-height:1.55;margin-bottom:16px;">Portal: <b>meu3dlabs.com.br/afiliado.html</b></div>'

      + botoes
      + '<button type="button" id="aflAcessoCopiar" style="width:100%;padding:12px;border:none;border-radius:10px;background:#7c3aed;color:#fff;font-weight:800;font-size:13.5px;cursor:pointer;font-family:inherit;margin-bottom:8px;">📋 Copiar código, senha e cupom</button>'
      + '<button type="button" id="aflAcessoFechar" style="width:100%;padding:11px;border:1.5px solid #dde3ee;border-radius:10px;background:#fff;color:#0f1e3d;font-weight:800;font-size:13px;cursor:pointer;font-family:inherit;">Fechar</button>'
      + '</div>';

    document.body.appendChild(ov);

    document.getElementById('aflAcessoFechar').onclick = function(){ ov.remove(); };
    ov.addEventListener('click', function(e){ if(e.target === ov) ov.remove(); });

    document.getElementById('aflAcessoCopiar').onclick = function(){
      var btn = document.getElementById('aflAcessoCopiar');
      function ok(){ btn.textContent = '✅ Copiado!'; setTimeout(function(){ btn.textContent = '📋 Copiar código, senha e cupom'; }, 2000); }
      if(navigator.clipboard && navigator.clipboard.writeText){
        navigator.clipboard.writeText(textoCopia).then(ok).catch(function(){ alert(textoCopia); });
      } else { alert(textoCopia); }
    };
  }

    /* ================= ABA CANDIDATURAS ================= */
  var DIAS = { 1:'segunda', 2:'terça', 3:'quarta', 4:'quinta', 5:'sexta', 6:'sábado' };

  function pintarCandidaturas(corpo){
    corpo.innerHTML = '<div id="candLista" style="font-size:13px;color:#5a6472;">Carregando…</div>';
    carregarCandidaturas();
  }

  async function carregarCandidaturas(){
    var box = document.getElementById('candLista');
    if(!box) return;
    box.textContent = 'Carregando…';
    try{
      var lista = await api('/loja/afiliados/candidaturas');
      if(!Array.isArray(lista)) lista = [];

      var pend = lista.filter(function(c){ return c.status === 'pendente'; }).length;
      var badge = document.getElementById('cupCandBadge');
      if(badge){
        badge.style.display = pend ? 'block' : 'none';
        badge.textContent = pend;
      }

      if(!lista.length){
        box.innerHTML = '<div style="background:#f8f9fc;border:1.5px dashed #dde3ee;border-radius:12px;padding:24px 16px;text-align:center;color:#8a94a8;font-weight:600;">Nenhuma candidatura recebida ainda.<br><span style="font-size:12px;font-weight:500;">Divulgue o link <b>meu3dlabs.com.br/seja-afiliado.html</b></span></div>';
        return;
      }

      var h = '';
      lista.forEach(function(c){
        var etq = c.status === 'pendente'
          ? '<span style="background:#fff4d6;color:#8a5a00;font-size:10px;font-weight:900;padding:3px 9px;border-radius:9px;">⏳ pendente</span>'
          : (c.status === 'aprovado'
              ? '<span style="background:#eaf6ee;color:#186a35;font-size:10px;font-weight:900;padding:3px 9px;border-radius:9px;">✅ aprovado</span>'
              : '<span style="background:#fdecea;color:#a93226;font-size:10px;font-weight:900;padding:3px 9px;border-radius:9px;">✕ recusado</span>');

        h += '<div style="border:1px solid #e2e6ee;border-radius:12px;padding:13px 14px;margin-bottom:9px;background:' + (c.status === 'pendente' ? '#fff' : '#fbfcfd') + ';">'
          + '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">'
            + '<strong style="font-size:14px;color:#0f1e3d;">' + esc(c.nome) + '</strong>'
            + etq
            + (c.instagram ? '<span style="background:#fce4ec;color:#c2185b;font-size:10px;font-weight:800;padding:3px 9px;border-radius:9px;">@' + esc(c.instagram) + '</span>' : '')
            + (c.nicho ? '<span style="background:#eef1f6;color:#5a6472;font-size:10px;font-weight:800;padding:3px 9px;border-radius:9px;">' + esc(c.nicho) + '</span>' : '')
          + '</div>'
          + '<div style="font-size:12px;color:#5a6472;line-height:1.7;margin-bottom:8px;">'
            + '📱 ' + esc(c.whatsapp || '—') + ' · ✉️ ' + esc(c.email || '—') + '<br>'
            + (c.seguidores ? '👥 ' + esc(c.seguidores) + ' seguidores<br>' : '')
            + (c.chave_pix ? '💳 PIX: ' + esc(c.chave_pix) + '<br>' : '')
            + '<span style="color:#8a94a8;font-size:11.5px;">Enviado em ' + dataBr(c.criado_em) + '</span>'
          + '</div>'
          + (c.como_divulga ? '<div style="background:#f8f9fc;border-radius:9px;padding:10px 12px;font-size:12px;color:#4a5161;line-height:1.6;margin-bottom:10px;">' + esc(c.como_divulga) + '</div>' : '')
          + (c.obs_admin ? '<div style="font-size:11.5px;color:#8a94a8;margin-bottom:10px;">Obs.: ' + esc(c.obs_admin) + '</div>' : '');

        h += '<div style="display:flex;gap:7px;flex-wrap:wrap;">';
        if(c.status === 'pendente'){
          h += '<button type="button" data-cand-aprovar="' + c.id + '" data-nome="' + esc(c.nome) + '" style="border:none;background:#0f7a44;color:#fff;border-radius:8px;padding:9px 14px;font-size:12px;font-weight:800;cursor:pointer;font-family:inherit;">✅ Aprovar</button>'
            + '<button type="button" data-cand-recusar="' + c.id + '" data-nome="' + esc(c.nome) + '" style="border:1px solid #f4c7c3;background:#fdecea;color:#a93226;border-radius:8px;padding:9px 12px;font-size:12px;font-weight:800;cursor:pointer;font-family:inherit;">✕ Recusar</button>';
        }
        h += '<button type="button" data-cand-del="' + c.id + '" data-nome="' + esc(c.nome) + '" style="border:1px solid #dde3ee;background:#fff;color:#a93226;border-radius:8px;padding:9px 12px;font-size:12px;font-weight:800;cursor:pointer;font-family:inherit;">🗑️ Excluir</button>';
        h += '</div>';
        h += '</div>';
      });
      box.innerHTML = h;

      box.querySelectorAll('[data-cand-aprovar]').forEach(function(btn){
        btn.onclick = function(){ aprovarCandidatura(btn.getAttribute('data-cand-aprovar'), btn.getAttribute('data-nome')); };
      });
      box.querySelectorAll('[data-cand-del]').forEach(function(btn){
        btn.onclick = async function(){
          var nome = btn.getAttribute('data-nome');
          if(!confirm('Excluir a candidatura de ' + nome + '?\n\nSai da lista definitivamente. Se essa pessoa já foi aprovada, o afiliado dela NÃO é apagado — só a inscrição.')) return;
          btn.disabled = true; btn.textContent = '...';
          try{
            await api('/loja/afiliados/candidaturas/' + btn.getAttribute('data-cand-del'), 'DELETE');
            aviso('🗑️ Candidatura de ' + nome + ' excluída.', false);
            carregarCandidaturas();
          }catch(e){
            aviso('Erro: ' + e.message, true);
            btn.disabled = false; btn.textContent = '🗑️ Excluir';
          }
        };
      });
    }catch(e){
      box.innerHTML = '<div style="background:#fdecea;border:1px solid #f4c7c3;border-radius:10px;padding:12px 14px;color:#a93226;font-weight:600;">' + esc(e.message) + '</div>';
    }
  }

  function aprovarCandidatura(id, nome){
    var ov = document.createElement('div');
    ov.id = 'candAprovarOv';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(15,30,61,.7);z-index:99999;display:flex;align-items:flex-start;justify-content:center;padding:24px 16px;overflow-y:auto;font-family:inherit;';
    ov.innerHTML =
      '<div style="background:#fff;border-radius:16px;max-width:480px;width:100%;padding:24px 22px;box-shadow:0 20px 60px rgba(15,30,61,.4);">'
      + '<div style="font-size:18px;font-weight:800;color:#0f1e3d;margin-bottom:4px;">✅ Aprovar ' + esc(nome) + '</div>'
      + '<div style="font-size:12.5px;color:#5a6472;margin-bottom:16px;">Ao aprovar, o afiliado e o acesso são criados na hora.</div>'
      + '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">'
        + '<div style="flex:1;min-width:130px;"><label style="display:block;font-size:11px;font-weight:800;color:#5a6472;margin-bottom:5px;">Comissão %</label><input id="candComissao" type="number" step="0.5" min="0" max="100" value="10" style="width:100%;box-sizing:border-box;padding:11px 12px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:inherit;color:#0f1e3d;"></div>'
        + '<div style="flex:1;min-width:130px;"><label style="display:block;font-size:11px;font-weight:800;color:#5a6472;margin-bottom:5px;">Dia de pagamento</label><select id="candDia" style="width:100%;box-sizing:border-box;padding:11px 12px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:inherit;color:#0f1e3d;font-weight:700;"><option value="">Não definido</option><option value="1">Segunda</option><option value="2">Terça</option><option value="3">Quarta</option><option value="4">Quinta</option><option value="5">Sexta</option><option value="6">Sábado</option></select></div>'
      + '</div>'
      + '<div style="background:#f8f4ff;border:1.5px dashed #c9b8f0;border-radius:11px;padding:12px;margin-bottom:12px;">'
        + '<div style="font-size:11px;font-weight:800;text-transform:uppercase;color:#7c3aed;margin-bottom:9px;">Cupom do afiliado (opcional)</div>'
        + '<div style="display:flex;gap:7px;flex-wrap:wrap;margin-bottom:8px;">'
          + '<input id="candCupCod" type="text" maxlength="24" placeholder="CODIGO" style="flex:1;min-width:120px;padding:10px 11px;border:1.5px solid #dde3ee;border-radius:8px;font-size:13px;font-family:monospace;font-weight:700;text-transform:uppercase;color:#0f1e3d;">'
          + '<input id="candCupVal" type="number" step="0.01" min="0" placeholder="10" style="width:80px;padding:10px 11px;border:1.5px solid #dde3ee;border-radius:8px;font-size:13px;font-family:inherit;color:#0f1e3d;">'
          + '<select id="candCupTipo" style="padding:10px 8px;border:1.5px solid #dde3ee;border-radius:8px;font-size:13px;font-family:inherit;color:#0f1e3d;font-weight:700;"><option value="porcentagem">%</option><option value="fixo">R$</option></select>'
        + '</div>'
        + '<label style="font-size:11.5px;font-weight:700;color:#5a6472;cursor:pointer;"><input type="checkbox" id="candCupUnico" checked> Uso único por cliente</label>'
      + '</div>'
      + '<label style="display:block;font-size:11px;font-weight:800;color:#5a6472;margin-bottom:5px;">Observação interna (opcional)</label>'
      + '<input id="candObs" type="text" placeholder="Ex: aprovado por indicação" style="width:100%;box-sizing:border-box;padding:11px 12px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:inherit;color:#0f1e3d;margin-bottom:14px;">'
      + '<div id="candAprovarMsg" style="font-size:12px;font-weight:700;margin-bottom:10px;display:none;"></div>'
      + '<button type="button" id="candBtAprovar" style="width:100%;padding:13px;border:none;border-radius:10px;background:#0f7a44;color:#fff;font-weight:800;font-size:13.5px;cursor:pointer;font-family:inherit;margin-bottom:8px;">Aprovar e criar acesso</button>'
      + '<button type="button" id="candBtFechar" style="width:100%;padding:11px;border:1.5px solid #dde3ee;border-radius:10px;background:#fff;color:#0f1e3d;font-weight:800;font-size:13px;cursor:pointer;font-family:inherit;">Cancelar</button>'
      + '</div>';
    document.body.appendChild(ov);
    document.getElementById('candBtFechar').onclick = function(){ ov.remove(); };

    document.getElementById('candBtAprovar').onclick = async function(){
      var bt = document.getElementById('candBtAprovar');
      var m = document.getElementById('candAprovarMsg');
      var comissao = parseFloat(document.getElementById('candComissao').value) || 0;
      var cod = (document.getElementById('candCupCod').value || '').trim().toUpperCase().replace(/\s+/g, '');
      var val = parseFloat(document.getElementById('candCupVal').value) || 0;

      if(comissao <= 0 || comissao > 100){
        m.style.display = 'block'; m.style.color = '#a93226'; m.textContent = 'Comissão entre 0 e 100.';
        return;
      }
      if(cod && val <= 0){
        m.style.display = 'block'; m.style.color = '#a93226'; m.textContent = 'Informe o desconto do cupom ou apague o código.';
        return;
      }

      bt.disabled = true; bt.textContent = 'Aprovando...';
      m.style.display = 'none';

      var corpo = {
        comissao: comissao,
        dia_pagamento: document.getElementById('candDia').value || null,
        obs: document.getElementById('candObs').value || ''
      };
      if(cod){
        corpo.cupom = {
          codigo: cod,
          tipo: document.getElementById('candCupTipo').value,
          valor: val,
          uso_unico: document.getElementById('candCupUnico').checked
        };
      }

      try{
        var r = await api('/loja/afiliados/candidaturas/' + id + '/aprovar', 'POST', corpo);
        ov.remove();
        aviso('✅ ' + nome + ' agora é afiliado.', false);
        mostrarAcessoAfiliado(
          nome,
          r.acesso.codigo_acesso,
          r.acesso.senha,
          (r.afiliado && r.afiliado.whatsapp) || '',
          (r.cupom && r.cupom.codigo) || ''
        );
        carregarCandidaturas();
        carregarListaAfiliados();
      }catch(e){
        m.style.display = 'block'; m.style.color = '#a93226'; m.textContent = 'Erro: ' + e.message;
        bt.disabled = false; bt.textContent = 'Aprovar e criar acesso';
      }
    };
  }


  function cancelarEdicao(){
    cupomEditandoId = null;
    document.getElementById('cupCodigo').value = '';
    document.getElementById('cupValor').value = '';
    document.getElementById('cupMinimo').value = '';
        document.getElementById('cupPrimeira').value = '';
    document.getElementById('cupComissao').value = '';
    document.getElementById('cupUnico').checked = true;
    document.getElementById('cupRegra').value = '';
    document.getElementById('cupAfiliado').value = '';
    document.getElementById('cupCriar').textContent = 'Criar cupom';
    var cb = document.getElementById('cupCancelarEdicao');
    if(cb) cb.style.display = 'none';
    aviso('');
  }

  /* ================= ABA USO ================= */
  function pintarUso(corpo){
    corpo.innerHTML = '<div style="font-size:12.5px;color:#5a6472;margin-bottom:10px;">Quem usou cada cupom, quando e por quanto. Comissão contada só em pedido pago.</div>'
      + '<div id="cupUsoResumo" style="margin-bottom:16px;">Carregando…</div>'
      + '<div id="cupUsoLista"></div>';
    api('/loja/cupons/uso')
      .then(function(r){
        pintarUsoDados(r || {});
      })
      .catch(function(e){
        var b = document.getElementById('cupUsoResumo');
        if(b) b.innerHTML = '<div style="background:#fdecea;border:1px solid #f4c7c3;border-radius:10px;padding:12px 14px;color:#a93226;font-weight:600;">' + esc(e.message) + '</div>';
      });
  }

  function pintarUsoDados(d){
    var resumo = d.resumo || [];
    var pedidos = d.pedidos || [];
    var boxR = document.getElementById('cupUsoResumo');
    var boxL = document.getElementById('cupUsoLista');
    if(!boxR || !boxL) return;

    if(!resumo.length){
      boxR.innerHTML = '<div style="background:#fff4d6;border:1px solid #f0dca8;border-radius:10px;padding:14px 16px;color:#8a5a00;font-weight:600;">Nenhum cupom usado ainda.</div>';
      boxL.innerHTML = '';
      return;
    }

    var hr = '';
    resumo.forEach(function(s){
      hr += '<div style="border:1px solid #e2e6ee;border-radius:12px;padding:12px 14px;margin-bottom:8px;background:#fff;">'
        + '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">'
          + '<strong style="font-size:13.5px;font-family:monospace;color:#0f1e3d;">' + esc(s.cupom) + '</strong>'
          + (s.afiliado_nome ? '<span style="background:#f3e8ff;color:#7c3aed;font-size:10.5px;font-weight:800;padding:3px 9px;border-radius:9px;">🤝 ' + esc(s.afiliado_nome) + '</span>' : '')
        + '</div>'
        + '<div style="font-size:12px;color:#5a6472;line-height:1.7;">'
          + s.usos + ' uso' + (s.usos>1?'s':'') + ' · ' + s.usos_pagos + ' pago' + (s.usos_pagos===1?'':'s')
          + ' · vendido <b style="color:#0f7a44;">' + money(s.total_pago) + '</b>'
          + ' · desconto dado <b style="color:#c0392b;">' + money(s.desconto_dado) + '</b>'
          + (s.comissao_total > 0 ? '<br>Comissão devida: <b style="color:#7c3aed;">' + money(s.comissao_total) + '</b>' : '')
        + '</div>'
      + '</div>';
    });
    boxR.innerHTML = hr;

    var hl = '<div style="font-size:11px;font-weight:800;letter-spacing:.5px;text-transform:uppercase;color:#8a94a8;margin:14px 0 8px;">Últimos pedidos com cupom</div>';
    pedidos.slice(0, 60).forEach(function(p){
      var etq = p.pago
        ? '<span style="background:#eaf6ee;color:#186a35;font-size:10px;font-weight:800;padding:2px 8px;border-radius:8px;">pago</span>'
        : '<span style="background:#fff4d6;color:#8a5a00;font-size:10px;font-weight:800;padding:2px 8px;border-radius:8px;">' + esc(p.status || 'pendente') + '</span>';
      hl += '<div style="border:1px solid #e2e6ee;border-radius:10px;padding:10px 12px;margin-bottom:6px;background:#fff;">'
        + '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12.5px;">'
          + '<strong style="font-family:monospace;color:#0f1e3d;">' + esc(p.cupom) + '</strong>'
          + etq
          + '<span style="color:#5a6472;font-size:11.5px;">#' + esc(p.pedido_id) + '</span>'
          + '<span style="margin-left:auto;font-weight:800;color:#0f7a44;">' + money(p.total) + '</span>'
        + '</div>'
        + '<div style="font-size:11px;color:#8a94a8;margin-top:3px;">'
          + dataBr(p.data) + ' · ' + esc(p.cliente || '') + ' · desconto ' + money(p.desconto)
          + (p.comissao_valor > 0 ? ' · comissão ' + money(p.comissao_valor) : '')
        + '</div>'
      + '</div>';
    });
    boxL.innerHTML = hl;
  }

  /* ================= ABA AFILIADOS ================= */
  function pintarAfiliados(corpo){
    corpo.innerHTML =
      '<div style="background:#f8f9fc;border:1.5px solid #e2e6ee;border-radius:12px;padding:14px;margin-bottom:16px;">'
      + '<div style="font-size:11px;font-weight:800;letter-spacing:.5px;text-transform:uppercase;color:#8a94a8;margin-bottom:10px;">Novo afiliado</div>'
      + '<div style="display:flex;gap:8px;flex-wrap:wrap;">'
        + '<input id="aflNome" type="text" maxlength="60" placeholder="Nome" style="flex:2;min-width:140px;padding:11px 12px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:inherit;color:#0f1e3d;">'
        + '<input id="aflComissao" type="number" step="0.5" min="0" max="100" placeholder="comissão %" style="width:112px;padding:11px 12px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:inherit;color:#0f1e3d;">'
      + '</div>'
      + '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">'
        + '<input id="aflZap" type="tel" maxlength="16" placeholder="WhatsApp" style="flex:1;min-width:130px;padding:11px 12px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:inherit;color:#0f1e3d;">'
        + '<input id="aflEmail" type="email" placeholder="E-mail" style="flex:1;min-width:130px;padding:11px 12px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:inherit;color:#0f1e3d;">'
      + '</div>'
      + '<input id="aflPix" type="text" placeholder="Chave PIX para pagamento" style="width:100%;box-sizing:border-box;margin-top:8px;padding:11px 12px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:inherit;color:#0f1e3d;">'
      + '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px;">'
        + '<label style="font-size:12px;font-weight:700;color:#5a6472;white-space:nowrap;">📅 Melhor dia de pagamento</label>'
        + '<select id="aflDia" style="flex:1;min-width:150px;padding:11px 12px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:inherit;color:#0f1e3d;font-weight:700;">'
          + '<option value="">Não definido</option>'
          + '<option value="1">Segunda-feira</option>'
          + '<option value="2">Terça-feira</option>'
          + '<option value="3">Quarta-feira</option>'
          + '<option value="4">Quinta-feira</option>'
          + '<option value="5">Sexta-feira</option>'
          + '<option value="6">Sábado</option>'
        + '</select>'
      + '</div>'
            + '<div style="background:#fff;border:1.5px dashed #c9b8f0;border-radius:11px;padding:12px;margin-top:10px;">'
        + '<div style="font-size:11px;font-weight:800;letter-spacing:.5px;text-transform:uppercase;color:#7c3aed;margin-bottom:9px;">🎟️ Cupom do afiliado (opcional)</div>'
        + '<div style="display:flex;gap:8px;flex-wrap:wrap;">'
          + '<input id="aflCupCodigo" type="text" maxlength="24" placeholder="CODIGO" style="flex:1;min-width:130px;padding:11px 12px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:monospace;font-weight:700;text-transform:uppercase;color:#0f1e3d;">'
          + '<select id="aflCupTipo" style="padding:11px 8px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:inherit;color:#0f1e3d;font-weight:700;"><option value="porcentagem">%</option><option value="fixo">R$</option></select>'
          + '<input id="aflCupValor" type="number" step="0.01" min="0" placeholder="10" style="width:86px;padding:11px 12px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:inherit;color:#0f1e3d;">'
          + '<input id="aflCupMinimo" type="number" step="0.01" min="0" placeholder="mín. R$" style="width:94px;padding:11px 12px;border:1.5px solid #dde3ee;border-radius:9px;font-size:13px;font-family:inherit;color:#0f1e3d;">'
                    + '<input id="aflCupPrimeira" type="number" step="0.01" min="0" placeholder="1ª compra" title="Desconto maior na primeira compra do cliente" style="width:110px;padding:11px 12px;border:1.5px solid #f2b28f;border-radius:9px;font-size:13px;font-family:inherit;color:#0f1e3d;font-weight:700;">'
        + '</div>'
        + '<div style="display:flex;gap:14px;flex-wrap:wrap;align-items:center;margin-top:9px;">'
          + '<label style="font-size:12px;font-weight:700;color:#5a6472;cursor:pointer;"><input type="checkbox" id="aflCupUnico"> Uso único por cliente</label>'
          + '<label style="font-size:12px;font-weight:700;color:#5a6472;">Regra: <select id="aflCupRegra" style="padding:7px 8px;border:1.5px solid #dde3ee;border-radius:8px;font-size:12px;font-family:inherit;color:#0f1e3d;font-weight:700;"><option value="">nenhuma</option><option value="aniversario">só no mês do aniversário</option></select></label>'
        + '</div>'
        + '<div style="font-size:11px;color:#8a94a8;margin-top:8px;line-height:1.5;">Deixe o código vazio para cadastrar o afiliado sem cupom.</div>'
      + '</div>'
      + '<button type="button" id="aflCriar" style="margin-top:10px;width:100%;padding:12px;border:none;border-radius:9px;background:#7c3aed;color:#fff;font-weight:800;font-size:13.5px;cursor:pointer;font-family:inherit;">Cadastrar afiliado</button>'
      + '</div>'
      + '<div id="aflLista" style="font-size:13px;color:#5a6472;">Carregando…</div>';

    document.getElementById('aflCriar').onclick = criarAfiliado;
    carregarListaAfiliados();
  }

  async function criarAfiliado(){
    var nome = (document.getElementById('aflNome').value || '').trim();
    var comissao = parseFloat(document.getElementById('aflComissao').value) || 0;
    var zap = (document.getElementById('aflZap').value || '').replace(/\D/g, '');
    var email = (document.getElementById('aflEmail').value || '').trim();
    var pix = (document.getElementById('aflPix').value || '').trim();
    var dia = document.getElementById('aflDia').value || null;
        var cupCodigo = (document.getElementById('aflCupCodigo').value || '').trim().toUpperCase().replace(/\s+/g, '');
    var cupTipo = document.getElementById('aflCupTipo').value;
    var cupValor = parseFloat(document.getElementById('aflCupValor').value) || 0;
    var cupMinimo = parseFloat(document.getElementById('aflCupMinimo').value) || 0;
    var cupUnico = document.getElementById('aflCupUnico').checked;
    var cupRegra = document.getElementById('aflCupRegra').value || null;
        var cupPrimeira = parseFloat(document.getElementById('aflCupPrimeira').value) || 0;
    if(cupCodigo && cupValor <= 0){
      aviso('Informe o desconto do cupom ' + cupCodigo + ' ou apague o código.', true);
      return;
    }

    if(nome.length < 3){ aviso('Informe o nome do afiliado.', true); return; }
    if(comissao <= 0 || comissao > 100){ aviso('Comissão entre 0 e 100.', true); return; }

    var btn = document.getElementById('aflCriar');
    btn.disabled = true; btn.textContent = 'Cadastrando...';
    aviso('');
    try{
      var corpoAfl = {
        nome: nome, comissao: comissao, whatsapp: zap, email: email, chave_pix: pix,
        dia_pagamento: dia
      };
      if(cupCodigo){
        corpoAfl.cupom = {
          codigo: cupCodigo, tipo: cupTipo, valor: cupValor,
                  minimo: cupMinimo, uso_unico: cupUnico, regra: cupRegra,
          valor_primeira: cupPrimeira > 0 ? cupPrimeira : null,
          comissao: null
        };
      }
      var res = await api('/loja/afiliados', 'POST', corpoAfl);
      document.getElementById('aflNome').value = '';
      document.getElementById('aflComissao').value = '';
      document.getElementById('aflZap').value = '';
      document.getElementById('aflEmail').value = '';
      document.getElementById('aflPix').value = '';
            document.getElementById('aflDia').value = '';
                  document.getElementById('aflCupCodigo').value = '';
      document.getElementById('aflCupValor').value = '';
      document.getElementById('aflCupMinimo').value = '';
            document.getElementById('aflCupPrimeira').value = '';
      document.getElementById('aflCupUnico').checked = false;
      document.getElementById('aflCupRegra').value = '';
      aviso('✅ Afiliado ' + nome + ' cadastrado.', false);
      if(res && res.acesso){
        mostrarAcessoAfiliado(nome, res.acesso.codigo_acesso, res.acesso.senha, zap, cupCodigo);
      }
      await carregarAfiliados();
      carregarListaAfiliados();
    }catch(e){
      aviso('Erro: ' + e.message, true);
    }
    btn.disabled = false; btn.textContent = 'Cadastrar afiliado';
  }

  var DIAS_PAG = { 1:'segunda', 2:'terça', 3:'quarta', 4:'quinta', 5:'sexta', 6:'sábado' };

  async function carregarListaAfiliados(){
    var box = document.getElementById('aflLista');
    if(!box) return;
    box.textContent = 'Carregando…';
    try{
      var lista = await api('/loja/afiliados/resumo');
      if(!Array.isArray(lista)) lista = [];
      if(!lista.length){
        box.innerHTML = '<div style="background:#fff4d6;border:1px solid #f0dca8;border-radius:10px;padding:14px 16px;color:#8a5a00;font-weight:600;">Nenhum afiliado cadastrado ainda.</div>';
        return;
      }
      var h = '';
      lista.forEach(function(a){
        var etq = a.ativo
          ? '<span style="background:#eaf6ee;color:#186a35;font-size:10.5px;font-weight:800;padding:3px 9px;border-radius:9px;">Ativo</span>'
          : '<span style="background:#eef1f6;color:#5a6472;font-size:10.5px;font-weight:800;padding:3px 9px;border-radius:9px;">Inativo</span>';
        var etqDia = a.dia_pagamento
          ? '<span style="background:#eef1f6;color:#0f1e3d;font-size:10.5px;font-weight:800;padding:3px 9px;border-radius:9px;">📅 ' + esc(DIAS_PAG[a.dia_pagamento] || '') + '</span>'
          : '';
        var aPagar = parseFloat(a.comissao_a_pagar) || 0;
        var pagoTxt = a.ultimo_pagamento ? dataBr(a.ultimo_pagamento) : 'nenhum acerto ainda';

        h += '<div style="border:1px solid #e2e6ee;border-radius:12px;padding:13px 14px;margin-bottom:9px;background:#fff;">'
          + '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">'
            + '<strong style="font-size:14px;color:#0f1e3d;">' + esc(a.nome) + '</strong>'
            + etq
            + '<span style="background:#f3e8ff;color:#7c3aed;font-size:10.5px;font-weight:800;padding:3px 9px;border-radius:9px;">' + (parseFloat(a.comissao)||0) + '%</span>'
            + etqDia
            + (a.codigo_acesso ? '<span style="background:#0f1e3d;color:#fff;font-size:10.5px;font-weight:800;padding:3px 9px;border-radius:9px;font-family:monospace;">' + esc(a.codigo_acesso) + '</span>' : '')
          + '</div>'
          + '<div style="font-size:12px;color:#5a6472;line-height:1.7;margin-bottom:8px;">'
            + (a.whatsapp ? '📱 ' + esc(a.whatsapp) + '<br>' : '')
            + (a.email ? '✉️ ' + esc(a.email) + '<br>' : '')
            + (a.chave_pix ? '💳 PIX: ' + esc(a.chave_pix) : '')
          + '</div>'
          + '<div style="background:#f8f9fc;border:1px solid #e2e6ee;border-radius:9px;padding:10px 12px;font-size:12px;color:#5a6472;line-height:1.75;margin-bottom:10px;">'
            + 'Vendido <b style="color:#0f7a44;">' + money(a.total_vendido) + '</b>'
            + ' · ' + (a.pedidos_pagos || 0) + ' pedido' + (a.pedidos_pagos === 1 ? '' : 's') + ' pago' + (a.pedidos_pagos === 1 ? '' : 's') + '<br>'
            + 'Comissão gerada <b>' + money(a.comissao_bruta) + '</b> · já pago <b>' + money(a.comissao_paga) + '</b>'
            + '<div style="margin-top:6px;font-size:13px;">A pagar: <b style="color:' + (aPagar > 0 ? '#7c3aed' : '#0f7a44') + ';">' + money(aPagar) + '</b></div>'
                        + '<div style="margin-top:8px;padding-top:8px;border-top:1px dashed #e2e6ee;font-size:11.5px;color:#5a6472;line-height:1.6;">'
              + (a.nivel_maximo
                  ? '⭐ <b>Nível ' + a.nivel + ' · ' + esc(a.nivel_nome || '') + '</b> — comissão máxima'
                  : '📈 <b>Nível ' + a.nivel + ' · ' + esc(a.nivel_nome || '') + '</b> — faltam <b style="color:#f26522;">' + a.vendas_para_proximo + '</b> venda' + (a.vendas_para_proximo === 1 ? '' : 's') + ' para o ' + esc(a.proximo_nome || '') + ' (' + a.proximo_comissao + '%)')
              + '<div style="height:5px;border-radius:4px;background:#eef1f6;margin-top:6px;overflow:hidden;">'
                + '<div style="height:100%;width:' + (a.nivel_pct || 0) + '%;border-radius:4px;background:linear-gradient(90deg,#f26522,#ff8a3d);"></div>'
              + '</div>'
            + '</div>'
            + '<div style="font-size:11px;color:#8a94a8;margin-top:4px;">Último acerto: ' + esc(pagoTxt) + '</div>'
          + '</div>'
          + '<div style="display:flex;gap:7px;flex-wrap:wrap;">'
            + (aPagar > 0
                ? '<button type="button" data-afl-pagar="' + a.id + '" data-nome="' + esc(a.nome) + '" data-valor="' + aPagar + '" style="border:none;background:#7c3aed;color:#fff;border-radius:8px;padding:9px 14px;font-size:12px;font-weight:800;cursor:pointer;font-family:inherit;">💸 Registrar pagamento</button>'
                : '<span style="border:1px solid #cbe5d2;background:#eaf6ee;color:#186a35;border-radius:8px;padding:9px 14px;font-size:12px;font-weight:800;">✅ Tudo acertado</span>')
                            + '<button type="button" data-afl-edit="' + a.id + '" style="border:1px solid #dde3ee;background:#fff;color:#0f1e3d;border-radius:8px;padding:9px 12px;font-size:12px;font-weight:800;cursor:pointer;font-family:inherit;">✏️ Editar</button>'
            + '<button type="button" data-afl-senha="' + a.id + '" data-nome="' + esc(a.nome) + '" style="border:1px solid #c9b8f0;background:#f8f4ff;color:#7c3aed;border-radius:8px;padding:9px 12px;font-size:12px;font-weight:800;cursor:pointer;font-family:inherit;">🔑 Nova senha</button>'
            + '<button type="button" data-afl-toggle="' + a.id + '" style="border:1px solid #dde3ee;background:#fff;color:#0f1e3d;border-radius:8px;padding:9px 12px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;">' + (a.ativo ? 'Desativar' : 'Ativar') + '</button>'
            + '<button type="button" data-afl-del="' + a.id + '" data-nome="' + esc(a.nome) + '" style="border:1px solid #f4c7c3;background:#fdecea;color:#a93226;border-radius:8px;padding:9px 12px;font-size:12px;font-weight:800;cursor:pointer;font-family:inherit;">✕ Excluir</button>'
          + '</div>'
        + '</div>';
      });
      box.innerHTML = h;

      box.querySelectorAll('[data-afl-pagar]').forEach(function(btn){
        btn.onclick = function(){
          pagarAfiliado(
            btn.getAttribute('data-afl-pagar'),
            btn.getAttribute('data-nome'),
            btn.getAttribute('data-valor')
          );
        };
      });

      box.querySelectorAll('[data-afl-edit]').forEach(function(btn){
        btn.onclick = function(){
          var id = btn.getAttribute('data-afl-edit');
          var alvo = null;
          lista.forEach(function(x){ if(String(x.id) === String(id)) alvo = x; });
          if(alvo) abrirEditarAfiliado(alvo);
        };
      });


      box.querySelectorAll('[data-afl-senha]').forEach(function(btn){
        btn.onclick = async function(){
          var id = btn.getAttribute('data-afl-senha');
          var nome = btn.getAttribute('data-nome');
          if(!confirm('Gerar uma nova senha provisória para ' + nome + '?\n\nA senha atual deixa de funcionar e ele será desconectado.')) return;
          btn.disabled = true; btn.textContent = '...';
          try{
            var r = await api('/loja/afiliados/' + id + '/nova-senha', 'POST', {});
            mostrarAcessoAfiliado(r.nome || nome, r.codigo_acesso, r.senha, r.whatsapp || '', '');
            carregarListaAfiliados();
          }catch(e){
            aviso('Erro: ' + e.message, true);
          }
          btn.disabled = false; btn.textContent = '🔑 Nova senha';
        };
      });


      box.querySelectorAll('[data-afl-toggle]').forEach(function(btn){
        btn.onclick = async function(){
          var id = btn.getAttribute('data-afl-toggle');
          var alvo = null;
          lista.forEach(function(a){ if(String(a.id) === String(id)) alvo = a; });
          if(!alvo) return;
          btn.disabled = true;
          try{ await api('/loja/afiliados/' + id, 'PUT', { ativo: !alvo.ativo }); carregarListaAfiliados(); }
          catch(e){ aviso('Erro: ' + e.message, true); btn.disabled = false; }
        };
      });

      box.querySelectorAll('[data-afl-del]').forEach(function(btn){
        btn.onclick = async function(){
          var id = btn.getAttribute('data-afl-del');
          var nome = btn.getAttribute('data-nome');
          if(!confirm('Excluir o afiliado "' + nome + '"?\n\nOs cupons dele serão DESATIVADOS automaticamente e param de funcionar na loja. O histórico de uso continua no relatório.')) return;
          btn.disabled = true; btn.textContent = '...';
          try{ await api('/loja/afiliados/' + id, 'DELETE'); aviso('🗑️ Afiliado ' + nome + ' excluído.', false); carregarListaAfiliados(); }
          catch(e){ aviso('Erro: ' + e.message, true); btn.disabled = false; btn.textContent = '✕ Excluir'; }
        };
      });
    }catch(e){
      box.innerHTML = '<div style="background:#fdecea;border:1px solid #f4c7c3;border-radius:10px;padding:12px 14px;color:#a93226;font-weight:600;">' + esc(e.message) + '</div>';
    }
  }

  async function pagarAfiliado(id, nome, valor){
    var v = parseFloat(valor) || 0;
    if(v <= 0) return;
    var txt = 'Registrar o pagamento de ' + money(v) + ' para ' + nome + '?\n\n'
      + 'Isso zera a comissão pendente dele. O histórico não é apagado.';
    if(!confirm(txt)) return;
    try{
      var r = await api('/loja/afiliados/' + id + '/pagar', 'POST', {});
      aviso('💸 Pagamento de ' + money(r.pago) + ' registrado para ' + nome + '.', false);
      carregarListaAfiliados();
    }catch(e){
      aviso('Erro: ' + e.message, true);
    }
  }
})();