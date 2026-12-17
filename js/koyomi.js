/*
 * 旧暦（天保暦の規則に基づく太陰太陽暦）の計算エンジン
 *
 * - 時刻の基準は日本標準時（UTC+9）
 * - 朔の計算: Meeus『Astronomical Algorithms』第49章
 * - 太陽黄経の計算: 同 第25章（低精度版、誤差およそ0.01度）
 * - 月名の決め方: 冬至を含む月を十一月とし、冬至から次の冬至までに
 *   13か月ある年は、中気を含まない最初の月を閏月とする。
 *   2033年問題は、この規則で自然に「閏十一月案」と同じ結果になる。
 *
 * ブラウザでは window.Koyomi、Node では module.exports で使える。
 */
(function (root) {
  'use strict';

  const RAD = Math.PI / 180;
  const SYNODIC = 29.530588853;
  const JST = 9 / 24;

  const norm360 = (x) => ((x % 360) + 360) % 360;

  /* ---------- 日付の変換 ---------- */

  // グレゴリオ暦 → ユリウス通日番号（JDN）
  function toJdn(y, m, d) {
    const a = Math.floor((14 - m) / 12);
    const yy = y + 4800 - a;
    const mm = m + 12 * a - 3;
    return d + Math.floor((153 * mm + 2) / 5) + 365 * yy +
      Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
  }

  // ユリウス通日番号 → グレゴリオ暦（dow: 0=日曜）
  function fromJdn(j) {
    const a = j + 32044;
    const b = Math.floor((4 * a + 3) / 146097);
    const c = a - Math.floor((146097 * b) / 4);
    const d = Math.floor((4 * c + 3) / 1461);
    const e = c - Math.floor((1461 * d) / 4);
    const m = Math.floor((5 * e + 2) / 153);
    return {
      y: 100 * b + d - 4800 + Math.floor(m / 10),
      m: m + 3 - 12 * Math.floor(m / 10),
      d: e - Math.floor((153 * m + 2) / 5) + 1,
      dow: (j + 1) % 7,
    };
  }

  // 世界時のJD → その瞬間を含む日本時間の日（JDN）
  const jstDay = (jd) => Math.floor(jd + 0.5 + JST);
  // 日本時間のその日の0時（世界時のJD）
  const dayStart = (jdn) => jdn - 0.5 - JST;

  // 世界時のJD → 日本時間の年月日時分
  function jdToJst(jd) {
    const j = jd + 0.5 + JST;
    const jdn = Math.floor(j);
    const mins = Math.floor((j - jdn) * 1440 + 0.5);
    const g = fromJdn(jdn + Math.floor(mins / 1440));
    return Object.assign(g, { hh: Math.floor((mins % 1440) / 60), mm: mins % 60 });
  }

  /* ---------- ΔT（地球時 − 世界時、秒）: Espenak & Meeus の近似式 ---------- */
  function deltaT(y) {
    let t;
    if (y >= 2050) {
      const u = (y - 1820) / 100;
      return y < 2150 ? -20 + 32 * u * u - 0.5628 * (2150 - y) : -20 + 32 * u * u;
    }
    if (y >= 2005) { t = y - 2000; return 62.92 + 0.32217 * t + 0.005589 * t * t; }
    if (y >= 1986) {
      t = y - 2000;
      return 63.86 + 0.3345 * t - 0.060374 * t ** 2 + 0.0017275 * t ** 3 +
        0.000651814 * t ** 4 + 0.00002373599 * t ** 5;
    }
    if (y >= 1961) { t = y - 1975; return 45.45 + 1.067 * t - t * t / 260 - t ** 3 / 718; }
    if (y >= 1941) { t = y - 1950; return 29.07 + 0.407 * t - t * t / 233 + t ** 3 / 2547; }
    if (y >= 1920) { t = y - 1920; return 21.2 + 0.84493 * t - 0.0761 * t * t + 0.0020936 * t ** 3; }
    if (y >= 1900) {
      t = y - 1900;
      return -2.79 + 1.494119 * t - 0.0598939 * t * t + 0.0061966 * t ** 3 - 0.000197 * t ** 4;
    }
    if (y >= 1860) {
      t = y - 1860;
      return 7.62 + 0.5737 * t - 0.251754 * t * t + 0.01680668 * t ** 3 -
        0.0004473624 * t ** 4 + t ** 5 / 233174;
    }
    const u = (y - 1820) / 100;
    return -20 + 32 * u * u;
  }
  const jdYear = (jd) => 2000 + (jd - 2451545) / 365.25;
  const utToTt = (jd) => jd + deltaT(jdYear(jd)) / 86400;

  /* ---------- 太陽の視黄経（度） ---------- */
  function sunLongitude(jdUT) {
    const T = (utToTt(jdUT) - 2451545) / 36525;
    const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
    const M = (357.52911 + 35999.05029 * T - 0.0001537 * T * T) * RAD;
    const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M) +
      (0.019993 - 0.000101 * T) * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M);
    const omega = (125.04 - 1934.136 * T) * RAD;
    return norm360(L0 + C - 0.00569 - 0.00478 * Math.sin(omega));
  }

  // jdGuess の近くで太陽黄経が lon になる瞬間（世界時のJD）
  function sunReaches(lon, jdGuess) {
    let jd = jdGuess;
    for (let i = 0; i < 8; i++) {
      const diff = norm360(lon - sunLongitude(jd) + 180) - 180;
      jd += diff / 0.98564736;
      if (Math.abs(diff) < 1e-7) break;
    }
    return jd;
  }

  // 西暦 gy 年のうち、太陽黄経が lon になる日（日本時間のJDN）
  const termCache = new Map();
  function termMoment(gy, lon) {
    const key = gy + ':' + lon;
    if (!termCache.has(key)) {
      let doy = 79 + (lon * 365.2422) / 360;
      if (doy > 365) doy -= 365.2422;
      termCache.set(key, sunReaches(lon, toJdn(gy, 1, 1) - 0.5 + doy));
    }
    return termCache.get(key);
  }
  const termDay = (gy, lon) => jstDay(termMoment(gy, lon));

  /* ---------- 朔（新月）: k=0 は2000年1月6日の朔 ---------- */
  const nmCache = new Map();
  function newMoon(k) {
    if (nmCache.has(k)) return nmCache.get(k);
    const T = k / 1236.85;
    const T2 = T * T, T3 = T2 * T, T4 = T3 * T;
    let jde = 2451550.09766 + 29.530588861 * k + 0.00015437 * T2 - 0.00000015 * T3 + 0.00000000073 * T4;
    const E = 1 - 0.002516 * T - 0.0000074 * T2;
    const M = (2.5534 + 29.1053567 * k - 0.0000014 * T2 - 0.00000011 * T3) * RAD;
    const Mp = (201.5643 + 385.81693528 * k + 0.0107582 * T2 + 0.00001238 * T3 - 0.000000058 * T4) * RAD;
    const F = (160.7108 + 390.67050284 * k - 0.0016118 * T2 - 0.00000227 * T3 + 0.000000011 * T4) * RAD;
    const Om = (124.7746 - 1.56375588 * k + 0.0020672 * T2 + 0.00000215 * T3) * RAD;
    const s = Math.sin;
    jde += -0.4072 * s(Mp) + 0.17241 * E * s(M) + 0.01608 * s(2 * Mp) + 0.01039 * s(2 * F) +
      0.00739 * E * s(Mp - M) - 0.00514 * E * s(Mp + M) + 0.00208 * E * E * s(2 * M) -
      0.00111 * s(Mp - 2 * F) - 0.00057 * s(Mp + 2 * F) + 0.00056 * E * s(2 * Mp + M) -
      0.00042 * s(3 * Mp) + 0.00042 * E * s(M + 2 * F) + 0.00038 * E * s(M - 2 * F) -
      0.00024 * E * s(2 * Mp - M) - 0.00017 * s(Om) - 0.00007 * s(Mp + 2 * M) +
      0.00004 * s(2 * Mp - 2 * F) + 0.00004 * s(3 * M) + 0.00003 * s(Mp + M - 2 * F) +
      0.00003 * s(2 * Mp + 2 * F) - 0.00003 * s(Mp + M + 2 * F) + 0.00003 * s(Mp - M + 2 * F) -
      0.00002 * s(Mp - M - 2 * F) - 0.00002 * s(3 * Mp + M) + 0.00002 * s(4 * Mp);
    const A = [
      [0.000325, 299.77 + 0.107408 * k - 0.009173 * T2], [0.000165, 251.88 + 0.016321 * k],
      [0.000164, 251.83 + 26.651886 * k], [0.000126, 349.42 + 36.412478 * k],
      [0.00011, 84.66 + 18.206239 * k], [0.000062, 141.74 + 53.303771 * k],
      [0.00006, 207.14 + 2.453732 * k], [0.000056, 154.84 + 7.30686 * k],
      [0.000047, 34.52 + 27.261239 * k], [0.000042, 207.19 + 0.121824 * k],
      [0.00004, 291.34 + 1.844379 * k], [0.000037, 161.72 + 24.198154 * k],
      [0.000035, 239.56 + 25.513099 * k], [0.000023, 331.55 + 3.592518 * k],
    ];
    for (const [c, a] of A) jde += c * s(a * RAD);
    const jd = jde - deltaT(jdYear(jde)) / 86400;
    nmCache.set(k, jd);
    return jd;
  }
  const nmDay = (k) => jstDay(newMoon(k));

  // jdn の日を含む朔望月の番号 k
  function lunationOf(jdn) {
    let k = Math.floor((jdn - 2451550.1) / SYNODIC);
    while (nmDay(k) > jdn) k--;
    while (nmDay(k + 1) <= jdn) k++;
    return k;
  }

  // 朔望月 k に中気（太陽黄経が30度の倍数になる瞬間）が含まれるか
  function hasChuki(k) {
    const a = Math.floor(sunLongitude(dayStart(nmDay(k))) / 30);
    const b = Math.floor(sunLongitude(dayStart(nmDay(k + 1))) / 30);
    return a !== b;
  }

  // 西暦 gy 年の冬至を含む朔望月（＝十一月）の番号
  const winterK = (gy) => lunationOf(termDay(gy, 270));

  /* ---------- 旧暦の月 ---------- */
  const monthCache = new Map();
  function lunarMonth(k) {
    if (monthCache.has(k)) return monthCache.get(k);
    const start = nmDay(k);
    const g = fromJdn(start);
    let kA = winterK(g.y), kB;
    if (k < kA) { kB = kA; kA = winterK(g.y - 1); } else { kB = winterK(g.y + 1); }

    let leapIdx = -1;
    if (kB - kA === 13) {
      for (let j = 1; j <= 12; j++) {
        if (!hasChuki(kA + j)) { leapIdx = j; break; }
      }
    }
    const i = k - kA;
    const month = ((10 + i - (leapIdx > 0 && i >= leapIdx ? 1 : 0)) % 12) + 1;
    const info = {
      k,
      year: month >= 11 && g.m <= 6 ? g.y - 1 : g.y,
      month,
      leap: i === leapIdx,
      start,
      length: nmDay(k + 1) - start,
      newMoon: newMoon(k),
    };
    monthCache.set(k, info);
    return info;
  }

  /* ---------- 名称の表 ---------- */
  const WAFU = ['睦月', '如月', '弥生', '卯月', '皐月', '水無月', '文月', '葉月', '長月', '神無月', '霜月', '師走'];
  const STEMS = '甲乙丙丁戊己庚辛壬癸';
  const BRANCHES = '子丑寅卯辰巳午未申酉戌亥';
  const ROKUYO = ['大安', '赤口', '先勝', '友引', '先負', '仏滅'];
  const DOW = '日月火水木金土';
  const STEM_YOMI = ['きのえ', 'きのと', 'ひのえ', 'ひのと', 'つちのえ', 'つちのと', 'かのえ', 'かのと', 'みずのえ', 'みずのと'];

  // 立春から順に
  const SEKKI = [
    ['立春', 'りっしゅん'], ['雨水', 'うすい'], ['啓蟄', 'けいちつ'], ['春分', 'しゅんぶん'],
    ['清明', 'せいめい'], ['穀雨', 'こくう'], ['立夏', 'りっか'], ['小満', 'しょうまん'],
    ['芒種', 'ぼうしゅ'], ['夏至', 'げし'], ['小暑', 'しょうしょ'], ['大暑', 'たいしょ'],
    ['立秋', 'りっしゅう'], ['処暑', 'しょしょ'], ['白露', 'はくろ'], ['秋分', 'しゅうぶん'],
    ['寒露', 'かんろ'], ['霜降', 'そうこう'], ['立冬', 'りっとう'], ['小雪', 'しょうせつ'],
    ['大雪', 'たいせつ'], ['冬至', 'とうじ'], ['小寒', 'しょうかん'], ['大寒', 'だいかん'],
  ];

  // 七十二候（略本暦）。立春の初候から順に
  const KOU = [
    ['東風解凍', 'はるかぜこおりをとく'], ['黄鶯睍睆', 'うぐいすなく'], ['魚上氷', 'うおこおりをいずる'],
    ['土脉潤起', 'つちのしょううるおいおこる'], ['霞始靆', 'かすみはじめてたなびく'], ['草木萌動', 'そうもくめばえいずる'],
    ['蟄虫啓戸', 'すごもりむしとをひらく'], ['桃始笑', 'ももはじめてさく'], ['菜虫化蝶', 'なむしちょうとなる'],
    ['雀始巣', 'すずめはじめてすくう'], ['櫻始開', 'さくらはじめてひらく'], ['雷乃発声', 'かみなりすなわちこえをはっす'],
    ['玄鳥至', 'つばめきたる'], ['鴻雁北', 'こうがんかえる'], ['虹始見', 'にじはじめてあらわる'],
    ['葭始生', 'あしはじめてしょうず'], ['霜止出苗', 'しもやんでなえいずる'], ['牡丹華', 'ぼたんはなさく'],
    ['蛙始鳴', 'かわずはじめてなく'], ['蚯蚓出', 'みみずいずる'], ['竹笋生', 'たけのこしょうず'],
    ['蚕起食桑', 'かいこおきてくわをはむ'], ['紅花栄', 'べにばなさかう'], ['麦秋至', 'むぎのときいたる'],
    ['蟷螂生', 'かまきりしょうず'], ['腐草為螢', 'くされたるくさほたるとなる'], ['梅子黄', 'うめのみきばむ'],
    ['乃東枯', 'なつかれくさかるる'], ['菖蒲華', 'あやめはなさく'], ['半夏生', 'はんげしょうず'],
    ['温風至', 'あつかぜいたる'], ['蓮始開', 'はすはじめてひらく'], ['鷹乃学習', 'たかすなわちわざをならう'],
    ['桐始結花', 'きりはじめてはなをむすぶ'], ['土潤溽暑', 'つちうるおうてむしあつし'], ['大雨時行', 'たいうときどきふる'],
    ['涼風至', 'すずかぜいたる'], ['寒蝉鳴', 'ひぐらしなく'], ['蒙霧升降', 'ふかききりまとう'],
    ['綿柎開', 'わたのはなしべひらく'], ['天地始粛', 'てんちはじめてさむし'], ['禾乃登', 'こくものすなわちみのる'],
    ['草露白', 'くさのつゆしろし'], ['鶺鴒鳴', 'せきれいなく'], ['玄鳥去', 'つばめさる'],
    ['雷乃収声', 'かみなりすなわちこえをおさむ'], ['蟄虫坏戸', 'むしかくれてとをふさぐ'], ['水始涸', 'みずはじめてかるる'],
    ['鴻雁来', 'こうがんきたる'], ['菊花開', 'きくのはなひらく'], ['蟋蟀在戸', 'きりぎりすとにあり'],
    ['霜始降', 'しもはじめてふる'], ['霎時施', 'こさめときどきふる'], ['楓蔦黄', 'もみじつたきばむ'],
    ['山茶始開', 'つばきはじめてひらく'], ['地始凍', 'ちはじめてこおる'], ['金盞香', 'きんせんかさく'],
    ['虹蔵不見', 'にじかくれてみえず'], ['朔風払葉', 'きたかぜこのはをはらう'], ['橘始黄', 'たちばなはじめてきばむ'],
    ['閉塞成冬', 'そらさむくふゆとなる'], ['熊蟄穴', 'くまあなにこもる'], ['鱖魚群', 'さけのうおむらがる'],
    ['乃東生', 'なつかれくさしょうず'], ['麋角解', 'さわしかのつのおつる'], ['雪下出麦', 'ゆきわたりてむぎのびる'],
    ['芹乃栄', 'せりすなわちさかう'], ['水泉動', 'しみずあたたかをふくむ'], ['雉始雊', 'きじはじめてなく'],
    ['款冬華', 'ふきのはなさく'], ['水沢腹堅', 'さわみずこおりつめる'], ['鶏始乳', 'にわとりはじめてとやにつく'],
  ];
  const KOU_POS = ['初候', '次候', '末候'];

  // 旧暦の年中行事（閏月には付けない）
  const LUNAR_EVENTS = {
    '1-1': '元日', '1-7': '人日の節句', '1-15': '小正月', '3-3': '上巳の節句',
    '5-5': '端午の節句', '7-7': '七夕', '7-15': '盂蘭盆', '8-15': '十五夜',
    '9-9': '重陽の節句', '9-13': '十三夜',
  };

  // 日付で決まる月の呼び名
  const MOON_NAMES = {
    1: '朔', 2: '既朔', 3: '三日月', 13: '十三夜', 14: '小望月', 15: '十五夜', 16: '十六夜',
    17: '立待月', 18: '居待月', 19: '寝待月', 20: '更待月', 23: '二十三夜', 26: '二十六夜',
  };

  // 60日に一度の、印を付ける干支の日
  const KANSHI_DAYS = { '甲子': '甲子待', '庚申': '庚申待', '己巳': '己巳待' };

  /* ---------- 雑節（新暦の年ごとにまとめて求める） ---------- */
  const zassetsuCache = new Map();
  function zassetsu(gy) {
    if (zassetsuCache.has(gy)) return zassetsuCache.get(gy);
    const map = new Map();
    const add = (jdn, name) => {
      if (!map.has(jdn)) map.set(jdn, []);
      map.get(jdn).push(name);
    };
    const risshun = termDay(gy, 315);
    add(risshun - 1, '節分');
    add(risshun + 87, '八十八夜');
    add(risshun + 209, '二百十日');
    add(risshun + 219, '二百二十日');
    for (const [lon, label] of [[0, '春'], [180, '秋']]) {
      const d = termDay(gy, lon);
      add(d - 3, label + '彼岸入り');
      add(d, '彼岸の中日');
      add(d + 3, label + '彼岸明け');
    }
    add(termDay(gy, 80), '入梅');
    add(termDay(gy, 100), '半夏生');
    for (const [from, to] of [[297, 315], [27, 45], [117, 135], [207, 225]]) {
      const s = termDay(gy, from), e = termDay(gy, to);
      add(s, '土用入り');
      add(e - 1, '土用明け');
      let n = 0;
      for (let d = s; d < e; d++) {
        if ((d + 49) % 12 === 1) add(d, n++ === 0 ? '土用の丑' : '土用の二の丑');
      }
    }
    zassetsuCache.set(gy, map);
    return map;
  }

  /* ---------- 月相 ---------- */
  // その日の正午（日本時間）の月齢
  function moonAge(jdn) {
    const noon = jdn - 0.5 + 0.5 - JST;
    let k = Math.floor((noon - 2451550.1) / SYNODIC) + 1;
    while (newMoon(k) > noon) k--;
    return noon - newMoon(k);
  }

  /* ---------- 二十四節気・七十二候 ---------- */
  // その日のうちに始まる候（なければ null）と、その日に有効な候
  function seasonOf(jdn) {
    const ls = sunLongitude(dayStart(jdn));
    const le = sunLongitude(dayStart(jdn + 1));
    const kouIdx = (lon) => (Math.floor(lon / 5) - 63 + 72) % 72;
    const cur = kouIdx(le);
    const begins = Math.floor(ls / 5) !== Math.floor(le / 5);
    const sekkiIdx = Math.floor(cur / 3);
    let moment = null;
    if (begins) {
      const lon = Math.floor(le / 5) * 5;
      moment = sunReaches(lon, dayStart(jdn) + 0.5);
    }
    return {
      sekki: { index: sekkiIdx, name: SEKKI[sekkiIdx][0], reading: SEKKI[sekkiIdx][1] },
      kou: { index: cur, name: KOU[cur][0], reading: KOU[cur][1], pos: KOU_POS[cur % 3] },
      begins,                                  // 候がこの日に始まる
      sekkiBegins: begins && cur % 3 === 0,    // 節気がこの日に始まる
      chuki: begins && cur % 3 === 0 && sekkiIdx % 2 === 1,
      moment,                                  // 始まる瞬間（世界時のJD）
    };
  }

  /* ---------- 和暦・漢数字 ---------- */
  const KD = '〇一二三四五六七八九';
  function kanjiNum(n) {
    if (n <= 0) return KD[0];
    if (n >= 100) return String(n).split('').map((c) => KD[+c]).join('');
    const t = Math.floor(n / 10), o = n % 10;
    return (t ? (t > 1 ? KD[t] : '') + '十' : '') + (o ? KD[o] : '');
  }
  function eraOf(y) {
    const eras = [[2019, '令和'], [1989, '平成'], [1926, '昭和'], [1912, '大正'], [1868, '明治']];
    for (const [from, name] of eras) {
      if (y >= from) return name + (y === from ? '元' : kanjiNum(y - from + 1)) + '年';
    }
    return '';
  }
  const kanshi = (i) => STEMS[i % 10] + BRANCHES[i % 12];
  const yearKanshi = (y) => kanshi((((y - 4) % 60) + 60) % 60);
  const dayKanshi = (jdn) => kanshi((jdn + 49) % 60);

  /* ---------- 明け六つ・暮れ六つ（不定時法） ---------- */
  // 天保暦の定義: 太陽の中心が地平線の下 7度21分40秒 にある時刻
  const MUTSU_ALT = -(7 + 21 / 60 + 40 / 3600);

  // 太陽の高度（度）。lat: 北緯、lon: 東経
  function sunAltitude(jdUT, lat, lon) {
    const T = (utToTt(jdUT) - 2451545) / 36525;
    const lam = sunLongitude(jdUT) * RAD;
    const omega = (125.04 - 1934.136 * T) * RAD;
    const eps = (23.439291 - 0.0130042 * T + 0.00256 * Math.cos(omega)) * RAD;
    const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam));
    const dec = Math.asin(Math.sin(eps) * Math.sin(lam));
    const d = jdUT - 2451545;
    const gmst = norm360(280.46061837 + 360.98564736629 * d + 0.000387933 * (d / 36525) ** 2);
    const H = (gmst + lon) * RAD - ra;
    const phi = lat * RAD;
    return Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H)) / RAD;
  }

  // 日本時間 jdn の日に、太陽高度が alt を横切る時刻（世界時のJD）
  // rising: true なら朝（昇る側）、false なら夕方（沈む側）
  function sunCrossing(jdn, lat, lon, alt, rising) {
    const noon = dayStart(jdn) + 0.5 - (lon - 135) / 360;   // その土地のおおよその南中
    let a = rising ? noon - 0.5 : noon;
    let b = rising ? noon : noon + 0.5;
    for (let i = 0; i < 40; i++) {
      const m = (a + b) / 2;
      const above = sunAltitude(m, lat, lon) > alt;
      if (above === rising) b = m; else a = m;
    }
    return (a + b) / 2;
  }

  const akeMutsu = (jdn, lat, lon) => sunCrossing(jdn, lat, lon, MUTSU_ALT, true);
  const kureMutsu = (jdn, lat, lon) => sunCrossing(jdn, lat, lon, MUTSU_ALT, false);

  /* ---------- 公開する関数 ---------- */

  function monthLabel(m) {
    return (m.leap ? '閏' : '') + kanjiNum(m.month) + '月';
  }

  // 1日分の情報
  function dayInfo(jdn) {
    const m = lunarMonth(lunationOf(jdn));
    const day = jdn - m.start + 1;
    const events = [];
    if (!m.leap && LUNAR_EVENTS[m.month + '-' + day]) events.push(LUNAR_EVENTS[m.month + '-' + day]);
    if (day === m.length) {
      const next = lunarMonth(m.k + 1);
      if (next.month === 1 && !next.leap) events.push('大晦日');
    }
    const g = fromJdn(jdn);
    const zs = zassetsu(g.y).get(jdn) || [];
    return {
      jdn,
      solar: g,
      lunar: { year: m.year, month: m.month, leap: m.leap, day, monthLength: m.length },
      month: m,
      kanshi: dayKanshi(jdn),
      kanshiDay: KANSHI_DAYS[dayKanshi(jdn)] || null,   // 甲子待・庚申待・己巳待
      rokuyo: ROKUYO[(m.month + day) % 6],
      moonAge: moonAge(jdn),
      moonName: day === m.length && day >= 29 ? '晦' : MOON_NAMES[day] || '',
      season: seasonOf(jdn),
      events: events.concat(zs),
    };
  }

  function today() {
    const now = new Date();
    // 日本時間の今日
    const t = new Date(now.getTime() + (now.getTimezoneOffset() + 540) * 60000);
    return toJdn(t.getFullYear(), t.getMonth() + 1, t.getDate());
  }

  const api = {
    toJdn, fromJdn, jdToJst, jstDay, sunLongitude, newMoon, lunationOf, lunarMonth,
    dayInfo, today, monthLabel, kanjiNum, eraOf, yearKanshi, dayKanshi, termMoment,
    sunAltitude, sunCrossing, akeMutsu, kureMutsu,
    WAFU, SEKKI, KOU, DOW, STEMS, STEM_YOMI,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Koyomi = api;
})(this);
