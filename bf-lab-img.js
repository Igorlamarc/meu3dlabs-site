/* ============================================================
   MEU 3D LABS — bf-lab-img.js  ·  Gerador de imagem local
   ------------------------------------------------------------
   RESOLVE O PROBLEMA CENTRAL
   Escrito com uma IA qualquer, o texto fica bom. A imagem não:
   a IA inventa um boneco que parece, mas não é o da loja. E não
   tem como ela acertar, porque ela nunca viu a peça.
   Este arquivo resolve de outro jeito: a peça vem da foto REAL
   do catálogo, que já existe no Supabase. O painel monta a
   imagem no próprio navegador, com a marca aplicada.
   TUDO NO NAVEGADOR: canvas, sem servidor, sem custo, sem
   upload de arquivo do cliente para serviço nenhum.
   ============================================================ */
(function (global) {
  'use strict';
  var L = global.BFLab;
  if (!L) { console.error('bf-lab-img: bf-lab.js precisa vir antes.'); return; }
  /* ============================================================
     A MARCA — os mesmos valores validados com o Igor em 21/10
     ============================================================ */
  var MARCA = {
    logo: 'img/logo/logo.png',        /* logo da marca no site */
    azul: '#060e20',                  /* (6,14,32) */
    laranja: '#ff7a1a',               /* (255,122,26) */
    laranjaHex: '#f26522',
    nome: 'Meu 3D Labs',
    instagram: '@meu3dlabs',
    site: 'meu3dlabs.com.br',
    whatsapp: '(21) 96659-4803'
  };
  /* proporções por formato */
  var TAMANHOS = {
    feed:  { w: 1080, h: 1350, barra: 300 },
    story: { w: 1080, h: 1920, barra: 340 },
    reels: { w: 1080, h: 1350, barra: 300 }
  };
  /* ============================================================
     CARREGAMENTO DE IMAGEM COM CORS
     ------------------------------------------------------------
     O Supabase manda "access-control-allow-origin: *", então o
     canvas não fica "contaminado" e dá para exportar o PNG.
     ============================================================ */
  function carregarImagem(url) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('falha ao carregar: ' + url)); };
      img.src = url;
    });
  }
  /* desenha a imagem cabendo inteira na área, centralizada */
  function desenharContain(ctx, img, x, y, w, h) {
    var escala = Math.min(w / img.width, h / img.height);
    var dw = img.width * escala;
    var dh = img.height * escala;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }
  /* ============================================================
     APAGAR A MARCA D'ÁGUA DA FOTO
     ------------------------------------------------------------
     As fotos do catálogo têm "Meu 3D Labs" gravado no canto
     inferior direito. Se a foto entra inteira, a marca aparece
     DUAS vezes: a da foto e a do rodapé que desenhamos.
     Aqui a gente cobre aquele canto com um gradiente escuro que
     se mistura ao painel. A peça fica intacta (ela está no
     centro); só o canto some.
     ============================================================ */
  function apagarMarcaDagua(ctx, x, y, w, h) {
    var larg = w * 0.52;
    var alt = h * 0.20;
    var cx = x + w - larg;
    var cy = y + h - alt;
    /* gradiente que vai a sólido no canto — a barra do rodapé
       cobre a base, então a emenda não aparece */
    var g = ctx.createLinearGradient(cx, cy, x + w, y + h);
    g.addColorStop(0, 'rgba(8,18,38,0)');
    g.addColorStop(0.45, 'rgba(8,18,38,0.85)');
    g.addColorStop(1, 'rgba(8,18,38,0.98)');
    ctx.fillStyle = g;
    ctx.fillRect(cx, cy, larg, alt);
    /* segunda passada, mais fechada, garante o texto apagado */
    var g2 = ctx.createLinearGradient(cx + larg * 0.35, cy + alt * 0.3, x + w, y + h);
    g2.addColorStop(0, 'rgba(8,18,38,0)');
    g2.addColorStop(1, 'rgba(8,18,38,1)');
    ctx.fillStyle = g2;
    ctx.fillRect(cx + larg * 0.35, cy + alt * 0.3, larg * 0.65, alt * 0.7);
  }
  /* Aplica um RECORTE relativo à imagem, antes de desenhar.
     Devolve a CAIXA REAL onde a imagem foi desenhada — é o que
     permite apagar a marca d'água no lugar certo. */
  function desenharRecorte(ctx, img, x, y, w, h, recorte) {
    var r = recorte || { x: 0, y: 0, w: 1, h: 1 };
    var sx = Math.round(r.x * img.width);
    var sy = Math.round(r.y * img.height);
    var sw = Math.round(r.w * img.width);
    var sh = Math.round(r.h * img.height);
    /* protege contra valores fora da imagem */
    if (sw <= 0 || sh <= 0) {
      var e0 = Math.min(w / img.width, h / img.height);
      var d0w = img.width * e0, d0h = img.height * e0;
      var bx0 = x + (w - d0w) / 2, by0 = y + (h - d0h) / 2;
      ctx.drawImage(img, bx0, by0, d0w, d0h);
      return { x: bx0, y: by0, w: d0w, h: d0h };
    }
    sx = Math.max(0, Math.min(sx, img.width - 1));
    sy = Math.max(0, Math.min(sy, img.height - 1));
    sw = Math.min(sw, img.width - sx);
    sh = Math.min(sh, img.height - sy);
    /* "contain" dentro da área, mas usando só o pedaço recortado */
    var escala = Math.min(w / sw, h / sh);
    var dw = sw * escala;
    var dh = sh * escala;
    var bx = x + (w - dw) / 2;
    var by = y + (h - dh) / 2;
    ctx.drawImage(img, sx, sy, sw, sh, bx, by, dw, dh);
    return { x: bx, y: by, w: dw, h: dh };
  }
  /* ============================================================
     TEXTO QUEBRADO EM LINHAS
     ============================================================ */
  function quebrarTexto(ctx, texto, maxLargura) {
    var palavras = String(texto || '').split(/\s+/);
    var linhas = [];
    var atual = '';
    for (var i = 0; i < palavras.length; i++) {
      var teste = atual ? atual + ' ' + palavras[i] : palavras[i];
      if (ctx.measureText(teste).width > maxLargura && atual) {
        linhas.push(atual);
        atual = palavras[i];
      } else {
        atual = teste;
      }
    }
    if (atual) linhas.push(atual);
    return linhas;
  }
  /* ============================================================
     DESENHO DO RODAPÉ DA MARCA
     ------------------------------------------------------------
     Layout validado: barra com gradiente escuro, linha laranja
     no topo, logo à esquerda, nome em branco, contatos embaixo.
     ============================================================ */
  /* ============================================================
     RECORTAR A LOGO
     ------------------------------------------------------------
     O logo.png do site é 945x1417 com MUITA margem transparente.
     Desenhado direto, o hexágono aparece minúsculo e o nome fica
     longe. Aqui a gente acha a caixa do que é visível e usa só
     ela — assim o hexágono ocupa o espaço que deve.
     ============================================================ */
  var logoRecortada = null;
  function recortarLogo(img) {
    if (logoRecortada) return logoRecortada;
    if (!img || !img.width) return img;
    var cv = document.createElement('canvas');
    cv.width = img.width;
    cv.height = img.height;
    var c = cv.getContext('2d');
    c.drawImage(img, 0, 0);
    var dados;
    try { dados = c.getImageData(0, 0, cv.width, cv.height).data; }
    catch (e) { return img; }   /* canvas contaminado: usa como veio */
    var minX = cv.width, minY = cv.height, maxX = 0, maxY = 0, achou = false;
    for (var y = 0; y < cv.height; y++) {
      for (var x = 0; x < cv.width; x++) {
        var a = dados[(y * cv.width + x) * 4 + 3];
        if (a > 24) {
          achou = true;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (!achou) return img;
    var w = maxX - minX + 1, h = maxY - minY + 1;
    var cv2 = document.createElement('canvas');
    cv2.width = w;
    cv2.height = h;
    cv2.getContext('2d').drawImage(cv, minX, minY, w, h, 0, 0, w, h);
    logoRecortada = cv2;
    return cv2;
  }
  /* ============================================================
     O NOME DA MARCA — como no logo original
     ------------------------------------------------------------
     "Meu" em branco, "3D" em azul vivo, "Labs" em laranja.
     O azul da marca (#003078) é escuro demais para fundo escuro;
     aqui usa o azul claro do próprio logo (#0090d8), que aparece
     na face iluminada do hexágono. Assim continua sendo a marca
     e continua legível.
     ============================================================ */
  var CORES_NOME = {
    meu: '#ffffff',
    tresD: '#3ba9e8',      /* azul claro do logo */
    labs: '#ff7a1a'        /* laranja da marca */
  };
  function desenharNome(ctx, x, y, tamanho) {
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    var fonte = 'bold ' + Math.round(tamanho) + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.font = fonte;
    var partes = [
      { t: 'Meu', cor: CORES_NOME.meu },
      { t: ' 3D', cor: CORES_NOME.tresD },
      { t: ' Labs', cor: CORES_NOME.labs }
    ];
    var cx = x;
    var larguraTotal = 0;
    partes.forEach(function (p) { larguraTotal += ctx.measureText(p.t).width; });
    partes.forEach(function (p) {
      ctx.fillStyle = p.cor;
      ctx.fillText(p.t, cx, y);
      cx += ctx.measureText(p.t).width;
    });
    ctx.textBaseline = 'top';
    return larguraTotal;
  }
  /* ============================================================
     RODAPÉ DA MARCA
     ------------------------------------------------------------
     Layout: barra escura com gradiente, linha laranja no topo,
     logo hexagonal recortada à esquerda, nome colorido ao lado,
     contatos embaixo.
     ============================================================ */
  function desenharRodape(ctx, W, H, alturaBarra, logoImg) {
    var topo = H - alturaBarra;
    /* gradiente: transparente no topo, sólido na base */
    var grad = ctx.createLinearGradient(0, topo, 0, H);
    grad.addColorStop(0, 'rgba(6,14,32,0.45)');
    grad.addColorStop(0.35, 'rgba(6,14,32,0.92)');
    grad.addColorStop(1, 'rgba(6,14,32,0.98)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, topo, W, alturaBarra);
    /* linha de acento laranja no topo da barra */
    ctx.fillStyle = MARCA.laranja;
    ctx.fillRect(0, topo, W, 4);
    var pad = Math.round(W * 0.048);
    var logoH = Math.round(alturaBarra * 0.34);
    var logoY = topo + Math.round(alturaBarra * 0.11);
    /* logo recortada: o hexágono preenche o espaço de verdade */
    var textoX = pad;
    var lgd = recortarLogo(logoImg);
    if (lgd && lgd.width) {
      var escala = logoH / lgd.height;
      var logoW = lgd.width * escala;
      ctx.drawImage(lgd, pad, logoY, logoW, logoH);
      textoX = pad + logoW + Math.round(W * 0.022);
    }
    /* nome colorido: Meu / 3D / Labs */
    var tamNome = Math.round(alturaBarra * 0.155);
    desenharNome(ctx, textoX, logoY + Math.round(logoH * 0.64), tamNome);
    /* linha de contatos */
    ctx.font = '600 ' + Math.round(alturaBarra * 0.088) + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.textBaseline = 'top';
    var contatos = MARCA.instagram + '   ·   ' + MARCA.site;
    ctx.fillText(contatos, textoX, logoY + Math.round(logoH * 0.64) + Math.round(tamNome * 0.52));
  }
  /* ============================================================
     TAG de preço / material no canto
     ============================================================ */
  function desenharTag(ctx, x, y, texto, destaque) {
    ctx.font = 'bold 34px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    var largura = ctx.measureText(texto).width + 44;
    var altura = 64;
    ctx.fillStyle = destaque ? MARCA.laranjaHex : 'rgba(6,14,32,0.82)';
    arredondado(ctx, x, y, largura, altura, 12);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.fillText(texto, x + 22, y + altura / 2 + 1);
    ctx.textBaseline = 'top';
    return largura;
  }
  function arredondado(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  /* ============================================================
     GERAR UMA IMAGEM
     ------------------------------------------------------------
     opcoes = {
       produto,      // objeto do catálogo (ou null)
       titulo,       // texto grande (o slide)
       recorte,      // plano de enquadramento (ver RECORTES no bf-lab.js)
       foto,         // url de foto específica (sobrepõe produto.imagem)
       formato,      // 'feed' | 'story' | 'reels'
       indice,       // número do slide
       total,        // total de slides
     }
     ============================================================ */
  function gerar(opcoes) {
    var o = opcoes || {};
    var tam = TAMANHOS[o.formato] || TAMANHOS.feed;
    var canvas = document.createElement('canvas');
    canvas.width = tam.w;
    canvas.height = tam.h;
    var ctx = canvas.getContext('2d');
    var tarefas = [];
    var logoImg = null;
    tarefas.push(
      carregarImagem(MARCA.logo)
        .then(function (img) { logoImg = img; })
        .catch(function () { /* sem logo: desenha só o nome */ })
    );
    var prodImg = null;
    var urlFoto = o.foto || (o.produto && o.produto.imagem) || '';
    if (urlFoto) {
      tarefas.push(
        carregarImagem(urlFoto)
          .then(function (img) { prodImg = img; })
          .catch(function () { prodImg = null; })
      );
    }
    return Promise.all(tarefas).then(function () {
      var W = tam.w, H = tam.h;
      var pad = 50;
      var areaTitulo = 190;                 /* faixa sólida para o título */
      var topoRodape = H - tam.barra;
      var fimFoto = topoRodape - areaTitulo;
      /* ---- modo SOLO: uma imagem só, o texto ocupa mais espaço ---- */
      var solo = (o.total === 1 || o.solo === true);
      if (solo) {
        /* o título precisa de muito mais altura quando é a única imagem */
        areaTitulo = 240;
      }
      /* a faixa precisa caber título + apoio + botão. Se não couber,
         o botão seria desenhado atrás do rodapé (foi o que aconteceu). */
      var faixaExtra = (o.apoio ? 62 : 0) + (o.cta ? 96 : 0);
      areaTitulo = areaTitulo + faixaExtra;
      fimFoto = topoRodape - areaTitulo;
      /* fundo: gradiente escuro da marca */
      var fundo = ctx.createLinearGradient(0, 0, W * 0.4, H);
      fundo.addColorStop(0, '#0d1a33');
      fundo.addColorStop(0.55, '#081226');
      fundo.addColorStop(1, '#040a15');
      ctx.fillStyle = fundo;
      ctx.fillRect(0, 0, W, H);
      /* brilho laranja suave no canto, dá profundidade */
      var brilho = ctx.createRadialGradient(W * 0.82, H * 0.18, 0, W * 0.82, H * 0.18, W * 0.62);
      brilho.addColorStop(0, 'rgba(242,101,34,0.16)');
      brilho.addColorStop(1, 'rgba(242,101,34,0)');
      ctx.fillStyle = brilho;
      ctx.fillRect(0, 0, W, H);
      /* A FOTO OCUPA O BLOCO DE CIMA, EMOLDURADA.
         A moldura separa a foto do fundo e evita que a marca
         d'água da própria foto se confunda com o rodapé. */
      var fotoY = pad;
      var fotoH = fimFoto - pad;
      if (prodImg) {
        /* painel da foto, levemente mais claro que o fundo */
        ctx.fillStyle = 'rgba(255,255,255,0.035)';
        arredondado(ctx, pad, fotoY, W - pad * 2, fotoH, 24);
        ctx.fill();
        /* usa o recorte do plano: rosto, base, ângulo ou inteira */
        var caixaFoto = desenharRecorte(
          ctx, prodImg,
          pad + 18, fotoY + 18, W - pad * 2 - 36, fotoH - 36,
          o.recorte
        );
        /* apaga a marca d'água gravada na própria foto, no canto
           REAL onde ela foi desenhada, para não duplicar com o
           rodapé da marca */
        apagarMarcaDagua(ctx, caixaFoto.x, caixaFoto.y, caixaFoto.w, caixaFoto.h);
      }
      /* FAIXA DO TÍTULO — sempre legível, nunca sobre a foto */
      if (o.titulo) {
        /* quanto texto tem embaixo do título muda a altura da faixa */
        var temApoio = !!o.apoio;
        var temBotao = !!o.cta;
        var alturaFaixa = areaTitulo;
        ctx.fillStyle = 'rgba(4,10,21,0.78)';
        ctx.fillRect(0, fimFoto, W, alturaFaixa);
        /* título */
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 60px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
        ctx.textBaseline = 'middle';
        var linhas = quebrarTexto(ctx, o.titulo, W - pad * 2);
        if (linhas.length > 2) {
          linhas = linhas.slice(0, 2);
          linhas[1] = linhas[1].replace(/\s+\S*$/, '…');
        }
        var centroY = fimFoto + 108;
        var alturaLinha = 72;
        var inicioY = centroY - ((linhas.length - 1) * alturaLinha) / 2;
        for (var i = 0; i < linhas.length; i++) {
          ctx.fillText(linhas[i], pad, inicioY + i * alturaLinha);
        }
        ctx.textBaseline = 'top';
        var cursorY = fimFoto + 108 + (linhas.length - 1) * 72 + 62;
        /* linha de apoio: menor, cinza-claro, uma linha só */
        if (temApoio) {
          ctx.fillStyle = 'rgba(255,255,255,0.72)';
          ctx.font = '600 38px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
          var ap = o.apoio;
          var larguraMax = W - pad * 2;
          if (ctx.measureText(ap).width > larguraMax) {
            while (ap.length > 4 && ctx.measureText(ap + '…').width > larguraMax) {
              ap = ap.slice(0, -1);
            }
            ap = ap.replace(/\s+\S*$/, '') + '…';
          }
          ctx.fillText(ap, pad, cursorY + 8);
          cursorY += 62;
        }
        /* botão de chamada — só quando o slide pede o clique */
        if (temBotao) {
          ctx.font = 'bold 40px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
          var txtBtn = o.cta;
          var larguraTxt = ctx.measureText(txtBtn).width;
          var btnW = larguraTxt + 88;
          var btnH = 84;
          var btnY = cursorY + 6;
          ctx.fillStyle = MARCA.laranjaHex;
          arredondado(ctx, pad, btnY, Math.min(btnW, W - pad * 2), btnH, btnH / 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.textBaseline = 'middle';
          ctx.fillText(txtBtn, pad + 44, btnY + btnH / 2 + 2);
          ctx.textBaseline = 'top';
        }
      }
      /* tags: preço e material */
      var tagY = 50;
      if (o.produto) {
        var preco = o.produto.precoPromo || o.produto.preco;
        var larguraTag = desenharTag(ctx, 50, tagY, L.brl(preco), true);
        var info = [];
        if (o.produto.altura) info.push(o.produto.altura + ' cm');
        if (o.produto.material) info.push(o.produto.material);
        if (info.length) desenharTag(ctx, 50 + larguraTag + 14, tagY, info.join(' · '), false);
      }
      /* contador de slides */
      if (o.indice && o.total) {
        var txt = o.indice + '/' + o.total;
        ctx.font = 'bold 30px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
        var wTxt = ctx.measureText(txt).width + 40;
        ctx.fillStyle = 'rgba(6,14,32,0.82)';
        arredondado(ctx, W - wTxt - 40, tagY, wTxt, 54, 10);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textBaseline = 'middle';
        ctx.fillText(txt, W - wTxt - 40 + 20, tagY + 28);
        ctx.textBaseline = 'top';
      }
      /* rodapé da marca */
      desenharRodape(ctx, W, H, tam.barra, logoImg);
      return canvas.toDataURL('image/jpeg', 0.92);
    });
  }
  /* ============================================================
     GERAR TODOS OS SLIDES DE UMA VEZ
     ------------------------------------------------------------
     Recebe a lista de textos (que veio da IA) e devolve os
     dataURLs prontos. Se a IA não separou os slides, divide o
     texto por linha.
     ============================================================ */
  function gerarSlides(textos, produto, formato) {
    var lista = textos && textos.length ? textos : [''];
    var out = [];
    /* sequencial de propósito: cada slide usa o mesmo contexto e
       evita pico de memória no celular */
    return lista.reduce(function (promessa, titulo, i) {
      return promessa.then(function (acc) {
        return gerar({
          produto: produto,
          titulo: titulo,
          formato: formato || 'feed',
          indice: i + 1,
          total: lista.length
        }).then(function (url) {
          acc.push(url);
          return acc;
        });
      });
    }, Promise.resolve(out));
  }
  /* ============================================================
     DOWNLOAD
     ============================================================ */
  function baixar(dataUrl, nome) {
    var a = document.createElement('a');
    a.href = dataUrl;
    a.download = nome || ('slide-' + Date.now() + '.jpg');
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
  function dataUrlParaBlob(dataUrl) {
    var partes = dataUrl.split(',');
    var mime = partes[0].match(/:(.*?);/)[1];
    var bin = atob(partes[1]);
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }
  /* ============================================================
     APLICAR TEXTO NUMA CENA PRONTA
     ------------------------------------------------------------
     POR QUE ESTE CAMINHO EXISTE
     A IA de imagem (Gemini) é INSTÁVEL escrevendo texto em
     português. Às vezes escreve, às vezes devolve a foto limpa.
     Quando ela devolve limpa, a arte sai sem nada — foi o que
     aconteceu.
     Aqui o texto é escrito por código, com a fonte certa, no
     lugar certo, sempre. A pessoa só manda a cena que a IA criou
     e o painel aplica título, apoio, botão e a marca.
     Recebe: dataURL da cena (foto ou imagem gerada)
     Devolve: dataURL pronta, no formato do post
     ============================================================ */
  function aplicarSobreCena(cenaUrl, opcoes) {
    var o = opcoes || {};
    var formato = o.formato || 'feed';
    var tam = TAMANHOS[formato] || TAMANHOS.feed;
    var cv = document.createElement('canvas');
    cv.width = tam.w;
    cv.height = tam.h;
    var ctx = cv.getContext('2d');
    var logoImg = null;
    return Promise.all([
      carregarImagem(cenaUrl),
      carregarImagem(MARCA.logo).catch(function () { return null; })
    ]).then(function (r) {
      var cena = r[0];
      logoImg = r[1];
      var W = cv.width, H = cv.height;
      /* a cena cobre o quadro inteiro, cortando o excesso */
      desenharCapa(ctx, cena, 0, 0, W, H);
      /* degradê no topo e na base: garante leitura do texto */
      var topo = ctx.createLinearGradient(0, 0, 0, H * 0.42);
      topo.addColorStop(0, 'rgba(4,10,21,0.82)');
      topo.addColorStop(1, 'rgba(4,10,21,0)');
      ctx.fillStyle = topo;
      ctx.fillRect(0, 0, W, H * 0.42);
      var base = ctx.createLinearGradient(0, H * 0.46, 0, H);
      base.addColorStop(0, 'rgba(4,10,21,0)');
      base.addColorStop(0.55, 'rgba(4,10,21,0.78)');
      base.addColorStop(1, 'rgba(4,10,21,0.96)');
      ctx.fillStyle = base;
      ctx.fillRect(0, H * 0.46, W, H * 0.54);
      var pad = Math.round(W * 0.072);
      var barra = tam.barra || 300;
      /* onde o bloco de texto começa.
         'baixo' (padrão) = logo acima do rodapé
         'alto'           = terço superior, para cenas com o assunto embaixo */
      var modo = o.posicao || 'baixo';
      var y;
      if (modo === 'alto') {
        y = Math.round(H * 0.40);
        /* no modo alto o texto cresce para BAIXO: então calculamos a
           altura de tudo e posicionamos o começo */
        var precisa = 0;
        if (o.cta) precisa += Math.round(W * 0.115) + 26;
        if (o.apoio) precisa += Math.round(W * 0.033) * 2 + 30;
        if (o.titulo) precisa += Math.round(W * 0.082) * 1.16 * 2;
        y = Math.round(H * 0.085) + precisa;
      } else {
        /* sobe do rodapé: o último elemento fica a 110px da barra */
        y = H - barra - 110;
      }
      /* modo SOMENTE MARCA: a IA já escreveu o texto, só falta a assinatura */
      if (o.somenteMarca) {
        desenharRodape(ctx, W, H, tam.barra || 300, logoImg);
        return cv.toDataURL('image/jpeg', 0.92);
      }
      /* botão de chamada (desenhado primeiro, sobe) */
      if (o.cta) {
        ctx.font = 'bold ' + Math.round(W * 0.044) + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
        var txtBtn = String(o.cta).toUpperCase();
        var larguraTxt = ctx.measureText(txtBtn).width;
        var btnW = Math.min(larguraTxt + W * 0.13, W - pad * 2);
        var btnH = Math.round(W * 0.115);
        y -= btnH + 26;
        ctx.fillStyle = MARCA.laranjaHex;
        arredondado(ctx, pad, y, btnW, btnH, btnH / 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textBaseline = 'middle';
        ctx.fillText(txtBtn, pad + W * 0.065, y + btnH / 2 + 2);
        ctx.textBaseline = 'top';
      }
      /* linha de apoio — pode ocupar 2 linhas, nunca é cortada */
      if (o.apoio) {
        var fAp = Math.round(W * 0.033);
        ctx.font = '600 ' + fAp + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        var linhasAp = quebrarTexto(ctx, o.apoio, W - pad * 2);
        if (linhasAp.length > 2) {
          linhasAp = linhasAp.slice(0, 2);
          linhasAp[1] = encurtar(ctx, linhasAp[1] + ' ' + linhasAp[2], W - pad * 2);
        }
        var altAp = Math.round(fAp * 1.3);
        y -= 20;
        ctx.textBaseline = 'alphabetic';
        for (var k = linhasAp.length - 1; k >= 0; k--) {
          ctx.fillText(linhasAp[k], pad, y);
          y -= altAp;
        }
        ctx.textBaseline = 'top';
        y -= 8;
      }
      /* título grande, até 3 linhas, subindo */
      if (o.titulo) {
        var tamFonte = Math.round(W * 0.082);
        ctx.font = 'bold ' + tamFonte + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
        var linhas = quebrarTexto(ctx, o.titulo, W - pad * 2);
        if (linhas.length > 3) {
          linhas = linhas.slice(0, 3);
          linhas[2] = linhas[2].replace(/\s+\S*$/, '…');
        }
        var altLinha = Math.round(tamFonte * 1.16);
        ctx.fillStyle = '#ffffff';
        ctx.textBaseline = 'alphabetic';
        for (var i = linhas.length - 1; i >= 0; i--) {
          ctx.fillText(linhas[i], pad, y);
          y -= altLinha;
        }
        ctx.textBaseline = 'top';
      }
      /* marca no rodapé */
      desenharRodape(ctx, W, H, tam.barra || 300, logoImg);
      return cv.toDataURL('image/jpeg', 0.92);
    });
  }
  /* cobre a área mantendo a proporção (crop centralizado) */
  function desenharCapa(ctx, img, x, y, w, h) {
    var esc = Math.max(w / img.width, h / img.height);
    var dw = img.width * esc;
    var dh = img.height * esc;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }
  /* encurta uma linha de texto com reticências */
  function encurtar(ctx, txt, maxW) {
    var t = String(txt);
    if (ctx.measureText(t).width <= maxW) return t;
    while (t.length > 4 && ctx.measureText(t + '…').width > maxW) {
      t = t.slice(0, -1);
    }
    return t.replace(/\s+\S*$/, '') + '…';
  }
  global.BFImg = {
    MARCA: MARCA,
    TAMANHOS: TAMANHOS,
    carregarImagem: carregarImagem,
    gerar: gerar,
    gerarSlides: gerarSlides,
    aplicarSobreCena: aplicarSobreCena,
    baixar: baixar,
    dataUrlParaBlob: dataUrlParaBlob
  };
})(typeof window !== 'undefined' ? window : globalThis);
