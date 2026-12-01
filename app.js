'use strict';

const SEGMENT_SECONDS = 240;
const TRANSFER_MIN = 5;
const NAV = [
  ['#/', 'ホーム'],
  ['#/positions', '走行位置'],
  ['#/timetable', '駅時刻表'],
  ['#/board', '発車標'],
  ['#/route', '乗換案内'],
  ['#/formations', '編成'],
  ['#/equipment', '設備'],
  ['#/operations', '運用表'],
  ['#/lines', '路線'],
  ['#/links', '運行情報リンク'],
];
const EQUIPMENT = [
  ['wifi', '📶', 'Wi-Fi'],
  ['powerOutlet', '🔌', 'コンセント'],
  ['greenCar', '🟩', 'グリーン車'],
  ['reservedSeat', '🎫', '指定席'],
  ['freeSeat', '💺', '自由席'],
  ['wheelchair', '♿', '車椅子対応'],
  ['aed', '❤️', 'AED'],
  ['multiRoom', '🚪', '多目的室'],
];

const $ = (s) => document.querySelector(s);
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const pad = (n) => String(n).padStart(2, '0');

let D;
let by = {};
let timer = null;
const loadedAt = Date.now();

function index() {
  by = {
    station: Object.fromEntries(D.stations.map((s) => [s.id, s])),
    line: Object.fromEntries(D.lines.map((l) => [l.id, l])),
    type: Object.fromEntries(D.types.map((t) => [t.id, t])),
    company: Object.fromEntries(D.companies.map((c) => [c.id, c])),
    train: Object.fromEntries(D.trains.map((t) => [t.id, t])),
  };
}

const chip = (text, color) =>
  `<span class="chip" style="background:${esc(color)}">${esc(text)}</span>`;
const trainLink = (t) => `<a href="#/train/${esc(t.id)}">${esc(t.number)}</a>`;
const page = (title, body) => `<h1>${esc(title)}</h1>${body}`;

function jstNow() {
  const j = new Date(Date.now() + (new Date().getTimezoneOffset() + 540) * 60000);
  return {
    h: j.getHours(),
    m: j.getMinutes(),
    s: j.getSeconds(),
    weekend: j.getDay() === 0 || j.getDay() === 6,
  };
}

function options(items, sel) {
  return items
    .map(([v, l]) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(l)}</option>`)
    .join('');
}

/* ---------- views ---------- */
function home() {
  const tiles = NAV.slice(1)
    .map(([h, l]) => `<a class="tile" href="${h}"><b>${l.slice(0, 1)}</b>${l}</a>`)
    .join('');
  const ann = D.announcements
    .map(
      (a) =>
        `<div class="card"><b>${esc(a.title)}</b><div class="muted">${esc(a.date)}</div><p>${esc(a.body)}</p></div>`,
    )
    .join('');
  return `<div class="hero"><div>日本標準時</div><div class="clock" id="clock"></div>
    <div>日本全国の鉄道情報を、ひとつの画面で。</div></div>
    <div class="grid">${tiles}</div><h2>お知らせ</h2>${ann}`;
}

function positionsView(lineId) {
  const line = by.line[lineId] || D.lines[0];
  const sts = line.stations;
  const n = sts.length;
  const segs = line.isLoop ? n : n - 1;
  const idx = Object.fromEntries(sts.map((s, i) => [s.stationId, i]));
  const sel = `<select class="field" id="linesel" aria-label="路線">${options(
    D.lines.map((l) => [l.id, l.name]),
    line.id,
  )}</select>`;
  let rows = '';
  for (let i = 0; i < n; i++) {
    rows += `<div class="st"><div></div><div class="name">${esc(by.station[sts[i].stationId].name)}</div><div></div></div>`;
    if (i < segs)
      rows += `<div class="st seg" data-seg="${i}" style="min-height:64px"><div class="track" style="grid-column:1"></div><div class="track" style="grid-column:2"></div><div class="track" style="grid-column:3"></div></div>`;
  }
  const html = `<div class="row"><div>${sel}</div></div>
    <p class="muted">左=下り方向 / 右=上り方向(デモ用の疑似走行・約4分/区間)。列車をタップで詳細。</p>
    <div class="diagram" style="--lc:${esc(line.color)}">${rows}</div>`;
  return { html, line, idx, segs };
}

function placeTrains(ctx) {
  const { line, idx, segs } = ctx;
  document.querySelectorAll('.tr').forEach((e) => e.remove());
  const adv = (Date.now() - loadedAt) / 1000 / SEGMENT_SECONDS;
  for (const p of D.positions.filter((p) => p.lineId === line.id)) {
    const a = idx[p.from];
    const b = idx[p.to];
    if (a === undefined || b === undefined) continue;
    const down = b === (a + 1) % line.stations.length;
    const t = by.train[p.trainId];
    let pos = down ? a + p.progress : Math.min(a, b) + (1 - p.progress);
    pos = (((down ? pos + adv : pos - adv) % segs) + segs) % segs;
    const seg = Math.floor(pos);
    const frac = pos - seg;
    const cell = document.querySelector(
      `.seg[data-seg="${seg}"] .track:nth-child(${down ? 1 : 3})`,
    );
    if (!cell) continue;
    const el = document.createElement('a');
    el.className = `tr ${down ? 'down' : 'up'}`;
    el.href = `#/train/${t.id}`;
    el.style.background = by.type[t.typeId].color;
    el.style.top = `${(down ? frac : 1 - frac) * 100}%`;
    el.textContent = `${t.number} ${t.destination.split(' ')[0]}`;
    cell.appendChild(el);
  }
}

