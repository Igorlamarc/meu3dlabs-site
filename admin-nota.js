/* ============================================================
   admin-nota.js — balão de nota fiscal no status "Em embalagem"
   Carregar DEPOIS de admin-entrega.js
   ============================================================ */
(function () {
  'use strict';
  if (window.__m3dNota) return;
  window.__m3dNota = true;

  function api() {
    return window.API || window.API_BASE || 'https://meu3dlabs-backend.onrender.com/api';
  }
  function tok() {
    try {
      return sessionStorage.getItem('m3d_admin_token')
          || localStorage.getItem('m3d_admin_token') || '';
    } catch (e) { return ''; }
  }
  function esc(s) {
    var d = document.createElement('div');
    d.textContent = String(s == null ? '' : s);
    return d.innerHTML;
  }

  /* ---------- MODAL ---------- */
  function abrirModal(id, statusOriginal, extras) {
    var velho = document.getElementById('notaOverlay');
    if (velho) velho.remove();

    var overlay = document.createElement('div');
    overlay.id = 'notaOverlay';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,30,61,.72);z-index:999999;'
      + 'display:flex;align-items:center;justify-content:center;padding:16px;';

    var box = document.createElement('div');
    box.style.cssText = 'background:#fff;border-radius:16px;max-width:460px;width:100%;'
      + 'max-height:92vh;overflow-y:auto;padding:26px;box-shadow:0 24px 70px rgba(0,0,0,.4);'
      + 'font-family:Inter,Arial,sans-serif;';

    box.innerHTML =
        '<h3 style="margin:0 0 6px;font-size:19px;color:#0f1e3d;">📦 Pedido em embalagem</h3>'
      + '<p style="margin:0 0 18px;font-size:13px;color:#5a6472;line-height:1.6;">'
      + 'O cliente vai receber o e-mail avisando que a peça está sendo embalada.</p>'

      + '<label style="display:flex;align-items:flex-start;gap:10px;background:#f7f9fc;'
      + 'border:1px solid #e3e8ef;border-radius:10px;padding:13px 15px;cursor:pointer;margin-bottom:14px;">'
      +   '<input type="checkbox" id="notaCheck" style="margin-top:2px;width:17px;height:17px;flex:0 0 auto;">'
      +   '<span style="font-size:13.5px;color:#0f1e3d;font-weight:700;line-height:1.5;">'
      +     'Enviar a nota fiscal em anexo'
      +     '<span style="display:block;font-weight:400;font-size:12px;color:#8a94a8;margin-top:3px;">'
      +     'O PDF da DANFE vai junto no mesmo e-mail.</span>'
      +   '</span>'
      + '</label>'

      + '<div id="notaFileBox" style="display:none;margin-bottom:14px;">'
      +   '<label for="notaFile" style="display:flex;align-items:center;gap:12px;background:#eaf6ee;'
      +   'border:2px dashed #0f7a44;border-radius:12px;padding:14px 16px;cursor:pointer;">'
      +     '<span style="font-size:20px;">🧾</span>'
      +     '<span style="flex:1;min-width:0;">'
      +       '<span style="display:block;font-size:13.5px;font-weight:800;color:#0f7a44;">Escolher PDF da nota</span>'
      +       '<span id="notaNome" style="display:block;font-size:12.5px;font-weight:700;color:#0f1e3d;'
      +       'margin-top:3px;word-break:break-all;">Nenhum arquivo selecionado</span>'
      +     '</span>'
      +   '</label>'
      +   '<input type="file" id="notaFile" accept=".pdf,application/pdf" '
      +   'style="position:absolute;width:1px;height:1px;opacity:0;overflow:hidden;">'
      +   '<p style="margin:8px 0 0;font-size:11.5px;color:#8a94a8;">Máximo 10 MB.</p>'
      + '</div>'

      + '<div id="notaLog" style="font-size:12.5px;line-height:1.6;margin-bottom:14px;"></div>'

      + '<div style="display:flex;gap:10px;">'
      +   '<button type="button" id="notaCancelar" style="flex:0 0 auto;padding:12px 18px;'
      +   'border:1px solid #d8dfea;border-radius:10px;background:#fff;color:#5a6472;'
      +   'font-size:14px;font-weight:700;cursor:pointer;">Cancelar</button>'
      +   '<button type="button" id="notaOk" style="flex:1;padding:12px;border:0;border-radius:10px;'
      +   'background:#f26522;color:#fff;font-size:14px;font-weight:800;cursor:pointer;">'
      +   'Aplicar status e enviar</button>'
      + '</div>';

    overlay.appendChild(box);
    document.body.appendChild(overlay);

    function fechar() {
      var o = document.getElementById('notaOverlay');
      if (o) o.remove();
    }
    overlay.addEventListener('click', function (e) { if (e.target === overlay) fechar(); });
    document.getElementById('notaCancelar').onclick = fechar;

    var check = document.getElementById('notaCheck');
    var fileBox = document.getElementById('notaFileBox');
    var file = document.getElementById('notaFile');
    var nomeEl = document.getElementById('notaNome');
    var log = document.getElementById('notaLog');
    var btn = document.getElementById('notaOk');

    check.addEventListener('change', function () {
      fileBox.style.display = check.checked ? 'block' : 'none';
      if (!check.checked) {
        file.value = '';
        nomeEl.textContent = 'Nenhum arquivo selecionado';
        nomeEl.style.color = '#0f1e3d';
      }
    });

    file.addEventListener('change', function () {
      var f = file.files && file.files[0];
      if (!f) { nomeEl.textContent = 'Nenhum arquivo selecionado'; return; }
      var mb = f.size / (1024 * 1024);
      if (mb > 10) {
        nomeEl.style.color = '#c0392b';
        nomeEl.textContent = f.name + ' · ' + mb.toFixed(1) + ' MB (acima de 10 MB)';
        return;
      }
      nomeEl.style.color = '#0f7a44';
      nomeEl.textContent = f.name + ' · ' + mb.toFixed(2) + ' MB';
    });

    btn.onclick = function () {
      var f = file.files && file.files[0];

      if (check.checked && !f) {
        log.style.color = '#c0392b';
        log.textContent = 'Escolha o PDF da nota fiscal ou desmarque a opção.';
        return;
      }
      if (check.checked && f && f.size > 10 * 1024 * 1024) {
        log.style.color = '#c0392b';
        log.textContent = 'Nota fiscal maior que 10 MB.';
        return;
      }

      var dados = new FormData();
      if (check.checked && f) dados.append('nota', f);

      btn.disabled = true;
      btn.textContent = 'Enviando…';
      log.style.color = '#5a6472';
      log.textContent = 'Aplicando status e enviando e-mail…';

      fetch(api() + '/loja/pedidos/' + encodeURIComponent(id) + '/embalagem', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + tok() },
        body: dados
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (x) {
          if (!x.ok) throw new Error((x.d && (x.d.error || x.d.erro)) || 'Falha ao aplicar');

          log.style.color = '#0f7a44';
          log.textContent = x.d.notaAnexada
            ? '✅ Status aplicado e nota fiscal enviada para ' + (x.d.enviadoPara || 'o cliente') + '.'
            : '✅ Status aplicado. E-mail enviado sem nota fiscal.';
          btn.textContent = 'Concluído';
          if (typeof window.toast === 'function') window.toast('Embalagem aplicada ✅', 'ok');
          setTimeout(function () {
            fechar();
            if (typeof window.carregarPedidos === 'function') window.carregarPedidos();
          }, 1400);
        })
        .catch(function (e) {
          log.style.color = '#c0392b';
          log.textContent = 'Erro: ' + e.message;
          btn.disabled = false;
          btn.textContent = 'Aplicar status e enviar';
        });
    };
  }

  /* ---------- HOOK NO mudarStatus ---------- */
  var anterior = null;

  function instalar() {
    if (anterior) return true;
    if (typeof window.mudarStatus !== 'function') return false;
    anterior = window.mudarStatus;

    window.mudarStatus = function (id, novoStatus, extras) {
      var aba = window.tipoAtivo || 'orcamentos';
      var alvo = String(novoStatus || '').toLowerCase().trim();

      if (aba === 'loja' && alvo === 'embalagem') {
        abrirModal(id, novoStatus, extras);
        return Promise.resolve();
      }
      return anterior.call(this, id, novoStatus, extras);
    };
    return true;
  }

  var n = 0;
  var iv = setInterval(function () {
    n++;
    if (instalar() || n > 80) clearInterval(iv);
  }, 250);

  console.log('[admin-nota] ativo');
})();