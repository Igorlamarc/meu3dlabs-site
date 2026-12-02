/* ============================================================
   MEU 3D LABS — loja-banners.js  (Netlify Edge Function)
   ------------------------------------------------------------
   Reescreve o carrossel de campanhas da loja NO SERVIDOR, antes
   de a página chegar ao navegador.
   POR QUE ASSIM
   Tudo que roda no navegador (site-imagens.js) chega tarde: quando
   ele executa, a página já foi pintada. Aí só sobram duas saídas
   ruins: mostrar o banner errado (o flash) ou esconder até estar
   pronto (o delay). Esta função resolve na origem — o HTML que sai
   daqui já tem a imagem certa, então o navegador pinta a certa na
   primeira vez. Sem flash e sem delay.
   CUSTO PARA O VISITANTE
   Nenhum. A resposta da API fica em cache na borda por 60 segundos
   e é buscada em paralelo com o HTML da página.
   SEGURANÇA
   Se a API demorar mais de 2,5s, falhar ou vier vazia, devolve a
   página exatamente como estava (com o banner do HTML). Nunca
   atrasa nem quebra a loja.
   INSTALAÇÃO
   Salve como netlify/edge-functions/loja-banners.js e faça deploy.
   As edge functions dessa pasta são registradas automaticamente —
   não precisa mexer no netlify.toml.
   ============================================================ */
const API  = 'https://meu3dlabs-backend.onrender.com/api/site-imagens';
const SLOT = 'loja/banners';
/* Segundos que o resultado da API fica em cache na borda.
   60s: absorve picos, e uma troca no admin aparece no site em
   no máximo 1 minuto. */
const TTL = 60;
const CACHE_KEY = 'https://m3d.internal/site-imagens/loja-banners';
/* ---------- busca os banners do admin ---------- */
async function banners() {
  /* 1) cache de borda, se ainda estiver dentro da validade */
  try {
    const cache = await caches.open('m3d-site-imagens');
    const hit = await cache.match(CACHE_KEY);
    if (hit) {
      const guardado = await hit.json();
      /* o Cache API não expira sozinho: a validade é conferida aqui */
      if (guardado && guardado.itens && (Date.now() - guardado.em) < TTL * 1000) {
        return guardado.itens;
      }
    }
  } catch (e) { /* Cache API indisponível: segue para a API */ }
  /* 2) API do Render */
  try {
    const r = await fetch(API, {
      signal: AbortSignal.timeout(2500),
      headers: { 'cache-control': 'no-cache' }
    });
    if (!r.ok) return null;
    const d = await r.json();
    const itens = d && d.slots && d.slots[SLOT];
    if (!Array.isArray(itens) || !itens.length) return null;
    try {
      const cache = await caches.open('m3d-site-imagens');
      await cache.put(CACHE_KEY, new Response(
        JSON.stringify({ em: Date.now(), itens: itens }),
        { headers: { 'content-type': 'application/json' } }
      ));
    } catch (e) { /* sem cache: só fica mais lento, nada quebra */ }
    return itens;
  } catch (e) {
    return null;
  }
}
/* ---------- monta os slides (mesmas classes do loja.html) ---------- */
function slides(itens) {
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return itens.map((it) => {
    const img = `<img src="${esc(it.url)}" alt="${esc(it.alt)}">`;
    return it.link
      ? `<div class="bnr-slide"><a class="bnr-link" href="${esc(it.link)}">${img}</a></div>`
      : `<div class="bnr-slide">${img}</div>`;
  }).join('');
}
/* ---------- troca o miolo do #bnrTrack no HTML ---------- */
export function trocarBanners(html, itens) {
  /* sem itens não se toca em nada — nunca esvaziar o carrossel */
  if (!Array.isArray(itens) || !itens.length) return html;
  /* localiza a abertura do #bnrTrack sem depender da ordem dos
     atributos (class pode vir antes ou depois do id) */
  const marcador = html.indexOf('id="bnrTrack"');
  if (marcador === -1) return html;
  const inicioMiolo = html.indexOf('>', marcador) + 1;
  if (inicioMiolo <= 0) return html;
  /* acha o </div> que fecha o #bnrTrack contando as <div> abertas */
  let i = inicioMiolo;
  let nivel = 1;
  while (i < html.length && nivel > 0) {
    const proxima = html.indexOf('<div', i);
    const fecho = html.indexOf('</div>', i);
    if (fecho === -1) return html; /* HTML estranho: não mexe */
    if (proxima !== -1 && proxima < fecho) {
      nivel++;
      i = proxima + 4;
    } else {
      nivel--;
      if (nivel === 0) break;
      i = fecho + 6;
    }
  }
  if (nivel !== 0) return html;
  return html.slice(0, inicioMiolo) + slides(itens) + html.slice(i);
}
/* ---------- handler ---------- */
export default async function handler(request, context) {
  /* roda só na página da loja */
  const caminho = new URL(request.url).pathname;
  if (caminho !== '/loja' && caminho !== '/loja.html') {
    return context.next();
  }
  /* as duas em paralelo: buscar o HTML na origem e consultar a API.
     Assim a API não soma tempo ao carregamento da página. */
  const [resposta, itens] = await Promise.all([
    context.next(),
    banners()
  ]);
  if (!resposta.ok) return resposta;
  if (!itens) return resposta;
  const tipo = resposta.headers.get('content-type') || '';
  if (tipo.indexOf('text/html') === -1) return resposta;
  let html;
  try {
    html = await resposta.text();
  } catch (e) {
    return resposta; /* corpo já consumido ou quebrado: devolve como veio */
  }
  const novo = trocarBanners(html, itens);
  if (novo === html) return resposta;
  const headers = new Headers(resposta.headers);
  headers.delete('content-length');
  headers.delete('etag');
  /* HTML montado na hora: o CDN não pode guardar por muito tempo */
  headers.set('cache-control', 'public, max-age=0, must-revalidate');
  return new Response(novo, { status: resposta.status, headers: headers });
}
export const config = { path: ['/loja', '/loja.html'] };