function trainView(id) {
  const t = by.train[id];
  if (!t) return page('列車が見つかりません', '');
  const ty = by.type[t.typeId];
  const eq = t.equipment
    ? `<div class="eq">${EQUIPMENT.map(([k, i, l]) => `<div class="${t.equipment[k] ? '' : 'off'}"><div style="font-size:24px">${i}</div>${l}<br>${t.equipment[k] ? '○' : '×'}</div>`).join('')}</div>`
    : '<p class="muted">設備情報なし</p>';
  const stops = t.stops
    .map(
      (s) =>
        `<tr><td>${esc(by.station[s.stationId].name)}</td><td>${esc(s.arrival || '—')}</td><td>${esc(s.departure || '—')}</td><td>${esc(s.platform || '—')}</td></tr>`,
    )
    .join('');
  return page(
    `${t.number} ${t.name || ''}`,
    `<div class="card">${chip(ty.name, ty.color)} ${esc(by.line[t.lineId].name)} 行先: <b>${esc(t.destination)}</b>
    <table><tr><th>編成番号</th><td>${esc(t.formation || '—')}</td><th>運用番号</th><td>${esc(t.operation || '—')}</td></tr>
    <tr><th>所属</th><td>${esc(t.depot || '—')}</td><th>車両形式</th><td>${esc(t.vehicleModel || '—')}</td></tr></table></div>
    <h2>設備情報</h2>${eq}<h2>停車駅一覧</h2>
    <div class="card"><table><tr><th>駅</th><th>到着</th><th>発車</th><th>のりば</th></tr>${stops}</table></div>`,
  );
}

function timetableView(q) {
  const lineId = q.get('line') || D.lines[0].id;
  const line = by.line[lineId];
  const stationId =
    q.get('station') && line.stations.some((s) => s.stationId === q.get('station'))
      ? q.get('station')
      : (
          line.stations.find((s) =>
            D.timetables.some((t) => t[0] === s.stationId && t[1] === lineId),
          ) || line.stations[0]
        ).stationId;
  const day = q.get('day') === '1' ? 1 : 0;
  const rows = D.timetables.filter((t) => t[0] === stationId && t[1] === lineId && t[3] === day);
  const hours = {};
  rows.forEach((t) => (hours[t[4]] ||= []).push(t));
  const body = Object.keys(hours)
    .map(
      (h) =>
        `<div class="tt-hour"><b>${pad(h)}</b><div>${hours[h]
          .map(
            (t) =>
              `<span><b style="color:${esc(by.type[t[2]].color)}">${pad(t[5])}</b> ${esc(t[6].split(' ')[0])}</span>`,
          )
          .join('')}</div></div>`,
    )
    .join('');
  return page(
    '駅時刻表',
    `<form class="row" data-nav="#/timetable">
      <select class="field" name="line">${options(
        D.lines.map((l) => [l.id, l.name]),
        lineId,
      )}</select>
      <select class="field" name="station">${options(
        line.stations.map((s) => [s.stationId, by.station[s.stationId].name]),
        stationId,
      )}</select>
      <select class="field" name="day">${options(
        [
          ['0', '平日'],
          ['1', '土休日'],
        ],
        String(day),
      )}</select></form>
    <div class="card">${body || '<p class="muted">データがありません</p>'}</div>`,
  );
}

