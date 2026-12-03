/* ============================================================
   admin-entrega.js v4
   Duas formas de entregar:
   1) Upload direto (até 45 MB)
   2) Colar link externo (Drive, WeTransfer, Dropbox)
   ============================================================ */
(function () {
  'use strict';
  if (window.__m3dEntrega) return;
  window.__m3dEntrega = true;

  var MAX_MB = 45;
  var DIAS_LINK = 30;

  function api() {
    return window.API || window.API_BASE || 'https://meu3dlabs-backend.onrender.com/api';
  }
  function tok() {
    try {
      return sessionStorage.getItem('m3d_admin_token')
          || localStorage.getItem('m3d_admin_token') || '';
    } catch (e) { return ''; }
  }
  function itens() {
    return (window.modModelagem && window.modModelagem.itens) || [];
  }
  function escapar(s) {
    var d = document.createElement('div');
    d.textContent = String(s == null ? '' : s);
    return d.innerHTML;
  }
  function codigoDaTr(tr) {
    var td = tr.querySelector('td');
    return td ? String(td.textContent || '').trim() : '';
  }
  function acharPorCodigo(cod) {
    var l = itens();
    for (var i = 0; i < l.length; i++) {
      var p = l[i];
      var c = String(p.codigo || p.numero || p.pedido_id ||
        ('M3D-' + String(p.id || '').slice(-4))).trim();
      if (c === cod) return p;
    }
    return null;
  }
  function emailDe(p) {
    return String((p && (p.email || p.email_cliente)) || '').trim();
  }

  /* ---------- BOTÃO NA TABELA ---------- */
  function injetarBotoes() {
    var tbody = document.getElementById('modTbody');
    if (!tbody) return;

    var linhas = tbody.querySelectorAll('tr');
    for (var i = 0; i < linhas.length; i++) {
      var tr = linhas[i];
      var cel = tr.querySelector('.mod-acoes');
      if (!cel) continue;

      var p = acharPorCodigo(codigoDaTr(tr));
      var preciso = !!(p && String(p.status || '').toLowerCase() === 'pronto');
      var existe = cel.querySelector('.mod-btn-entrega');

      if (!preciso) { if (existe) existe.remove(); continue; }
      if (existe) continue;

      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'mod-btn mod-btn-entrega';
      b.textContent = '📎 Entregar arquivo';
      b.style.cssText = 'background:#0f7a44;color:#fff;border-color:#0f7a44;';
      b.onclick = (function (pedido) {
        return function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          abrirModal(pedido);
        };
      })(p);
      cel.appendChild(b);
    }
  }

  /* ---------- MODAL ---------- */
  function abrirModal(p) {
    if (!p) return;

    var velho = document.getElementById('entregaOverlay');
    if (velho) velho.remove();

    var overlay = document.createElement('div');
    overlay.id = 'entregaOverlay';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,30,61,.72);z-index:999999;'
      + 'display:flex;align-items:center;justify-content:center;padding:16px;';

    var box = document.createElement('div');
    box.style.cssText = 'background:#fff;border-radius:16px;max-width:500px;width:100%;'
      + 'max-height:92vh;overflow-y:auto;padding:26px;box-shadow:0 24px 70px rgba(0,0,0,.4);'
      + 'font-family:Inter,Arial,sans-serif;';

    var codigo = p.codigo || p.pedido_id || ('#' + p.id);

    box.innerHTML =
        '<h3 style="margin:0 0 4px;font-size:19px;color:#0f1e3d;">📎 Entregar ao cliente</h3>'
      + '<p style="margin:0 0 18px;font-size:13px;color:#5a6472;">Pedido <b>'
      + escapar(codigo) + '</b> · ' + escapar(p.nome_cliente || p.cliente || p.nome || 'Cliente') + '</p>'

      + '<div id="entEmailBox" style="margin-bottom:16px;"></div>'

      /* ===== OPÇÃO 1: UPLOAD ===== */
      + '<div style="font-size:11.5px;font-weight:800;color:#5a6472;text-transform:uppercase;'
      + 'letter-spacing:.7px;margin-bottom:7px;">Opção 1 — Enviar arquivo (até ' + MAX_MB + ' MB)</div>'

      + '<label for="entArquivo" id="entArquivoLabel" style="display:flex;align-items:center;gap:12px;'
      + 'background:#eaf6ee;border:2px dashed #0f7a44;border-radius:12px;padding:16px 18px;cursor:pointer;">'
      +   '<span style="flex:0 0 auto;font-size:22px;">📄</span>'
      +   '<span style="flex:1;min-width:0;">'
      +     '<span style="display:block;font-size:14px;font-weight:800;color:#0f7a44;">Escolher arquivo</span>'
      +     '<span id="entArquivoNome" style="display:block;font-size:13px;font-weight:700;'
      +       'color:#0f1e3d;margin-top:3px;word-break:break-all;">Nenhum arquivo selecionado</span>'
      +   '</span>'
      + '</label>'
      + '<input type="file" id="entArquivo" accept=".stl,.3mf,.obj,.step,.stp,.zip" '
      + 'style="position:absolute;width:1px;height:1px;opacity:0;overflow:hidden;">'

      + '<button type="button" id="entEnviar" style="width:100%;margin-top:10px;padding:12px;border:0;'
      + 'border-radius:10px;background:#f26522;color:#fff;font-size:14px;font-weight:800;cursor:pointer;">'
      + '📤 Enviar arquivo e e-mail</button>'

      + '<p style="margin:9px 0 0;font-size:11.5px;color:#5a6472;line-height:1.55;">'
      + 'Link válido por ' + DIAS_LINK + ' dias. O arquivo é apagado do servidor após 30 dias '
      + '— você pode reenviar enquanto estiver lá.</p>'

      /* ===== SEPARADOR ===== */
      + '<div style="display:flex;align-items:center;gap:12px;margin:20px 0;">'
      +   '<div style="flex:1;height:1px;background:#e3e8ef;"></div>'
      +   '<span style="font-size:11.5px;font-weight:800;color:#8a94a8;text-transform:uppercase;'
      +   'letter-spacing:1px;">ou</span>'
      +   '<div style="flex:1;height:1px;background:#e3e8ef;"></div>'
      + '</div>'

      /* ===== OPÇÃO 2: LINK EXTERNO ===== */
      + '<div style="font-size:11.5px;font-weight:800;color:#5a6472;text-transform:uppercase;'
      + 'letter-spacing:.7px;margin-bottom:7px;">Opção 2 — Colar link externo</div>'
      + '<p style="margin:0 0 9px;font-size:12px;color:#5a6472;line-height:1.55;">'
      + 'Para arquivos grandes. Suba no Google Drive, WeTransfer ou Dropbox e cole o link aqui.</p>'
      + '<input type="url" id="entLink" placeholder="https://drive.google.com/..." '
      + 'style="width:100%;box-sizing:border-box;padding:11px 13px;border:1px solid #d8dfea;'
      + 'border-radius:9px;font-size:13.5px;color:#0f1e3d;margin-bottom:9px;">'
      + '<input type="text" id="entLinkNome" placeholder="Nome do arquivo (ex.: Hermione.3mf)" '
      + 'style="width:100%;box-sizing:border-box;padding:11px 13px;border:1px solid #d8dfea;'
      + 'border-radius:9px;font-size:13.5px;color:#0f1e3d;margin-bottom:9px;">'
      + '<button type="button" id="entEnviarLink" style="width:100%;padding:12px;border:2px solid #0f1e3d;'
      + 'border-radius:10px;background:#fff;color:#0f1e3d;font-size:14px;font-weight:800;cursor:pointer;">'
      + '🔗 Enviar link por e-mail</button>'

      + '<div id="entLog" style="font-size:12.5px;line-height:1.6;margin:14px 0 0;"></div>'
      + '<div id="entReenviarWrap" style="margin-top:10px;"></div>'

      + '<button type="button" id="entCancelar" style="width:100%;margin-top:12px;padding:11px;'
      + 'border:1px solid #d8dfea;border-radius:10px;background:#fff;color:#5a6472;'
      + 'font-size:13.5px;font-weight:700;cursor:pointer;">Fechar</button>';

    overlay.appendChild(box);
    document.body.appendChild(overlay);

    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) fechar();
    });
    function fechar() {
      var o = document.getElementById('entregaOverlay');
      if (o) o.remove();
    }
    document.getElementById('entCancelar').onclick = fechar;

    var log = document.getElementById('entLog');
    var input = document.getElementById('entArquivo');
    var nomeEl = document.getElementById('entArquivoNome');
    var label = document.getElementById('entArquivoLabel');

    /* ---------- NOME DO ARQUIVO ---------- */
    input.addEventListener('change', function () {
      var f = input.files && input.files[0];
      if (!f) {
        nomeEl.textContent = 'Nenhum arquivo selecionado';
        nomeEl.style.color = '#0f1e3d';
        return;
      }
      var mb = f.size / (1024 * 1024);
      nomeEl.textContent = f.name + '  ·  ' + mb.toFixed(1) + ' MB';
      if (mb > MAX_MB) {
        nomeEl.style.color = '#c0392b';
        label.style.background = '#fdecea';
        label.style.borderColor = '#c0392b';
        log.style.color = '#c0392b';
        log.textContent = 'Arquivo maior que ' + MAX_MB + ' MB. Use a Opção 2 (link externo).';
      } else {
        nomeEl.style.color = '#0f7a44';
        label.style.background = '#e3f4e9';
        label.style.borderColor = '#0f7a44';
        log.textContent = '';
      }
    });

    /* ---------- E-MAIL ---------- */
    var emailAtual = emailDe(p);
    var boxEmail = document.getElementById('entEmailBox');

    function renderEmail() {
      if (emailAtual) {
        boxEmail.innerHTML = '<div style="background:#f2f5f9;border:1px solid #dfe4ee;'
          + 'border-radius:10px;padding:11px 15px;font-size:13px;color:#0f1e3d;">'
          + '<b>Para:</b> ' + escapar(emailAtual) + '</div>';
      } else {
        boxEmail.innerHTML = '<div style="background:#fff8f4;border:1px solid #f2b28f;'
          + 'border-radius:10px;padding:13px 15px;">'
          + '<div style="font-size:12.5px;color:#5a4a3d;line-height:1.6;margin-bottom:9px;">'
          + '⚠️ Este pedido não tem e-mail cadastrado. Digite abaixo para poder enviar.</div>'
          + '<input type="email" id="entEmailInput" placeholder="email@cliente.com" '
          + 'style="width:100%;box-sizing:border-box;padding:11px 13px;border:1px solid #d8dfea;'
          + 'border-radius:8px;font-size:14px;color:#0f1e3d;"></div>';

        var inp = document.getElementById('entEmailInput');
        if (inp) {
          inp.addEventListener('change', function () {
            var v = String(inp.value || '').trim();
            if (!v || v.indexOf('@') === -1) return;
            salvarEmail(v);
          });
        }
      }
    }

    function salvarEmail(email) {
      log.style.color = '#5a6472';
      log.textContent = 'Salvando e-mail…';

      fetch(api() + '/orcamentos/' + encodeURIComponent(p.id), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + tok() },
        body: JSON.stringify({ email: email })
      })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function () {
          emailAtual = email;
          p.email = email;
          renderEmail();
          log.style.color = '#0f7a44';
          log.textContent = '✅ E-mail salvo no pedido.';
          if (window.modModelagem && typeof window.modModelagem.carregar === 'function') {
            window.modModelagem.carregar(true);
          }
        })
        .catch(function (e) {
          log.style.color = '#c0392b';
          log.textContent = 'Erro ao salvar e-mail: ' + e.message;
        });
    }

    renderEmail();

    function exigirEmail() {
      if (emailAtual) return true;
      var inp = document.getElementById('entEmailInput');
      var v = inp ? String(inp.value || '').trim() : '';
      if (!v || v.indexOf('@') === -1) {
        log.style.color = '#c0392b';
        log.textContent = 'Informe o e-mail do cliente antes de enviar.';
        return false;
      }
      emailAtual = v;
      return true;
    }

    /* ---------- REENVIAR LINK ---------- */
    function mostrarReenviar() {
      var wrap = document.getElementById('entReenviarWrap');
      if (!wrap || wrap.querySelector('#entReenviar')) return;

      var b = document.createElement('button');
      b.type = 'button';
      b.id = 'entReenviar';
      b.textContent = '📨 Reenviar e-mail de entrega';
      b.style.cssText = 'width:100%;padding:11px;border:2px solid #0f1e3d;border-radius:10px;'
        + 'background:#fff;color:#0f1e3d;font-size:13.5px;font-weight:800;cursor:pointer;';

      b.onclick = function () {
        b.disabled = true;
        b.textContent = 'Reenviando…';
        fetch(api() + '/orcamentos/' + encodeURIComponent(p.id) + '/entrega/reenviar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + tok() },
          body: '{}'
        })
          .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
          .then(function (x) {
            if (!x.ok) throw new Error((x.d && x.d.error) || 'Falha ao reenviar');
            log.style.color = '#0f7a44';
            log.textContent = '✅ Reenviado para ' + (x.d.enviadoPara || emailAtual) + '.';
            b.disabled = false;
            b.textContent = '📨 Reenviar e-mail de entrega';
          })
          .catch(function (e) {
            log.style.color = '#c0392b';
            log.textContent = 'Erro: ' + e.message;
            b.disabled = false;
            b.textContent = '📨 Reenviar e-mail de entrega';
          });
      };

      wrap.appendChild(b);
    }

    /* ---------- ENVIAR ARQUIVO ---------- */
    var btn = document.getElementById('entEnviar');

    btn.onclick = function () {
      var f = input.files && input.files[0];
      if (!f) { log.style.color = '#c0392b'; log.textContent = 'Escolha um arquivo primeiro.'; return; }
      if (f.size > MAX_MB * 1024 * 1024) {
        log.style.color = '#c0392b';
        log.textContent = 'Arquivo maior que ' + MAX_MB + ' MB. Use a Opção 2.';
        return;
      }
      if (!exigirEmail()) return;

      var dados = new FormData();
      dados.append('arquivo', f);

      btn.disabled = true;
      btn.textContent = 'Enviando…';
      log.style.color = '#5a6472';
      log.textContent = 'Fazendo upload…';

      fetch(api() + '/orcamentos/' + encodeURIComponent(p.id) + '/entrega', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + tok() },
        body: dados
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (x) {
          if (!x.ok) throw new Error((x.d && x.d.error) || 'Falha no envio');
          log.style.color = '#0f7a44';
          log.textContent = '✅ Enviado para ' + (x.d.enviadoPara || emailAtual) + '.';
          btn.textContent = '📤 Enviar outro arquivo';
          btn.disabled = false;
          input.value = '';
          nomeEl.textContent = 'Nenhum arquivo selecionado';
          nomeEl.style.color = '#0f1e3d';
          label.style.background = '#eaf6ee';
          label.style.borderColor = '#0f7a44';
          mostrarReenviar();
          if (typeof window.toast === 'function') window.toast('Arquivo enviado ao cliente ✅', 'ok');
        })
        .catch(function (e) {
          log.style.color = '#c0392b';
          log.textContent = 'Erro: ' + e.message;
          btn.disabled = false;
          btn.textContent = '📤 Enviar arquivo e e-mail';
        });
    };

    /* ---------- ENVIAR LINK EXTERNO ---------- */
    var btnLink = document.getElementById('entEnviarLink');

    btnLink.onclick = function () {
      var url = String((document.getElementById('entLink') || {}).value || '').trim();
      var nome = String((document.getElementById('entLinkNome') || {}).value || '').trim();

      if (!/^https?:\/\/.+/i.test(url)) {
        log.style.color = '#c0392b';
        log.textContent = 'Cole um link válido começando com https://';
        return;
      }
      if (!exigirEmail()) return;

      btnLink.disabled = true;
      btnLink.textContent = 'Enviando…';
      log.style.color = '#5a6472';
      log.textContent = 'Enviando e-mail…';

      fetch(api() + '/orcamentos/' + encodeURIComponent(p.id) + '/entrega/link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + tok() },
        body: JSON.stringify({ link: url, nome: nome || 'arquivo' })
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (x) {
          if (!x.ok) throw new Error((x.d && x.d.error) || 'Falha no envio');
          log.style.color = '#0f7a44';
          log.textContent = '✅ Link enviado para ' + (x.d.enviadoPara || emailAtual) + '.';
          btnLink.textContent = '🔗 Enviar outro link';
          btnLink.disabled = false;
          document.getElementById('entLink').value = '';
          document.getElementById('entLinkNome').value = '';
          if (typeof window.toast === 'function') window.toast('Link enviado ao cliente ✅', 'ok');
        })
        .catch(function (e) {
          log.style.color = '#c0392b';
          log.textContent = 'Erro: ' + e.message;
          btnLink.disabled = false;
          btnLink.textContent = '🔗 Enviar link por e-mail';
        });
    };
  }

  /* ---------- OBSERVADOR ---------- */
  var timer = null;
  function observar() {
    var tbody = document.getElementById('modTbody');
    if (!tbody) return false;
    if (tbody.__entObs) return true;
    tbody.__entObs = new MutationObserver(function () {
      clearTimeout(timer);
      timer = setTimeout(injetarBotoes, 80);
    });
    tbody.__entObs.observe(tbody, { childList: true, subtree: true });
    setTimeout(injetarBotoes, 200);
    return true;
  }

  var n = 0;
  var iv = setInterval(function () {
    n++;
    if (observar() || n > 80) clearInterval(iv);
  }, 250);

  console.log('[admin-entrega] v4 ativo');
})();