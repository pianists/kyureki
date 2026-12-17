/* 不定時法の時計 */
(function () {
  'use strict';
  const K = window.Koyomi;
  const KEY_TIME = 'kyureki.clock.showTime';
  const KEY_CITY = 'kyureki.clock.city';

  // 都市（北緯・東経）
  const CITIES = [
    ['札幌', 43.06, 141.35], ['仙台', 38.27, 140.87], ['東京', 35.69, 139.69],
    ['名古屋', 35.18, 136.91], ['京都', 35.01, 135.77], ['大阪', 34.69, 135.5],
    ['広島', 34.39, 132.46], ['福岡', 33.59, 130.4], ['鹿児島', 31.6, 130.56],
    ['那覇', 26.21, 127.68],
  ];

  // 明け六つから始まる昼の刻と、暮れ六つから始まる夜の刻
  const DAY = [['明け六つ', '卯'], ['朝五つ', '辰'], ['昼四つ', '巳'], ['昼九つ', '午'], ['昼八つ', '未'], ['夕七つ', '申']];
  const NIGHT = [['暮れ六つ', '酉'], ['夜五つ', '戌'], ['夜四つ', '亥'], ['夜九つ', '子'], ['夜八つ', '丑'], ['暁七つ', '寅']];
  const NUM = ['六', '五', '四', '九', '八', '七'];

  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const SVG = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs) => {
    const e = document.createElementNS(SVG, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  };

  const state = { city: 2 };
  const city = () => CITIES[state.city];
  const nowJd = () => Date.now() / 86400000 + 2440587.5;
  const timeText = (jd) => {
    const t = K.jdToJst(jd);
    return `${t.hh}時${String(t.mm).padStart(2, '0')}分`;
  };
  const spanText = (days) => {
    const m = Math.round(days * 1440);
    return `${Math.floor(m / 60)}時間${m % 60}分`;
  };

  /* ---------- 計算 ---------- */

  // jdn の日の「夜九つ（真夜中）から次の夜九つまで」の12刻
  function cycle(jdn) {
    const [, lat, lon] = city();
    const ake = K.akeMutsu(jdn, lat, lon);
    const kure = K.kureMutsu(jdn, lat, lon);
    const akeNext = K.akeMutsu(jdn + 1, lat, lon);
    const kurePrev = K.kureMutsu(jdn - 1, lat, lon);
    const dayStep = (kure - ake) / 6;
    const nightPrev = (ake - kurePrev) / 6;
    const nightNext = (akeNext - kure) / 6;
    const koku = [];
    for (let i = 3; i < 6; i++) koku.push({ name: NIGHT[i], idx: i, night: true, start: kurePrev + i * nightPrev, len: nightPrev });
    for (let i = 0; i < 6; i++) koku.push({ name: DAY[i], idx: i, night: false, start: ake + i * dayStep, len: dayStep });
    for (let i = 0; i < 3; i++) koku.push({ name: NIGHT[i], idx: i, night: true, start: kure + i * nightNext, len: nightNext });
    return {
      jdn, ake, kure, dayStep, nightStep: nightNext,
      noon: (ake + kure) / 2,
      start: koku[0].start,
      end: koku[11].start + koku[11].len,
      koku,
    };
  }

  // 今を含む12刻
  function currentCycle(now) {
    const jdn = K.jstDay(now);
    const c = cycle(jdn);
    if (now >= c.end) return cycle(jdn + 1);
    if (now < c.start) return cycle(jdn - 1);
    return c;
  }

  /* ---------- 文字盤 ---------- */

  // 南中（昼九つと昼八つの境のあたり）を真上にして、実際の時間の長さどおりに角度を割り振る
  function dial(c, now, cur) {
    const ang = (t) => (t - c.noon) * 2 * Math.PI;
    const pt = (t, r) => `${(r * Math.sin(ang(t))).toFixed(2)},${(-r * Math.cos(ang(t))).toFixed(2)}`;
    const R = 100, r = 74;

    const svg = sv('svg', { viewBox: '-150 -116 300 232', class: 'dial', role: 'img' });
    svg.append(sv('circle', { r: R, class: 'dial-rim' }));

    c.koku.forEach((k, i) => {
      const s = k.start, e = k.start + k.len;
      const large = k.len > 0.5 ? 1 : 0;
      const isCur = i === cur;
      svg.append(sv('path', {
        d: `M${pt(s, R)} A${R},${R} 0 ${large} 1 ${pt(e, R)} L${pt(e, r)} A${r},${r} 0 ${large} 0 ${pt(s, r)} Z`,
        class: 'koku' + (k.night ? ' is-night' : ' is-day') + (isCur ? ' is-now' : ''),
      }));
      // 半の目盛り
      const half = s + k.len / 2;
      svg.append(sv('path', { d: `M${pt(half, R)} L${pt(half, R - 5)}`, class: 'tick-half' }));
      // 刻の数（帯の中）と十二支（内側）
      const mid = s + k.len / 2;
      const [x1, y1] = pt(mid, (R + r) / 2).split(',');
      const num = sv('text', { x: x1, y: y1, class: 'koku-num' + (isCur ? ' is-now' : '') });
      num.textContent = NUM[k.idx];
      const [x2, y2] = pt(mid, r - 13).split(',');
      const shi = sv('text', { x: x2, y: y2, class: 'koku-shi' + (isCur ? ' is-now' : '') });
      shi.textContent = k.name[1];
      svg.append(num, shi);
    });

    // 明け六つ・暮れ六つの境は太く、その外側に名前
    for (const [t, label] of [[c.ake, '明け六つ'], [c.kure, '暮れ六つ']]) {
      svg.append(sv('path', { d: `M${pt(t, R + 4)} L${pt(t, r)}`, class: 'tick-mutsu' }));
      const [x, y] = pt(t, R + 8).split(',');
      const tx = sv('text', { x, y, class: 'mutsu-label', 'text-anchor': x < 0 ? 'end' : 'start' });
      tx.textContent = label;
      svg.append(tx);
    }

    // 針（帯の手前まで）と、縁の外の印
    svg.append(sv('path', { d: `M0,0 L${pt(now, r - 2)}`, class: 'hand' }));
    const [mx, my] = pt(now, R + 7).split(',');
    svg.append(sv('circle', { cx: mx, cy: my, r: 3, class: 'hand-pin' }));
    svg.append(sv('circle', { r: 3.5, class: 'hand-pin' }));
    return svg;
  }

  /* ---------- 描画 ---------- */

  function render() {
    const now = nowJd();
    const c = currentCycle(now);
    const cur = c.koku.findIndex((k) => now >= k.start && now < k.start + k.len);
    const k = c.koku[cur];
    const half = now >= k.start + k.len / 2;
    const next = c.koku[cur + 1] || cycle(c.jdn + 1).koku[0];

    // 今日の暦
    const d = K.dayInfo(K.jstDay(now));
    $('today-line').textContent =
      `${K.eraOf(d.lunar.year)}　${(d.lunar.leap ? '閏' : '') + K.WAFU[d.lunar.month - 1]}${K.kanjiNum(d.lunar.day)}日　` +
      `${d.season.sekki.name}　${d.season.kou.name}`;

    // 今の刻
    $('now-name').textContent = k.name[0] + (half ? '半' : '');
    $('now-shi').textContent = `${k.name[1]}の刻`;
    $('now-next').replaceChildren(
      document.createTextNode(`次は${next.name[0]}`),
      el('span', 'solar', `（${timeText(next.start)}ごろ）`),
    );

    // 文字盤
    $('dial').replaceChildren(dial(c, now, cur));

    // 一刻の長さ
    $('koku-len').replaceChildren(
      el('span', null, `昼の一刻 ${spanText(c.dayStep)}`),
      el('span', null, `夜の一刻 ${spanText(c.nightStep)}`),
    );
  }

  /* ---------- 操作 ---------- */

  function setTime(on) {
    document.body.classList.toggle('show-solar', on);
    $('toggle-time').checked = on;
    try { localStorage.setItem(KEY_TIME, on ? '1' : '0'); } catch (e) { /* 保存できなくても動かす */ }
  }

  const select = $('city');
  CITIES.forEach(([name], i) => {
    const o = el('option', null, name);
    o.value = i;
    select.append(o);
  });
  select.addEventListener('change', () => {
    state.city = Number(select.value);
    try { localStorage.setItem(KEY_CITY, select.value); } catch (e) { /* 何もしない */ }
    render();
  });
  $('toggle-time').addEventListener('change', (e) => setTime(e.target.checked));

  let savedTime = null, savedCity = null;
  try {
    savedTime = localStorage.getItem(KEY_TIME);
    savedCity = localStorage.getItem(KEY_CITY);
  } catch (e) { /* 何もしない */ }
  if (savedCity != null && CITIES[savedCity]) state.city = Number(savedCity);
  select.value = state.city;
  setTime(savedTime === '1');

  render();
  setInterval(render, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
})();
