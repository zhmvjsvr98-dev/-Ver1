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
  ['#/seats', '席番表'],
  ['#/operations', '運用表'],
  ['#/lines', '路線'],
  ['#/links', '運行情報リンク'],
  ['#/admin', '管理'],
];
const eqDefs = () => TT.eqList(D).map((e) => [e.key, e.icon, e.label]);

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

/* 管理画面での編集内容は IndexedDB に保存する (このブラウザ内のみ) */
const DB = {
  open: () =>
    new Promise((res, rej) => {
      const r = indexedDB.open('ttjp', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }),
  async get(k) {
    const db = await this.open();
    return new Promise((res) => {
      const r = db.transaction('kv').objectStore('kv').get(k);
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(undefined);
    });
  },
  async set(k, v) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(v, k);
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
    });
  },
  async del(k) {
    const db = await this.open();
    return new Promise((res) => {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').delete(k);
      tx.oncomplete = res;
    });
  },
};
async function commit() {
  TT.normalize(D);
  D.edited = true;
  index();
  await DB.set('data', D);
}
const TABS = [
  ['#/', 'ホーム', '🏠'],
  ['#/positions', '走行位置', '🚆'],
  ['#/board', '発車標', '🕒'],
  ['#/route', '乗換', '🔀'],
  ['#/lines', '路線', '🗺️'],
];

const store = {
  get: (k, d) => {
    try {
      return JSON.parse(localStorage.getItem(k)) ?? d;
    } catch {
      return d;
    }
  },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};
const favs = () => store.get('ttjp-fav', []);
const isFav = (key) => favs().includes(key);
const favBtn = (type, id) =>
  `<button class="fav${isFav(`${type}:${id}`) ? ' on' : ''}" data-fav="${type}:${esc(id)}" aria-pressed="${isFav(`${type}:${id}`)}">${isFav(`${type}:${id}`) ? '★ お気に入り' : '☆ お気に入り'}</button>`;
function pushRecent(id) {
  store.set(
    'ttjp-recent',
    [id, ...store.get('ttjp-recent', []).filter((x) => x !== id)].slice(0, 5),
  );
}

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
function homeLists() {
  const f = favs();
  const item = (key) => {
    const [type, id] = key.split(':');
    if (type === 'train' && by.train[id])
      return `<div class="card">🚆 ${trainLink(by.train[id])} ${esc(by.train[id].destination)}</div>`;
    if (type === 'station' && by.station[id])
      return `<div class="card">📍 <a href="#/board?station=${esc(id)}">${esc(by.station[id].name)}</a> <span class="muted">発車標</span></div>`;
    if (type === 'line' && by.line[id])
      return `<div class="card" style="border-left:8px solid ${esc(by.line[id].color)}">🛤️ <a href="#/positions?line=${esc(id)}">${esc(by.line[id].name)}</a></div>`;
    return '';
  };
  const recent = store.get('ttjp-recent', []).filter((id) => by.train[id]);
  return (
    `<h2>お気に入り</h2>` +
    (f.map(item).join('') ||
      '<p class="muted">★を押すと、ここに表示されます(路線・駅・列車)。</p>') +
    (recent.length
      ? `<h2>最近見た列車</h2>${recent.map((id) => item(`train:${id}`)).join('')}`
      : '')
  );
}

const HOME_TILES = [
  ['#/positions', '🚆', '走行位置', '路線上の列車をリアルタイム風に表示', '#1d4ed8', '#38bdf8', 1],
  ['#/route', '🔀', '乗換案内', '時刻つきで最短ルートを検索', '#0f766e', '#2dd4bf', 1],
  ['#/board', '🕒', '駅発車標', '会社ごとの電光掲示板', '#b45309', '#fbbf24'],
  ['#/timetable', '📅', '駅時刻表', '時間別の発車一覧', '#6d28d9', '#a78bfa'],
  ['#/lines', '🗺️', '路線一覧', '対応路線と駅', '#be123c', '#fb7185'],
  ['#/formations', '🚃', '編成情報', '形式・製造年・所属', '#334155', '#94a3b8'],
  ['#/equipment', '🔌', '設備情報', 'Wi-Fi・コンセントほか', '#047857', '#34d399'],
  ['#/seats', '💺', '席番表', '号車ごとの座席配置を表で確認', '#7c3aed', '#f0abfc'],
  ['#/operations', '🔁', '運用表', '列車の運用をタイムラインで', '#9a3412', '#fb923c'],
  ['#/links', '🔗', '運行情報リンク', '各社公式サイトへ', '#0e7490', '#22d3ee'],
];

