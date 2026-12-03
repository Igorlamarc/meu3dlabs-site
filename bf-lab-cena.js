/* ============================================================
   MEU 3D LABS — bf-lab-cena.js  ·  Pedido de cena para a IA
   ------------------------------------------------------------
   POR QUE ESTE ARQUIVO EXISTE
   Gerar a imagem aqui dentro sai "mecânico": é sempre a mesma
   foto com texto por cima. O que você quer é a peça em outra
   cena — saindo da impressora, na mão de alguém, na estante.
   Isso precisa de IA de imagem. E IA de imagem precisa de duas
   coisas que o painel não tem: a peça ISOLADA e um pedido bem
   escrito.
   Este arquivo entrega as duas:
     1. um pedido de cena por slide, já com o nome da peça, as
        características reais e a composição que você quer;
     2. o botão que leva tudo para o Gemini, pronto para colar.
   A peça isolada você anexa no Gemini — ele entende a imagem.
   ============================================================ */
(function (global) {
  'use strict';
  var L = global.BFLab;
  if (!L) { console.error('bf-lab-cena: bf-lab.js precisa vir antes.'); return; }
  /* ============================================================
     CENAS — o que pedir em cada slide
     ------------------------------------------------------------
     Cada cena é uma situação real, não um fundo genérico.
     A ordem importa: abre com impacto, prova no meio, fecha no
     produto.
     ============================================================ */
  var CENAS = {
    feed: [
      { id: 'estudio', rot: 'No estúdio',
        linha: 'a peça sobre a mesa de trabalho do estúdio, com a impressora 3D desfocada ao fundo e a luz da janela entrando de lado' },
      { id: 'impressora', rot: 'Saindo da impressora',
        linha: 'a peça ainda dentro da impressora 3D, recém-impressa, com o bico da máquina logo acima e o filamento visível' },
      { id: 'mao', rot: 'Na mão',
        linha: 'uma mão segurando a peça na altura do peito, contra um fundo de parede neutra, mostrando o tamanho real' },
      { id: 'estante', rot: 'Na estante',
        linha: 'a peça numa estante de madeira escura, entre outros objetos colecionáveis desfocados ao fundo' },
      { id: 'mesa', rot: 'Na mesa de casa',
        linha: 'a peça sobre uma mesa de sala de estar, com uma xícara e um caderno desfocados ao lado, luz quente de fim de tarde' },
      { id: 'presente', rot: 'Sendo embrulhada',
        linha: 'a peça ao lado de papel de presente e uma fita, sobre uma mesa, como se estivesse sendo embalada' },
      { id: 'limpa', rot: 'Fundo limpo',
        linha: 'a peça isolada sobre um fundo escuro liso com um leve brilho lateral, sem nenhum outro objeto' }
    ],
    story: [
      { id: 'impressora', rot: 'Saindo da impressora',
        linha: 'a peça ainda dentro da impressora 3D, com o bico depositando a última camada' },
      { id: 'mao', rot: 'Na mão',
        linha: 'uma mão segurando a peça de perto, mostrando o acabamento e o tamanho' },
      { id: 'limpa', rot: 'Fundo limpo',
        linha: 'a peça isolada sobre fundo escuro liso, com brilho lateral marcado' }
    ],
    reels: [
      { id: 'impressora', rot: 'Impressora trabalhando',
        linha: 'a peça sendo impressa, com o bico em movimento e o filamento saindo' },
      { id: 'mao', rot: 'Acabamento na mão',
        linha: 'mãos lixando ou pintando a peça sobre uma bancada' },
      { id: 'estante', rot: 'Peça pronta na estante',
        linha: 'a peça finalizada na estante, com luz lateral' }
    ],
    blog: [
      { id: 'estudio', rot: 'No estúdio',
        linha: 'a peça sobre a bancada do estúdio, com ferramentas desfocadas ao fundo' }
    ]
  };
  /* ============================================================
     CENAS POR OBJETIVO — a correção mais importante
     ------------------------------------------------------------
     O ERRO ANTIGO: a cena era fixa por FORMATO. Quem marcava
     "vender presente" recebia "saindo da impressora", porque era
     a primeira cena da lista de story. Zero lógica.
     AGORA: a cena nasce do OBJETIVO, que é o que a pessoa quer
     conseguir. Cada objetivo tem 3 cenas próprias, e a escolha
     gira entre elas conforme o slide.
     ============================================================ */
  var CENAS_OBJETIVO = {
    /* vender presente: quem recebe é o centro */
    presente: {
      rot: 'Presente',
      cenas: [
        { rot: 'Sendo embrulhada',
          linha: 'a peça sobre uma mesa de madeira ao lado de papel de presente kraft, fita e tesoura, como se estivesse sendo embalada agora, com luz quente de fim de tarde vindo da janela' },
        { rot: 'Nas mãos de quem vai dar',
          linha: 'duas mãos segurando a peça embrulhada em papel kraft com fita, na altura do peito, com uma sala de casa desfocada ao fundo e luz aconchegante' },
        { rot: 'Sob a árvore',
          linha: 'a peça ao lado de uma pequena árvore de Natal com luzes quentes desfocadas ao fundo, sobre piso de madeira, atmosfera de véspera' }
      ]
    },
    /* pegar compradores: produto resolvido, pronto, sem mistério */
    comprador: {
      rot: 'Compra direta',
      cenas: [
        { rot: 'Pronta na bancada',
          linha: 'a peça sobre a bancada do estúdio já finalizada e limpa, com etiqueta de preço próxima e iluminação de vitrine' },
        { rot: 'Na mão, tamanho real',
          linha: 'uma mão segurando a peça contra parede clara, mostrando a escala real e o acabamento de perto' },
        { rot: 'Pronta para sair',
          linha: 'a peça dentro de uma caixa de papelão aberta com papel de seda, pronta para entrega, sobre bancada iluminada' }
      ]
    },
    /* atrair visitantes: mostrar que existe escolha */
    visitante: {
      rot: 'Catálogo',
      cenas: [
        { rot: 'Entre outras peças',
          linha: 'a peça em destaque na frente de várias outras peças diferentes desfocadas ao fundo, sobre prateleira, sugerindo um catálogo grande' },
        { rot: 'Prateleira cheia',
          linha: 'a peça numa prateleira de loja com outras peças de categorias diferentes ao lado, todas visíveis mas a nossa em foco' },
        { rot: 'Mesa do estúdio vista de cima',
          linha: 'a peça sobre uma mesa grande vista de cima, com outras peças pequenas espalhadas ao redor, como um mostruário' }
      ]
    },
    /* consultoria: autoridade técnica, bancada e máquina */
    consultoria: {
      rot: 'Bancada técnica',
      cenas: [
        { rot: 'Na bancada com a impressora',
          linha: 'a peça sobre a bancada ao lado de uma impressora 3D desmontada parcialmente, com ferramentas ao redor e luz de oficina' },
        { rot: 'Mão mostrando detalhe',
          linha: 'um close de uma mão segurando a peça e apontando uma camada de impressão específica, com fundo escuro e luz lateral forte' },
        { rot: 'Notebook e peça',
          linha: 'a peça ao lado de um notebook aberto mostrando um fatiador 3D (slicer) na tela, sobre bancada de trabalho' }
      ]
    },
    /* ganhar seguidores: imagem que dá vontade de guardar */
    seguidor: {
      rot: 'Conteúdo salvável',
      cenas: [
        { rot: 'Close no detalhe',
          linha: 'close extremo no detalhe mais bonito da peça, mostrando as texturas e as camadas, com fundo escuro desfocado' },
        { rot: 'Antes e depois',
          linha: 'a peça ao lado de outra peça igual recém-saída da impressora, uma acabada e uma crua, sobre bancada, comparação lado a lado' },
        { rot: 'Na mão com gesto',
          linha: 'uma mão erguendo a peça contra a luz, com fundo desfocado, momento espontâneo de quem acabou de tirar da mesa' }
      ]
    },
    /* mostrar domínio: número, processo, marco */
    autoridade: {
      rot: 'Prova técnica',
      cenas: [
        { rot: 'Camadas em macro',
          linha: 'macro extremo das camadas de impressão da peça, mostrando a regularidade e a precisão, com luz rasante que revela a textura' },
        { rot: 'Peça medindo',
          linha: 'a peça ao lado de um paquímetro aberto mostrando a medida, sobre bancada escura, como em laudo técnico' },
        { rot: 'Estúdio com máquina',
          linha: 'a peça em primeiro plano e a impressora 3D trabalhando ao fundo, com o estúdio organizado ao redor' }
      ]
    },
    /* local: proximidade, buscar hoje */
    local: {
      rot: 'Perto de você',
      cenas: [
        { rot: 'Pronta para retirada',
          linha: 'a peça numa sacola de papel sobre o balcão do estúdio, como pedido separado esperando retirada, com janela de rua ao fundo' },
        { rot: 'Estúdio pela janela',
          linha: 'a peça na mão de quem está no balcão do estúdio, com a rua da cidade visível pela porta aberta, luz de dia' },
        { rot: 'Bancada do bairro',
          linha: 'a peça sobre a bancada do estúdio com ferramentas e a máquina ao fundo, atmosfera de oficina de bairro, luz natural' }
      ]
    },
    /* reativar: novidade para quem já conhece */
    reativar: {
      rot: 'Novidade',
      cenas: [
        { rot: 'Peça nova na estante',
          linha: 'a peça ocupando lugar de destaque numa estante já cheia de outras peças, como novidade chegando na coleção' },
        { rot: 'Saída da impressora',
          linha: 'a peça recém-saída da impressora, ainda na mesa aquecida, com a máquina ao fundo, sensação de novidade quente' },
        { rot: 'Caixa de novidades',
          linha: 'a peça ao lado de uma caixa aberta com outras peças novas embrulhadas, sobre bancada, como lote recém-produzido' }
      ]
    },
    /* bastidor: o real, o erro, o processo */
    bastidor: {
      rot: 'Bastidor',
      cenas: [
        { rot: 'Na impressora trabalhando',
          linha: 'a peça ainda sendo impressa dentro da máquina, com o bico depositando camada e o filamento visível, luz de oficina' },
        { rot: 'Mão lixando',
          linha: 'close de mãos lixando a peça sobre bancada, com pó de impressão e lixa visíveis, luz lateral forte' },
        { rot: 'Mesa bagunçada',
          linha: 'a peça entre ferramentas, filamentos e peças descartadas sobre a bancada real do estúdio, sem arrumação' }
      ]
    }
  };
  /* ============================================================
     MONTAR O PEDIDO
     ------------------------------------------------------------
     Texto que a pessoa cola no Gemini junto com a foto da peça.
     Escrito para que a IA entenda que a peça é FIXA e o resto é
     livre — é o que evita ela redesenhar o produto.
     ============================================================ */
  function montarPedido(ctx, quantidade) {
    var formatoKey = ctx.formatoKey || 'feed';
    var n = Math.max(1, Math.min(10, parseInt(quantidade, 10) || (ctx.formatoSlides || 3)));
    /* a cena nasce do OBJETIVO, não do formato */
    var objKey = ctx.objetivoKey || '';
    var grupo = CENAS_OBJETIVO[objKey] || null;
    var base = grupo ? grupo.cenas.slice() : (CENAS[formatoKey] || CENAS.feed).slice();
    var cenas = [];
    for (var i = 0; i < n; i++) cenas.push(base[i % base.length]);
    var p = (ctx.produtos && ctx.produtos[0]) || null;
    var plano = ctx.plano || (L.planoDeSlides ? L.planoDeSlides(n, formatoKey) : []);
    var pap = L.PAPEIS || {};
    var lido = (L.interpretarResposta && ctx.textosSlides)
      ? L.interpretarResposta(ctx.textosSlides).slides : [];
    var T = [];
    /* ============================================================
       A ORDEM IMPORTA. Antes, o texto ficava na linha 2100 e a IA
       devolvia a foto limpa. Agora o texto vem PRIMEIRO, e a
       natureza do trabalho (arte final, não foto) também.
       ============================================================ */
    T.push('TAREFA: criar ' + (n === 1 ? 'a arte final de um anúncio' : 'as artes finais de ' + n + ' anúncios') + ' para Instagram.');
    T.push('NÃO é para gerar uma foto limpa. É uma peça de comunicação');
    T.push('pronta para publicar: cena + texto escrito + botão de chamada.');
    T.push('Se a imagem sair sem texto, a tarefa NÃO foi cumprida.');
    T.push('');
    /* ---- o texto exato, logo no topo ---- */
    var temTexto = lido.some(function (x) { return x.frase || x.apoio; });
    if (temTexto) {
      T.push('############################################################');
      T.push('#  O TEXTO QUE DEVE ESTAR ESCRITO NA IMAGEM (obrigatório)  #');
      T.push('############################################################');
      T.push('');
      lido.slice(0, n).forEach(function (txt, i) {
        var ultimo = (i === n - 1);
        var ctaTxt = txt.cta || ((ultimo || n === 1) ? ctx.ctaVerbo : '');
        T.push('IMAGEM ' + (i + 1) + ':');
        if (txt.frase) T.push('   TÍTULO (fonte grande): "' + txt.frase + '"');
        if (txt.apoio) T.push('   APOIO (fonte menor): "' + txt.apoio + '"');
        if (ctaTxt) T.push('   BOTÃO (retângulo laranja): "' + ctaTxt + '"');
        T.push('');
      });
      T.push('Escreva essas palavras EXATAMENTE assim: mesma grafia, mesmo');
      T.push('acento, mesma ordem. Não traduza, não resuma, não corrija.');
      T.push('');
      T.push('TIPOGRAFIA:');
      T.push('- Título: sem serifa, peso máximo, branco puro, até 2 linhas.');
      T.push('- Apoio: mesmo tipo, 60% do tamanho do título, branco 75%.');
      T.push('- Botão: retângulo laranja #F26522, cantos arredondados,');
      T.push('  texto branco em caixa alta, centralizado, com folga interna.');
      T.push('- Sombra escura suave atrás de todo texto, para garantir leitura.');
      T.push('- NUNCA escreva texto por cima da peça.');
      T.push('');
      T.push('RODAPÉ — A ASSINATURA DA MARCA:');
      T.push('Deixe os últimos 20% da altura só para a marca. Sem título,');
      T.push('sem botão, sem outro texto. Só a assinatura, num fundo escuro.');
      T.push('');
      T.push('A assinatura é SEMPRE assim, nesta ordem, uma palavra por linha');
      T.push('quando couber, ou na mesma linha se preferir:');
      T.push('   MEU        -> na cor BRANCA  (#FFFFFF)');
      T.push('   3D         -> na cor AZUL    (#3BA9E8)');
      T.push('   LABS       -> na cor LARANJA (#FF7A1A)');
      T.push('Todas em negrito, sem serifa, caixa alta.');
      T.push('Abaixo ou ao lado, em branco menor: @meu3dlabs');
      T.push('');
      T.push('Pode incluir o símbolo hexagonal da marca se ele aparecer na');
      T.push('foto que eu enviei. Se não aparecer, use só o nome nas cores.');
      T.push('Posicione a assinatura onde ficar melhor na composição —');
      T.push('canto inferior esquerdo, centralizada, como você achar mais');
      T.push('equilibrado. As cores é que não podem mudar.');
      T.push('');
      T.push('Ou seja: título, apoio e botão na parte de cima; a marca no');
      T.push('rodapé, com MEU branco, 3D azul e LABS laranja.');
      T.push('');
    } else {
      T.push('ATENÇÃO: o texto desta arte ainda não foi definido.');
      T.push('Reserve o topo para um título curto e a base para um botão');
      T.push('laranja, e não escreva nada nessas áreas.');
      T.push('');
    }
    /* ---- a peça ---- */
    T.push('############################################################');
    T.push('#  A PEÇA (sagrada) x A CENA (livre)                       #');
    T.push('############################################################');
    T.push('');
    T.push('SAGRADO — não toque:');
    T.push('- A peça da foto anexada. Não redesenhe, não reestilize, não');
    T.push('  troque cor, pose, proporção, textura nem acabamento.');
    T.push('- Tem que sair idêntica à foto: eu vendo exatamente esta peça.');
    T.push('');
    T.push('LIVRE — crie à vontade:');
    T.push('- Cenário, superfície, objetos de apoio, mãos, fundo.');
    T.push('- Iluminação, ângulo, profundidade, atmosfera.');
    T.push('- A composição inteira, desde que a peça continue idêntica.');
    T.push('');
    if (p) {
      T.push('Dados da peça:');
      T.push('- ' + p.nome);
      if (p.altura) T.push('- ' + p.altura + ' cm' + (p.largura ? ' x ' + p.largura + ' cm' : ''));
      T.push('- ' + p.material + ', camadas de impressão visíveis');
      T.push('- Acabamento lixado e pintado à mão');
      T.push('');
    }
    /* ---- objetivo, para a cena fazer sentido ---- */
    if (grupo) {
      T.push('=== POR QUE ESTAS CENAS ===');
      T.push('Objetivo escolhido: ' + (ctx.objetivo || grupo.rot));
      if (ctx.objetivoMeta) T.push(ctx.objetivoMeta);
      T.push('As cenas abaixo foram escolhidas para cumprir esse objetivo.');
      T.push('');
    }
    /* ---- estilo ---- */
    T.push('=== ESTILO VISUAL ===');
    T.push('- Fotografia editorial de produto com tratamento de anúncio.');
    T.push('- Fundo com profundidade, iluminação lateral marcada.');
    T.push('- Paleta: azul-marinho profundo e laranja.');
    T.push('- A peça sempre em foco, nítida e bem iluminada.');
    T.push('- Formato ' + (ctx.formatoAspect || '1080 x 1350 px (4:5)') + '.');
    T.push('');
    /* ---- as cenas ---- */
    T.push('=== AS ' + n + ' ' + (n === 1 ? 'IMAGEM' : 'IMAGENS') + ' ===');
    T.push('');
    cenas.forEach(function (c, i) {
      var sl = plano[i] || null;
      var papel = sl ? (pap[sl.papel] || null) : null;
      var txt = lido[i] || null;
      var ultimo = (i === n - 1);
      T.push('--- IMAGEM ' + (i + 1) + ' DE ' + n + ' ---');
      T.push('Cena: ' + c.linha + '.');
      if (papel) T.push('Função: ' + papel.desc);
      if (txt && (txt.frase || txt.apoio)) {
        T.push('');
        T.push('TEXTO NESTA IMAGEM:');
        if (txt.frase) T.push('  "' + txt.frase + '"  (título)');
        if (txt.apoio) T.push('  "' + txt.apoio + '"  (apoio)');
        var ctaTxt = txt.cta || ((ultimo || n === 1) ? ctx.ctaVerbo : '');
        if (ctaTxt) T.push('  "' + ctaTxt + '"  (botão laranja)');
      }
      T.push('');
    });
    /* ---- fecho ---- */
    T.push('=== COMO ENTREGAR ===');
    T.push('Entregue ' + (n === 1 ? 'a imagem' : 'as ' + n + ' imagens') +
           ' prontas, JÁ COM O TEXTO APLICADO.');
    T.push('Se o texto não couber, reduza a fonte ou quebre em mais linhas.');
    T.push('Nunca corte, resuma ou deixe de escrever o texto.');
    T.push('');
    T.push('Comece pela IMAGEM 1.');
    return T.join('\n');
  }
  /* ============================================================
     ABRIR O GEMINI
     ------------------------------------------------------------
     O Gemini aceita ?q= para pré-preencher o campo de texto.
     Limite prático do parâmetro: cerca de 1.500 caracteres, então
     mandamos o início do pedido e deixamos o resto copiável.
     ============================================================ */
  function abrirGemini() {
    /* O ?q= NÃO funciona mais (testado 23/12/2026: abre limpo).
       Então abrimos o Gemini vazio e o pedido vai pela área de
       transferência — a pessoa cola com Ctrl+V. */
    var url = 'https://gemini.google.com/app';
    global.open(url, '_blank');
    return url;
  }
  /* ============================================================
     EXPORTAÇÃO
     ============================================================ */
  global.BFCena = {
    CENAS: CENAS,
    CENAS_OBJETIVO: CENAS_OBJETIVO,
    montarPedido: montarPedido,
    abrirGemini: abrirGemini,
    cenasDoFormato: function (formatoKey) {
      return (CENAS[formatoKey] || CENAS.feed).slice();
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
