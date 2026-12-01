/**
 * The brain's browser UI: one page, one script, one stylesheet, shipped inside
 * dist/ as strings so there is no build step and no static directory to find.
 *
 * Every piece of memory text reaches the DOM through textContent or an SVG text
 * node — never innerHTML — and the page is served under a CSP that allows only
 * same-origin script and style. A memory written by a hostile repository is
 * text; the page has no way to treat it as anything else.
 */

export const BRAIN_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Buddy Brain</title>
<link rel="stylesheet" href="/brain.css">
<script src="/brain.js" defer></script>
</head>
<body>
<header class="top">
  <div class="brand"><span class="glyph">🧠</span><span>Brain</span></div>
  <nav class="tabs" role="tablist">
    <button role="tab" data-tab="search" aria-selected="true">Search</button>
    <button role="tab" data-tab="graph">Graph</button>
    <button role="tab" data-tab="timeline">Timeline</button>
  </nav>
  <div class="buddy" id="buddy" aria-live="polite"></div>
</header>

<main>
  <section id="tab-search" class="tab">
    <form class="searchbar" id="search-form" autocomplete="off">
      <input id="q" type="search" placeholder="Search memories and past work…" aria-label="Search">
      <select id="scope" aria-label="Scope">
        <option value="all">Everything</option>
        <option value="default">This project + related + global</option>
        <option value="global">Global only</option>
      </select>
    </form>
    <div class="split">
      <div class="results" id="results"></div>
      <article class="detail" id="detail"><p class="muted">Pick a memory to read it.</p></article>
    </div>
  </section>

  <section id="tab-graph" class="tab" hidden>
    <div class="graphbar">
      <input id="jump" list="nodes" placeholder="Jump to a project or memory…" aria-label="Jump to node">
      <datalist id="nodes"></datalist>
      <span class="legend">
        <span class="lg lg-ok">approved</span>
        <span class="lg lg-pending">pending</span>
        <span class="lg lg-neg">distinct project</span>
      </span>
    </div>
    <div class="graphwrap">
      <svg id="plex" viewBox="0 0 1000 720" role="img" aria-label="Relationship graph"></svg>
      <aside class="focus" id="focus"></aside>
    </div>
  </section>

  <section id="tab-timeline" class="tab" hidden>
    <div id="timeline"></div>
  </section>
</main>
</body>
</html>
`;

export const BRAIN_CSS = `
:root {
  --bg: #f6f5f1; --panel: #ffffff; --ink: #1d1c1a; --muted: #6d6a63; --line: #dedad2;
  --accent: #c2410c; --accent-soft: #fde7da; --mark: #fff1a8;
  --project: #1d4ed8; --memory: #475569; --you: #c2410c; --external: #9ca3af;
  --ok: #15803d; --pending: #9ca3af; --neg: #dc2626;
  color-scheme: light;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #141311; --panel: #1d1c19; --ink: #ece9e2; --muted: #9b968c; --line: #34312c;
    --accent: #fb923c; --accent-soft: #3a2416; --mark: #5c4b12;
    --project: #93b4ff; --memory: #b6c0cc; --you: #fb923c; --external: #6b7280;
    --ok: #4ade80; --pending: #6b7280; --neg: #f87171;
    color-scheme: dark;
  }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink);
  font: 15px/1.5 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
code, .mono, .path { font-family: ui-monospace, "SF Mono", Menlo, monospace; font-size: 12.5px; }
.top { display: flex; align-items: center; gap: 24px; padding: 12px 20px;
  border-bottom: 1px solid var(--line); background: var(--panel); position: sticky; top: 0; z-index: 2; flex-wrap: wrap; }
