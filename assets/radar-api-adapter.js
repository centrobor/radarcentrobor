/*
 * Radar Centrobor (portal antigo) — adaptador de fonte de dados.
 *
 * Objetivo: manter design, layout e login inicial exatamente como estão,
 * trocando apenas a FONTE das consultas: em vez de baixar os JSONs gigantes
 * de dados/ (ou abas via OpenSheet), as páginas leem do BD do Radar 2 pela
 * API compatível, já filtrada pela sessão no servidor (vendedor só vê o
 * próprio; ADM/coordenador veem todos). Se a API falhar (rede, timeout,
 * 401/403/404 ou qualquer !ok), cai para a URL original (JSON/OpenSheet),
 * sem quebrar a página — fallback temporário da transição.
 *
 * Regras:
 * - Intercepta window.fetch somente para GET de dados/<dataset>.json e
 *   opensheet.elk.sh/<id>/<aba conhecida>. Todo o resto passa intacto.
 * - cadastro.json (e aba cadastro) NUNCA vai para a API: login antigo segue.
 * - faturados_<nome>.json -> faturados.json?seller_code=<código>.
 *   Para vendedor (não-ADM), pedir faturados de outro vendedor NÃO baixa
 *   nada: retorna [] local. Isso evita baixar os ~70 MB da equipe na página
 *   do vendedor e evita somar o próprio faturamento várias vezes no KPI
 *   global (a API, por sessão, devolveria os dados do próprio vendedor em
 *   cada seller_code pedido). ADM/coordenador baixa cada um normalmente.
 * - faturados_resumo*, *manifest* e abas Pedidos/leads/equipamentos/
 *   Faturamento (sem dataset conhecido): fallback direto, sem tentar API.
 * - catalogo_*.json e config_catalogo.json são mapeados para a API
 *   (se o backend responder 403 para o papel, cai para o JSON original).
 * MODO JSON TRAVADO (v8, 16/12/2026, decisao do Edu)
 * Cache (v9, 18/12/2026): numeros antigos presos no cache local de
 * alguns usuarios. Purga unica das chaves radar_cache_* do
 * localStorage (so cache de dados; login/preferencias intactos) +
 * cache-buster por janela de 15 min nos JSONs locais: dentro da
 * janela o cache HTTP e reusado (parcimonia, zero quota - arquivo
 * estatico do GitHub Pages); virada a janela, baixa fresco.: portal antigo
 * NAO chama a API/TiDB em nenhuma pagina (nem adm, nem login
 * paralelo). Dataset conhecido e servido do JSON local de dados/
 * (atualizado pelo Dzyon/OpenSheet); se o arquivo local faltar ou
 * falhar, cai para a URL original (OpenSheet/JSON). Aba faturados
 * (sem dados/faturados.json) e abas desconhecidas seguem na URL
 * original (OpenSheet, sem tocar o BD). Para reverter: trocar
 * MODO_JSON_TRAVADO para false, subir ?v= nas paginas e publicar.
 * Contingencia (v7, 16/12/2026): BD do Radar 2 fora (cota TiDB).
 * Sonda curta (3 s); API fora (timeout/rede/5xx) marca "down" por
 * 5 min na sessao e TODOS os datasets — inclusive os gigantes —
 * voltam para a URL original (JSON/OpenSheet de dados/, atualizado
 * pelo Dzyon), sem retry que estoure o timeout da pagina. Sessao
 * invalida com API no ar mantem o comportamento anterior ([] +
 * aviso de login nos gigantes). Quando o BD voltar, a sonda passa
 * e a API volta sozinha.
 * Perf (v6): card de status "nuvem" com icone animado por estado
 * (consultando/gerando/atualizacao/erro) e certinho animado ao concluir.
 * Perf (v5): watchdog por progresso/estilo computado (overlay
 * oculto por CSS nao dispara aviso); token vinculado ao usuario
 * legado (radar_usuario) — token de outro vendedor/ADM nunca e
 * reusado em outra pagina; reconexao automatica pelo cadastro
 * provisorio sem pedir senha; aviso de sessao so com 401 confirmado
 * apos reconexao; timeout tenta de novo sem pedir login.
 * Perf (v3): sessão legada via Bearer (cookie cross-site de terceiro
 * pode ser bloqueado; login guarda legacy_token, chamadas mandam
 * Authorization); ranking da equipe vem agregado de
 * /api/compat/ranking.json (1 linha sintética/vendedor p/ KPI, sem
 * baixar faturados de todos); dataset gigante em página de vendedor
 * NUNCA cai no fallback JSON (~92 MB travava >60s) — retorna [] com
 * aviso visível de sessão/API; watchdog esconde loading preso;
 * tabelas com content-visibility (virtualização de render).
 * - Perf (v2), só em páginas /vendedores/: faturados pede
 *   ?desde=YYYY-MM (13 meses atrás; cobre ano atual, semestre e Farol de
 *   1 ano da página) e ?campos= enxutos (só os usados pela página);
 *   aprovados/aprovadosfaturados/cotacoes idem campos enxutos (sem
 *   desde: KPI todo-período/cotações ativas precisam do histórico);
 *   carteiraclientes campos minimizados + aliases legados (Nome Chave,
 *   Representante etc., sem contato/documento/endereço). Fora de
 *   /vendedores/ (admin/raiz) nada muda: completo, sem desde/campos.
 * - Cache: nada de payload em localStorage. Só deduplicação em memória
 *   (requisições idênticas simultâneas/repetidas em até 5 min compartilham
 *   a mesma resposta, via clone) e cache HTTP do navegador
 *   (cache:'default', para aproveitar ETag/Cache-Control curto do backend,
 *   mesmo quando a página pede no-cache/no-store).
 * - Login (página raiz): no submit de #login-form, em paralelo e sem
 *   bloquear/atrasar/mostrar erro, cria a sessão do Radar 2 via
 *   POST /api/login (keepalive, para sobreviver ao redirect do login
 *   antigo). Senha nunca é gravada nem registrada.
 */
