/* ============================================================
   servidor-local.js — ver a edge function funcionando no seu PC
   ------------------------------------------------------------
   POR QUE PRECISA DISSO
   Edge function NÃO roda quando você abre o loja.html direto
   (file://) nem num servidor comum tipo "Live Server". Ela é
   executada pelo host — no ar é o Netlify. Sem um host que a
   execute, o loja.html aparece com o banner velho e parece que
   a correção não funcionou. Ela funcionou; ninguém a chamou.
   Este script é esse host, em 1 arquivo, sem instalar nada.
   COMO USAR
     1. Copie este arquivo para a RAIZ da pasta do seu site
        (a mesma que tem o loja.html e a pasta netlify/)
     2. No terminal, dentro dessa pasta:
          node servidor-local.js
     3. Abra no navegador:
          http://localhost:8888/loja
     Para parar: Ctrl+C
   O terminal mostra, a cada carregamento, se o banner de
   dezembro entrou e se o velho saiu.
   ============================================================ */
const http = require('http');
const fs   = require('fs');
const path = require('path');
const PORTA = 8888;
const RAIZ  = process.cwd();
const EDGE = path.join(RAIZ, 'netlify/edge-functions/loja-banners.js');
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'text/javascript; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
  '.woff': 'font/woff',
  '.woff2':'font/woff2',
  '.mp4':  'video/mp4'
};
if (!fs.existsSync(EDGE)) {
  console.log('');
  console.log('  ATENCAO: nao achei a edge function em');
  console.log('    ' + EDGE);
  console.log('');
  console.log('  Rode este script na raiz do site (onde esta o loja.html).');
  console.log('  E salve o arquivo loja-banners.js em netlify/edge-functions/');
  console.log('');
  process.exit(1);
}
if (!fs.existsSync(path.join(RAIZ, 'loja.html'))) {
  console.log('');
  console.log('  ATENCAO: nao achei loja.html nesta pasta:');
  console.log('    ' + RAIZ);
  console.log('');
  console.log('  Rode o script de dentro da pasta do site.');
  console.log('');
  process.exit(1);
}
function arquivoDe(urlPath) {
  let rel = decodeURIComponent(urlPath);
  if (rel === '/' || rel === '') rel = '/index.html';
  if (!path.extname(rel)) rel += '.html';
  const abs = path.resolve(RAIZ, '.' + rel);
  if (!abs.startsWith(RAIZ)) return null;
  return abs;
}
function tipoDe(abs) {
  return TIPOS[path.extname(abs).toLowerCase()] || 'application/octet-stream';
}
const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost:' + PORTA);
  const abs = arquivoDe(url.pathname);
  if (!abs) {
    return res.writeHead(400).end('caminho invalido');
  }
  const soArquivo = async () => {
    let dados;
    try {
      dados = fs.readFileSync(abs);
    } catch (e) {
      return new Response(
        '<h1>404</h1><p>' + url.pathname + ' nao existe.</p>',
        { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } }
      );
    }
    return new Response(dados, {
      status: 200,
      headers: { 'content-type': tipoDe(abs) }
    });
  };
  const naLoja = url.pathname === '/loja' || url.pathname === '/loja.html';
  try {
    /* fora da rota da edge: entrega o arquivo direto */
    if (!naLoja) {
      const r = await soArquivo();
      const b = Buffer.from(await r.arrayBuffer());
      const h = {};
      r.headers.forEach((v, k) => { h[k] = v; });
      res.writeHead(r.status, h);
      return res.end(b);
    }
    /* na loja: roda a edge, igual ao Netlify */
    const mod = await import(require('url').pathToFileURL(EDGE).href + '?t=' + Date.now());
    const context = { next: soArquivo };
    const resposta = await mod.default(new Request(url.href, { method: req.method }), context);
    const corpo = Buffer.from(await resposta.arrayBuffer());
    const h = {};
    resposta.headers.forEach((v, k) => { h[k] = v; });
    res.writeHead(resposta.status, h);
    res.end(corpo);
    const html = corpo.toString('utf8');
    if ((h['content-type'] || '').indexOf('text/html') !== -1) {
      const dez   = html.indexOf('1796235883458') !== -1;
      const velho = html.indexOf('outubro-rosa') !== -1;
      const slides = (html.match(/bnr-slide/g) || []).length;
      console.log(
        '  ' + url.pathname +
        '  slides: ' + slides +
        '  | dezembro: ' + (dez ? 'SIM' : 'nao') +
        '  | banner velho: ' + (velho ? 'SIM  <<< FALHOU' : 'nao  <<< ok')
      );
    }
  } catch (e) {
    console.error('  ERRO na edge:', e && e.message);
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Erro na edge function:\n\n' + (e && e.stack));
  }
});
servidor.listen(PORTA, () => {
  console.log('');
  console.log('  Servidor local no ar.');
  console.log('');
  console.log('  Abra:  http://localhost:' + PORTA + '/loja');
  console.log('');
  console.log('  IMPORTANTE: nao abra o loja.html direto (file://).');
  console.log('  A edge function so existe quando um servidor a executa.');
  console.log('');
  console.log('  Ctrl+C para parar.');
  console.log('');
});