function boardView(q) {
  const stationId = q.get('station') || D.stations[0].id;
  const now = jstNow();
  const day = now.weekend ? 1 : 0;
  const cur = now.h * 60 + now.m;
  const list = D.timetables
    .filter((t) => t[0] === stationId && t[3] === day && t[4] * 60 + t[5] >= cur)
    .slice(0, 8);
  const rows = list
    .map(
      (t) =>
        `<div class="r"><span>${pad(t[4])}:${pad(t[5])}</span><span>${esc(t[6])}</span><span style="color:${esc(by.type[t[2]].color === '#000000' ? '#ffb000' : '#ffd24d')}">${esc(by.type[t[2]].name)}</span><span>${esc(t[7] || '-')}</span></div>`,
    )
    .join('');
  return page(
    '駅発車標',
    `<form class="row" data-nav="#/board"><select class="field" name="station">${options(
      D.stations.map((s) => [s.id, s.name]),
      stationId,
    )}</select></form>
    <div class="led" style="margin-top:12px"><div class="muted" style="color:#a67800">${pad(now.h)}:${pad(now.m)} 現在 / ${day ? '土休日' : '平日'}ダイヤ</div>
    ${rows || '<div class="r"><span></span><span>本日の発車は終了しました</span></div>'}</div>`,
  );
}

function formationsView() {
  const rows = D.formations
    .map(
      (f) =>
        `<tr><td>${esc(f.number)}</td><td>${esc(f.model)}</td><td>${esc(f.builtYear ?? '—')}</td><td>${esc(f.depot ?? '—')}</td><td>${f.cars}</td></tr>`,
    )
    .join('');
  const max = Math.max(...D.formations.map((f) => f.cars), 1);
  const bars = D.formations
    .map(
      (f) =>
        `<div class="row" style="flex-wrap:nowrap"><span style="flex:0 0 60px">${esc(f.number)}</span><div style="flex:1;background:var(--primary);height:14px;border-radius:7px;width:${(f.cars / max) * 100}%;max-width:${(f.cars / max) * 100}%"></div><span style="flex:0 0 40px">${f.cars}両</span></div>`,
    )
    .join('');
  return page(
    '編成情報',
    `<div class="card"><table><tr><th>編成番号</th><th>形式</th><th>製造年</th><th>所属区所</th><th>両数</th></tr>${rows}</table></div><h2>車両数</h2><div class="card">${bars}</div>`,
  );
}

function equipmentView() {
  const rows = D.trains
    .map(
      (t) =>
        `<div class="card"><b>${trainLink(t)}</b> ${esc(t.destination)}<div class="eq" style="margin-top:8px">${EQUIPMENT.map(([k, i, l]) => `<div class="${t.equipment && t.equipment[k] ? '' : 'off'}">${i} ${l}</div>`).join('')}</div></div>`,
    )
    .join('');
  return page('設備情報', rows);
}

function operationsView() {
  const rows = D.operations
    .map(
      (o) =>
        `<div class="card"><b>運用 ${esc(o.code)}</b> <span class="muted">${esc(o.note || '')}</span><div class="tl">${o.trains.map((t) => `<a href="#/train/${esc(t.id)}">列車 ${esc(t.number)} <span class="muted">${esc(t.destination)}</span></a>`).join('<span class="muted">↓</span>')}</div></div>`,
    )
    .join('');
  return page('運用表', rows);
}

function linesView() {
  const rows = D.lines
    .map(
      (l) =>
        `<div class="card" style="border-left:8px solid ${esc(l.color)}"><b>${esc(l.name)}</b> <span class="muted">${esc(by.company[l.companyId]?.name || '')}${l.isLoop ? ' / 環状' : ''}</span><div class="muted">${l.stations.map((s) => esc(by.station[s.stationId].name)).join(' → ')}</div></div>`,
    )
    .join('');
  const cos = D.companies
    .map(
      (c) =>
        `<span class="chip" style="background:${esc(c.color)};margin:2px">${esc(c.name)}</span>`,
    )
    .join('');
  return page('路線一覧', rows + `<h2>対応鉄道会社</h2><div>${cos}</div>`);
}

