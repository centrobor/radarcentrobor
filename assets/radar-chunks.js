/* Radar Centrobor (portal antigo) — chunks / "Carregar mais".
   Tabelas e carteira renderizam só o primeiro bloco; o restante fica em
   memória (string) e entra no DOM ao clicar em "Carregar mais", igual ao
   portal novo. Busca/filtro/clique em linha/imprimir expandem tudo antes,
   então nenhuma funcionalidade perde registro. Design intacto. */
(function () {
  'use strict';
  if (window.__radarChunks) return;
  window.__radarChunks = true;

  var ROW_CHUNK = 50;    // linhas por bloco nas tabelas
  var GROUP_CHUNK = 24;  // grupos por bloco na carteira/farol
  var MIN_ROWS = 60;     // só chunka tabela maior que isso
  var MIN_GROUPS = 30;

  /* ---------- estilo (botão no padrão do portal + lazy de seções) ---------- */
  function injectStyle() {
    if (document.getElementById('radar-chunks-style')) return;
    var st = document.createElement('style');
    st.id = 'radar-chunks-style';
    st.textContent =
      '.radar-chunk-bar{display:flex;justify-content:center;padding:14px 8px 6px}' +
      '.radar-chunk-btn{appearance:none;border:1px solid var(--line,#dbe4ef);background:var(--card,#fff);' +
      'color:var(--ink,#16324f);font:inherit;font-weight:700;font-size:.85rem;border-radius:999px;' +
      'padding:10px 22px;min-height:44px;cursor:pointer;box-shadow:0 2px 10px rgba(15,42,67,.08)}' +
      '.radar-chunk-btn:hover{border-color:#9fc3e8}' +
      '.radar-chunk-btn:active{transform:translateY(1px)}' +
      '.radar-chunk-count{font-weight:600;color:var(--muted,#64748b);margin-left:6px}' +
      /* lazy: navegador pula layout/paint de painel fora da tela */
      '.card-panel{content-visibility:auto;contain-intrinsic-size:auto 480px}' +
      '@media print{.radar-chunk-bar{display:none!important}.card-panel{content-visibility:visible}}';
    (document.head || document.documentElement).appendChild(st);
  }
  if (document.head) injectStyle();
  else document.addEventListener('DOMContentLoaded', injectStyle);

  /* ---------- estado ---------- */
  var states = new WeakMap(); // container -> [{kind, target(), rest[], shown, total, bar}]

  function splitRows(tbodyHtml) {
    var rows = tbodyHtml.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi);
    return rows || [];
  }

  /* Transforma o HTML: mantém 1º bloco de cada tbody grande e de grupos da
     carteira; devolve {html, jobs:[{kind,rest,shown,total}]} ou null. */
  function transform(html) {
    var jobs = [];
    var out = html;

    if (out.indexOf('carteira-farol-group') !== -1) {
      var parts = out.split(/(?=<div class="carteira-farol-group)/);
      var groups = parts.filter(function (p) { return p.indexOf('<div class="carteira-farol-group') === 0; });
      if (groups.length > MIN_GROUPS) {
        var head = parts[0].indexOf('<div class="carteira-farol-group') === 0 ? '' : parts[0];
        jobs.push({ kind: 'group', rest: groups.slice(GROUP_CHUNK), shown: GROUP_CHUNK, total: groups.length });
        return { html: head + groups.slice(0, GROUP_CHUNK).join(''), jobs: jobs };
      }
      return null;
    }

    if (out.indexOf('<tbody') === -1) return null;
    var changed = false;
    out = out.replace(/<tbody[^>]*>([\s\S]*?)<\/tbody>/gi, function (m, inner) {
      var rows = splitRows(inner);
      if (rows.length <= MIN_ROWS) return m;
      changed = true;
      jobs.push({ kind: 'row', rest: rows.slice(ROW_CHUNK), shown: ROW_CHUNK, total: rows.length });
      var open = m.slice(0, m.indexOf('>') + 1);
      return open + rows.slice(0, ROW_CHUNK).join('') + '</tbody>';
    });
    return changed ? { html: out, jobs: jobs } : null;
  }

  function label(job) {
    var left = job.total - job.shown;
    var unit = job.kind === 'group' ? 'grupos' : 'registros';
    return 'Carregar mais<span class="radar-chunk-count">' + job.shown + ' de ' + job.total + ' ' + unit +
      ' · faltam ' + left + '</span>';
  }

  function attach(container, jobs) {
    var list = [];
    jobs.forEach(function (job, i) {
      var target = null;
      if (job.kind === 'row') {
        var tbodys = container.querySelectorAll('tbody');
        // jobs foram criados na ordem dos tbodys grandes; casa pelo nº de linhas
        for (var k = 0; k < tbodys.length; k++) {
          if (tbodys[k].rows.length === job.shown && !tbodys[k].dataset.radarChunk) { target = tbodys[k]; break; }
        }
        if (!target) return;
        target.dataset.radarChunk = '1';
      } else {
        target = container;
      }
      var bar = document.createElement('div');
      bar.className = 'radar-chunk-bar';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'radar-chunk-btn';
      btn.innerHTML = label(job);
      bar.appendChild(btn);
      if (job.kind === 'row') {
        var table = target.closest('table');
        var anchor = table && table.parentElement && /overflow/.test(table.parentElement.getAttribute('style') || '')
          ? table.parentElement : table;
        if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(bar, anchor.nextSibling);
        else container.appendChild(bar);
      } else {
        container.appendChild(bar);
      }
      var entry = { kind: job.kind, target: target, rest: job.rest, shown: job.shown, total: job.total, bar: bar, btn: btn };
      btn.addEventListener('click', function () { loadMore(entry); });
      list.push(entry);
    });
    if (list.length) states.set(container, list);
  }

  function loadMore(entry, all) {
    if (!entry.rest.length) return;
    var take = all ? entry.rest.length : (entry.kind === 'group' ? GROUP_CHUNK : ROW_CHUNK);
    var chunk = entry.rest.splice(0, take);
    entry.shown += chunk.length;
    if (entry.kind === 'row') entry.target.insertAdjacentHTML('beforeend', chunk.join(''));
    else entry.bar.insertAdjacentHTML('beforebegin', chunk.join(''));
    if (!entry.rest.length) entry.bar.remove();
    else entry.btn.innerHTML = label(entry);
  }

  function expandAll(container) {
    var list = container && states.get(container);
    if (list) list.forEach(function (e) { loadMore(e, true); });
  }
  function expandEverything() {
    document.querySelectorAll('.radar-chunk-btn').forEach(function (b) {
      var bar = b.closest('.radar-chunk-bar');
      var host = bar && bar.parentElement;
      if (host) expandAll(host.closest('[id]') || host);
    });
    // qualquer estado restante (bar removida do fluxo etc.)
    document.querySelectorAll('[id]').forEach(function (el) { expandAll(el); });
  }
  window.__radarChunksExpandAll = expandEverything;

  /* ---------- intercepta innerHTML das listas grandes ---------- */
  var desc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
  if (desc && desc.set && desc.get) {
    Object.defineProperty(Element.prototype, 'innerHTML', {
      configurable: true,
      enumerable: desc.enumerable,
      get: desc.get,
      set: function (value) {
        if (typeof value === 'string' && value.length > 30000 &&
            (value.indexOf('<tbody') !== -1 || value.indexOf('carteira-farol-group') !== -1) &&
            !(this.classList && (this.classList.contains('carousel-slide')))) {
          try {
            var t = transform(value);
            if (t) {
              desc.set.call(this, t.html);
              attach(this, t.jobs);
              return;
            }
          } catch (e) { /* qualquer dúvida: comportamento original */ }
        }
        desc.set.call(this, value);
      }
    });
  }

  /* ---------- funcionalidade preservada: expandir antes de usar tudo ---------- */
  // Busca/filtro leem as linhas do DOM: expande o container antes do handler da página.
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t && t.classList && (t.classList.contains('table-search') || t.classList.contains('table-search-detail'))) {
      var host = t.closest('[id]');
      if (host) expandAll(host);
    }
  }, true);
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t && t.tagName === 'SELECT' && /filtro|periodo|carteira/.test(t.id || '')) {
      // carteira re-renderiza sozinha; tabelas filtram no DOM
      var panel = t.closest('.card-panel') || document;
      panel.querySelectorAll('[id]').forEach(function (el) { expandAll(el); });
    }
  }, true);
  // Clique em linha pode guardar o HTML do modal p/ voltar: expande antes.
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('#btn-carteira-expandir,#btn-carteira-recolher,#gerar-pdf-btn')) { expandEverything(); return; }
    var tr = t.closest('tr[data-row]');
    if (tr) {
      var host = tr.closest('[id]');
      if (host) expandAll(host);
    }
  }, true);
  window.addEventListener('beforeprint', expandEverything);

  /* ---------- lazy de imagens fora da tela ---------- */
  function lazyImages(root) {
    (root || document).querySelectorAll('img:not([loading])').forEach(function (img) {
      img.loading = 'lazy';
      img.decoding = 'async';
    });
  }
  if (document.readyState !== 'loading') lazyImages();
  else document.addEventListener('DOMContentLoaded', function () { lazyImages(); });
})();
