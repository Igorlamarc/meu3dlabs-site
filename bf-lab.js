/* ============================================================
   MEU 3D LABS — bf-lab.js  ·  Núcleo do Laboratório de Conteúdo
   ------------------------------------------------------------
   Este arquivo é o "cérebro" do novo painel. Ele não desenha a
   tela: isso é o bf-lab-ui.js. Aqui ficam apenas os dados e as
   regras — o que dá para testar sem navegador.
   O QUE ELE ACRESCENTA AO QUE JÁ EXISTE
   O admin-feed-pro.js só sabe falar de:
     - datas comemorativas do calendário
     - 3 ângulos (produto, processo, presente)
     - 1 prompt por vez
   Aqui entram:
     1. TEMA LIVRE — você escreve o assunto, o motor se vira.
     2. PRODUTOS DA LOJA — catálogo real, com foto e preço.
     3. RECEITAS — combinações tema + ângulo + formato + CTA
        que já se provaram boas. Deixa de ser tentativa e erro.
     4. HISTÓRICO — não repete tema nem gancho já usado.
     5. PROMPT ÚNICO — um só texto, com copy e imagem juntos,
        no formato que a IA de hoje entende melhor.
   SEM DEPENDER DE NADA
   Nenhuma chamada de rede obrigatória. Funciona offline com o
   catálogo embutido e melhora quando a loja responde.
   ============================================================ */