function home() {
  const tiles = HOME_TILES.map(
    ([h, ic, t, d, c1, c2, big]) =>
      `<a class="tile${big ? ' big' : ''}" href="${h}" style="--c1:${c1};--c2:${c2}"><span class="ti-ico">${ic}</span><span class="ti-txt"><b>${t}</b><small>${d}</small></span><span class="ti-go" aria-hidden="true">›</span></a>`,
  ).join('');
  const ann = D.announcements
    .map(
      (a) =>
        `<div class="card"><b>${esc(a.title)}</b><div class="muted">${esc(a.date)}</div><p>${esc(a.body)}</p></div>`,
    )
    .join('');
  return `<div class="hero"><div>日本標準時</div><div class="clock" id="clock"></div>
    <div>日本全国の鉄道情報を、ひとつの画面で。</div></div>
    <div class="grid">${tiles}</div>${homeLists()}<h2>お知らせ</h2>${ann}`;
}

let posFilter = 'all';
let curCtx = null;
const dirNames = (line) => (line.isLoop ? ['外回り', '内回り'] : ['下り', '上り']);

function positionsView(lineId) {
  const line = by.line[lineId] || D.lines[0];
  const sts = line.stations;
  const n = sts.length;
  const segs = line.isLoop ? n : n - 1;
  const idx = Object.fromEntries(sts.map((s, i) => [s.stationId, i]));
  const [dn, up] = dirNames(line);
  const co = by.company[line.companyId];
  const sel = `<select class="field" id="linesel" aria-label="路線">${options(
    D.lines.map((l) => [l.id, l.name]),
    line.id,
  )}</select>`;
  let rows = '';
  for (let i = 0; i < n; i++) {
    const name = by.station[sts[i].stationId].name;
    const others = D.lines.filter(
      (l) => l.id !== line.id && l.stations.some((s) => by.station[s.stationId].name === name),
    );
    rows += `<div class="pm-st"><div class="pm-name">${esc(name)}</div><div class="pm-rail"><i class="pm-dot"></i></div><div class="pm-tr">${others.map((l) => `<a class="pm-chip" style="background:${esc(l.color)}" href="#/positions?line=${esc(l.id)}">${esc(l.name)}</a>`).join('')}</div></div>`;
    if (i < segs)
      rows += `<div class="pm-seg seg" data-seg="${i}"><div class="track"></div><div class="pm-rail"></div><div class="track"></div></div>`;
  }
  const html = `<div class="pm-banner" style="--lc:${esc(line.color)}"><span class="pm-mark">${esc(line.name.slice(0, 1))}</span>
      <div><b>${esc(line.name)}</b><small>${esc(co?.name || '')} / ${n}駅${line.isLoop ? ' / 環状' : ''}</small></div>
      <div class="pm-fav">${favBtn('line', line.id)}</div></div>
    <div class="row">${sel}</div>
    <div class="pm-bar"><div class="pm-seg-btns" role="group" aria-label="方向">
      <button data-pmf="all" class="${posFilter === 'all' ? 'on' : ''}">全て</button>
      <button data-pmf="down" class="${posFilter === 'down' ? 'on' : ''}">▼ ${dn}</button>
      <button data-pmf="up" class="${posFilter === 'up' ? 'on' : ''}">▲ ${up}</button></div>
      <div class="pm-upd"><span id="pmcount"></span><span id="pmtime"></span></div></div>
    <div class="pm-wrap" style="--lc:${esc(line.color)}">
      <div class="pm-head"><span>▼ ${dn}</span><span></span><span>▲ ${up}</span></div>
      <div class="diagram">${rows}</div></div>
    <p class="muted">位置は時刻表をもとにした擬似表示です。列車をタップすると詳細が開きます。</p>`;
  return { html, line, idx, segs };
}