function linksView() {
  const rows = D.links
    .map(
      (l) =>
        `<tr><td>${esc(by.company[l.companyId]?.name || '')}</td><td><a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.title)}</a></td><td class="muted">${esc(l.category)}</td></tr>`,
    )
    .join('');
  return page(
    '運行情報リンク',
    `<p class="muted">遅延情報は取得しません。各社公式サイトをご確認ください。</p><div class="card"><table>${rows}</table></div>`,
  );
}

/* Dijkstra: node = station|line */
function routeSearch(from, to) {
  const adj = new Map();
  const add = (a, b, w, line) => {
    if (!adj.has(a)) adj.set(a, []);
    adj.get(a).push({ node: b, w, line });
  };
  const byStation = new Map();
  for (const l of D.lines) {
    const s = l.stations;
    s.forEach((x, i) => {
      const k = `${x.stationId}|${l.id}`;
      (byStation.get(x.stationId) || byStation.set(x.stationId, []).get(x.stationId)).push(k);
      const nxt = s[i + 1] || (l.isLoop ? s[0] : null);
      if (nxt) {
        const w = x.minutesToNext || 3;
        add(k, `${nxt.stationId}|${l.id}`, w, l.id);
        add(`${nxt.stationId}|${l.id}`, k, w, l.id);
      }
    });
  }
  for (const ks of byStation.values())
    for (const a of ks) for (const b of ks) if (a !== b) add(a, b, TRANSFER_MIN, null);
  const dist = new Map();
  const prev = new Map();
  const pq = [];
  for (const k of byStation.get(from) || []) {
    dist.set(k, 0);
    pq.push([0, k]);
  }
  while (pq.length) {
    pq.sort((x, y) => x[0] - y[0]);
    const [d, u] = pq.shift();
    if (d > (dist.get(u) ?? Infinity)) continue;
    for (const e of adj.get(u) || []) {
      const nd = d + e.w;
      if (nd < (dist.get(e.node) ?? Infinity)) {
        dist.set(e.node, nd);
        prev.set(e.node, [u, e]);
        pq.push([nd, e.node]);
      }
    }
  }
  let best = null;
  for (const k of byStation.get(to) || [])
    if (dist.has(k) && (!best || dist.get(k) < dist.get(best))) best = k;
  if (!best) return null;
  const path = [best];
  const edges = [];
  while (prev.has(path[0])) {
    const [u, e] = prev.get(path[0]);
    path.unshift(u);
    edges.unshift(e);
  }
  const legs = [];
  path.forEach((k, i) => {
    const sid = k.split('|')[0];
    const e = edges[i - 1];
    if (!e) return legs.push({ line: null, stations: [sid] });
    if (e.line === null) return;
    const last = legs[legs.length - 1];
    if (last && last.line === e.line) last.stations.push(sid);
    else
      legs.push({
        line: e.line,
        stations: [last ? last.stations[last.stations.length - 1] : sid, sid],
      });
  });
  const real = legs.filter((l) => l.line);
  return { minutes: dist.get(best), transfers: Math.max(real.length - 1, 0), legs: real };
}

function routeView(q) {
  const opts = D.stations.map((s) => [s.id, s.name]);
  const from = q.get('from') || D.stations[0].id;
  const to = q.get('to') || D.stations[1].id;
  let res = '';
  if (q.get('from')) {
    const r = from === to ? null : routeSearch(from, to);
    res = r
      ? `<div class="card"><b style="font-size:20px">${r.minutes}分</b> / 乗換 ${r.transfers}回
        ${r.legs.map((l) => `<div style="border-left:6px solid ${esc(by.line[l.line].color)};padding-left:10px;margin:10px 0"><b>${esc(by.line[l.line].name)}</b><div class="muted">${l.stations.map((s) => esc(by.station[s].name)).join(' → ')}</div></div>`).join('')}</div>`
      : '<div class="card">経路が見つかりません</div>';
  }
  return page(
    '乗換案内',
    `<form class="row" data-nav="#/route"><select class="field" name="from">${options(opts, from)}</select><select class="field" name="to">${options(opts, to)}</select><input type="hidden" name="go" value="1"><button class="go">検索</button></form>${res}`,
  );
}

