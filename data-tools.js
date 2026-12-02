/* TrainTrackerJP データ処理 (ブラウザ / Node 共用)
 * Excel 取込・書出、自動カラー、時刻表自動生成、乗換探索を提供する。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TT = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- カラー自動設定 ---------- */
  const COMPANY_COLORS = {
    JR北海道: '#00a63c',
    JR東日本: '#00a040',
    JR東海: '#ff7a00',
    JR西日本: '#0072bc',
    JR四国: '#00a0e9',
    JR九州: '#e60012',
    東京メトロ: '#009bbf',
    都営地下鉄: '#6cbb5a',
    東急: '#ee1c25',
    小田急: '#0075c2',
    京王: '#dd0077',
    京急: '#e5171f',
    西武: '#00a0e9',
    東武: '#0f6cb6',
    京成: '#0068b7',
    相鉄: '#1f3f8e',
    名鉄: '#d8142c',
    近鉄: '#c8161d',
    阪急: '#7b2a2a',
    阪神: '#0b3d91',
    京阪: '#0a5aa8',
    南海: '#0e7a36',
    西鉄: '#e60012',
  };
  const LINE_COLORS = {
    山手線: '#80c241',
    中央線快速: '#f15a22',
    中央線: '#f15a22',
    中央・総武線: '#ffd400',
    総武線: '#ffd400',
    京浜東北線: '#00b2e5',
    埼京線: '#00ac9a',
    常磐線: '#00b261',
    東海道線: '#f68b1e',
    横須賀線: '#0074be',
    湘南新宿ライン: '#e21f26',
    京葉線: '#c9242f',
    南武線: '#ffd400',
    武蔵野線: '#f15a22',
    東海道新幹線: '#0072bc',
    山陽新幹線: '#0072bc',
    東北新幹線: '#00a040',
    上越新幹線: '#00a040',
    北陸新幹線: '#b8860b',
    銀座線: '#f39700',
    丸ノ内線: '#e60012',
    日比谷線: '#b5b5ac',
    東西線: '#009bbf',
    千代田線: '#00bb85',
    有楽町線: '#c1a470',
    半蔵門線: '#8f76d6',
    南北線: '#00ac9b',
    副都心線: '#9c5e31',
    浅草線: '#e85298',
    三田線: '#0079c2',
    新宿線: '#6cbb5a',
    大江戸線: '#b6007a',
    東横線: '#da0442',
    田園都市線: '#00a040',
    小田原線: '#0075c2',
    井の頭線: '#1a3f94',
    京王線: '#dd0077',
    京急本線: '#e5171f',
    御堂筋線: '#e5171f',
    大阪環状線: '#e5171f',
    環状線: '#e5171f',
  };
  const hash = (s) => {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h;
  };
  const isHex = (v) => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim());
  function hslToHex(h, s, l) {
    const a = (s * Math.min(l, 100 - l)) / 10000;
    const f = (n) => {
      const k = (n + h / 30) % 12;
      const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      return Math.round(255 * c)
        .toString(16)
        .padStart(2, '0');
    };
    return `#${f(0)}${f(8)}${f(4)}`;
  }
  function hexToHsl(hex) {
    const n = parseInt(hex.slice(1), 16);
    const r = ((n >> 16) & 255) / 255,
      g = ((n >> 8) & 255) / 255,
      b = (n & 255) / 255;
    const max = Math.max(r, g, b),
      min = Math.min(r, g, b),
      l = (max + min) / 2,
      d = max - min;
    if (d === 0) return [0, 0, l * 100];
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, s * 100, l * 100];
  }
  const companyColor = (name) => COMPANY_COLORS[name] || hslToHex(hash(name) % 360, 65, 42);
  function lineColor(name, base) {
    if (LINE_COLORS[name]) return LINE_COLORS[name];
    const key = Object.keys(LINE_COLORS).find((k) => name.endsWith(k));
    if (key) return LINE_COLORS[key];
    const [h, s, l] = hexToHsl(isHex(base) ? base : '#2563eb');
    return hslToHex(
      (h + (hash(name) % 61) - 30 + 360) % 360,
      Math.max(55, s),
      Math.min(50, Math.max(36, l)),
    );
  }
  const TYPE_COLORS = {
    のぞみ: '#dc2626',
    ひかり: '#ea580c',
    こだま: '#2563eb',
    普通: '#16a34a',
    各駅停車: '#16a34a',
    快速: '#d97706',
    急行: '#dc2626',
    特急: '#7c3aed',
    準急: '#0891b2',
  };
  const typeColor = (name) => TYPE_COLORS[name] || hslToHex(hash(name) % 360, 60, 42);

  /* ---------- 共通ヘルパ ---------- */
  const mkId = (prefix, key) =>
    `${prefix}-${hash(key).toString(36)}${(key.length * 7919).toString(36)}`;
  const pad = (n) => String(n).padStart(2, '0');
  const truthy = (v) => /^(○|〇|◯|o|y|yes|true|1|はい|有|あり)$/i.test(String(v ?? '').trim());
  const str = (v) => String(v ?? '').trim();
  function normTime(v) {
    const m = String(v ?? '').match(/(\d{1,2})[:：時](\d{2})/);
    return m ? `${pad(+m[1])}:${pad(+m[2])}` : '';
  }
  const toMin = (t) => {
    const m = /^(\d{2}):(\d{2})$/.exec(t || '');
    return m ? +m[1] * 60 + +m[2] : null;
  };
  const fromMin = (x) =>
    `${pad(Math.floor((((x % 1440) + 1440) % 1440) / 60))}:${pad((((x % 1440) + 1440) % 1440) % 60)}`;

  function emptyData() {
    return {
      generatedAt: new Date().toISOString(),
      companies: [],
      lines: [],
      stations: [],
      types: [],
      trains: [],
      formations: [],
      operations: [],
      links: [],
      announcements: [],
      timetables: [],
      positions: [],
    };
  }

  /* 駅リスト文字列  "東京:3,品川:2,新宿"  → [{name, min}] */
  function parseStationList(text) {
    return String(text || '')
      .split(/[,、\n→>]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => {
        const m = s.match(/^(.+?)[:：]\s*(\d+)$/);
        return m ? { name: m[1].trim(), min: +m[2] } : { name: s, min: null };
      });
  }
  const formatStationList = (D, line) =>
    line.stations
      .map(
        (s) =>
          `${(D.stations.find((x) => x.id === s.stationId) || {}).name || '?'}${s.minutesToNext ? `:${s.minutesToNext}` : ''}`,
      )
      .join(',');

  const stationByName = (D, name) => D.stations.find((s) => s.name === name);
  function ensureStation(D, name, rep) {
    let s = stationByName(D, name);
    if (!s) {
      s = { id: mkId('st', name), name, nameKana: '' };
      D.stations.push(s);
      if (rep) rep.add('駅');
    }
    return s;
  }
  function ensureType(D, name) {
    let t = D.types.find((x) => x.name === name);
    if (!t) {
      t = { id: mkId('ty', name), name, color: typeColor(name) };
      D.types.push(t);
    }
    return t;
  }
  function ensureCompany(D, name, rep) {
    let c = D.companies.find((x) => x.name === name);
    if (!c) {
      c = { id: mkId('co', name), name, color: companyColor(name), website: '' };
      D.companies.push(c);
      if (rep) rep.add('鉄道会社');
    }
    return c;
  }

  /* 路線の駅順序を保存。駅は無ければ作成する */
  function setLineStations(D, line, items, rep) {
    line.stations = items.map((it, i) => {
      const st = ensureStation(D, it.name, rep);
      const prev = line.stations && line.stations.find((x) => x.stationId === st.id);
      return {
        stationId: st.id,
        minutesToNext:
          it.min ??
          (i === items.length - 1 && !line.isLoop ? null : prev && prev.minutesToNext) ??
          (i === items.length - 1 && !line.isLoop ? null : 3),
      };
    });
  }

  /* 運用表を列車の運用番号から再構築 (既存の並びは維持) */
  function rebuildOperations(D) {
    const old = new Map(D.operations.map((o) => [o.code, o]));
    const codes = [...new Set(D.trains.map((t) => t.operation).filter(Boolean))].sort();
    D.operations = codes.map((code) => {
      const members = D.trains.filter((t) => t.operation === code);
      const prevOrder = (old.get(code)?.trains || []).map((t) => t.id);
      members.sort((a, b) => {
        const ia = prevOrder.indexOf(a.id),
          ib = prevOrder.indexOf(b.id);
        return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib);
      });
      return {
        code,
        note: old.get(code)?.note || '',
        trains: members.map((t) => ({ id: t.id, number: t.number, destination: t.destination })),
      };
    });
  }

  /* 走行位置: 無い / 不正なものを路線内の区間へ割り当て */
  function fixPositions(D) {
    const lineMap = new Map(D.lines.map((l) => [l.id, l]));
    const valid = [];
    for (const t of D.trains) {
      const line = lineMap.get(t.lineId);
      if (!line || line.stations.length < 2) continue;
      const n = line.stations.length;
      const ids = line.stations.map((s) => s.stationId);
      let p = D.positions.find((x) => x.trainId === t.id);
      const ok =
        p &&
        p.lineId === line.id &&
        ids.includes(p.from) &&
        ids.includes(p.to) &&
        (() => {
          const a = ids.indexOf(p.from),
            b = ids.indexOf(p.to);
          return (
            b === a + 1 ||
            a === b + 1 ||
            (line.isLoop && ((a === n - 1 && b === 0) || (b === n - 1 && a === 0)))
          );
        })();
      if (!ok) {
        const segs = line.isLoop ? n : n - 1;
        const i = hash(t.number) % segs;
        const reverse = /上り|内回り/.test(t.destination) || hash(t.number + 'd') % 2 === 1;
        const a = ids[i],
          b = ids[(i + 1) % n];
        p = {
          trainId: t.id,
          lineId: line.id,
          from: reverse ? b : a,
          to: reverse ? a : b,
          progress: (hash(t.number + 'p') % 100) / 100,
        };
      }
      valid.push(p);
    }
    D.positions = valid;
  }

  function normalize(D) {
    rebuildOperations(D);
    D.positions = [];
    D.generatedAt = new Date().toISOString();
    return D;
  }

  /* ---------- 時刻表の自動生成 ---------- */
  /* 方向 (down=駅順 / up=逆順) に並べた駅と、始発駅からの累積所要分 */
  function sequence(line, dir, speed) {
    const orig = line.stations;
    const seq = dir === 'up' ? [...orig].reverse() : orig;
    const offs = [0];
    for (let i = 1; i < seq.length; i++) {
      const seg = dir === 'up' ? seq[i].minutesToNext : seq[i - 1].minutesToNext;
      offs.push(offs[i - 1] + (seg || 3));
    }
    return { seq, offs: offs.map((x) => Math.round(x * (speed || 1))) };
  }
  const stationName = (D, id) => (D.stations.find((s) => s.id === id) || {}).name || '';

  /* o: {lineId,typeId,day(0|1|2),dir('down'|'up'|'both'),from(分),to(分),interval(分),platform} */
  function generateTimetable(D, o) {
    const line = D.lines.find((l) => l.id === o.lineId);
    if (!line || line.stations.length < 2) return 0;
    const type = D.types.find((t) => t.id === o.typeId) || ensureType(D, '普通');
    const day = o.day === 0 || o.day === 1 ? o.day : 2;
    const from = o.from ?? 5 * 60;
    const to = o.to ?? 24 * 60;
    const step = Math.max(1, +o.interval || 10);
    D.timetables = D.timetables.filter(
      (t) => !(t[1] === line.id && t[2] === type.id && t[3] === day),
    );
    let count = 0;
    for (const dir of o.dir === 'down' || o.dir === 'up' ? [o.dir] : ['down', 'up']) {
      const { seq, offs } = sequence(line, dir, o.speed);
      const stopSet = o.stops ? new Set(o.stops) : null;
      const dest = line.isLoop
        ? dir === 'down'
          ? '外回り'
          : '内回り'
        : stationName(
            D,
            (stopSet
              ? [...seq].reverse().find((x) => stopSet.has(x.stationId))
              : seq[seq.length - 1]
            ).stationId,
          );
      for (let st = from; st <= to; st += step) {
        seq.forEach((s, i) => {
          if (!line.isLoop && i === seq.length - 1) return;
          if (stopSet && !stopSet.has(s.stationId)) return;
          const t = st + offs[i];
          D.timetables.push([
            s.stationId,
            line.id,
            type.id,
            day,
            Math.floor(t / 60) % 24,
            t % 60,
            dest,
            o.platform || (dir === 'down' ? '1' : '2'),
          ]);
          count++;
        });
      }
    }
    return count;
  }

  /* 列車の発車時刻から駅時刻表を作成。列車のある路線の時刻表は置き換える */
  function timetableFromTrains(D) {
    const lines = new Set(D.trains.map((t) => t.lineId));
    D.timetables = D.timetables.filter((r) => !lines.has(r[1]));
    let count = 0;
    for (const t of D.trains)
      for (const s of t.stops || []) {
        const m = toMin(s.departure);
        if (m === null) continue;
        D.timetables.push([
          s.stationId,
          t.lineId,
          t.typeId,
          t.temporary ? 2 : (t.days ?? 2),
          Math.floor(m / 60) % 24,
          m % 60,
          t.destination || '',
          s.platform || '',
          ...(t.temporary ? [t.runDates || []] : []),
        ]);
        count++;
      }
    return count;
  }

  /* 列車の停車駅を路線の駅順から自動生成 (o: {lineId,dir,start:'HH:MM'}) */
  function generateTrain(D, o) {
    const line = D.lines.find((l) => l.id === o.lineId);
    const { seq, offs } = sequence(line, o.dir === 'up' ? 'up' : 'down');
    const start = toMin(o.start) ?? 8 * 60;
    return seq.map((s, i) => {
      const arr = start + offs[i] + Math.max(0, i - 1);
      return {
        stationId: s.stationId,
        arrival: i === 0 ? null : fromMin(arr),
        departure: i === seq.length - 1 ? null : fromMin(arr + (i === 0 ? 0 : 1)),
        platform: o.dir === 'up' ? '2' : '1',
      };
    });
  }

  /* ---------- Excel ---------- */
  const SHEETS = {
    companies: '鉄道会社',
    lines: '路線',
    stations: '駅',
    types: '列車種別',
    formations: '編成',
    trains: '列車',
    stops: '停車駅',
    timetables: '時刻表',
    links: 'リンク',
    announcements: 'お知らせ',
    equipment: '設備',
    seats: '席番表',
  };
  const DEFAULT_EQ = [
    { key: 'wifi', icon: '📶', label: 'Wi-Fi' },
    { key: 'powerOutlet', icon: '🔌', label: 'コンセント' },
    { key: 'greenCar', icon: '🟩', label: 'グリーン車' },
    { key: 'reservedSeat', icon: '🎫', label: '指定席' },
    { key: 'freeSeat', icon: '💺', label: '自由席' },
    { key: 'wheelchair', icon: '♿', label: '車椅子対応' },
    { key: 'aed', icon: '❤️', label: 'AED' },
    { key: 'multiRoom', icon: '🚪', label: '多目的室' },
  ];
  const eqList = (D) => (D && D.equipment && D.equipment.length ? D.equipment : DEFAULT_EQ);
  const eqPairs = (D) => eqList(D).map((e) => [e.key, e.label]);

  /* 席番表: 「号車,区分,列数,配列」。配列は座席記号と通路 (例 ABC|DE) */
  function parseSeats(text) {
    const out = [];
    for (const [i, row] of String(text || '')
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean)
      .entries()) {
      const [car, kind, rows, layout] = row.split(/[,、\t]/).map((x) => x.trim());
      const n = Number(rows);
      if (!car || !Number.isInteger(n) || n < 1 || n > 60)
        return {
          error: `席番表 ${i + 1}行目: 「号車,区分,列数(1-60),配列」の形式で入力してください`,
        };
      if (!/^[A-Za-z0-9]+(\|[A-Za-z0-9]+)*$/.test(layout || ''))
        return { error: `席番表 ${i + 1}行目: 配列は ABC|DE のように入力してください` };
      out.push({ car, kind: kind || '普通車', rows: n, layout: layout.toUpperCase() });
    }
    return { seats: out };
  }
  const formatSeats = (seats) =>
    (seats || []).map((s) => [s.car, s.kind, s.rows, s.layout].join(',')).join('\n');
  const DAYS = { 平日: 0, 土休日: 1, 毎日: 2, 土日祝: 1, 休日: 1 };

  function rows(XLSX, wb, name) {
    const ws = wb.Sheets[name];
    if (!ws) return null;
    return XLSX.utils
      .sheet_to_json(ws, { defval: '', raw: false })
      .map((r) =>
        Object.fromEntries(
          Object.entries(r).map(([k, v]) => [k.trim(), typeof v === 'string' ? v.trim() : v]),
        ),
      );
  }

  function importWorkbook(D, XLSX, wb) {
    const counts = {};
    const warnings = [];
    const rep = { add: (k) => (counts[k] = (counts[k] || 0) + 1) };
    const warn = (m) => warnings.length < 50 && warnings.push(m);

    const co = rows(XLSX, wb, SHEETS.companies);
    co?.forEach((r, i) => {
      if (!r['会社名']) return warn(`鉄道会社 ${i + 2}行目: 会社名が空です`);
      let c = D.companies.find((x) => x.name === r['会社名']);
      if (!c) {
        c = { id: mkId('co', r['会社名']), name: r['会社名'], color: '', website: '' };
        D.companies.push(c);
      }
      c.color = isHex(r['色'])
        ? r['色']
        : c.color && isHex(c.color) && !r['色']
          ? c.color
          : companyColor(c.name);
      if (r['公式サイト']) c.website = r['公式サイト'];
      rep.add('鉄道会社');
    });

    rows(XLSX, wb, SHEETS.types)?.forEach((r) => {
      if (!r['種別名']) return;
      const t = ensureType(D, r['種別名']);
      t.color = isHex(r['色']) ? r['色'] : t.color;
      rep.add('列車種別');
    });

    rows(XLSX, wb, SHEETS.stations)?.forEach((r, i) => {
      if (!r['駅名']) return warn(`駅 ${i + 2}行目: 駅名が空です`);
      const s = ensureStation(D, r['駅名']);
      if (r['読み']) s.nameKana = r['読み'];
      rep.add('駅');
    });

    rows(XLSX, wb, SHEETS.lines)?.forEach((r, i) => {
      if (!r['路線名']) return warn(`路線 ${i + 2}行目: 路線名が空です`);
      if (!r['会社名']) return warn(`路線「${r['路線名']}」: 会社名が必要です`);
      const company = ensureCompany(D, r['会社名'], rep);
      let line =
        D.lines.find((l) => l.name === r['路線名'] && l.companyId === company.id) ||
        D.lines.find((l) => l.name === r['路線名']);
      if (!line) {
        line = {
          id: mkId('ln', company.name + r['路線名']),
          name: r['路線名'],
          color: '',
          isLoop: false,
          companyId: company.id,
          stations: [],
        };
        D.lines.push(line);
      }
      line.companyId = company.id;
      line.isLoop = r['環状'] !== undefined && truthy(r['環状']);
      line.color = isHex(r['色']) ? r['色'] : lineColor(line.name, company.color);
      if (r['駅リスト']) setLineStations(D, line, parseStationList(r['駅リスト']), rep);
      rep.add('路線');
    });

    rows(XLSX, wb, SHEETS.formations)?.forEach((r) => {
      if (!r['編成番号']) return;
      let f = D.formations.find((x) => x.number === r['編成番号']);
      if (!f) {
        f = { number: r['編成番号'] };
        D.formations.push(f);
      }
      Object.assign(f, {
        model: r['形式'] || f.model || '',
        builtYear: r['製造年'] ? +r['製造年'] : (f.builtYear ?? null),
        depot: r['所属区所'] || f.depot || '',
        cars: r['両数'] ? +r['両数'] : f.cars || 1,
      });
      rep.add('編成');
    });

    rows(XLSX, wb, SHEETS.equipment)?.forEach((r, i) => {
      if (!r['設備名']) return warn(`設備 ${i + 2}行目: 設備名が空です`);
      D.equipment = [...eqList(D)];
      let e = D.equipment.find((x) => x.label === r['設備名']);
      if (!e)
        D.equipment.push((e = { key: mkId('eq', r['設備名']), icon: '', label: r['設備名'] }));
      if (r['アイコン']) e.icon = r['アイコン'];
      rep.add('設備');
    });
    const EQ = eqPairs(D);

    const tr = rows(XLSX, wb, SHEETS.trains);
    tr?.forEach((r, i) => {
      if (!r['列車番号']) return warn(`列車 ${i + 2}行目: 列車番号が空です`);
      const line = D.lines.find((l) => l.name === r['路線名']);
      if (!line)
        return warn(
          `列車 ${r['列車番号']}: 路線「${r['路線名']}」が見つかりません (先に路線を登録してください)`,
        );
      let t = D.trains.find((x) => x.number === r['列車番号']);
      if (!t) {
        t = {
          id: mkId('tr', r['列車番号'] + line.id),
          number: r['列車番号'],
          stops: [],
          equipment: null,
        };
        D.trains.push(t);
      }
      Object.assign(t, {
        name: r['列車名'] || null,
        lineId: line.id,
        typeId: ensureType(D, r['種別'] || '普通').id,
        destination: r['行先'] || t.destination || '',
        formation: r['編成番号'] || null,
        operation: r['運用番号'] || null,
        depot: r['所属'] || null,
        vehicleModel: r['車両形式'] || null,
      });
      if (EQ.some(([, h]) => h in r))
        t.equipment = Object.fromEntries(EQ.map(([k, h]) => [k, truthy(r[h])]));
      rep.add('列車');
    });

    const seatRows = rows(XLSX, wb, SHEETS.seats);
    if (seatRows) {
      const g = new Map();
      seatRows.forEach((r, i) => {
        const t = D.trains.find((x) => x.number === String(r['列車番号']));
        if (!t) return warn(`席番表 ${i + 2}行目: 列車「${r['列車番号']}」が見つかりません`);
        const p = parseSeats([r['号車'], r['区分'], r['列数'], r['配列']].join(','));
        if (p.error) return warn(`席番表 ${i + 2}行目: 号車・列数・配列を確認してください`);
        if (!g.has(t)) g.set(t, []);
        g.get(t).push(...p.seats);
      });
      g.forEach((seats, t) => {
        t.seats = seats;
        rep.add('席番表');
      });
    }

    const stops = rows(XLSX, wb, SHEETS.stops);
    if (stops) {
      const grouped = new Map();
      stops.forEach((r, i) => {
        const t = D.trains.find((x) => x.number === r['列車番号']);
        if (!t) return warn(`停車駅 ${i + 2}行目: 列車「${r['列車番号']}」が見つかりません`);
        if (!r['駅名']) return;
        (grouped.get(t) || grouped.set(t, []).get(t)).push({
          stationId: ensureStation(D, r['駅名'], rep).id,
          arrival: normTime(r['到着']) || null,
          departure: normTime(r['発車']) || null,
          platform: r['のりば'] ? String(r['のりば']) : null,
        });
      });
      grouped.forEach((v, t) => {
        t.stops = v;
        rep.add('列車の停車駅');
      });
    }

    const tt = rows(XLSX, wb, SHEETS.timetables);
    if (tt) {
      const keys = new Set();
      const fresh = [];
      tt.forEach((r, i) => {
        const line = D.lines.find((l) => l.name === r['路線名']);
        const time = normTime(r['時刻']);
        if (!line || !r['駅名'] || !time)
          return warn(`時刻表 ${i + 2}行目: 路線名/駅名/時刻を確認してください`);
        const st = ensureStation(D, r['駅名'], rep);
        const type = ensureType(D, r['種別'] || '普通');
        const day = r['曜日'] in DAYS ? DAYS[r['曜日']] : 2;
        keys.add(`${st.id}|${line.id}`);
        const [h, m] = time.split(':').map(Number);
        fresh.push([
          st.id,
          line.id,
          type.id,
          day,
          h,
          m,
          r['行先'] || '',
          r['のりば'] ? String(r['のりば']) : null,
        ]);
      });
      D.timetables = D.timetables.filter((t) => !keys.has(`${t[0]}|${t[1]}`)).concat(fresh);
      counts['時刻表'] = (counts['時刻表'] || 0) + fresh.length;
    }

    rows(XLSX, wb, SHEETS.links)?.forEach((r) => {
      if (!r['URL'] || !/^https?:\/\//.test(r['URL']))
        return r['URL'] && warn(`リンク「${r['タイトル']}」: URL は http(s) で始めてください`);
      const company = r['会社名'] ? ensureCompany(D, r['会社名'], rep) : null;
      const i = D.links.findIndex((l) => l.url === r['URL']);
      const item = {
        title: r['タイトル'] || r['URL'],
        url: r['URL'],
        category: r['分類'] || '運行情報',
        companyId: company ? company.id : null,
      };
      if (i >= 0) D.links[i] = item;
      else D.links.push(item);
      rep.add('リンク');
    });

    rows(XLSX, wb, SHEETS.announcements)?.forEach((r) => {
      if (!r['タイトル']) return;
      const item = {
        title: r['タイトル'],
        body: r['本文'] || '',
        date: r['日付'] || new Date().toISOString().slice(0, 10),
      };
      const i = D.announcements.findIndex((a) => a.title === item.title);
      if (i >= 0) D.announcements[i] = item;
      else D.announcements.unshift(item);
      rep.add('お知らせ');
    });

    normalize(D);
    return { counts, warnings };
  }

  function exportWorkbook(D, XLSX) {
    const wb = XLSX.utils.book_new();
    const add = (name, header, data) =>
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([header, ...data]), name);
    const EQ = eqPairs(D);
    const st = (id) => D.stations.find((s) => s.id === id)?.name || '';
    const co = (id) => D.companies.find((c) => c.id === id)?.name || '';
    const ln = (id) => D.lines.find((l) => l.id === id)?.name || '';
    const ty = (id) => D.types.find((t) => t.id === id)?.name || '';
    add(
      SHEETS.companies,
      ['会社名', '色', '公式サイト'],
      D.companies.map((c) => [c.name, c.color, c.website || '']),
    );
    add(
      SHEETS.lines,
      ['路線名', '会社名', '色', '環状', '駅リスト'],
      D.lines.map((l) => [
        l.name,
        co(l.companyId),
        l.color,
        l.isLoop ? '○' : '',
        formatStationList(D, l),
      ]),
    );
    add(
      SHEETS.stations,
      ['駅名', '読み'],
      D.stations.map((s) => [s.name, s.nameKana || '']),
    );
    add(
      SHEETS.types,
      ['種別名', '色'],
      D.types.map((t) => [t.name, t.color]),
    );
    add(
      SHEETS.formations,
      ['編成番号', '形式', '製造年', '所属区所', '両数'],
      D.formations.map((f) => [f.number, f.model, f.builtYear ?? '', f.depot || '', f.cars]),
    );
    add(
      SHEETS.trains,
      [
        '列車番号',
        '列車名',
        '路線名',
        '種別',
        '行先',
        '編成番号',
        '運用番号',
        '所属',
        '車両形式',
        ...EQ.map((e) => e[1]),
      ],
      D.trains.map((t) => [
        t.number,
        t.name || '',
        ln(t.lineId),
        ty(t.typeId),
        t.destination,
        t.formation || '',
        t.operation || '',
        t.depot || '',
        t.vehicleModel || '',
        ...EQ.map(([k]) => (t.equipment && t.equipment[k] ? '○' : '')),
      ]),
    );
    add(
      SHEETS.equipment,
      ['設備名', 'アイコン'],
      eqList(D).map((e) => [e.label, e.icon]),
    );
    add(
      SHEETS.seats,
      ['列車番号', '号車', '区分', '列数', '配列'],
      D.trains.flatMap((t) =>
        (t.seats || []).map((s) => [t.number, s.car, s.kind, s.rows, s.layout]),
      ),
    );
    add(
      SHEETS.stops,
      ['列車番号', '駅名', '到着', '発車', 'のりば'],
      D.trains.flatMap((t) =>
        t.stops.map((s) => [
          t.number,
          st(s.stationId),
          s.arrival || '',
          s.departure || '',
          s.platform || '',
        ]),
      ),
    );
    add(
      SHEETS.timetables,
      ['駅名', '路線名', '種別', '曜日', '時刻', '行先', 'のりば'],
      D.timetables.map((t) => [
        st(t[0]),
        ln(t[1]),
        ty(t[2]),
        ['平日', '土休日', '毎日'][t[3]],
        `${pad(t[4])}:${pad(t[5])}`,
        t[6],
        t[7] || '',
      ]),
    );
    add(
      SHEETS.links,
      ['タイトル', 'URL', '分類', '会社名'],
      D.links.map((l) => [l.title, l.url, l.category, co(l.companyId)]),
    );
    add(
      SHEETS.announcements,
      ['タイトル', '本文', '日付'],
      D.announcements.map((a) => [a.title, a.body, a.date]),
    );
    return wb;
  }

  /* 入力用テンプレート (記入例つき) */
  function templateWorkbook(XLSX) {
    const wb = XLSX.utils.book_new();
    const add = (name, header, data) =>
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([header, ...data]), name);
    add(
      '使い方',
      ['TrainTrackerJP データ入力テンプレート'],
      [
        ['1. 各シートの記入例の行を書き換え、または削除して入力します。'],
        [
          '2. アプリの 管理 → データ管理 → 「Excelを取り込む」で読み込みます。同じ名前のデータは上書き、無ければ追加されます。',
        ],
        ['3. 色は空欄で自動設定されます。駅リストは「駅名:次駅までの分,駅名:分,…」の形式です。'],
        ['4. 登録順: 鉄道会社 → 路線(駅は自動作成) → 列車 → 停車駅 / 時刻表。'],
        ['5. 曜日は 平日 / 土休日 / 毎日。時刻は 5:03 や 05:03 の形式。○ で有効。'],
        [
          '6. 公式サイトの時刻表等を無断で転載しないでください。公開データ(ODPT 等)の利用条件に従ってください。',
        ],
      ],
    );
    add(
      SHEETS.companies,
      ['会社名', '色', '公式サイト'],
      [['サンプル鉄道', '', 'https://example.com/']],
    );
    add(
      SHEETS.lines,
      ['路線名', '会社名', '色', '環状', '駅リスト'],
      [['サンプル線', 'サンプル鉄道', '', '', 'A駅:3,B駅:4,C駅:3,D駅']],
    );
    add(SHEETS.stations, ['駅名', '読み'], [['A駅', 'えーえき']]);
    add(SHEETS.types, ['種別名', '色'], [['急行', '']]);
    add(
      SHEETS.formations,
      ['編成番号', '形式', '製造年', '所属区所', '両数'],
      [['S1', 'S1000系', 2020, 'サンプル車両基地', 8]],
    );
    const EQ = eqPairs(null);
    add(SHEETS.equipment, ['設備名', 'アイコン'], [['ベビーカースペース', '👶']]);
    add(
      SHEETS.seats,
      ['列車番号', '号車', '区分', '列数', '配列'],
      [
        ['101', 1, '自由席', 17, 'ABC|DE'],
        ['101', 8, 'グリーン車', 10, 'AB|CD'],
      ],
    );
    add(
      SHEETS.trains,
      [
        '列車番号',
        '列車名',
        '路線名',
        '種別',
        '行先',
        '編成番号',
        '運用番号',
        '所属',
        '車両形式',
        ...EQ.map((e) => e[1]),
      ],
      [
        [
          '101',
          '',
          'サンプル線',
          '急行',
          'D駅',
          'S1',
          'A1',
          'サンプル車両基地',
          'S1000系',
          '○',
          '○',
          '',
          '',
          '○',
          '○',
          '',
          '',
        ],
      ],
    );
    add(
      SHEETS.stops,
      ['列車番号', '駅名', '到着', '発車', 'のりば'],
      [
        ['101', 'A駅', '', '8:00', '1'],
        ['101', 'B駅', '8:03', '8:04', '1'],
        ['101', 'C駅', '8:08', '8:09', '2'],
        ['101', 'D駅', '8:12', '', '1'],
      ],
    );
    add(
      SHEETS.timetables,
      ['駅名', '路線名', '種別', '曜日', '時刻', '行先', 'のりば'],
      [
        ['A駅', 'サンプル線', '急行', '平日', '8:00', 'D駅', '1'],
        ['A駅', 'サンプル線', '急行', '平日', '8:15', 'D駅', '1'],
      ],
    );
    add(
      SHEETS.links,
      ['タイトル', 'URL', '分類', '会社名'],
      [['サンプル鉄道 運行情報', 'https://example.com/', '運行情報', 'サンプル鉄道']],
    );
    add(
      SHEETS.announcements,
      ['タイトル', '本文', '日付'],
      [['お知らせの例', '本文をここに書きます', '2026-01-01']],
    );
    return wb;
  }

  /* ---------- 乗換探索 (ダイクストラ法) ---------- */
  function buildGraph(D) {
    const adj = new Map();
    const byStation = new Map();
    const add = (a, b, w, line, idx) =>
      (adj.get(a) || adj.set(a, []).get(a)).push({ node: b, w, line, idx });
    for (const l of D.lines) {
      const s = l.stations;
      s.forEach((x, i) => {
        const k = `${x.stationId}|${l.id}`;
        (byStation.get(x.stationId) || byStation.set(x.stationId, []).get(x.stationId)).push(k);
        const j = i + 1 < s.length ? i + 1 : l.isLoop && s.length > 2 ? 0 : -1;
        if (j < 0) return;
        const w = x.minutesToNext || 3;
        add(k, `${s[j].stationId}|${l.id}`, w, l.id, i);
        add(`${s[j].stationId}|${l.id}`, k, w, l.id, i);
      });
    }
    return { adj, byStation };
  }

  /* opts: {transfer: 乗換時間(分), avoidLines:Set} */
  function dijkstra(G, from, to, tf, avoid) {
    const dist = new Map();
    const prev = new Map();
    const pq = [];
    const push = (d, k) => {
      pq.push([d, k]);
      pq.sort((a, b) => a[0] - b[0]);
    };
    (G.byStation.get(from) || []).forEach((k) => {
      if (!avoid.has(k.split('|')[1])) {
        dist.set(k, 0);
        push(0, k);
      }
    });
    while (pq.length) {
      const [d, u] = pq.shift();
      if (d > (dist.get(u) ?? Infinity)) continue;
      const edges = [...(G.adj.get(u) || [])];
      for (const k of G.byStation.get(u.split('|')[0]) || [])
        if (k !== u && !avoid.has(k.split('|')[1]))
          edges.push({ node: k, w: tf(u.split('|')[0]), line: null });
      for (const e of edges) {
        if (e.line && avoid.has(e.line)) continue;
        const nd = d + e.w;
        if (nd < (dist.get(e.node) ?? Infinity)) {
          dist.set(e.node, nd);
          prev.set(e.node, [u, e]);
          push(nd, e.node);
        }
      }
    }
    let best = null;
    for (const k of G.byStation.get(to) || [])
      if (dist.has(k) && (!best || dist.get(k) < dist.get(best))) best = k;
    if (!best) return null;
    const nodes = [best];
    const edges = [];
    while (prev.has(nodes[0])) {
      const [u, e] = prev.get(nodes[0]);
      nodes.unshift(u);
      edges.unshift(e);
    }
    return { nodes, edges };
  }

  /* 経路を区間(leg) に変換: 各区間は 路線・方向・通過駅列 */
  function toLegs(D, path, tf) {
    const legs = [];
    let cur = null;
    path.nodes.forEach((k, i) => {
      const sid = k.split('|')[0];
      const e = path.edges[i - 1];
      if (!e) return;
      if (e.line === null) {
        cur = null;
        legs.length && (legs[legs.length - 1].transferAfter = tf(sid));
        return;
      }
      if (!cur) {
        cur = { lineId: e.line, stations: [path.nodes[i - 1].split('|')[0]], minutes: 0 };
        legs.push(cur);
      }
      cur.stations.push(sid);
      cur.minutes += e.w;
    });
    legs.forEach((leg) => {
      const line = D.lines.find((l) => l.id === leg.lineId);
      const ids = line.stations.map((s) => s.stationId);
      const a = ids.indexOf(leg.stations[0]),
        b = ids.indexOf(leg.stations[1]);
      const forward = line.isLoop ? b === (a + 1) % ids.length : b > a;
      const name = (id) => D.stations.find((s) => s.id === id)?.name || '';
      leg.forward = forward;
      leg.direction = line.isLoop
        ? forward
          ? '外回り'
          : '内回り'
        : `${name(forward ? ids[ids.length - 1] : ids[0])}方面`;
    });
    return legs;
  }

  /* 乗換時間: 駅ごとの標準 (D.stations[].transferMin) に、短め/ゆとりの補正を加える */
  function makeTransfer(D, mode) {
    const count = new Map();
    D.lines.forEach((l) =>
      l.stations.forEach((x) => count.set(x.stationId, (count.get(x.stationId) || 0) + 1)),
    );
    const st = new Map(D.stations.map((x) => [x.id, x]));
    return (id) => {
      const s = st.get(id);
      const n = count.get(id) || 1;
      const base = s && s.transferMin > 0 ? s.transferMin : n >= 3 ? 6 : n === 2 ? 4 : 3;
      return mode === 'short' ? Math.max(1, base - 2) : mode === 'long' ? base + 3 : base;
    };
  }

  const makeResult = (label, legs) => {
    const transfers = Math.max(legs.length - 1, 0);
    return {
      label,
      legs,
      transfers,
      minutes:
        legs.reduce((a, l) => a + l.minutes, 0) +
        legs.slice(0, -1).reduce((a, l) => a + (l.transferAfter || 0), 0),
      stationCount: legs.reduce((a, l) => a + l.stations.length - 1, 0),
    };
  };

  /* 候補を複数返す。opts: {via:[駅ID...](最大3), mode:'short'|'std'|'long'} */
  function routeSearch(D, fromId, toId, opts) {
    opts = opts || {};
    const G = buildGraph(D);
    const tf = makeTransfer(D, opts.mode);
    const points = [fromId, ...(opts.via || []).filter(Boolean), toId];
    if (points.length > 2) {
      const legs = [];
      for (let i = 0; i < points.length - 1; i++) {
        if (points[i] === points[i + 1]) continue;
        const p = dijkstra(G, points[i], points[i + 1], tf, new Set());
        if (!p) return [];
        const part = toLegs(D, p, tf);
        const prev = legs[legs.length - 1];
        const first = part[0];
        if (prev && first && prev.lineId === first.lineId && prev.forward === first.forward) {
          prev.stations.push(...first.stations.slice(1));
          prev.minutes += first.minutes;
          prev.transferAfter = first.transferAfter;
          legs.push(...part.slice(1));
        } else {
          if (prev && first) prev.transferAfter = tf(first.stations[0]);
          legs.push(...part);
        }
      }
      return legs.length ? [makeResult('経由指定', legs)] : [];
    }
    const out = [];
    const seen = new Set();
    const attempt = (label, cost, avoid) => {
      const p = dijkstra(G, fromId, toId, cost, avoid);
      if (!p) return null;
      const legs = toLegs(D, p, tf);
      const sig = legs
        .map((l) => `${l.lineId}:${l.stations[0]}-${l.stations[l.stations.length - 1]}`)
        .join('>');
      if (seen.has(sig)) return null;
      seen.add(sig);
      const r = makeResult(label, legs);
      out.push(r);
      return r;
    };
    const fast = attempt('最短時間', tf, new Set());
    attempt('乗換が少ない', () => 40, new Set());
    if (fast) attempt('別ルート', tf, new Set([fast.legs[0].lineId]));
    return out.sort((a, b) => a.minutes - b.minutes || a.transfers - b.transfers);
  }

  /* ---------- 運行日・列車の位置 ---------- */
  const DAY_LABEL = { 0: '平日', 1: '土休日', 2: '毎日' };
  function dayTypeOf(dateStr) {
    const [y, m, d] = String(dateStr).split('-').map(Number);
    const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    return w === 0 || w === 6 ? 1 : 0;
  }
  function parseDates(text) {
    const out = [];
    const bad = [];
    String(text || '')
      .split(/[\s,、]+/)
      .filter(Boolean)
      .forEach((x) => {
        const m = x.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
        const iso = m && `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
        if (iso && !isNaN(new Date(iso + 'T00:00:00Z'))) out.push(iso);
        else bad.push(x);
      });
    return { dates: [...new Set(out)].sort(), bad };
  }
  const trainRunsOn = (t, dateStr) =>
    t.temporary
      ? (t.runDates || []).includes(dateStr)
      : (t.days ?? 2) === 2 || (t.days ?? 2) === dayTypeOf(dateStr);
  const rowRunsOn = (row, dateStr) =>
    (row[3] === 2 || row[3] === dayTypeOf(dateStr)) && (!row[8] || row[8].includes(dateStr));

  const schCache = new WeakMap();
  function trainSchedule(t) {
    if (schCache.has(t)) return schCache.get(t);
    const pts = [];
    let last = -1;
    for (const s of t.stops || []) {
      const arr = toMin(s.arrival);
      const dep = toMin(s.departure);
      let a = arr ?? dep;
      if (a === null) continue;
      while (a < last) a += 1440;
      let d = dep ?? a;
      while (d < a) d += 1440;
      pts.push({ id: s.stationId, a, d });
      last = d;
    }
    schCache.set(t, pts);
    return pts;
  }
  /* 現在時刻 (分・小数可) の列車位置。走行していなければ null */
  function trainPosition(t, now) {
    const p = trainSchedule(t);
    if (p.length < 2) return null;
    for (const base of [now, now + 1440]) {
      if (base < p[0].a || base > p[p.length - 1].d) continue;
      for (let i = 0; i < p.length; i++) {
        if (base >= p[i].a && base <= p[i].d) {
          return i === p.length - 1
            ? { fromId: p[i - 1].id, toId: p[i].id, progress: 1 }
            : { fromId: p[i].id, toId: p[i + 1].id, progress: 0 };
        }
        if (i < p.length - 1 && base > p[i].d && base < p[i + 1].a)
          return {
            fromId: p[i].id,
            toId: p[i + 1].id,
            progress: (base - p[i].d) / (p[i + 1].a - p[i].d),
          };
      }
    }
    return null;
  }

  /* 列車の並び (数字は数値順) と検索 */
  const numCmp = (a, b) => String(a).localeCompare(String(b), 'ja', { numeric: true });
  function trainMatches(D, t, kw) {
    const tokens = String(kw || '')
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    if (!tokens.length) return true;
    const line = D.lines.find((l) => l.id === t.lineId);
    const co = line && D.companies.find((c) => c.id === line.companyId);
    const type = D.types.find((x) => x.id === t.typeId);
    const eq = eqList(D)
      .filter((e) => t.equipment && t.equipment[e.key])
      .map((e) => e.label);
    const hay = [
      t.number,
      t.name,
      t.destination,
      line && line.name,
      co && co.name,
      type && type.name,
      t.formation,
      ...eq,
    ]
      .filter(Boolean)
      .join('\n')
      .toLowerCase();
    return tokens.every((k) => hay.includes(k));
  }

  /* 経路に実際の時刻表を当てはめる (date: YYYY-MM-DD / mode: 'dep'|'arr' / time: 分) */
  function scheduleRoute(D, route, o) {
    const idx = new Map();
    for (const r of D.timetables) {
      if (!rowRunsOn(r, o.date)) continue;
      const k = `${r[0]}|${r[1]}`;
      (idx.get(k) || idx.set(k, []).get(k)).push({ m: r[4] * 60 + r[5], r });
    }
    idx.forEach((v) => v.sort((a, b) => a.m - b.m));
    const lineInfo = new Map();
    const info = (id) => {
      if (!lineInfo.has(id)) {
        const l = D.lines.find((x) => x.id === id);
        lineInfo.set(id, {
          l,
          ids: l.stations.map((x) => x.stationId),
          names: l.stations.map((x) => (D.stations.find((s) => s.id === x.stationId) || {}).name),
        });
      }
      return lineInfo.get(id);
    };
    const dirOk = (r, leg) => {
      const { l, ids, names } = info(leg.lineId);
      const dest = String(r[6] || '');
      if (l.isLoop)
        return !/外回り|内回り/.test(dest) || dest.includes(leg.forward ? '外回り' : '内回り');
      const di = names.indexOf(dest.split(' ')[0]);
      if (di < 0) return true;
      const b = ids.indexOf(leg.stations[leg.stations.length - 1]);
      return leg.forward ? di >= b : di <= b;
    };
    const simulate = (start) => {
      let t = start;
      const legs = [];
      for (const leg of route.legs) {
        const rows = idx.get(`${leg.stations[0]}|${leg.lineId}`) || [];
        const hit = rows.find((x) => x.m >= t && dirOk(x.r, leg));
        const dep = hit ? hit.m : t;
        const arr = dep + leg.minutes;
        legs.push({
          leg,
          dep,
          arr,
          wait: dep - t,
          platform: hit ? hit.r[7] || '' : '',
          timetabled: !!hit,
        });
        t = arr + (leg.transferAfter || 0);
      }
      return { legs, depart: legs[0].dep, arrive: legs[legs.length - 1].arr };
    };
    if (o.mode !== 'arr') return simulate(o.time);
    for (let s = o.time; s >= o.time - 720; s--) {
      const r = simulate(s);
      if (r.arrive <= o.time) return r;
    }
    return null;
  }

  return {
    hash,
    isHex,
    companyColor,
    lineColor,
    typeColor,
    mkId,
    pad,
    normTime,
    toMin,
    fromMin,
    emptyData,
    parseStationList,
    formatStationList,
    ensureStation,
    ensureType,
    ensureCompany,
    setLineStations,
    normalize,
    fixPositions,
    rebuildOperations,
    generateTimetable,
    generateTrain,
    timetableFromTrains,
    SHEETS,
    DEFAULT_EQ,
    eqList,
    parseSeats,
    formatSeats,
    importWorkbook,
    exportWorkbook,
    templateWorkbook,
    routeSearch,
    makeTransfer,
    scheduleRoute,
    DAY_LABEL,
    dayTypeOf,
    parseDates,
    trainRunsOn,
    rowRunsOn,
    trainSchedule,
    trainPosition,
    numCmp,
    trainMatches,
  };
});