function placeTrains(ctx) {
  curCtx = ctx;
  const { line, idx, segs } = ctx;
  document.querySelectorAll('.tr').forEach((e) => e.remove());
  const adv = (Date.now() - loadedAt) / 1000 / SEGMENT_SECONDS;
  let shown = 0;
  for (const p of D.positions.filter((p) => p.lineId === line.id)) {
    const a = idx[p.from];
    const b = idx[p.to];
    if (a === undefined || b === undefined) continue;
    const down = b === (a + 1) % line.stations.length;
    if (posFilter !== 'all' && (posFilter === 'down') !== down) continue;
    const t = by.train[p.trainId];
    let pos = down ? a + p.progress : Math.min(a, b) + (1 - p.progress);
    pos = (((down ? pos + adv : pos - adv) % segs) + segs) % segs;
    const seg = Math.floor(pos);
    const frac = pos - seg;
    const cell = document.querySelector(
      `.seg[data-seg="${seg}"] .track:nth-child(${down ? 1 : 3})`,
    );
    if (!cell) continue;
    const next = line.stations[(down ? seg + 1 : seg) % line.stations.length];
    const el = document.createElement('button');
    el.className = `tr pulse ${down ? 'down' : 'up'}`;
    el.dataset.train = t.id;
    el.dataset.next = by.station[next.stationId].name;
    el.dataset.dir = dirNames(line)[down ? 0 : 1];
    el.style.setProperty('--tc', by.type[t.typeId].color);
    el.style.top = `${(down ? frac : 1 - frac) * 100}%`;
    el.innerHTML = `<i>${down ? '▼' : '▲'}</i><b>${esc(by.type[t.typeId].name)}</b> ${esc(t.destination.split(' ')[0])}`;
    cell.appendChild(el);
    shown++;
  }
  const c = $('#pmcount');
  if (c) c.textContent = `走行中 ${shown}本`;
  const tm = $('#pmtime');
  if (tm) {
    const n = jstNow();
    tm.textContent = `${pad(n.h)}:${pad(n.m)} 更新`;
  }
}

function openSheet(btn) {
  const t = by.train[btn.dataset.train];
  if (!t) return;
  const ty = by.type[t.typeId];
  let sh = $('#sheet');
  if (!sh) {
    sh = document.createElement('div');
    sh.id = 'sheet';
    sh.setAttribute('role', 'dialog');
    sh.setAttribute('aria-modal', 'true');
    document.body.appendChild(sh);
  }
  sh.innerHTML = `<div class="sh-back" data-close></div><div class="sh-card">
    <div class="sh-grip"></div>
    <div class="sh-top">${chip(ty.name, ty.color)} <b>${esc(t.number)}</b> ${esc(t.name || '')}<button class="sh-x" data-close aria-label="閉じる">✕</button></div>
    <div class="sh-dest">${esc(t.destination)} <small>行き</small></div>
    <div class="sh-grid"><div><small>進行方向</small><b>${esc(btn.dataset.dir)}</b></div>
      <div><small>次の駅</small><b>${esc(btn.dataset.next)}</b></div>
      <div><small>編成</small><b>${esc(t.formation || '—')}</b></div></div>
    <a class="go sh-link" href="#/train/${esc(t.id)}">列車の詳細・席番表を見る</a></div>`;
  sh.hidden = false;
}
const closeSheet = () => {
  const sh = $('#sheet');
  if (sh) sh.hidden = true;
};

