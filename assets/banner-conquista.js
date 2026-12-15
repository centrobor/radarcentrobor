/* Radar Centrobor (portal antigo) — banner de conquista/comemorações
   como slide do carrossel rolante existente (igual ao portal novo).
   Adaptação do banner premium do Radar 2 (assets 217/220/224) para o
   portal estático, usando só os JSONs que ele já publica:
   - dados/meta_faturamento_consolidado_meses.json (meta x faturado/mês)
   - dados/metas.json (meta mensal do time)
   - dados/campanhas_especiais.json (campanhas com meta/realizado)
   Datas comemorativas são calculadas pela data (sem dado novo).
   Sem celebração real, nada é exibido. Nenhum dado novo é exposto:
   nome/meta/faturado já estão nesses JSONs públicos e na página de metas.
   Regras: Fabiano só com as duas metas especiais juntas; Eduardo/Dimas
   seguem a meta geral do time (linhas 10/12 do consolidado), sem slide
   individual duplicado.
   Edu 15/12/2026: sem modal de celebração subindo por cima (o banner
   sumia atrás dele) — modal nativo suprimido em todas as páginas,
   confetes uma vez ao iniciar a página e só o banner rolando com os
   outros no carrossel. */
(function () {
  'use strict';

  function parseValor(v) {
    if (typeof v === 'number') return v;
    var s = String(v == null ? '' : v).replace(/[R$\s\u00a0\u202f]/g, '');
    if (!s) return 0;
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, ''); // milhar sem decimal
    var n = Number(s);
    return isFinite(n) ? n : 0;
  }
  function normId(v) {
    var id = String(v == null ? '' : v).trim();
    return /^\d+$/.test(id) ? (id.replace(/^0+/, '') || '0') : id;
  }
  function parseMesAno(v) {
    var raw = String(v || '').trim();
    var m = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return { mes: +m[2], ano: +m[3] };
    m = raw.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?(?:T.*)?$/);
    if (m) return { mes: +m[2], ano: +m[1] };
    m = raw.match(/^(\d{1,2})\/(\d{4})$/);
    if (m) return { mes: +m[1], ano: +m[2] };
    return null;
  }
  var MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho',
    'agosto','setembro','outubro','novembro','dezembro'];

  function conquistasDoConsolidado(rows, hoje) {
    var ano = hoje.getFullYear(), mes = hoje.getMonth() + 1;
    var doMes = (rows || []).filter(function (r) {
      var p = parseMesAno(r && r.mes_ano);
      return p && p.ano === ano && p.mes === mes;
    });
    var slides = [];
    // Time (Eduardo/Dimas = meta geral): prefere id10, fallback id12,
    // nunca somar as duas; duplicatas da mesma linha somam o faturado.
    var linhasTime = { '10': [], '12': [] };
    doMes.forEach(function (r) {
      var id = normId(r.id_vendedor);
      if (linhasTime[id]) linhasTime[id].push(r);
    });
    var timeId = linhasTime['10'].length ? '10' : (linhasTime['12'].length ? '12' : null);
    var time = timeId ? linhasTime[timeId][0] : null;
    if (time) {
      var metaTime = Math.max.apply(null, linhasTime[timeId].map(function (r) { return parseValor(r.meta_mensal); }));
      var fatTime = linhasTime[timeId].reduce(function (sum, r) { return sum + parseValor(r.faturado); }, 0);
      if (metaTime > 0 && fatTime >= metaTime) {
        slides.push({ tipo: 'time', icone: 'trofeu',
          eyebrow: 'Meta do time · ' + MESES[mes - 1] + ' de ' + ano,
          titulo: 'O time bateu a meta do mês!',
          detalhe: fmt(fatTime) + ' de ' + fmt(metaTime) + ' · ' + pct(fatTime, metaTime) + ' da meta',
          percentual: fatTime / metaTime * 100 });
      }
      // Meta anual do time: soma do ano na mesma linha (sem dobrar Edu+Dimas).
      var linhasAno = (rows || []).filter(function (r) {
        var p = parseMesAno(r && r.mes_ano);
        return p && p.ano === ano && normId(r.id_vendedor) === timeId;
      });
      var metaAnual = linhasAno.reduce(function (mx, r) { return Math.max(mx, parseValor(r.meta_anual)); }, 0);
      var fatAno = linhasAno.reduce(function (s, r) { return s + parseValor(r.faturado); }, 0);
      if (metaAnual > 0 && fatAno >= metaAnual) {
        slides.push({ tipo: 'time', icone: 'trofeu',
          eyebrow: 'Meta anual do time · ' + ano,
          titulo: 'O time bateu a meta do ano!',
          detalhe: fmt(fatAno) + ' de ' + fmt(metaAnual) + ' · ' + pct(fatAno, metaAnual) + ' da meta',
          percentual: fatAno / metaAnual * 100 });
      }
    }
    // Individuais (Fabiano: só as duas categorias juntas).
    // Duplicatas da mesma categoria: faturado soma, meta não dobra.
    var porVendedor = {};
    doMes.forEach(function (r) {
      var id = normId(r.id_vendedor);
      if (!id || id === '10' || id === '12' || id === '1' || id === '80') return;
      var nome = String(r.vendedor || '').trim();
      var cats = porVendedor[id] = porVendedor[id] || {};
      var cat = cats[nome] = cats[nome] || { nome: nome, meta: 0, fat: 0 };
      cat.meta = Math.max(cat.meta, parseValor(r.meta_mensal));
      cat.fat += parseValor(r.faturado);
    });
    Object.keys(porVendedor).forEach(function (id) {
      var linhas = Object.keys(porVendedor[id]).map(function (k) { return porVendedor[id][k]; });
      var todas = linhas.every(function (r) { return r.meta > 0 && r.fat >= r.meta; });
      if (!todas) return;
      var meta = linhas.reduce(function (s, r) { return s + r.meta; }, 0);
      var fat = linhas.reduce(function (s, r) { return s + r.fat; }, 0);
      var nome = String(linhas[0].nome || '').split(' - ')[0].trim();
      if (!nome) return;
      slides.push({ tipo: 'medalha', icone: 'medalha', vendedorId: id, vendedorNome: nome,
        eyebrow: 'Meta mensal batida · ' + MESES[mes - 1] + ' de ' + ano,
        titulo: nome + ' bateu a meta!',
        detalhe: fmt(fat) + ' de ' + fmt(meta) + ' · ' + pct(fat, meta) + ' da meta',
        percentual: fat / meta * 100 });
    });
    return slides;
  }

  function conquistasDeCampanhas(rows, hoje) {
    var slides = [], grupos = {};
    (rows || []).forEach(function (c) {
      var nome = String((c && c.campanha) || '').trim();
      var meta = parseValor(c && c.meta_valor), real = parseValor(c && c.realizado_valor);
      if (!nome || meta <= 0) return;
      var ini = parseData(c.data_inicio), fim = parseData(c.data_fim);
      if (ini && hoje < ini) return;
      if (fim && hoje > fim) return;
      var g = grupos[nome] = grupos[nome] || { nome: nome, vencedores: [] };
      if (real >= meta && c.vendedor_nome) {
        g.vencedores.push({ nome: String(c.vendedor_nome).trim(), meta: meta, realizado: real });
      }
    });
    Object.keys(grupos).forEach(function (k) {
      var g = grupos[k];
      if (!g.vencedores.length) return;
      var melhor = g.vencedores.reduce(function (a, b) {
        return b.realizado / b.meta > a.realizado / a.meta ? b : a;
      });
      slides.push({ tipo: 'campanha', icone: 'trofeu', vencedores: g.vencedores,
        eyebrow: 'Campanha · ' + g.nome,
        titulo: g.vencedores.map(function (v) { return v.nome; }).join(' • ') +
          (g.vencedores.length > 1 ? ' bateram a campanha!' : ' bateu a campanha!'),
        detalhe: fmt(melhor.realizado) + ' de ' + fmt(melhor.meta) + ' · ' +
          pct(melhor.realizado, melhor.meta) + ' da meta',
        percentual: melhor.realizado / melhor.meta * 100 });
    });
    return slides;
  }
  function parseData(v) {
    var raw = String(v || '').trim();
    var m = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return new Date(+m[3], +m[2] - 1, +m[1], 23, 59, 59);
    m = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:T.*)?$/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], 23, 59, 59);
    m = raw.match(/^(\d{4})-(\d{1,2})$/);
    if (m) return new Date(+m[1], +m[2], 0, 23, 59, 59);
    return null;
  }

  function comemoracoesDeData(hoje) {
    var d = hoje.getDate(), m = hoje.getMonth() + 1, ano = hoje.getFullYear();
    var fixas = {
      '1-1': ['party', 'Ano Novo', 'Feliz ' + ano + '!', 'Que o ano traga saúde, conquistas e prosperidade para toda a equipe Centrobor.'],
      '31-12': ['party', 'Ano Novo', 'Feliz ' + (ano + 1) + '!', 'A equipe Centrobor deseja um ano incrível para você e sua família.'],
      '24-12': ['arvore', 'Natal', 'Feliz Natal!', 'A equipe Centrobor deseja um Natal de paz e alegria para você e sua família.'],
      '25-12': ['arvore', 'Natal', 'Feliz Natal!', 'A equipe Centrobor deseja um Natal de paz e alegria para você e sua família.'],
      '8-3': ['brilho', 'Dia Internacional das Mulheres', 'Parabéns a todas as mulheres!', 'Nosso reconhecimento e gratidão a cada mulher da equipe Centrobor.'],
      '1-5': ['brilho', 'Dia do Trabalhador', 'Feliz Dia do Trabalhador!', 'Obrigado a toda a equipe Centrobor pelo trabalho de cada dia.'],
      '7-9': ['brilho', 'Independência do Brasil', '7 de Setembro', 'Feliz Dia da Independência!'],
      '12-10': ['brilho', 'Dia das Crianças', 'Feliz Dia das Crianças!', 'Que o dia seja de alegria para as crianças de todas as famílias.'],
      '2-11': ['respeito', 'Finados', 'Dia de Finados', 'Um dia de memória e respeito por quem já partiu.'],
      '15-11': ['brilho', 'Proclamação da República', '15 de Novembro', 'Feliz Dia da Proclamação da República!'],
      '20-11': ['brilho', 'Consciência Negra', 'Dia da Consciência Negra', 'Respeito, memória e igualdade todos os dias.'],
      '21-4': ['brilho', 'Tiradentes', '21 de Abril', 'Feriado de Tiradentes.']
    };
    var out = [];
    var f = fixas[d + '-' + m];
    if (f) out.push({ tipo: 'data', icone: f[0], eyebrow: f[1], titulo: f[2],
      detalhe: f[3], percentual: null, respeitoso: f[0] === 'respeito' });
    // Dia das Mães / dos Pais: 2º domingo de maio / agosto.
    if (m === 5 && hoje.getDay() === 0 && d >= 8 && d <= 14) {
      out.push({ tipo: 'data', icone: 'brilho', eyebrow: 'Dia das Mães',
        titulo: 'Feliz Dia das Mães!', detalhe: 'Parabéns a todas as mães da família Centrobor.',
        percentual: null });
    }
    if (m === 8 && hoje.getDay() === 0 && d >= 8 && d <= 14) {
      out.push({ tipo: 'data', icone: 'brilho', eyebrow: 'Dia dos Pais',
        titulo: 'Feliz Dia dos Pais!', detalhe: 'Parabéns a todos os pais da família Centrobor.',
        percentual: null });
    }
    return out;
  }


  // Visibilidade (Edu, 15/12/2026): slide individual/campanha só para
  // ADMs ou para o próprio vendedor; equipe e datas para todos.
  // Página desconhecida = fail-closed (sem slide individual).
  var DONOS = {
    'a9f3x2k8m1q7_cesar_santos': { id: '55', nome: 'Cesar Santos' },
    'b7n4v9p2r6t1_dimas': { id: '2', nome: 'Dimas Lima' },
    'c5w8j1z4l9y2_fabiano': { id: '24', nome: 'Fabiano' },
    'd2k7q5m8x1p4_fabio_prado': { id: '33', nome: 'Fabio Prado' },
    'e8r1v6n3t9w5_helio_coelho': { id: '3', nome: 'Helio Coelho' },
    'f4y9k2p7m1z6_juliana_cecchy': { id: '20', nome: 'Juliana Cecchy' },
    'g1m5x8q3v7r2_lorena_martins': { id: '51', nome: 'Lorena Martins' },
    'h6p2w9k4t1y8_luan_dantas': { id: '61', nome: 'Luan Dantas' },
    'i3v7r1m5q9x4_matheus_santos': { id: '49', nome: 'Matheus Santos' },
    'j9x4k2w7p1m6_valeria_ferreira': { id: '60', nome: 'Valeria Ferreira' }
  };
  function normalizarNome(v) {
    return String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function contextoDaPagina(pathname) {
    var partes = String(pathname || '').split('/').filter(Boolean);
    for (var i = 0; i < partes.length; i++) {
      if (partes[i] === 'k8r2m5x9p1w7_eduardo_mineiro' ||
          partes[i] === 'k8r2m5x9p1w7_rubens_alvarenga') return { admin: true };
      if (DONOS[partes[i]]) return { admin: false, id: DONOS[partes[i]].id, nome: DONOS[partes[i]].nome };
    }
    return { admin: false, id: null, nome: null };
  }
  function filtrarSlides(slides, contexto) {
    var ctx = contexto || { admin: false };
    var out = [];
    (slides || []).forEach(function (s) {
      if (s.tipo === 'time' || s.tipo === 'data' || ctx.admin) { out.push(s); return; }
      if (s.tipo === 'medalha') {
        if (ctx.id && String(s.vendedorId) === String(ctx.id)) out.push(s);
        return;
      }
      if (s.tipo === 'campanha' && ctx.nome) {
        var meu = (s.vencedores || []).filter(function (v) {
          var a = normalizarNome(v.nome), b = normalizarNome(ctx.nome);
          return a === b || a.indexOf(b.split(' ')[0]) === 0;
        })[0];
        if (meu) {
          var clone = {}; for (var k in s) clone[k] = s[k];
          clone.titulo = meu.nome + ' bateu a campanha!';
          clone.detalhe = fmt(meu.realizado) + ' de ' + fmt(meu.meta) + ' · ' +
            pct(meu.realizado, meu.meta) + ' da meta';
          clone.percentual = meu.realizado / meu.meta * 100;
          out.push(clone);
        }
      }
    });
    return out;
  }

  function fmt(v) {
    return 'R$ ' + Number(v || 0).toLocaleString('pt-BR',
      { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function pct(fat, meta) {
    return (meta > 0 ? (fat / meta * 100) : 0).toLocaleString('pt-BR',
      { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
  }

  var ICONES = {
    medalha: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="14" r="6"/><path d="M8.5 9 6 2h4l2 4 2-4h4l-2.5 7"/><path d="m12 11 1 2 2.2.3-1.6 1.5.4 2.2-2-1-2 1 .4-2.2L8.8 13.3 11 13z" fill="currentColor" stroke="none"/></svg>',
    trofeu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v6a5 5 0 0 1-10 0z"/><path d="M7 6H4a1 1 0 0 0-1 1c0 2.2 1.8 4 4 4M17 6h3a1 1 0 0 1 1 1c0 2.2-1.8 4-4 4"/></svg>',
    arvore: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 2 4 6h-2.5L18 14h-3l4 6H5l4-6H6l4.5-6H8z"/><path d="M12 20v2"/></svg>',
    party: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 21 3.5-9.5L18 21z"/><path d="M14 4h.01M18 7h.01M11 2h.01M20 3v2M6 5l1.5 1.5M17 11l2-1"/></svg>',
    brilho: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/><circle cx="12" cy="12" r="3.2"/></svg>',
    respeito: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21c-4-3.5-8-6.6-8-11a8 8 0 0 1 16 0c0 4.4-4 7.5-8 11z"/><path d="M12 21V11"/></svg>'
  };

  var CSS = [
    /* Modal de celebração nativo removido (Edu 15/12/2026): nada sobe
       por cima da página; ficam confetes + banner no carrossel. */
    '#celebracao-modal{display:none!important}',
    /* Modais do portal antigo no padrao novo (Edu 15/12/2026): fundidos
       ao fundo, branco esmaecido translucido, sem shadow pesado.
       So visual: abertura/fechamento/funcionalidades intactos. */
    '.modal{background:rgba(248,250,252,.72)!important;backdrop-filter:blur(10px) saturate(1.08)!important;-webkit-backdrop-filter:blur(10px) saturate(1.08)!important}',
    '.modal .modal-content{box-shadow:0 12px 40px rgba(15,35,60,.10),0 2px 10px rgba(15,35,60,.06)!important;border:1px solid rgba(226,232,240,.92)}',
    '#awards-standalone-modal{background:rgba(248,250,252,.72)!important;backdrop-filter:blur(10px) saturate(1.08)!important;-webkit-backdrop-filter:blur(10px) saturate(1.08)!important}',
    '#awards-standalone-modal .awards-modal-content{box-shadow:0 12px 40px rgba(15,35,60,.10),0 2px 10px rgba(15,35,60,.06)!important}',
    /* Menu inferior no padrao novo (Edu 15/12/2026): barra flutuante
       em pilula igual ao Radar 2, sem mudar o design da pagina nem os
       destinos/cliques existentes. Vale pras 12 paginas internas. */
    '.mobile-bottom-bar{left:12px!important;right:12px!important;width:auto!important;bottom:calc(10px + env(safe-area-inset-bottom,0px))!important;border:1px solid rgba(203,213,225,.85)!important;border-radius:28px!important;background:rgba(255,255,255,.94)!important;backdrop-filter:blur(18px) saturate(1.1)!important;-webkit-backdrop-filter:blur(18px) saturate(1.1)!important;box-shadow:0 14px 36px rgba(15,35,60,.16),0 2px 8px rgba(15,35,60,.08)!important;padding:6px!important;gap:2px;z-index:60!important}',
    '.mobile-bottom-bar .bb-item{flex:0 0 auto;min-width:64px;min-height:54px;justify-content:center;gap:3px;padding:6px 10px!important;border-radius:22px!important;color:#475569!important;font-size:.68rem;font-weight:700;line-height:1.1;-webkit-tap-highlight-color:transparent;transition:background .18s ease,color .18s ease;scroll-snap-align:center}',
    '.mobile-bottom-bar .bb-item i{font-size:1.22rem;line-height:1}',
    '.mobile-bottom-bar .bb-item span{white-space:nowrap}',
    '.mobile-bottom-bar .bb-item.active{background:#e8eef5!important;color:#0b2440!important}',
    '.mobile-bottom-bar .bb-item:active{background:#eef2f7!important}',
    '.mobile-bottom-bar .bb-item:focus-visible{outline:2px solid #16a34a;outline-offset:2px}',
    '.mobile-bottom-bar>#dynamic-bottom-menu{scroll-snap-type:x proximity;scroll-padding:6px;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain}',
    '.mobile-bottom-bar>#bb-alertas{flex:none;border-left:1px solid rgba(203,213,225,.7)!important;border-radius:0 22px 22px 0!important}',
    '.mobile-bottom-bar .badge-dot{top:4px!important;right:12px!important}',
    '@media(max-width:900px){body{padding-bottom:calc(92px + env(safe-area-inset-bottom,0px))!important}}',
    '@media(prefers-reduced-motion:reduce){.mobile-bottom-bar .bb-item{transition:none}}',
    /* Menu lateral alinhado ao padrao novo: branco esmaecido, raio e
       sombra leve, itens com area de toque confortavel. */
    '.hamburger-menu{border-radius:24px 0 0 24px!important;box-shadow:-12px 0 36px rgba(15,35,60,.12)!important}',
    '.hamburger-menu .menu-item{min-height:46px;border-radius:14px!important}',
    '.hamburger-overlay{background:rgba(248,250,252,.55)!important;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}',
    /* Slide dentro do carrossel existente (igual ao Radar 2): mesma
       largura/altura dos banners de imagem, sem caixa separada. */
    '.rc-conquista{position:relative;flex:0 0 100%;width:100%;min-width:100%;min-height:380px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;overflow:hidden;isolation:isolate;color:#fff;cursor:default;font-family:Inter,system-ui,-apple-system,sans-serif;',
    'background:radial-gradient(120% 160% at 85% -20%,rgba(245,197,66,.28),transparent 55%),radial-gradient(90% 140% at 8% 115%,rgba(22,163,74,.34),transparent 55%),linear-gradient(118deg,#081426,#0b2440 42%,#0a3a2e 78%,#081426);background-size:auto,auto,220% 220%;animation:rc-grad 14s ease-in-out infinite alternate}',
    '@keyframes rc-grad{from{background-position:0 0,0 0,0% 50%}to{background-position:0 0,0 0,100% 50%}}',
    '.rc-conquista .rc-aurora{position:absolute;inset:-40%;z-index:-1;pointer-events:none;filter:blur(28px);animation:rc-aurora 11s ease-in-out infinite alternate;background:radial-gradient(38% 30% at 78% 22%,rgba(255,214,102,.35),transparent 70%),radial-gradient(34% 28% at 16% 82%,rgba(45,212,191,.28),transparent 70%),radial-gradient(26% 22% at 52% 8%,rgba(96,165,250,.22),transparent 70%)}',
    '@keyframes rc-aurora{from{transform:translate3d(-2%,-1%,0) scale(1)}to{transform:translate3d(2%,2%,0) scale(1.08)}}',
    '.rc-conquista .rc-confete{position:absolute;inset:0;overflow:hidden;pointer-events:none}',
    '.rc-conquista .rc-confete i{position:absolute;top:-14px;width:7px;height:11px;border-radius:2px;opacity:0;animation:rc-confete linear infinite}',
    '.rc-conquista .rc-confete i:nth-child(5n+1){background:#f5c542}.rc-conquista .rc-confete i:nth-child(5n+2){background:#34d399}.rc-conquista .rc-confete i:nth-child(5n+3){background:#60a5fa}.rc-conquista .rc-confete i:nth-child(5n+4){background:#f8fafc}.rc-conquista .rc-confete i:nth-child(5n){background:#fbbf24;width:6px;height:6px;border-radius:50%}',
    '@keyframes rc-confete{0%{transform:translate3d(0,-16px,0) rotate(0);opacity:0}8%{opacity:.85}88%{opacity:.7}100%{transform:translate3d(26px,460px,0) rotate(540deg);opacity:0}}',
    '.rc-slide{display:grid;grid-template-columns:auto 1fr;align-items:center;gap:clamp(18px,4vw,44px);text-align:left;width:100%;box-sizing:border-box;padding:clamp(22px,4vw,40px) clamp(56px,7vw,84px);position:relative}',
    '.rc-medalhao{position:relative;flex:none;width:clamp(104px,14vw,148px);height:clamp(104px,14vw,148px);border-radius:50%;display:grid;place-items:center;color:#7a5200;background:radial-gradient(circle at 32% 26%,#fffbe8,#ffe9a8 34%,#f3c94f 62%,#c9930a);box-shadow:inset 0 2px 6px rgba(255,255,255,.85),inset 0 -10px 22px rgba(122,82,0,.45),0 22px 44px rgba(0,0,0,.42),0 0 0 6px rgba(245,197,66,.16),0 0 64px rgba(245,197,66,.42);animation:rc-float 5.5s ease-in-out infinite}',
    '.rc-medalhao::before{content:"";position:absolute;inset:-13px;border-radius:50%;background:conic-gradient(from 210deg,transparent 0 18%,rgba(255,224,130,.95) 26%,transparent 38% 58%,rgba(255,224,130,.7) 68%,transparent 80%);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 3px),#000 calc(100% - 2px));mask:radial-gradient(farthest-side,transparent calc(100% - 3px),#000 calc(100% - 2px));animation:rc-ring 9s linear infinite}',
    '@keyframes rc-ring{to{transform:rotate(360deg)}}@keyframes rc-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-7px)}}',
    '.rc-medalhao .rc-halo{position:absolute;inset:-30px;border-radius:50%;pointer-events:none;background:radial-gradient(circle,rgba(255,214,102,.4),transparent 65%);animation:rc-halo 3.6s ease-in-out infinite}',
    '@keyframes rc-halo{0%,100%{opacity:.55;transform:scale(.96)}50%{opacity:1;transform:scale(1.06)}}',
    '.rc-medalhao svg{width:52%;height:52%;position:relative;z-index:1;filter:drop-shadow(0 3px 5px rgba(122,82,0,.4))}',
    '.rc-data .rc-medalhao{color:#831843;background:radial-gradient(circle at 32% 26%,#fff1f2,#fbcfe8 34%,#f472b6 62%,#be185d);box-shadow:inset 0 2px 6px rgba(255,255,255,.85),inset 0 -10px 22px rgba(131,24,67,.45),0 22px 44px rgba(0,0,0,.42),0 0 0 6px rgba(244,114,182,.16),0 0 64px rgba(244,114,182,.42)}',
    '.rc-copy{display:grid;justify-items:start;gap:10px;min-width:0}',
    '.rc-eyebrow{display:inline-flex;align-items:center;gap:7px;padding:5px 13px;border-radius:999px;font-size:.72rem;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#ffe9a8;border:1px solid rgba(245,197,66,.55);background:rgba(245,197,66,.12)}',
    '.rc-eyebrow::before{content:"";width:7px;height:7px;border-radius:50%;background:#f5c542;box-shadow:0 0 10px #f5c542}',
    '.rc-titulo{font-size:clamp(1.7rem,4.2vw,2.9rem);font-weight:900;line-height:1.08;letter-spacing:-.025em;background:linear-gradient(96deg,#fff 30%,#ffe9a8 62%,#f5c542);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 4px 16px rgba(0,0,0,.35))}',
    '.rc-progresso{width:min(460px,100%);height:9px;border-radius:99px;overflow:hidden;background:rgba(255,255,255,.16);box-shadow:inset 0 1px 3px rgba(0,0,0,.4)}',
    '.rc-progresso span{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#16a34a,#34d399 45%,#f5c542);box-shadow:0 0 14px rgba(245,197,66,.65);animation:rc-in 1.4s cubic-bezier(.22,.9,.3,1) both}',
    '@keyframes rc-in{from{width:0}}',
    '.rc-detalhe{display:inline-flex;padding:6px 14px;border-radius:999px;font-size:.92rem;font-weight:700;color:#e8f2ff;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.22)}',
    '@media(max-width:760px){.rc-conquista{min-height:320px}.rc-slide{grid-template-columns:1fr;justify-items:center;text-align:center;gap:10px;padding:20px 60px}.rc-medalhao{width:84px;height:84px}.rc-copy{justify-items:center;gap:8px;width:100%}.rc-titulo{font-size:clamp(1.15rem,5.1vw,1.55rem);max-width:100%;overflow-wrap:break-word}.rc-progresso{width:min(300px,62vw)}.rc-detalhe{font-size:.82rem}}',
    '@media(prefers-reduced-motion:reduce){.rc-conquista,.rc-conquista *{animation:none!important}.rc-confete{display:none}}'
  ].join('');


  // Páginas que já têm slide de conquista nativo no carrossel
  // (.achievement-banner) não ganham o mesmo slide duplicado.
  function filtrarDuplicadosNativos(slides, textosNativos) {
    var textos = (textosNativos || []).map(normalizarNome);
    if (!textos.length) return slides || [];
    return (slides || []).filter(function (s) {
      if (s.tipo === 'data') return true;
      if (s.tipo === 'medalha' && s.vendedorNome) {
        var nome = normalizarNome(s.vendedorNome);
        return !textos.some(function (x) { return x.indexOf(nome) >= 0; });
      }
      if (s.tipo === 'time') {
        var anual = /anual/.test(s.eyebrow || '');
        return !textos.some(function (x) {
          var time = x.indexOf('meta centrobor') >= 0 ||
            x.indexOf('meta do time') >= 0 || x.indexOf('coletiva') >= 0 ||
            x.indexOf('meta mensal da empresa') >= 0;
          return anual ? (time && x.indexOf('anual') >= 0) : time;
        });
      }
      if (s.tipo === 'campanha') {
        var camp = normalizarNome(String(s.eyebrow || '').replace(/^Campanha · /, ''));
        return !textos.some(function (x) {
          return camp && x.indexOf(camp) >= 0;
        });
      }
      return true;
    });
  }

  function criarSlide(s) {
    var slide = document.createElement('div');
    slide.className = 'carousel-slide rc-conquista' + (s.tipo === 'data' ? ' rc-data' : '');
    slide.setAttribute('data-rc-conquista', s.tipo || '');
    slide.setAttribute('role', 'group');
    slide.setAttribute('aria-label', s.titulo || 'Conquista');
    var aurora = document.createElement('div');
    aurora.className = 'rc-aurora'; aurora.setAttribute('aria-hidden', 'true');
    slide.appendChild(aurora);
    var inner = document.createElement('article');
    inner.className = 'rc-slide';
    if (!s.respeitoso) {
      var confete = document.createElement('div');
      confete.className = 'rc-confete'; confete.setAttribute('aria-hidden', 'true');
      for (var p = 0; p < 26; p++) {
        var piece = document.createElement('i');
        piece.style.left = ((p * 37 + 11) % 100) + '%';
        piece.style.animationDelay = ((p % 9) * 0.85) + 's';
        piece.style.animationDuration = (6.5 + (p % 5)) + 's';
        confete.appendChild(piece);
      }
      slide.appendChild(confete);
    }
    var medalhao = document.createElement('div');
    medalhao.className = 'rc-medalhao';
    medalhao.innerHTML = '<span class="rc-halo"></span>' + (ICONES[s.icone] || ICONES.trofeu);
    var copy = document.createElement('div');
    copy.className = 'rc-copy';
    var eyebrow = document.createElement('span');
    eyebrow.className = 'rc-eyebrow'; eyebrow.textContent = s.eyebrow;
    var titulo = document.createElement('span');
    titulo.className = 'rc-titulo'; titulo.textContent = s.titulo;
    copy.appendChild(eyebrow); copy.appendChild(titulo);
    if (s.percentual != null) {
      var progresso = document.createElement('div');
      progresso.className = 'rc-progresso';
      var fill = document.createElement('span');
      fill.style.width = Math.min(100, Math.max(0, s.percentual)) + '%';
      progresso.appendChild(fill); copy.appendChild(progresso);
    }
    if (s.detalhe) {
      var detalhe = document.createElement('span');
      detalhe.className = 'rc-detalhe'; detalhe.textContent = s.detalhe;
      copy.appendChild(detalhe);
    }
    inner.appendChild(medalhao); inner.appendChild(copy);
    slide.appendChild(inner);
    return slide;
  }

  /* Integração com o carrossel rolante existente: os slides de conquista
     entram no #carousel-container (na frente, como as conquistas nativas
     das páginas que já têm) e os pontos no #carousel-indicators, usando
     as setas/autoplay do próprio carrossel. As páginas calculam o total
     de jeitos diferentes (BANNERS, __radarBannersExibidos, slides locais),
     então, só quando há conquista injetada, a navegação é assumida aqui
     contando os slides reais do DOM; sem conquista, nada muda. Se a
     página re-renderizar o carrossel (refresh dos banners), o observer
     reinsere os slides sem duplicar. */
  var estado = { slides: null, efetivos: [], idx: 0, injetado: false, timer: null,
    observando: false, injetando: false, carregadoEm: Date.now(),
    confeteDisparado: false, jaInjetou: false, modalObservado: false };

  function garantirEstilo() {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.querySelector('style[data-rc-conquista]')) return;
    var style = document.createElement('style');
    style.setAttribute('data-rc-conquista', '');
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  /* Modal de celebracao nativo fora: o CSS ja esconde, e o observer
     tira o .active se a pagina tentar abrir (sem quebrar o fluxo dela:
     marcar celebrada/confetes nativos seguem acontecendo). */
  function suprimirModalCelebracao() {
    garantirEstilo();
    if (typeof document === 'undefined') return;
    var modal = document.getElementById('celebracao-modal');
    if (!modal) return;
    modal.classList.remove('active');
    modal.setAttribute('aria-hidden', 'true');
    if (estado.modalObservado || typeof MutationObserver === 'undefined') return;
    estado.modalObservado = true;
    new MutationObserver(function () {
      if (modal.classList.contains('active')) {
        modal.classList.remove('active');
        modal.setAttribute('aria-hidden', 'true');
      }
    }).observe(modal, { attributes: true, attributeFilter: ['class'] });
  }

  function deveDispararConfete(slides) {
    return (slides || []).some(function (s) { return s && !s.respeitoso; });
  }

  /* Confetes uma vez ao iniciar a pagina (Edu 15/12/2026). O burst
     nativo da pagina (dispararConfetes do modal) e o daqui nao dobram:
     a janela de dedupe deixa passar as chamadas dos primeiros 700ms
     e bloqueia uma segunda celebracao nos 5s seguintes. */
  var confeteOriginal = null, confeteJanelaInicio = 0;
  function instalarDedupeConfete() {
    if (typeof window === 'undefined' ||
        typeof window.confetti !== 'function' ||
        window.confetti.__rcDedupe) return;
    confeteOriginal = window.confetti;
    var wrapper = function () {
      var agora = Date.now();
      if (!confeteJanelaInicio || agora - confeteJanelaInicio > 5000) {
        confeteJanelaInicio = agora;
      }
      if (agora - confeteJanelaInicio > 700) return;
      return confeteOriginal.apply(this, arguments);
    };
    wrapper.__rcDedupe = true;
    try { window.confetti = wrapper; } catch (e) { /* sem dedupe */ }
  }
  function dispararConfetesInicio(slides, tentativa) {
    if (estado.confeteDisparado || !deveDispararConfete(slides)) return;
    if (typeof window !== 'undefined' && window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    instalarDedupeConfete();
    if (typeof window === 'undefined' ||
        typeof window.confetti !== 'function') {
      if ((tentativa || 0) < 5) {
        setTimeout(function () {
          dispararConfetesInicio(slides, (tentativa || 0) + 1);
        }, 300);
      }
      return;
    }
    estado.confeteDisparado = true;
    window.confetti({ particleCount: 150, spread: 70,
      origin: { y: 0.6 }, zIndex: 10000 });
    setTimeout(function () {
      window.confetti({ particleCount: 100, angle: 60, spread: 55,
        origin: { x: 0 }, zIndex: 10000 });
    }, 200);
    setTimeout(function () {
      window.confetti({ particleCount: 100, angle: 120, spread: 55,
        origin: { x: 1 }, zIndex: 10000 });
    }, 400);
  }

  function containerCarrossel() {
    return document.getElementById('carousel-container');
  }
  function indicadoresCarrossel() {
    return document.getElementById('carousel-indicators');
  }
  function totalDom() {
    var c = containerCarrossel();
    return c ? c.children.length : 0;
  }
  function aplicar() {
    var c = containerCarrossel();
    if (!c || !c.children.length) return;
    var total = c.children.length;
    var idx = ((estado.idx % total) + total) % total;
    c.style.transform = 'translateX(-' + idx * 100 + '%)';
    var ind = indicadoresCarrossel();
    if (ind) {
      Array.prototype.forEach.call(
        ind.querySelectorAll('.indicator-dot'), function (d, i) {
          d.classList.toggle('active', i === idx);
        });
    }
    try { currentCarouselIndex = idx; } catch (e) { /* página sem a global */ }
  }
  function irPara(i) {
    var total = totalDom();
    if (!total) return;
    estado.idx = ((i % total) + total) % total;
    aplicar();
  }
  function reiniciarAutoplay() {
    clearInterval(estado.timer);
    estado.timer = null;
    if (!estado.injetado || totalDom() <= 1) return;
    estado.timer = setInterval(function () {
      if (document.hidden) return;
      irPara(estado.idx + 1);
    }, 6000);
  }

  var updateOriginal = null, updateWrapper = null;
  function garantirPatchUpdate() {
    if (typeof window === 'undefined') return;
    var atual = window.updateCarrossel;
    if (typeof atual !== 'function' || atual === updateWrapper) return;
    updateOriginal = atual;
    updateWrapper = function () {
      if (estado.injetado) { aplicar(); return; }
      return updateOriginal.apply(this, arguments);
    };
    try { window.updateCarrossel = updateWrapper; } catch (e) { /* sem patch */ }
  }

  /* Edu 15/12: so o padrao novo. Slides de conquista nativos antigos
     (.achievement-banner) saem do carrossel em todas as paginas; fica
     so o premium novo (.rc-conquista) rolando com os banners normais. */
  function removerNativos() {
    var c = containerCarrossel();
    if (!c) return 0;
    var nativos = c.querySelectorAll('.achievement-banner:not(.rc-conquista)');
    Array.prototype.forEach.call(nativos, function (el) {
      var slide = el.closest ? (el.closest('.carousel-slide') || el) : el;
      if (slide.parentNode === c) slide.remove(); else el.remove();
    });
    if (nativos.length) sincronizarDots();
    return nativos.length;
  }
  function sincronizarDots() {
    var c = containerCarrossel(), ind = indicadoresCarrossel();
    if (!c || !ind) return;
    var total = c.children.length;
    var premium = c.querySelectorAll('.rc-conquista').length;
    estado.injetando = true;
    try {
      ind.innerHTML = '';
      for (var i = 0; i < total; i++) {
        var dot = document.createElement('button');
        dot.type = 'button';
        dot.className = 'indicator-dot' + (i < premium ? ' rc-dot' : '');
        dot.setAttribute('aria-label', 'Mostrar banner ' + (i + 1));
        ind.appendChild(dot);
      }
    } finally { estado.injetando = false; }
    aplicar();
  }

  function injetar() {
    var c = containerCarrossel();
    if (!c || !estado.slides || !estado.slides.length) return false;
    if (c.querySelector('.rc-conquista')) {
      estado.injetado = true; aplicar(); return true;
    }
    garantirPatchUpdate();
    removerNativos();
    estado.efetivos = estado.slides;
    if (!estado.efetivos.length) {
      estado.injetado = false;
      observar();
      return false;
    }
    var reinjecao = estado.jaInjetou;
    estado.injetando = true;
    try {
      var ind = indicadoresCarrossel();
      // Placeholder de "carrossel indisponível/carregando" sem pontos:
      // a conquista vira o slide real no lugar dele.
      if (c.children.length === 1 && ind && !ind.children.length &&
          !c.querySelector('img')) {
        c.innerHTML = '';
      }
      var primeiro = c.firstChild;
      estado.efetivos.forEach(function (s) {
        c.insertBefore(criarSlide(s), primeiro);
      });
      if (ind) {
        Array.prototype.forEach.call(
          ind.querySelectorAll('.rc-dot'), function (d) { d.remove(); });
        var primeiroDot = ind.firstChild;
        estado.efetivos.forEach(function (s, i) {
          var dot = document.createElement('button');
          dot.type = 'button';
          dot.className = 'indicator-dot rc-dot';
          dot.setAttribute('aria-label', 'Mostrar comemoração: ' + (s.titulo || (i + 1)));
          ind.insertBefore(dot, primeiroDot);
        });
      }
    } finally {
      estado.injetando = false;
    }
    estado.injetado = true;
    estado.jaInjetou = true;
    sincronizarDots();
    /* Re-render do carrossel logo no carregamento (ex.: refresh dos
       banners/dados) nao faz o banner sumir da frente. */
    if (reinjecao && Date.now() - estado.carregadoEm < 15000) estado.idx = 0;
    aplicar();
    reiniciarAutoplay();
    observar();
    return true;
  }

  function observar() {
    if (estado.observando || typeof MutationObserver === 'undefined') return;
    var c = containerCarrossel(), ind = indicadoresCarrossel();
    if (!c) return;
    estado.observando = true;
    var obs = new MutationObserver(function () {
      if (estado.injetando) return;
      if (removerNativos()) { if (estado.injetado) aplicar(); }
      if (!estado.slides || !estado.slides.length) return;
      var cont = containerCarrossel(), ind = indicadoresCarrossel();
      if (!cont || !cont.querySelector('.rc-conquista')) { injetar(); return; }
      if (ind && ind.querySelectorAll('.rc-dot').length !== estado.efetivos.length) {
        estado.injetando = true;
        try {
          Array.prototype.forEach.call(
            ind.querySelectorAll('.rc-dot'), function (d) { d.remove(); });
          var primeiroDot = ind.firstChild;
          estado.efetivos.forEach(function (s, i) {
            var dot = document.createElement('button');
            dot.type = 'button';
            dot.className = 'indicator-dot rc-dot';
            dot.setAttribute('aria-label',
              'Mostrar comemoração: ' + (s.titulo || (i + 1)));
            ind.insertBefore(dot, primeiroDot);
          });
        } finally { estado.injetando = false; }
        aplicar();
      }
    });
    obs.observe(c, { childList: true });
    if (ind) obs.observe(ind, { childList: true });
  }

  function montar(slides) {
    removerNativos(); observar();
    if (!slides.length) return;
    var c = containerCarrossel();
    if (!c) return; // sem carrossel na página: não cria caixa separada
    garantirEstilo();
    suprimirModalCelebracao();
    // Chegou logo no carregamento: conquista abre o carrossel. Chegou
    // depois (usuário já navegando): mantém o banner que ele está vendo.
    var idxAtual = 0;
    try { idxAtual = currentCarouselIndex || 0; } catch (e) { idxAtual = 0; }
    estado.slides = slides;
    estado.idx = (Date.now() - estado.carregadoEm < 2500)
      ? 0 : idxAtual + slides.length;
    dispararConfetesInicio(slides);
    injetar();
  }

  // Setas e pontos do carrossel existente, só com conquista injetada.
  if (typeof document !== 'undefined') {
    document.addEventListener('click', function (ev) {
      if (!estado.injetado || !ev.target || !ev.target.closest) return;
      var prev = ev.target.closest('#prev-btn');
      var next = ev.target.closest('#next-btn');
      var dot = ev.target.closest('#carousel-indicators .indicator-dot');
      var nosso = ev.target.closest('.rc-conquista');
      if (prev || next) {
        ev.preventDefault(); ev.stopPropagation();
        irPara(estado.idx + (next ? 1 : -1));
        reiniciarAutoplay();
      } else if (dot) {
        ev.preventDefault(); ev.stopPropagation();
        var dots = Array.prototype.slice.call(
          indicadoresCarrossel().querySelectorAll('.indicator-dot'));
        irPara(dots.indexOf(dot));
        reiniciarAutoplay();
      } else if (nosso) {
        // Slide de conquista não abre modal de postagem.
        ev.stopPropagation();
      }
    }, true);
  }
  garantirPatchUpdate();
  instalarDedupeConfete();
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () {
        suprimirModalCelebracao(); removerNativos(); observar();
      });
    } else {
      suprimirModalCelebracao(); removerNativos(); observar();
    }
  }


  function baseDados() {
    // Páginas ficam em vendedores/<slug>/, k8r2.../ etc.: dados/ está na raiz.
    var path = window.location.pathname;
    var profundidade = path.replace(/\/[^/]*$/, '').split('/').filter(Boolean).length;
    // GitHub Pages de projeto: /radarcentrobor/vendedores/<slug>/ -> ../../dados/
    var prefixo = profundidade >= 3 ? '../../' : profundidade === 2 ? '../' : '';
    return prefixo + 'dados/';
  }
  function buscarJson(url) {
    return fetch(url, { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : []; })
      .catch(function () { return []; });
  }
  /* Estado ativo do menu inferior: so visual/acessibilidade, sem
     interceptar o clique (destinos e handlers da pagina intactos). */
  function melhorarMenuInferior() {
    var barra = document.querySelector('.mobile-bottom-bar');
    if (!barra || barra.dataset.rcMenuNovo) return;
    barra.dataset.rcMenuNovo = '1';
    barra.setAttribute('role', 'navigation');
    barra.setAttribute('aria-label', 'Menu principal');
    barra.addEventListener('click', function (ev) {
      var item = ev.target.closest ? ev.target.closest('.bb-item') : null;
      if (!item || !barra.contains(item)) return;
      barra.querySelectorAll('.bb-item.active').forEach(function (el) {
        el.classList.remove('active'); el.removeAttribute('aria-current');
      });
      item.classList.add('active');
      item.setAttribute('aria-current', 'page');
    });
  }

  function iniciar() {
    melhorarMenuInferior();
    var hoje = new Date();
    var base = baseDados();
    Promise.all([
      buscarJson(base + 'meta_faturamento_consolidado_meses.json'),
      buscarJson(base + 'campanhas_especiais.json')
    ]).then(function (res) {
      var slides = filtrarSlides(conquistasDoConsolidado(res[0], hoje)
        .concat(conquistasDeCampanhas(res[1], hoje))
        .concat(comemoracoesDeData(hoje)),
        contextoDaPagina(window.location.pathname));
      montar(slides);
    }).catch(function () { /* sem banner, sem quebrar a página */ });
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { parseValor: parseValor,
      conquistasDoConsolidado: conquistasDoConsolidado,
      conquistasDeCampanhas: conquistasDeCampanhas,
      comemoracoesDeData: comemoracoesDeData,
      contextoDaPagina: contextoDaPagina, filtrarSlides: filtrarSlides,
      filtrarDuplicadosNativos: filtrarDuplicadosNativos,
      deveDispararConfete: deveDispararConfete };
  } else if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciar);
  } else {
    iniciar();
  }
})();
