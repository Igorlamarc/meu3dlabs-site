/* ===== Meu 3D Labs — loja/pagamento: PIX (QR Code) + CARTÃO (Mercado Pago — formulário embutido + fallback Checkout Pro) ===== */
/* ORDEM DE CARREGAMENTO no loja.html (a ordem importa):
   loja-carrinho.js -> loja-checkout.js -> loja-pedido.js -> SDK do Mercado Pago -> loja-pagamento.js (este, por último) */
var API_BASE_PAG='https://meu3dlabs-backend.onrender.com/api';
var API_CARTAO=API_BASE_PAG+'/loja/pagamentos/cartao';
var API_CARTAO_DIRETO=API_BASE_PAG+'/loja/pagamentos/cartao-direto';
var API_CHAVE_PUBLICA=API_BASE_PAG+'/loja/pagamentos/chave-publica';
/* Ambiente limpo para o iframe do Mercado Pago: o efeito de vidro fosco (backdrop-filter)
   do overlay desenha iframes de forma defeituosa em alguns navegadores — desativado só aqui.
   Também injeta a animação do balão de ajuda (anti-abandono). */
(function(){
var st=document.createElement('style');
st.id='m3lBrickAmbiente';
st.textContent=
'#modalOverlay{backdrop-filter:none !important;-webkit-backdrop-filter:none !important;}' +
'@keyframes m3lBalaoIn{from{opacity:0;transform:translateY(16px) scale(.95);}to{opacity:1;transform:translateY(0) scale(1);}}' +
'@keyframes m3lSpin{to{transform:rotate(360deg);}}';
document.head.appendChild(st);
})();
/* ===== PIX ===== */
var CHAVE_PIX = '+5521980284930';
var NOME_PIX = 'MEU3DLABS';
var CIDADE_PIX = 'NILOPOLIS';
function pLen(s){ s = String(s); return String(s.length).padStart(2,'0'); }
function pCampo(id, v){ v = String(v); return id + pLen(v) + v; }
function crc16(str){
  var crc = 0xFFFF;
  for(var i = 0; i < str.length; i++){
    crc ^= str.charCodeAt(i) << 8;
    for(var j = 0; j < 8; j++){
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
      crc &= 0xFFFF;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4,'0');
}
function montarPix(valor, txidPedido){
  /* Usa o código do pedido como txid (máx. 25 chars alfanuméricos, sem hífen) */
  var txid = txidPedido
    ? String(txidPedido).replace(/[^A-Za-z0-9]/g,'').slice(0,25)
    : ('MEU3D' + Date.now().toString().slice(-8));

  var v = parseFloat(String(valor == null ? '' : valor).replace('R$','').trim().replace(',', '.'));
  if(isNaN(v)) v = 0;
  var mai = pCampo('00','br.gov.bcb.pix') + pCampo('01', CHAVE_PIX);
  var payload = '000201' + pCampo('26', mai) + '52040000' + '5303986';
  if(v > 0) payload += pCampo('54', v.toFixed(2));
  payload += '5802BR' + pCampo('59', NOME_PIX) + pCampo('60', CIDADE_PIX);
  payload += pCampo('62', pCampo('05', txid));
  return payload + '6304' + crc16(payload + '6304');
}

/* ===== PIX — FLUXO COM PEDIDO REGISTRADO (Opção A) =====
   Antes: QR → "envie o comprovante no WhatsApp" (manual, fora do site)
   Agora: pedido no banco → QR + código do pedido + "Já paguei" → acompanhar.html
   Nada de WhatsApp obrigatório. O cliente acompanha pelo site. */
function mostrarPix(valor, codigoPedido){
  var box = document.getElementById('pixArea');
  if(!box){
    box = document.createElement('div');
    box.id = 'pixArea';
    document.getElementById('modalBody').appendChild(box);
  }

  /* Código do pedido: usa o que veio, ou o pedidoAtual global */
  var codigo = codigoPedido || (window.pedidoAtual && window.pedidoAtual.numero) || '';
  var pix = montarPix(valor);

  box.innerHTML =
    '<div style="text-align:center;padding:8px 0 4px;">'

    /* Selo */
    +'<div style="display:inline-block;background:#e8f5ee;color:#1d7a45;font-size:12px;font-weight:800;padding:6px 16px;border-radius:20px;margin-bottom:14px;">💚 PAGUE COM PIX</div>'

    /* Número do pedido */
    +(codigo
      ?'<div style="background:#f5f7fa;border:1.5px dashed #c6cfdd;border-radius:12px;padding:14px;margin-bottom:14px;">'
        +'<div style="font-size:11px;font-weight:700;color:#8a94a8;text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px;">Número do pedido</div>'
        +'<div style="font-size:19px;font-weight:800;color:#0f1e3d;letter-spacing:1px;">'+codigo+'</div>'
      +'</div>'
      :'')

    /* QR Code */
    +'<div id="pixQr" style="display:flex;justify-content:center;margin-bottom:14px;"></div>'

    /* Valor */
    +'<div style="font-size:13px;color:#4a5161;margin-bottom:4px;">Valor a pagar</div>'
    +'<div style="font-size:26px;font-weight:800;color:#f26522;margin-bottom:14px;">'+fmt(valor)+'</div>'

    /* Copia e cola */
    +'<div style="display:flex;gap:6px;margin-bottom:14px;">'
      +'<input type="text" readonly id="pixCopiaECola" value="'+String(pix).replace(/"/g,'&quot;')+'" style="flex:1;min-width:0;padding:10px;border:1.5px solid #dde3ee;border-radius:8px;font-size:11px;font-family:monospace;color:#4a5161;background:#fff;">'
      +'<button type="button" onclick="copiarPix()" style="padding:10px 14px;border:none;border-radius:8px;background:#0f1e3d;color:#fff;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;white-space:nowrap;">Copiar</button>'
    +'</div>'

    /* Botão Já paguei */
    +'<button type="button" id="btnJaPaguei" onclick="pixJaPaguei(\''+codigo+'\')" style="width:100%;box-sizing:border-box;padding:14px;border:none;border-radius:10px;background:linear-gradient(135deg,#1d8a4f,#23a95f);color:#fff;font-size:15px;font-weight:800;cursor:pointer;font-family:inherit;box-shadow:0 4px 12px rgba(29,138,79,.35);margin-bottom:10px;">✅ Já paguei</button>'

    +'<p style="font-size:11.5px;color:#8a94a8;line-height:1.5;margin:0;">Assim que confirmarmos o pagamento, o status muda em <strong>Acompanhar pedido</strong>. Você pode fechar esta janela.</p>'

    +'</div>';

  /* Desenha o QR */
  if(window.QRCode){
    var qrBox = document.getElementById('pixQr');
    qrBox.innerHTML = '';
    new QRCode(qrBox, {
      text: pix,
      width: 190,
      height: 190,
      colorDark: '#0f1e3d',
      colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.M
    });
  }

  box.scrollIntoView({ behavior:'smooth', block:'center' });
}

/* Copia o código Pix */
function copiarPix(){
  var c = document.getElementById('pixCopiaECola');
  if(!c) return;
  c.select(); c.setSelectionRange(0, 99999);
  try{ document.execCommand('copy'); }catch(e){}
  if(navigator.clipboard) navigator.clipboard.writeText(c.value).catch(function(){});
  if(typeof mostrarToast === 'function') mostrarToast('Código Pix copiado!', 'ok');
}

/* Cliente informa "Já paguei" */
function pixJaPaguei(codigo){
  if(!codigo){
    if(typeof mostrarToast === 'function') mostrarToast('Pedido não identificado.', 'erro');
    return;
  }

  var btn = document.getElementById('btnJaPaguei');
  if(btn){ btn.disabled = true; btn.textContent = 'Registrando...'; }

  fetch(API_BASE_PAG + '/loja/pedidos/' + encodeURIComponent(codigo) + '/informar-pagamento', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  })
  .then(function(r){ return r.json().then(function(d){ return { ok: r.ok, dados: d }; }); })
  .then(function(res){
    if(res.ok){
      /* Grava local e vai para acompanhamento */
      try{
        if(typeof guardarPedidoLocal === 'function'){
          guardarPedidoLocal(codigo, { total: parseFloat(document.getElementById('pixCopiaECola') ? 0 : 0) });
        }
      }catch(e){}
      try{ carrinho.length = 0; if(typeof salvarCarrinho === 'function') salvarCarrinho(); }catch(e){}
      fecharModal();
      location.href = 'acompanhar.html?pedido=' + encodeURIComponent(codigo);
    }else{
      if(btn){ btn.disabled = false; btn.textContent = '✅ Já paguei'; }
      if(typeof mostrarToast === 'function') mostrarToast('Não foi possível registrar agora. Tente novamente.', 'erro');
    }
  })
  .catch(function(){
    if(btn){ btn.disabled = false; btn.textContent = '✅ Já paguei'; }
    if(typeof mostrarToast === 'function') mostrarToast('Erro de conexão. Tente novamente.', 'erro');
  });
}
/* ===== CARTÃO (Mercado Pago) =====
   Fluxo principal: formulário de cartão EMBUTIDO (Card Payment Brick) dentro do modal da loja —
   sem redirecionamento, aprovação/reprovação na hora.
   Fallback automático: se o formulário não carregar, aparece o botão "Pagar pelo Mercado Pago"
   que usa o Checkout Pro (redirecionamento) — o fluxo antigo continua funcionando.
   IMPORTANTE: o formulário roda dentro de um IFRAME seguro do Mercado Pago. Ele precisa ser
   montado DEPOIS que a animação de abertura do modal terminar, senão se mede errado e as
   escritas saem desalinhadas/ sobrepostas. Por isso há a espera de 450ms antes de montar. */
var pagamentoCartaoAtual=null;
var pagamentoEmAndamento=false;
var chavePublicaMP=null;
var mpInstancia=null;
var brickCartaoController=null;
var m3lBrickTimer=null;
function desmontarBrickCartao(){
  if(m3lBrickTimer){ clearTimeout(m3lBrickTimer); m3lBrickTimer=null; }
  if(brickCartaoController){
    try{ brickCartaoController.unmount(); }catch(e){}
    brickCartaoController=null;
  }
}
/* Fecha o modal limpando o formulário do Mercado Pago (wrapper sobre o fecharModal do checkout).
   Se o cliente fechar NO MEIO do pagamento do cartão (✕ do modal), o balão de ajuda
   aparece logo depois — com "Voltar para o pagamento" e WhatsApp — para não perder a venda. */
(function(){
  var fecharOriginal=window.fecharModal;
  if(typeof fecharOriginal==='function'){
    window.fecharModal=function(){
      var estavaPagando=pagamentoEmAndamento;
      desmontarBrickCartao();
      var r=fecharOriginal.apply(this,arguments);
      if(estavaPagando){ setTimeout(mostrarBalaoAjudaPagamento,350); }
      return r;
    };
  }
})();
/* ===== CARTÃO — Mercado Pago Payment Brick =====
   Correções desta versão:
   1) O Brick v2 devolve snake_case (payment_method_id, payer.email,
      payer.identification). O código antigo lia camelCase e enviava
      payment_method_id vazio → o backend recusava com "Dados de
      pagamento incompletos" mesmo com o formulário todo preenchido.
   2) CPF do titular agora é enviado. O MP exige identification em cartão.
   3) Parcelas limitadas pelo valor (MP recusa parcela abaixo de ~R$ 5).
   4) Visual do checkout refeito: cabeçalho com selo Mercado Pago,
      faixa de segurança e rodapé de confiança.
   5) Montagem do Brick espera o modal abrir (450ms) e aborta se fechar. */
var pagamentoCartaoAtual=null;
var pagamentoEmAndamento=false;
var chavePublicaMP=null;
var mpInstancia=null;
var brickCartaoController=null;
var m3lBrickTimer=null;
var M3L_PARCELA_MIN=5;
var M3L_PARCELAS_MAX=12;

function desmontarBrickCartao(){
  if(m3lBrickTimer){ clearTimeout(m3lBrickTimer); m3lBrickTimer=null; }
  if(brickCartaoController){
    try{ brickCartaoController.unmount(); }catch(e){}
    brickCartaoController=null;
  }
}

(function(){
  var fecharOriginal=window.fecharModal;
  if(typeof fecharOriginal==='function'){
    window.fecharModal=function(){
      var estavaPagando=pagamentoEmAndamento;
      desmontarBrickCartao();
      var r=fecharOriginal.apply(this,arguments);
      if(estavaPagando){ setTimeout(mostrarBalaoAjudaPagamento,350); }
      return r;
    };
  }
})();

/* Parcelas possíveis para o valor (MP não aceita parcela < R$ 5) */
function m3lMaxParcelas(total){
  var v=parseFloat(total)||0;
  var m=Math.floor(v/M3L_PARCELA_MIN);
  if(m<1)m=1;
  return Math.min(m,M3L_PARCELAS_MAX);
}

/* E-mail do pagador: conta logada → pedido salvo → vazio (backend usa o do pedido) */
function m3lEmailPagador(){
  try{
    var u=m3lClienteLogado();
    if(u&&u.email)return u.email;
  }catch(e){}
  try{
    var numero=(pagamentoCartaoAtual&&pagamentoCartaoAtual.numero)||'';
    var lista=JSON.parse(localStorage.getItem('m3l_pedidos')||'[]');
    if(Array.isArray(lista)){
      for(var i=0;i<lista.length;i++){
        if(lista[i]&&lista[i].numero===numero&&lista[i].email)return lista[i].email;
      }
    }
  }catch(e){}
  return '';
}

/* Normaliza o retorno do Brick — aceita v2 (snake) e v1 (camel) */
function m3lNormalizarCartao(d){
  d=d||{};
  var payer=d.payer||{};
  var ident=payer.identification||d.identification||{};
  return {
    token:String(d.token||'').trim(),
    payment_method_id:String(d.payment_method_id||d.paymentMethodId||'').trim(),
    issuer_id:String(d.issuer_id||d.issuerId||'').trim(),
    installments:parseInt(d.installments,10)||1,
    payer_email:String(payer.email||d.cardholderEmail||d.payer_email||'').trim().toLowerCase(),
    cpf:String(ident.number||d.cpf||'').replace(/\D/g,'')
  };
}

/* Bloco de parcelamento explicativo.
   Só aparece quando o valor permite APENAS 1x — nos demais casos o
   seletor real do Mercado Pago assume e este bloco fica vazio. */
function m3lHtmlParcelasBloqueadas(total){
  var v=parseFloat(total)||0;
  if(m3lMaxParcelas(v)>1) return '';   /* MP cuida do seletor */

  var linhas='';
  for(var n=2;n<=4;n++){
    linhas+= '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px dashed #eef1f6;">'
      +'<span style="font-size:12.5px;color:#a3abb9;">'+n+'x de '+fmt(v/n)+'</span>'
      +'<span style="display:inline-flex;align-items:center;gap:4px;font-size:10.5px;font-weight:800;color:#a3abb9;background:#f0f3f8;border:1px solid #e2e6ee;padding:3px 8px;border-radius:20px;">'
        +'🔒 indisponível'
      +'</span>'
    +'</div>';
  }

  var faltam=(2*M3L_PARCELA_MIN)-v;
  var dica=faltam>0
    ? 'Para parcelar em 2x, o pedido precisaria ser de '+fmt(2*M3L_PARCELA_MIN)+' ou mais (faltam '+fmt(faltam)+').'
    : 'Este produto não permite parcelamento pela política da operadora.';

  return ''
  +'<div style="border:1px solid #e2e6ee;border-radius:12px;background:#fff;margin-bottom:10px;overflow:hidden;">'
    +'<button type="button" onclick="m3lAlternarParcelas()" style="width:100%;display:flex;align-items:center;justify-content:space-between;gap:10px;background:none;border:none;padding:12px 14px;cursor:pointer;font-family:inherit;text-align:left;">'
      +'<span style="min-width:0;">'
        +'<span style="display:block;font-size:10.5px;font-weight:800;text-transform:uppercase;letter-spacing:.5px;color:#8a94a8;">Parcelamento</span>'
        +'<span style="display:block;font-size:13.5px;font-weight:800;color:#0f1e3d;margin-top:2px;">1x de '+fmt(v)+' à vista</span>'
      +'</span>'
      +'<span id="m3lParcSeta" style="font-size:11px;color:#8a94a8;transition:transform .2s;flex-shrink:0;">▼</span>'
    +'</button>'
    +'<div id="m3lParcLista" style="display:none;border-top:1px solid #eef1f6;padding:4px 14px 12px;">'
      +linhas
      +'<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;">'
        +'<span style="font-size:12.5px;font-weight:800;color:#0f1e3d;">1x de '+fmt(v)+'</span>'
        +'<span style="font-size:10.5px;font-weight:800;color:#186a35;background:#f0faf4;border:1px solid #c8e6d4;padding:3px 8px;border-radius:20px;">✓ disponível</span>'
      +'</div>'
      +'<div style="background:#fff8f0;border:1px solid #f7d7b8;border-radius:9px;padding:10px 12px;margin-top:6px;">'
        +'<div style="font-size:11.5px;font-weight:800;color:#8a4b10;margin-bottom:3px;">Esta compra não permite parcelamento</div>'
        +'<div style="font-size:11.5px;color:#8a5a2a;line-height:1.5;">Cada parcela precisa ter no mínimo '+fmt(M3L_PARCELA_MIN)+'. Como o total é '+fmt(v)+', o pagamento fica à vista. '+dica+'</div>'
      +'</div>'
    +'</div>'
  +'</div>';
}

window.m3lAlternarParcelas=function(){
  var l=document.getElementById('m3lParcLista');
  var s=document.getElementById('m3lParcSeta');
  if(!l)return;
  var aberto=(l.style.display!=='none');
  l.style.display=aberto?'none':'block';
  if(s)s.style.transform=aberto?'rotate(0deg)':'rotate(180deg)';
};

function m3lHtmlPagamentoCartao(p){
  var total=parseFloat(p.total)||0;
  var maxP=m3lMaxParcelas(total);
  var parcelaTxt=maxP>1
    ? 'em até '+maxP+'x de '+fmt(total/maxP)
    : 'à vista';
  return ''
  +'<div style="text-align:left;">'

  /* --- resumo do pedido --- */
  +'<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;background:#f5f7fb;border:1px solid #e2e6ee;border-radius:12px;padding:12px 14px;margin-bottom:12px;">'
    +'<div style="min-width:0;">'
      +'<div style="font-size:10.5px;font-weight:800;text-transform:uppercase;letter-spacing:.5px;color:#8a94a8;">Pedido</div>'
      +'<div style="font-size:14.5px;font-weight:800;color:#0f1e3d;letter-spacing:.3px;">#'+(p.numero||'')+'</div>'
    +'</div>'
    +'<div style="text-align:right;flex-shrink:0;">'
      +'<div style="font-size:10.5px;font-weight:800;text-transform:uppercase;letter-spacing:.5px;color:#8a94a8;">Total</div>'
      +'<div style="font-size:17px;font-weight:800;color:#f26522;">'+fmt(total)+'</div>'
    +'</div>'
  +'</div>'

  /* --- cabeçalho: status + logo MP à direita --- */
  +'<div style="background:#fff;border:1px solid #e2e6ee;border-bottom:none;border-radius:14px 14px 0 0;padding:14px 14px 12px;">'
    +'<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">'
      +'<div style="display:flex;align-items:center;gap:8px;min-width:0;">'
        +'<span style="width:28px;height:28px;border-radius:8px;background:#fff2eb;border:1px solid #f7d7c4;display:flex;align-items:center;justify-content:center;flex-shrink:0;">'
          +'<svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">'
            +'<rect x="4" y="10" width="16" height="11" rx="2.5" stroke="#f26522" stroke-width="2.2"/>'
            +'<path d="M8 10V7a4 4 0 0 1 8 0v3" stroke="#f26522" stroke-width="2.2" stroke-linecap="round"/>'
          +'</svg>'
        +'</span>'
        +'<span style="min-width:0;">'
          +'<span style="display:block;font-size:13.5px;font-weight:800;color:#0f1e3d;line-height:1.15;white-space:nowrap;">Pagamento seguro</span>'
          +'<span style="display:block;font-size:11px;color:#8a94a8;font-weight:600;margin-top:1px;white-space:nowrap;">Cartão · '+parcelaTxt+'</span>'
        +'</span>'
      +'</div>'
      +'<img src="img/logo/mercadopago.svg" alt="Mercado Pago" '
        +'style="height:34px;width:auto;max-width:50%;object-fit:contain;object-position:right center;display:block;flex-shrink:0;" '
        +'onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'inline-block\';">'
      +'<span style="display:none;font-size:13px;font-weight:800;color:#0f1e3d;white-space:nowrap;flex-shrink:0;">Mercado&nbsp;Pago</span>'
    +'</div>'
  +'</div>'

  /* --- bloco de parcelamento explicativo (só quando trava em 1x) --- */
  +m3lHtmlParcelasBloqueadas(total)

  /* --- container do Brick --- */
  +'<div id="m3lBrickCartao" style="border:1px solid #e2e6ee;border-top:1px solid #eef1f6;border-radius:0 0 14px 14px;background:#fff;padding:14px 10px 10px;min-height:200px;">'
    +'<div id="m3lBrickAguarde" style="text-align:center;color:#5a6472;font-size:13px;padding:40px 10px;">'
      +'<div style="width:26px;height:26px;border:2.5px solid #dde3ee;border-top-color:#f26522;border-radius:50%;margin:0 auto 12px;animation:m3lSpin .75s linear infinite;"></div>'
      +'Carregando formulário seguro…'
    +'</div>'
  +'</div>'

  /* --- erro --- */
  +'<div id="m3lBrickErro" style="display:none;background:#fdecea;color:#b3261e;border:1px solid #f4c7c3;border-radius:10px;padding:10px 12px;font-size:13px;line-height:1.45;margin-top:10px;"></div>'

  /* --- faixa de segurança --- */
  +'<div style="display:flex;gap:6px;margin-top:12px;flex-wrap:wrap;">'
    +'<div style="flex:1;min-width:96px;background:#f5fcf7;border:1px solid #c8e6d4;border-radius:10px;padding:9px 8px;text-align:center;">'
      +'<div style="font-size:15px;line-height:1;">🔒</div>'
      +'<div style="font-size:9.5px;font-weight:800;color:#186a35;line-height:1.3;margin-top:4px;">Dados criptografados</div>'
    +'</div>'
    +'<div style="flex:1;min-width:96px;background:#f5fcf7;border:1px solid #c8e6d4;border-radius:10px;padding:9px 8px;text-align:center;">'
      +'<div style="font-size:15px;line-height:1;">👁️</div>'
      +'<div style="font-size:9.5px;font-weight:800;color:#186a35;line-height:1.3;margin-top:4px;">A loja não vê seu cartão</div>'
    +'</div>'
    +'<div style="flex:1;min-width:96px;background:#f5fcf7;border:1px solid #c8e6d4;border-radius:10px;padding:9px 8px;text-align:center;">'
      +'<div style="font-size:15px;line-height:1;">🛡️</div>'
      +'<div style="font-size:9.5px;font-weight:800;color:#186a35;line-height:1.3;margin-top:4px;">Processado pelo MP</div>'
    +'</div>'
  +'</div>'

  +'<p style="font-size:11px;color:#8a94a8;line-height:1.55;margin:10px 0 0;text-align:center;">'
    +'O número do cartão é digitado dentro de um iframe do Mercado Pago. '
    +'<strong style="color:#5a6472;">A Meu 3D Labs não tem acesso a esses dados.</strong>'
  +'</p>'

  /* --- fallback --- */
  +'<div id="m3lBrickFallback" style="margin-top:12px;"></div>'

  +'</div>';
}

function iniciarPagamentoCartao(p){
  pagamentoCartaoAtual=p;
  pagamentoEmAndamento=true;
  try{sessionStorage.setItem('m3l_pedido_cartao',JSON.stringify({numero:p.numero,total:p.total,registrado:true,itens:p.itens||[],forma:'cartao',pendente:false}));}catch(e){}
  var titulo=document.getElementById('modalTitulo');
  if(titulo)titulo.textContent='Pagamento com cartão';
  var mb=document.getElementById('modalBody');
  if(mb)mb.innerHTML=m3lHtmlPagamentoCartao(p);
  if(m3lBrickTimer){ clearTimeout(m3lBrickTimer); }
  m3lBrickTimer=setTimeout(function(){
    m3lBrickTimer=null;
    abrirBrickCartao(p);
  },450);
}

function obterChavePublica(){
  if(chavePublicaMP)return Promise.resolve(chavePublicaMP);
  return fetch(API_CHAVE_PUBLICA)
    .then(function(r){return r.json().then(function(d){return {ok:r.ok,dados:d};});})
    .then(function(res){
      if(res.ok&&res.dados&&res.dados.public_key){ chavePublicaMP=res.dados.public_key; return chavePublicaMP; }
      throw new Error('chave publica ausente no servidor');
    });
}

function abrirBrickCartao(p){
  var cont=document.getElementById('m3lBrickCartao');
  if(!cont)return;
  if(typeof window.MercadoPago!=='function'){
    if(window.m3lGarantirMercadoPago){
      window.m3lGarantirMercadoPago()
        .then(function(){ abrirBrickCartao(p); })
        .catch(function(){
          mostrarFallbackCheckoutPro(p,'O formulário do Mercado Pago não carregou (conexão ou bloqueio do navegador).');
        });
      return;
    }
    mostrarFallbackCheckoutPro(p,'O formulário do Mercado Pago não carregou (conexão ou bloqueio do navegador).');
    return;
  }
  obterChavePublica()
    .then(function(chave){
      if(!mpInstancia){ mpInstancia=new MercadoPago(chave,{locale:'pt-BR'}); }
      var bricks=mpInstancia.bricks();
      var maxP=m3lMaxParcelas(p.total);
      var emailPagador=m3lEmailPagador();

      var config={
        initialization:{
          amount:Math.round((parseFloat(p.total)||0)*100)/100
        },
        customization:{
          visual:{
            hideFormTitle:true,
            style:{ theme:'default' }
          },
          installments:{ maxInstallments:maxP },
          paymentMethods:{ maxInstallments:maxP }
        },
        callbacks:{
          onReady:function(){
            var ag=document.getElementById('m3lBrickAguarde');
            if(ag)ag.style.display='none';
          },
          onSubmit:function(cardFormData){
            return processarPagamentoDireto(p,cardFormData);
          },
          onError:function(err){
            console.warn('pagamento: erro no formulário do Mercado Pago',err);
          }
        }
      };

      if(emailPagador){
        config.initialization.payer={ email:emailPagador };
      }

      return bricks.create('cardPayment','m3lBrickCartao',config)
        .then(function(controller){ brickCartaoController=controller; });
    })
    .catch(function(e){
      console.warn('pagamento: formulário embutido indisponível',e);
      mostrarFallbackCheckoutPro(p,'O formulário do Mercado Pago não pôde ser carregado agora.');
    });
}

function processarPagamentoDireto(p,cardFormData){
  return new Promise(function(resolve){
    var d=m3lNormalizarCartao(cardFormData);

    /* Trava de segurança: nunca enviar sem token/bandeira */
    if(!d.token||!d.payment_method_id){
      pagamentoReprovado('Não foi possível ler os dados do cartão. Recarregue a página e tente novamente.');
      resolve();
      return;
    }

    var emailFinal=d.payer_email||m3lEmailPagador();

    fetch(API_CARTAO_DIRETO,{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        pedido_id:p.numero,
        token:d.token,
        payment_method_id:d.payment_method_id,
        issuer_id:d.issuer_id||null,
        installments:d.installments,
        cpf:d.cpf,
        payer_email:emailFinal||undefined
      })
    })
    .then(function(r){return r.json().then(function(res){return {ok:r.ok,dados:res};});})
    .then(function(res){
      var ret=res.dados||{};
      if(res.ok&&ret.status==='aprovado'){
        pagamentoAprovado(p,ret.pagamento_id);
      }else if(res.ok&&ret.status==='pendente'){
        pagamentoPendente(ret.message||'Pagamento em análise pelo Mercado Pago.');
      }else{
        var msg=ret.message||ret.error||'O pagamento não foi aprovado. Verifique os dados do cartão e tente novamente.';
        if(ret.faltando&&ret.faltando.length){
          msg='Dados não chegaram ao servidor ('+ret.faltando.map(function(f){return f.campo;}).join(', ')+'). Recarregue a página e tente novamente.';
        }
        pagamentoReprovado(msg);
      }
      resolve();
    })
    .catch(function(){
      pagamentoReprovado('Erro de conexão ao processar o pagamento. Tente novamente.');
      resolve();
    });
  });
}
function pagamentoAprovado(p,payId){
  desmontarBrickCartao();
  pagamentoEmAndamento=false;
  try{
    var c=localStorage.getItem('m3l_cupom_pendente');
    if(c){ marcarCupomUsado(c); localStorage.removeItem('m3l_cupom_pendente'); }
  }catch(e){}
  limparCarrinhoAposPedido();
  salvarMeuPedido({numero:p.numero,total:p.total,registrado:true,forma:'cartao',pendente:false,itens:p.itens||[]});
  if(window.gtag){
    gtag('event','purchase',{
      currency:'BRL',
      value:p.total,
      transaction_id:p.numero,
      items:(p.itens||[]).map(function(i){return {item_name:i.nome,item_variant:i.cor||'',price:i.preco||0,quantity:i.qtd||1};})
    });
  }
  mostrarConfirmacaoCartao(p.numero,{itens:p.itens||[],total:p.total});
}
function pagamentoPendente(msg){
  desmontarBrickCartao();
  pagamentoEmAndamento=false;
  var p=pagamentoCartaoAtual||{};
  salvarMeuPedido({numero:p.numero,total:p.total,registrado:true,forma:'cartao',pendente:true,itens:p.itens||[]});
  var mb=document.getElementById('modalBody');
  if(mb){
    mb.innerHTML='<div style="text-align:center;padding:20px 8px;">'
      +'<div style="font-size:44px;margin-bottom:8px;">⏳</div>'
      +'<h3 style="margin:0 0 6px;color:#0f1e3d;font-size:1.05rem;font-weight:800;">Pagamento em análise</h3>'
      +'<p style="font-size:13px;color:#4a5161;line-height:1.55;margin:0 0 14px;">'+String(msg||'').replace(/</g,'&lt;')+'</p>'
      +'<p style="font-size:12.5px;color:#5a6472;line-height:1.5;margin:0 0 16px;">O pedido <b>#'+(p.numero||'')+'</b> continua <b style="color:#b26a00;">Aguardando pagamento</b> e, quando o Mercado Pago aprovar, vira <b style="color:#0f7a44;">Pago</b> automaticamente.</p>'
      +'<button class="btn-wa" onclick="waAposCartao(\''+(p.numero||'')+'\')"><svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 0 0-8.6 15L2 22l5.2-1.4A10 10 0 1 0 12 2z"/></svg>Falar com a loja no WhatsApp</button>'
      +'<button class="btn-voltar" onclick="fecharModal()">Continuar na loja</button>'
      +'</div>';
  }
  bannerStatusCartao('💳 Pagamento em análise pelo Mercado Pago. Assim que for aprovado, o pedido vira Pago automaticamente.','#0f1e3d');
}
function pagamentoReprovado(msg){
  var box=document.getElementById('m3lBrickErro');
  if(box){ box.style.display='block'; box.textContent='⚠️ '+msg; }
  var cont=document.getElementById('m3lBrickCartao');
  if(cont)cont.scrollIntoView({behavior:'smooth',block:'center'});
  bannerStatusCartao('⚠️ '+msg,'#c0392b');
}
/* ===== Fallback: Checkout Pro (redirecionamento) quando o formulário embutido não carrega ===== */
function mostrarFallbackCheckoutPro(p,motivo){
  var cont=document.getElementById('m3lBrickCartao');
  if(cont){
    cont.innerHTML='<div style="text-align:center;color:#5a6472;font-size:13px;line-height:1.5;padding:8px 6px;">'+String(motivo||'').replace(/</g,'&lt;')+'<br>Você pode concluir pelo checkout do Mercado Pago:</div>';
  }
  var fb=document.getElementById('m3lBrickFallback');
  if(fb){
    fb.innerHTML='<button type="button" id="btnPagarCartao" onclick="pagarComCartaoAgora()" style="width:100%;max-width:320px;box-sizing:border-box;background:linear-gradient(135deg,#f26522,#e05512);color:#fff;border:none;padding:14px 18px;border-radius:10px;font-weight:800;font-size:.95rem;cursor:pointer;font-family:inherit;box-shadow:0 4px 12px rgba(242,101,34,.35);">💳 Pagar pelo Mercado Pago</button>';
  }
}
function pagarComCartaoAgora(){
  var p=pagamentoCartaoAtual;
  if(!p||!p.registrado){
    alert('Não foi possível iniciar o pagamento agora. Envie o pedido pelo WhatsApp que a gente confirma por lá.');
    return;
  }
  var btnC=document.getElementById('btnPagarCartao');
  if(btnC){ btnC.disabled=true; btnC.textContent='Abrindo checkout seguro...'; }
  fetch(API_CARTAO,{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({pedido_id:p.numero})
  })
  .then(function(r){ return r.json().then(function(d){ return {ok:r.ok,dados:d}; }); })
  .then(function(res){
    if(res.ok && res.dados && res.dados.init_point){
      window.location.href=res.dados.init_point;
    }else{
      if(btnC){ btnC.disabled=false; btnC.textContent='💳 Pagar pelo Mercado Pago'; }
      alert('Não foi possível iniciar o pagamento agora ('+((res.dados&&res.dados.error)||'erro')+'). Tente novamente ou finalize no WhatsApp.');
    }
  })
  .catch(function(){
    if(btnC){ btnC.disabled=false; btnC.textContent='💳 Pagar pelo Mercado Pago'; }
    alert('Erro de conexão ao iniciar o pagamento. Tente novamente ou finalize no WhatsApp.');
  });
}
/* ===== Retomar pagamento de pedido pendente (botão "Tentar pagamento" no painel Minha conta) ===== */
/* Global: o loja-login.js chama esta função pelo painel "Meus pedidos". Abre o modal com o formulário embutido. */
function tentarPagamentoCartao(numero){
  if(!numero)return;
  try{
    var ovl=document.getElementById('m3lLoginOv');
    if(ovl)ovl.classList.remove('open');
  }catch(e){}
  var dados=null;
  try{
    var lista=JSON.parse(localStorage.getItem('m3l_pedidos')||'[]');
    if(Array.isArray(lista)){lista.forEach(function(pp){if(pp&&pp.numero===numero)dados=pp;});}
  }catch(e){}
  desmontarBrickCartao();
  abrirModal();
  iniciarPagamentoCartao({numero:numero,total:(dados&&dados.total)||0,registrado:true,itens:(dados&&dados.itens)||[],forma:'cartao'});
}
function bannerStatusCartao(texto,corFundo){
  var b=document.createElement('div');
  b.style.cssText='position:fixed;top:0;left:0;right:0;z-index:99999;padding:14px 16px;text-align:center;font-family:Inter,Arial,sans-serif;font-size:14px;font-weight:700;color:#fff;background:'+corFundo+';box-shadow:0 4px 14px rgba(0,0,0,.18);';
  b.textContent=texto;
  document.body.appendChild(b);
  setTimeout(function(){ if(b&&b.parentElement) b.remove(); },12000);
}
/* ===== Tela de confirmação (aprovado — no modal, sem sair da loja) ===== */
function mostrarConfirmacaoCartao(pid,dados){
  var d=dados||{};
  var itensVis=(d.itens||[]).filter(function(i){return (i.preco||0)>0;});
  var html='<div class="pedido-ok">'
    +'<div class="ok-icon">✅</div>'
    +'<h3>Pagamento aprovado no cartão!</h3>'
    +'<p>Obrigado pela compra — seu pedido está confirmado.</p>';
  if(pid){
    html+='<div class="pedido-numero"><span>#</span>'+pid+'<button class="btn-copiar-codigo" onclick="copiarCodigoPedido(\''+pid+'\')">📋 Copiar código</button></div>';
  }
  if(itensVis.length){
    html+='<div class="resumo-clean"><div class="rc-secao"><div class="rc-titulo">Itens</div>';
    itensVis.forEach(function(i){
      html+='<div class="rc-linha"><span>'+i.qtd+'x '+i.nome+(i.cor?' <em>('+i.cor+')</em>':'')+'</span><strong>'+fmt((i.preco||0)*i.qtd)+'</strong></div>';
    });
    if(d.total){ html+='<div class="rc-linha rc-total"><span>Total</span><strong>'+fmt(d.total)+'</strong></div>'; }
    html+='</div></div>';
  }else if(d.total){
    html+='<div class="resumo-clean"><div class="rc-secao"><div class="rc-linha rc-total"><span>Total</span><strong>'+fmt(d.total)+'</strong></div></div></div>';
  }
  html+='<p style="font-size:13px;color:#4a5161;line-height:1.5;margin:14px 0 0;">Vamos te chamar no WhatsApp para combinar a entrega. 🚚</p>'
    +'<button class="btn-wa" onclick="waAposCartao(\''+(pid||'')+'\')"><svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 0 0-8.6 15L2 22l5.2-1.4A10 10 0 1 0 12 2z"/></svg>Falar com a loja no WhatsApp</button>'
    +'<button class="btn-voltar" onclick="fecharModal()">Continuar na loja</button>'
    +'</div>';
  document.getElementById('modalTitulo').textContent='🎉 Pagamento aprovado';
  document.getElementById('modalBody').innerHTML=html;
  abrirModal();
}
function waAposCartao(pid){
  var msg='Olá! Acabei de pagar'+(pid?(' o pedido #'+pid):'')+' no cartão. Podemos combinar a entrega?';
  window.open('https://wa.me/'+WHATSAPP_LOJA+'?text='+encodeURIComponent(msg),'_blank');
}
/* ===== Balão de ajuda ao sair do pagamento (anti-abandono de venda) ===== */
/* Aparece quando o cliente fecha o modal no meio do pagamento do cartão: oferece
   voltar para o pagamento em 1 clique ou falar com o time no WhatsApp. */
