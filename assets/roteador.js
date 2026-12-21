/* Roteador do Radar Centrobor — pedido do Edu 16/12/2026.
 *
 * A página de login atual (GitHub Pages, já instalada como web app por
 * muita gente) vira direcionadora a partir de dados/roteador.json:
 * splash com a cara do Radar -> verifica a hospedagem -> redireciona.
 * Também é a página de avisos de manutenção/atualização (bloco aviso).
 *
 * Antes da data e sem aviso ativo: NÃO faz nada, login intacto.
 * ?legado=1  -> sempre o login atual (escape).
 * ?roteador=1 -> força o roteador (teste), mesmo antes da data.
 */
(function () {
  'use strict';

  var PADRAO = {
    ativo_desde: '2027-01-01T00:00:00-03:00',
    primario: 'https://p01--radar--cnytdvv4b4dm.code.run/',
    contingencia: 'https://radarcentrobor-2-teste-production.up.railway.app/',
    hosts: ['https://p01--radar--cnytdvv4b4dm.code.run/',
      'https://radarcentrobor-2-teste-production.up.railway.app/',
      'https://radarcentrobor-2-teste.onrender.com/'],
    timeout_ms: 75000,
    mensagem: 'Abrindo o Radar…',
    aviso: { ativo: false, bloqueante: false, segundos: 4 }
  };

  /* Decisão pura (testável): o que fazer com esta config agora. */
  function decidir(cfg, agoraMs, params) {
    cfg = cfg || PADRAO;
    params = params || {};
    if (params.legado) return { acao: 'nada', motivo: 'legado' };
    var aviso = cfg.aviso || {};
    if (aviso.ativo && aviso.bloqueante) return { acao: 'aviso_bloqueante' };
    var desde = Date.parse(cfg.ativo_desde || PADRAO.ativo_desde);
    var ativo = params.roteador || (isFinite(desde) && agoraMs >= desde);
    if (!ativo) {
      return aviso.ativo
        ? { acao: 'aviso_banner' }
        : { acao: 'nada', motivo: 'antes_da_data' };
    }
    return { acao: 'rotear', aviso: aviso.ativo ? aviso : null };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { decidir: decidir, PADRAO: PADRAO };
    return;
  }

  var params = {};
  try {
    var q = new URLSearchParams(location.search);
    params.legado = q.get('legado') === '1';
    params.roteador = q.get('roteador') === '1';
  } catch (e) { /* navegador antigo: segue sem params */ }
  if (params.legado) return;

  /* Splash imediata (sem piscar o login velho) quando já é a virada
   * pela data padrão ou em teste; antes disso, só após ler a config. */
  var overlay = null;
  function mostrarSplash(titulo, mensagem) {
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'roteador-radar';
      overlay.setAttribute('role', 'status');
      overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;' +
        'display:flex;flex-direction:column;align-items:center;justify-content:center;' +
        'gap:14px;padding:24px;text-align:center;color:#fff;' +
        'font-family:Inter,system-ui,-apple-system,sans-serif;' +
        'background:linear-gradient(160deg,#051D40 0%,#1e3a5f 55%,#0A714E 130%)';
      overlay.innerHTML =
        '<div style="font-size:30px;font-weight:800;font-style:italic;letter-spacing:.5px">' +
        'CENTRO<span style="color:#7ED957">BOR</span></div>' +
        '<div style="font-size:13px;opacity:.75;margin-top:-8px">Radar Centrobor</div>' +
        '<div id="roteador-spinner" style="width:38px;height:38px;border-radius:50%;' +
        'border:4px solid rgba(255,255,255,.25);border-top-color:#7ED957;' +
        'animation:roteador-gira 0.9s linear infinite"></div>' +
        '<style>@keyframes roteador-gira{to{transform:rotate(360deg)}}</style>' +
        '<div id="roteador-titulo" style="font-size:20px;font-weight:700"></div>' +
        '<div id="roteador-msg" style="font-size:15px;opacity:.9;max-width:420px;line-height:1.45"></div>' +
        '<div id="roteador-extra" style="font-size:14px;opacity:.8"></div>' +
        '<div id="roteador-botoes" style="display:none;gap:10px;flex-wrap:wrap;justify-content:center"></div>';
      (document.body || document.documentElement).appendChild(overlay);
    }
    overlay.querySelector('#roteador-titulo').textContent = titulo || '';
    overlay.querySelector('#roteador-msg').textContent = mensagem || '';
    return overlay;
  }

  function botoes(lista) {
    var box = overlay.querySelector('#roteador-botoes');
    var spin = overlay.querySelector('#roteador-spinner');
    if (spin) spin.style.display = 'none';
    box.innerHTML = '';
    box.style.display = 'flex';
    lista.forEach(function (b) {
      var el = document.createElement(b.href ? 'a' : 'button');
      el.textContent = b.texto;
      if (b.href) el.href = b.href;
      el.style.cssText = 'padding:12px 20px;border-radius:12px;border:0;cursor:pointer;' +
        'font-size:15px;font-weight:700;text-decoration:none;' +
        (b.principal
          ? 'background:#39B54A;color:#fff'
          : 'background:rgba(255,255,255,.14);color:#fff');
      if (b.onclick) el.onclick = b.onclick;
      box.appendChild(el);
    });
  }

  function destino(base) {
    var url = new URL(base, location.href);
    /* Preserva a query relevante (ex.: support=true), sem os nossos params. */
    var q = new URLSearchParams(location.search);
    q.delete('legado'); q.delete('roteador');
    q.forEach(function (v, k) { url.searchParams.set(k, v); });
    return url.toString();
  }

  function saude(base, timeoutMs) {
    var ctrl = ('AbortController' in window) ? new AbortController() : null;
    var timer = ctrl && setTimeout(function () { ctrl.abort(); }, timeoutMs);
    return fetch(new URL('/api/health', base).toString(), {
      method: 'GET', cache: 'no-store',
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      if (timer) clearTimeout(timer);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json().catch(function () { return {}; });
    }).then(function (data) {
      if (data && data.ok === false) throw new Error('health ok=false');
      return true;
    });
  }

  function telaAviso(aviso, bloqueante) {
    var titulos = { manutencao: 'Manutenção programada',
      atualizacao: 'Atualização em andamento', info: 'Aviso' };
    mostrarSplash(aviso.titulo || titulos[aviso.tipo] || 'Aviso',
      aviso.mensagem || '');
    var extra = overlay.querySelector('#roteador-extra');
    extra.textContent = aviso.previsao_retorno
      ? 'Previsão de retorno: ' + aviso.previsao_retorno : '';
    if (bloqueante) {
      botoes([{ texto: 'Tentar de novo', principal: true,
        onclick: function () { location.reload(); } }]);
    }
  }

  function banner(aviso) {
    var bar = document.createElement('div');
    bar.setAttribute('role', 'status');
    bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483647;' +
      'background:#051D40;color:#fff;padding:12px 18px;text-align:center;' +
      'font-family:Inter,system-ui,sans-serif;font-size:15px;line-height:1.4';
    bar.textContent = (aviso.titulo ? aviso.titulo + ' — ' : '') +
      (aviso.mensagem || '') +
      (aviso.previsao_retorno ? ' Previsão: ' + aviso.previsao_retorno : '');
    (document.body || document.documentElement).appendChild(bar);
    setTimeout(function () { bar.remove(); },
      Math.max(3, aviso.segundos || 6) * 1000);
  }

  function manutencao(cfg) {
    mostrarSplash('Radar em manutenção',
      'Não conseguimos confirmar o servidor no ar agora. ' +
      'Tente de novo em instantes — se persistir, fale com o Eduardo.');
    var lista = [{ texto: 'Tentar de novo', principal: true,
      onclick: function () { location.reload(); } }];
    if (cfg.primario) lista.push({ texto: 'Abrir mesmo assim',
      href: destino(cfg.primario) });
    botoes(lista);
  }

  function rotear(cfg, aviso) {
    mostrarSplash(cfg.mensagem || PADRAO.mensagem,
      'Verificando o servidor… na primeira abertura do dia pode ' +
      'levar até 1 minuto.');
    var extra = overlay.querySelector('#roteador-extra');
    if (aviso) {
      extra.textContent = (aviso.titulo ? aviso.titulo + ' — ' : '') +
        (aviso.mensagem || '');
    } else {
      /* PWA oficial (Edu 16/12): orienta sem bloquear a entrada. */
      extra.textContent = 'Novo app oficial: ao abrir o Radar, instale ' +
        'o app no celular/computador quando ele oferecer — depois é só ' +
        'abrir pelo ícone novo.';
    }
    var esperaAviso = aviso
      ? new Promise(function (r) {
          setTimeout(r, Math.max(0, aviso.segundos || 4) * 1000); })
      : Promise.resolve();
    var timeout = Math.min(cfg.timeout_ms || PADRAO.timeout_ms, 12000);

    function tentar(base) {
      if (!base) return Promise.reject(new Error('sem destino'));
      if (new URL(base, location.href).origin === location.origin) {
        return Promise.reject(new Error('já está no destino'));
      }
      return saude(base, timeout).then(function () { return base; });
    }

    /* Hosts em ordem (Northflank -> Railway -> Render), cache 5 min do
       host bom; primario retestado em 2o plano p/ voltar sozinho. */
    var hosts = (cfg.hosts && cfg.hosts.length) ? cfg.hosts
      : [cfg.primario, cfg.contingencia].filter(Boolean);
    var cacheHost = null;
    try { var c = JSON.parse(localStorage.getItem('centrobor_host_radar') || 'null');
      if (c && Date.now() - c.ts < 5 * 60 * 1000 &&
          hosts.some(function (h) { return h.replace(/\/$/, '') === c.host; }))
        cacheHost = c.host + '/';
    } catch (e) { /* sem cache: testa na ordem */ }
    function gravar(h) { try { localStorage.setItem('centrobor_host_radar',
      JSON.stringify({ host: h.replace(/\/$/, ''), ts: Date.now() })); } catch (e) {} }
    function sequencia(lista) {
      return lista.reduce(function (p, h) {
        return p.catch(function () { return tentar(h).then(function (b) { gravar(b); return b; }); });
      }, Promise.reject(new Error('inicio')));
    }
    (cacheHost
      ? (cacheHost !== hosts[0]
          ? tentar(hosts[0]).then(function (b) { gravar(b); }).catch(function () {})
          : Promise.resolve()).then(function () { return cacheHost; })
      : sequencia(hosts))
      .then(function (base) {
        return esperaAviso.then(function () {
          location.replace(destino(base));
        });
      })
      .catch(function () { manutencao(cfg); });
  }

  function iniciar() {
    var viradaPadrao = Date.parse(PADRAO.ativo_desde);
    if (params.roteador || Date.now() >= viradaPadrao) {
      mostrarSplash(PADRAO.mensagem, 'Verificando o servidor…');
    }
    fetch('dados/roteador.json', { cache: 'no-store' })
      .then(function (res) { return res.ok ? res.json() : PADRAO; })
      .catch(function () { return PADRAO; })
      .then(function (cfg) {
        cfg = Object.assign({}, PADRAO, cfg || {});
        var d = decidir(cfg, Date.now(), params);
        if (d.acao === 'nada') {
          if (overlay) overlay.remove();
          return;
        }
        if (d.acao === 'aviso_bloqueante') return telaAviso(cfg.aviso, true);
        if (d.acao === 'aviso_banner') return banner(cfg.aviso);
        rotear(cfg, d.aviso);
      });
  }

  iniciar(); /* já no <head>: splash antes do login pintar */
})();