.brand { display: flex; align-items: center; gap: 8px; font-weight: 700; letter-spacing: .02em; }
.glyph { font-size: 20px; }
.tabs { display: flex; gap: 4px; }
.tabs button { border: 0; background: none; color: var(--muted); padding: 6px 12px; border-radius: 6px; font: inherit; cursor: pointer; }
.tabs button[aria-selected="true"] { background: var(--accent-soft); color: var(--accent); font-weight: 600; }
.buddy { margin-left: auto; color: var(--muted); font-size: 13px; }
main { padding: 16px 20px 40px; max-width: 1400px; margin: 0 auto; }
.searchbar { display: flex; gap: 8px; margin-bottom: 14px; flex-wrap: wrap; }
#q { flex: 1 1 220px; min-width: 0; padding: 10px 12px; font: inherit; border: 1px solid var(--line); border-radius: 8px; background: var(--panel); color: var(--ink); }
#q:focus, #jump:focus, select:focus { outline: 2px solid var(--accent); outline-offset: 1px; }
select, #jump { padding: 9px 10px; font: inherit; border: 1px solid var(--line); border-radius: 8px; background: var(--panel); color: var(--ink); }
.split { display: grid; grid-template-columns: minmax(280px, 420px) 1fr; gap: 16px; align-items: start; }
.split > *, .graphwrap > * { min-width: 0; }
.hit, .detail { overflow-wrap: anywhere; }
@media (max-width: 820px) { .split { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 600px) { main { padding: 12px 16px 32px; } .top { padding: 10px 16px; gap: 8px 16px; } .buddy { margin-left: 0; flex-basis: 100%; } }
.results { display: flex; flex-direction: column; gap: 6px; }
.hit { text-align: left; border: 1px solid var(--line); background: var(--panel); color: inherit; border-radius: 8px;
  padding: 10px 12px; cursor: pointer; font: inherit; }
.hit:hover, .hit.active { border-color: var(--accent); }
.hit .t { font-weight: 600; }
.hit .d { color: var(--muted); font-size: 13.5px; margin-top: 2px; }
.hit .s { font-size: 13px; margin-top: 4px; }
.hit.excluded { opacity: .7; border-style: dashed; }
mark { background: var(--mark); color: inherit; border-radius: 2px; padding: 0 1px; }
.tag { display: inline-block; font-size: 11px; padding: 1px 6px; border-radius: 99px; border: 1px solid var(--line);
  color: var(--muted); margin-left: 6px; vertical-align: 1px; }
.tag.project { color: var(--project); border-color: currentColor; }
.tag.related { color: var(--ok); border-color: currentColor; }
.tag.global { color: var(--you); border-color: currentColor; }
.tag.warn { color: var(--neg); border-color: currentColor; }
.section-h { font-size: 12px; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); margin: 14px 0 4px; }
.episode { font-size: 13.5px; padding: 6px 2px; border-bottom: 1px solid var(--line); }
.episode .when { color: var(--muted); font-variant-numeric: tabular-nums; margin-right: 8px; }
.detail { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 18px 20px; min-height: 200px; }
.detail h2 { margin: 0 0 4px; font-size: 19px; }
.detail .desc { color: var(--muted); font-style: italic; margin: 4px 0 10px; }
.detail .body { white-space: pre-wrap; word-wrap: break-word; }
.detail .path { color: var(--muted); word-break: break-all; }
.detail details { margin-top: 10px; border-top: 1px solid var(--line); padding-top: 8px; }
.detail details .body { font-size: 13.5px; color: var(--muted); }
.linkbtn { border: 0; background: none; color: var(--accent); cursor: pointer; padding: 0; font: inherit; text-decoration: underline; }
.muted { color: var(--muted); }
.graphbar { display: flex; gap: 12px; align-items: center; margin-bottom: 10px; flex-wrap: wrap; }
#jump { flex: 1 1 280px; max-width: 460px; }
.legend { display: flex; gap: 12px; font-size: 12.5px; color: var(--muted); }
.lg::before { content: ""; display: inline-block; width: 22px; height: 0; border-top: 2px solid; margin-right: 6px; vertical-align: 3px; }
.lg-ok::before { border-color: var(--ok); }
.lg-pending::before { border-color: var(--pending); border-top-style: dashed; }
.lg-neg::before { border-color: var(--neg); border-top-style: dashed; }
.graphwrap { display: grid; grid-template-columns: 1fr 320px; gap: 14px; }
@media (max-width: 980px) { .graphwrap { grid-template-columns: minmax(0, 1fr); } }
#plex { width: 100%; height: auto; background: var(--panel); border: 1px solid var(--line); border-radius: 10px; }
#plex .edge { stroke: var(--line); stroke-width: 1.5; fill: none; }
#plex .edge.approved { stroke: var(--ok); }
#plex .edge.pending, #plex .edge.unresolved, #plex .edge.excluded { stroke: var(--pending); stroke-dasharray: 6 5; }
#plex .edge.negative { stroke: var(--neg); stroke-dasharray: 4 4; }
#plex .edge-label { font-size: 11px; fill: var(--muted); }
#plex .node { cursor: pointer; }
#plex .node rect { fill: var(--panel); stroke: var(--memory); stroke-width: 1.5; }
#plex .node.project rect { stroke: var(--project); stroke-width: 2; }
#plex .node.you rect { stroke: var(--you); stroke-width: 2; }
#plex .node.external rect { stroke: var(--external); stroke-dasharray: 4 3; }
#plex .node.focus rect { fill: var(--accent-soft); stroke: var(--accent); stroke-width: 2.5; }
#plex .node text { font-size: 12.5px; fill: var(--ink); dominant-baseline: middle; text-anchor: middle; pointer-events: none; }
#plex .node:hover rect, #plex .node:focus rect { stroke: var(--accent); }
#plex .more { font-size: 12px; fill: var(--muted); text-anchor: middle; }
.focus { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 14px 16px; font-size: 14px; align-self: start; }
.focus h3 { margin: 0 0 4px; font-size: 16px; }
.focus .edgeitem { border-top: 1px solid var(--line); padding: 8px 0; }
.focus code { display: block; background: var(--bg); border: 1px solid var(--line); border-radius: 6px; padding: 6px 8px; margin-top: 4px; user-select: all; word-break: break-all; }
.day { margin-top: 18px; }
.day h3 { font-size: 13px; color: var(--muted); margin: 0 0 4px; font-weight: 600; }
`;

export const BRAIN_JS = `
'use strict';
(function () {
  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  };
  const SVG = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs) => {
    const e = document.createElementNS(SVG, tag);
    for (const k in attrs || {}) e.setAttribute(k, String(attrs[k]));
    return e;
  };
  const api = async (path) => {
    const r = await fetch(path, { headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error(path + ' → ' + r.status);
    return r.json();
  };
  const day = (ms) => new Date(ms).toISOString().slice(0, 10);
  const trunc = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

  /** Snippets arrive with \\u0002…\\u0003 around matches; build <mark>s from text nodes only. */
  function snippet(s) {
    const out = el('div', 's');
    const parts = String(s).split(/([\\u0002\\u0003])/);
    let marked = false;
    for (const p of parts) {
      if (p === '\\u0002') { marked = true; continue; }
      if (p === '\\u0003') { marked = false; continue; }
      if (p) out.appendChild(marked ? el('mark', '', p) : document.createTextNode(p));
    }
    return out;
  }

  function tierTag(h) {
    const tier = h.tier || (h.source === 'global' ? 'global' : 'project');
    const label = tier === 'related' ? 'related: ' + h.relatedName : tier === 'other' ? (h.projectRoot || '').split(/[\\\\/]/).pop() || 'other' : tier;
    return el('span', 'tag ' + tier, label + (h.source === 'claude-memory' ? ' · claude' : ''));
  }

  // ---- tabs
  function showTab(name) {
    for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-selected', String(b.dataset.tab === name));
    for (const s of document.querySelectorAll('.tab')) s.hidden = s.id !== 'tab-' + name;
    if (name === 'graph') loadGraph();
    if (name === 'timeline') loadTimeline();
  }
  for (const b of document.querySelectorAll('.tabs button')) b.addEventListener('click', () => {
    location.hash = b.dataset.tab === 'search' ? '' : b.dataset.tab;
  });

  // ---- buddy strip
  api('/status').then((s) => {
    $('#buddy').textContent = s.stage.emoji + ' ' + s.name + ' · Lv ' + s.level + ' · ' + s.mood.emoji + ' ' + s.mood.label;
  }).catch(() => {});

  // ---- search
  let timer = 0;
  let activeId = null;
  async function runSearch() {
    const q = $('#q').value.trim();
    const scope = $('#scope').value;
    const box = $('#results');
    try {
      const data = q
        ? await api('/api/brain/search?q=' + encodeURIComponent(q) + '&scope=' + scope)
        : await api('/api/brain/recent');
      box.replaceChildren();
      const mems = q ? data.memories : data;
      if (!mems.length) box.appendChild(el('p', 'muted', q ? 'Nothing remembered for that.' : 'No memories indexed yet.'));
      if (!q && mems.length) box.appendChild(el('div', 'section-h', 'Recently changed'));
      for (const h of mems) {
        const b = el('button', 'hit' + (h.status === 'excluded' ? ' excluded' : '') + (h.id === activeId ? ' active' : ''));
        b.type = 'button';
        const t = el('div', 't', h.title);
        t.appendChild(tierTag(h));
        if (h.kind) t.appendChild(el('span', 'tag', h.kind));
        if (h.status === 'excluded') t.appendChild(el('span', 'tag warn', 'excluded'));
        b.appendChild(t);
        if (h.description) b.appendChild(el('div', 'd', h.description));
        if (h.status === 'excluded' && h.reason) b.appendChild(el('div', 'd', 'Not indexed: ' + h.reason));
        if (h.snippet) b.appendChild(snippet(h.snippet));
        if (h.status !== 'excluded') b.addEventListener('click', () => openMemory(h.id));
        box.appendChild(b);
      }
      if (q && data.episodes.length) {
        box.appendChild(el('div', 'section-h', 'Past work'));
        for (const e of data.episodes) {
          const row = el('div', 'episode');
          row.appendChild(el('span', 'when', day(e.at) + ' · ' + e.kind));
          row.appendChild(document.createTextNode(e.summary));
          box.appendChild(row);
        }
      }
    } catch (err) {
      box.replaceChildren(el('p', 'muted', 'Search failed: ' + err.message));
    }
  }
  $('#q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(runSearch, 180); });
  $('#scope').addEventListener('change', runSearch);
  $('#search-form').addEventListener('submit', (e) => { e.preventDefault(); runSearch(); });

  async function openMemory(id, into) {
    const box = into || $('#detail');
    activeId = id;
    for (const b of document.querySelectorAll('.hit')) b.classList.remove('active');
    try {
      const d = await api('/api/brain/memory/' + encodeURIComponent(id));
      box.replaceChildren();
      const h = el('h2', '', d.row.title);
      h.appendChild(tierTag({ tier: d.tier, relatedName: d.relatedName, source: d.row.source, projectRoot: d.row.project_root }));
      if (d.row.kind) h.appendChild(el('span', 'tag', d.row.kind));
      if (d.row.status !== 'active') h.appendChild(el('span', 'tag warn', d.row.status));
      box.appendChild(h);
      if (d.row.description) box.appendChild(el('p', 'desc', d.row.description));
      box.appendChild(el('div', 'path', '#' + d.row.id + ' · ' + d.row.path));
      box.appendChild(el('div', 'body', d.row.body)).style.marginTop = '12px';
      if (d.backlinks.length) {
        const bl = el('div', 'section-h', 'Linked from');
        box.appendChild(bl);
        for (const b of d.backlinks) {
          const a = el('button', 'linkbtn', b.title);
          a.type = 'button';
          a.addEventListener('click', () => openMemory(b.id, box));
          box.appendChild(a);
          box.appendChild(document.createTextNode('  '));
        }
      }
      if (d.versions.length > 1) {
        box.appendChild(el('div', 'section-h', d.versions.length + ' versions'));
        for (const v of d.versions.slice(1)) {
          const det = el('details');
          det.appendChild(el('summary', '', 'v' + v.version + ' · ' + new Date(v.at).toLocaleString()));
          if (v.description) det.appendChild(el('p', 'desc', v.description));
          det.appendChild(el('div', 'body', v.body));
          box.appendChild(det);
        }
      }
    } catch (err) {
      box.replaceChildren(el('p', 'muted', 'Could not open #' + id + ': ' + err.message));
    }
  }

  // ---- graph (a plex: parents above, children below, jumps to the sides)
  let G = null;
  let byId = new Map();
  async function loadGraph() {
    if (!G) {
      try { G = await api('/api/brain/graph'); } catch (err) { $('#focus').replaceChildren(el('p', 'muted', 'Graph failed: ' + err.message)); return; }
      byId = new Map(G.nodes.map((n) => [n.id, n]));
      const dl = $('#nodes');
      dl.replaceChildren();
      for (const n of G.nodes) {
        const o = document.createElement('option');
        o.value = n.label + '  ⟨' + n.id + '⟩';
        dl.appendChild(o);
      }
    }
    const want = decodeURIComponent((location.hash.split('/')[1] || ''));
    drawPlex(byId.has(want) ? want : 'you');
  }
  $('#jump').addEventListener('change', () => {
    const m = /⟨(.+)⟩$/.exec($('#jump').value);
    if (m && byId.has(m[1])) { location.hash = 'graph/' + encodeURIComponent(m[1]); $('#jump').value = ''; }
  });

  function drawPlex(fid) {
    const svg = $('#plex');
    svg.replaceChildren();
    const f = byId.get(fid);
    const parents = [], children = [], jumps = [];
    for (const e of G.edges) {
      if (e.type === 'child' && e.to === fid) parents.push([e.from, e]);
      else if (e.type === 'child' && e.from === fid) children.push([e.to, e]);
      else if (e.from === fid) jumps.push([e.to, e]);
      else if (e.to === fid) jumps.push([e.from, e]);
    }
    const W = 1000, CX = 500, CY = 300;
    const edges = sv('g'), nodes = sv('g');
    svg.appendChild(edges); svg.appendChild(nodes);

    function node(id, x, y, isFocus) {
      const n = byId.get(id);
      if (!n) return;
      const w = isFocus ? 210 : 128, h = isFocus ? 44 : 34;
      const g = sv('g', { class: 'node ' + n.type + (isFocus ? ' focus' : ''), tabindex: 0, transform: 'translate(' + x + ',' + y + ')' });
      g.appendChild(sv('rect', { x: -w / 2, y: -h / 2, width: w, height: h, rx: n.type === 'memory' ? 6 : 17 }));
      const t = sv('text', {});
      t.textContent = trunc(n.label, isFocus ? 28 : 17);
      g.appendChild(t);
      const tip = sv('title', {});
      tip.textContent = n.label + (n.description ? ' — ' + n.description : '');
      g.appendChild(tip);
      if (!isFocus) {
        const go = () => { location.hash = 'graph/' + encodeURIComponent(id); };
        g.addEventListener('click', go);
        g.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') go(); });
      }
      nodes.appendChild(g);
    }
    function line(x, y, e) {
      const cls = 'edge ' + (e.type === 'negative' ? 'negative' : e.status || '');
      const midY = (y + CY) / 2;
      edges.appendChild(sv('path', { class: cls, d: 'M' + CX + ',' + CY + ' C' + CX + ',' + midY + ' ' + x + ',' + midY + ' ' + x + ',' + y }));
      if (e.label && e.type !== 'child') {
        const t = sv('text', { class: 'edge-label', x: (x + CX) / 2, y: (y + CY) / 2 - 6, 'text-anchor': 'middle' });
        t.textContent = trunc(e.label, 34);
        edges.appendChild(t);
      } else if (e.label) {
        const t = sv('text', { class: 'edge-label', x: x + 4, y: y + (y < CY ? 26 : -24) });
        t.textContent = e.label;
        edges.appendChild(t);
      }
    }
    function row(list, y, max, perRow) {
      const shown = list.slice(0, max);
      shown.forEach(([id, e], i) => {
        const r = Math.floor(i / perRow), c = i % perRow;
        const inRow = Math.min(perRow, shown.length - r * perRow);
        const x = (W / (inRow + 1)) * (c + 1);
        const yy = y + r * 52;
        line(x, yy, e); node(id, x, yy, false);
      });
      if (list.length > max) {
        const t = sv('text', { class: 'more', x: CX, y: y + Math.ceil(max / perRow) * 52 });
        t.textContent = '+' + (list.length - max) + ' more — use Jump to reach them';
        svg.appendChild(t);
      }
    }
    row(parents, 70, 6, 6);
    row(children, 440, 24, 6);
    jumps.slice(0, 8).forEach(([id, e], i) => {
      const left = i % 2 === 0;
      const x = left ? 95 : 905, y = 190 + Math.floor(i / 2) * 62;
      line(x, y, e); node(id, x, y, false);
    });
    node(fid, CX, CY, true);

    // side panel
    const p = $('#focus');
    p.replaceChildren();
    p.appendChild(el('h3', '', f.label));
    if (f.description) p.appendChild(el('p', 'muted', f.description));
    p.appendChild(el('p', 'muted', parents.length + ' parent · ' + children.length + ' children · ' + jumps.length + ' jumps'));
    if (f.type === 'memory') {
      const b = el('button', 'linkbtn', 'Read this memory');
      b.type = 'button';
      const holder = el('div');
      b.addEventListener('click', () => openMemory(f.memoryId, holder));
      p.appendChild(b); p.appendChild(holder);
    }
    for (const [id, e] of parents.concat(children, jumps)) {
      if (!e.status) continue;
      const item = el('div', 'edgeitem');
      const other = byId.get(id);
      item.appendChild(el('div', '', (e.label || e.type) + ' → ' + (other ? other.label : id)));
      item.appendChild(el('span', 'tag ' + (e.status === 'approved' ? 'related' : e.status === 'negative' ? 'warn' : ''), e.status));
      if (e.status === 'pending' && e.hint) {
        item.appendChild(el('div', 'muted', 'Not in recall until you approve it:'));
        item.appendChild(el('code', '', e.hint));
      } else if (e.hint) item.appendChild(el('div', 'muted', e.hint));
      p.appendChild(item);
    }
  }

  // ---- timeline
  let timelineLoaded = false;
  async function loadTimeline() {
    if (timelineLoaded) return;
    const box = $('#timeline');
    try {
      const eps = await api('/api/brain/episodes?limit=300');
      timelineLoaded = true;
      box.replaceChildren();
      let cur = '', sec = null;
      for (const e of eps) {
        const d = day(e.at);
        if (d !== cur) { cur = d; sec = el('div', 'day'); sec.appendChild(el('h3', '', d)); box.appendChild(sec); }
        const r = el('div', 'episode');
        r.appendChild(el('span', 'when', new Date(e.at).toTimeString().slice(0, 5) + ' · ' + e.kind));
        r.appendChild(document.createTextNode(e.summary));
        if (e.projectRoot) r.appendChild(el('span', 'tag', e.projectRoot.split(/[\\\\/]/).pop()));
        sec.appendChild(r);
      }
      if (!eps.length) box.appendChild(el('p', 'muted', 'No observations yet.'));
    } catch (err) {
      box.replaceChildren(el('p', 'muted', 'Timeline failed: ' + err.message));
    }
  }

  // ---- routing
  function route() {
    const tab = location.hash.replace(/^#/, '').split('/')[0];
    showTab(tab === 'graph' || tab === 'timeline' ? tab : 'search');
  }
  window.addEventListener('hashchange', route);
  route();
  runSearch();
})();
`;
