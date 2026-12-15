/* Radar Centrobor (portal antigo) — banner de conquista/comemorações.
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
   individual duplicado. */
(function () {
  'use strict';

  function parseValor(v) {
    if (typeof v === 'number') return v;
    var s = String(v == null ? '' : v).replace(/[R$\s ]/g, '');
    if (!s) return 0;
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    var n = Number(s);
    return isFinite(n) ? n : 0;
  }
  function parseMesAno(v) {
    var m = String(v || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return { mes: +m[2], ano: +m[3] };
    m = String(v || '').match(/(\d{4})-(\d{1,2})/);
    if (m) return { mes: +m[2], ano: +m[1] };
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
    // Time (Eduardo/Dimas = meta geral): uma linha só, sem duplicar.
    var time = doMes.filter(function (r) {
      return ['10', '12'].indexOf(String(r.id_vendedor || '').trim()) >= 0;
    })[0];
    if (time) {
      var metaTime = parseValor(time.meta_mensal), fatTime = parseValor(time.faturado);
      if (metaTime > 0 && fatTime >= metaTime) {
        slides.push({ tipo: 'time', icone: 'trofeu',
          eyebrow: 'Meta do time · ' + MESES[mes - 1] + ' de ' + ano,
          titulo: 'O time bateu a meta do mês!',
          detalhe: fmt(fatTime) + ' de ' + fmt(metaTime) + ' · ' + pct(fatTime, metaTime) + ' da meta',
          percentual: fatTime / metaTime * 100 });
      }
      // Meta anual do time: soma do ano na mesma linha (sem dobrar Edu+Dimas).
      var metaAnual = parseValor(time.meta_anual);
      var fatAno = (rows || []).filter(function (r) {
        var p = parseMesAno(r && r.mes_ano);
        return p && p.ano === ano &&
          String(r.id_vendedor || '').trim() === String(time.id_vendedor).trim();
      }).reduce(function (s, r) { return s + parseValor(r.faturado); }, 0);
      if (metaAnual > 0 && fatAno >= metaAnual) {
        slides.push({ tipo: 'time', icone: 'trofeu',
          eyebrow: 'Meta anual do time · ' + ano,
          titulo: 'O time bateu a meta do ano!',
          detalhe: fmt(fatAno) + ' de ' + fmt(metaAnual) + ' · ' + pct(fatAno, metaAnual) + ' da meta',
          percentual: fatAno / metaAnual * 100 });
      }
    }
    // Individuais (Fabiano: só as duas categorias juntas).
    var porVendedor = {};
    doMes.forEach(function (r) {
      var id = String(r.id_vendedor || '').trim();
      if (!id || id === '10' || id === '12' || id === '1' || id === '80') return;
      (porVendedor[id] = porVendedor[id] || []).push(r);
    });
    Object.keys(porVendedor).forEach(function (id) {
      var linhas = porVendedor[id];
      var todas = linhas.every(function (r) {
        var meta = parseValor(r.meta_mensal);
        return meta > 0 && parseValor(r.faturado) >= meta;
      });
      if (!todas) return;
      var meta = linhas.reduce(function (s, r) { return s + parseValor(r.meta_mensal); }, 0);
      var fat = linhas.reduce(function (s, r) { return s + parseValor(r.faturado); }, 0);
      var nome = String(linhas[0].vendedor || '').split(' - ')[0].trim();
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
    var m = String(v || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return new Date(+m[3], +m[2] - 1, +m[1], 23, 59, 59);
    m = String(v || '').match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], 23, 59, 59);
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
    '.rc-conquista{position:relative;margin:0 auto 18px;max-width:1200px;border-radius:22px;overflow:hidden;isolation:isolate;color:#fff;font-family:Inter,system-ui,-apple-system,sans-serif;',
    'background:radial-gradient(120% 160% at 85% -20%,rgba(245,197,66,.28),transparent 55%),radial-gradient(90% 140% at 8% 115%,rgba(22,163,74,.34),transparent 55%),linear-gradient(118deg,#081426,#0b2440 42%,#0a3a2e 78%,#081426);background-size:auto,auto,220% 220%;animation:rc-grad 14s ease-in-out infinite alternate;box-shadow:0 18px 44px rgba(4,16,34,.35)}',
    '@keyframes rc-grad{from{background-position:0 0,0 0,0% 50%}to{background-position:0 0,0 0,100% 50%}}',
    '.rc-conquista .rc-aurora{position:absolute;inset:-40%;z-index:-1;pointer-events:none;filter:blur(28px);animation:rc-aurora 11s ease-in-out infinite alternate;background:radial-gradient(38% 30% at 78% 22%,rgba(255,214,102,.35),transparent 70%),radial-gradient(34% 28% at 16% 82%,rgba(45,212,191,.28),transparent 70%),radial-gradient(26% 22% at 52% 8%,rgba(96,165,250,.22),transparent 70%)}',
    '@keyframes rc-aurora{from{transform:translate3d(-2%,-1%,0) scale(1)}to{transform:translate3d(2%,2%,0) scale(1.08)}}',
    '.rc-conquista .rc-confete{position:absolute;inset:0;overflow:hidden;pointer-events:none}',
    '.rc-conquista .rc-confete i{position:absolute;top:-14px;width:7px;height:11px;border-radius:2px;opacity:0;animation:rc-confete linear infinite}',
    '.rc-conquista .rc-confete i:nth-child(5n+1){background:#f5c542}.rc-conquista .rc-confete i:nth-child(5n+2){background:#34d399}.rc-conquista .rc-confete i:nth-child(5n+3){background:#60a5fa}.rc-conquista .rc-confete i:nth-child(5n+4){background:#f8fafc}.rc-conquista .rc-confete i:nth-child(5n){background:#fbbf24;width:6px;height:6px;border-radius:50%}',
    '@keyframes rc-confete{0%{transform:translate3d(0,-16px,0) rotate(0);opacity:0}8%{opacity:.85}88%{opacity:.7}100%{transform:translate3d(26px,340px,0) rotate(540deg);opacity:0}}',
    '.rc-slide{display:none;grid-template-columns:auto 1fr;align-items:center;gap:clamp(18px,4vw,44px);text-align:left;padding:clamp(22px,4vw,40px) clamp(26px,5vw,56px) 40px;position:relative}',
    '.rc-slide.rc-ativo{display:grid}',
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
    '.rc-dots{position:absolute;left:0;right:0;bottom:12px;display:flex;justify-content:center;gap:8px;z-index:2}',
    '.rc-dots button{width:9px;height:9px;border-radius:50%;border:0;padding:0;background:rgba(255,255,255,.35);cursor:pointer}',
    '.rc-dots button.rc-ativo{background:#f5c542;box-shadow:0 0 10px rgba(245,197,66,.8)}',
    '@media(max-width:760px){.rc-slide{grid-template-columns:1fr;justify-items:center;text-align:center;gap:14px;padding:24px 20px 44px}.rc-medalhao{width:96px;height:96px}.rc-copy{justify-items:center}.rc-progresso{width:min(320px,86vw)}}',
    '@media(prefers-reduced-motion:reduce){.rc-conquista,.rc-conquista *{animation:none!important}.rc-confete{display:none}}'
  ].join('');

  function montar(slides) {
    if (!slides.length || document.querySelector('.rc-conquista')) return;
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    var section = document.createElement('section');
    section.className = 'rc-conquista';
    section.setAttribute('aria-label', 'Conquistas e comemorações');
    var aurora = document.createElement('div');
    aurora.className = 'rc-aurora'; aurora.setAttribute('aria-hidden', 'true');
    section.appendChild(aurora);
    slides.forEach(function (s, i) {
      var slide = document.createElement('article');
      slide.className = 'rc-slide' + (s.tipo === 'data' ? ' rc-data' : '') +
        (i === 0 ? ' rc-ativo' : '');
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
      slide.appendChild(medalhao); slide.appendChild(copy);
      section.appendChild(slide);
    });
    if (slides.length > 1) {
      var dots = document.createElement('div');
      dots.className = 'rc-dots';
      var atual = 0, timer = null;
      var mostrar = function (i) {
        atual = ((i % slides.length) + slides.length) % slides.length;
        section.querySelectorAll('.rc-slide').forEach(function (el, j) {
          el.classList.toggle('rc-ativo', j === atual);
        });
        dots.querySelectorAll('button').forEach(function (el, j) {
          el.classList.toggle('rc-ativo', j === atual);
        });
      };
      slides.forEach(function (_, i) {
        var dot = document.createElement('button');
        dot.type = 'button';
        dot.setAttribute('aria-label', 'Comemoração ' + (i + 1));
        if (i === 0) dot.className = 'rc-ativo';
        dot.addEventListener('click', function () { mostrar(i); reiniciar(); });
        dots.appendChild(dot);
      });
      var reiniciar = function () {
        clearInterval(timer);
        timer = setInterval(function () { mostrar(atual + 1); }, 8000);
      };
      section.appendChild(dots);
      reiniciar();
    }
    var ancora = document.getElementById('carousel-section') ||
      document.querySelector('.carousel-section');
    if (ancora && ancora.parentNode) ancora.parentNode.insertBefore(section, ancora);
    else if (document.body) document.body.insertBefore(section, document.body.firstChild);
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
  function iniciar() {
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
      contextoDaPagina: contextoDaPagina, filtrarSlides: filtrarSlides };
  } else if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciar);
  } else {
    iniciar();
  }
})();