(function () {
  'use strict';
  if (window.__radarApiAdapterInstalled) return;
  window.__radarApiAdapterInstalled = true;

  // v9: purga unica do cache de dados + buster por janela (18/12/2026).
  // v8: trava JSON permanente (Edu, 16/12/2026) — poupar quota TiDB.
  // Reverter = false aqui + bump do ?v= do script nas 13 paginas.
  var MODO_JSON_TRAVADO = true;
  var API_BASE = 'https://radarcentrobor-2-teste.onrender.com';
  // Base de dados/ derivada do src deste script (assets/ -> ../dados/).
  var BASE_DADOS = null;
  try {
    var scriptSrc = document.currentScript && document.currentScript.src;
    if (scriptSrc) BASE_DADOS = new URL('../dados/', scriptSrc).href;
  } catch (_) {}
  // Datasets com arquivo local em dados/ (conferido 16/12/2026).
  // Fora da lista (faturados, campanhas, catalogo via aba): URL original.
  var LOCAL_DATASETS = {
    apresentacao: 1, aprovados: 1, aprovadosfaturados: 1, atalhos: 1,
    banners: 1, banners_recep: 1, campanha_clientes_inativos: 1,
    campanhas_especiais: 1, carteiraclientes: 1, comemorar: 1,
    config_catalogo: 1, cotacoes: 1, dolar: 1, informacoes: 1,
    meta_faturamento: 1, meta_faturamento_consolidado_meses: 1,
    metas: 1, painel: 1, pedidos: 1, postagens: 1,
    postagens_recep: 1, video: 1
  };
  // v7 contingencia: sonda curta p/ cair no JSON sem estourar o
  // timeout da pagina (9-15 s). API sadia e quente responde bem
  // abaixo disso; cold start/fora = JSON original nesta pagina.
  var TIMEOUT_MS = 3500;
  var API_DOWN_MS = 5 * 60 * 1000;
  var apiDownUntil = 0;
  try {
    apiDownUntil = Number(window.sessionStorage &&
      window.sessionStorage.getItem('radar_api_down_until')) || 0;
  } catch (_) {}
  function apiDown() { return apiDownUntil > Date.now(); }
  function markApiDown() {
    apiDownUntil = Date.now() + API_DOWN_MS;
    try {
      if (window.sessionStorage) {
        window.sessionStorage.setItem('radar_api_down_until',
          String(apiDownUntil));
      }
    } catch (_) {}
  }
  var CACHE_TTL_MS = 5 * 60 * 1000; // dedup em memória: 5 min
  var BREAKER_MS = 60000;

  var originalFetch = window.fetch.bind(window);
  var TOKEN_KEY = 'radar_api_legacy_token';
  // v9: uma unica vez por maquina, apaga o cache de dados preso
  // (radar_cache_v3:* etc.) para a pagina reler os JSONs atuais.
  // Nao toca login (radar_usuario), preferencias nem notificacoes.
  try {
    if (window.localStorage &&
        window.localStorage.getItem('radar_cache_purge_v9') !== '1') {
      var apagar = [];
      for (var i = 0; i < window.localStorage.length; i++) {
        var chave = window.localStorage.key(i);
        if (chave && chave.indexOf('radar_cache_') === 0 &&
            chave !== 'radar_cache_purge_v9') apagar.push(chave);
      }
      apagar.forEach(function (chave) {
        window.localStorage.removeItem(chave);
      });
      window.localStorage.setItem('radar_cache_purge_v9', '1');
    }
  } catch (_) {}
  // Janela de 15 min: mesma URL (cache HTTP) dentro da janela,
  // URL nova na virada (dado fresco sem gastar quota).
  function janelaCache() {
    return Math.floor(Date.now() / (15 * 60 * 1000));
  }
  function legacyUser() {
    try {
      if (window.localStorage &&
          window.localStorage.getItem('radar_logged_out') === 'true') return null;
      var raw = window.localStorage &&
        window.localStorage.getItem('radar_usuario');
      var u = raw ? JSON.parse(raw) : null;
      if (!u) return null;
      return { id: u.id != null ? String(u.id) : '',
        email: String(u.email || '').trim().toLowerCase(),
        nome: String(u.nome_usuario || '').trim().toLowerCase() };
    } catch (_) { return null; }
  }
  function tokenOwnerMatches(owner) {
    var u = legacyUser();
    if (!u) return true; // pagina de login: token nasce do submit
    if (!owner) return false; // token antigo sem dono: nao reusar
    return (!!owner.email && owner.email === u.email) ||
      (!!owner.id && owner.id === u.id) ||
      (!!owner.nome && owner.nome === u.nome);
  }
  function storedToken() {
    try {
      var raw = window.localStorage && window.localStorage.getItem(TOKEN_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || !data.token || (data.exp && data.exp < Date.now())) return null;
      if (!tokenOwnerMatches(data.owner)) return null;
      return data.token;
    } catch (_) { return null; }
  }
  function saveToken(token, exp, owner) {
    try {
      if (window.localStorage && token) {
        var u = owner || legacyUser() || {};
        window.localStorage.setItem(TOKEN_KEY, JSON.stringify({
          token: token,
          exp: exp || (Date.now() + 30 * 24 * 3600000),
          owner: { id: u.id != null ? String(u.id) : '',
            email: String(u.email || '').trim().toLowerCase(),
            nome: String(u.nome || u.nome_usuario || '').trim().toLowerCase() }
        }));
      }
    } catch (_) {}
  }
  function clearToken() {
    try { if (window.localStorage) window.localStorage.removeItem(TOKEN_KEY); } catch (_) {}
  }
  function authHeaders(extra) {
    var headers = {};
    for (var k in (extra || {})) headers[k] = extra[k];
    var token = storedToken();
    if (token) headers.Authorization = 'Bearer ' + token;
    return headers;
  }
  var GIANT_DATASETS = { faturados: 1, carteiraclientes: 1, cotacoes: 1,
    aprovados: 1, aprovadosfaturados: 1 };
  /* Card de carregamento/atualizacao no canto inferior direito (Edu
     15/12): substitui a faixa de cima (#connection-status /
     #hybrid-sync-status escondidas). Mostra status enquanto a pagina
     e gerada, atualizacao detectada (ETag mudou) e, se a sessao do
     nuvem nao confirmar, login inline (senha do Radar 2) sem sair
     da pagina — ADM logado no antigo nao fica em loop de aviso. */
  var cardState = { pending: 0, done: 0, total: 0, errors: 0, lastProgress: Date.now(),
    updated: false, hideTimer: null, loginShown: false };
  function cardEl() {
    var el = document.getElementById('radar-status-card');
    if (el || !document.body) return el;
    var style = document.createElement('style');
    style.textContent =
      '#connection-status,#hybrid-sync-status{display:none!important}' +
      '#radar-status-card{position:fixed;right:16px;bottom:16px;z-index:99999;' +
      'width:min(340px,calc(100vw - 32px));background:rgba(255,255,255,.92);' +
      'backdrop-filter:blur(14px);border:1px solid rgba(15,42,67,.1);border-radius:18px;' +
      'box-shadow:0 16px 44px rgba(15,42,67,.22);padding:14px 16px;' +
      'font:500 13.5px system-ui,sans-serif;color:#16324f;' +
      'transition:opacity .35s,transform .35s}' +
      '@media(max-width:760px){#radar-status-card{bottom:96px}}' +
      '#radar-status-card.rsc-hide{opacity:0;transform:translateY(10px);pointer-events:none}' +
      '#radar-status-card .rsc-head{display:flex;align-items:center;gap:10px;font-weight:800}' +
      '#radar-status-card{animation:rsc-in .35s ease both}' +
      '@keyframes rsc-in{from{opacity:0;transform:translateY(12px) scale(.98)}}' +
      '#radar-status-card .rsc-icon{width:36px;height:36px;flex:0 0 auto;border-radius:50%;' +
      'display:grid;place-items:center;color:#1e6fb8;background:linear-gradient(145deg,#e3f0fc,#eef7ff);' +
      'box-shadow:inset 0 0 0 1px rgba(30,111,184,.14)}' +
      '#radar-status-card .rsc-icon svg{width:21px;height:21px;overflow:visible}' +
      '#radar-status-card .rsc-icon[data-state="ok"]{color:#fff;background:linear-gradient(145deg,#22c55e,#15803d);' +
      'box-shadow:0 6px 16px rgba(22,163,74,.35);animation:rsc-pop .45s cubic-bezier(.2,1.6,.4,1) both}' +
      '#radar-status-card .rsc-icon[data-state="update"]{color:#7c3aed;background:linear-gradient(145deg,#ede9fe,#f5f3ff)}' +
      '#radar-status-card .rsc-icon[data-state="warn"],#radar-status-card .rsc-icon[data-state="error"]' +
      '{color:#b45309;background:linear-gradient(145deg,#fef3c7,#fffbeb)}' +
      '#radar-status-card .rsc-icon[data-state="lock"]{color:#0f766e;background:linear-gradient(145deg,#ccfbf1,#f0fdfa)}' +
      '@keyframes rsc-pop{0%{transform:scale(.55)}60%{transform:scale(1.14)}100%{transform:scale(1)}}' +
      '#radar-status-card .rsc-i-cloud{animation:rsc-float 1.6s ease-in-out infinite}' +
      '@keyframes rsc-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-1.6px)}}' +
      '#radar-status-card .rsc-i-arrow{animation:rsc-drop 1.1s ease-in-out infinite}' +
      '@keyframes rsc-drop{0%,100%{transform:translateY(-1px);opacity:.55}55%{transform:translateY(1.8px);opacity:1}}' +
      '#radar-status-card .rsc-i-spin{transform-origin:center;animation:rsc-rot 1.15s linear infinite}' +
      '@keyframes rsc-rot{to{transform:rotate(360deg)}}' +
      '#radar-status-card .rsc-i-line{stroke-dasharray:14;stroke-dashoffset:14;animation:rsc-draw 1.3s ease infinite}' +
      '#radar-status-card .rsc-i-line2{animation-delay:.25s}' +
      '@keyframes rsc-draw{0%{stroke-dashoffset:14}55%,100%{stroke-dashoffset:0}}' +
      '#radar-status-card .rsc-i-check{stroke-dasharray:16;stroke-dashoffset:16;animation:rsc-draw .5s .18s ease forwards}' +
      '#radar-status-card .rsc-i-ring{stroke-dasharray:64;stroke-dashoffset:64;animation:rsc-draw .55s ease forwards}' +
      '#radar-status-card .rsc-i-pulse{transform-origin:center;animation:rsc-pulse 1.4s ease-in-out infinite}' +
      '@keyframes rsc-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.12)}}' +
      '#radar-status-card .rsc-i-shake{animation:rsc-shake .5s ease both}' +
      '@keyframes rsc-shake{0%,100%{transform:translateX(0)}25%{transform:translateX(-1.6px)}75%{transform:translateX(1.6px)}}' +
      '@media(prefers-reduced-motion:reduce){#radar-status-card,#radar-status-card *{animation:none!important}}' +
      '#radar-status-card .rsc-sub{margin-top:5px;color:#5b7186;font-size:12.5px;line-height:1.45}' +
      '#radar-status-card .rsc-bar{height:6px;border-radius:99px;background:#e3edf7;margin-top:10px;overflow:hidden}' +
      '#radar-status-card .rsc-bar i{display:block;height:100%;border-radius:99px;' +
      'background:linear-gradient(90deg,#1e6fb8,#22c55e,#1e6fb8);background-size:200% 100%;' +
      'animation:rsc-shimmer 1.4s linear infinite;transition:width .4s}' +
      '@keyframes rsc-shimmer{to{background-position:-200% 0}}' +
      '#radar-status-card input{width:100%;box-sizing:border-box;margin-top:8px;padding:10px 12px;' +
      'border:1px solid #cfdeee;border-radius:12px;font:inherit}' +
      '#radar-status-card button.rsc-go{width:100%;margin-top:10px;padding:11px;border:0;' +
      'border-radius:12px;background:#14532d;color:#fff;font:inherit;font-weight:800;cursor:pointer}' +
      '#radar-status-card .rsc-x{margin-left:auto;border:0;background:none;font-size:17px;cursor:pointer;color:#7d93a9}';
    document.head.appendChild(style);
    el = document.createElement('div');
    el.id = 'radar-status-card';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.innerHTML = '<div class="rsc-head"><span class="rsc-icon" data-state="cloud"></span>' +
      '<span class="rsc-title">Consultando a nuvem…</span>' +
      '<button type="button" class="rsc-x" aria-label="Fechar">×</button></div>' +
      '<div class="rsc-sub"></div><div class="rsc-bar"><i style="width:4%"></i></div>' +
      '<div class="rsc-login" hidden></div>';
    el.querySelector('.rsc-x').addEventListener('click', function () {
      el.classList.add('rsc-hide');
    });
    document.body.appendChild(el);
    return el;
  }
  var RSC_ICONS = {
    cloud: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path class="rsc-i-cloud" d="M17.5 19a4.5 4.5 0 0 0 .4-8.98 6.5 6.5 0 0 0-12.6 1.7A4 4 0 0 0 6 19h11.5Z"/>' +
      '<path class="rsc-i-arrow" d="M12 11v6m0 0 2.4-2.4M12 17l-2.4-2.4"/></svg>',
    page: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<rect x="4" y="3" width="16" height="18" rx="3"/>' +
      '<path class="rsc-i-line" d="M8 9h8"/><path class="rsc-i-line rsc-i-line2" d="M8 13h5"/>' +
      '<circle cx="17" cy="17" r="1" fill="currentColor" stroke="none"/></svg>',
    update: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path class="rsc-i-spin" d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5"/></svg>',
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<circle class="rsc-i-ring" cx="12" cy="12" r="10" stroke-width="1.6" opacity=".65"/>' +
      '<path class="rsc-i-check" d="m7.5 12.5 3 3 6-6.5"/></svg>',
    warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path class="rsc-i-shake" d="M12 4 2.8 20h18.4L12 4Z"/><path d="M12 10v4.5"/>' +
      '<circle cx="12" cy="17.4" r=".6" fill="currentColor"/></svg>',
    error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path class="rsc-i-pulse" d="M6.5 18.5a4 4 0 0 1-.6-7.94 6.5 6.5 0 0 1 12.4-1.4"/>' +
      '<path d="m4 4 16 16"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<rect class="rsc-i-pulse" x="5" y="10.5" width="14" height="9.5" rx="2.5"/>' +
      '<path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/><circle cx="12" cy="15.2" r="1.2" fill="currentColor" stroke="none"/></svg>'
  };
  function cardRender(title, sub, state) {
    var el = cardEl(); if (!el) return;
    if (state === true) state = 'ok';
    if (!state) state = 'cloud';
    el.classList.remove('rsc-hide');
    el.querySelector('.rsc-title').textContent = title;
    el.querySelector('.rsc-sub').textContent = sub || '';
    var icon = el.querySelector('.rsc-icon');
    if (icon && icon.getAttribute('data-state') !== state) {
      icon.setAttribute('data-state', state);
      icon.innerHTML = RSC_ICONS[state] || RSC_ICONS.cloud;
    } else if (icon && !icon.innerHTML) {
      icon.innerHTML = RSC_ICONS[state] || RSC_ICONS.cloud;
    }
    var final = state === 'ok' || state === 'warn' || state === 'error';
    var pct = cardState.total
      ? Math.max(4, Math.round(cardState.done / cardState.total * 100)) : 4;
    el.querySelector('.rsc-bar i').style.width = (final ? 100 : pct) + '%';
  }
  function cardProgresso() {
    var pct = cardState.total ? cardState.done / cardState.total : 0;
    if (pct >= 0.7 && cardState.done > 0) {
      cardRender('Gerando a página…',
        cardState.done + ' de ' + cardState.total + ' fontes da nuvem · montando a tela', 'page');
    } else {
      cardRender('Consultando a nuvem…',
        cardState.done + ' de ' + cardState.total + ' fontes · buscando os dados', 'cloud');
    }
  }
  function cardStart() {
    cardState.pending++; cardState.total++; cardState.lastProgress = Date.now();
    clearTimeout(cardState.hideTimer);
    cardProgresso();
  }
  function cardFinish(ok, updated) {
    cardState.lastProgress = Date.now();
    cardState.pending = Math.max(0, cardState.pending - 1);
    cardState.done++;
    if (!ok) cardState.errors++;
    if (updated) cardState.updated = true;
    if (cardState.pending > 0) { cardProgresso(); return; }
    if (cardState.loginShown) return;
    var hora = new Date().toLocaleTimeString('pt-BR',
      { hour: '2-digit', minute: '2-digit' });
    clearTimeout(cardState.hideTimer);
    var esconderEm = 4200;
    if (cardState.errors && cardState.done === cardState.errors) {
      cardRender('Nuvem indisponível agora',
        'A página segue com o que já carregou. Tente atualizar em instantes.', 'error');
    } else if (cardState.updated) {
      cardRender('Atualização detectada',
        'Dados novos da nuvem chegando…', 'update');
      esconderEm = 5400;
      setTimeout(function () {
        if (cardState.pending === 0 && !cardState.loginShown) {
          cardRender('Dados atualizados da nuvem',
            'Atualização carregada às ' + hora + '.', 'ok');
        }
      }, 950);
    } else if (cardState.errors) {
      cardRender('Dados atualizados da nuvem',
        'Quase tudo carregou · ' + hora + '. Algumas fontes demoraram.', 'warn');
    } else {
      cardRender('Dados atualizados da nuvem',
        cardState.done + ' fonte(s) consultada(s) · ' + hora, 'ok');
    }
    cardState.hideTimer = setTimeout(function () {
      var el = document.getElementById('radar-status-card');
      if (el && !cardState.loginShown) el.classList.add('rsc-hide');
    }, esconderEm);
  }
  function avisoSessao() {
    if (cardState.loginShown) return;
    cardState.loginShown = true;
    var el = cardEl(); if (!el) return;
    clearTimeout(cardState.hideTimer);
    cardRender('Reconectar à nuvem',
      'Sua sessão do Radar 2 não confirmou. Entre com a senha do ' +
      'portal novo para carregar os dados pesados sem travar.', 'lock');
    var box = el.querySelector('.rsc-login');
    box.hidden = false;
    var lastId = '';
    try { lastId = window.localStorage.getItem('radar_api_last_id') || ''; } catch (_) {}
    box.innerHTML =
      '<input class="rsc-user" type="text" autocomplete="username" ' +
      'placeholder="E-mail ou código do Radar 2" value="' +
      lastId.replace(/"/g, '&quot;') + '">' +
      '<input class="rsc-pass" type="password" autocomplete="current-password" ' +
      'placeholder="Senha do Radar 2">' +
      '<button type="button" class="rsc-go">Entrar e carregar dados</button>' +
      '<div class="rsc-sub rsc-login-msg"></div>';
    var go = box.querySelector('.rsc-go');
    var submit = function () {
      var id = box.querySelector('.rsc-user').value.trim();
      var pw = box.querySelector('.rsc-pass').value;
      var msg = box.querySelector('.rsc-login-msg');
      if (!id || !pw) { msg.textContent = 'Preencha usuário e senha.'; return; }
      go.disabled = true; go.textContent = 'Entrando…';
      parallelLogin(id, pw).then(function (ok) {
        if (ok) {
          try { window.localStorage.setItem('radar_api_last_id', id); } catch (_) {}
          cardRender('Sessão confirmada', 'Recarregando os dados da nuvem…', 'ok');
          setTimeout(function () { window.location.reload(); }, 500);
        } else {
          go.disabled = false; go.textContent = 'Entrar e carregar dados';
          msg.textContent = 'Usuário ou senha do Radar 2 não conferem.';
        }
      });
    };
    go.addEventListener('click', submit);
    box.querySelector('.rsc-pass').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') submit();
    });
  }
  function mostrarAviso(mensagem) {
    cardRender('Aviso', mensagem, 'warn');
    clearTimeout(cardState.hideTimer);
    cardState.hideTimer = setTimeout(function () {
      var el = document.getElementById('radar-status-card');
      if (el && !cardState.loginShown) el.classList.add('rsc-hide');
    }, 6000);
  }

  var SELLER_FILES = {
    faturados_dimas: '2',
    faturados_helio: '3',
    faturados_fabiano: '24',
    faturados_fabio: '33',
    faturados_matheus: '49',
    faturados_lorena: '51',
    faturados_cesar: '55',
    faturados_juliana: '20',
    faturados_valeria: '60',
    faturados_luan: '61'
  };

  // Datasets conhecidos vindos de abas OpenSheet (inventário das páginas).
  var KNOWN_TABS = {
    apresentacao: 1, aprovados: 1, aprovadosfaturados: 1, atalhos: 1,
    banners: 1, banners_recep: 1, campanha_clientes_inativos: 1,
    campanhas: 1, campanhas_especiais: 1, carteiraclientes: 1,
    comemorar: 1, cotacoes: 1, dolar: 1, faturados: 1, informacoes: 1,
    meta_faturamento: 1, meta_faturamento_consolidado_meses: 1,
    metas: 1, painel: 1, postagens: 1, postagens_recep: 1, video: 1,
    config_catalogo: 1
  };

  // Abas sem dataset conhecido na API compatível: fallback direto.
  // (Pedidos = planilha de pedidos de compra; leads/equipamentos/Faturamento
  // idem. Comparação após normalizar, então vale qualquer caixa.)
  var FALLBACK_TABS = {
    leads: 1, equipamentos: 1, faturamento: 1,
    cadastro: 1, usuarios: 1, users: 1, senhas: 1
  };

  var ALIASES = {
    aprovados_faturados: 'aprovadosfaturados',
    carteira_clientes: 'carteiraclientes',
    meta_consolidado_meses: 'meta_faturamento_consolidado_meses',
    consolidado_meses: 'meta_faturamento_consolidado_meses',
    campanha_especial: 'campanhas_especiais',
    campanha: 'campanhas'
  };

  // Campos enxutos da página do vendedor (v2). Faturados: lista fechada
  // dos campos que a página usa (tabela/KPI/Farol/ficha). Aprovados,
  // aprovadosfaturados e cotações: colunas da tabela/KPI + Vendedor
  // (filtro por nome/código na página) + aliases de identidade/cidade
  // usados na resolução da ficha. Carteira: minimizados (snake_case do
  // BD) + aliases legados que a página lê (Representante filtra a
  // carteira; Nome Chave/Nome/Razão Social/Código/Cidade/UF/ATivo/
  // Inativo montam Farol e ficha) — sem contato, documento ou endereço.
  var VENDEDOR_CAMPOS = {
    faturados: ['Data', 'Nome Chave', 'Empresa', 'Cliente', 'Razão Social',
      'Produto', 'Descrição', 'Quantidade', 'Qtd', 'Valor Mercadoria',
      'Total Bruto', 'Valor Total', 'Cod. Vendedor', 'Vendedor',
      'Código de pedido', 'Nota Fiscal', 'Pedido', 'NF', 'Cidade', 'UF'],
    aprovados: ['Data', 'Competência', 'Cliente', 'Nome Chave',
      'Razão Social', 'Empresa', 'Produto', 'Descrição', 'Descricao',
      'Quantidade', 'Qtd', 'Total Bruto', 'Total Líquido', 'Valor Total',
      'Vendedor', 'Cod. Vendedor', 'Cidade', 'UF', 'Município',
      'Código de pedido', 'Pedido', 'Nº Pedido'],
    aprovadosfaturados: ['Data', 'Competência', 'Cliente', 'Nome Chave',
      'Razão Social', 'Empresa', 'Produto', 'Descrição', 'Descricao',
      'Quantidade', 'Qtd', 'Total Bruto', 'Total Líquido', 'Valor Total',
      'Vendedor', 'Cod. Vendedor', 'Cidade', 'UF', 'Município',
      'Código de pedido', 'Pedido', 'Nº Pedido'],
    cotacoes: ['Número', 'Data Criação', 'Data de Criação', 'Razão Social',
      'Cliente', 'Nome Chave', 'Empresa', 'Valor Total', 'Situação Versão',
      'Vendedor', 'Cod. Vendedor', 'Cidade', 'UF', 'Município'],
    carteiraclientes: ['seller_code', 'cliente', 'razao_social', 'nome',
      'nome_chave', 'codigo_cliente', 'representante', 'cidade', 'uf',
      'pais', 'segmento', 'situacao', 'ativo', 'tipo_pessoa', 'grupo',
      'data', 'ultima_compra', 'ultima_interacao',
      'Cliente', 'Nome Chave', 'Nome/Razão Social', 'Razão Social',
      'Código', 'Codigo', 'Representante', 'Cidade', 'UF', 'Município',
      'País', 'Ramo', 'ATivo/Inativo', 'Física/Juridica', 'Dt.Cadastro']
  };

  function isVendedorPage() {
    var path = '';
    try { path = new URL(window.location.href).pathname; } catch (_) {
      path = String((window.location && window.location.pathname) || '');
    }
    return path.indexOf('/vendedores/') !== -1;
  }

  // YYYY-MM de 13 meses atrás (mês corrente - 13).
  function desde13Meses(ref, meses) {
    var d = ref || new Date();
    var total = d.getFullYear() * 12 + d.getMonth() - (meses || 13);
    var ano = Math.floor(total / 12);
    var mes = total - ano * 12 + 1;
    return ano + '-' + (mes < 10 ? '0' : '') + mes;
  }

  function normalizeName(raw) {
    var name = String(raw || '').trim().toLowerCase();
    try { name = decodeURIComponent(name); } catch (_) {}
    name = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    name = name.replace(/[\s-]+/g, '_').replace(/\.json$/, '');
    return ALIASES[name] || name;
  }

  function isCatalog(dataset) {
    return dataset === 'config_catalogo' || dataset.indexOf('catalogo_') === 0;
  }

  // Retorna { dataset, sellerCode, apiUrl } ou null (não interceptar).
  function mapUrl(urlString) {
    var url;
    try { url = new URL(urlString, window.location.href); } catch (_) { return null; }
    var dataset = null;
    var sellerCode = null;

    if (url.hostname === 'opensheet.elk.sh') {
      var parts = url.pathname.split('/').filter(Boolean);
      if (parts.length < 2) return null;
      var tab = normalizeName(parts[parts.length - 1]);
      if (FALLBACK_TABS[tab]) return null;
      if (tab === 'pedidos') return { dataset: 'pedidos', pedidosCompra: true,
        apiUrl: API_BASE + '/api/admin/pedidos-compra?limit=1000&offset=0' };
      if (SELLER_FILES[tab]) { dataset = 'faturados'; sellerCode = SELLER_FILES[tab]; }
      else if (KNOWN_TABS[tab] || isCatalog(tab)) dataset = tab;
      else return null; // aba desconhecida: fallback, sem tentar API
    } else {
      var match = url.pathname.match(/\/dados\/([^/]+)\.json$/i) ||
                  url.pathname.match(/^dados\/([^/]+)\.json$/i);
      if (!match) return null;
      var name = normalizeName(match[1]);
      // Nunca API: cadastro (login antigo), resumo/manifests (controle).
      if (name === 'cadastro' || name === 'usuarios' || name === 'users' ||
          name === 'senhas' || name.indexOf('faturados_resumo') === 0 ||
          name.indexOf('manifest') !== -1) return null;
      if (name === 'pedidos') return { dataset: 'pedidos', pedidosCompra: true,
        apiUrl: API_BASE + '/api/admin/pedidos-compra?limit=1000&offset=0' };
      if (SELLER_FILES[name]) { dataset = 'faturados'; sellerCode = SELLER_FILES[name]; }
      else dataset = name; // inclui catalogo_* e config_catalogo
    }

    var params = [];
    if (sellerCode) params.push('seller_code=' + encodeURIComponent(sellerCode));
    var desde = null;
    var campos = null;
    if (VENDEDOR_CAMPOS[dataset] &&
        (isVendedorPage() || dataset !== 'carteiraclientes')) {
      campos = VENDEDOR_CAMPOS[dataset];
      if (dataset === 'faturados') {
        desde = desde13Meses(null, isVendedorPage() ? 13 : 25);
        params.push('desde=' + encodeURIComponent(desde));
      }
      params.push('campos=' + encodeURIComponent(campos.join(',')));
    }
    var apiUrl = API_BASE + '/api/compat/dados/' + dataset + '.json' +
      (params.length ? '?' + params.join('&') : '');
    return { dataset: dataset, sellerCode: sellerCode, desde: desde,
             campos: campos, apiUrl: apiUrl };
  }

  // ---- estado em memória (nada em localStorage) ----
  var responseCache = new Map(); // apiUrl -> { promise, expires }
  var datasetFailure = new Map(); // dataset -> expires (403/404/etc.)
  var breakerUntil = 0; // 401/rede: API indisponível p/ esta página
  var sessionPromise = null; // sonda /api/me (papel + seller_code)

  function now() { return Date.now(); }

  function fetchWithTimeout(url, init) {
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var callerSignal = init && init.signal;
    var timedOut = false;
    var timer = null;
    if (controller) {
      timer = setTimeout(function () { timedOut = true; controller.abort(); }, TIMEOUT_MS);
      if (callerSignal) {
        if (callerSignal.aborted) controller.abort();
        else if (callerSignal.addEventListener) {
          callerSignal.addEventListener('abort', function () { controller.abort(); }, { once: true });
        }
      }
    }
    var opts = {};
    for (var k in init) opts[k] = init[k];
    if (controller) opts.signal = controller.signal;
    return originalFetch(url, opts).then(function (resp) {
      clearTimeout(timer);
      return resp;
    }, function (err) {
      clearTimeout(timer);
      if (timedOut) {
        var e = new Error('radar-api-adapter: timeout');
        e.name = 'TimeoutError';
        throw e;
      }
      throw err;
    });
  }

  // Sonda de sessão: só papel e código, sem guardar nenhum outro dado.
  // Resolve null quando não dá para saber (ex.: /api/me ausente).
  function probeSession() {
    if (sessionPromise) return sessionPromise;
    sessionPromise = fetchWithTimeout(API_BASE + '/api/me', {
      method: 'GET', credentials: 'include', cache: 'no-store',
      headers: authHeaders({ Accept: 'application/json' })
    }).then(function (resp) {
      if (resp.status === 401) { breakerUntil = now() + BREAKER_MS; clearToken(); return null; }
      if (!resp.ok) { if (resp.status >= 500) markApiDown(); return null; }
      return resp.json().then(function (data) {
        var user = (data && data.user) || data || {};
        var owner = { id: user.seller_code != null ? String(user.seller_code) : '',
          email: String(user.email || '').trim().toLowerCase(),
          nome: String(user.name || '').trim().toLowerCase() };
        var legado = legacyUser();
        if (legado && (legado.email || legado.id) &&
            !tokenOwnerMatches(owner) &&
            !(legado.id && owner.id &&
              legado.id.replace(/^0+(?=\d)/, '') ===
                owner.id.replace(/^0+(?=\d)/, ''))) {
          clearToken(); sessionPromise = null;
          return null;
        }
        if (data && data.legacy_token) {
          saveToken(data.legacy_token, data.legacy_token_expires_at, owner);
        }
        var role = String(user.role || '').toLowerCase();
        return {
          broad: role === 'admin' || role === 'coordenador',
          sellerCode: user.seller_code != null ? String(user.seller_code).replace(/^0+(?=\d)/, '') : null
        };
      }).catch(function () { return null; });
    }).catch(function (err) {
      markApiDown();
      if (err && err.name !== 'TimeoutError') breakerUntil = now() + BREAKER_MS;
      // Falha transitória: permite nova sonda depois do breaker.
      setTimeout(function () { sessionPromise = null; }, BREAKER_MS);
      return null;
    });
    return sessionPromise;
  }

  function emptyArrayResponse() {
    return new Response('[]', {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'X-Radar-Adapter': 'seller-filtered-empty' }
    });
  }

  function etagMudou(dataset, resp) {
    try {
      var etag = resp.headers && resp.headers.get && resp.headers.get('ETag');
      if (!etag || !window.localStorage) return false;
      var key = 'radar_api_etag_' + dataset;
      var antes = window.localStorage.getItem(key);
      window.localStorage.setItem(key, etag);
      return !!antes && antes !== etag;
    } catch (_) { return false; }
  }
  var SITUACAO_LEGADO = { aprovado: 'APROVADO',
    pendente_aprovacao: 'PARA APROVAÇÃO', em_producao: 'EM PRODUÇÃO',
    cancelado: 'CANCELADO', nao_enviado: 'NÃO ENVIADO' };
  function pedidosFetch() {
    var todos = [];
    var pagina = function (offset) {
      return fetchWithTimeout(API_BASE +
        '/api/admin/pedidos-compra?limit=1000&offset=' + offset, {
        method: 'GET', credentials: 'include', cache: 'default',
        headers: authHeaders({ Accept: 'application/json' })
      }).then(function (resp) {
        if (!resp.ok) {
          if (resp.status === 401) { breakerUntil = now() + BREAKER_MS; clearToken(); }
          throw new Error('pedidos ' + resp.status);
        }
        return resp.json();
      }).then(function (data) {
        var rows = (data && data.pedidos) || [];
        todos = todos.concat(rows);
        if (rows.length === 1000 && todos.length < (data.total || 0)) {
          return pagina(offset + 1000);
        }
        var legado = todos.map(function (p) {
          return { 'Número': p.numero, 'Empresa': p.empresa || '',
            'Situação': SITUACAO_LEGADO[p.situacao] || p.situacao || '',
            'Recebimento': p.recebimento === 'sim' ? 'SIM'
              : p.recebimento === 'alinhado' ? 'ALINHADO'
              : p.recebimento === 'cancelado' ? 'CANCELADO' : 'PENDENTE',
            'Valor Total': p.valor_total, 'Vendedor': p.vendedor_nome || '',
            'Responsável': p.responsavel_nome || p.responsavel || '',
            'Data': p.data_pedido || '' };
        });
        return new Response(JSON.stringify(legado), { status: 200,
          headers: { 'Content-Type': 'application/json',
            'X-Radar-Adapter': 'pedidos-compra-bd' } });
      });
    };
    return pagina(0);
  }
  function apiFetch(mapped) {
    var cached = responseCache.get(mapped.apiUrl);
    if (cached && cached.expires > now()) {
      return cached.promise.then(function (resp) { return resp.clone(); });
    }
    var promise = fetchWithTimeout(mapped.apiUrl, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-cache', // revalida ETag; nunca reusar resposta de outro usuario
      headers: authHeaders({ Accept: 'application/json' })
    }).then(function (resp) {
      if (!resp.ok) {
        responseCache.delete(mapped.apiUrl);
        if (resp.status === 401) { breakerUntil = now() + BREAKER_MS; clearToken(); }
        else {
          datasetFailure.set(mapped.dataset, now() + BREAKER_MS);
          if (resp.status >= 500) markApiDown();
        }
        var err = new Error('radar-api-adapter: API ' + resp.status);
        err.status = resp.status;
        throw err;
      }
      return resp;
    }, function (err) {
      responseCache.delete(mapped.apiUrl);
      markApiDown();
      // Erro de rede/CORS: não insistir em cada dataset desta página.
      if (err && err.name !== 'TimeoutError' && err.name !== 'AbortError') {
        breakerUntil = now() + BREAKER_MS;
      }
      throw err;
    });
    responseCache.set(mapped.apiUrl, { promise: promise, expires: now() + CACHE_TTL_MS });
    return promise.then(function (resp) { return resp.clone(); });
  }

  var rankingPromise = null;
  function fetchRanking() {
    if (rankingPromise) return rankingPromise;
    rankingPromise = fetchWithTimeout(API_BASE + '/api/compat/ranking.json', {
      method: 'GET', credentials: 'include', cache: 'no-cache',
      headers: authHeaders({ Accept: 'application/json' })
    }).then(function (resp) {
      if (!resp.ok) throw new Error('ranking ' + resp.status);
      return resp.json();
    }).then(function (rows) {
      window.RadarRanking = Array.isArray(rows) ? rows : [];
      return window.RadarRanking;
    }).catch(function () {
      rankingPromise = null;
      return [];
    });
    return rankingPromise;
  }
  function rankingRowResponse(sellerCode) {
    return fetchRanking().then(function (rows) {
      var row = null;
      for (var i = 0; i < rows.length; i++) {
        if (String(rows[i].seller_code).replace(/^0+(?=\d)/, '') === sellerCode) row = rows[i];
      }
      if (!row || !(Number(row.faturado) > 0)) return emptyArrayResponse();
      var mes = String(row.mes || '');
      var data = /^\d{4}-\d{2}$/.test(mes)
        ? '01/' + mes.slice(5, 7) + '/' + mes.slice(0, 4)
        : '01/' + String(new Date().getMonth() + 1).padStart(2, '0') +
          '/' + new Date().getFullYear();
      var sintetico = [{
        Data: data,
        'Nome Chave': 'Ranking agregado',
        Empresa: 'Ranking agregado',
        Cliente: 'Ranking agregado',
        'Valor Mercadoria': Number(row.faturado),
        'Total Bruto': Number(row.faturado),
        'Valor Total': Number(row.faturado),
        'Cod. Vendedor': sellerCode,
        Vendedor: row.vendedor || sellerCode
      }];
      return new Response(JSON.stringify(sintetico), {
        status: 200,
        headers: { 'Content-Type': 'application/json',
          'X-Radar-Adapter': 'ranking-agregado' }
      });
    });
  }

  var ensurePromise = null;
  function autoReconnect() {
    var legado = legacyUser();
    if (!legado || (!legado.email && !legado.nome)) return Promise.resolve(false);
    var cadastroUrl = new URL(
      (isVendedorPage() ? '../../dados/cadastro.json'
        : /\/k8r2m5x9p1w7_[^/]+\//.test(window.location.pathname)
          ? '../dados/cadastro.json' : 'dados/cadastro.json'),
      window.location.href).href;
    return originalFetch(cadastroUrl, { cache: 'no-cache' })
      .then(function (resp) { return resp.ok ? resp.json() : null; })
      .then(function (usuarios) {
        if (!Array.isArray(usuarios)) return false;
        var alvo = null;
        for (var i = 0; i < usuarios.length; i++) {
          var u = usuarios[i] || {};
          if ((legado.email &&
                String(u.email || '').trim().toLowerCase() === legado.email) ||
              (legado.nome &&
                String(u.nome_usuario || '').trim().toLowerCase() === legado.nome)) {
            alvo = u; break;
          }
        }
        if (!alvo || !alvo.senha) return false;
        return parallelLogin(alvo.email || alvo.nome_usuario, alvo.senha);
      }).catch(function () { return false; });
  }
  function ensureSession() {
    if (ensurePromise) return ensurePromise;
    ensurePromise = probeSession().then(function (session) {
      if (session) return session;
      if (apiDown()) return null;
      breakerUntil = 0; sessionPromise = null;
      return autoReconnect().then(function (ok) {
        if (!ok) return null;
        breakerUntil = 0; sessionPromise = null;
        return probeSession();
      });
    }).then(function (session) {
      if (!session) {
        setTimeout(function () { ensurePromise = null; }, 30000);
      }
      return session;
    }).catch(function () { ensurePromise = null; return null; });
    return ensurePromise;
  }

  window.fetch = function (input, init) {
    var urlString = typeof input === 'string' ? input
      : (input && input.url) || String(input);
    var method = String((init && init.method) ||
      (input && input.method) || 'GET').toUpperCase();
    if (method !== 'GET') return originalFetch(input, init);

    var mapped = mapUrl(urlString);
    if (!mapped) return originalFetch(input, init);
    if (MODO_JSON_TRAVADO) {
      // Zero API/TiDB: dataset com JSON local le de dados/; se o
      // arquivo faltar/falhar, URL original (OpenSheet/JSON).
      var jaLocal = /\/dados\/[^/]+\.json($|\?)/i.test(urlString);
      var temLocal = LOCAL_DATASETS[mapped.dataset] ||
        mapped.dataset.indexOf('catalogo_') === 0;
      // v9 (21/12/2026, Edu): dados/*.json NUNCA vem do cache — nem
      // do navegador, nem do CDN do GitHub Pages. Sem isso, o Resumo
      // mostrava o faturamento da rodada anterior ate um Ctrl+F5.
      // cache:'no-store' + carimbo na URL furam os dois caches.
      var bust = (urlString.indexOf('?') >= 0 ? '&' : '?') +
        '_cb=' + Date.now();
      if (!jaLocal && BASE_DADOS && temLocal) {
        var localUrl = BASE_DADOS + mapped.dataset + '.json?_cb=' +
          Date.now();
        return originalFetch(localUrl, { cache: 'no-store' })
          .then(function (resp) {
            if (resp.ok) return resp;
            return originalFetch(urlString + bust, { cache: 'no-store' });
          })
          .catch(function () {
            return originalFetch(urlString + bust, { cache: 'no-store' });
          });
      }
      return originalFetch(urlString + bust, { cache: 'no-store' });
    }
    // Dataset gigante em página de vendedor: fallback JSON é o que
    // travava (>60s, ~92 MB). Sem API, [] + aviso — nunca o JSON.
    var gigante = !!GIANT_DATASETS[mapped.dataset];
    var fallback = function (err) {
      if (gigante && err && err.sessionInvalid && !apiDown()) {
        // API no ar, sessao invalida: mantem [] + login inline.
        avisoSessao();
        return Promise.resolve(emptyArrayResponse());
      }
      // Contingencia v7: API fora -> JSON/OpenSheet original,
      // inclusive dataset gigante (dados de hoje do Dzyon).
      return originalFetch(input, init);
    };
    if (apiDown()) return originalFetch(input, init);
    cardStart();
    var tracked = function (promise) {
      return promise.then(function (resp) {
        cardFinish(true, etagMudou(mapped.dataset, resp));
        return resp;
      }, function (err) { cardFinish(false); throw err; });
    };
    var attempt = function () {
      if (mapped.pedidosCompra) return pedidosFetch();
      return apiFetch(mapped);
    };
    var run = function () {
      return attempt().catch(function (err) {
        var retryable = err && err.status === 401;
        if (!retryable) throw err;
        breakerUntil = 0;
        datasetFailure.delete(mapped.dataset);
        var prep = err.status === 401
          ? ensureSession().then(function (session) {
              if (!session) {
                var e = new Error('sessao invalida'); e.sessionInvalid = true;
                throw e;
              }
            })
          : Promise.resolve();
        return prep.then(attempt);
      });
    };
    return ensureSession().then(function (session) {
      if (!session && gigante) {
        cardFinish(false);
        if (apiDown()) return fallback(new Error('api fora'));
        var e = new Error('sessao invalida'); e.sessionInvalid = true;
        return fallback(e);
      }
      if (apiDown()) { cardFinish(false); return fallback(new Error('api fora')); }
      if (mapped.sellerCode && session && !session.broad &&
          session.sellerCode && session.sellerCode !== mapped.sellerCode) {
        return rankingRowResponse(mapped.sellerCode)
          .then(function (r) { cardFinish(true); return r; });
      }
      return tracked(run()).catch(fallback);
    });
  };

  // ---- login paralelo (somente página com #login-form, a raiz) ----
  function resolveIdentifier(identifier) {
    var value = String(identifier || '').trim();
    if (!value) return Promise.resolve(null);
    if (value.indexOf('@') !== -1 || /^\d+$/.test(value)) return Promise.resolve(value);
    // Nome de usuário: resolve e-mail/código pelo cadastro já exposto
    // provisoriamente (mesma fonte do login antigo; nunca via API).
    var cadastroUrl = new URL('dados/cadastro.json', window.location.href).href;
    return originalFetch(cadastroUrl, { cache: 'no-cache', keepalive: true })
      .then(function (resp) { return resp.ok ? resp.json() : null; })
      .then(function (usuarios) {
        if (!Array.isArray(usuarios)) return null;
        var alvo = value.toLowerCase();
        for (var i = 0; i < usuarios.length; i++) {
          var u = usuarios[i] || {};
          if (String(u.nome_usuario || '').trim().toLowerCase() === alvo) {
            return u.email || u.codigo || u.cod_vendedor ||
                   u.codigo_vendedor || u.id || null;
          }
        }
        return null;
      })
      .catch(function () { return null; });
  }

  function tentarLoginApi(identifier, password) {
    return originalFetch(API_BASE + '/api/login', {
      method: 'POST', credentials: 'include', keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: String(identifier),
        password: String(password).trim() })
    }).then(function (resp) {
      if (!resp.ok) return false;
      return resp.json().then(function (data) {
        if (data && data.legacy_token) {
          saveToken(data.legacy_token, data.legacy_token_expires_at);
          breakerUntil = 0; sessionPromise = null;
          return true;
        }
        return false;
      }).catch(function () { return false; });
    }).catch(function () { return false; });
  }
  function parallelLogin(identifier, password) {
    if (MODO_JSON_TRAVADO) return Promise.resolve(false);
    // Nao bloqueia o login antigo. Tenta identificador resolvido
    // (e-mail/codigo do cadastro) e o digitado; senha com trim igual
    // ao login antigo. ADM cuja senha do Radar 2 difere da legada
    // entra pelo card inline, sem loop de aviso.
    return resolveIdentifier(identifier).then(function (resolved) {
      var candidatos = [];
      [resolved, identifier].forEach(function (c) {
        if (c && candidatos.indexOf(String(c)) === -1) candidatos.push(String(c));
      });
      var seq = Promise.resolve(false);
      candidatos.forEach(function (c) {
        seq = seq.then(function (ok) {
          return ok ? true : tentarLoginApi(c, password);
        });
      });
      return seq.then(function (ok) {
        try {
          if (ok) window.localStorage.setItem('radar_api_last_id',
            candidatos[0] || String(identifier));
        } catch (_) {}
        return ok;
      });
    }).catch(function () { return false; });
  }

  function attachLogin() {
    var form = document.getElementById('login-form');
    if (!form || form.__radarApiAdapterLogin) return;
    form.__radarApiAdapterLogin = true;
    form.addEventListener('submit', function () {
      try {
        var userEl = document.getElementById('username');
        var passEl = document.getElementById('password');
        var identifier = userEl ? userEl.value : '';
        var password = passEl ? passEl.value : '';
        if (identifier && password) parallelLogin(identifier, password);
      } catch (_) { /* nunca interferir no login antigo */ }
    });
  }

  function instalarGuardas() {
    try {
      // Virtualização de render: linhas fora da tela não custam layout.
      if (document.head && document.createElement) {
        var style = document.createElement('style');
        style.textContent = 'tbody tr{content-visibility:auto;' +
          'contain-intrinsic-size:auto 42px}' +
          '.carousel-slide{content-visibility:auto}';
        document.head.appendChild(style);
      }
      // Watchdog por progresso e estilo computado: overlay oculto
      // por CSS (display:none !important) nunca dispara aviso; com
      // fontes carregando/progredindo nao interrompe nada.
      var timer = setInterval(function () {
        var overlay = document.getElementById &&
          document.getElementById('loading-overlay');
        if (!overlay) { clearInterval(timer); return; }
        var visivel = false;
        try {
          var cs = window.getComputedStyle(overlay);
          visivel = cs.display !== 'none' && cs.visibility !== 'hidden' &&
            Number(cs.opacity || 1) > 0;
        } catch (_) {
          visivel = !overlay.classList.contains('hidden') &&
            overlay.style.display !== 'none';
        }
        if (!visivel) return;
        if (cardState.pending === 0) {
          overlay.classList.add('hidden');
          overlay.style.display = 'none';
          return;
        }
        if (Date.now() - cardState.lastProgress > 60000) {
          overlay.classList.add('hidden');
          overlay.style.display = 'none';
          mostrarAviso('O carregamento demorou demais e foi interrompido ' +
            'para não travar a página.');
          clearInterval(timer);
        }
      }, 1000);
      ['logout-btn', 'menu-logout'].forEach(function (id) {
        var btn = document.getElementById && document.getElementById(id);
        if (btn && btn.addEventListener) {
          btn.addEventListener('click', clearToken, true);
        }
      });
    } catch (_) {}
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      attachLogin(); instalarGuardas();
    });
  } else {
    attachLogin(); instalarGuardas();
  }

  // Exposto só para teste/diagnóstico (sem dados).
  window.RadarApiAdapter = { version: 9, modoJsonTravado: MODO_JSON_TRAVADO,
    mapUrl: mapUrl, apiBase: API_BASE,
    timeoutMs: TIMEOUT_MS, cacheTtlMs: CACHE_TTL_MS,
    desde13Meses: desde13Meses, vendedorCampos: VENDEDOR_CAMPOS };
})();