function searchView(q) {
  const kw = (q.get('q') || '').trim().toLowerCase();
  const m = (s) =>
    kw &&
    String(s || '')
      .toLowerCase()
      .includes(kw);
  const out = [
    ...D.lines
      .filter((l) => m(l.name))
      .map(
        (l) =>
          `<div class="card"><a href="#/positions?line=${esc(l.id)}">路線: ${esc(l.name)}</a></div>`,
      ),
    ...D.stations
      .filter((s) => m(s.name) || m(s.nameKana))
      .map(
        (s) =>
          `<div class="card"><a href="#/board?station=${esc(s.id)}">駅: ${esc(s.name)}</a></div>`,
      ),
    ...D.trains
      .filter((t) => m(t.number) || m(t.name) || m(t.destination))
      .map((t) => `<div class="card">列車: ${trainLink(t)} ${esc(t.destination)}</div>`),
    ...D.formations
      .filter((f) => m(f.number) || m(f.model))
      .map((f) => `<div class="card">編成: ${esc(f.number)} ${esc(f.model)}</div>`),
  ];
  return page(`「${q.get('q') || ''}」の検索結果`, out.join('') || '<p class="muted">該当なし</p>');
}

/* ---------- router ---------- */
function render() {
  clearInterval(timer);
  const [path, qs] = (location.hash.slice(1) || '/').split('?');
  const q = new URLSearchParams(qs || '');
  const parts = path.split('/').filter(Boolean);
  const app = $('#app');
  document
    .querySelectorAll('#nav a')
    .forEach((a) => a.classList.toggle('on', a.getAttribute('href') === `#/${parts[0] || ''}`));
  switch (parts[0]) {
    case 'positions': {
      const ctx = positionsView(q.get('line'));
      app.innerHTML = page('列車走行位置', ctx.html);
      placeTrains(ctx);
      timer = setInterval(() => placeTrains(ctx), 3000);
      $('#linesel').onchange = (e) => (location.hash = `#/positions?line=${e.target.value}`);
      break;
    }
    case 'train':
      app.innerHTML = trainView(parts[1]);
      break;
    case 'timetable':
      app.innerHTML = timetableView(q);
      break;
    case 'board':
      app.innerHTML = boardView(q);
      break;
    case 'formations':
      app.innerHTML = formationsView();
      break;
    case 'equipment':
      app.innerHTML = equipmentView();
      break;
    case 'operations':
      app.innerHTML = operationsView();
      break;
    case 'lines':
      app.innerHTML = linesView();
      break;
    case 'route':
      app.innerHTML = routeView(q);
      break;
    case 'links':
      app.innerHTML = linksView();
      break;
    case 'search':
      app.innerHTML = searchView(q);
      break;
    default:
      app.innerHTML = home();
      const tick = () => {
        const n = jstNow();
        const c = $('#clock');
        if (c) c.textContent = `${pad(n.h)}:${pad(n.m)}:${pad(n.s)}`;
      };
      tick();
      timer = setInterval(tick, 1000);
  }
  if (parts[0] === 'board')
    timer = setInterval(() => location.hash.startsWith('#/board') && render(), 30000);
  app.querySelectorAll('form[data-nav] select').forEach((s) =>
    s.addEventListener('change', () => {
      const f = s.form;
      const params = new URLSearchParams(new FormData(f));
      if (s.name === 'line') params.delete('station');
      location.hash = `${f.dataset.nav}?${params}`;
    }),
  );
  app.querySelectorAll('form[data-nav]').forEach((f) =>
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      location.hash = `${f.dataset.nav}?${new URLSearchParams(new FormData(f))}`;
    }),
  );
  window.scrollTo(0, 0);
}

async function main() {
  $('#nav').innerHTML = NAV.map(([h, l]) => `<a href="${h}">${l}</a>`).join('');
  if (
    localStorage.getItem('theme') === 'dark' ||
    (!localStorage.getItem('theme') && matchMedia('(prefers-color-scheme: dark)').matches)
  )
    document.documentElement.classList.add('dark');
  $('#theme').onclick = () => {
    const d = document.documentElement.classList.toggle('dark');
    localStorage.setItem('theme', d ? 'dark' : 'light');
  };
  $('#search').onsubmit = (e) => {
    e.preventDefault();
    location.hash = `#/search?q=${encodeURIComponent($('#q').value)}`;
  };
  try {
    D = await (await fetch('data.json')).json();
  } catch {
    $('#app').textContent = 'データの読み込みに失敗しました。';
    return;
  }
  index();
  window.addEventListener('hashchange', render);
  render();
}

main();
