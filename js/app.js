/* 旧暦カレンダーの画面表示 */
(function () {
  'use strict';
  const K = window.Koyomi;
  const STORAGE_KEY = 'kyureki.showSolar';

  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  const state = { k: 0, selected: 0, today: K.today() };

  /* ---------- 部品 ---------- */

  // 月の形（月齢から欠け方を描く）
  function moonSvg(age) {
    const p = (((age / 29.530588853) % 1) + 1) % 1;
    const r = 10;
    const c = Math.cos(2 * Math.PI * p);
    const rx = (Math.abs(c) * r).toFixed(2);
    const outer = p < 0.5 ? 1 : 0;
    const inner = c > 0 ? 1 - outer : outer;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '-11 -11 22 22');
    svg.setAttribute('class', 'moon');
    svg.setAttribute('aria-hidden', 'true');
    const disk = document.createElementNS(ns, 'circle');
    disk.setAttribute('r', r);
    disk.setAttribute('class', 'moon-dark');
    const lit = document.createElementNS(ns, 'path');
    lit.setAttribute('d', `M0,${-r} A${r},${r} 0 0 ${outer} 0,${r} A${rx},${r} 0 0 ${inner} 0,${-r} Z`);
    lit.setAttribute('class', 'moon-lit');
    svg.append(disk, lit);
    return svg;
  }

  const solarText = (g, withYear) =>
    (withYear ? `${g.y}年` : '') + `${g.m}月${g.d}日（${K.DOW[g.dow]}）`;
  const dayLabel = (d) => (d === 1 ? '朔日' : K.kanjiNum(d) + '日');

  /* ---------- 描画 ---------- */

  function renderTitle(m) {
    const title = $('month-title');
    title.replaceChildren();
    const year = el('div', 'title-year', `${K.eraOf(m.year)}（${K.yearKanshi(m.year)}）`);
    const main = el('div', 'title-main');
    main.append(
      el('span', 'title-month', K.monthLabel(m)),
      el('span', 'title-wafu', (m.leap ? '閏' : '') + K.WAFU[m.month - 1]),
      el('span', 'title-size ' + (m.length === 30 ? 'is-long' : 'is-short'), m.length === 30 ? '大' : '小'),
    );
    const s = K.fromJdn(m.start), e = K.fromJdn(m.start + m.length - 1);
    const range = el('div', 'title-range solar',
      `${s.y}年${s.m}月${s.d}日 〜 ${e.y !== s.y ? e.y + '年' : ''}${e.m}月${e.d}日`);
    title.append(year, main, range);
  }

  function dayCell(info) {
    const cell = el('button', 'day');
    cell.type = 'button';
    cell.dataset.jdn = info.jdn;
    if (info.jdn === state.today) cell.classList.add('is-today');
    if (info.jdn === state.selected) cell.classList.add('is-selected');
    if (info.season.sekkiBegins) cell.classList.add('has-sekki');
    if (info.events.length) cell.classList.add('has-event');

    cell.append(el('span', 'day-num', K.kanjiNum(info.lunar.day)));
    // 月の形は六曜の行の右端に置く（2桁の日付と横に並べると幅が足りないため）
    const rokuyo = el('span', 'day-rokuyo');
    rokuyo.append(el('span', null, info.rokuyo), moonSvg(info.moonAge));
    cell.append(rokuyo);
    // 十干は列の見出しに出すので、マスには十二支を出す（狭い画面では十干も出す）
    // 甲子・庚申・己巳の日は干支を2文字とも出して印を付ける
    const kanshi = el('span', 'day-kanshi' + (info.kanshiDay ? ' is-marked' : ''));
    kanshi.append(el('span', 'day-stem', info.kanshi[0]), el('span', 'day-branch', info.kanshi[1]));
    cell.append(kanshi);
    // 行数を固定して、内容の有無でマスの高さが変わらないようにする
    const s = info.season;
    cell.append(el('span', 'day-term' + (s.begins ? (s.sekkiBegins ? ' is-sekki' : ' is-kou') : ''),
      s.begins ? (s.sekkiBegins ? s.sekki.name : s.kou.name) : ''));
    const events = el('span', 'day-events');
    const shown = info.events.length > 2
      ? [info.events[0], `ほか${info.events.length - 1}件`]
      : info.events;
    for (const ev of shown) events.append(el('span', 'day-event', ev));
    cell.append(events);
    cell.append(el('span', 'day-solar solar', `${info.solar.m}/${info.solar.d}`));
    cell.setAttribute('aria-label', `${K.monthLabel(info.month)}${dayLabel(info.lunar.day)}`);
    return cell;
  }

  function renderGrid(m) {
    const grid = $('grid');
    grid.replaceChildren();
    // 1行が10日なので、月の中では同じ列に同じ十干が並ぶ。それを列の見出しにする
    const head = el('div', 'stem-head');
    for (let i = 0; i < 10; i++) {
      const idx = K.STEMS.indexOf(K.dayKanshi(m.start + i)[0]);
      const col = el('span', 'stem');
      col.append(el('span', 'stem-name', K.STEMS[idx]), el('span', 'stem-yomi', K.STEM_YOMI[idx]));
      head.append(col);
    }
    grid.append(head);
    for (let j = 0; j < 3; j++) {
      const jun = el('div', 'jun');
      const days = el('div', 'jun-days');
      for (let d = j * 10 + 1; d <= j * 10 + 10; d++) {
        days.append(d <= m.length ? dayCell(K.dayInfo(m.start + d - 1)) : el('span', 'day is-empty'));
      }
      jun.append(days);
      grid.append(jun);
    }
  }

  function row(dl, label, value, cls) {
    const dt = el('dt', cls, label);
    const dd = el('dd', cls);
    if (value instanceof Node) dd.append(value); else dd.textContent = value;
    dl.append(dt, dd);
  }

  function renderDetail() {
    const info = K.dayInfo(state.selected);
    const box = $('detail');
    box.replaceChildren();

    const head = el('div', 'detail-head');
    head.append(moonSvg(info.moonAge));
    const h = el('h2', 'detail-title');
    h.append(
      el('span', 'detail-wafu', (info.lunar.leap ? '閏' : '') + K.WAFU[info.lunar.month - 1]),
      el('span', 'detail-date', K.monthLabel(info.month) + dayLabel(info.lunar.day)),
    );
    head.append(h);
    box.append(head);

    const dl = el('dl', 'detail-list');
    row(dl, '新暦', solarText(info.solar, true), 'solar');
    row(dl, '日の干支', info.kanshi + (info.kanshiDay ? `（${info.kanshiDay}）` : ''));
    row(dl, '六曜', info.rokuyo);
    row(dl, '月齢', info.moonAge.toFixed(1) + (info.moonName ? `（${info.moonName}）` : ''));

    const s = info.season;
    const sekki = el('span');
    sekki.append(el('span', 'name', s.sekki.name));
    row(dl, '二十四節気', sekki);

    const kou = el('span');
    kou.append(el('span', 'pos', s.kou.pos), el('span', 'name', s.kou.name), el('span', 'reading', s.kou.reading));
    row(dl, '七十二候', kou);

    if (info.events.length) row(dl, '行事・雑節', info.events.join('、'));
    box.append(dl);
  }

  function render() {
    const m = K.lunarMonth(state.k);
    renderTitle(m);
    renderGrid(m);
    renderDetail();
  }

  /* ---------- 操作 ---------- */

  function goMonth(k) {
    state.k = k;
    const m = K.lunarMonth(k);
    const inMonth = state.today >= m.start && state.today < m.start + m.length;
    state.selected = inMonth ? state.today : m.start;
    render();
  }

  function goToday() {
    state.today = K.today();
    goMonth(K.lunationOf(state.today));
  }

  function setSolar(on) {
    document.body.classList.toggle('show-solar', on);
    $('toggle-solar').checked = on;
    try { localStorage.setItem(STORAGE_KEY, on ? '1' : '0'); } catch (e) { /* 保存できなくても動かす */ }
  }

  $('prev').addEventListener('click', () => goMonth(state.k - 1));
  $('next').addEventListener('click', () => goMonth(state.k + 1));
  $('today').addEventListener('click', goToday);
  $('toggle-solar').addEventListener('change', (e) => setSolar(e.target.checked));
  $('grid').addEventListener('click', (e) => {
    const cell = e.target.closest('.day[data-jdn]');
    if (!cell) return;
    state.selected = Number(cell.dataset.jdn);
    document.querySelectorAll('.day.is-selected').forEach((c) => c.classList.remove('is-selected'));
    cell.classList.add('is-selected');
    renderDetail();
  });
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input')) return;
    if (e.key === 'ArrowLeft') goMonth(state.k - 1);
    if (e.key === 'ArrowRight') goMonth(state.k + 1);
  });

  let saved = null;
  try { saved = localStorage.getItem(STORAGE_KEY); } catch (e) { /* 何もしない */ }
  setSolar(saved === '1');
  goToday();
})();
