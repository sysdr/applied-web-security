(() => {
  'use strict';

  const POLL_MS = 1000;
  const STATUS_COLORS = { '2xx': '#4ade80', '3xx': '#38bdf8', '4xx': '#facc15', '5xx': '#f87171' };
  const ERROR_PALETTE = ['#facc15', '#fb923c', '#f87171', '#a78bfa', '#38bdf8'];
  const $ = (id) => document.getElementById(id);
  let demoEnabled = false;

  function setValue(id, text) {
    const el = $(id);
    if (el.textContent === String(text)) return;
    el.textContent = text;
    el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 150);
  }

  function formatUptime(sec) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return h ? `${h}h ${m}m` : m ? `${m}m ${s}s` : `${s}s`;
  }

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function renderBars(listId, counts, colorFor) {
    const list = $(listId);
    const entries = Object.entries(counts);
    const total = entries.reduce((sum, [, n]) => sum + n, 0);
    list.replaceChildren();
    if (!entries.length) {
      list.append(el('li', 'no data yet', 'empty'));
      return;
    }
    entries.forEach(([label, count], i) => {
      const li = el('li');
      const bar = el('div', undefined, 'bar');
      const fill = el('span');
      fill.style.width = `${total ? (count / total) * 100 : 0}%`;
      fill.style.background = colorFor(label, i);
      bar.append(fill);
      li.append(el('strong', label), bar, el('span', String(count)));
      list.append(li);
    });
  }

  function renderPairs(listId, rows) {
    const list = $(listId);
    list.replaceChildren();
    if (!rows.length) {
      list.append(el('li', 'no data yet', 'empty'));
      return;
    }
    for (const [label, value, className] of rows) {
      const li = el('li');
      li.append(el('span', label), el('span', value, className));
      list.append(li);
    }
  }

  function renderRecent(recent) {
    const body = $('recent');
    body.replaceChildren();
    for (const r of recent) {
      const tr = el('tr');
      tr.append(
        el('td', new Date(r.time).toLocaleTimeString()),
        el('td', r.source),
        el('td', r.method),
        el('td', r.path, 'path'),
        el('td', String(r.status), r.status < 400 ? 'ok' : 'bad'),
        el('td', `${r.latencyMs} ms`),
      );
      body.append(tr);
    }
  }

  function renderTimeline(points) {
    const canvas = $('timeline');
    const ctx = canvas.getContext('2d');
    const { width, height } = canvas;
    const max = Math.max(1, ...points);
    const step = width / (points.length - 1);
    ctx.clearRect(0, 0, width, height);

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const y = (height / 4) * i;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
    }

    ctx.beginPath();
    points.forEach((p, i) => {
      const x = i * step;
      const y = height - (p / max) * (height - 10) - 2;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    });
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.lineTo(width, height); ctx.lineTo(0, height); ctx.closePath();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.15)';
    ctx.fill();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '12px system-ui';
    ctx.fillText(`peak ${max}/s`, 6, 14);
  }

  function renderDemo(demo) {
    demoEnabled = demo.enabled;
    const button = $('demo-toggle');
    button.textContent = demo.enabled ? 'Stop demo traffic' : 'Start demo traffic';
    button.classList.toggle('active', demo.enabled);
    button.disabled = !demo.available;
    const mode = $('mode');
    mode.textContent = demo.enabled ? 'mode: real-time + demo' : 'mode: real-time';
    mode.classList.toggle('demo', demo.enabled);
  }

  function render(m) {
    const e = m.errors;
    setValue('totalRequests', m.totalRequests.toLocaleString());
    $('split').textContent = `live ${m.liveRequests} / demo ${m.demoRequests}`;
    setValue('requestsPerSecond', m.requestsPerSecond);
    setValue('avgLatencyMs', `${m.avgLatencyMs} ms`);
    $('p95').textContent = `p95 ${m.p95LatencyMs} ms`;
    setValue('errorsHandled', e.handled.toLocaleString());
    $('errorSplit').textContent = `operational ${e.operational} / masked ${e.masked}`;
    setValue('maskedErrors', e.masked.toLocaleString());
    $('leaks').textContent = `leaks: ${e.leaks}`;
    setValue('securityHeaderCoverage', `${m.securityHeaderCoverage}%`);
    $('powered').textContent = `x-powered-by leaks: ${m.poweredByLeaks}`;
    setValue('blockedRequests', m.blockedRequests.toLocaleString());
    setValue('tasks', m.tasks);
    $('demoSent').textContent = `demo sent ${m.demo.sent}`;
    setValue('uptime', formatUptime(m.uptimeSec));
    $('updated').textContent = `updated ${new Date(m.generatedAt).toLocaleTimeString()}`;
    setValue('heap', `${m.memory.heapUsedMb} MB`);
    $('rss').textContent = `rss ${m.memory.rssMb} MB`;
    renderBars('errorStatuses', e.statuses, (_, i) => ERROR_PALETTE[i % ERROR_PALETTE.length]);
    renderPairs('outcomes', [
      ['operational', String(e.operational), 'ok'],
      ['programmer / masked', String(e.masked), 'bad'],
      ['leaks', String(e.leaks), e.leaks === 0 ? 'ok' : 'bad'],
    ]);
    renderBars('status', m.statusCodes, (code) => STATUS_COLORS[code]);
    renderPairs('headers', m.headers.map((h) => [h.name, `${h.coverage}%`, h.coverage === 100 ? 'ok' : 'bad']));
    renderRecent(m.recent);
    renderTimeline(m.timeline);
    renderDemo(m.demo);
  }

  function setConnection(online) {
    const conn = $('conn');
    conn.textContent = online ? 'live' : 'offline';
    conn.className = `badge ${online ? 'online' : 'offline'}`;
  }

  async function poll() {
    try {
      const res = await fetch('/api/metrics', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      render(await res.json());
      setConnection(true);
    } catch {
      setConnection(false);
    } finally {
      setTimeout(poll, POLL_MS);
    }
  }

  $('demo-toggle').addEventListener('click', async () => {
    try {
      const res = await fetch('/api/demo', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ enabled: !demoEnabled }),
      });
      if (res.ok) renderDemo(await res.json());
    } catch {
      setConnection(false);
    }
  });

  poll();
})();