(function (global) {
  'use strict';
  var SITE = 'https://meu3dlabs.com.br';
  /* ============================================================
     1. A MARCA — fato por fato
     ------------------------------------------------------------
     Cada linha aqui é uma informação que a IA NÃO deve inventar.
     Regra prática: se não está nesta lista, o prompt manda não
     afirmar. Isso é o que impede o texto de sair genérico.
     ============================================================ */
  var MARCA = {
    nome: 'Meu 3D Labs',
    site: SITE,
    cidade: 'Nilópolis',
    estado: 'Rio de Janeiro',
    regiao: 'Baixada Fluminense',
    whatsapp: '(21) 96659-4803',
    instagram: '@meu3dlabs',
    /* o que é verdade e o que não é */
    fatos: [
      'Estúdio próprio em Nilópolis, na Baixada Fluminense.',
      'A peça é impressa aqui, não é importada nem revendida.',
      'O acabamento é manual: lixamento e pintura feitos à mão.',
      'A impressão é feita por máquina — NUNCA dizer "produção artesanal".',
      'Impressão em PLA, camada a camada.',
      'Retirada em Nilópolis ou envio para todo o Brasil.',
      'Pix com 5% de desconto; cartão em até 12x.',
      'Peças prontas para entrega, sem espera, na loja.',
      'Peça sob medida: o cliente manda a ideia, recebe orçamento.'
    ],
    /* o que o texto NUNCA deve afirmar */
    proibido: [
      'Não dizer "produção artesanal" nem "feito à mão" sobre a impressão.',
      'Não prometer prazo que não foi combinado.',
      'Não citar personagens, franquias ou marcas de terceiros.',
      'Não mencionar assistência técnica.',
      'Não inventar número de cliente, avaliação ou resultado.',
      'Não usar superlativo vazio: "o melhor", "incrível", "imperdível".'
    ],
    tom: [
      'Fala de gente para gente. Frase curta.',
      'Mostra o processo em vez de elogiar o resultado.',
      'Concreto no lugar de adjetivo: "14 horas de impressão" vale',
      'mais que "muito trabalho".',
      'Nunca começa com "Descubra" nem "Conheça".',
      'Sem emoji dentro do texto que vai na imagem.'
    ],
    /* o que a marca tem de verdade para mostrar */
    provas: [
      'Estúdio próprio — dá para mostrar a impressora trabalhando.',
      'Acabamento manual — dá para mostrar a mão lixando.',
      'Peça única — nenhuma sai igual à outra.',
      'Produção local — não vem de fora, não tem intermediário.',
      '56 peças no catálogo, de R$ 9,90 a R$ 149,90.'
    ],
    /* o que o cliente ganha, em uma frase */
    clienteGanha: [
      'Uma peça que ninguém mais tem.',
      'Presente que não é o de sempre.',
      'Escolher pronto e receber rápido.',
      'Trazer uma ideia e receber ela de verdade.'
    ]
  };
  /* ============================================================
     2. ÂNGULOS — a lente pela qual o tema é visto
     ------------------------------------------------------------
     Os 3 originais ficam. Entram 5 que faltavam justamente para
     os assuntos que o catálogo pede: colecionador, presente,
     decoração, erro/ensino e bastidor de números.
     ============================================================ */
  var ANGULOS = {
    produto: {
      rot: 'Peça em foco', ico: '🎯',
      linha: 'A peça é protagonista: bem acabada, ocupando o quadro. É vitrine.',
      bom_para: ['loja', 'feed', 'story'],
      evita: 'Falar do processo. Aqui o assunto é a peça pronta.'
    },
    processo: {
      rot: 'Processo', ico: '🖨️',
      linha: 'Mostra modelagem, impressão e acabamento. É transparência.',
      bom_para: ['feed', 'story', 'blog'],
      evita: 'Prometer prazo. Aqui o assunto é como é feito.'
    },
    presente: {
      rot: 'Presente', ico: '🎁',
      linha: 'A peça em contexto humano e afetivo. É emoção.',
      bom_para: ['feed', 'story'],
      evita: 'Ficha técnica. Aqui o assunto é a pessoa que recebe.'
    },
    colecao: {
      rot: 'Colecionador', ico: '🧩',
      linha: 'Fala com quem junta: série, raridade, a próxima da estante.',
      bom_para: ['feed', 'story'],
      evita: 'Preço como argumento principal. Aqui o assunto é ter.'
    },
    decoracao: {
      rot: 'Na decoração', ico: '🏠',
      linha: 'A peça no ambiente real: estante, mesa, quarto, escritório.',
      bom_para: ['feed', 'story', 'blog'],
      evita: 'Fundo de estúdio liso. Aqui a peça vive num lugar.'
    },
    erro: {
      rot: 'Erro & conserto', ico: '🔧',
      linha: 'Ensina o que dá errado e como evitar. É utilidade.',
      bom_para: ['blog', 'feed'],
      evita: 'Vender direto. Aqui o assunto é resolver.'
    },
    bastidor: {
      rot: 'Bastidor', ico: '🏭',
      linha: 'Mostra o que ninguém vê: a fila, o erro, o retrabalho.',
      bom_para: ['feed', 'story'],
      evita: 'Roteiro bonito. Aqui o assunto é o real.'
    },
    numero: {
      rot: 'Número', ico: '📊',
      linha: 'Um dado concreto conduz o texto: horas, camadas, gramas.',
      bom_para: ['feed', 'story'],
      evita: 'Arredondar para mais. Aqui o número tem que ser real.'
    }
  };
  /* ============================================================
     3. FORMATOS
     ============================================================ */
  var FORMATOS = {
    feed: {
      rot: 'Carrossel de feed', ico: '📱', slides: 7,
      aspect: '1080 x 1350 px (4:5)',
      linha: '7 slides 4:5, com legenda e hashtags.',
      quando: 'Conteúdo que precisa ser explicado em etapas.'
    },
    story: {
      rot: 'Sequência de stories', ico: '⚡', slides: 3,
      aspect: '1080 x 1920 px (9:16)',
      linha: '3 stories 9:16 em sequência, com adesivos.',
      quando: 'Bastidor rápido e enquete. Some em 24h, então é para o dia.'
    },
    reels: {
      rot: 'Reels', ico: '🎬', slides: 1,
      aspect: '1080 x 1920 px (9:16)',
      linha: 'Vídeo curto vertical, com roteiro de 15 a 30 segundos.',
      quando: 'O que tem movimento: impressora trabalhando, mão lixando.'
    },
    blog: {
      rot: 'Post de blog', ico: '📰', slides: 1,
      aspect: '1200 x 630 px (16:9)',
      linha: 'Texto de 800 a 1400 palavras, com imagem de capa.',
      quando: 'Assunto que precisa de profundidade e busca no Google.'
    }
  };
  /* ============================================================
     4. CTA — para onde o clique vai
     ============================================================ */
  var CTAS = {
    loja: {
      rot: 'Loja', ico: '🛍️', url: SITE + '/loja',
      verbo: 'Ver peças prontas',
      foco: 'CATÁLOGO PRONTO: a pessoa escolhe uma peça que já existe e compra.',
      proibido: 'NÃO fale de personalização, sob medida nem de enviar projeto.',
      frases: [
        'Já está pronta: sai daqui hoje.',
        'Pronta entrega, sem espera.',
        'Escolhe a sua e leva.',
        'Estoque pronto, sem encomenda.',
        'Uma peça. Nenhuma igual à outra.',
        'Do estúdio direto para a sua estante.',
        'Poucas unidades nesta leva.',
        'Aceita Pix com desconto.'
      ]
    },
    projeto: {
      rot: 'Enviar projeto', ico: '✨', url: SITE + '/enviar-projeto',
      verbo: 'Enviar meu projeto',
      foco: 'PERSONALIZAÇÃO: a pessoa traz a ideia e recebe orçamento.',
      proibido: 'NÃO fale de peça pronta entrega, estoque nem compra imediata.',
      frases: [
        'Manda a ideia, eu faço a peça.',
        'Do seu desenho para a mesa.',
        'Aquilo que não existe, a gente imprime.',
        'Sua ideia vira peça.',
        'Se você imaginou, dá para imprimir.',
        'Traz a referência: eu digo se dá e quanto fica.',
        'Peça única, feita para você.',
        'Do rascunho à prateleira.'
      ]
    },
    whats: {
      rot: 'WhatsApp', ico: '💬', url: 'https://wa.me/5521966594803',
      verbo: 'Falar no WhatsApp',
      foco: 'CONVERSA: sem catálogo e sem formulário, é conversa direta.',
      proibido: 'NÃO use catálogo, preço nem lista de produtos.',
      frases: [
        'Me chama que eu te digo se dá.',
        'Manda uma mensagem: respondo hoje.',
        'Conversa rápida, sem compromisso.',
        'Tira a dúvida comigo no zap.',
        'Me conta a ideia que eu te oriento.',
        'Se ficou na dúvida, pergunta.',
        'Resposta em minutos, no horário do estúdio.',
        'Fala com quem imprime, não com robô.'
      ]
    },
    perfil: {
      rot: 'Seguir o perfil', ico: '➕',
      url: 'https://instagram.com/meu3dlabs',
      verbo: 'Seguir @meu3dlabs',
      foco: 'CRESCIMENTO: o objetivo é ganhar seguidor, não vender agora.',
      proibido: 'NÃO peça compra nem clique em link de loja. Só seguir.',
      frases: [
        'Tem uma peça nova saindo da mesa todo dia.',
        'Sai da mesa às 7, entra na estante às 9.',
        'Acompanha o que sai da impressora.',
        'Segue para ver a próxima.',
        'Bastidor todo dia no perfil.',
        'Vem ver de perto como é feito.',
        'Uma peça por dia, no perfil.',
        'Salva para não perder a próxima leva.'
      ]
    }
  };
  /* ============================================================
     4b. OBJETIVO — o que a pessoa quer que aconteça
     ------------------------------------------------------------
     Ângulo é a LENTE (como olhar a peça).
     Objetivo é a META (o que a postagem tem que conseguir).
     São coisas diferentes: "bastidor" é lente, "atrair consultoria"
     é meta. O prompt muda as duas.
     ============================================================ */
  var OBJETIVOS = {
    comprador: {
      rot: 'Pegar compradores', ico: '💰', tag: 'Venda direta',
      linha: 'A pessoa vê, gosta e compra agora. Texto curto, prova e preço.',
      meta: 'LEVAR À COMPRA IMEDIATA: esta pessoa tem que sair da postagem querendo comprar uma peça que já existe na loja.',
      regras: [
        'Mostre o produto resolvido, pronto, sem enrolação.',
        'Preço ou faixa de preço aparece: é informação, não tabu.',
        'Reduza o risco percebido: estoque pronto, retirada ou envio, Pix com desconto.',
        'Urgência só se for verdadeira (estoque baixo, peça única). Nunca invente.'
      ],
      evita: 'Textão de bastidor e lição de moral no meio do carrossel.'
    },
    visitante: {
      rot: 'Atrair visitantes', ico: '🧭', tag: 'Tráfego',
      linha: 'A pessoa não compra agora: ela clica e vai olhar a loja.',
      meta: 'GERAR CLIQUE PARA A LOJA: o sucesso aqui é a visita, não a venda na hora.',
      regras: [
        'Deixe claro que existe MUITO mais do que a peça do post: o catálogo tem 56 peças, de R$ 9,90 a R$ 149,90.',
        'Abra um "curiosidade" que só se resolve olhando a loja.',
        'Não empurre um produto só: mostre que há escolha.',
        'Preço individual é opcional; a FAIXA de preço é essencial.'
      ],
      evita: 'Falar só de uma peça como se fosse o catálogo inteiro.'
    },
    consultoria: {
      rot: 'Atrair consultoria', ico: '🎓', tag: 'Serviço',
      linha: 'Quem quer aprender a imprimir: consultoria para iniciante.',
      meta: 'POSICIONAR O DONO COMO QUEM ENSINA: o alvo é quem está começando e trava em calibração, material e erro de impressão.',
      regras: [
        'A postagem ensina algo de verdade e útil sozinha. Nada de isca vazia.',
        'Mostre domínio técnico concreto: camada, temperatura, adesão, bico.',
        'O CTA convida para conversa, não para orçamento de peça.',
        'Não prometa resultado em prazo nem ganho de dinheiro garantido.'
      ],
      evita: 'Parecer anúncio. Aqui a autoridade vende, não o preço.'
    },
    seguidor: {
      rot: 'Ganhar seguidores', ico: '📈', tag: 'Audiência',
      linha: 'A pessoa salva, comenta e segue. Não precisa comprar.',
      meta: 'CONVERTER VISITANTE EM SEGUIDOR: o objetivo é ser salvo e seguido, não vender.',
      regras: [
        'Entregue algo que dá vontade de GUARDAR: dica, lista, comparação, número.',
        'Feche com pergunta que puxa comentário.',
        'Peça o follow UMA vez, no fim. Nunca no começo.',
        'Zero preço. Zero link de loja.'
      ],
      evita: 'Parecer catálogo. Catálogo não faz ninguém seguir.'
    },
    autoridade: {
      rot: 'Mostrar domínio', ico: '🏆', tag: 'Confiança',
      linha: 'Prova técnica: número, processo, comparação. Dá credibilidade.',
      meta: 'PROVAR COMPETÊNCIA TÉCNICA: quem lê tem que pensar "essa pessoa sabe o que faz".',
      regras: [
        'Um número real por slide: horas, camadas, gramas, tolerância.',
        'Explique o porquê, não só o que. "0,2 mm de camada porque..."',
        'Admita limite: o que a impressão 3D não faz bem.',
        'Sem promessa e sem preço.'
      ],
      evita: 'Adjetivo no lugar de dado.'
    },
    presente: {
      rot: 'Vender presente', ico: '🎁', tag: 'Sazonal',
      linha: 'Datas e ocasiões: a pessoa está resolvendo um presente.',
      meta: 'RESOLVER UM PRESENTE: alguém precisa presentear e não sabe o quê.',
      regras: [
        'A pessoa que recebe é o centro, não a peça.',
        'Cite a ocasião concreta: aniversário, amigo secreto, nascimento.',
        'Mostre que resolve o problema do "presente que todo mundo dá".',
        'Fale de embalagem, retirada em cima da hora e envio.'
      ],
      evita: 'Ficha técnica. Quem procura presente não quer medida em cm.'
    },
    local: {
      rot: 'Puxar a Baixada', ico: '📍', tag: 'Local',
      linha: 'Nilópolis e região: quem valoriza comprar perto de casa.',
      meta: 'CRIAR PROXIMIDADE LOCAL: a pessoa tem que sentir que dá para buscar hoje, aqui do lado.',
      regras: [
        'Nomeie a região: Nilópolis, Baixada Fluminense, Rio de Janeiro.',
        'Retirada no estúdio é o argumento principal: sem frete, sem espera.',
        'Tom de vizinho, não de loja grande.',
        'Se falar de envio, deixe claro que o local leva vantagem.'
      ],
      evita: 'Falar como e-commerce nacional sem rosto.'
    },
    reativar: {
      rot: 'Reativar quem sumiu', ico: '🔁', tag: 'Retenção',
      linha: 'Fala com quem já comprou e não volta. Novidade e lembrança.',
      meta: 'TRAZER DE VOLTA QUEM JÁ CONHECE: a pessoa já comprou ou quase comprou e esfriou.',
      regras: [
        'Reconheça o vínculo: "quem já levou uma peça aqui".',
        'Traga novidade real, não repetição do que ela já viu.',
        'Ofereça motivo concreto para voltar: peça nova, reposição, combo.',
        'Nunca soe cobrança. Soe convite.'
      ],
      evita: 'Falar como se fosse a primeira vez da pessoa com a marca.'
    },
    bastidor: {
      rot: 'Mostrar os bastidores', ico: '🎬', tag: 'Afinidade',
      linha: 'O que ninguém vê: erro, fila, retrabalho, a mão lixando.',
      meta: 'GERAR AFINIDADE PELO REAL: mostrar o que dá errado humaniza e aproxima.',
      regras: [
        'Mostre um problema real, com nome e consequência.',
        'Nada de lição de moral. Conte o que aconteceu.',
        'O CTA é leve: seguir, comentar, conversar.',
        'Sem preço e sem catálogo.'
      ],
      evita: 'Final feliz forçado e frase de coach.'
    }
  };
  /* ============================================================
     4d. DATAS COMEMORATIVAS — tema pronto para o objetivo
     ------------------------------------------------------------
     Escolher a data é escolher o assunto. Clicar numa data aqui
     preenche o TEMA e marca o objetivo "Vender presente" (ou o
     que combina com ela). Não precisa lembrar de data nenhuma.
     ============================================================ */
  var DATAS = [
    { m: 1,  d: 1,  nome: 'Ano Novo',            ico: '🎉', objetivo: 'seguidor' },
    { m: 1,  d: 0,  nome: 'Janeiro Branco',      ico: '🤍', objetivo: 'bastidor' },
    { m: 2,  d: 0,  nome: 'Carnaval',            ico: '🎭', objetivo: 'seguidor' },
    { m: 3,  d: 8,  nome: 'Dia da Mulher',       ico: '💐', objetivo: 'presente' },
    { m: 3,  d: 15, nome: 'Dia do Consumidor',   ico: '🛒', objetivo: 'comprador' },
    { m: 4,  d: 0,  nome: 'Páscoa',              ico: '🐣', objetivo: 'presente' },
    { m: 5,  d: 0,  nome: 'Dia das Mães',        ico: '👩‍👧', objetivo: 'presente' },
    { m: 5,  d: 4,  nome: 'Star Wars Day',       ico: '⭐', objetivo: 'seguidor' },
    { m: 5,  d: 25, nome: 'Orgulho Nerd',        ico: '🎮', objetivo: 'seguidor' },
    { m: 6,  d: 12, nome: 'Dia dos Namorados',   ico: '💝', objetivo: 'presente' },
    { m: 7,  d: 20, nome: 'Dia do Amigo',        ico: '🤝', objetivo: 'presente' },
    { m: 8,  d: 0,  nome: 'Dia dos Pais',        ico: '👨‍👦', objetivo: 'presente' },
    { m: 8,  d: 11, nome: 'Dia do Estudante',    ico: '🎓', objetivo: 'consultoria' },
    { m: 9,  d: 7,  nome: 'Independência',       ico: '🇧🇷', objetivo: 'local' },
    { m: 9,  d: 0,  nome: 'Setembro Amarelo',    ico: '💛', objetivo: 'bastidor' },
    { m: 10, d: 12, nome: 'Dia das Crianças',    ico: '🧸', objetivo: 'presente' },
    { m: 10, d: 0,  nome: 'Outubro Rosa',        ico: '🎗️', objetivo: 'bastidor' },
    { m: 10, d: 31, nome: 'Halloween',           ico: '🎃', objetivo: 'seguidor' },
    { m: 11, d: 0,  nome: 'Novembro Azul',       ico: '💙', objetivo: 'bastidor' },
    { m: 11, d: 0,  nome: 'Black Friday',        ico: '🏷️', objetivo: 'comprador' },
    { m: 11, d: 20, nome: 'Consciência Negra',   ico: '✊🏾', objetivo: 'bastidor' },
    { m: 12, d: 3,  nome: 'Dia do 3D Printing',  ico: '🖨️', objetivo: 'autoridade' },
    { m: 12, d: 24, nome: 'Véspera de Natal',    ico: '🎄', objetivo: 'comprador' },
    { m: 12, d: 25, nome: 'Natal',               ico: '🎄', objetivo: 'presente' },
    { m: 12, d: 31, nome: 'Réveillon',           ico: '🥂', objetivo: 'seguidor' }
  ];
  /* Páscoa, Dia das Mães e dos Pais mudam de ano para ano */
  function pascoaDe(ano) {
    var a = ano % 19, b = Math.floor(ano / 100), c = ano % 100,
        d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
        g = Math.floor((b - f + 1) / 3),
        h = (19 * a + b - d - g + 15) % 30,
        i = Math.floor(c / 4), k = c % 4,
        l = (32 + 2 * e + 2 * i - h - k) % 7,
        m = Math.floor((a + 11 * h + 22 * l) / 451),
        mes = Math.floor((h + l - 7 * m + 114) / 31),
        dia = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(ano, mes - 1, dia);
  }
  function domingoN(ano, mes, n) {
    var d = new Date(ano, mes - 1, 1), c = 0;
    while (d.getMonth() === mes - 1) {
      if (d.getDay() === 0) { c++; if (c === n) return new Date(d); }
      d.setDate(d.getDate() + 1);
    }
    return null;
  }
  /* Black Friday = última sexta de novembro */
  function blackFriday(ano) {
    var d = new Date(ano, 11, 0);
    while (d.getDay() !== 5) d.setDate(d.getDate() - 1);
    return d;
  }
  /* devolve a lista do ano com data real e quantos dias faltam */
  function datasDoAno(ano) {
    var h = hojeBR ? new Date() : new Date();
    var zero = new Date(h.getFullYear(), h.getMonth(), h.getDate());
    var p = pascoaDe(ano);
    var out = [];
    DATAS.forEach(function (x) {
      var data = null;
      if (x.nome === 'Páscoa') data = p;
      else if (x.nome === 'Dia das Mães') data = domingoN(ano, 5, 2);
      else if (x.nome === 'Dia dos Pais') data = domingoN(ano, 8, 2);
      else if (x.nome === 'Black Friday') data = blackFriday(ano);
      else if (x.m === 1 && x.d === 0) data = new Date(ano, 0, 1);      /* mês inteiro */
      else if (x.d === 0) data = new Date(ano, x.m - 1, 1);             /* mês inteiro */
      else data = new Date(ano, x.m - 1, x.d);
      if (!data) return;
      var dias = Math.round((new Date(data.getFullYear(), data.getMonth(), data.getDate()) - zero) / 86400000);
      out.push({
        nome: x.nome, ico: x.ico, objetivo: x.objetivo,
        quando: 'dia ' + data.getDate() + '/' + (data.getMonth() + 1) +
                (x.d === 0 ? ' (mês todo)' : ''),
        dias: dias,
        passou: dias < 0
      });
    });
    /* ordena: os próximos primeiro, os que passaram no fim */
    out.sort(function (a, b) {
      if (a.passou !== b.passou) return a.passou ? 1 : -1;
      return a.dias - b.dias;
    });
    return out;
  }
  /* ============================================================
     4c. PLANO DE SLIDES — o que cada imagem carrega
     ------------------------------------------------------------
     A regra que o Igor pediu: se são poucas imagens, cada uma tem
     que se virar sozinha; se são muitas, o CTA fica só na última.
     Com 1 imagem: tudo + CTA.
     Com 2: conteúdo, depois CTA.
     Com 3+: conteúdo até o fim, CTA na última.
     ============================================================ */
  var PAPEIS = {
    gancho:    { rot: 'Gancho',    desc: 'Prender a atenção em 1 segundo.' },
    conteudo:  { rot: 'Conteúdo',  desc: 'Informação que faz sentido sozinha.' },
    prova:     { rot: 'Prova',     desc: 'Algo concreto: número, detalhe, comparação.' },
    virada:    { rot: 'Virada',    desc: 'O ponto que muda a cabeça de quem está vendo.' },
    origem:    { rot: 'Origem',    desc: 'De onde vem, quem faz, onde fica.' },
    cta:       { rot: 'CTA',       desc: 'O clique. Só um por conteúdo.' },
    cta_leve:  { rot: 'Gancho + CTA', desc: 'Tem que prender E pedir o clique na mesma imagem.' }
  };
  /* ordem em que os objetivos aparecem na tela (do mais usado ao menos) */
  var ORDEM_OBJETIVOS = ['comprador', 'visitante', 'seguidor', 'presente',
                         'consultoria', 'autoridade', 'local', 'reativar', 'bastidor'];
  /* conflito entre o que a pessoa quer e para onde manda o clique */
  function conflitoObjetivo(objetivoKey, ctaKey) {
    if (!objetivoKey || !ctaKey) return null;
    var pares = {
      'seguidor|loja': 'Você quer ganhar seguidor, mas manda o clique para a loja. O texto vai pedir compra — e quem só queria conteúdo não segue. Se a meta é seguir, use o destino "Seguir o perfil".',
      'seguidor|projeto': 'Objetivo é seguidor e o destino é enviar projeto. Isso pede uma decisão de compra cedo demais. Prefira "Seguir o perfil".',
      'seguidor|whats': 'Objetivo é seguidor e o destino é WhatsApp. Quem está conhecendo ainda não chama no zap. Prefira "Seguir o perfil".',
      'bastidor|loja': 'Bastidor é para criar afinidade, não para vender. Mandar para a loja corta o efeito. Deixe o CTA leve (seguir ou conversar).',
      'bastidor|projeto': 'Bastidor vende confiança, não orçamento. O clique na loja/projeto agora soa como propaganda.',
      'consultoria|loja': 'Consultoria é serviço, a loja é produto. Quem quer aprender não vai comprar peça. Use "WhatsApp".',
      'consultoria|projeto': 'Consultoria e envio de projeto disputam a mesma pessoa. Escolha um: ensinar ou orçar.',
      'autoridade|loja': 'Provar domínio funciona melhor levando a seguir ou conversar. Com clique na loja, vira anúncio e perde força.',
      'reativar|perfil': 'Para reativar quem já comprou, "seguir o perfil" não muda nada — a pessoa já te segue. Leve à loja ou ao WhatsApp.',
      'local|projeto': 'O argumento local é buscar pronto no estúdio. Enviar projeto fala de peça sob medida, que demora. Combine melhor com a loja.'
    };
    return pares[objetivoKey + '|' + ctaKey] || null;
  }
  /* distribui os papéis conforme a quantidade */
  function planoDeSlides(n, formato) {
    n = Math.max(1, Math.min(10, parseInt(n, 10) || 1));
    var p = [];
    if (n === 1) {
      p = [{ papel: 'cta_leve', nome: 'Tudo + CTA' }];
    } else if (n === 2) {
      p = [{ papel: 'gancho', nome: 'Conteúdo' },
           { papel: 'cta', nome: 'CTA' }];
    } else {
      /* 3 ou mais: gancho, miolo variado, CTA na última */
      p.push({ papel: 'gancho', nome: 'Gancho' });
      var miolo = n - 2;
      var seq = ['conteudo', 'prova', 'virada', 'origem', 'conteudo', 'prova', 'virada', 'origem'];
      for (var i = 0; i < miolo; i++) {
        p.push({ papel: seq[i % seq.length], nome: PAPEIS[seq[i % seq.length]].rot });
      }
      p.push({ papel: 'cta', nome: 'CTA' });
    }
    /* story e reels não têm "origem" no meio: encurta o miolo */
    if (formato === 'story' || formato === 'reels') {
      p = p.map(function (x) {
        return x.papel === 'origem' ? { papel: 'prova', nome: 'Prova' } : x;
      });
    }
    return p;
  }
  function descrevePlano(plano) {
    return plano.map(function (s, i) {
      return (i + 1) + '. ' + s.nome;
    }).join('  →  ');
  }
  /* ============================================================
     5. CATÁLOGO EMBUTIDO (fallback)
     ------------------------------------------------------------
     Buscado da API quando possível. Esta lista existe para o
     painel nunca abrir vazio se o Render estiver dormindo. São
     peças reais do catálogo, não inventadas.
     ============================================================ */
  var CATALOGO_BASE = [
    { nome: 'Mascote Urubu 3D', categoria: 'Colecionáveis', preco: 149.90, estoque: 1, material: 'PLA', altura: 27, largura: 20 },
    { nome: 'Mascote Cachorrão 3D', categoria: 'Colecionáveis', preco: 149.90, estoque: 1, material: 'PLA', altura: 25, largura: 13.8 },
    { nome: 'Mascote Guerreiro Espartano 3D', categoria: 'Colecionáveis', preco: 149.90, estoque: 0, material: 'PLA', altura: 28, largura: 15.5 },
    { nome: 'Estrela de Crochê 3D', categoria: 'Decoração', preco: 39.90, precoPromo: 29.90, estoque: 4, material: 'PLA' }
  ];
  /* ============================================================
     6. RECEITAS — o coração do laboratório
     ------------------------------------------------------------
     Cada receita é uma combinação que funciona: um tema que faz
     sentido, com o ângulo certo, no formato certo, para o CTA
     certo. Ao escolher, o painel já preenche tudo.
     Por que isso importa: hoje o usuário precisa adivinhar a
     combinação. Com receita, ele escolhe um resultado conhecido.
     ============================================================ */
  var RECEITAS = [
    {
      id: 'r-urubu',
      nome: 'A peça que mais sai',
      ico: '🔥',
      tema: 'O mascote mais pedido do estúdio',
      angulo: 'colecao',
      formato: 'feed',
      cta: 'loja',
      produto: 'Mascote Urubu 3D',
      porque: 'Colecionador responde a "todo mundo quer". Vende sozinho.'
    },
    {
      id: 'r-acabamento',
      nome: 'A mão que lixa',
      ico: '🖐️',
      tema: 'O acabamento manual de cada peça',
      angulo: 'bastidor',
      formato: 'reels',
      cta: 'perfil',
      produto: null,
      porque: 'Movimento real prende atenção. Cresce seguidor sem vender.'
    },
    {
      id: 'r-camadas',
      nome: 'As camadas visíveis',
      ico: '📐',
      tema: 'Por que dá para ver as camadas de impressão',
      angulo: 'erro',
      formato: 'feed',
      cta: 'loja',
      produto: null,
      porque: '"Isso parece defeito" é dúvida real. Quem explica, vende.'
    },
    {
      id: 'r-presente',
      nome: 'Presente fora do óbvio',
      ico: '🎁',
      tema: 'Presente para quem já tem tudo',
      angulo: 'presente',
      formato: 'feed',
      cta: 'loja',
      produto: null,
      porque: 'Busca real em novembro e dezembro. Sempre funciona.'
    },
    {
      id: 'r-nilopolis',
      nome: 'Feito aqui, na Baixada',
      ico: '📍',
      tema: 'O estúdio fica em Nilópolis e a peça sai daqui',
      angulo: 'bastidor',
      formato: 'story',
      cta: 'whats',
      produto: null,
      porque: 'Proximidade gera confiança. Forte no público local.'
    },
    {
      id: 'r-estante',
      nome: 'A peça na estante',
      ico: '🏠',
      tema: 'Como a peça muda um canto da casa',
      angulo: 'decoracao',
      formato: 'feed',
      cta: 'loja',
      produto: 'Estrela de Crochê 3D',
      porque: 'Decoração vende sem parecer venda. Alto salvamento.'
    },
    {
      id: 'r-horas',
      nome: 'Quantas horas levou',
      ico: '⏱️',
      tema: 'O tempo real de impressão de uma peça',
      angulo: 'numero',
      formato: 'reels',
      cta: 'perfil',
      produto: null,
      porque: 'Número concreto gera comentário e compartilhamento.'
    },
    {
      id: 'r-projeto',
      nome: 'Da ideia à peça',
      ico: '✏️',
      tema: 'A pessoa manda um desenho e recebe a peça',
      angulo: 'processo',
      formato: 'feed',
      cta: 'projeto',
      produto: null,
      porque: 'Explica o serviço sob medida, que quase ninguém entende.'
    }
  ];
  /* ============================================================
     7. GANCHOS — primeiras linhas que param o scroll
     ------------------------------------------------------------
     Duas camadas:
     - GANCHOS_GERAIS: valem para qualquer tema.
     - GANCHOS_ANGULO: escritos para um ângulo específico, que é
       o que faz a primeira linha casar com o assunto de verdade.
     O gerador usa primeiro os do ângulo escolhido.
     ============================================================ */
  var GANCHOS = {
    curiosidade: ['Ninguém faz isso à mão. Vem ver.', 'Isso levou 14 horas. E não é o mais demorado.', 'Tem um detalhe aqui que só quem imprime vê.', 'A peça que ninguém pede, mas todo mundo quer.'],
    dor: ['Procurou presente e não achou nada?', 'Aquele presente genérico de novo?', 'Já comprou algo que não tinha nada a ver com você?'],
    prova: ['Cliente pediu. Nós imprimimos. Olha o resultado.', 'Três pessoas pediram a mesma peça essa semana.', 'Saiu daqui ontem. Já está na casa de alguém.'],
    contraste: ['Não é comprado pronto. É feito pra você.', 'Não é importado. É feito aqui em Nilópolis.', 'Não é igual. É único.'],
    lista: ['3 coisas que ninguém te conta sobre impressão 3D.', 'O que faz uma peça durar anos.', 'Dois erros que estragam a peça.'],
    pergunta: ['Qual dessas você levaria?', 'Você daria isso de presente?', 'Você sabe o que é isso?'],
    numero: ['14 horas de impressão. Uma peça.', '0,2 mm por camada. 340 camadas.', 'Um quilo de filamento vira isso.']
  };
  /* ganchos escritos para o ângulo — a primeira linha combina */
  var GANCHOS_ANGULO = {
    produto: [
      'Essa saiu da mesa hoje.',
      'Olha o acabamento de perto.',
      'Uma peça. Nenhuma igual.'
    ],
    processo: [
      'Começou como um arquivo na tela.',
      'Isso levou 14 horas de impressora.',
      'Antes de ficar pronto, passou por aqui.'
    ],
    presente: [
      'Presente que ninguém espera.',
      'Ela abriu e não sabia o que era.',
      'Não é o presente de sempre.'
    ],
    colecao: [
      'A estante pediu mais uma.',
      'Quem junta, entende.',
      'Essa é a que faltava na série.'
    ],
    decoracao: [
      'Mudou o canto inteiro da sala.',
      'Um objeto muda o ambiente.',
      'Fica bem onde você não espera.'
    ],
    erro: [
      'Não é defeito. É a camada.',
      'Se a peça soltou, foi isso.',
      'Todo mundo erra aqui na primeira.'
    ],
    bastidor: [
      'Ninguém vê essa parte.',
      'A fila de hoje tinha 4 peças.',
      'Deu errado. Refiz inteiro.'
    ],
    numero: [
      '340 camadas. Uma peça.',
      '14 horas. 87 gramas. Uma.',
      '0,2 mm por vez, até ficar pronto.'
    ]
  };
  /* junta os dois, do ângulo primeiro */
  function ganchosDoAngulo(anguloKey) {
    return (GANCHOS_ANGULO[anguloKey] || []).concat(
      Object.keys(GANCHOS).reduce(function (acc, k) {
        return acc.concat(GANCHOS[k]);
      }, [])
    );
  }
  /* ============================================================
     8. UTILITÁRIOS
     ============================================================ */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function brl(n) {
    return 'R$ ' + Number(n || 0).toFixed(2).replace('.', ',');
  }
  function normaliza(s) {
    return String(s || '').toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function hojeBR() {
    var d = new Date();
    var semana = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
    return d.getDate() + '/' + (d.getMonth() + 1) + '/' + d.getFullYear() + ' (' + semana[d.getDay()] + ')';
  }
  /* ============================================================
     9. CATÁLOGO — busca com fallback
     ============================================================ */
  var catalogoCache = null;
  function normalizarProduto(p) {
    return {
      id: p.id || null,
      slug: p.slug || '',
      nome: p.nome || '',
      categoria: p.categoria || '',
      preco: Number(p.preco || 0),
      precoPromo: p.promo && p.precoPromo ? Number(p.precoPromo) : null,
      estoque: Number(p.estoque || 0),
      material: p.material || 'PLA',
      altura: p.altura ? Number(p.altura) : null,
      largura: p.largura ? Number(p.largura) : null,
      imagem: (p.imagens && p.imagens.length) ? p.imagens[0] : '',
      imagens: (p.imagens || []).slice(),
      vezes: p.vezesUsado || 0
    };
  }
  function carregarCatalogo(forcar) {
    if (catalogoCache && !forcar) return Promise.resolve(catalogoCache);
    return fetch('https://meu3dlabs-backend.onrender.com/api/loja/produtos', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        var lista = (d && d.produtos) ? d.produtos : null;
        if (!lista || !lista.length) throw new Error('vazio');
        catalogoCache = lista.map(normalizarProduto);
        return catalogoCache;
      })
      .catch(function () {
        /* API fora do ar: usa o embutido, marcado como tal */
        catalogoCache = CATALOGO_BASE.map(normalizarProduto);
        catalogoCache.parcial = true;
        return catalogoCache;
      });
  }
  function buscarProduto(nome) {
    if (!catalogoCache || !nome) return null;
    var alvo = normaliza(nome);
    for (var i = 0; i < catalogoCache.length; i++) {
      if (normaliza(catalogoCache[i].nome) === alvo) return catalogoCache[i];
    }
    for (i = 0; i < catalogoCache.length; i++) {
      if (normaliza(catalogoCache[i].nome).indexOf(alvo) !== -1) return catalogoCache[i];
    }
    return null;
  }
  /* ============================================================
     10. HISTÓRICO — o que já foi publicado
     ------------------------------------------------------------
     Guarda tema e gancho usados. O gerador consulta para não
     repetir. Fica no navegador (localStorage), sem backend novo.
     ============================================================ */
  var CHAVE_HIST = 'm3d_lab_hist_v1';
  function lerHistorico() {
    try {
      var l = JSON.parse(global.localStorage.getItem(CHAVE_HIST) || '[]');
      return Array.isArray(l) ? l : [];
    } catch (e) { return []; }
  }
  function gravarHistorico(l) {
    try {
      global.localStorage.setItem(CHAVE_HIST, JSON.stringify(l.slice(0, 300)));
    } catch (e) { /* navegador sem storage: segue sem histórico */ }
  }
  function registrarUso(reg) {
    var l = lerHistorico();
    l.unshift({
      id: Date.now() + '-' + Math.floor(Math.random() * 9999),
      quando: new Date().toISOString(),
      tema: reg.tema || '',
      temaChave: normaliza(reg.tema || ''),
      angulo: reg.angulo || '',
      formato: reg.formato || '',
      cta: reg.cta || '',
      produto: reg.produto || '',
      gancho: reg.gancho || '',
      receita: reg.receita || ''
    });
    gravarHistorico(l);
    return l[0];
  }
  /* quantas vezes um tema já foi usado nos últimos N dias */
  function temaUsado(chaveTema, dias) {
    if (!chaveTema) return 0;
    var limite = Date.now() - (dias || 90) * 86400000;
    var l = lerHistorico(), n = 0;
    for (var i = 0; i < l.length; i++) {
      if (new Date(l[i].quando).getTime() < limite) continue;
      if (l[i].temaChave === chaveTema) n++;
    }
    return n;
  }
  function ganchoUsado(texto) {
    if (!texto) return false;
    var alvo = normaliza(texto), l = lerHistorico();
    for (var i = 0; i < l.length; i++) {
      if (normaliza(l[i].gancho) === alvo) return true;
    }
    return false;
  }
  /* produto mais usado nas últimas publicações — para variar */
  function produtosRecentes(limite) {
    var l = lerHistorico(), out = [];
    for (var i = 0; i < l.length && out.length < (limite || 5); i++) {
      if (l[i].produto) out.push(l[i].produto);
    }
    return out;
  }
  /* ============================================================
     11. CONTEXTO — junta tudo que o prompt precisa saber
     ------------------------------------------------------------
     Uma função só, que devolve um objeto com a decisão completa.
     Assim o texto do prompt e a tela mostram a mesma coisa.
     ============================================================ */
  function montarContexto(escolha) {
    var e = escolha || {};
    var ang = ANGULOS[e.angulo] || ANGULOS.produto;
    var fmt = FORMATOS[e.formato] || FORMATOS.feed;
    var cta = CTAS[e.cta] || CTAS.loja;
    var obj = OBJETIVOS[e.objetivo] || null;
    var prod = e.produto ? (typeof e.produto === 'string' ? buscarProduto(e.produto) : e.produto) : null;
    /* várias peças selecionadas (array). Uma delas pode ser a
       "principal", que vira o destaque do slide 1. */
    var prods = [];
    if (Array.isArray(e.produtos)) {
      prods = e.produtos.filter(Boolean);
    } else if (prod) {
      prods = [prod];
    }
    if (!prod && prods.length) prod = prods[0];
    var tema = String(e.tema || '').trim();
    if (!tema && prod) tema = 'A peça ' + prod.nome;
    if (!tema) tema = 'Um tema livre do estúdio';
    return {
      tema: tema,
      temaChave: normaliza(tema),
      angulo: ang.rot, anguloKey: e.angulo || 'produto', anguloLinha: ang.linha,
      anguloEvita: ang.evita,
      objetivo: obj ? obj.rot : '', objetivoKey: e.objetivo || '',
      objetivoMeta: obj ? obj.meta : '',
      objetivoRegras: obj ? obj.regras : [],
      objetivoEvita: obj ? obj.evita : '',
      formato: fmt.rot, formatoKey: e.formato || 'feed', formatoLinha: fmt.linha,
      formatoAspect: fmt.aspect, formatoSlides: (e.slides || fmt.slides),
      cta: cta.rot, ctaKey: e.cta || 'loja', ctaUrl: cta.url,
      ctaVerbo: cta.verbo, ctaFoco: cta.foco, ctaProibido: cta.proibido,
      ctaFrases: cta.frases || [],
      produto: prod,
      produtos: prods,
      gancho: e.gancho || '',
      observacao: String(e.observacao || '').trim(),
      textosSlides: String(e.textosSlides || ''),
      ajustes: Array.isArray(e.ajustes) ? e.ajustes : [],
      receita: e.receita || '',
      vezesUsado: temaUsado(normaliza(tema), 90),
      plano: planoDeSlides((e.slides || fmt.slides), e.formato || 'feed')
    };
  }
  /* ============================================================
     12. O PROMPT
     ------------------------------------------------------------
     Diferente do admin antigo, que entrega dois prompts separados
     (copy e imagem), aqui é UM só: as IAs atuais (ChatGPT, Gemini,
     Claude) trabalham melhor com um pedido completo e coerente.
     A imagem é descrita no mesmo texto, na ordem do carrossel.
     ============================================================ */
  function gerarPrompt(ctx) {
    var L = [];
    var c = ctx;
    L.push('Você é o social media, redator e diretor de arte da ' + MARCA.nome + '.');
    L.push('Vai produzir UM conteúdo completo de ' + c.formato + '.');
    L.push('');
    L.push('Este pedido é a ETAPA 1 de 2. Agora você escreve o roteiro.');
    L.push('Logo depois eu vou te enviar a foto da peça com um segundo pedido,');
    L.push('e aí você cria a imagem JÁ COM ESSE TEXTO APLICADO nela.');
    L.push('Então escreva pensando em como cada texto vai caber na imagem.');
    L.push('');
    /* ---- como escrever: no COMEÇO, com peso ---- */
    var ajB = blocoAjustes(c.ajustes);
    if (ajB.length) ajB.forEach(function (l) { L.push(l); });
    /* ---- a marca ---- */
    L.push('=== A MARCA ===');
    L.push('Nome: ' + MARCA.nome + '  ·  Site: ' + MARCA.site);
    L.push('Estúdio próprio em ' + MARCA.cidade + '/' + MARCA.estado + '.');
    L.push('Instagram: ' + MARCA.instagram + '  ·  WhatsApp: ' + MARCA.whatsapp);
    L.push('');
    L.push('Fatos que você PODE usar:');
    MARCA.fatos.forEach(function (f) { L.push('- ' + f); });
    L.push('');
    L.push('NUNCA faça isso:');
    MARCA.proibido.forEach(function (f) { L.push('- ' + f); });
    L.push('');
    L.push('Tom de voz:');
    MARCA.tom.forEach(function (f) { L.push('- ' + f); });
    L.push('');
    L.push('Data de hoje: ' + hojeBR());
    L.push('');
    /* ---- o tema ---- */
    L.push('=== O TEMA DESTA PEÇA ===');
    L.push(c.tema);
    if (c.vezesUsado > 0) {
      L.push('');
      L.push('ATENÇÃO: este tema já foi abordado ' + c.vezesUsado +
             ' vez' + (c.vezesUsado === 1 ? '' : 'es') + ' antes.');
      L.push('Escolha um enfoque DIFERENTE. Não repita o mesmo argumento.');
    }
    if (c.produtos && c.produtos.length) {
      L.push('');
      if (c.produtos.length === 1) {
        var p1 = c.produtos[0];
        L.push('Peça em destaque do catálogo real:');
        L.push('- Nome: ' + p1.nome);
        L.push('- Categoria: ' + p1.categoria);
        L.push('- Preço: ' + brl(p1.precoPromo || p1.preco) +
               (p1.precoPromo ? ' (promoção, de ' + brl(p1.preco) + ')' : ''));
        if (p1.altura) {
          L.push('- Dimensões: ' + p1.altura + ' cm de altura' +
                 (p1.largura ? ' x ' + p1.largura + ' cm de largura' : ''));
        }
        L.push('- Material: ' + p1.material);
        L.push('- Estoque: ' + (p1.estoque > 0 ? p1.estoque + ' unidade(s) pronta(s)' : 'esgotado — não ofereça para venda imediata'));
        L.push('');
        L.push('Use os dados acima EXATAMENTE como estão. Não arredonde preço,');
        L.push('não invente medidas e não prometa estoque que não existe.');
        L.push('');
        L.push('IMAGEM: a foto desta peça será usada como está, sem geração.');
        L.push('Descreva cenas que a foto real possa ilustrar, não um objeto novo.');
      } else {
        L.push('Peças do catálogo real que aparecem neste conteúdo:');
        c.produtos.forEach(function (p, i) {
          L.push((i + 1) + '. ' + p.nome +
                 ' — ' + brl(p.precoPromo || p.preco) +
                 (p.altura ? ' — ' + p.altura + ' cm' : '') +
                 (p.estoque > 0 ? ' — ' + p.estoque + ' em estoque' : ' — esgotado'));
        });
        L.push('');
        L.push('Use os dados EXATAMENTE como estão: nome, preço e medida.');
        L.push('Não arredonde, não invente e não prometa estoque inexistente.');
        L.push('');
        L.push('AS IMAGENS SÃO AS FOTOS REAIS DESSAS PEÇAS — serão usadas sem');
        L.push('geração. No texto, distribua as peças entre os slides em vez de');
        L.push('falar de todas em cada um. Se uma estiver esgotada, não ofereça.');
      }
    }
    if (c.observacao) {
      L.push('');
      L.push('Instrução extra do dono da marca (prioridade alta):');
      L.push('" ' + c.observacao + ' "');
    }
    L.push('');
    /* ---- o ângulo ---- */
    L.push('=== ÂNGULO CRIATIVO ===');
    L.push(c.angulo + ' — ' + c.anguloLinha);
    L.push('Não faça: ' + c.anguloEvita);
    L.push('');
    /* ---- o objetivo ---- */
    if (c.objetivo) {
      L.push('=== O OBJETIVO DESTA POSTAGEM (o mais importante) ===');
      L.push(c.objetivo.toUpperCase());
      L.push(c.objetivoMeta);
      L.push('');
      L.push('Para conseguir isso, siga estas regras:');
      c.objetivoRegras.forEach(function (r) { L.push('- ' + r); });
      L.push('O que estraga este objetivo: ' + c.objetivoEvita);
      L.push('');
      L.push('Se o objetivo e o CTA parecerem em conflito, o OBJETIVO manda.');
      L.push('Ex.: se o objetivo é ganhar seguidor, não coloque preço, mesmo');
      L.push('que o destino escolhido seja a loja.');
      L.push('');
    }
    /* ---- o destino ---- */
    L.push('=== DESTINO DO CLIQUE ===');
    L.push(c.cta + '  →  ' + c.ctaUrl);
    L.push('Botão: "' + c.ctaVerbo + '"');
    L.push(c.ctaFoco);
    L.push('REGRA DURA: ' + c.ctaProibido);
    if (c.ctaFrases && c.ctaFrases.length) {
      L.push('');
      L.push('Exemplos de frase que funcionam PARA ESTE destino');
      L.push('(use como referência de tom, não copie todas):');
      c.ctaFrases.forEach(function (f) { L.push('- "' + f + '"'); });
    }
    L.push('');
    /* ---- gancho ---- */
    if (c.gancho) {
      L.push('=== GANCHO DEFINIDO (use este) ===');
      L.push('"' + c.gancho + '"');
      L.push('');
    }
    /* ---- entrega por formato ---- */
    L.push('=== O QUE ENTREGAR ===');
    L.push('Formato: ' + c.formato + ' · ' + c.formatoAspect);
    L.push('');
    if (c.formatoKey === 'feed' || c.formatoKey === 'story') {
      var nS = c.formatoSlides || (c.formatoKey === 'feed' ? 7 : 3);
      var plano = c.plano || planoDeSlides(nS, c.formatoKey);
      var ehStory = (c.formatoKey === 'story');
      L.push('Entregue 2 partes, nesta ordem.');
      L.push('');
      L.push('--- PARTE 1 — TEXTO DE CADA ' + (ehStory ? 'STORY' : 'SLIDE') + ' ---');
      L.push('São ' + nS + ' no total. O papel de cada um está definido abaixo:');
      L.push('o texto tem que cumprir AQUELE papel, não ser uma frase solta.');
      L.push('');
      plano.forEach(function (sl, i) {
        var pap = PAPEIS[sl.papel] || PAPEIS.conteudo;
        var ultimo = (i === nS - 1);
        L.push((ehStory ? 'STORY ' : 'SLIDE ') + (i + 1) + ' · ' + sl.nome.toUpperCase() +
               ' — ' + pap.desc);
        if (ehStory) {
          L.push('  FRASE: ' + (ultimo
            ? '(até 7 palavras + botão "' + c.ctaVerbo + '")'
            : '(máximo 6 palavras)'));
          L.push('  ADESIVO: ' + (ultimo
            ? 'link'
            : '(enquete, quiz, emoji slider, caixinha ou nenhum)'));
          L.push('  APOIO: ' + (ultimo
            ? 'botão "' + c.ctaVerbo + '" → ' + c.ctaUrl
            : '(as opções, se for enquete ou quiz)'));
        } else {
          L.push('  TÍTULO: ' + (ultimo
            ? '(até 6 palavras)' : '(até 8 palavras — é o que se lê em 1 segundo)'));
          L.push('  APOIO: (até 14 palavras — complementa o título, não repete)');
          if (ultimo) L.push('  CTA: botão "' + c.ctaVerbo + '" → ' + c.ctaUrl);
        }
        L.push('');
      });
      L.push('REGRA DA QUANTIDADE — o mais importante desta parte:');
      if (nS === 1) {
        L.push('Só existe UMA imagem. Ela tem que fazer o trabalho inteiro:');
        L.push('prender a atenção, entregar a informação principal E pedir o');
        L.push('clique. Texto curto, com o CTA dentro dele.');
        L.push('Nada de continua no proximo: nao existe proximo.');
      } else if (nS === 2) {
        L.push('São DUAS imagens. A primeira é conteúdo puro (prende e informa).');
        L.push('O CTA aparece SÓ na segunda. A primeira NÃO pede clique.');
      } else {
        L.push('São ' + nS + ' imagens. O CTA aparece SÓ na última.');
        L.push('Da primeira até a penúltima, cada uma entrega UMA informação');
        L.push('completa e interessante por si só — quem parar no meio já');
        L.push('aprendeu algo. Nenhuma delas pede clique.');
      }
      L.push('');
      L.push('NÃO descreva a imagem aqui. A imagem é a etapa 2 e vai usar a');
      L.push('foto real da peça. Aqui só o texto.');
      L.push('');
      if (ehStory) {
        L.push('--- PARTE 2 — HORÁRIOS ---');
        L.push('Horário para cada um dos ' + nS + ' stories (ex.: 09h, 12h30, 19h)');
        L.push('e o motivo de cada escolha.');
      } else {
        L.push('--- PARTE 2 — LEGENDA E HASHTAGS ---');
        L.push('LEGENDA:');
        L.push('- Primeira linha é o gancho, antes do "ver mais".');
        L.push('- 3 a 5 parágrafos de no máximo 2 linhas.');
        L.push('- CTA explícito: ' + c.ctaVerbo + ' → ' + c.ctaUrl);
        L.push('- Uma pergunta que gere comentário.');
        L.push('- Pedido para salvar.');
        L.push('');
        L.push('HASHTAGS: 25 a 30, misturando:');
        L.push('- 4 amplas (impressao3d, 3dprinting)');
        L.push('- 8 de nicho (colecionavel, chaveiro3d, decoracao3d)');
        L.push('- 6 de intenção de compra (presenteoriginal, personalizado)');
        L.push('- 4 locais (nilopolis, riodejaneiro, baixadefluminense)');
        L.push('- o restante ligado ao tema');
      }
    } else if (c.formatoKey === 'reels') {
      L.push('Entregue 3 partes, nesta ordem.');
      L.push('');
      L.push('--- PARTE 1 — ROTEIRO DE 15 a 30 SEGUNDOS ---');
      L.push('Em tabela, com coluna de tempo:');
      L.push('0-3s  | IMAGEM: (o que aparece)  | FALA/TEXTO: (até 8 palavras)');
      L.push('3-8s  | IMAGEM: (...)             | FALA/TEXTO: (...)');
      L.push('8-15s | IMAGEM: (...)             | FALA/TEXTO: (...)');
      L.push('15-25s| IMAGEM: (...)             | FALA/TEXTO: (...)');
      L.push('25-30s| CTA: "' + c.ctaVerbo + '" → ' + c.ctaUrl);
      L.push('');
      L.push('--- PARTE 2 — DESCRIÇÃO DE IMAGEM ---');
      L.push('Em inglês, 3 ou 4 planos para gerar. Vertical 9:16,');
      L.push('fundo escuro, iluminação lateral. Terminar com');
      L.push('"no text, no logo, no watermark".');
      L.push('');
      L.push('--- PARTE 3 — CAPA E ÁUDIO ---');
      L.push('Legenda do Reels (2 parágrafos curtos + CTA).');
      L.push('10 hashtags.');
      L.push('Sugestão de áudio: tipo de música e ritmo, sem indicar faixa protegida.');
    } else {
      L.push('Entregue 2 partes, nesta ordem.');
      L.push('');
      L.push('--- PARTE 1 — POST DE BLOG ---');
      L.push('TÍTULO: (máx. 160 caracteres, direto, sem clickbait)');
      L.push('RESUMO: (100 a 300 caracteres — é a meta description)');
      L.push('CATEGORIA: (uma de: novidade, materiais, manutencao, precos, bastidores, iniciante)');
      L.push('CONTEÚDO: (800 a 1400 palavras, HTML simples com <p>, <h2>,');
      L.push('           <h3>, <strong>, <ul><li> e <a href>)');
      L.push('');
      L.push('Estrutura: abertura em 2 parágrafos curtos; 3 a 4 <h2>;');
      L.push('pelo menos uma lista <ul>; fechamento com CTA');
      L.push('"' + c.ctaVerbo + '" → ' + c.ctaUrl);
      L.push('');
      L.push('--- PARTE 2 — IMAGEM DE CAPA ---');
      L.push('Descrição em inglês, horizontal 16:9, pronta para gerador.');
      L.push('Terminar com "no text, no logo, no watermark".');
    }
    L.push('');
    L.push('=== REGRAS FINAIS ===');
    L.push('- Português do Brasil.');
    L.push('- Não citar personagens, franquias ou marcas de terceiros.');
    L.push('- Não repetir título nem argumento de publicação anterior.');
    L.push('- Se faltar informação, não invente: escreva o texto sem ela.');
    L.push('');
    L.push('Entregue o conteúdo pronto, não um plano de como fazer.');
    L.push('');
    L.push('=== O QUE ACONTECE DEPOIS DESTA RESPOSTA ===');
    L.push('Depois de você entregar este roteiro, eu vou te enviar:');
    L.push('1. a foto real da peça;');
    L.push('2. um segundo pedido, que vai usar EXATAMENTE os textos que você');
    L.push('   escreveu aqui, slide por slide, como texto a ser aplicado');
    L.push('   dentro de cada imagem.');
    L.push('');
    L.push('Por isso: escreva os textos já no tamanho em que vão aparecer na');
    L.push('imagem. Frase de título curta. Nada de parágrafo no título.');
    L.push('E não se preocupe em descrever a imagem agora — a imagem vem na');
    L.push('etapa 2, com a foto real.');
    L.push('');
    L.push('Se quiser, termine confirmando que está pronto para a etapa 2.');
    return L.join('\n');
  }
  /* ============================================================
     12b. MAPA DE SLIDES
     ------------------------------------------------------------
     Liga cada slide a uma peça real, com a foto que vai nele.
     É o que permitiria gerar as imagens sem IA: a foto existe.
     Com várias peças, distribui uma por slide e repete no fim.
     ============================================================ */
  function gerarMapaSlides(ctx) {
    var total = ctx.formatoSlides || 1;
    var prods = ctx.produtos || [];
    var planos = planosDoFormato(ctx.formatoKey);
    var mapa = [];
    for (var i = 0; i < total; i++) {
      var p = prods.length ? prods[i % prods.length] : null;
      /* o plano de enquadramento evita a repetição da mesma foto */
      var plano = planos[i % planos.length];
      var foto = '';
      if (p) {
        /* 'inteira' usa a segunda foto quando ela existe */
        if (plano === 'inteira' && p.imagens && p.imagens.length > 1) {
          foto = p.imagens[1];
        } else {
          foto = p.imagem || (p.imagens && p.imagens[0]) || '';
        }
      }
      var rec = RECORTES[plano] || RECORTES.cheia;
      var pl = (ctx.plano && ctx.plano[i]) || null;
      mapa.push({
        numero: i + 1,
        total: total,
        papel: pl ? pl.papel : '',
        papelNome: pl ? pl.nome : '',
        produto: p,
        foto: foto,
        plano: plano,
        recorte: rec,
        rotulo: p ? p.nome : '',
        descricao: (p ? p.nome + ' · ' : '') + rec.rotulo
      });
    }
    return mapa;
  }
  /* ============================================================
     12c. PLANOS DE ENQUADRAMENTO
     ------------------------------------------------------------
     O PROBLEMA: um carrossel de 7 slides com a mesma foto repetida
     não funciona. Fica monótono e o leitor para de deslizar.
     A SOLUÇÃO: a mesma peça em enquadramentos diferentes. Uma foto
     rende 3 ou 4 slides visualmente distintos sem inventar nada e
     sem gastar crédito. É como uma revista faz com o mesmo produto.
     planos:
       cheia   → a peça inteira, para conhecer
       rosto   → close no detalhe do topo (cria intimidade)
       base    → detalhe do acabamento (prova qualidade)
       angulo  → vista de cima/baixo (mostra volume)
       inteira → foto 2 (contexto real, se existir)
       livre   → fundo desenhado + peça recortada (se tiver recorte)
     ============================================================ */
  var PLANOS_POR_SLIDE = {
    feed:  ['cheia', 'rosto', 'base', 'inteira', 'angulo', 'cheia', 'base'],
    story: ['cheia', 'rosto', 'base'],
    reels: ['cheia', 'rosto', 'base'],
    blog:  ['cheia']
  };
  /* caixa relativa de recorte por plano (x, y, largura, altura em 0-1) */
  var RECORTES = {
    cheia:  { x: 0.00, y: 0.00, w: 1.00, h: 1.00, rotulo: 'peça inteira' },
    rosto:  { x: 0.06, y: 0.02, w: 0.88, h: 0.42, rotulo: 'detalhe do topo' },
    base:   { x: 0.08, y: 0.56, w: 0.84, h: 0.42, rotulo: 'acabamento da base' },
    angulo: { x: 0.14, y: 0.10, w: 0.72, h: 0.76, rotulo: 'vista aproximada' }
  };
  /* devolve o plano de enquadramento de cada slide */
  function planosDoFormato(formatoKey) {
    return (PLANOS_POR_SLIDE[formatoKey] || PLANOS_POR_SLIDE.feed).slice();
  }
  /* ============================================================
     13. GERAR VARIANTES — 3 opções de uma vez
     ------------------------------------------------------------
     Em vez de pedir um e não gostar, pede 3 ganchos e escolhe.
     É o que mais economiza tempo no dia a dia.
     ============================================================ */
  function gerarGanchos(ctx, quantidade) {
    var n = quantidade || 3;
    var out = [];
    /* 1) os ganchos escritos para este ângulo têm prioridade */
    var doAngulo = GANCHOS_ANGULO[ctx.anguloKey] || [];
    for (var i = 0; i < doAngulo.length && out.length < n; i++) {
      if (ganchoUsado(doAngulo[i])) continue;
      out.push({ texto: doAngulo[i], categoria: ctx.anguloKey, propria: true });
    }
    /* 2) completa com as categorias gerais que combinam com o ângulo */
    var preferidas = {
      numero: ['numero', 'curiosidade'],
      erro: ['dor', 'curiosidade'],
      colecao: ['prova', 'pergunta'],
      presente: ['dor', 'pergunta'],
      decoracao: ['pergunta', 'contraste'],
      bastidor: ['prova', 'curiosidade'],
      processo: ['curiosidade', 'numero'],
      produto: ['contraste', 'prova']
    }[ctx.anguloKey] || [];
    var todas = ['curiosidade', 'contraste', 'numero', 'pergunta', 'dor', 'prova', 'lista'];
    var ordem = preferidas.concat(todas.filter(function (c) {
      return preferidas.indexOf(c) === -1;
    }));
    for (i = 0; i < ordem.length && out.length < n; i++) {
      var lista = GANCHOS[ordem[i]] || [];
      for (var j = 0; j < lista.length && out.length < n; j++) {
        if (ganchoUsado(lista[j])) continue;
        var jaTem = out.some(function (o) { return o.texto === lista[j]; });
        if (jaTem) continue;
        out.push({ texto: lista[j], categoria: ordem[i] });
      }
    }
    /* 3) se o histórico consumiu tudo, libera o que já foi usado */
    if (out.length < n) {
      var fallback = doAngulo.concat(
        ordem.reduce(function (acc, k) { return acc.concat(GANCHOS[k] || []); }, [])
      );
      for (i = 0; i < fallback.length && out.length < n; i++) {
        var repetido = out.some(function (o) { return o.texto === fallback[i]; });
        if (!repetido) out.push({ texto: fallback[i], categoria: 'repetido' });
      }
    }
    return out.slice(0, n);
  }
  /* ============================================================
     14. AFINAR O PROMPT — sem reescrever tudo
     ------------------------------------------------------------
     Um botão que acrescenta uma instrução ao prompt já gerado,
     em vez de obrigar a escolher tudo de novo.
     ============================================================ */
  var AJUSTES = {
    mais_curto: { rot: 'Mais curto', ico: '✂️', linha: 'Reduza: no máximo 5 palavras por slide e 2 parágrafos na legenda.' },
    mais_tecnico: { rot: 'Mais técnico', ico: '🔬', linha: 'Use termos técnicos corretos (camada, filamento, PLA, bico, mesa) sem explicar o óbvio.' },
    mais_emocional: { rot: 'Mais emocional', ico: '💗', linha: 'Puxe pelo afeto: quem recebe a peça, o momento, a lembrança. Menos ficha técnica.' },
    mais_vendedor: { rot: 'Mais vendedor', ico: '💰', linha: 'Deixe a oferta mais explícita: o que a pessoa ganha, o preço, e o botão. Sem enrolar.' },
    sem_cliche: { rot: 'Sem clichê', ico: '🚫', linha: 'Proíba: "transforme", "eleve", "desbloqueie", "mergulhe", "vamos juntos", "incrível".' },
    informal: { rot: 'Mais informal', ico: '😄', linha: 'Escreva como numa conversa de WhatsApp: gíria leve, frase solta, sem formalidade.' },
    storytelling: { rot: 'Contar uma história', ico: '📖', linha: 'Estruture como história: situação, problema, virada, resultado. Com alguém concreto.' },
    dados: { rot: 'Com números', ico: '🔢', linha: 'Inclua pelo menos dois números concretos reais (horas, camadas, gramas, cm).' }
  };
  function aplicarAjustes(prompt, chaves) {
    if (!chaves || !chaves.length) return prompt;
    var linhas = chaves.map(function (k) {
      var a = AJUSTES[k];
      return a ? '- ' + a.rot + ': ' + a.linha : null;
    }).filter(Boolean);
    if (!linhas.length) return prompt;
    return prompt + '\n\n=== AJUSTES PEDIDOS PELO DONO ===\n' + linhas.join('\n');
  }
  /* os ajustes como bloco de PRIORIDADE, para ir no começo */
  function blocoAjustes(chaves) {
    if (!chaves || !chaves.length) return [];
    var linhas = chaves.map(function (k) {
      var a = AJUSTES[k];
      return a ? '- ' + a.rot + ': ' + a.linha : null;
    }).filter(Boolean);
    if (!linhas.length) return [];
    var out = [];
    out.push('############################################################');
    out.push('#  COMO ESCREVER (instruções do dono, prioridade máxima)  #');
    out.push('############################################################');
    out.push('Estas regras valem para TODAS as frases que você escrever.');
    out.push('Elas vencem qualquer outra instrução deste pedido, exceto os');
    out.push('fatos da marca (que não podem ser inventados).');
    linhas.forEach(function (l) { out.push(l); });
    out.push('');
    out.push('Escreva o conteúdo JÁ respeitando essas regras, não as deixe');
    out.push('para o final como lembrete.');
    out.push('');
    return out;
  }
  /* ============================================================
     13. INTERPRETAR A RESPOSTA DA IA
     ------------------------------------------------------------
     A IA responde em MARKDOWN. O painel antigo lia linha por
     linha e pegava "* **FRASE:** ..." como se fosse o texto.
     Resultado: texto de emoji e asterisco na imagem, e nada
     ligado entre texto e imagem.
     Este leitor entende os três formatos que aparecem na prática:
       A) markdown com seções   ### PARTE 1 / **SLIDE 1**
       B) linha única           SLIDE 3 | VIRADA: texto
       C) tabela                | 0-3s | imagem | fala |
     Devolve, por slide: frase, apoio, adesivo, cta, imagemEN,
     horario — cada um no seu campo, sem asterisco sobrando.
     ============================================================ */
  /* limpa marcação markdown e emoji de estrutura */
  function limparMarkdown(t) {
    var x = String(t == null ? '' : t);
    x = x.replace(/\r/g, '');
    x = x.replace(/^\s{0,3}#{1,6}\s*/gm, '');            /* ### */
    x = x.replace(/\*\*|__/g, '');                        /* negrito */
    x = x.replace(/^\s*[-*•·]\s+/gm, '');                 /* bullet */
    x = x.replace(/^\s*\d+[.)]\s+/gm, '');                /* 1. */
    x = x.replace(/`{1,3}/g, '');                         /* code */
    x = x.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');        /* [txt](url) */
    x = x.replace(/[ \t]{2,}/g, ' ');
    return x.trim();
  }
  /* rótulos que a IA usa, em pt e en, e para qual campo vão */
  var ROTULOS = {
    'frase': 'frase', 'phrase': 'frase', 'headline': 'frase',
    'texto': 'frase', 'copy': 'frase', 'gancho': 'frase', 'hook': 'frase',
    'titulo': 'frase', 'title': 'frase',
    'apoio': 'apoio', 'sub': 'apoio', 'subtitulo': 'apoio',
    'support': 'apoio', 'subtext': 'apoio', 'descricao': 'apoio',
    'adesivo': 'adesivo', 'sticker': 'adesivo', 'interacao': 'adesivo',
    'cta': 'cta', 'botao': 'cta', 'botão': 'cta', 'button': 'cta',
    'link': 'adesivo', 'acao': 'cta', 'ação': 'cta',
    'imagem': 'imagemEN', 'image': 'imagemEN', 'prompt': 'imagemEN',
    'horario': 'horario', 'horário': 'horario', 'time': 'horario',
    'hashtags': 'hashtags', 'legenda': 'legenda', 'caption': 'legenda'
  };
  function semAcento(t) {
    return String(t || '').toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  function campoDoRotulo(rot) {
    var k = semAcento(rot)
      .replace(/[:\-–—]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (ROTULOS[k]) return ROTULOS[k];
    /* rótulos compostos: "FRASE:", "ADESIVO:", "APOIO:" */
    var parts = k.split(/\s+/);
    for (var i = 0; i < parts.length; i++) {
      if (ROTULOS[parts[i]]) return ROTULOS[parts[i]];
    }
    return null;
  }
  /* marcador de início de um slide/story */
  var RE_MARCADOR = /^(SLIDE|STORY|IMAGEM|IMAGE|CENA)\s*(\d+)\s*(?:[|·•\-–—:]\s*(.*))?$/i;
  function interpretarResposta(texto) {
    var bruto = String(texto || '');
    if (!bruto.trim()) return { slides: [], part2: false, bruto: '' };
    var linhas = bruto.split('\n');
    var slides = [];
    var atual = null;
    var parte = 1;
    var emParte2 = false;
    var pendenteIngles = false;
    function novo(n) {
      atual = { numero: n, papelRotulo: '', frase: '', apoio: '', adesivo: '',
                cta: '', imagemEN: '', horario: '', legenda: '', hashtags: '' };
      slides.push(atual);
      return atual;
    }
    for (var i = 0; i < linhas.length; i++) {
      var raw = linhas[i];
      var limpo = limparMarkdown(raw);
      if (!limpo) continue;
      if (/^[-_=*\s]{3,}$/.test(limpo)) continue;   /* --- ___ === */
      /* ---- mudança de parte ---- */
      var mParte = limpo.match(/^PARTE\s*(\d)/i);
      if (mParte) {
        parte = parseInt(mParte[1], 10);
        emParte2 = (parte === 2);
        pendenteIngles = false;
        continue;
      }
      if (/^(LEGENDA|HASHTAGS|HOR[ÁA]RIOS?)\b/i.test(limpo) && !atual) parte = 3;
      if (/^(REGRAS FINAIS|OBSERVA)/i.test(limpo)) continue;
      /* ---- parte 3: horário de cada story ---- */
      if (parte === 3) {
        var mH = limpo.match(/^(?:STORY|SLIDE)?\s*(\d+)\s*[·•\-–—:|]?\s*(\d{1,2}h\d{2})\s*:?\s*(.*)$/i);
        if (mH) {
          var alvoH = null;
          for (var kh = 0; kh < slides.length; kh++) {
            if (slides[kh].numero === parseInt(mH[1], 10)) alvoH = slides[kh];
          }
          if (!alvoH && slides.length === 1) alvoH = slides[0];
          if (alvoH) {
            alvoH.horario = mH[2] + (mH[3] ? ' — ' + mH[3] : '');
            continue;
          }
        }
      }
      /* ---- marcador de slide ---- */
      var m = limpo.match(RE_MARCADOR);
      if (m) {
        var num = parseInt(m[2], 10);
        var resto = (m[3] || '').trim();
        /* na PARTE 2, o marcador só indica de qual imagem é a
           descrição: usa o slide que já existe */
        if (emParte2) {
          var alvo = null;
          for (var k2 = 0; k2 < slides.length; k2++) {
            if (slides[k2].numero === num) alvo = slides[k2];
          }
          if (!alvo) alvo = novo(num);
          atual = alvo;
          pendenteIngles = true;
          /* se veio texto na mesma linha, já é a descrição */
          if (resto && /[a-z]{3,}/i.test(resto) && /[a-zA-Z]/.test(resto)) {
            atual.imagemEN = (atual.imagemEN ? atual.imagemEN + ' ' : '') + resto;
          }
          continue;
        }
        /* parte 1 e 3: começa um slide novo */
        novo(num);
        pendenteIngles = false;
        /* "SLIDE 1 | GANCHO: texto" — rótulo e texto na mesma linha */
        if (resto) {
          var mr = resto.match(/^([A-Za-zÀ-ÿ ]{3,20})\s*:\s*(.+)$/);
          if (mr && campoDoRotulo(mr[1])) {
            atual[campoDoRotulo(mr[1])] = mr[2].trim();
            atual.papelRotulo = mr[1].trim();
          } else {
            atual.papelRotulo = resto.replace(/[|·•\-–—:]/g, '').trim();
          }
        }
        continue;
      }
      /* ---- linha de rótulo: "FRASE: ..." ---- */
      var mRot = limpo.match(/^([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9 \/]{1,24})\s*:\s*([\s\S]*)$/);
      if (mRot && campoDoRotulo(mRot[1])) {
        var campo = campoDoRotulo(mRot[1]);
        var valor = mRot[2].trim();
        if (!atual) novo(slides.length + 1);
        if (valor) {
          atual[campo] = atual[campo] ? (atual[campo] + ' ' + valor) : valor;
        }
        pendenteIngles = (campo === 'imagemEN');
        continue;
      }
      /* ---- texto solto ---- */
      if (!atual) continue;
      if (pendenteIngles || emParte2) {
        /* descrição em inglês: acumula */
        atual.imagemEN = atual.imagemEN ? (atual.imagemEN + ' ' + limpo) : limpo;
      } else if (!atual.frase && !atual.apoio) {
        /* primeiro texto solto depois do marcador vira a frase */
        atual.frase = limpo;
      } else if (!atual.apoio) {
        atual.apoio = limpo;
      }
    }
    /* ---- conserta o que a IA escreve fora de rótulo ----
       Ela costuma escrever "APOIO: Botão \"Ver peças prontas\"" — o
       "Botão" não é texto de apoio, é a chamada. E às vezes o CTA
       vem só como link. Aqui cada coisa vai para o seu lugar. */
    slides.forEach(function (sl) {
      /* "Botão X" — no início ou no FIM do apoio/frase — vira CTA.
         A IA costuma escrever: APOIO: 12 cm · Botão "Ver peças". */
      var RX_BTN = /(?:^|\s|[·|,;\-–—])\s*(?:bot[ãa]o|button|cta|clique em)\s*:?\s*["“']?([^"”'\n]+?)["”']?\s*$/i;
      ['apoio', 'frase'].forEach(function (campo) {
        var v = String(sl[campo] || '');
        var mb = v.match(RX_BTN);
        if (!mb) return;
        var restante = v.slice(0, mb.index).replace(/[·|,;\-–—]\s*$/, '').trim();
        if (!sl.cta && mb[1]) sl.cta = mb[1].trim();
        /* preserva o que vinha antes do "Botão" */
        sl[campo] = restante;
        /* se o que sobrou não tem letra útil, limpa de vez */
        if (restante.length < 3) sl[campo] = '';
      });
      /* "Botão" no começo de apoio inteiro (formato antigo) */
      var mBtn = String(sl.apoio || '').match(/^\s*(?:bot[ãa]o|button|cta|clique em)\s*:?\s*["“']?([^"”']+)["”']?\s*$/i);
      if (mBtn && mBtn[1]) {
        if (!sl.cta) sl.cta = mBtn[1].trim();
        sl.apoio = '';
      }
      /* "Botão X" no próprio CTA: tira a palavra */
      sl.cta = String(sl.cta || '').replace(/^\s*(?:bot[ãa]o|button|cta)\s*:?\s*/i, '')
                                .replace(/^["“']|["”']$/g, '').trim();
      /* adesivo que é só link: guarda a URL, tira o texto */
      sl.adesivo = String(sl.adesivo || '')
        .replace(/\(\s*(https?:\/\/[^)]+)\s*\)/g, '')
        .replace(/\s{2,}/g, ' ').trim();
      /* frase com "Botão" no fim: separa */
      var mFim = String(sl.frase || '').match(/^(.*?)\s*[·|\-–—]?\s*(?:bot[ãa]o|cta)\s*:?\s*(.+)$/i);
      if (mFim && !sl.cta && mFim[2] && mFim[2].length < 40) {
        sl.frase = mFim[1].replace(/[·|\-–—]\s*$/, '').trim();
        sl.cta = mFim[2].trim();
      }
      /* tira aspas sobrando no começo e fim de cada campo */
      ['frase', 'apoio', 'cta'].forEach(function (k) {
        if (sl[k]) sl[k] = String(sl[k]).replace(/^["“']+|["”']+$/g, '').trim();
      });
    });
    /* remove slides vazios */
    slides = slides.filter(function (s) {
      return s.frase || s.apoio || s.imagemEN;
    });
    /* numera em ordem, sem buracos */
    slides.forEach(function (s, i) { s.indice = i + 1; });
    return { slides: slides, bruto: bruto };
  }
  /* o que o texto fica sendo, para a imagem */
  function fraseDoSlide(sl) {
    if (!sl) return '';
    return (sl.frase || '').trim();
  }
  function apoioDoSlide(sl) {
    if (!sl) return '';
    return (sl.apoio || '').trim();
  }
  /* ============================================================
     15. EXPORTAÇÃO
     ============================================================ */
  var API = {
    MARCA: MARCA,
    ANGULOS: ANGULOS,
    FORMATOS: FORMATOS,
    CTAS: CTAS,
    OBJETIVOS: OBJETIVOS,
    ORDEM_OBJETIVOS: ORDEM_OBJETIVOS,
    conflitoObjetivo: conflitoObjetivo,
    DATAS: DATAS,
    datasDoAno: datasDoAno,
    PAPEIS: PAPEIS,
    planoDeSlides: planoDeSlides,
    descrevePlano: descrevePlano,
    RECEITAS: RECEITAS,
    GANCHOS: GANCHOS,
    AJUSTES: AJUSTES,
    esc: esc,
    brl: brl,
    normaliza: normaliza,
    hojeBR: hojeBR,
    carregarCatalogo: carregarCatalogo,
    buscarProduto: buscarProduto,
    getCatalogo: function () { return catalogoCache; },
    lerHistorico: lerHistorico,
    gravarHistorico: gravarHistorico,
    registrarUso: registrarUso,
    temaUsado: temaUsado,
    ganchoUsado: ganchoUsado,
    produtosRecentes: produtosRecentes,
    montarContexto: montarContexto,
    gerarPrompt: gerarPrompt,
    gerarMapaSlides: gerarMapaSlides,
    planosDoFormato: planosDoFormato,
    RECORTES: RECORTES,
    gerarGanchos: gerarGanchos,
    interpretarResposta: interpretarResposta,
    limparMarkdown: limparMarkdown,
    fraseDoSlide: fraseDoSlide,
    apoioDoSlide: apoioDoSlide,
    aplicarAjustes: aplicarAjustes,
    blocoAjustes: blocoAjustes
  };
  global.BFLab = API;
})(typeof window !== 'undefined' ? window : globalThis);
