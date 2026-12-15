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

  var API_BASE = 'https://radarcentrobor-2-teste.onrender.com';
  // 14 s: a página do vendedor aborta a fonte em 15 s (TIMEOUT_FONTE_MS);
  // o adaptador precisa desistir antes p/ ainda cair no fallback JSON.
  var TIMEOUT_MS = 14000;
  var CACHE_TTL_MS = 5 * 60 * 1000; // dedup em memória: 5 min
  var BREAKER_MS = 60000;

  var originalFetch = window.fetch.bind(window);
  var TOKEN_KEY = 'radar_api_legacy_token';
  function storedToken() {
    try {
      var raw = window.localStorage && window.localStorage.getItem(TOKEN_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || !data.token || (data.exp && data.exp < Date.now())) return null;
      return data.token;
    } catch (_) { return null; }
  }
  function saveToken(token, exp) {
    try {
      if (window.localStorage && token) {
        window.localStorage.setItem(TOKEN_KEY,
          JSON.stringify({ token: token, exp: exp || (Date.now() + 8 * 3600000) }));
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
  var avisoMostrado = false;
  function mostrarAviso(mensagem) {
    if (avisoMostrado) return;
    avisoMostrado = true;
    try {
      if (!document.body || !document.createElement) return;
      var el = document.createElement('div');
      el.id = 'radar-api-aviso';
      el.setAttribute('role', 'alert');
      el.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:99999;' +
        'background:#fff7e6;color:#5b4300;border:1px solid #e6c87a;border-radius:14px;' +
        'padding:12px 16px;font:600 14px system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.18)';
      var base = window.location.pathname.indexOf('/vendedores/') !== -1 ? '../../' : '';
      el.innerHTML = mensagem + ' <a href="' + base + 'index.html" ' +
        'style="color:#1e3a5f;text-decoration:underline">Entrar novamente</a> ' +
        '<button type="button" aria-label="Fechar aviso" ' +
        'style="float:right;border:0;background:none;font-size:18px;cursor:pointer">×</button>';
      el.querySelector('button').addEventListener('click', function () { el.remove(); });
      document.body.appendChild(el);
    } catch (_) {}
  }
  function avisoSessao() {
    mostrarAviso('Sessão do banco não confirmada — dados pesados não foram ' +
      'baixados para a página não travar.');
  }

  var SELLER_FILES = {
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
    pedidos: 1, leads: 1, equipamentos: 1, faturamento: 1,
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
  function desde13Meses(ref) {
    var d = ref || new Date();
    var total = d.getFullYear() * 12 + d.getMonth() - 13;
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
      if (SELLER_FILES[name]) { dataset = 'faturados'; sellerCode = SELLER_FILES[name]; }
      else dataset = name; // inclui catalogo_* e config_catalogo
    }

    var params = [];
    if (sellerCode) params.push('seller_code=' + encodeURIComponent(sellerCode));
    var desde = null;
    var campos = null;
    if (isVendedorPage() && VENDEDOR_CAMPOS[dataset]) {
      campos = VENDEDOR_CAMPOS[dataset];
      if (dataset === 'faturados') {
        desde = desde13Meses();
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
      if (!resp.ok) return null;
      return resp.json().then(function (data) {
        var user = (data && data.user) || data || {};
        var role = String(user.role || '').toLowerCase();
        return {
          broad: role === 'admin' || role === 'coordenador',
          sellerCode: user.seller_code != null ? String(user.seller_code).replace(/^0+(?=\d)/, '') : null
        };
      }).catch(function () { return null; });
    }).catch(function (err) {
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

  function apiFetch(mapped) {
    var cached = responseCache.get(mapped.apiUrl);
    if (cached && cached.expires > now()) {
      return cached.promise.then(function (resp) { return resp.clone(); });
    }
    var promise = fetchWithTimeout(mapped.apiUrl, {
      method: 'GET',
      credentials: 'include',
      cache: 'default', // aproveita ETag/Cache-Control curto do backend
      headers: authHeaders({ Accept: 'application/json' })
    }).then(function (resp) {
      if (!resp.ok) {
        responseCache.delete(mapped.apiUrl);
        if (resp.status === 401) { breakerUntil = now() + BREAKER_MS; clearToken(); }
        else datasetFailure.set(mapped.dataset, now() + BREAKER_MS);
        var err = new Error('radar-api-adapter: API ' + resp.status);
        err.status = resp.status;
        throw err;
      }
      return resp;
    }, function (err) {
      responseCache.delete(mapped.apiUrl);
      // Erro de rede/CORS: não insistir em cada dataset desta página.
      // Timeout isolado (ex.: cold start) não abre o breaker.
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
      method: 'GET', credentials: 'include', cache: 'default',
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

  window.fetch = function (input, init) {
    var urlString = typeof input === 'string' ? input
      : (input && input.url) || String(input);
    var method = String((init && init.method) ||
      (input && input.method) || 'GET').toUpperCase();
    if (method !== 'GET') return originalFetch(input, init);

    var mapped = mapUrl(urlString);
    if (!mapped) return originalFetch(input, init);
    // Dataset gigante em página de vendedor: fallback JSON é o que
    // travava (>60s, ~92 MB). Sem API, [] + aviso — nunca o JSON.
    var gigante = isVendedorPage() && GIANT_DATASETS[mapped.dataset];
    var fallback = function () {
      if (gigante) { avisoSessao(); return Promise.resolve(emptyArrayResponse()); }
      return originalFetch(input, init);
    };
    if (breakerUntil > now()) return fallback();
    var failedUntil = datasetFailure.get(mapped.dataset);
    if (failedUntil && failedUntil > now()) return fallback();

    if (mapped.sellerCode) {
      return probeSession().then(function (session) {
        if (session && !session.broad && session.sellerCode &&
            session.sellerCode !== mapped.sellerCode) {
          // Outro vendedor: ranking agregado vira 1 linha sintética do
          // mês (KPI/ranking certos, bytes mínimos, sem detalhe).
          return rankingRowResponse(mapped.sellerCode);
        }
        if (breakerUntil > now()) return fallback();
        return apiFetch(mapped).catch(fallback);
      });
    }
    return apiFetch(mapped).catch(fallback);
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

  function parallelLogin(identifier, password) {
    // Fire-and-forget: não bloqueia, não atrasa e não mostra erro.
    resolveIdentifier(identifier).then(function (resolved) {
      if (!resolved) return;
      return originalFetch(API_BASE + '/api/login', {
        method: 'POST',
        credentials: 'include',
        keepalive: true, // sobrevive ao redirect do login antigo
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: String(resolved), password: password })
      }).then(function (resp) {
        if (!resp.ok) return null;
        return resp.json().then(function (data) {
          if (data && data.legacy_token) {
            saveToken(data.legacy_token, data.legacy_token_expires_at);
          }
          return data;
        }).catch(function () { return null; });
      });
    }).catch(function () { /* silencioso por design */ });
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
      // Watchdog: indicador Carregando preso >18s some com aviso.
      var inicio = Date.now();
      var timer = setInterval(function () {
        var overlay = document.getElementById &&
          document.getElementById('loading-overlay');
        var visivel = overlay && !overlay.classList.contains('hidden') &&
          overlay.style.display !== 'none';
        if (!visivel) { clearInterval(timer); return; }
        if (Date.now() - inicio > 18000) {
          overlay.classList.add('hidden');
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
  window.RadarApiAdapter = { version: 3, mapUrl: mapUrl, apiBase: API_BASE,
    timeoutMs: TIMEOUT_MS, cacheTtlMs: CACHE_TTL_MS,
    desde13Meses: desde13Meses, vendedorCampos: VENDEDOR_CAMPOS };
})();