function seatView(t) {
  if (!t.seats || !t.seats.length)
    return '<div class="card"><p class="muted">この列車の席番表は登録されていません (座席指定のない列車など)。</p></div>';
  const kinds = [...new Set(t.seats.map((s) => s.kind))];
  const kc = (k) => (k.includes('グリーン') ? 'g' : k.includes('指定') ? 'r' : 'f');
  const legend = kinds.map((k) => `<span class="sk ${kc(k)}">${esc(k)}</span>`).join('');
  const cars = t.seats
    .map((s, i) => {
      const groups = s.layout.split('|');
      const letters = groups.join('');
      const head = groups
        .map((g) => [...g].map((c) => `<th>${esc(c)}</th>`).join(''))
        .join('<th class="aisle"></th>');
      const body = Array.from({ length: s.rows }, (_, r) => {
        const cells = groups
          .map((g) => [...g].map((c) => `<td>${r + 1}${esc(c)}</td>`).join(''))
          .join('<td class="aisle"></td>');
        return `<tr><th>${r + 1}</th>${cells}</tr>`;
      }).join('');
      return `<details class="seatcar"${i === 0 ? ' open' : ''}><summary><b>${esc(s.car)}号車</b> <span class="sk ${kc(s.kind)}">${esc(s.kind)}</span> <span class="muted">${s.rows * letters.length}席</span></summary>
        <div class="seatwrap"><table class="seat ${kc(s.kind)}"><thead><tr><th>列</th>${head}</tr></thead><tbody>${body}</tbody></table></div></details>`;
    })
    .join('');
  return `<div class="card"><div class="row">${legend}</div><p class="muted">座席番号は「列+記号」(例: 3A) です。通路をはさんで記号が分かれます。</p>${cars}</div>`;
}

