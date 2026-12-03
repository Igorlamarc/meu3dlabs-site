/* ============================================================
   MEU 3D LABS — bf-lab-ui.js  ·  A tela do Laboratório
   ------------------------------------------------------------
   Depende de bf-lab.js (que precisa vir antes no HTML).
   COMO SE ENCAIXA NO ADMIN QUE JÁ EXISTE
   O admin-feed-pro.js monta a barra de ferramentas e os painéis
   antigos. Este arquivo NÃO concorre com ele: registra uma
   ferramenta nova, "🧪 Laboratório", que abre o painel novo.
   Se o admin antigo não estiver na página, ele se vira sozinho
   e se injeta na .barra-acoes — assim funciona nos dois casos.
   ============================================================ */
(function (global) {
  'use strict';
  var L = global.BFLab;
  if (!L) {
    console.error('bf-lab-ui: bf-lab.js precisa ser carregado antes.');
    return;
  }
  /* ============================================================
     ESTADO
     ============================================================ */
  var S = {
    tema: '',
    angulo: 'produto',
    formato: 'feed',
    cta: 'loja',
    objetivo: 'comprador',
    mostrarDatas: false,
    produto: null,
    produtos: [],          /* várias peças, multi-seleção */
    gancho: '',
    observacao: '',
    receita: '',
    ajustes: [],
    prompt: '',
    ganchos: [],
    catalogo: null,
    aberto: false,
    imagens: [],           /* dataURLs gerados */
    carregandoImg: false,
    aba: 'copy',           /* 'copy' ou 'img' */
    textosSlides: '',       /* o que o usuário colou da IA */
    slides: null,          /* quantidade escolhida (null = padrão do formato) */
    instrucaoGemini: false, /* já copiou o pedido ao abrir o Gemini */
    cenasIA: [],           /* dataURLs das cenas que o Gemini devolveu */
    posicaoTexto: 'baixo'  /* 'baixo' ou 'alto' */
  };
  function $(id) { return document.getElementById(id); }
  /* ============================================================
     TEMA VISUAL
     ============================================================ */
  var CSS = [
    '.lab-wrap{font-family:inherit;}',
    /* cabeçalho */
    '.lab-head{background:linear-gradient(135deg,#0f1e3d,#1b3161);border-radius:14px;padding:18px 20px;margin-bottom:14px;color:#fff;}',
    '.lab-head h2{margin:0;font-size:17px;font-weight:800;letter-spacing:-.2px;display:flex;align-items:center;gap:9px;}',
    '.lab-head p{margin:6px 0 0;font-size:12.5px;color:#a9bad6;line-height:1.6;max-width:660px;}',
    /* passos */
    '.lab-passo{margin-bottom:16px;}',
    '.lab-num{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;background:#f26522;color:#fff;font-size:11px;font-weight:800;margin-right:7px;flex-shrink:0;}',
    '.lab-rot{display:flex;align-items:center;font-size:11.5px;font-weight:800;color:#0f1e3d;text-transform:uppercase;letter-spacing:.6px;margin-bottom:8px;}',
    /* campo de tema */
    '.lab-tema{width:100%;box-sizing:border-box;padding:13px 14px;border:1.5px solid #dde3ec;border-radius:11px;font-family:inherit;font-size:13.5px;color:#0f1e3d;resize:vertical;min-height:52px;line-height:1.5;}',
    '.lab-tema:focus{outline:none;border-color:#f26522;box-shadow:0 0 0 3px rgba(242,101,34,.13);}',
    '.lab-tema::placeholder{color:#a2acbd;}',
    /* chips de sugestão */
    '.lab-sug{display:flex;flex-wrap:wrap;gap:7px;margin-top:9px;}',
    '.lab-chip{border:1px solid #dfe5ee;background:#fff;color:#3d4a63;font-family:inherit;font-size:11.5px;font-weight:700;padding:6px 11px;border-radius:20px;cursor:pointer;transition:.16s;}',
    '.lab-chip:hover{border-color:#f26522;color:#f26522;background:#fff8f4;}',
    /* grades de opção */
    '.lab-grade{display:grid;gap:8px;}',
    '.lab-grade.g2{grid-template-columns:1fr 1fr;}',
    '.lab-grade.g4{grid-template-columns:repeat(4,1fr);}',
    '.lab-op{display:flex;flex-direction:column;gap:2px;padding:10px 12px;border:1.5px solid #e3e8ef;border-radius:11px;background:#fafbfd;cursor:pointer;font-family:inherit;text-align:left;transition:.16s;}',
    '.lab-op:hover{border-color:#c6cfdd;transform:translateY(-1px);}',
    '.lab-op.on{border-color:#f26522;background:#fff8f4;box-shadow:0 0 0 3px rgba(242,101,34,.13);}',
    '.lab-op b{font-size:12.5px;color:#0f1e3d;font-weight:800;display:flex;align-items:center;gap:6px;}',
    '.lab-op span{font-size:11px;color:#8a94a8;font-weight:600;line-height:1.45;}',
    /* produtos */
    '.lab-busca{width:100%;box-sizing:border-box;padding:10px 13px;border:1.5px solid #dde3ec;border-radius:10px;font-family:inherit;font-size:13px;margin-bottom:9px;}',
    '.lab-busca:focus{outline:none;border-color:#f26522;}',
    '.lab-prods{display:flex;flex-direction:column;gap:7px;max-height:270px;overflow-y:auto;padding-right:3px;}',
    '.lab-prod{display:flex;align-items:center;gap:11px;padding:8px 11px;border:1.5px solid #e3e8ef;border-radius:10px;background:#fafbfd;cursor:pointer;font-family:inherit;text-align:left;transition:.16s;}',
    '.lab-prod:hover{border-color:#c6cfdd;}',
    '.lab-prod.on{border-color:#f26522;background:#fff8f4;box-shadow:0 0 0 3px rgba(242,101,34,.13);}',
    '.lab-prod img{width:40px;height:40px;border-radius:8px;object-fit:cover;background:#eef1f6;flex-shrink:0;}',
    '.lab-prod .sem{width:40px;height:40px;border-radius:8px;background:#eef1f6;display:flex;align-items:center;justify-content:center;font-size:16px;flex-shrink:0;}',
    '.lab-prod .inf{flex:1;min-width:0;}',
    '.lab-prod .nm{font-size:12.5px;font-weight:800;color:#0f1e3d;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
    '.lab-prod .mt{font-size:11px;color:#8a94a8;font-weight:600;display:block;margin-top:1px;}',
    '.lab-prod .pr{font-size:12px;font-weight:800;color:#f26522;flex-shrink:0;}',
    /* ganchos */
    '.lab-ganhos{display:flex;flex-direction:column;gap:7px;}',
    '.lab-ganho{display:flex;align-items:center;gap:10px;padding:11px 13px;border:1.5px solid #e3e8ef;border-radius:10px;background:#fafbfd;cursor:pointer;font-family:inherit;text-align:left;font-size:12.5px;color:#243044;font-weight:600;transition:.16s;line-height:1.45;}',
    '.lab-ganho:hover{border-color:#c6cfdd;}',
    '.lab-ganho.on{border-color:#f26522;background:#fff8f4;box-shadow:0 0 0 3px rgba(242,101,34,.13);}',
    '.lab-ganho .pt{flex-shrink:0;width:20px;text-align:center;font-size:13px;opacity:.5;}',
    '.lab-ganho.on .pt{opacity:1;color:#f26522;}',
    /* receitas */
    '.lab-receitas{display:grid;grid-template-columns:1fr 1fr;gap:8px;}',
    '.lab-rec{display:flex;flex-direction:column;gap:3px;padding:11px 12px;border:1.5px solid #e3e8ef;border-radius:11px;background:#fafbfd;cursor:pointer;font-family:inherit;text-align:left;transition:.16s;}',
    '.lab-rec:hover{border-color:#c6cfdd;transform:translateY(-1px);}',
    '.lab-rec.on{border-color:#f26522;background:#fff8f4;box-shadow:0 0 0 3px rgba(242,101,34,.13);}',
    '.lab-rec b{font-size:12.5px;color:#0f1e3d;font-weight:800;}',
    '.lab-rec span{font-size:10.5px;color:#8a94a8;font-weight:600;line-height:1.45;}',
    /* ajustes */
    '.lab-ajustes{display:flex;flex-wrap:wrap;gap:7px;}',
    '.lab-aj{border:1.5px solid #dfe5ee;background:#fff;color:#3d4a63;font-family:inherit;font-size:11.5px;font-weight:700;padding:7px 12px;border-radius:20px;cursor:pointer;transition:.16s;display:flex;align-items:center;gap:5px;}',
    '.lab-aj:hover{border-color:#f26522;color:#f26522;}',
    '.lab-aj.on{background:#f26522;border-color:#f26522;color:#fff;}',
    /* saída */
    '.lab-saida{margin-top:6px;}',
    '.lab-prompt{width:100%;box-sizing:border-box;min-height:320px;padding:14px;border:1.5px solid #dde3ec;border-radius:11px;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11.5px;line-height:1.6;color:#243044;background:#fbfcfe;resize:vertical;}',
    '.lab-prompt:focus{outline:none;border-color:#f26522;}',
    '.lab-acoes{display:flex;flex-wrap:wrap;gap:8px;margin-top:11px;}',
    /* botões */
    '.lab-btn{border:1.5px solid #dfe5ee;background:#fff;color:#3d4a63;font-family:inherit;font-size:12.5px;font-weight:800;padding:9px 16px;border-radius:10px;cursor:pointer;transition:.16s;display:inline-flex;align-items:center;gap:6px;}',
    '.lab-btn:hover{border-color:#c6cfdd;transform:translateY(-1px);}',
    '.lab-btn.prim{background:#f26522;border-color:#f26522;color:#fff;}',
    '.lab-btn.prim:hover{background:#e05a1b;}',
    '.lab-btn.ok{background:#1d8a4f;border-color:#1d8a4f;color:#fff;}',
    '.lab-btn.ok:hover{background:#17743f;}',
    '.lab-btn:disabled{opacity:.45;cursor:not-allowed;transform:none;}',
    /* datas comemorativas */
    '.lab-op-data{border-style:dashed;background:#fffbf7;}',
    '.lab-datas{margin-top:11px;border:1px solid #e6ebf3;border-radius:12px;padding:12px;background:#fbfcfe;}',
    '.lab-datas-t{font-size:10.5px;font-weight:800;color:#8a94a8;letter-spacing:.6px;margin-bottom:10px;}',
    '.lab-data{display:flex;align-items:center;gap:9px;width:100%;box-sizing:border-box;padding:8px 11px;margin-bottom:5px;border:1.5px solid #e6ebf3;border-radius:9px;background:#fff;cursor:pointer;font-family:inherit;text-align:left;transition:.15s;}',
    '.lab-data:hover{border-color:#f26522;background:#fff8f4;}',
    '.lab-data .ic{font-size:16px;flex-shrink:0;}',
    '.lab-data .nm{flex:1;font-size:12px;font-weight:800;color:#0f1e3d;}',
    '.lab-data .qt{font-size:10.5px;font-weight:800;color:#8a94a8;flex-shrink:0;}',
    '.lab-data .dt{font-size:10px;font-weight:700;color:#b9c1ce;flex-shrink:0;min-width:64px;text-align:right;}',
    '.lab-data.perto{border-color:#f7c9ae;background:#fff8f4;}',
    '.lab-data.perto .qt{color:#f26522;}',
    '.lab-data.passou{opacity:.45;}',
    /* fluxo em 3 passos */
    '.lab-fluxo{margin-top:13px;background:#f7f9fc;border:1px solid #e6ebf3;border-radius:11px;padding:12px 14px;}',
    '.lab-fluxo-t{font-size:10px;font-weight:800;color:#8a94a8;letter-spacing:.8px;margin-bottom:9px;}',
    '.lab-passo-fluxo{display:flex;gap:10px;align-items:flex-start;padding:7px 0;}',
    '.lab-passo-fluxo .n{width:21px;height:21px;border-radius:50%;background:#dfe5ee;color:#8a94a8;font-size:10.5px;font-weight:800;display:flex;align-items:center;justify-content:center;flex-shrink:0;}',
    '.lab-passo-fluxo b{display:block;font-size:12px;color:#0f1e3d;font-weight:800;}',
    '.lab-passo-fluxo span{display:block;font-size:11px;color:#8a94a8;font-weight:600;margin-top:1px;}',
    '.lab-passo-fluxo.atual .n{background:#f26522;color:#fff;}',
    '.lab-passo-fluxo.atual b{color:#f26522;}',
    '.lab-passo-fluxo.done .n{background:#1d8a4f;color:#fff;}',
    /* aviso */
    '.lab-alerta{padding:10px 13px;border-radius:9px;font-size:11.5px;font-weight:600;line-height:1.6;margin-bottom:12px;display:flex;gap:8px;align-items:flex-start;}',
    '.lab-alerta.ok{background:#e9f7f0;color:#1d7a47;border:1px solid #b9e6cd;}',
    '.lab-alerta.aviso{background:#fff6e8;color:#8a5a12;border:1px solid #f3dfb8;}',
    '.lab-alerta.info{background:#eef4ff;color:#2a4a8f;border:1px solid #cfdffa;}',
    /* resumo da escolha */
    '.lab-resumo{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:11px;}',
    '.lab-pil{font-size:10.5px;font-weight:800;padding:4px 10px;border-radius:20px;background:#eef1f6;color:#4a566d;text-transform:uppercase;letter-spacing:.3px;}',
    '.lab-pil.hot{background:#fdeee7;color:#c94f16;}',
    /* barra de progresso do prompt */
    '.lab-meta{display:flex;justify-content:space-between;align-items:center;font-size:11px;color:#8a94a8;font-weight:700;margin-top:7px;}',
    /* abas de saída */
    '.lab-tabs{display:flex;gap:6px;margin-bottom:12px;border-bottom:2px solid #e8ecf3;padding-bottom:0;}',
    '.lab-tab{border:none;background:none;font-family:inherit;font-size:12.5px;font-weight:800;color:#8a94a8;padding:9px 14px;cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-2px;transition:.16s;}',
    '.lab-tab:hover{color:#0f1e3d;}',
    '.lab-tab.on{color:#f26522;border-bottom-color:#f26522;}',
    /* galeria de imagens geradas */
    '.lab-gal{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:12px;}',
    '.lab-fig{border:1px solid #e3e8ef;border-radius:11px;overflow:hidden;background:#fff;position:relative;}',
    '.lab-fig img{display:block;width:100%;height:auto;}',
    '.lab-fig .cap{font-size:10.5px;font-weight:800;color:#5a6780;padding:7px 9px;display:flex;justify-content:space-between;align-items:center;gap:4px;}',
    '.lab-fig .cap button{border:none;background:#f26522;color:#fff;font-family:inherit;font-size:10px;font-weight:800;padding:4px 8px;border-radius:6px;cursor:pointer;}',
    '.lab-vazio{border:2px dashed #dde3ec;border-radius:12px;padding:26px 18px;text-align:center;color:#8a94a8;font-size:12px;font-weight:600;line-height:1.7;}',
    /* seletor de peça por slide */
    '.lab-mapa{display:flex;flex-direction:column;gap:6px;margin-bottom:12px;}',
    '.lab-mapa-item{display:flex;align-items:center;gap:9px;padding:7px 10px;border:1px solid #e8ecf3;border-radius:9px;background:#fafbfd;font-size:11.5px;font-weight:700;color:#3d4a63;}',
    '.lab-mapa-item img{width:30px;height:30px;border-radius:6px;object-fit:cover;flex-shrink:0;}',
    '.lab-mapa-item .n{background:#0f1e3d;color:#fff;width:20px;height:20px;border-radius:5px;display:flex;align-items:center;justify-content:center;font-size:10px;flex-shrink:0;}',
    /* responsivo */
    '@media(max-width:640px){',
    '  .lab-grade.g4{grid-template-columns:1fr 1fr;}',
    '  .lab-receitas{grid-template-columns:1fr;}',
    '  .lab-head h2{font-size:15px;}',
    '  .lab-gal{grid-template-columns:1fr 1fr;}',
    '}'
  ].join('\n');
  function injetarCSS() {
    if ($('labCSS')) return;
    var st = document.createElement('style');
    st.id = 'labCSS';
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  /* ============================================================
     RENDER — cada bloco
     ============================================================ */
  function blocoTema() {
    var lista = L.getCatalogo() || [];
    var sugestoes = [
      'A peça que mais sai do estúdio',
      'Por que dá para ver as camadas',
      'O acabamento feito à mão',
      'Presente para quem já tem tudo',
      'O erro de quem imprime pela primeira vez'
    ];
    var h = [];
    h.push('<div class="lab-passo">');
    h.push('<label class="lab-rot" for="labTema"><span class="lab-num">1</span>Qual é o assunto?</label>');
    h.push('<textarea class="lab-tema" id="labTema" placeholder="Escreva com suas palavras. Ex.: &quot;quero falar do mascote urubu, que é o mais pedido&quot;">' +
           L.esc(S.tema) + '</textarea>');
    h.push('<div class="lab-sug">');
    sugestoes.forEach(function (s, i) {
      h.push('<button type="button" class="lab-chip" onclick="LabUI.usarSugestao(' + i + ')">' + L.esc(s) + '</button>');
    });
    h.push('</div>');
    h.push('</div>');
    return h.join('');
  }
  function blocoReceitas() {
    var h = [];
    h.push('<div class="lab-passo">');
    h.push('<div class="lab-rot"><span class="lab-num">2</span>Ou parta de uma receita que já funciona</div>');
    h.push('<div class="lab-receitas">');
    L.RECEITAS.forEach(function (r) {
      var on = S.receita === r.id ? ' on' : '';
      h.push('<button type="button" class="lab-rec' + on + '" onclick="LabUI.usarReceita(\'' + r.id + '\')">');
      h.push('<b>' + r.ico + ' ' + L.esc(r.nome) + '</b>');
      h.push('<span>' + L.esc(r.porque) + '</span>');
      h.push('</button>');
    });
    h.push('</div>');
    h.push('</div>');
    return h.join('');
  }
  function blocoProduto() {
    var lista = L.getCatalogo();
    var h = [];
    h.push('<div class="lab-passo">');
    h.push('<div class="lab-rot"><span class="lab-num">3</span>Peça da loja (opcional)</div>');
    if (!lista) {
      h.push('<div class="lab-alerta info">⏳ Buscando o catálogo da loja…</div>');
      h.push('</div>');
      return h.join('');
    }
    if (lista.parcial) {
      h.push('<div class="lab-alerta aviso">⚠️ A loja não respondeu agora. Usei uma lista curta de peças ' +
             'conhecidas — dá para escolher, mas sem foto.</div>');
    } else {
      h.push('<div class="lab-alerta ok">✅ ' + lista.length + ' peças da loja carregadas, com preço e foto reais.</div>');
    }
    h.push('<input class="lab-busca" id="labBuscaProd" type="text" placeholder="Buscar peça por nome…" oninput="LabUI.filtrarProdutos()">');
    h.push('<div class="lab-prods" id="labProds">');
    h.push(renderListaProdutos(lista));
    h.push('</div>');
    h.push('</div>');
    return h.join('');
  }
  function renderListaProdutos(lista) {
    var h = [];
    var busca = ($('labBuscaProd') && $('labBuscaProd').value || '').toLowerCase();
    function selecionada(p) {
      if (!p) return S.produtos.length === 0;
      for (var k = 0; k < S.produtos.length; k++) {
        if (S.produtos[k].nome === p.nome) return true;
      }
      return false;
    }
    /* opção de nenhuma peça */
    h.push('<button type="button" class="lab-prod' + (selecionada(null) ? ' on' : '') +
           '" onclick="LabUI.limparProdutos()">');
    h.push('<div class="sem">○</div>');
    h.push('<div class="inf"><span class="nm">Sem peça específica</span>' +
           '<span class="mt">O texto fala do tema, não de um produto</span></div>');
    h.push('</button>');
    for (var i = 0; i < lista.length; i++) {
      var p = lista[i];
      if (busca && p.nome.toLowerCase().indexOf(busca) === -1) continue;
      var on = selecionada(p);
      var preco = p.precoPromo || p.preco;
      h.push('<button type="button" class="lab-prod' + (on ? ' on' : '') + '" onclick="LabUI.alternarProduto(' + i + ')">');
      if (p.imagem) {
        h.push('<img src="' + L.esc(p.imagem) + '" alt="" onerror="this.style.display=\'none\'">');
      } else {
        h.push('<div class="sem">🧊</div>');
      }
      h.push('<div class="inf">');
      h.push('<span class="nm">' + (on ? '✓ ' : '') + L.esc(p.nome) + '</span>');
      h.push('<span class="mt">' + L.esc(p.categoria) +
             (p.estoque > 0 ? ' · ' + p.estoque + ' em estoque' : ' · esgotado') + '</span>');
      h.push('</div>');
      h.push('<span class="pr">' + L.brl(preco) + '</span>');
      h.push('</button>');
    }
    return h.join('');
  }
  function blocoAngulo() {
    var h = [];
    h.push('<div class="lab-passo">');
    h.push('<div class="lab-rot"><span class="lab-num">4</span>Por qual ângulo olhar</div>');
    h.push('<div class="lab-grade g4">');
    Object.keys(L.ANGULOS).forEach(function (k) {
      var a = L.ANGULOS[k];
      h.push('<button type="button" class="lab-op' + (S.angulo === k ? ' on' : '') +
             '" onclick="LabUI.mudar(\'angulo\',\'' + k + '\')">');
      h.push('<b>' + a.ico + ' ' + L.esc(a.rot) + '</b>');
      h.push('<span>' + L.esc(a.linha) + '</span>');
      h.push('</button>');
    });
    h.push('</div>');
    h.push('</div>');
    return h.join('');
  }
  /* ============================================================
     COLAR O TEXTO DA IA — o passo que liga 1 e 2
     ============================================================ */
  function blocoColaTexto(ctx) {
    var h = [];
    var plano = L.gerarMapaSlides(ctx);
    var linhas = String(S.textosSlides || '').split('\n').filter(function (x) { return x.trim(); });
    h.push('<div class="lab-passo" style="margin-top:16px;">');
    h.push('<div class="lab-rot"><span class="lab-num">✎</span>Cole aqui o texto que a IA devolveu</div>');
    h.push('<div class="lab-alerta ok" style="margin-bottom:9px;">✅ <div>' +
           'Cole <b>tudo</b>, do jeito que veio. O painel lê uma linha por slide e ' +
           'não precisa entender o resto.</div></div>');
    h.push('<textarea class="lab-tema" id="labCola" style="min-height:120px;font-family:ui-monospace,Menlo,monospace;font-size:11.5px;" ' +
           'placeholder="SLIDE 1 | GANCHO: Essa saiu da mesa hoje&#10;SLIDE 2 | CONTEXTO: 14 horas de impressão&#10;..." ' +
           'oninput="LabUI.colarTexto(this.value)">' + L.esc(S.textosSlides) + '</textarea>');
    /* eco: o que o leitor entendeu, slide por slide (ao vivo) */
    var lido = L.interpretarResposta(S.textosSlides);
    var reconhecidos = lido.slides || [];
    h.push('<div class="lab-mapa" id="labEcoSlides" style="margin-top:10px;">');
    if (reconhecidos.length) {
      reconhecidos.forEach(function (sl, i) {
        h.push('<div class="lab-mapa-item"><span class="n">' + (i + 1) + '</span>');
        h.push('<span>' + L.esc(sl.frase || '(sem frase)') +
               (sl.cta ? ' <b style="color:#f26522;">[' + L.esc(sl.cta) + ']</b>' : '') +
               '</span></div>');
      });
    } else {
      h.push('<div class="lab-mapa-item" style="border-style:dashed;">' +
             '<span class="n">?</span><span style="color:#b9c1ce;">' +
             'Cole o texto e ele aparece aqui, slide por slide.</span></div>');
    }
    h.push('</div>');
    if (reconhecidos.length) {
      h.push('<div class="lab-alerta ok" style="margin-top:9px;">✅ <div>' +
             '<b>' + reconhecidos.length + ' ' +
             (reconhecidos.length === 1 ? 'slide reconhecido' : 'slides reconhecidos') + '.</b> ' +
             'O texto entre colchetes laranja é o botão de cada um. ' +
             'Isso é o que vai ser escrito dentro da imagem.' +
             '</div></div>');
    }
    h.push('</div>');
    return h.join('');
  }
  /* ============================================================
     OBJETIVO — o que a postagem tem que conseguir
     ============================================================ */
  function blocoObjetivo() {
    var h = [];
    h.push('<div class="lab-passo">');
    h.push('<div class="lab-rot"><span class="lab-num">✦</span>O que quer transmitir?</div>');
    h.push('<div style="font-size:11.5px;color:#8a94a8;font-weight:600;margin:-3px 0 9px;">' +
           'Ângulo é <b>como</b> mostrar. Objetivo é <b>o que tem que acontecer</b>. ' +
           'Escolha a meta e o texto muda de verdade.</div>');
    h.push('<div class="lab-grade g4">');
    (L.ORDEM_OBJETIVOS || Object.keys(L.OBJETIVOS)).forEach(function (k) {
      var o = L.OBJETIVOS[k];
      h.push('<button type="button" class="lab-op' + (S.objetivo === k ? ' on' : '') +
             '" onclick="LabUI.mudar(\'objetivo\',\'' + k + '\')">');
      h.push('<b>' + o.ico + ' ' + L.esc(o.rot) + '</b>');
      h.push('<span>' + L.esc(o.linha) + '</span>');
      h.push('</button>');
    });
    /* card extra: escolher uma data e virar tema */
    h.push('<button type="button" class="lab-op lab-op-data' + (S.mostrarDatas ? ' on' : '') +
           '" onclick="LabUI.alternarDatas()">');
    h.push('<b>📅 Datas comemorativas</b>');
    h.push('<span>Escolher uma data e usar como tema da postagem.</span>');
    h.push('</button>');
    h.push('</div>');
    /* painel de datas, aberto só quando pedido */
    if (S.mostrarDatas) {
      var datas = L.datasDoAno(new Date().getFullYear());
      h.push('<div class="lab-datas">');
      h.push('<div class="lab-datas-t">Clique numa data para usar como tema' +
             '<button type="button" onclick="LabUI.alternarDatas()" ' +
             'style="float:right;border:none;background:none;cursor:pointer;color:#8a94a8;font-weight:800;">fechar ✕</button></div>');
      datas.forEach(function (dt, i) {
        var cls = 'lab-data' + (dt.dias >= 0 && dt.dias <= 45 ? ' perto' : '') +
                  (dt.passou ? ' passou' : '');
        var nomeJs = String(dt.nome).replace(/'/g, '&#39;');
        h.push('<button type="button" class="' + cls + '" data-dt="' + nomeJs + '" data-obj="' + dt.objetivo + '">');
        h.push('<span class="ic">' + dt.ico + '</span>');
        h.push('<span class="nm">' + L.esc(dt.nome) + '</span>');
        h.push('<span class="qt">' + (dt.passou
          ? 'já passou'
          : (dt.dias === 0 ? 'hoje' : 'em ' + dt.dias + ' dia' + (dt.dias === 1 ? '' : 's'))) + '</span>');
        h.push('<span class="dt">' + L.esc(dt.quando) + '</span>');
        h.push('</button>');
      });
      h.push('</div>');
    }
    if (S.objetivo && L.OBJETIVOS[S.objetivo]) {
      var o = L.OBJETIVOS[S.objetivo];
      h.push('<div class="lab-alerta info" style="margin-top:10px;">🎯 <div>' +
             '<b>Meta:</b> ' + L.esc(o.meta) + '<br>' +
             '<b>Evite:</b> ' + L.esc(o.evita) + '</div></div>');
      var cf = L.conflitoObjetivo ? L.conflitoObjetivo(S.objetivo, S.cta) : null;
      if (cf) {
        h.push('<div class="lab-alerta aviso">⚠️ <div><b>Objetivo e destino não combinam.</b><br>' +
               L.esc(cf) + '</div></div>');
      }
    }
    h.push('</div>');
    return h.join('');
  }
  function blocoFormato() {
    var h = [];
    h.push('<div class="lab-passo">');
    h.push('<div class="lab-rot"><span class="lab-num">5</span>Onde vai publicar e quantas</div>');
    h.push('<div class="lab-grade g4">');
    Object.keys(L.FORMATOS).forEach(function (k) {
      var f = L.FORMATOS[k];
      h.push('<button type="button" class="lab-op' + (S.formato === k ? ' on' : '') +
             '" onclick="LabUI.mudar(\'formato\',\'' + k + '\')">');
      h.push('<b>' + f.ico + ' ' + L.esc(f.rot) + '</b>');
      h.push('<span>' + L.esc(f.linha) + '</span>');
      h.push('</button>');
    });
    h.push('</div>');
    /* quantidade — vale para o prompt de texto E para as imagens */
    var max = L.FORMATOS[S.formato] ? L.FORMATOS[S.formato].slides : 7;
    var atual = S.slides || max;
    h.push('<span class="lab-rotulo" style="margin-top:12px;display:block;">Quantas imagens</span>');
    h.push('<div class="lab-sug" style="margin-bottom:0;">');
    for (var q = 1; q <= max; q++) {
      h.push('<button type="button" class="lab-chip' + (atual === q ? ' on' : '') +
             '"' + (atual === q ? ' data-on="1"' : '') + ' onclick="LabUI.mudarQtd(' + q + ')">' + q + '</button>');
    }
    h.push('</div>');
    h.push('<div class="lab-alerta info" style="margin-top:9px;">' +
           'A quantidade vale para o texto <b>e</b> para as imagens. ' +
           'O prompt vai pedir ' + atual + ' ' + (atual === 1 ? 'slide' : 'slides') + '.</div>');
    h.push('</div>');
    return h.join('');
  }
  function blocoCta() {
    var h = [];
    h.push('<div class="lab-passo">');
    h.push('<div class="lab-rot"><span class="lab-num">6</span>Para onde o clique vai</div>');
    h.push('<div class="lab-grade g4">');
    Object.keys(L.CTAS).forEach(function (k) {
      var c = L.CTAS[k];
      h.push('<button type="button" class="lab-op' + (S.cta === k ? ' on' : '') +
             '" onclick="LabUI.mudar(\'cta\',\'' + k + '\')">');
      h.push('<b>' + c.ico + ' ' + L.esc(c.rot) + '</b>');
      h.push('<span>' + L.esc(c.verbo) + '</span>');
      h.push('</button>');
    });
    h.push('</div>');
    /* frases prontas do destino escolhido */
    var ct = L.CTAS[S.cta];
    if (ct && ct.frases && ct.frases.length) {
      h.push('<div class="lab-rot" style="margin-top:12px;margin-bottom:6px;font-size:10.5px;">' +
             'Frases que funcionam com este destino</div>');
      h.push('<div class="lab-sug">');
      ct.frases.forEach(function (f, i) {
        h.push('<button type="button" class="lab-chip" title="Copiar" ' +
               'onclick="LabUI.copiarFrase(\'' + L.esc(f).replace(/'/g, "") + '\')">' + L.esc(f) + '</button>');
      });
      h.push('</div>');
      h.push('<div style="font-size:10.5px;color:#8a94a8;font-weight:600;margin-top:5px;">' +
             'Clique para copiar e usar como gancho ou na legenda.</div>');
    }
    h.push('</div>');
    return h.join('');
  }
  function blocoGanchos() {
    var ctx = L.montarContexto(S);
    var lista = S.ganchos.length ? S.ganchos : L.gerarGanchos(ctx, 3);
    var h = [];
    h.push('<div class="lab-passo">');
    h.push('<div class="lab-rot"><span class="lab-num">7</span>Primeira linha');
    h.push('<span style="margin-left:auto;font-weight:700;text-transform:none;letter-spacing:0;font-size:11px;color:#8a94a8;">opcional</span></div>');
    h.push('<div class="lab-ganhos">');
    lista.forEach(function (g, i) {
      var on = S.gancho === g.texto ? ' on' : '';
      h.push('<button type="button" class="lab-ganho' + on + '" onclick="LabUI.escolherGancho(' + i + ')">');
      h.push('<span class="pt">' + (S.gancho === g.texto ? '✓' : '○') + '</span>');
      h.push('<span>' + L.esc(g.texto) + '</span>');
      h.push('</button>');
    });
    h.push('</div>');
    h.push('<div class="lab-sug" style="margin-top:9px;">');
    h.push('<button type="button" class="lab-chip" onclick="LabUI.trocarGanchos()">🔄 Outras opções</button>');
    if (S.gancho) {
      h.push('<button type="button" class="lab-chip" onclick="LabUI.escolherGancho(-1)">✕ Deixar a IA decidir</button>');
    }
    h.push('</div>');
    h.push('</div>');
    return h.join('');
  }
  function blocoObservacao() {
    var h = [];
    h.push('<div class="lab-passo">');
    h.push('<div class="lab-rot"><span class="lab-num">8</span>Alguma instrução sua?');
    h.push('<span style="margin-left:auto;font-weight:700;text-transform:none;letter-spacing:0;font-size:11px;color:#8a94a8;">opcional</span></div>');
    h.push('<textarea class="lab-tema" id="labObs" style="min-height:44px;" ' +
           'placeholder="Ex.: &quot;falar do PLA, do bico de 0,4 mm e do tempo de 14 horas&quot;">' +
           L.esc(S.observacao) + '</textarea>');
    h.push('</div>');
    return h.join('');
  }
  function blocoAjustes() {
    var h = [];
    h.push('<div class="lab-passo">');
    h.push('<div class="lab-rot">Afinar o texto');
    h.push('<span style="margin-left:auto;font-weight:700;text-transform:none;letter-spacing:0;font-size:11px;color:#8a94a8;">opcional</span></div>');
    h.push('<div class="lab-ajustes">');
    Object.keys(L.AJUSTES).forEach(function (k) {
      var a = L.AJUSTES[k];
      var on = S.ajustes.indexOf(k) !== -1 ? ' on' : '';
      h.push('<button type="button" class="lab-aj' + on + '" onclick="LabUI.toggleAjuste(\'' + k + '\')">' +
             a.ico + ' ' + L.esc(a.rot) + '</button>');
    });
    h.push('</div>');
    h.push('</div>');
    return h.join('');
  }
  function blocoSaida() {
    var ctx = L.montarContexto(S);
    var h = [];
    h.push('<div class="lab-passo">');
    h.push('<div class="lab-rot"><span class="lab-num">9</span>Resultado</div>');
    /* resumo do que foi escolhido */
    h.push('<div class="lab-resumo">');
    h.push('<span class="lab-pil hot">' + L.esc(ctx.angulo) + '</span>');
    h.push('<span class="lab-pil">' + L.esc(ctx.formato) + '</span>');
    h.push('<span class="lab-pil">' + L.esc(ctx.cta) + '</span>');
    if (ctx.produtos && ctx.produtos.length === 1) {
      h.push('<span class="lab-pil hot">' + L.esc(ctx.produtos[0].nome) + '</span>');
    } else if (ctx.produtos && ctx.produtos.length > 1) {
      h.push('<span class="lab-pil hot">' + ctx.produtos.length + ' peças</span>');
    }
    if (ctx.vezesUsado) h.push('<span class="lab-pil">já usado ' + ctx.vezesUsado + 'x</span>');
    h.push('</div>');
    if (ctx.vezesUsado > 0) {
      h.push('<div class="lab-alerta aviso">⚠️ Você já falou deste tema ' + ctx.vezesUsado +
             ' vez' + (ctx.vezesUsado === 1 ? '' : 'es') + '. O prompt já pede um enfoque diferente.</div>');
    }
    /* abas */
    h.push('<div class="lab-tabs">');
    h.push('<button type="button" class="lab-tab' + (S.aba !== 'img' ? ' on' : '') +
           '" onclick="LabUI.mudarAba(\'copy\')">📝 1. Prompt para a IA</button>');
    h.push('<button type="button" class="lab-tab' + (S.aba === 'img' ? ' on' : '') +
           '" onclick="LabUI.mudarAba(\'img\')">🖼️ 2. Imagens</button>');
    h.push('</div>');
    /* ---- aba 1: prompt ---- */
    h.push('<div id="labAbaCopy" style="' + (S.aba === 'img' ? 'display:none' : '') + '">');
    h.push('<textarea class="lab-prompt" id="labPrompt" readonly>' + L.esc(S.prompt) + '</textarea>');
    h.push('<div class="lab-meta">');
    h.push('<span id="labMeta">' + S.prompt.length + ' caracteres · pronto para colar</span>');
    h.push('<span>' + L.esc(ctx.formatoAspect) + '</span>');
    h.push('</div>');
    h.push('<div class="lab-acoes">');
    h.push('<button type="button" class="lab-btn ok" onclick="LabUI.copiar()">📋 Copiar prompt</button>');
    h.push('<button type="button" class="lab-btn prim" onclick="LabUI.abrirIA()">✨ Copiar e abrir o Gemini</button>');
    h.push('<button type="button" class="lab-btn" onclick="LabUI.baixar()">⬇️ Baixar .txt</button>');
    h.push('<button type="button" class="lab-btn" onclick="LabUI.marcarUsado()">✅ Marcar como publicado</button>');
    h.push('</div>');
    /* o fluxo certo, em ordem — é a dúvida nº 1 do Igor */
    h.push('<div class="lab-fluxo">');
    h.push('<div class="lab-fluxo-t">A ORDEM CERTA</div>');
    h.push('<div class="lab-passo-fluxo' + (S.textosSlides ? ' done' : ' atual') + '">' +
           '<span class="n">1</span><div><b>Cole este prompt no Gemini</b>' +
           '<span>Você recebe o texto de cada slide pronto.</span></div></div>');
    h.push('<div class="lab-passo-fluxo' + (S.textosSlides ? ' atual' : '') + '">' +
           '<span class="n">2</span><div><b>Cole o texto aqui embaixo</b>' +
           '<span>Assim o painel sabe o que vai em cada imagem.</span></div></div>');
    h.push('<div class="lab-passo-fluxo">' +
           '<span class="n">3</span><div><b>Vá na aba 2. Imagens</b>' +
           '<span>Lá o pedido de imagem já sai com esse texto.</span></div></div>');
    h.push('</div>');
    h.push('</div>');
    /* ---- aba 2: imagens ---- */
    h.push('<div id="labAbaImg" style="' + (S.aba === 'img' ? '' : 'display:none') + '">');
    h.push(blocoImagens(ctx));
    h.push('</div>');
    /* o campo de colar texto vale para as DUAS abas: sem ele a aba
       de imagem não tem o texto dos slides e não gera nada */
    h.push(blocoColaTexto(ctx));
    h.push('</div>');
    return h.join('');
  }
  /* ============================================================
     ABA DE IMAGENS
     ============================================================ */
  function blocoImagens(ctx) {
    var h = [];
    var temPeça = ctx.produtos && ctx.produtos.length > 0;
    var maxSlides = L.FORMATOS[S.formato] ? L.FORMATOS[S.formato].slides : 7;
    var atual = ctx.formatoSlides || maxSlides;
    /* pedido de cena para a IA — montado uma vez, usado nos botões */
    var pedido = '';
    if (global.BFCena) {
      try { pedido = global.BFCena.montarPedido(ctx, atual); } catch (e) { pedido = ''; }
    }
    /* ---- CAMINHO PRINCIPAL: CENA POR IA ---- */
    h.push('<div style="background:#0f1e3d;border-radius:13px;padding:16px 17px;margin-bottom:16px;">');
    h.push('<div style="font-size:13.5px;font-weight:800;color:#fff;margin-bottom:6px;">🎬 Peça em cena, criada pela IA</div>');
    h.push('<div style="font-size:11.5px;color:#a9bad6;line-height:1.7;">' +
           'A peça saindo da impressora, na mão, na estante. ' +
           'Quem faz isso é o <b style="color:#fff;">Gemini</b>, que você já assina.<br>' +
           'Este painel só prepara: o pedido escrito e a foto da peça para você anexar.' +
           '</div>');
    if (!temPeça) {
      h.push('<div style="margin-top:10px;background:rgba(242,101,34,.15);border-radius:8px;padding:9px 11px;' +
             'font-size:11px;color:#ffd9c4;font-weight:700;line-height:1.7;">' +
             '💡 Sem peça escolhida no passo 3, o pedido sai <b>genérico</b> — sem nome, ' +
             'medida nem preço. Funciona, mas fica melhor escolhendo a peça.' +
             '</div>');
    }
    h.push('<div class="lab-acoes" style="margin-top:11px;">');
    h.push('<button type="button" class="lab-btn prim" onclick="LabUI.abrirGemini()">✨ Copiar pedido e abrir o Gemini</button>');
    h.push('<button type="button" class="lab-btn" onclick="LabUI.copiarPedidoCena()" style="background:#fff;">📋 Copiar só o pedido</button>');
    h.push('<button type="button" class="lab-btn" onclick="LabUI.baixarFotoPeca()" style="background:#fff;">⬇️ Baixar a foto da peça</button>');
    h.push('</div>');
    /* passo a passo, sempre visível — o Gemini abre em branco,
       então a pessoa precisa saber o que fazer lá */
    h.push('<div style="background:rgba(255,255,255,.07);border-radius:9px;padding:11px 13px;margin-top:11px;">');
    h.push('<div style="font-size:10.5px;font-weight:800;color:#f26522;letter-spacing:.5px;margin-bottom:6px;">COMO USAR — A ORDEM IMPORTA</div>');
    h.push('<div style="font-size:11.5px;color:#dbe4f2;line-height:1.9;font-weight:600;">' +
           '1. Clique no botão acima (o pedido é copiado)<br>' +
           '2. No Gemini, clique em <b>+</b> e anexe a foto da peça<br>' +
           '3. <b>Cole o pedido na MESMA mensagem</b>, junto da foto<br>' +
           '4. Envie' +
           '</div>');
    h.push('<div style="background:rgba(242,101,34,.16);border-radius:8px;padding:9px 11px;margin-top:9px;font-size:11px;color:#ffd9c4;font-weight:700;line-height:1.7;">' +
           '⚠️ Se você colar o pedido <b>antes</b> de anexar a foto, ele vai sozinho ' +
           'e a IA responde só com texto. Ou se colar o pedido <b>depois</b> de enviar, ' +
           'fica uma mensagem separada e ela gera a imagem sem o texto. ' +
           'Foto + pedido têm que ir <b>juntos</b>.' +
           '</div>');
    h.push('</div>');
    h.push('<div style="font-size:11px;color:#8fa4c4;font-weight:700;margin-top:9px;">' +
           pedido.length + ' caracteres · ' + atual + ' cena(s) · Gemini</div>');
    h.push('<details style="margin-top:9px;">' +
           '<summary style="cursor:pointer;font-size:11.5px;font-weight:800;color:#a9bad6;">Ver o pedido</summary>' +
           '<textarea class="lab-prompt" id="labPedidoCena" style="min-height:200px;margin-top:9px;font-size:11px;" readonly>' +
           L.esc(pedido) + '</textarea></details>');
    h.push('</div>');
    /* ---- CAMINHO À PROVA DE FALHA: trazer a cena e aplicar o texto ---- */
    h.push('<div style="background:#132a4f;border-radius:13px;padding:16px 17px;margin-bottom:16px;">');
    h.push('<div style="font-size:13.5px;font-weight:800;color:#fff;margin-bottom:6px;">🖼️ A cena veio sem texto? Aplique aqui</div>');
    h.push('<div style="font-size:11.5px;color:#a9bad6;line-height:1.7;">' +
           'Se o Gemini devolveu a imagem <b style="color:#fff;">sem nenhum texto</b>, ' +
           'não precisa pedir de novo: traga a imagem aqui e o painel escreve ' +
           'o título, o apoio e o botão, com a marca no rodapé. Sempre igual.' +
           '</div>');
    /* onde o texto entra */
    h.push('<div style="margin-top:12px;font-size:10.5px;font-weight:800;color:#8fa4c4;letter-spacing:.5px;">ONDE O TEXTO ENTRA</div>');
    h.push('<div class="lab-sug" style="margin-top:6px;">');
    h.push('<button type="button" class="lab-chip' + (S.posicaoTexto === 'baixo' ? ' on' : '') +
           '" onclick="LabUI.mudarPosicao(\'baixo\')">Embaixo, sobre o rodapé</button>');
    h.push('<button type="button" class="lab-chip' + (S.posicaoTexto === 'alto' ? ' on' : '') +
           '" onclick="LabUI.mudarPosicao(\'alto\')">Em cima</button>');
    h.push('</div>');
    h.push('<div style="font-size:10.5px;color:#8fa4c4;font-weight:600;margin-top:5px;line-height:1.6;">' +
           'Se a cena tem o assunto embaixo, escolha <b>Em cima</b> para o texto não cobrir a peça.</div>');
    h.push('<div class="lab-acoes" style="margin-top:12px;">');
    h.push('<label class="lab-btn prim" style="cursor:pointer;">' +
           '📤 Escolher a imagem que o Gemini devolveu' +
           '<input type="file" accept="image/*" multiple style="display:none;" ' +
           'onchange="LabUI.receberCenas(this.files)"></label>');
    if (S.cenasIA.length) {
      h.push('<button type="button" class="lab-btn ok" onclick="LabUI.aplicarNasCenas()">✍️ Escrever o texto nas imagens</button>');
      h.push('<button type="button" class="lab-btn" onclick="LabUI.aplicarSoMarca()" style="background:#fff;">🏷️ Só a marca no rodapé</button>');
      h.push('<button type="button" class="lab-btn" onclick="LabUI.limparCenas()" style="background:#fff;">🗑️ Limpar</button>');
    }
    h.push('</div>');
    if (S.cenasIA.length) {
      h.push('<div class="lab-gal" style="margin-top:11px;">');
      S.cenasIA.forEach(function (u, i) {
        h.push('<div class="lab-fig"><img src="' + u + '" alt="">' +
               '<div class="cap"><span>Cena ' + (i + 1) + '</span>' +
               '<span style="color:#8fa4c4;">recebida</span></div></div>');
      });
      h.push('</div>');
    }
    /* o que já foi montado com o texto */
    if (S.imagens.length) {
      h.push('<div style="font-size:11px;color:#8fa4c4;font-weight:800;margin-top:12px;">' +
             '✅ ' + S.imagens.length + ' arte(s) pronta(s) — veja na galeria abaixo</div>');
    }
    h.push('</div>');
    /* ---- CAMINHO SECUNDÁRIO: MOLDURA LOCAL (precisa de peça) ---- */
    if (!temPeça) {
      h.push('<div class="lab-vazio" style="margin-top:4px;">🖼️<br><br>' +
             'A <b>moldura local</b> (foto + marca, sem IA) precisa de uma peça ' +
             'escolhida no <b>passo 3</b> — é dela que sai a foto.<br><br>' +
             'O caminho de cima, com o <b>Gemini</b>, funciona sem peça.' +
             '</div>');
    } else {
    h.push('<details>');
    h.push('<summary style="cursor:pointer;font-size:11.5px;font-weight:800;color:#5a6780;padding:6px 0;">' +
           'Ou gerar aqui mesmo, com a foto e a moldura da marca (sem IA)</summary>');
    h.push('<div style="padding-top:10px;">');
    /* mapa: qual peça em cada slide */
    var mapa = L.gerarMapaSlides(ctx);
    if (mapa.length > 1) {
      h.push('<div class="lab-mapa">');
      mapa.forEach(function (m) {
        h.push('<div class="lab-mapa-item">');
        h.push('<span class="n">' + m.numero + '</span>');
        if (m.foto) h.push('<img src="' + L.esc(m.foto) + '" alt="">');
        h.push('<span>' + L.esc(m.rotulo || 'sem peça') +
               (m.recorte ? ' · <span style="color:#f26522;">' + L.esc(m.recorte.rotulo) + '</span>' : '') +
               '</span>');
        h.push('</div>');
      });
      h.push('</div>');
    }
    /* seletor de quantidade */
    var maxSlides = L.FORMATOS[S.formato] ? L.FORMATOS[S.formato].slides : 7;
    var atual = ctx.formatoSlides || maxSlides;
    /* pedido de cena para a IA — montado uma vez, usado nos botões */
    var pedido = '';
    if (global.BFCena) {
      try { pedido = global.BFCena.montarPedido(ctx, atual); } catch (e) { pedido = ''; }
    }
    h.push('<div class="lab-acoes">');
    h.push('<button type="button" class="lab-btn prim" onclick="LabUI.gerarImagens()">' +
           (S.carregandoImg ? '⏳ Gerando…' : '🖼️ Gerar imagens com a foto') + '</button>');
    if (S.imagens.length) {
      h.push('<button type="button" class="lab-btn ok" onclick="LabUI.baixarTodas()">⬇️ Baixar todas</button>');
      h.push('<button type="button" class="lab-btn" onclick="LabUI.limparImagens()">🗑️ Limpar</button>');
    }
    h.push('</div>');
    h.push('</div>');
    h.push('</details>');
    }  /* fim do else (tem peça) */
    /* galeria */
    if (S.imagens.length) {
      h.push('<div class="lab-gal">');
      S.imagens.forEach(function (im, i) {
        h.push('<div class="lab-fig">');
        h.push('<img src="' + im.url + '" alt="slide ' + (i + 1) + '">');
        h.push('<div class="cap"><span>Slide ' + (i + 1) + '</span>' +
               '<button type="button" onclick="LabUI.baixarUma(' + i + ')">Baixar</button></div>');
        h.push('</div>');
      });
      h.push('</div>');
    } else {
      h.push('<div class="lab-vazio" style="margin-top:12px;">' +
             'As imagens aparecem aqui depois de gerar.<br>' +
             'Formato: <b>' + L.esc(ctx.formatoAspect) + '</b>, com a marca no rodapé.</div>');
    }
    return h.join('');
  }
  /* ============================================================
     RENDER — painel completo
     ============================================================ */
  function render() {
    var area = $('bfPautaArea');
    if (!area) return;
    var h = [];
    h.push('<div class="lab-wrap" id="labWrap">');
    h.push('<div class="lab-head">');
    h.push('<h2>🧪 Laboratório de conteúdo</h2>');
    h.push('<p>Escreva o assunto, escolha o ângulo e o formato. O painel monta um prompt ' +
           'completo — texto e imagem juntos — pronto para colar numa IA.</p>');
    h.push('</div>');
    h.push(blocoTema());
    h.push(blocoReceitas());
    h.push(blocoProduto());
    h.push(blocoAngulo());
    h.push(blocoObjetivo());
    h.push(blocoFormato());
    h.push(blocoCta());
    h.push(blocoGanchos());
    h.push(blocoObservacao());
    h.push(blocoAjustes());
    h.push(blocoSaida());
    h.push('<div class="lab-acoes" style="margin-top:4px;">');
    h.push('<button type="button" class="lab-btn" onclick="LabUI.fechar()">Fechar painel</button>');
    h.push('</div>');
    h.push('</div>');
    area.innerHTML = h.join('');
    /* cards de data: clique delegado (evita aspas no onclick) */
    var datasBtns = area.querySelectorAll('[data-dt]');
    for (var db = 0; db < datasBtns.length; db++) {
      datasBtns[db].addEventListener('click', function () {
        var n = this.getAttribute('data-dt');
        var o = this.getAttribute('data-obj');
        S.tema = n;
        if (o && L.OBJETIVOS[o]) S.objetivo = o;
        S.mostrarDatas = false;
        redesenhar();
        toast('📅 Tema definido: ' + n);
      });
    }
    ligarCampos();
    S.aberto = true;
  }
  /* ============================================================
     LIGAÇÕES
     ============================================================ */
  function ligarCampos() {
    var tema = $('labTema');
    if (tema) {
      tema.addEventListener('input', function () {
        S.tema = tema.value;
        S.receita = '';
        atualizarPrompt();
      });
    }
    var obs = $('labObs');
    if (obs) {
      obs.addEventListener('input', function () {
        S.observacao = obs.value;
        atualizarPrompt();
      });
    }
  }
  /* atualiza só o prompt, sem redesenhar a tela toda
     (redesenhar a cada tecla perderia o foco do campo) */
  function atualizarPrompt() {
    var ctx = L.montarContexto(S);
    S.prompt = L.gerarPrompt(ctx);
    var area = $('labPrompt');
    if (area) area.value = S.prompt;
    var meta = $('labMeta');
    if (meta) meta.textContent = S.prompt.length + ' caracteres · pronto para colar';
  }
  /* redesenha a tela inteira — usado quando muda uma escolha */
  function redesenhar() {
    var temaValor = S.tema;
    var obsValor = S.observacao;
    /* guarda também o texto dos slides: sem isso ele se perdia
       a cada mudança de ângulo/formato e o gerador caía no tema */
    var campoTexto = $('labTextos');
    if (campoTexto) S.textosSlides = campoTexto.value;
    render();
    var t = $('labTema'); if (t) t.value = temaValor;
    var o = $('labObs'); if (o) o.value = obsValor;
    atualizarPrompt();
    var saida = $('labPrompt');
    /* não roubar o foco de quem está digitando */
    var ativo = document.activeElement;
    var digitando = ativo && (ativo.tagName === 'TEXTAREA' || ativo.tagName === 'INPUT');
    if (saida && !digitando) {
      try { saida.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
    }
  }
  /* ============================================================
     AÇÕES
     ============================================================ */
  var SUGESTOES = [
    'A peça que mais sai do estúdio',
    'Por que dá para ver as camadas',
    'O acabamento feito à mão',
    'Presente para quem já tem tudo',
    'O erro de quem imprime pela primeira vez'
  ];
  var API = {
    abrir: function () {
      var area = $('bfPautaArea');
      if (!area) { console.warn('LabUI: área do painel não existe.'); return; }
      /* fecha se já estiver aberto */
      if (S.aberto && area.innerHTML.indexOf('lab-wrap') !== -1) {
        area.innerHTML = '';
        S.aberto = false;
        return;
      }
      render();
      if (!L.getCatalogo()) {
        L.carregarCatalogo().then(function () {
          S.catalogo = L.getCatalogo();
          if (S.aberto) redesenhar();
        });
      }
      atualizarPrompt();
    },
    fechar: function () {
      var area = $('bfPautaArea');
      if (area) area.innerHTML = '';
      S.aberto = false;
    },
    usarSugestao: function (i) {
      S.tema = SUGESTOES[i] || '';
      S.receita = '';
      redesenhar();
    },
    usarReceita: function (id) {
      var r = null;
      for (var i = 0; i < L.RECEITAS.length; i++) {
        if (L.RECEITAS[i].id === id) { r = L.RECEITAS[i]; break; }
      }
      if (!r) return;
      S.receita = id;
      S.tema = r.tema;
      S.angulo = r.angulo;
      S.formato = r.formato;
      S.cta = r.cta;
      S.produto = r.produto ? L.buscarProduto(r.produto) : null;
      S.gancho = '';
      S.ganchos = [];
      redesenhar();
    },
    escolherProduto: function (i) {
      var lista = L.getCatalogo() || [];
      if (i === null || i === undefined || i < 0) {
        S.produtos = [];
        S.produto = null;
      } else {
        var p = lista[i] || null;
        S.produtos = p ? [p] : [];
        S.produto = p;
        if (p && !S.tema) S.tema = 'A peça ' + p.nome;
      }
      redesenhar();
    },
    /* liga/desliga uma peça na seleção (multi) */
    alternarProduto: function (i) {
      var lista = L.getCatalogo() || [];
      var p = lista[i];
      if (!p) return;
      var achei = -1;
      for (var k = 0; k < S.produtos.length; k++) {
        if (S.produtos[k].nome === p.nome) { achei = k; break; }
      }
      if (achei === -1) S.produtos.push(p);
      else S.produtos.splice(achei, 1);
      S.produto = S.produtos.length ? S.produtos[0] : null;
      if (S.produtos.length === 1 && !S.tema) S.tema = 'A peça ' + S.produtos[0].nome;
      redesenhar();
    },
    limparProdutos: function () {
      S.produtos = [];
      S.produto = null;
      redesenhar();
    },
    filtrarProdutos: function () {
      var box = $('labProds');
      var lista = L.getCatalogo();
      if (!box || !lista) return;
      box.innerHTML = renderListaProdutos(lista);
    },
    mudar: function (campo, valor) {
      if (campo === 'angulo') { S.angulo = valor; S.ganchos = []; S.gancho = ''; }
      if (campo === 'formato') { S.formato = valor; }
      if (campo === 'cta') { S.cta = valor; }
      if (campo === 'objetivo') { S.objetivo = valor; }
      redesenhar();
    },
    escolherGancho: function (i) {
      if (i < 0) { S.gancho = ''; }
      else {
        var g = S.ganchos[i];
        S.gancho = (S.gancho === g.texto) ? '' : g.texto;
      }
      redesenhar();
    },
    trocarGanchos: function () {
      var ctx = L.montarContexto(S);
      /* gira a lista: descarta a atual e pega novas */
      var atuais = S.ganchos.map(function (g) { return g.texto; });
      var todas = L.gerarGanchos(ctx, 12).filter(function (g) {
        return atuais.indexOf(g.texto) === -1;
      });
      S.ganchos = todas.length ? todas.slice(0, 3) : L.gerarGanchos(ctx, 3);
      S.gancho = '';
      redesenhar();
    },
    toggleAjuste: function (k) {
      var i = S.ajustes.indexOf(k);
      if (i === -1) S.ajustes.push(k);
      else S.ajustes.splice(i, 1);
      redesenhar();
    },
    alternarDatas: function () {
      S.mostrarDatas = !S.mostrarDatas;
      redesenhar();
    },
    usarData: function (nome, objetivo) {
      S.tema = nome;
      if (objetivo && L.OBJETIVOS[objetivo]) S.objetivo = objetivo;
      S.mostrarDatas = false;
      redesenhar();
      toast('📅 Tema definido: ' + nome);
    },
    colarTexto: function (v) {
      S.textosSlides = String(v || '');
      /* Atualiza o pedido de imagem NA HORA, sem redesenhar a tela
         (redesenhar tiraria o foco do campo). Sem isto o texto que
         a pessoa acabou de colar não entra no pedido — era o bug
         de "o prompt de imagem não tem ligação com o roteiro". */
      var cx = null;
      try { cx = L.montarContexto(S); } catch (e) { cx = null; }
      if (cx && global.BFCena) {
        var novo = '';
        try { novo = global.BFCena.montarPedido(cx, cx.formatoSlides); } catch (e) { novo = ''; }
        var alvo = document.getElementById('labPedidoCena');
        if (alvo) alvo.value = novo;
        /* e o prompt de texto também, se ele usa o que foi colado */
        var alvo2 = document.getElementById('labPrompt');
        if (alvo2 && S.prompt !== null) {
          try {
            S.prompt = L.gerarPrompt(cx);
            alvo2.value = S.prompt;
          } catch (e) { /* mantém o anterior */ }
        }
      }
      /* eco dos slides reconhecidos, abaixo do campo */
      var eco = document.getElementById('labEcoSlides');
      if (eco && cx) {
        var lido = L.interpretarResposta(S.textosSlides);
        var html = '';
        (lido.slides || []).forEach(function (sl, i) {
          html += '<div class="lab-mapa-item"><span class="n">' + (i + 1) + '</span>' +
                  '<span>' + L.esc(sl.frase || '(sem frase)') +
                  (sl.cta ? ' <b style="color:#f26522;">[' + L.esc(sl.cta) + ']</b>' : '') +
                  '</span></div>';
        });
        eco.innerHTML = html;
      }
    },
    copiar: function () {
      if (!S.prompt) atualizarPrompt();
      copiarTextoSeguro(S.prompt).then(function (ok) {
        toast(ok ? '✅ Prompt copiado. Cole na sua IA.' : '⚠️ Não deu para copiar. Selecione o texto à mão.');
      });
    },
    abrirIA: function () {
      if (!S.prompt) atualizarPrompt();
      var txt = S.prompt || '';
      copiarTextoSeguro(txt).then(function (ok) {
        global.open('https://gemini.google.com/app', '_blank');
        toast(ok
          ? '✅ Texto copiado. No Gemini, cole com Ctrl+V e envie.'
          : '⚠️ Não copiei. Use o botão "Copiar prompt" e cole no Gemini.');
      });
    },
    baixar: function () {
      var txt = S.prompt || '';
      var blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'prompt-' + new Date().toISOString().slice(0, 10) + '.txt';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      toast('⬇️ Prompt baixado.');
    },
    marcarUsado: function () {
      if (!S.prompt) atualizarPrompt();
      L.registrarUso({
        tema: L.montarContexto(S).tema,
        angulo: S.angulo,
        formato: S.formato,
        cta: S.cta,
        produto: S.produtos.length ? S.produtos.map(function (p) { return p.nome; }).join(', ') : '',
        gancho: S.gancho,
        receita: S.receita
      });
      S.ganchos = [];
      toast('✅ Registrado. O histórico já evita repetir este tema.');
      redesenhar();
    },
    /* ============================================================
       IMAGENS
       ============================================================ */
    mudarAba: function (aba) {
      S.aba = aba;
      /* troca só a visibilidade, sem redesenhar tudo
         (redesenhar perderia o texto que a pessoa colou) */
      /* lê o campo de colar, exista ele na aba atual ou não */
      var ta = $('labCola') || $('labTextos');
      if (ta && ta.value) S.textosSlides = ta.value;
      var c = $('labAbaCopy');
      var i = $('labAbaImg');
      var tabs = document.querySelectorAll('.lab-tab');
      if (c) c.style.display = (aba === 'img') ? 'none' : '';
      if (i) i.style.display = (aba === 'img') ? '' : 'none';
      for (var k = 0; k < tabs.length; k++) {
        var t = tabs[k];
        var ehImg = (t.textContent || '').indexOf('Imagens') !== -1;
        if ((aba === 'img') === ehImg) t.classList.add('on');
        else t.classList.remove('on');
      }
    },
    /* recebe as imagens que o Gemini devolveu (upload) */
    receberCenas: function (arquivos) {
      if (!arquivos || !arquivos.length) return;
      var lista = [].slice.call(arquivos).slice(0, 10);
      var lidos = 0;
      var novaLista = [];
      lista.forEach(function (f) {
        var fr = new FileReader();
        fr.onload = function () {
          novaLista.push(fr.result);
          lidos++;
          if (lidos === lista.length) {
            S.cenasIA = novaLista;
            redesenhar();
            toast('📥 ' + lidos + ' imagem(ns) recebida(s). Clique em "Escrever o texto".');
          }
        };
        fr.readAsDataURL(f);
      });
    },
    copiarFrase: function (t) {
      copiarTextoSeguro(String(t)).then(function (ok) {
        toast(ok ? '📋 Frase copiada: "' + t + '"' : '⚠️ Não deu para copiar.');
      });
    },
    mudarPosicao: function (p) {
      S.posicaoTexto = (p === 'alto') ? 'alto' : 'baixo';
      redesenhar();
    },
    limparCenas: function () {
      S.cenasIA = [];
      redesenhar();
    },
    /* aplica o texto do roteiro em cima das cenas recebidas */
    aplicarNasCenas: function () {
      if (!global.BFImg || !global.BFImg.aplicarSobreCena) {
        toast('⚠️ O montador de imagem não carregou.');
        return;
      }
      if (!S.cenasIA.length) { toast('⚠️ Traga a imagem do Gemini primeiro.'); return; }
      var lido = L.interpretarResposta(S.textosSlides);
      var slidesTxt = lido.slides || [];
      if (!slidesTxt.length) {
        toast('⚠️ Cole o texto do roteiro antes — é ele que vai na imagem.');
        return;
      }
      var ctx = L.montarContexto(S);
      var n = Math.min(S.cenasIA.length, slidesTxt.length, 10);
      var feitos = [];
      S.carregandoImg = true;
      redesenhar();
      var cadeia = S.cenasIA.slice(0, n).reduce(function (p, url, i) {
        return p.then(function () {
          var sl = slidesTxt[i];
          var ultimo = (i === n - 1);
          return global.BFImg.aplicarSobreCena(url, {
            titulo: L.fraseDoSlide(sl),
            apoio: L.apoioDoSlide(sl),
            cta: sl.cta || ((ultimo || n === 1) ? ctx.ctaVerbo : ''),
            posicao: S.posicaoTexto,
            formato: S.formato === 'story' ? 'story' : 'feed'
          }).then(function (urlPronta) {
            feitos.push({ url: urlPronta, texto: L.fraseDoSlide(sl) });
            S.imagens = feitos.slice();
          });
        });
      }, Promise.resolve());
      cadeia.then(function () {
        S.carregandoImg = false;
        S.imagens = feitos;
        redesenhar();
        toast('✅ ' + feitos.length + ' arte(s) com texto aplicado.');
      }).catch(function (e) {
        S.carregandoImg = false;
        redesenhar();
        toast('⚠️ Falhou ao montar: ' + (e && e.message ? e.message : e));
      });
    },
    /* a IA já escreveu o texto; aqui só entra a assinatura da marca */
    aplicarSoMarca: function () {
      if (!global.BFImg || !global.BFImg.aplicarSobreCena) {
        toast('⚠️ O montador de imagem não carregou.');
        return;
      }
      if (!S.cenasIA.length) { toast('⚠️ Traga a imagem do Gemini primeiro.'); return; }
      var feitos = [];
      S.carregandoImg = true;
      redesenhar();
      var cadeia = S.cenasIA.reduce(function (p, url) {
        return p.then(function () {
          return global.BFImg.aplicarSobreCena(url, {
            somenteMarca: true,
            formato: S.formato === 'story' ? 'story' : 'feed'
          }).then(function (u) {
            feitos.push({ url: u, texto: '(só a marca)' });
            S.imagens = feitos.slice();
          });
        });
      }, Promise.resolve());
      cadeia.then(function () {
        S.carregandoImg = false;
        S.imagens = feitos;
        redesenhar();
        toast('✅ Marca aplicada em ' + feitos.length + ' imagem(ns).');
      }).catch(function (e) {
        S.carregandoImg = false;
        redesenhar();
        toast('⚠️ Falhou: ' + (e && e.message ? e.message : e));
      });
    },
    gerarImagens: function () {
      if (!global.BFImg) {
        toast('⚠️ O gerador de imagem não carregou. Confira o bf-lab-img.js.');
        return;
      }
      var ta = $('labCola');
      if (ta && ta.value.trim()) S.textosSlides = ta.value;
      var ctx = L.montarContexto(S);
      var prods = ctx.produtos || [];
      if (!prods.length) { toast('⚠️ Escolha ao menos uma peça no passo 3.'); return; }
      /* textos: usa o LEITOR de verdade (entende markdown).
         Antes era split('\n'), que pegava "* **FRASE:** ..."
         como se fosse o texto — daí saía asterisco na imagem. */
      var lido = L.interpretarResposta(S.textosSlides);
      var slidesTxt = lido.slides || [];
      if (!slidesTxt.length) {
        toast('⚠️ Cole o texto dos slides antes de gerar. O prompt já pede — copie da IA e cole aqui.');
        S.aba = 'img';
        redesenhar();
        setTimeout(function () {
          var campo = $('labCola');
          if (campo) {
            campo.focus();
            campo.style.borderColor = '#f26522';
            campo.style.boxShadow = '0 0 0 3px rgba(242,101,34,.18)';
          }
        }, 200);
        return;
      }
      S.carregandoImg = true;
      redesenhar();
      var lista = slidesTxt.slice(0, 10); /* teto de segurança */
      var mapa = L.gerarMapaSlides(ctx);
      var feitos = [];
      var cadeia = lista.reduce(function (p, sl, idx) {
        return p.then(function () {
          var prod = prods[idx % prods.length];
          var plano = mapa[idx] || mapa[0] || {};
          return global.BFImg.gerar({
            produto: prod,
            titulo: L.fraseDoSlide(sl),          /* o TÍTULO, sem asterisco */
            apoio: L.apoioDoSlide(sl),           /* a linha de apoio */
            cta: sl.cta || '',                   /* só na última */
            adesivo: sl.adesivo || '',
            foto: plano.foto,                    /* a foto certa daquele slide */
            recorte: plano.recorte,              /* o enquadramento daquele slide */
            formato: S.formato === 'story' ? 'story' : 'feed',
            indice: idx + 1,
            total: lista.length
          }).then(function (url) {
            feitos.push({
              url: url,
              texto: L.fraseDoSlide(sl),
              produto: prod ? prod.nome : '',
              plano: plano.plano || 'cheia'
            });
            /* atualiza a galeria a cada imagem pronta */
            S.imagens = feitos.slice();
            var gal = document.querySelector('.lab-gal');
            if (gal) {
              var html = '';
              feitos.forEach(function (im, i) {
                html += '<div class="lab-fig"><img src="' + im.url + '" alt="">';
                html += '<div class="cap"><span>Slide ' + (i + 1) + '</span>';
                html += '<button type="button" onclick="LabUI.baixarUma(' + i + ')">Baixar</button></div></div>';
              });
              gal.innerHTML = html;
            }
          });
        });
      }, Promise.resolve());
      cadeia.then(function () {
        S.carregandoImg = false;
        S.imagens = feitos;
        redesenhar();
        toast('✅ ' + feitos.length + ' imagem' + (feitos.length === 1 ? '' : 's') + ' gerada' + (feitos.length === 1 ? '' : 's') + '.');
      }).catch(function (e) {
        S.carregandoImg = false;
        redesenhar();
        toast('⚠️ Erro ao gerar: ' + (e && e.message ? e.message : 'desconhecido'));
      });
    },
    baixarUma: function (i) {
      var im = S.imagens[i];
      if (!im) return;
      global.BFImg.baixar(im.url, 'slide-' + (i + 1) + '.jpg');
    },
    baixarTodas: function () {
      if (!S.imagens.length) return;
      S.imagens.forEach(function (im, i) {
        setTimeout(function () {
          global.BFImg.baixar(im.url, 'slide-' + (i + 1) + '.jpg');
        }, i * 350); /* espaça para o navegador não bloquear */
      });
      toast('⬇️ Baixando ' + S.imagens.length + ' imagens…');
    },
    limparImagens: function () {
      S.imagens = [];
      redesenhar();
    },
    /* muda quantas imagens serão feitas */
    mudarQtd: function (n) {
      S.slides = n;
      redesenhar();
    },
    /* ============================================================
       CENA POR IA — Gemini
       ============================================================ */
    abrirGemini: function () {
      if (!global.BFCena) { toast('⚠️ O módulo de cena não carregou. Confira bf-lab-cena.js.'); return; }
      var ctx = L.montarContexto(S);
      if (!ctx.produtos || !ctx.produtos.length) {
        toast('⚠️ Escolha a peça no passo 3 primeiro.');
        return;
      }
      var pedido = global.BFCena.montarPedido(ctx, ctx.formatoSlides);
      /* O Gemini NÃO lê mais o ?q= da URL (testado: abre em branco).
         Então copiamos o pedido e abrimos. A pessoa cola com Ctrl+V. */
      copiarTextoSeguro(pedido).then(function (ok) {
        global.BFCena.abrirGemini(pedido);
        /* instrução na tela, para não ficar dúvida do que fazer */
        S.instrucaoGemini = ok;
        redesenhar();
        toast(ok
          ? '✅ Pedido copiado. No Gemini: anexe a foto (📎) e cole com Ctrl+V.'
          : '⚠️ Não deu para copiar. Use o botão "Copiar pedido".');
      });
    },
    copiarPedidoCena: function () {
      if (!global.BFCena) { toast('⚠️ O módulo de cena não carregou.'); return; }
      var ctx = L.montarContexto(S);
      var pedido = '';
      try { pedido = global.BFCena.montarPedido(ctx, ctx.formatoSlides); }
      catch (e) { pedido = ''; }
      if (!pedido) { toast('⚠️ Não consegui montar o pedido.'); return; }
      copiarTextoSeguro(pedido).then(function (ok) {
        toast(ok
          ? '📋 Pedido de imagem copiado (' + pedido.length + ' caracteres).'
          : '⚠️ Não deu para copiar. Abra "Ver o pedido" e selecione à mão.');
      });
    },
    baixarFotoPeca: function () {
      var ctx = L.montarContexto(S);
      var p = (ctx.produtos && ctx.produtos[0]) || null;
      if (!p || !p.imagem) { toast('⚠️ Escolha uma peça primeiro.'); return; }
      /* baixa a foto real para anexar no Gemini */
      global.BFImg.carregarImagem(p.imagem).then(function (img) {
        var c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        c.getContext('2d').drawImage(img, 0, 0);
        global.BFImg.baixar(
          c.toDataURL('image/jpeg', 0.95),
          'peca-' + (p.slug || 'produto') + '.jpg'
        );
        toast('⬇️ Foto baixada. Anexe no Gemini.');
      }).catch(function () {
        toast('⚠️ Não deu para baixar a foto.');
      });
    }
  };
  /* ============================================================
     UTILITÁRIOS DE TELA
     ============================================================ */
  function copiarTextoSeguro(txt) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(txt)
        .then(function () { return true; })
        .catch(function () { return copiarAntigo(txt); });
    }
    return Promise.resolve(copiarAntigo(txt));
  }
  function copiarAntigo(txt) {
    try {
      var ta = document.createElement('textarea');
      ta.value = txt;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }
  function toast(msg) {
    if (typeof global.bfToast === 'function') { global.bfToast(msg); return; }
    var t = $('toast');
    if (t) {
      t.textContent = msg;
      t.classList.add('show');
      setTimeout(function () { t.classList.remove('show'); }, 2600);
      return;
    }
    console.log(msg);
  }
  /* ============================================================
     INJEÇÃO DA FERRAMENTA NA BARRA
     ============================================================ */
  function injetarBotao() {
    if ($('labBtn')) return;
    var barra = document.querySelector('.barra-acoes');
    if (!barra) return;
    var b = document.createElement('button');
    b.id = 'labBtn';
    b.type = 'button';
    b.className = 'bf-btn prim';
    b.textContent = '🧪 Laboratório';
    b.onclick = function () { API.abrir(); };
    /* entra depois do botão "Sugerir pauta", que é o vizinho natural */
    var alvo = null;
    var irmaos = barra.querySelectorAll('button');
    for (var i = 0; i < irmaos.length; i++) {
      if ((irmaos[i].textContent || '').indexOf('Sugerir pauta') !== -1) { alvo = irmaos[i]; break; }
    }
    if (alvo && alvo.parentNode) alvo.parentNode.insertBefore(b, alvo.nextSibling);
    else barra.appendChild(b);
  }
  /* ============================================================
     INIT
     ============================================================ */
  function iniciar() {
    injetarCSS();
    L.carregarCatalogo();
    injetarBotao();
    /* se o admin antigo ainda não montou a barra, tenta de novo */
    var tentativas = 0;
    var timer = setInterval(function () {
      tentativas++;
      if ($('labBtn') || tentativas > 30) { clearInterval(timer); return; }
      injetarBotao();
    }, 400);
  }
  global.LabUI = API;
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciar);
  } else {
    setTimeout(iniciar, 120);
  }
})(typeof window !== 'undefined' ? window : globalThis);
