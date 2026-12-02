/* 管理画面: データの追加・編集・削除 / Excel 取込・書出
 * 編集内容は IndexedDB に保存 (このブラウザ内のみ)。公開データへ反映するには
 * 「JSONを書き出す」で得た data.json を docs/ に置いて commit する。 */
const Admin = (() => {
  const TABS = [
    ['', 'データ管理'],
    ['companies', '鉄道会社'],
    ['lines', '路線'],
    ['stations', '駅'],
    ['trains', '列車'],
    ['timetable', '時刻表'],
    ['formations', '編成'],
    ['equipment', '設備'],
    ['types', '種別'],
    ['links', 'リンク'],
    ['announcements', 'お知らせ'],
  ];
  const nameOf = (list, id, key = 'name') => (list.find((x) => x.id === id) || {})[key] || '';
  const sw = (c) =>
    `<span style="display:inline-block;width:14px;height:14px;border-radius:4px;vertical-align:middle;background:${esc(c)}"></span> ${esc(c)}`;
  const EQ = () => TT.eqList(D).map((e) => [e.key, e.label]);
  const dup = (list, key, v, self) => list.some((x) => x !== self && x[key] === v);

  /* ---- リソース定義 ---- */
  const R = {
    companies: {
      label: '鉄道会社',
      list: () => D.companies,
      title: (c) => c.name,
      cols: [
        ['会社名', (c) => esc(c.name)],
        ['色', (c) => sw(c.color)],
        ['公式サイト', (c) => esc(c.website || '')],
      ],
      fields: [
        { k: 'name', l: '会社名', req: 1 },
        { k: 'color', l: '色 (空欄で自動設定)', ph: '#RRGGBB' },
        { k: 'website', l: '公式サイト', ph: 'https://' },
      ],
      load: (c) => ({ name: c.name, color: c.color, website: c.website || '' }),
      save(v, c) {
        if (dup(D.companies, 'name', v.name, c)) return '同じ名前の会社があります';
        if (v.color && !TT.isHex(v.color)) return '色は #RRGGBB 形式で入力してください';
        const item = c || { id: TT.mkId('co', v.name + Date.now()), website: '' };
        Object.assign(item, {
          name: v.name,
          color: v.color || TT.companyColor(v.name),
          website: v.website,
        });
        if (!c) D.companies.push(item);
      },
      remove(c) {
        D.lines.filter((l) => l.companyId === c.id).forEach((l) => R.lines.remove(l));
        D.links.forEach((l) => l.companyId === c.id && (l.companyId = null));
        D.companies = D.companies.filter((x) => x !== c);
      },
    },
    lines: {
      label: '路線',
      list: () => D.lines,
      title: (l) => l.name,
      cols: [
        ['路線名', (l) => esc(l.name)],
        ['会社', (l) => esc(nameOf(D.companies, l.companyId))],
        ['色', (l) => sw(l.color)],
        ['駅数', (l) => l.stations.length + (l.isLoop ? ' (環状)' : '')],
      ],
      fields: () => [
        { k: 'name', l: '路線名', req: 1 },
        {
          k: 'companyId',
          l: '鉄道会社',
          t: 'select',
          req: 1,
          opts: D.companies.map((c) => [c.id, c.name]),
        },
        { k: 'color', l: '色 (空欄で会社・路線に合わせて自動設定)', ph: '#RRGGBB' },
        { k: 'isLoop', l: '環状線', t: 'bool' },
        {
          k: 'stations',
          l: '駅リスト (順番に、カンマか改行区切り。「駅名:次駅までの分」)',
          t: 'textarea',
          rows: 6,
          req: 1,
          ph: '東京:3,品川:2,新宿',
        },
      ],
      load: (l) => ({
        name: l.name,
        companyId: l.companyId,
        color: l.color,
        isLoop: l.isLoop,
        stations: TT.formatStationList(D, l),
      }),
      save(v, l) {
        if (v.color && !TT.isHex(v.color)) return '色は #RRGGBB 形式で入力してください';
        const items = TT.parseStationList(v.stations);
        if (items.length < 2) return '駅は2つ以上入力してください';
        if (new Set(items.map((i) => i.name)).size !== items.length)
          return '同じ駅が重複しています';
        const company = D.companies.find((c) => c.id === v.companyId);
        if (!company) return '鉄道会社を選択してください';
        const item = l || { id: TT.mkId('ln', company.name + v.name + Date.now()), stations: [] };
        item.name = v.name;
        item.companyId = company.id;
        item.isLoop = !!v.isLoop;
        item.color = v.color || TT.lineColor(v.name, company.color);
        TT.setLineStations(D, item, items);
        if (!l) D.lines.push(item);
      },
      remove(l) {
        const ids = new Set(D.trains.filter((t) => t.lineId === l.id).map((t) => t.id));
        D.trains = D.trains.filter((t) => !ids.has(t.id));
        D.timetables = D.timetables.filter((t) => t[1] !== l.id);
        D.lines = D.lines.filter((x) => x !== l);
      },
    },
    stations: {
      label: '駅',
      list: () => [...D.stations].sort((a, b) => a.name.localeCompare(b.name, 'ja')),
      title: (s) => s.name,
      cols: [
        ['駅名', (s) => esc(s.name)],
        ['読み', (s) => esc(s.nameKana || '')],
        [
          '路線',
          (s) =>
            esc(
              D.lines
                .filter((l) => l.stations.some((x) => x.stationId === s.id))
                .map((l) => l.name)
                .join(' / '),
            ),
        ],
      ],
      fields: [
        { k: 'name', l: '駅名', req: 1 },
        { k: 'nameKana', l: '読み (ひらがな)' },
        { k: 'transferMin', l: '標準乗換時間 (分・空欄なら自動)' },
      ],
      load: (s) => ({
        name: s.name,
        nameKana: s.nameKana || '',
        transferMin: s.transferMin ? String(s.transferMin) : '',
      }),
      save(v, s) {
        if (dup(D.stations, 'name', v.name, s))
          return '同じ名前の駅があります (乗換は同名の駅で接続されます)';
        if (v.transferMin && !(+v.transferMin >= 1 && +v.transferMin <= 60))
          return '標準乗換時間は 1〜60 の数字で入力してください';
        const item = s || { id: TT.mkId('st', v.name + Date.now()) };
        Object.assign(item, {
          name: v.name,
          nameKana: v.nameKana,
          transferMin: +v.transferMin || null,
        });
        if (!s) D.stations.push(item);
      },
      remove(s) {
        D.lines.forEach((l) => (l.stations = l.stations.filter((x) => x.stationId !== s.id)));
        D.trains.forEach((t) => (t.stops = t.stops.filter((x) => x.stationId !== s.id)));
        D.timetables = D.timetables.filter((t) => t[0] !== s.id);
        D.stations = D.stations.filter((x) => x !== s);
      },
    },
    equipment: {
      label: '設備',
      list: () => (D.equipment = D.equipment ? D.equipment : TT.eqList(D).map((e) => ({ ...e }))),
      title: (e) => e.label,
      cols: [
        ['アイコン', (e) => esc(e.icon)],
        ['設備名', (e) => esc(e.label)],
        ['付いている列車', (e) => D.trains.filter((t) => t.equipment && t.equipment[e.key]).length],
      ],
      fields: [
        { k: 'label', l: '設備名 (例: ベビーカースペース)', req: 1 },
        { k: 'icon', l: 'アイコン (絵文字 1 文字)', ph: '👶' },
      ],
      load: (e) => ({ label: e.label, icon: e.icon || '' }),
      save(v, e) {
        const list = R.equipment.list();
        if (dup(list, 'label', v.label, e)) return '同じ名前の設備があります';
        const item = e || { key: TT.mkId('eq', v.label + Date.now()) };
        Object.assign(item, { label: v.label, icon: v.icon || '▫️' });
        if (!e) list.push(item);
      },
      remove(e) {
        D.equipment = R.equipment.list().filter((x) => x !== e);
        D.trains.forEach((t) => t.equipment && delete t.equipment[e.key]);
      },
    },
    trains: {
      label: '列車',
      list: () => [...D.trains].sort((a, b) => TT.numCmp(a.number, b.number)),
      match: (t, kw) => TT.trainMatches(D, t, kw),
      title: (t) => t.number,
      cols: [
        ['列車番号', (t) => esc(t.number)],
        [
          '運転日',
          (t) =>
            t.temporary
              ? `<span class="chip" style="background:#d97706">臨時</span> ${esc((t.runDates || []).join(', '))}`
              : TT.DAY_LABEL[t.days ?? 2],
        ],
        ['路線', (t) => esc(nameOf(D.lines, t.lineId))],
        ['種別', (t) => esc(nameOf(D.types, t.typeId))],
        ['行先', (t) => esc(t.destination)],
        ['編成', (t) => esc(t.formation || '')],
        ['停車駅', (t) => t.stops.length],
      ],
      fields: () => [
        { k: 'number', l: '列車番号', req: 1 },
        { k: 'name', l: '列車名' },
        { k: 'lineId', l: '路線', t: 'select', req: 1, opts: D.lines.map((l) => [l.id, l.name]) },
        {
          k: 'typeName',
          l: '種別 (例: 普通 / 急行。無ければ新規作成)',
          req: 1,
          list: D.types.map((t) => t.name),
        },
        { k: 'destination', l: '行先', req: 1 },
        {
          k: 'days',
          l: '曜日',
          t: 'select',
          req: 1,
          opts: [
            ['2', '毎日'],
            ['0', '平日'],
            ['1', '土休日'],
          ],
        },
        { k: 'temporary', l: '臨時列車 (チェックすると運行日が必須)', t: 'bool' },
        {
          k: 'runDates',
          l: '運行日 (臨時のとき必須。1行または , 区切りで 2026-12-24 の形式)',
          t: 'textarea',
          rows: 2,
          ph: '2026-12-24, 2026-12-25',
        },
        { k: 'formation', l: '編成番号' },
        { k: 'operation', l: '運用番号' },
        { k: 'depot', l: '所属' },
        { k: 'vehicleModel', l: '車両形式' },
        ...EQ().map(([k, l]) => ({ k: `eq_${k}`, l, t: 'bool' })),
        {
          k: 'seats',
          l: '席番表 (1行ごとに「号車,区分,列数,配列」例: 1,自由席,17,ABC|DE。通路は | )',
          t: 'textarea',
          rows: 4,
          ph: '1,自由席,17,ABC|DE\n10,グリーン車,12,AB|CD',
        },
        {
          k: 'stops',
          l: '停車駅 (1行ごとに「駅名,到着,発車,のりば」)',
          t: 'textarea',
          rows: 7,
          ph: '東京,,08:00,1\n品川,08:07,08:08,2',
          extra: 'train-gen',
        },
      ],
      load: (t) => ({
        number: t.number,
        name: t.name || '',
        lineId: t.lineId,
        typeName: nameOf(D.types, t.typeId),
        destination: t.destination,
        days: String(t.days ?? 2),
        temporary: !!t.temporary,
        runDates: (t.runDates || []).join(', '),
        formation: t.formation || '',
        operation: t.operation || '',
        depot: t.depot || '',
        vehicleModel: t.vehicleModel || '',
        ...Object.fromEntries(EQ().map(([k]) => [`eq_${k}`, !!(t.equipment && t.equipment[k])])),
        seats: TT.formatSeats(t.seats),
        stops: t.stops
          .map((s) =>
            [
              nameOf(D.stations, s.stationId),
              s.arrival || '',
              s.departure || '',
              s.platform || '',
            ].join(','),
          )
          .join('\n'),
      }),
      save(v, t) {
        if (dup(D.trains, 'number', v.number, t)) return '同じ列車番号があります';
        const stops = [];
        for (const [i, row] of v.stops
          .split('\n')
          .map((x) => x.trim())
          .filter(Boolean)
          .entries()) {
          const [name, arr, dep, plat] = row.split(/[,、\t]/).map((x) => x.trim());
          if (!name) return `停車駅 ${i + 1}行目: 駅名が必要です`;
          if ((arr && !TT.normTime(arr)) || (dep && !TT.normTime(dep)))
            return `停車駅 ${i + 1}行目: 時刻は 08:05 の形式で入力してください`;
          stops.push({
            stationId: TT.ensureStation(D, name).id,
            arrival: TT.normTime(arr) || null,
            departure: TT.normTime(dep) || null,
            platform: plat || null,
          });
        }
        const sp = TT.parseSeats(v.seats);
        if (sp.error) return sp.error;
        const rd = TT.parseDates(v.runDates);
        if (rd.bad.length) return `運行日の形式が正しくありません: ${rd.bad.join(', ')}`;
        if (v.temporary && !rd.dates.length) return '臨時列車は運行日を必ず入力してください';
        const item = t || { id: TT.mkId('tr', v.number + Date.now()) };
        Object.assign(item, {
          number: v.number,
          name: v.name || null,
          lineId: v.lineId,
          typeId: TT.ensureType(D, v.typeName).id,
          destination: v.destination,
          days: +v.days === 0 || +v.days === 1 ? +v.days : 2,
          temporary: !!v.temporary,
          runDates: v.temporary ? rd.dates : [],
          formation: v.formation || null,
          operation: v.operation || null,
          depot: v.depot || null,
          vehicleModel: v.vehicleModel || null,
          equipment: Object.fromEntries(EQ().map(([k]) => [k, !!v[`eq_${k}`]])),
          seats: sp.seats,
          stops,
        });
        if (!t) D.trains.push(item);
      },
      remove(t) {
        D.trains = D.trains.filter((x) => x !== t);
      },
    },
    formations: {
      label: '編成',
      list: () => D.formations,
      title: (f) => f.number,
      cols: [
        ['編成番号', (f) => esc(f.number)],
        ['形式', (f) => esc(f.model)],
        ['製造年', (f) => esc(f.builtYear ?? '')],
        ['所属区所', (f) => esc(f.depot || '')],
        ['両数', (f) => f.cars],
      ],
      fields: [
        { k: 'number', l: '編成番号', req: 1 },
        { k: 'model', l: '形式', req: 1 },
        { k: 'builtYear', l: '製造年', t: 'number' },
        { k: 'depot', l: '所属区所' },
        { k: 'cars', l: '両数', t: 'number' },
      ],
      load: (f) => ({
        number: f.number,
        model: f.model,
        builtYear: f.builtYear ?? '',
        depot: f.depot || '',
        cars: f.cars,
      }),
      save(v, f) {
        if (dup(D.formations, 'number', v.number, f)) return '同じ編成番号があります';
        const item = f || {};
        Object.assign(item, {
          number: v.number,
          model: v.model,
          builtYear: v.builtYear ? +v.builtYear : null,
          depot: v.depot,
          cars: +v.cars || 1,
        });
        if (!f) D.formations.push(item);
      },
      remove(f) {
        D.trains.forEach((t) => t.formation === f.number && (t.formation = null));
        D.formations = D.formations.filter((x) => x !== f);
      },
    },
    types: {
      label: '種別',
      list: () => D.types,
      title: (t) => t.name,
      cols: [
        ['種別名', (t) => esc(t.name)],
        ['色', (t) => sw(t.color)],
        ['使用列車', (t) => D.trains.filter((x) => x.typeId === t.id).length],
      ],
      fields: [
        { k: 'name', l: '種別名', req: 1 },
        { k: 'color', l: '色 (空欄で自動)', ph: '#RRGGBB' },
      ],
      load: (t) => ({ name: t.name, color: t.color }),
      save(v, t) {
        if (dup(D.types, 'name', v.name, t)) return '同じ種別があります';
        if (v.color && !TT.isHex(v.color)) return '色は #RRGGBB 形式で入力してください';
        const item = t || { id: TT.mkId('ty', v.name + Date.now()) };
        Object.assign(item, { name: v.name, color: v.color || TT.typeColor(v.name) });
        if (!t) D.types.push(item);
      },
      remove(t) {
        if (D.trains.some((x) => x.typeId === t.id)) return '使用中の列車があるため削除できません';
        D.types = D.types.filter((x) => x !== t);
      },
    },
    links: {
      label: 'リンク',
      list: () => D.links,
      title: (l) => l.title,
      cols: [
        ['タイトル', (l) => esc(l.title)],
        ['URL', (l) => esc(l.url)],
        ['分類', (l) => esc(l.category)],
        ['会社', (l) => esc(nameOf(D.companies, l.companyId))],
      ],
      fields: () => [
        { k: 'title', l: 'タイトル', req: 1 },
        { k: 'url', l: 'URL', req: 1, ph: 'https://' },
        { k: 'category', l: '分類', list: ['運行情報', '時刻表', 'その他'] },
        {
          k: 'companyId',
          l: '会社',
          t: 'select',
          opts: [['', '(指定なし)'], ...D.companies.map((c) => [c.id, c.name])],
        },
      ],
      load: (l) => ({
        title: l.title,
        url: l.url,
        category: l.category,
        companyId: l.companyId || '',
      }),
      save(v, l) {
        if (!/^https?:\/\//.test(v.url)) return 'URL は http:// か https:// で始めてください';
        const item = l || {};
        Object.assign(item, {
          title: v.title,
          url: v.url,
          category: v.category || '運行情報',
          companyId: v.companyId || null,
        });
        if (!l) D.links.push(item);
      },
      remove(l) {
        D.links = D.links.filter((x) => x !== l);
      },
    },
    announcements: {
      label: 'お知らせ',
      list: () => D.announcements,
      title: (a) => a.title,
      cols: [
        ['日付', (a) => esc(a.date)],
        ['タイトル', (a) => esc(a.title)],
      ],
      fields: [
        { k: 'title', l: 'タイトル', req: 1 },
        { k: 'body', l: '本文', t: 'textarea', rows: 4 },
        { k: 'date', l: '日付', t: 'date' },
      ],
      load: (a) => ({ title: a.title, body: a.body, date: a.date }),
      save(v, a) {
        const item = a || {};
        Object.assign(item, {
          title: v.title,
          body: v.body,
          date: v.date || new Date().toISOString().slice(0, 10),
        });
        if (!a) D.announcements.unshift(item);
      },
      remove(a) {
        D.announcements = D.announcements.filter((x) => x !== a);
      },
    },
  };

  /* ---- 共通UI ---- */
  const fieldsOf = (r) => (typeof r.fields === 'function' ? r.fields() : r.fields);
  function fieldHtml(f, v) {
    const val = v[f.k] ?? '';
    const id = `f_${f.k}`;
    const lab = `<label for="${id}" class="muted">${esc(f.l)}${f.req ? ' *' : ''}</label>`;
    if (f.t === 'bool')
      return `<label class="chk"><input type="checkbox" name="${f.k}" ${val ? 'checked' : ''} /> ${esc(f.l)}</label>`;
    if (f.t === 'select')
      return `<div>${lab}<select class="field" id="${id}" name="${f.k}" ${f.req ? 'required' : ''}>${f.req ? '<option value="">選択してください</option>' : ''}${options(f.opts, val)}</select></div>`;
    if (f.t === 'textarea')
      return `<div>${lab}<textarea class="field" id="${id}" name="${f.k}" rows="${f.rows || 3}" placeholder="${esc(f.ph || '')}" ${f.req ? 'required' : ''}>${esc(val)}</textarea>${f.extra === 'train-gen' ? genHtml() : ''}</div>`;
    const dl = f.list
      ? `<datalist id="dl_${f.k}">${f.list.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>`
      : '';
    return `<div>${lab}<input class="field" id="${id}" name="${f.k}" type="${f.t || 'text'}" value="${esc(val)}" placeholder="${esc(f.ph || '')}" ${f.list ? `list="dl_${f.k}"` : ''} ${f.req ? 'required' : ''} />${dl}</div>`;
  }
  const genHtml = () =>
    `<div class="row" style="margin-top:6px"><select class="field" id="gen_dir"><option value="down">路線の駅順</option><option value="up">逆順</option></select><input class="field" id="gen_start" type="time" value="08:00" /><button type="button" class="icon" style="width:auto;padding:0 12px" id="gen_btn">路線から自動作成</button></div>`;

  let dlg;
  function openForm(key, item, rerender) {
    const r = R[key];
    const fields = fieldsOf(r);
    const v = item
      ? r.load(item)
      : Object.fromEntries(
          fields.map((f) => [
            f.k,
            f.t === 'bool'
              ? false
              : f.k === 'date'
                ? new Date().toISOString().slice(0, 10)
                : f.k === 'days'
                  ? '2'
                  : f.k === 'category'
                    ? '運行情報'
                    : f.k === 'cars'
                      ? 8
                      : '',
          ]),
        );
    dlg ||= Object.assign(document.createElement('dialog'), { className: 'dlg' });
    document.body.appendChild(dlg);
    dlg.innerHTML = `<form method="dialog" id="adminform"><h2>${esc(r.label)}を${item ? '編集' : '追加'}</h2>
      <div class="formgrid">${fields.map((f) => fieldHtml(f, v)).join('')}</div>
      <p class="err" id="formerr" role="alert"></p>
      <div class="row"><button type="button" class="icon" style="width:auto" id="cancel">キャンセル</button><button class="go">保存</button></div></form>`;
    dlg.showModal();
    dlg.querySelector('#cancel').onclick = () => dlg.close();
    const gen = dlg.querySelector('#gen_btn');
    if (gen)
      gen.onclick = () => {
        const f = dlg.querySelector('#adminform');
        const line = D.lines.find((l) => l.id === f.lineId.value);
        if (!line)
          return (dlg.querySelector('#formerr').textContent = '先に路線を選択してください');
        const stops = TT.generateTrain(D, {
          lineId: line.id,
          dir: dlg.querySelector('#gen_dir').value,
          start: dlg.querySelector('#gen_start').value,
        });
        f.stops.value = stops
          .map((s) =>
            [
              nameOf(D.stations, s.stationId),
              s.arrival || '',
              s.departure || '',
              s.platform || '',
            ].join(','),
          )
          .join('\n');
        if (!f.destination.value)
          f.destination.value = nameOf(D.stations, stops[stops.length - 1].stationId);
      };
    dlg.querySelector('#adminform').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const vals = {};
      for (const f of fields)
        vals[f.k] = f.t === 'bool' ? fd.has(f.k) : String(fd.get(f.k) ?? '').trim();
      const err = r.save(vals, item);
      if (err) return (dlg.querySelector('#formerr').textContent = err);
      if (key === 'trains') TT.timetableFromTrains(D);
      await commit();
      dlg.close();
      rerender();
    };
  }

  function resourcePage(app, key, q) {
    const r = R[key];
    const kw = (q.get('q') || '').toLowerCase();
    const all = r.list();
    const list = all.filter((x) =>
      r.match
        ? r.match(x, kw)
        : !kw ||
          JSON.stringify(x).toLowerCase().includes(kw) ||
          r.title(x).toLowerCase().includes(kw),
    );
    const shown = list.slice(0, 100);
    const rerender = () => render(app, [key], q);
    app.querySelector('#adminbody').innerHTML = `<div class="row" style="margin-bottom:10px">
        <input class="field" id="adminq" type="search" placeholder="${key === 'trains' ? '列車番号・行先・路線・鉄道会社・設備で検索' : `${esc(r.label)}を検索`}" value="${esc(q.get('q') || '')}" />
        <button class="go" id="addbtn" style="flex:0 0 auto">＋ 追加</button></div>
      <div class="card" style="overflow-x:auto"><table><tr>${r.cols.map((c) => `<th>${c[0]}</th>`).join('')}<th></th></tr>
      ${shown.map((x, i) => `<tr>${r.cols.map((c) => `<td>${c[1](x)}</td>`).join('')}<td style="white-space:nowrap"><button class="fav" data-edit="${i}">編集</button> <button class="fav" data-del="${i}">削除</button></td></tr>`).join('')}</table>
      <p class="muted">${list.length}件${list.length > 100 ? ' (先頭100件を表示。検索で絞り込めます)' : ''}</p></div>`;
    app.querySelector('#addbtn').onclick = () => openForm(key, null, rerender);
    app.querySelector('#adminq').onchange = (e) =>
      (location.hash = `#/admin/${key}?q=${encodeURIComponent(e.target.value)}`);
    app
      .querySelectorAll('[data-edit]')
      .forEach((b) => (b.onclick = () => openForm(key, shown[+b.dataset.edit], rerender)));
    app.querySelectorAll('[data-del]').forEach(
      (b) =>
        (b.onclick = async () => {
          const x = shown[+b.dataset.del];
          if (
            !confirm(`「${r.title(x)}」を削除しますか?\n関連するデータも削除される場合があります。`)
          )
            return;
          const err = r.remove(x);
          if (err) return alert(err);
          if (key === 'trains') TT.timetableFromTrains(D);
          await commit();
          rerender();
        }),
    );
  }

  const say = (html) => (document.querySelector('#adminmsg').innerHTML = html);

  /* ---- データ管理: 収録データ総数 ---- */
  function dataPage(app) {
    const n = (l) => l.length.toLocaleString();
    app.querySelector('#adminbody').innerHTML = `
      <div class="card"><b>収録データ総数</b>
        <div class="stat" style="flex-wrap:wrap">
          <div><b>${n(D.companies)}</b><span class="muted">会社</span></div><div><b>${n(D.lines)}</b><span class="muted">路線</span></div>
          <div><b>${n(D.stations)}</b><span class="muted">駅</span></div><div><b>${n(D.trains)}</b><span class="muted">列車</span></div>
          <div><b>${n(D.formations)}</b><span class="muted">編成</span></div><div><b>${n(TT.eqList(D))}</b><span class="muted">設備</span></div>
          <div><b>${n(D.timetables)}</b><span class="muted">時刻表行</span></div></div></div>`;
  }

  /* ---- 時刻表: 列車の発車時刻から自動作成 ---- */
  function timetablePage(app) {
    const rows = {};
    D.timetables.forEach((t) => {
      const k = `${t[1]}|${t[2]}`;
      rows[k] = (rows[k] || 0) + 1;
    });
    app.querySelector('#adminbody').innerHTML = `
      <div class="card"><b>列車の発車時刻から時刻表を作成</b>
        <p class="muted">「列車」タブに登録した各列車の停車駅の発車時刻を、駅時刻表に反映します。列車を追加・編集・削除したときも自動で更新されます。列車のある路線の時刻表は、列車の内容に置き換わります。</p>
        <div class="row"><button class="go" id="ttbuild">列車から時刻表を作成</button></div></div>
      <div id="adminmsg" role="status"></div>
      <div class="card"><b>登録済みの時刻表</b><table><tr><th>路線</th><th>種別</th><th>行数</th></tr>
        ${
          Object.entries(rows)
            .map(([k, n]) => {
              const [l, t] = k.split('|');
              return `<tr><td>${esc(nameOf(D.lines, l))}</td><td>${esc(nameOf(D.types, t))}</td><td>${n.toLocaleString()}</td></tr>`;
            })
            .join('') || '<tr><td colspan="3" class="muted">なし</td></tr>'
        }</table></div>`;
    app.querySelector('#ttbuild').onclick = async () => {
      const count = TT.timetableFromTrains(D);
      await commit();
      timetablePage(app);
      say(`<div class="card">${count.toLocaleString()}行の時刻表を作成しました。</div>`);
    };
  }

  function render(app, parts, q) {
    const key = parts[0] || '';
    app.innerHTML = `<h1>管理</h1>
      <nav class="subnav" aria-label="管理メニュー">${TABS.map(([k, l]) => `<a href="#/admin${k ? `/${k}` : ''}" class="${k === key ? 'on' : ''}">${l}</a>`).join('')}</nav>
      <div id="adminbody"></div>`;
    if (R[key]) resourcePage(app, key, q);
    else if (key === 'timetable') timetablePage(app);
    else dataPage(app);
  }

  return { render };
})();