function trainView(id) {
  const t = by.train[id];
  if (!t) return page('列車が見つかりません', '');
  pushRecent(id);
  const ty = by.type[t.typeId];
  const eq = t.equipment
    ? `<div class="eq">${eqDefs()
        .map(
          ([k, i, l]) =>
            `<div class="${t.equipment[k] ? '' : 'off'}"><div style="font-size:24px">${i}</div>${l}<br>${t.equipment[k] ? '○' : '×'}</div>`,
        )
        .join('')}</div>`
    : '<p class="muted">設備情報なし</p>';
  const stops = t.stops
    .map(
      (s) =>
        `<tr><td>${esc(by.station[s.stationId].name)}</td><td>${esc(s.arrival || '—')}</td><td>${esc(s.departure || '—')}</td><td>${esc(s.platform || '—')}</td></tr>`,
    )
    .join('');
  return page(
    `${t.number} ${t.name || ''}`,
    `<div class="card">${favBtn('train', t.id)} ${chip(ty.name, ty.color)} ${esc(by.line[t.lineId].name)} 行先: <b>${esc(t.destination)}</b>
    <table><tr><th>編成番号</th><td>${esc(t.formation || '—')}</td><th>運用番号</th><td>${esc(t.operation || '—')}</td></tr>
    <tr><th>所属</th><td>${esc(t.depot || '—')}</td><th>車両形式</th><td>${esc(t.vehicleModel || '—')}</td></tr></table></div>
    <h2>設備情報</h2>${eq}<h2>席番表</h2>${seatView(t)}<h2>停車駅一覧</h2>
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
  const rows = D.timetables.filter(
    (t) => t[0] === stationId && t[1] === lineId && (t[3] === day || t[3] === 2),
  );
  const hours = {};
  rows.sort((x, y) => x[5] - y[5]).forEach((t) => (hours[t[4]] ||= []).push(t));
  const body = Object.keys(hours)
    .map(
      (h) =>
        `<div class="tt-hour${Number(h) === jstNow().h && day === (jstNow().weekend ? 1 : 0) ? ' now' : ''}"><b>${pad(h)}</b><div>${hours[
          h
        ]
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

const BOARD_SKINS = {
  JR東日本: { bg: '#050806', fg: '#f4f4f4', head: '#00a651', font: 'sans' },
  JR東海: { bg: '#0a0603', fg: '#ff9a1f', head: '#ff7a00', font: 'mono' },
  JR西日本: { bg: '#00102a', fg: '#9bd4ff', head: '#0072bc', font: 'sans' },
  東京メトロ: { bg: '#0a1220', fg: '#ffffff', head: '#00a7db', font: 'sans' },
  東急: { bg: '#14060b', fg: '#ffd7e0', head: '#da0442', font: 'sans' },
  小田急: { bg: '#00122a', fg: '#cfe8ff', head: '#0075c2', font: 'sans' },
  京王: { bg: '#080f2a', fg: '#ffd0e8', head: '#dd0077', font: 'sans' },
};

function boardSkin(company, line) {
  const base = BOARD_SKINS[company?.name] || {
    bg: '#05070a',
    fg: '#ffb000',
    head: company?.color || line.color,
    font: 'mono',
  };
  return base;
}

function boardView(q) {
  const stationId = q.get('station') || (stationByName('東京') || D.stations[0]).id;
  const now = jstNow();
  const day = now.weekend ? 1 : 0;
  const cur = now.h * 60 + now.m;
  const list = D.timetables
    .filter((t) => t[0] === stationId && (t[3] === day || t[3] === 2) && t[4] * 60 + t[5] >= cur)
    .sort((x, y) => x[4] * 60 + x[5] - (y[4] * 60 + y[5]));
  const groups = new Map();
  list.forEach((t) => {
    const line = by.line[t[1]];
    if (!line) return;
    const key = line.companyId;
    if (!groups.has(key)) groups.set(key, []);
    if (groups.get(key).length < 6) groups.get(key).push(t);
  });
  const panels = [...groups.entries()]
    .map(([cid, rows]) => {
      const co = by.company[cid];
      const sk = boardSkin(co, by.line[rows[0][1]]);
      const body = rows
        .map((t) => {
          const line = by.line[t[1]];
          const type = by.type[t[2]];
          const shin = line.name.includes('新幹線');
          return `<div class="r ${shin ? 'shin' : ''}"><span class="tm">${pad(t[4])}:${pad(t[5])}</span><span class="ln" style="background:${esc(line.color)}" title="${esc(line.name)}">${esc(line.name.slice(0, 1))}</span><span class="ds">${esc(t[6])}<small>${esc(line.name)}</small></span><span class="ty" style="color:${esc(typeColorOnDark(type.color))}">${esc(type.name)}</span><span class="pf">${esc(t[7] || '-')}</span></div>`;
        })
        .join('');
      return `<div class="led ${sk.font}" style="--bg:${sk.bg};--fg:${sk.fg};--hd:${esc(sk.head)}"><div class="hd"><b>${esc(co?.name || '')}</b><span>${pad(now.h)}:${pad(now.m)} 現在 / ${day ? '土休日' : '平日'}ダイヤ</span><span class="pfh">のりば</span></div>${body}</div>`;
    })
    .join('');
  return page(
    '駅発車標',
    `<form class="row" data-nav="#/board"><select class="field" name="station">${options(
      D.stations.filter((s) => D.timetables.some((t) => t[0] === s.id)).map((s) => [s.id, s.name]),
      stationId,
    )}</select></form>
    <div style="margin:10px 0">${favBtn('station', stationId)}</div>
    ${panels || '<div class="led"><div class="hd"><b>本日の発車は終了しました</b></div></div>'}`,
  );
}

function typeColorOnDark(c) {
  const n = parseInt(String(c).slice(1), 16);
  const lum = ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255;
  return lum < 0.35 ? '#ffd24d' : c;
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
        `<div class="card"><b>${trainLink(t)}</b> ${esc(t.destination)}<div class="eq" style="margin-top:8px">${eqDefs()
          .map(
            ([k, i, l]) =>
              `<div class="${t.equipment && t.equipment[k] ? '' : 'off'}">${i} ${l}</div>`,
          )
          .join('')}</div></div>`,
    )
    .join('');
  return page('設備情報', rows);
}

function seatsView() {
  const rows = D.trains
    .map(
      (t) =>
        `<details class="card"><summary><b>${esc(t.name || t.number)}</b> ${esc(t.number)} ${esc(t.destination)}行 <span class="muted">${t.seats && t.seats.length ? t.seats.length + '両' : '席番表なし'}</span></summary>${seatView(t)}<p>${trainLink(t)}</p></details>`,
    )
    .join('');
  return page('席番表', rows);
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

const hm = (m) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
const stationByName = (n) => D.stations.find((s) => s.name === n.trim());

function routeView(q) {
  const now = jstNow();
  const from = q.get('from') || '';
  const to = q.get('to') || '';
  const transfer = Number(q.get('tr')) || 5;
  const time = q.get('time') || `${pad(now.h)}:${pad(now.m)}`;
  const names = [...new Set(D.stations.map((s) => s.name))];
  let res = '';
  if (from || to) {
    const a = stationByName(from);
    const b = stationByName(to);
    const suggest = (n) =>
      names
        .filter((x) => n && x.includes(n.trim()))
        .slice(0, 5)
        .join('、');
    if (!a || !b) {
      res = `<div class="card">${!a ? `出発駅「${esc(from)}」が見つかりません。${suggest(from) ? `候補: ${esc(suggest(from))}` : ''}<br>` : ''}${!b ? `到着駅「${esc(to)}」が見つかりません。${suggest(to) ? `候補: ${esc(suggest(to))}` : ''}` : ''}</div>`;
    } else if (a.id === b.id) {
      res = '<div class="card">出発駅と到着駅が同じです。</div>';
    } else {
      const start = TT.toMin(TT.normTime(time)) ?? now.h * 60 + now.m;
      const list = TT.routeSearch(D, a.id, b.id, { transfer });
      res = list.length
        ? list.map((r, i) => routeCard(r, start, transfer, i === 0)).join('')
        : '<div class="card">経路が見つかりません。路線データ(管理画面)で駅が接続されているか確認してください。</div>';
    }
  }
  const tOpts = options(
    [3, 5, 8, 10].map((n) => [String(n), `${n}分`]),
    String(transfer),
  );
  return page(
    '乗換案内',
    `<form class="card" data-nav="#/route" id="routeform">
      <div class="row">
        <input class="field" name="from" list="stlist" placeholder="出発駅" value="${esc(from)}" autocomplete="off" required />
        <button type="button" class="icon" id="swap" aria-label="出発と到着を入れ替え">⇄</button>
        <input class="field" name="to" list="stlist" placeholder="到着駅" value="${esc(to)}" autocomplete="off" required />
      </div>
      <div class="row" style="margin-top:8px">
        <label class="muted">出発時刻<input class="field" type="time" name="time" value="${esc(time)}" /></label>
        <label class="muted">乗換時間<select class="field" name="tr">${tOpts}</select></label>
        <button class="go">検索</button>
      </div>
      <datalist id="stlist">${names.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
    </form>${res}`,
  );
}

function routeCard(r, start, transfer, best) {
  let t = start;
  const rows = [];
  r.legs.forEach((l, i) => {
    const line = by.line[l.lineId];
    const co = by.company[line.companyId];
    const dep = t;
    t += l.minutes;
    const names = l.stations.map((s) => by.station[s].name);
    const mid = names.slice(1, -1);
    const tt = D.timetables.find(
      (x) => x[0] === l.stations[0] && x[1] === l.lineId && x[4] * 60 + x[5] === dep % 1440,
    );
    if (i > 0)
      rows.push(
        `<div class="rt-walk"><span></span><div class="muted">🚶 ${esc(names[0])}で乗換 (${transfer}分)</div></div>`,
      );
    rows.push(`<div class="rt-leg" style="--lc:${esc(line.color)}">
      <div class="rt-time"><b>${hm(dep)}</b><small>発</small><div class="gap"></div><b>${hm(t)}</b><small>着</small></div>
      <div class="rt-body">
        <div class="rt-st">${esc(names[0])}${tt && tt[7] ? `<em>${esc(tt[7])}番線</em>` : ''}</div>
        <div class="rt-line">${chip(line.name, line.color)} <span class="muted">${esc(co?.name || '')} / ${esc(l.direction)} / ${l.minutes}分・${names.length - 1}駅</span></div>
        ${mid.length ? `<details><summary class="muted">途中の駅 (${mid.length})</summary><div class="muted">${mid.map(esc).join(' → ')}</div></details>` : ''}
        <div class="rt-st">${esc(names[names.length - 1])}</div>
      </div></div>`);
    if (i < r.legs.length - 1) t += transfer;
  });
  return `<div class="card rt">
    <div class="rt-head"><span class="chip" style="background:${best ? '#2563eb' : '#64748b'}">${esc(r.label)}</span>
    <b class="rt-big">${hm(start)} <i>→</i> ${hm(start + r.minutes)}</b></div>
    <div class="rt-sum"><span>所要 <b>${r.minutes}</b>分</span><span>乗換 <b>${r.transfers}</b>回</span><span><b>${r.stationCount}</b>駅</span>${start + r.minutes >= 1440 ? '<span>翌日着</span>' : ''}</div>
    ${rows.join('')}</div>`;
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
  closeSheet();
  const [path, qs] = (location.hash.slice(1) || '/').split('?');
  const q = new URLSearchParams(qs || '');
  const parts = path.split('/').filter(Boolean);
  const app = $('#app');
  document
    .querySelectorAll('#tabs a')
    .forEach((a) => a.classList.toggle('on', a.getAttribute('href') === `#/${parts[0] || ''}`));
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
    case 'seats':
      app.innerHTML = seatsView();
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
    case 'admin':
      Auth.gate(app, () => {
        Admin.render(app, parts.slice(1), q);
        const h = app.querySelector('h1');
        if (h)
          h.insertAdjacentHTML(
            'afterend',
            ' <button class="fav" id="logout" style="flex:0 0 auto;margin-left:10px">ログアウト</button>',
          );
        const lo = $('#logout');
        if (lo)
          lo.onclick = () => {
            Auth.logout();
            location.hash = '#/';
          };
      });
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
  const swap = $('#swap');
  if (swap)
    swap.onclick = () => {
      const f = $('#routeform');
      [f.from.value, f.to.value] = [f.to.value, f.from.value];
    };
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
  app.querySelectorAll('[data-fav]').forEach((b) =>
    b.addEventListener('click', () => {
      const k = b.dataset.fav;
      store.set('ttjp-fav', isFav(k) ? favs().filter((x) => x !== k) : [...favs(), k]);
      render();
    }),
  );
  const now = app.querySelector('.tt-hour.now');
  if (now) now.scrollIntoView({ block: 'center' });
  else window.scrollTo(0, 0);
}

async function main() {
  $('#tabs').innerHTML = TABS.map(([h, l, i]) => `<a href="${h}"><b>${i}</b>${l}</a>`).join('');
  if ('serviceWorker' in navigator && location.protocol.startsWith('http'))
    navigator.serviceWorker.register('sw.js').catch(() => {});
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
    D = (await DB.get('data')) || (await (await fetch('data.json')).json());
  } catch {
    $('#app').textContent = 'データの読み込みに失敗しました。';
    return;
  }
  index();
  document.addEventListener('click', (e) => {
    const t = e.target.closest('.tr[data-train]');
    if (t) return openSheet(t);
    if (e.target.closest('[data-close]')) return closeSheet();
    const f = e.target.closest('[data-pmf]');
    if (f) {
      posFilter = f.dataset.pmf;
      document.querySelectorAll('[data-pmf]').forEach((b) => b.classList.toggle('on', b === f));
      if (curCtx) placeTrains(curCtx);
    }
  });
  window.addEventListener('hashchange', render);
  render();
}

main();
