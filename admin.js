/* 管理画面: データの追加・編集・削除 / Excel 取込・書出
 * 編集内容は IndexedDB に保存 (このブラウザ内のみ)。公開データへ反映するには
 * 「JSONを書き出す」で得た data.json を docs/ に置いて commit する。 */
const Admin = (() => {
  const TABS = [
    ['', 'データ管理'],
    ['bulk', '一括入力'],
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
      ],
      load: (s) => ({ name: s.name, nameKana: s.nameKana || '' }),
      save(v, s) {
        if (dup(D.stations, 'name', v.name, s))
          return '同じ名前の駅があります (乗換は同名の駅で接続されます)';
        const item = s || { id: TT.mkId('st', v.name + Date.now()) };
        Object.assign(item, v);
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
      list: () => D.trains,
      title: (t) => t.number,
      cols: [
        ['列車番号', (t) => esc(t.number)],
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
        const item = t || { id: TT.mkId('tr', v.number + Date.now()) };
        Object.assign(item, {
          number: v.number,
          name: v.name || null,
          lineId: v.lineId,
          typeId: TT.ensureType(D, v.typeName).id,
          destination: v.destination,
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
      await commit();
      dlg.close();
      rerender();
    };
  }

  function resourcePage(app, key, q) {
    const r = R[key];
    const kw = (q.get('q') || '').toLowerCase();
    const all = r.list();
    const list = all.filter(
      (x) =>
        !kw ||
        JSON.stringify(x).toLowerCase().includes(kw) ||
        r.title(x).toLowerCase().includes(kw),
    );
    const shown = list.slice(0, 100);
    const rerender = () => render(app, [key], q);
    app.querySelector('#adminbody').innerHTML = `<div class="row" style="margin-bottom:10px">
        <input class="field" id="adminq" type="search" placeholder="${esc(r.label)}を検索" value="${esc(q.get('q') || '')}" />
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
          await commit();
          rerender();
        }),
    );
  }

  /* ---- データ管理 (Excel / JSON) ---- */
  const download = (blob, name) => {
    const a = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(blob),
      download: name,
    });
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(a.href);
    }, 4000);
  };
  const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const saveXlsx = (build, name) => {
    try {
      if (typeof XLSX === 'undefined')
        throw new Error('Excel ライブラリが読み込めていません。再読み込みしてください。');
      const out = XLSX.write(build(), { bookType: 'xlsx', type: 'array' });
      download(new Blob([out], { type: XLSX_MIME }), name);
      say(`<div class="card">「${name}」をダウンロードしました。</div>`);
    } catch (e) {
      say(`<div class="card err">ダウンロードに失敗しました: ${e.message}</div>`);
    }
  };
  const say = (html) => (document.querySelector('#adminmsg').innerHTML = html);

  function dataPage(app) {
    const n = (l) => l.length.toLocaleString();
    app.querySelector('#adminbody').innerHTML = `
      <div class="card"><b>収録データ</b>${D.edited ? ' <span class="chip" style="background:#d97706">このブラウザで編集済み</span>' : ''}
        <div class="stat" style="flex-wrap:wrap">
          <div><b>${n(D.companies)}</b><span class="muted">会社</span></div><div><b>${n(D.lines)}</b><span class="muted">路線</span></div>
          <div><b>${n(D.stations)}</b><span class="muted">駅</span></div><div><b>${n(D.trains)}</b><span class="muted">列車</span></div>
          <div><b>${n(D.timetables)}</b><span class="muted">時刻表行</span></div></div></div>
      <div class="card"><b>Excel でデータを追加・更新</b> <span class="muted">(ダウンロードできない場合は「一括入力」タブか各タブの追加フォームを使用)</span>
        <ol class="muted"><li>「テンプレートを入手」で入力用 Excel をダウンロード (記入例つき)</li>
        <li>Excel に路線・駅・列車・時刻表などを入力して保存</li><li>「Excelを取り込む」で読み込み (同名は上書き、無ければ追加)</li></ol>
        <div class="row"><button class="go" id="b-tpl">テンプレートを入手</button>
        <label class="go filebtn">Excelを取り込む<input type="file" id="b-xlsx" accept=".xlsx,.xls,.csv" hidden /></label>
        <button class="go" id="b-exp">現在のデータをExcelに書き出す</button></div></div>
      <div id="adminmsg" role="status"></div>
      <div class="card"><b>JSON / 初期化</b>
        <p class="muted">編集内容はこのブラウザにだけ保存されます。サイトに公開するには「JSONを書き出す」で得た <code>data.json</code> を GitHub の <code>docs/</code> に置き換えて commit してください。</p>
        <div class="row"><button class="go" id="b-json">JSONを書き出す</button>
        <label class="go filebtn">JSONを読み込む<input type="file" id="b-jin" accept=".json" hidden /></label>
        <button class="fav" id="b-reset" style="flex:0 0 auto">初期データに戻す</button></div></div>`;

    const $b = (id) => app.querySelector(id);
    $b('#b-tpl').onclick = () =>
      saveXlsx(() => TT.templateWorkbook(XLSX), 'TrainTrackerJP-template.xlsx');
    $b('#b-exp').onclick = () =>
      saveXlsx(() => TT.exportWorkbook(D, XLSX), 'TrainTrackerJP-data.xlsx');
    $b('#b-json').onclick = () =>
      download(new Blob([JSON.stringify(D)], { type: 'application/json' }), 'data.json');
    $b('#b-xlsx').onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
        const res = TT.importWorkbook(D, XLSX, wb);
        await commit();
        const parts =
          Object.entries(res.counts)
            .map(([k, v]) => `${esc(k)} ${v}件`)
            .join('、') || '取り込めるシートがありませんでした';
        say(
          `<div class="card"><b>取り込み結果</b>: ${parts}${res.warnings.length ? `<ul class="err">${res.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}</div>`,
        );
      } catch (err) {
        say(`<div class="card err">読み込みに失敗しました: ${esc(err.message)}</div>`);
      }
      e.target.value = '';
    };
    $b('#b-jin').onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const next = JSON.parse(await file.text());
        if (!Array.isArray(next.lines) || !Array.isArray(next.stations))
          throw new Error('data.json の形式ではありません');
        D = Object.assign(TT.emptyData(), next);
        await commit();
        render(app, [], new URLSearchParams());
      } catch (err) {
        say(`<div class="card err">${esc(err.message)}</div>`);
      }
    };
    $b('#b-reset').onclick = async () => {
      if (!confirm('このブラウザでの編集内容を破棄して、初期データに戻しますか?')) return;
      await DB.del('data');
      location.reload();
    };
  }

  /* ---- テキスト一括入力 (Excel不要) ---- */
  function bulkPage(app) {
    app.querySelector('#adminbody').innerHTML = `
      <div class="card"><b>路線・駅をまとめて追加</b>
        <p class="muted">1行に1路線。<code>会社名|路線名|駅1:所要分,駅2:所要分,駅3</code> の形式です (所要分は次の駅までの分数。省略可)。末尾に <code>|環状</code> を付けると環状線になります。同名の路線は駅順を上書きし、無い会社・駅は自動で作成され、路線カラーは自動設定されます。</p>
        <textarea class="field" id="bk-lines" rows="7" style="width:100%" placeholder="例:&#10;JR東日本|山手線|東京:2,神田:2,秋葉原|環状&#10;東京メトロ|丸ノ内線|池袋:3,新宿:3,東京"></textarea>
        <div class="row"><button class="go" id="bk-lines-go">追加する</button></div></div>
      <div class="card"><b>設備をまとめて追加</b>
        <p class="muted">1行に1設備。<code>設備名|アイコン</code> (アイコンは絵文字、省略可)。</p>
        <textarea class="field" id="bk-eq" rows="4" style="width:100%" placeholder="例:&#10;ベビーカースペース|👶"></textarea>
        <div class="row"><button class="go" id="bk-eq-go">追加する</button></div></div>
      <div id="adminmsg" role="status"></div>
      <p class="muted">列車・時刻表は「列車」「時刻表」タブ、席番表は列車フォームから入力できます。</p>`;
    const rep = new Set();
    const done = async (n, warns) => {
      D = TT.normalize(D) || D;
      await commit();
      say(
        `<div class="card"><b>${n}件を追加・更新しました。</b>${warns.length ? `<ul class="err">${warns.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}</div>`,
      );
    };
    const split = (id) =>
      app
        .querySelector(id)
        .value.split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
    app.querySelector('#bk-lines-go').onclick = async () => {
      const warns = [];
      let n = 0;
      split('#bk-lines').forEach((l, i) => {
        const [co, name, st, loop] = l.split(/[|｜]/).map((x) => x.trim());
        if (!co || !name || !st)
          return warns.push(`${i + 1}行目: 「会社|路線|駅リスト」の形式で入力してください`);
        const company = TT.ensureCompany(D, co, rep);
        let line = D.lines.find((x) => x.name === name && x.companyId === company.id);
        if (!line) {
          line = {
            id: TT.mkId('ln', co + name),
            name,
            color: '',
            isLoop: false,
            companyId: company.id,
            stations: [],
          };
          D.lines.push(line);
        }
        line.isLoop = /環状|loop/i.test(loop || '');
        line.color = TT.lineColor(name, company.color);
        TT.setLineStations(D, line, TT.parseStationList(st), rep);
        n++;
      });
      await done(n, warns);
    };
    app.querySelector('#bk-eq-go').onclick = async () => {
      D.equipment = [...TT.eqList(D)];
      let n = 0;
      split('#bk-eq').forEach((l) => {
        const [label, icon] = l.split(/[|｜]/).map((x) => x.trim());
        let e = D.equipment.find((x) => x.label === label);
        if (!e) D.equipment.push((e = { key: TT.mkId('eq', label), icon: '', label }));
        if (icon) e.icon = icon;
        n++;
      });
      await done(n, []);
    };
  }

  /* ---- 時刻表の自動生成 ---- */
  function timetablePage(app) {
    const rows = {};
    D.timetables.forEach((t) => {
      const k = `${t[1]}|${t[2]}`;
      rows[k] = (rows[k] || 0) + 1;
    });
    app.querySelector('#adminbody').innerHTML = `
      <div class="card"><b>時刻表を自動生成</b>
        <p class="muted">始発〜終発を一定間隔で並べた時刻表を、路線の駅間所要時間から作ります。同じ 路線・種別・曜日 の既存データは置き換わります。実際のダイヤは Excel の「時刻表」シートで取り込んでください。</p>
        <form id="genform" class="formgrid">
          <select class="field" name="lineId" required><option value="">路線を選択</option>${options(
            D.lines.map((l) => [l.id, l.name]),
            '',
          )}</select>
          <input class="field" name="typeName" list="dl_types" placeholder="種別 (例: 普通)" value="普通" required />
          <datalist id="dl_types">${D.types.map((t) => `<option value="${esc(t.name)}">`).join('')}</datalist>
          <select class="field" name="day"><option value="2">毎日</option><option value="0">平日</option><option value="1">土休日</option></select>
          <select class="field" name="dir"><option value="both">上下とも</option><option value="down">下りのみ</option><option value="up">上りのみ</option></select>
          <label class="muted">始発<input class="field" type="time" name="from" value="05:00" /></label>
          <label class="muted">終発<input class="field" type="time" name="to" value="23:30" /></label>
          <label class="muted">間隔(分)<input class="field" type="number" name="interval" min="1" max="120" value="10" /></label>
          <button class="go">生成</button></form></div>
      <div id="adminmsg" role="status"></div>
      <div class="card"><b>登録済みの時刻表</b><table><tr><th>路線</th><th>種別</th><th>行数</th><th></th></tr>
        ${
          Object.entries(rows)
            .map(([k, n]) => {
              const [l, t] = k.split('|');
              return `<tr><td>${esc(nameOf(D.lines, l))}</td><td>${esc(nameOf(D.types, t))}</td><td>${n.toLocaleString()}</td><td><button class="fav" data-del="${k}">削除</button></td></tr>`;
            })
            .join('') || '<tr><td colspan="4" class="muted">なし</td></tr>'
        }</table></div>`;
    app.querySelector('#genform').onsubmit = async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      const from = TT.toMin(TT.normTime(f.from));
      const to = TT.toMin(TT.normTime(f.to));
      if (from === null || to === null || to < from)
        return say('<div class="card err">始発・終発を確認してください</div>');
      const count = TT.generateTimetable(D, {
        lineId: f.lineId,
        typeId: TT.ensureType(D, f.typeName).id,
        day: +f.day,
        dir: f.dir,
        from,
        to,
        interval: +f.interval,
      });
      await commit();
      timetablePage(app);
      say(`<div class="card">${count.toLocaleString()}行を生成しました。</div>`);
    };
    app.querySelectorAll('[data-del]').forEach(
      (b) =>
        (b.onclick = async () => {
          const [l, t] = b.dataset.del.split('|');
          if (!confirm('この路線・種別の時刻表を削除しますか?')) return;
          D.timetables = D.timetables.filter((x) => !(x[1] === l && x[2] === t));
          await commit();
          timetablePage(app);
        }),
    );
  }

  function render(app, parts, q) {
    const key = parts[0] || '';
    app.innerHTML = `<h1>管理</h1>
      <nav class="subnav" aria-label="管理メニュー">${TABS.map(([k, l]) => `<a href="#/admin${k ? `/${k}` : ''}" class="${k === key ? 'on' : ''}">${l}</a>`).join('')}</nav>
      <div id="adminbody"></div>`;
    if (R[key]) resourcePage(app, key, q);
    else if (key === 'timetable') timetablePage(app);
    else if (key === 'bulk') bulkPage(app);
    else dataPage(app);
  }

  return { render };
})();