function mostrarBalaoAjudaPagamento(){
  if(document.getElementById('m3lBalaoAjuda'))return;
  var p=pagamentoCartaoAtual||{};
  var ov=document.createElement('div');
  ov.id='m3lBalaoAjuda';
  ov.style.cssText='position:fixed;inset:0;background:rgba(15,30,61,.45);z-index:99997;display:flex;align-items:center;justify-content:center;padding:16px;font-family:Inter,Arial,sans-serif;';
  ov.innerHTML=
    '<div style="background:#fff;border-radius:16px;max-width:370px;width:100%;padding:26px 22px 20px;box-shadow:0 20px 60px rgba(15,30,61,.35);text-align:center;position:relative;animation:m3lBalaoIn .3s ease;">'
    +'<button type="button" aria-label="Fechar" onclick="fecharBalaoAjuda()" style="position:absolute;top:10px;right:12px;background:none;border:none;font-size:1.4rem;color:#9aa3b2;cursor:pointer;line-height:1;">×</button>'
    +'<div style="width:54px;height:54px;border-radius:50%;background:#fff8f4;display:flex;align-items:center;justify-content:center;font-size:26px;margin:0 auto 12px;">🤝</div>'
    +'<h3 style="margin:0 0 8px;color:#0f1e3d;font-size:1.08rem;font-weight:800;">Precisa de ajuda?</h3>'
    +'<p style="font-size:13px;color:#4a5161;line-height:1.55;margin:0 0 4px;">Seu pedido <b>#'+(p.numero||'')+'</b> está salvo e esperando só o pagamento.</p>'
    +'<p style="font-size:13px;color:#4a5161;line-height:1.55;margin:0 0 18px;">Ficou com alguma dúvida para finalizar? Chama nosso time — a gente responde rapidinho e te ajuda a concluir. 💛</p>'
    +'<button type="button" onclick="voltarPagamentoCartao()" style="width:100%;box-sizing:border-box;background:linear-gradient(135deg,#f26522,#e05512);color:#fff;border:none;padding:12px 16px;border-radius:10px;font-weight:800;font-size:.92rem;cursor:pointer;font-family:inherit;margin-bottom:8px;box-shadow:0 4px 12px rgba(242,101,34,.35);">💳 Voltar para o pagamento</button>'
    +'<button type="button" onclick="waAjudaPagamento()" style="width:100%;box-sizing:border-box;background:#25d366;color:#fff;border:none;padding:12px 16px;border-radius:10px;font-weight:800;font-size:.92rem;cursor:pointer;font-family:inherit;">💬 Falar com nosso time no WhatsApp</button>'
    +'</div>';
  ov.addEventListener('click',function(ev){ if(ev.target===ov)fecharBalaoAjuda(); });
  document.body.appendChild(ov);
}
function fecharBalaoAjuda(){
  var b=document.getElementById('m3lBalaoAjuda');
  if(b)b.remove();
}
function voltarPagamentoCartao(){
  fecharBalaoAjuda();
  abrirModal();
  if(pagamentoCartaoAtual){ iniciarPagamentoCartao(pagamentoCartaoAtual); }
}
function waAjudaPagamento(){
  var p=pagamentoCartaoAtual||{};
  var msg='Olá! Estou com dúvida para finalizar o pagamento do meu pedido #'+(p.numero||'')+'. Podem me ajudar?';
  fecharBalaoAjuda();
  window.open('https://wa.me/'+WHATSAPP_LOJA+'?text='+encodeURIComponent(msg),'_blank');
}
/* ===== Retorno do Checkout Pro (fallback): banner de status quando o cliente volta do Mercado Pago ===== */
(function(){
  try{
    var q=new URLSearchParams(window.location.search);
    if(q.get('pagamento')!=='cartao')return;
    var st=q.get('status');
    var pid=q.get('pedido')||'';
    var dados=null;
    try{dados=JSON.parse(sessionStorage.getItem('m3l_pedido_cartao')||'null');}catch(e){dados=null;}
    try{sessionStorage.removeItem('m3l_pedido_cartao');}catch(e){}
    if(st==='aprovado'){
      try{
        var c=localStorage.getItem('m3l_cupom_pendente');
        if(c){ marcarCupomUsado(c); localStorage.removeItem('m3l_cupom_pendente'); }
      }catch(e){}
      limparCarrinhoAposPedido();
      if(dados){ salvarMeuPedido(dados); }
      if(window.gtag){
        gtag('event','purchase',{
          currency:'BRL',
          value:(dados&&dados.total)||0,
          transaction_id:pid,
          items:((dados&&dados.itens)||[]).map(function(i){return {item_name:i.nome,item_variant:i.cor||'',price:i.preco||0,quantity:i.qtd||1};})
        });
      }
      mostrarConfirmacaoCartao(pid,dados);
    }else if(st==='falhou'){
      try{localStorage.removeItem('m3l_cupom_pendente');}catch(e){}
      bannerStatusCartao('⚠️ O pagamento no cartão não foi concluído. Você pode tentar novamente no painel Minha conta > Meus pedidos.','#c0392b');
    }else if(st==='pendente'){
      bannerStatusCartao('💳 Pagamento em análise pelo Mercado Pago. Assim que for aprovado, o pedido vira Pago automaticamente.','#0f1e3d');
    }else{
      return;
    }
    try{window.history.replaceState({},'',window.location.pathname);}catch(e){}
  }catch(e){}
})();