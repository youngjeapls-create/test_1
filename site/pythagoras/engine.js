/* drafting-ink engine v1.2
 * 시각 t(초) → 화면 한 장을 그리는 결정론적 Canvas 2D 엔진. 논리 해상도 1920×1080.
 * 세 단계(잉크) 이름은 '질감 규칙'의 이름이다: paper(손그림: 흔들림·해칭·종이결) · blueprint(깨끗한 선) · hologram(주사선·빛나는 심).
 * 색·글꼴·격자·여백은 이 파일에 없다. 디자인은 테마로 주입한다: 엔진보다 먼저 window.DI_THEME = {...}를 두거나, 뒤에서 DI.setTheme({...}).
 */
(function (global) {
  'use strict';
  var W = 1920, H = 1080;
  // 테마가 채우는 값(setTheme 전에는 비어 있음). 객체를 '교체'하지 않고 '내용만 바꿔' 다른 모듈의 참조가 살아 있게 한다
  var STAGES = ['paper', 'blueprint', 'hologram'];
  var INK = { paper: {}, blueprint: {}, hologram: {} };
  var STYLE = { font: {}, label: {}, grid: {}, margin: {} };
  var FONT = '', THEME = null;

  // ---------- 수 ----------
  function clamp(x, a, b) { a = a === undefined ? 0 : a; b = b === undefined ? 1 : b; return Math.min(b, Math.max(a, x)); }
  function lerp(a, b, p) { return a + (b - a) * p; }
  function mix(a, b, p) { if (Array.isArray(a)) return a.map(function (v, i) { return mix(v, b[i], p); }); return lerp(a, b, p); }
  function hash(x) { var s = Math.sin(x * 127.1 + 311.7) * 43758.5453123; return s - Math.floor(s); }
  function rng(seed) { var a = (seed >>> 0) || 1; return function () { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; }


  // ---------- 테마(디자인 주입) ----------
  // 색 계산: WCAG 상대 휘도·대비
  function hex2rgb(h) { h = String(h).trim().replace('#', ''); if (h.length === 3) h = h.split('').map(function (c) { return c + c; }).join(''); if (!/^[0-9a-fA-F]{6}$/.test(h)) throw new Error('테마: 색은 #RRGGBB 형식이어야 합니다 → "' + h + '"'); return [0, 2, 4].map(function (i) { return parseInt(h.substr(i, 2), 16); }); }
  function rgb2hex(c) { return '#' + c.map(function (v) { var x = Math.round(clamp(v, 0, 255)).toString(16); return x.length < 2 ? '0' + x : x; }).join('').toUpperCase(); }
  function mixHex(a, b, p) { return rgb2hex(mix(hex2rgb(a), hex2rgb(b), p)); }
  function rgba(h, a) { var c = hex2rgb(h); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function lum(h) { var c = hex2rgb(h).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
  function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function best(bg, cands, min) { var ok = cands.filter(Boolean); for (var i = 0; i < ok.length; i++) if (contrast(ok[i], bg) >= (min || 0)) return ok[i]; return ok.slice().sort(function (a, b) { return contrast(b, bg) - contrast(a, bg); })[0]; }
  var ALIAS = { paper: ['paper', 'stage1', '1', 'sketch', 'light'], blueprint: ['blueprint', 'stage2', '2', 'structure', 'brand'], hologram: ['hologram', 'stage3', '3', 'light-beam', 'dark'] };

  // 부분 명세 → 완전한 테마. spec 예:
  //  { name, colors: { light, primary, dark, text, accent }, font: 'Pretendard' | { family, load, display, label },
  //    stages: { paper: { bg, line, accent, grid, label, core, gridAlpha, blend, grain, grainColors }, blueprint: {...}, hologram: {...} },
  //    label: { size, tracking }, grid: { size, major }, margin: { x, y } }
  // 주어진 값은 절대 바꾸지 않고, 빠진 값만 규칙으로 채운다. 반환값 derived에 '채운 항목' 목록이 남는다.
  function themeFrom(spec) {
    spec = spec || {}; var C = spec.colors || {}, S = {}, derived = [];
    STAGES.forEach(function (k) { var src = spec.stages || {}; ALIAS[k].some(function (a) { if (src[a]) { S[k] = Object.assign({}, src[a]); return true; } }); S[k] = S[k] || {}; });
    function put(k, slot, v) { if (S[k][slot] === undefined) { S[k][slot] = v; derived.push(k + '.' + slot); } }
    // 1) 세 단계 배경: 밝은 → 주색 → 어두운
    var light = S.paper.bg || C.light || C.background, prim = S.blueprint.bg || C.primary || C.brand, dark = S.hologram.bg || C.dark, mapped = [];
    [['paper', S.paper.bg, C.light || C.background, 'colors.light'], ['blueprint', S.blueprint.bg, C.primary || C.brand, 'colors.primary'], ['hologram', S.hologram.bg, C.dark, 'colors.dark']].forEach(function (r) { if (!r[1] && r[2]) mapped.push(r[0] + '.bg ← ' + r[3]); });
    if (!light && !prim && !dark) throw new Error('테마: 배경색이 하나도 없습니다. colors.light / primary / dark 중 하나 이상, 또는 stages.*.bg가 필요합니다');
    if (!prim) prim = light && dark ? mixHex(light, dark, 0.5) : (light ? mixHex(light, '#000000', 0.55) : mixHex(dark, '#FFFFFF', 0.35));
    if (!light) light = mixHex(prim, '#FFFFFF', 0.9);
    if (!dark) dark = mixHex(prim, '#000000', 0.88);
    [['paper', light], ['blueprint', prim], ['hologram', dark]].forEach(function (r) { if (S[r[0]].bg === undefined) { S[r[0]].bg = r[1]; if (!mapped.some(function (m) { return m.indexOf(r[0] + '.bg') === 0; })) derived.push(r[0] + '.bg'); } });
    // 2) 선: 주어진 글자색·팔레트 중 배경과 대비 4.5 이상인 첫 색, 없으면 가장 대비가 큰 색
    STAGES.forEach(function (k) { put(k, 'line', best(S[k].bg, [C.text, C.ink, C.dark, C.light, C.primary, '#000000', '#FFFFFF'].filter(function (x) { return x && x !== S[k].bg; }), 4.5)); });
    // 3) 강조: 다음 단계의 배경 → 다음 단계의 선 → 지정 강조 → 자기 선 순으로 대비 3 이상인 첫 색(강조 = 다음 단계를 예고하는 색)
    // (자기 선·배경과 같은 색은 제외: 강조가 선과 구별돼야 한다. 그다음 후보는 다른 단계의 배경)
    STAGES.forEach(function (k, i) { var n = S[STAGES[(i + 1) % 3]], o = S[STAGES[(i + 2) % 3]], own = [S[k].line, S[k].bg];
      var cands = [n.bg, n.line, C.accent, o.bg, o.line].filter(function (x) { return x && own.indexOf(x) < 0; });
      put(k, 'accent', cands.length ? best(S[k].bg, cands, 3) : S[k].line); });
    // 4) 격자·레이블·심
    put('paper', 'grid', S.paper.accent); put('blueprint', 'grid', S.blueprint.line); put('hologram', 'grid', S.hologram.line);
    STAGES.forEach(function (k) { put(k, 'label', S[k].line); put(k, 'core', lum(S[k].bg) < 0.5 ? '#FFFFFF' : '#000000'); put(k, 'gridAlpha', lum(S[k].bg) < 0.05 ? [0.09, 0.18] : [0.13, 0.26]); });
    // 5) 종이 질감: 밝은 바탕일 때만 multiply·종이결이 의미 있다
    put('paper', 'blend', lum(S.paper.bg) > 0.4 ? 'multiply' : 'normal'); put('paper', 'grain', true);
    put('paper', 'grainColors', [mixHex(S.paper.bg, '#000000', 0.15), mixHex(S.paper.bg, '#FFFFFF', 0.4), mixHex(S.paper.bg, '#000000', 0.42)]);
    // 6) 글꼴·크기·격자·여백
    var f = typeof spec.font === 'string' ? { family: spec.font } : Object.assign({}, spec.font || {});
    if (!f.family) { f.family = 'system-ui, "Helvetica Neue", Arial, sans-serif'; derived.push('font.family'); }
    var first = f.family.split(',')[0].replace(/["']/g, '').trim();
    if (!f.display) f.display = 900; if (!f.label) f.label = 700;
    if (!f.load) f.load = ['system-ui', 'sans-serif', 'serif', 'monospace'].indexOf(first) >= 0 ? [] : [f.display + ' 100px "' + first + '"', f.label + ' 24px "' + first + '"'];
    var th = { name: spec.name || 'custom', stages: S, font: f,
      label: Object.assign({ size: 24, tracking: 0.2, corner: { size: 24, tracking: 0.18 } }, spec.label), grid: Object.assign({ size: 60, major: 5 }, spec.grid), margin: Object.assign({ x: 150, y: 90 }, spec.margin), derived: derived, mapped: mapped };
    return th;
  }
  // 대비 점검: [{level:'error'|'warn', where, msg}]
  function checkTheme(th) {
    var out = [];
    STAGES.forEach(function (k, i) { var s = th.stages[k];
      [['line', 4.5, 3], ['label', 4.5, 3], ['accent', 3, 2]].forEach(function (r) { var c = contrast(s[r[0]], s.bg); if (c < r[1]) out.push({ level: c < r[2] ? 'error' : 'warn', where: k + '.' + r[0], msg: s[r[0]] + ' / ' + s.bg + ' 대비 ' + c.toFixed(2) + ' (권장 ' + r[1] + ' 이상)' }); });
      var n = th.stages[STAGES[(i + 1) % 3]], cb = contrast(s.bg, n.bg); if (cb < 1.4) out.push({ level: 'warn', where: k + '→' + STAGES[(i + 1) % 3], msg: '두 단계 배경 대비 ' + cb.toFixed(2) + ': 전환 경계가 잘 안 보입니다' });
    });
    if (th.stages.paper.blend === 'multiply' && lum(th.stages.paper.line) > lum(th.stages.paper.bg)) out.push({ level: 'error', where: 'paper.blend', msg: 'multiply에서는 배경보다 밝은 선이 사라집니다 → blend: "normal"' });
    return out;
  }
  // 테마 적용: 완전한 테마든 부분 명세든 받는다. 캐시(종이결)를 지우고, 경고 목록을 돌려준다
  function setTheme(spec) {
    var th = spec && spec.stages && spec.derived ? spec : themeFrom(spec);
    STAGES.forEach(function (k) { var d = INK[k]; Object.keys(d).forEach(function (x) { delete d[x]; }); Object.assign(d, th.stages[k]); });
    ['font', 'label', 'grid', 'margin'].forEach(function (k) { var d = STYLE[k]; Object.keys(d).forEach(function (x) { delete d[x]; }); Object.assign(d, th[k]); });
    FONT = th.font.family; THEME = th; delete cache.paper;
    if (global.DI) { global.DI.FONT = FONT; global.DI.THEME = th; }
    return { theme: th, warnings: checkTheme(th), derived: th.derived || [], mapped: th.mapped || [] };
  }
  function needTheme() { if (!THEME) throw new Error('drafting-ink: 테마가 없습니다. 엔진보다 먼저 window.DI_THEME를 두거나 DI.setTheme({...})를 호출하세요'); }
  // 페이지 UI가 같은 디자인을 쓰도록 CSS 변수로 내보냄: --di-paper-bg, --di-blueprint-accent, ..., --di-font
  function cssVars(el) { needTheme(); el = el || document.documentElement; STAGES.forEach(function (k) { ['bg', 'line', 'accent', 'grid', 'label', 'core'].forEach(function (x) { el.style.setProperty('--di-' + k + '-' + x, INK[k][x]); }); }); el.style.setProperty('--di-font', FONT); }

  // ---------- 이징: 모두 '경과 초 → 0..1' ----------
  var ease = {
    // 임계감쇠 스프링 1-(1+ωt)e^(-ωt): 목표를 넘지 않음. ω=12면 0.5초 뒤에도 1.7% 남으므로 track()이 현재값에서 이어 받음
    spring: function (w) { w = w || 20; return function (s) { return s <= 0 ? 0 : 1 - (1 + w * s) * Math.exp(-w * s); }; },
    expoOut: function (d) { return function (s) { var p = clamp(s / d); return p >= 1 ? 1 : 1 - Math.pow(2, -10 * p); }; },
    expoIn: function (d) { return function (s) { var p = clamp(s / d); return p <= 0 ? 0 : Math.pow(2, 10 * (p - 1)); }; },
    expoInOut: function (d) { return function (s) { var p = clamp(s / d); if (p <= 0) return 0; if (p >= 1) return 1; return p < 0.5 ? Math.pow(2, 20 * p - 10) / 2 : (2 - Math.pow(2, -20 * p + 10)) / 2; }; },
    linear: function (d) { return function (s) { return clamp(s / d); }; },
    hold: function () { return function (s) { return s >= 0 ? 1 : 0; }; }
  };

  // 키프레임 트랙: [[t0, v0], [t1, v1, easeFn], ...]. 각 구간은 '그 시각의 실제 값'에서 출발 → 이어 붙여도 튀지 않음
  function track(keys) {
    return function (t) {
      var v = keys[0][1];
      for (var i = 1; i < keys.length; i++) {
        var k = keys[i]; if (t < k[0]) break;
        var end = i + 1 < keys.length ? Math.min(t, keys[i + 1][0]) : t;
        v = mix(v, k[1], (k[2] || ease.spring(20))(end - k[0]));
      }
      return v;
    };
  }
  // 박자: n번째 박의 시작 시각(lead초 먼저 출발해 박에 착지)
  function beats(bpm, lead) {
    bpm = bpm || 120; lead = lead === undefined ? 0.05 : lead; var spb = 60 / bpm;
    return { spb: spb, at: function (n) { return n * spb - lead; }, of: function (t) { return Math.floor((t + lead) / spb + 1e-9); } };
  }
  // 마디 목록 [{name, start, end}] → 현재 마디
  function bars(list) {
    return function (t) { for (var i = 0; i < list.length; i++) if (t >= list[i].start && t < list[i].end) return { i: i, bar: list[i], lt: t - list[i].start }; var l = list.length - 1; return { i: l, bar: list[l], lt: t - list[l].start }; };
  }

  // ---------- 기하 (점 배열 [[x,y],...]) ----------
  var geo = {
    length: function (p, closed) { var L = 0; for (var i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (closed) L += Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]); return L; },
    // 호 길이 기준 등간격 재표본
    resample: function (p, n, closed) {
      var q = closed ? p.concat([p[0]]) : p, seg = [0];
      for (var i = 1; i < q.length; i++) seg.push(seg[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]));
      var L = seg[seg.length - 1], out = [], j = 1, m = closed ? n : n - 1;
      for (var k = 0; k < n; k++) {
        var s = L * k / m; while (j < seg.length - 1 && seg[j] < s) j++;
        var a = seg[j - 1], b = seg[j], u = b > a ? (s - a) / (b - a) : 0;
        out.push([lerp(q[j - 1][0], q[j][0], u), lerp(q[j - 1][1], q[j][1], u)]);
      }
      return out;
    },
    polygon: function (n, r, rot, cx, cy) { rot = rot === undefined ? -Math.PI / 2 : rot; cx = cx || 0; cy = cy || 0; var o = []; for (var i = 0; i < n; i++) { var a = rot + i * 2 * Math.PI / n; o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return o; },
    circle: function (r, n, cx, cy) { return geo.polygon(n || 160, r, -Math.PI / 2, cx, cy); },
    rect: function (x, y, w, h) { return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]; },
    // 길이 L을 유지한 채 중심각 θ(0→2π)로 굽힘. θ=0: 원점 중심 수평선, θ=2π: 원점 중심 반지름 L/2π 원
    bendLine: function (L, theta, n) {
      n = n || 200; var o = [];
      if (theta < 1e-4) { for (var i = 0; i < n; i++) o.push([-L / 2 + L * i / (n - 1), 0]); return o; }
      var R = L / theta, k = (theta / (2 * Math.PI)) * (L / (2 * Math.PI));
      for (var j = 0; j < n; j++) { var a = -theta / 2 + theta * j / (n - 1); o.push([R * Math.sin(a), -R * (1 - Math.cos(a)) + k]); }
      return o;
    },
    // 열린 선을 닫힌 도형처럼 다루기(왕복) → 닫힌 도형과 모핑 가능
    lineAsClosed: function (pts) { return pts.concat(pts.slice(1, -1).reverse()); },
    // 닫힌 도형 b의 시작점을 a에 맞춰 회전(모핑 시 꼬임 방지)
    align: function (a, b) {
      var n = a.length, best = 0, bd = Infinity, step = Math.max(1, Math.floor(n / 90));
      for (var s = 0; s < n; s += step) { var d = 0; for (var i = 0; i < n; i += 4) { var q = b[(i + s) % n]; d += (a[i][0] - q[0]) * (a[i][0] - q[0]) + (a[i][1] - q[1]) * (a[i][1] - q[1]); } if (d < bd) { bd = d; best = s; } }
      return b.slice(best).concat(b.slice(0, best));
    },
    morph: function (a, b, p, n, closed) { n = n || 240; closed = closed !== false; var A = geo.resample(a, n, closed), B = geo.resample(b, n, closed); if (closed) B = geo.align(A, B); return A.map(function (q, i) { return [lerp(q[0], B[i][0], p), lerp(q[1], B[i][1], p)]; }); },
    move: function (p, o) { var s = o.s === undefined ? 1 : o.s, sy = o.sy === undefined ? s : o.sy, r = o.rot || 0, c = Math.cos(r), sn = Math.sin(r), x = o.x || 0, y = o.y || 0; return p.map(function (q) { var X = q[0] * s, Y = q[1] * sy; return [x + X * c - Y * sn, y + X * sn + Y * c]; }); },
    // 평기어(사다리꼴 치형): z 잇수, r 피치반지름 → 모듈 m=2r/z, 이끝 r+m, 이뿌리 r-1.25m
    gear: function (z, r, rot) {
      rot = rot || 0; var m = 2 * r / z, ra = r + m, rf = r - 1.25 * m, p = 2 * Math.PI / z, o = [];
      for (var i = 0; i < z; i++) { var c = rot + i * p; [[rf, -0.5], [rf, -0.3], [ra, -0.17], [ra, 0.17], [rf, 0.3]].forEach(function (d) { var a = c + d[1] * p; o.push([d[0] * Math.cos(a), d[0] * Math.sin(a)]); }); }
      return o;
    },
    // 맞물림: 기어1(z1, rot1)과 방향 φ에 놓인 기어2(z2)의 회전각
    meshRot: function (z1, rot1, z2, phi) { var p2 = 2 * Math.PI / z2; return (phi + Math.PI - p2 / 2) - (rot1 - phi) * (z1 / z2); },
    // 육각 격자 중심(꼭짓점이 위인 육각형, 외접반지름 r): rings=1 → 7개, 2 → 19개
    hexCenters: function (rings, r) { var o = [], w = Math.sqrt(3) * r; for (var q = -rings; q <= rings; q++) for (var s = Math.max(-rings, -q - rings); s <= Math.min(rings, -q + rings); s++) o.push([w * (q + s / 2), 1.5 * r * s]); return o; },
    // 정육면체 선화: rx, ry 회전, persp 0(평행)→1(원근). 반환 {visible, hidden} 2D 선분
    cube: function (size, rx, ry, persp, cx, cy) {
      var h = size / 2, V = [], D = size * 3.2;
      for (var i = 0; i < 8; i++) V.push([(i & 1 ? h : -h), (i & 2 ? h : -h), (i & 4 ? h : -h)]);
      function rot(v) { var x = v[0], y = v[1], z = v[2], c = Math.cos(ry), s = Math.sin(ry); var x1 = x * c + z * s, z1 = -x * s + z * c; c = Math.cos(rx); s = Math.sin(rx); return [x1, y * c - z1 * s, y * s + z1 * c]; }
      var R = V.map(rot), P = R.map(function (v) { var k = lerp(1, D / (D + v[2]), persp || 0); return [(cx || 0) + v[0] * k, (cy || 0) + v[1] * k]; });
      var F = [[0, 1, 3, 2, [0, 0, -1]], [4, 5, 7, 6, [0, 0, 1]], [0, 1, 5, 4, [0, -1, 0]], [2, 3, 7, 6, [0, 1, 0]], [0, 2, 6, 4, [-1, 0, 0]], [1, 3, 7, 5, [1, 0, 0]]];
      var vis = F.map(function (f) { return rot(f[4])[2] < 0; }), E = {}, out = { visible: [], hidden: [] };
      F.forEach(function (f, fi) { for (var e = 0; e < 4; e++) { var a = f[e], b = f[(e + 1) % 4], key = Math.min(a, b) + '-' + Math.max(a, b); E[key] = E[key] || { a: a, b: b, v: false }; E[key].v = E[key].v || vis[fi]; } });
      Object.keys(E).forEach(function (k) { var e = E[k]; (e.v ? out.visible : out.hidden).push([P[e.a], P[e.b]]); });
      return out;
    }
  };

  // ---------- 캐시: 종이 결, 종이 이(tooth) ----------
  var cache = {};
  function canvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function paperTexture() {
    if (cache.paper) return cache.paper;
    var c = canvas(W, H), x = c.getContext('2d'), r = rng(7), P = INK.paper, gc = P.grainColors;
    x.fillStyle = P.bg; x.fillRect(0, 0, W, H);
    if (!P.grain) return (cache.paper = c);
    for (var i = 0; i < 520; i++) { x.globalAlpha = 0.01 + r() * 0.014; x.fillStyle = r() < 0.5 ? gc[0] : gc[1]; x.beginPath(); x.ellipse(r() * W, r() * H, 20 + r() * 120, 10 + r() * 60, r() * 3, 0, 7); x.fill(); }
    x.globalAlpha = 0.18; x.strokeStyle = gc[2]; x.lineWidth = 0.8;
    for (var f = 0; f < 260; f++) { var fx = r() * W, fy = r() * H, a = r() * 6.28, l = 4 + r() * 14; x.beginPath(); x.moveTo(fx, fy); x.quadraticCurveTo(fx + Math.cos(a) * l * 0.6 + r() * 4, fy + Math.sin(a) * l * 0.6, fx + Math.cos(a) * l, fy + Math.sin(a) * l); x.stroke(); }
    x.globalAlpha = 1;
    var img = x.getImageData(0, 0, W, H), d = img.data;
    for (var p = 0; p < d.length; p += 4) { var n = (r() - 0.5) * 16; d[p] += n; d[p + 1] += n; d[p + 2] += n; }
    x.putImageData(img, 0, 0);
    return (cache.paper = c);
  }
  function toothTexture() {
    if (cache.tooth) return cache.tooth;
    var c = canvas(W, H), x = c.getContext('2d'), img = x.createImageData(W, H), d = img.data, r = rng(13);
    for (var p = 0; p < d.length; p += 4) { var v = r(); d[p + 3] = v > 0.62 ? Math.floor((v - 0.62) * 560) : 0; }
    x.putImageData(img, 0, 0);
    return (cache.tooth = c);
  }
  function layer(name) { return cache[name] || (cache[name] = canvas(W, H)); }

  // ---------- 그리기 기본 ----------
  function path(c, pts, closed) { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (var i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); if (closed) c.closePath(); }
  // 연필 흔들림: 사인파 두 개, 위상은 초당 8번 바뀜(결정론적)
  function wobble(pts, t, amp, seed, closed) {
    var ph = Math.floor(t * 8), a1 = hash(seed + ph) * 6.283, a2 = hash(seed + ph + 0.37) * 6.283, s = 0, o = [];
    for (var i = 0; i < pts.length; i++) {
      var p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(pts.length - 1, i + 1)];
      if (closed) { p0 = pts[(i - 1 + pts.length) % pts.length]; p1 = pts[(i + 1) % pts.length]; }
      if (i) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      var dx = p1[0] - p0[0], dy = p1[1] - p0[1], l = Math.hypot(dx, dy) || 1, off = amp * (0.65 * Math.sin(s / 61 + a1) + 0.35 * Math.sin(s / 19 + a2));
      o.push([pts[i][0] - dy / l * off, pts[i][1] + dx / l * off]);
    }
    return o;
  }
  function densify(pts, closed, step) { var L = geo.length(pts, closed); var n = Math.max(2, Math.min(1400, Math.round(L / (step || 6)))); return geo.resample(pts, n, closed); }

  // 선: o = {closed, width, color, accent, dash, t, seed, alpha}
  function stroke(c, ink, pts, o) {
    o = o || {}; if (!pts || pts.length < 2) return;
    var I = INK[ink], col = o.color || (o.accent ? I.accent : I.line), t = o.t || 0, seed = o.seed || 1;
    c.save(); c.lineJoin = 'round'; c.lineCap = 'round';
    if (ink === 'paper') {
      var w = o.width || 3, P = densify(pts, o.closed, 6);
      if (o.dash) c.setLineDash([12, 9]);
      c.strokeStyle = col;
      c.globalAlpha = 0.9 * (o.alpha === undefined ? 1 : o.alpha); c.lineWidth = w; path(c, wobble(P, t, 1.7, seed, o.closed), o.closed); c.stroke();
      c.globalAlpha = 0.4 * (o.alpha === undefined ? 1 : o.alpha); c.lineWidth = w / 2; path(c, wobble(P, t, 3.4, seed + 9, o.closed), o.closed); c.stroke();
    } else if (ink === 'blueprint') {
      c.strokeStyle = col; c.globalAlpha = o.alpha === undefined ? 1 : o.alpha;
      if (o.dash) { c.setLineDash([12, 9]); c.lineWidth = o.width || 2; c.globalAlpha *= 0.8; } else c.lineWidth = o.width || 3.5;
      path(c, pts, o.closed); c.stroke();
    } else {
      var hw = o.width || 4; c.globalAlpha = o.alpha === undefined ? 1 : o.alpha;
      if (o.dash) c.setLineDash([12, 9]);
      c.strokeStyle = o.color || I.line; c.lineWidth = hw; path(c, pts, o.closed); c.stroke();
      c.strokeStyle = I.core; c.lineWidth = hw * 0.3; path(c, pts, o.closed); c.stroke();
    }
    c.restore();
  }
  function segments(c, ink, segs, o) { segs.forEach(function (s, i) { stroke(c, ink, s, Object.assign({}, o, { seed: (o && o.seed || 1) + i * 3 })); }); }

  // 채움: paper=대각 해칭(한 줄씩), blueprint=가는 해칭, hologram=수평 주사선(두께=밝기)
  // o = {angle, spacing, progress, cross, color, light, t, seed, width}
  function hatch(c, ink, pts, o) {
    o = o || {}; var I = INK[ink], prog = o.progress === undefined ? 1 : o.progress; if (prog <= 0) return;
    var holo = ink === 'hologram', ang = o.angle !== undefined ? o.angle : (holo ? 0 : -Math.PI / 4);
    var sp = o.spacing || (holo ? 8 : ink === 'paper' ? 10 : 12), col = o.color || (ink === 'paper' ? I.accent : I.line);
    var minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    pts.forEach(function (p) { minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]); miny = Math.min(miny, p[1]); maxy = Math.max(maxy, p[1]); });
    var cx = (minx + maxx) / 2, cy = (miny + maxy) / 2, R = Math.hypot(maxx - minx, maxy - miny) / 2 + 4, ux = Math.cos(ang), uy = Math.sin(ang), n = Math.ceil(R / sp);
    c.save(); path(c, pts, true); c.clip(); c.strokeStyle = col; c.lineCap = 'butt';
    var total = 2 * n + 1, shown = Math.floor(total * clamp(prog) + 1e-6), t = o.t || 0, seed = o.seed || 3;
    for (var k = -n, idx = 0; k <= n && idx < shown; k++, idx++) {
      var d = k * sp, ox = cx - uy * d, oy = cy + ux * d;
      if (ink === 'paper') {
        var j = hash(seed + k * 1.7 + Math.floor(t * 8)) * 2 - 1;
        c.globalAlpha = 0.85; c.lineWidth = o.width || 1.9;
        c.beginPath(); c.moveTo(ox - ux * R, oy - uy * R + j); c.lineTo(ox + ux * R + j, oy + uy * R); c.stroke();
      } else if (holo) {
        var light = o.light === undefined ? 0.7 : (typeof o.light === 'function' ? o.light(oy) : o.light);
        c.globalAlpha = 1; c.lineWidth = 0.6 + 6 * clamp(light);
        c.beginPath(); c.moveTo(ox - ux * R, oy - uy * R); c.lineTo(ox + ux * R, oy + uy * R); c.stroke();
      } else {
        c.globalAlpha = 0.85; c.lineWidth = o.width || 1.2;
        c.beginPath(); c.moveTo(ox - ux * R, oy - uy * R); c.lineTo(ox + ux * R, oy + uy * R); c.stroke();
      }
    }
    c.restore();
    if (o.cross) hatch(c, ink, pts, Object.assign({}, o, { cross: false, angle: ang + Math.PI / 2, progress: o.cross === true ? prog : o.cross, seed: seed + 50 }));
  }

  // 큰 글자: 글자 모양으로 자른 해칭/주사선 + 이중 윤곽. o = {size, fit, weight, align, progress, light, sy(세로 압착 0..1), outline}
  function type(c, ink, text, x, y, o) {
    o = o || {}; var I = INK[ink], weight = o.weight || STYLE.font.display, size = o.size || 200;
    var s = layer('typeScratch'), sc = s.getContext('2d');
    sc.setTransform(1, 0, 0, 1, 0, 0);
    sc.font = weight + ' ' + size + 'px ' + FONT;
    if (o.fit) { size = size * o.fit / sc.measureText(text).width; sc.font = weight + ' ' + size + 'px ' + FONT; }
    var tw = sc.measureText(text).width, align = o.align || 'center', x0 = align === 'center' ? x - tw / 2 : align === 'right' ? x - tw : x;
    var sy = o.sy === undefined ? 1 : o.sy; if (sy <= 0.002) return { size: size, width: tw };
    var cap = size * 0.72, box = [[x0 - 10, y - cap * sy - 20], [x0 + tw + 10, y - cap * sy - 20], [x0 + tw + 10, y + 20], [x0 - 10, y + 20]];
    // 보조 캔버스는 글자 둘레만 지우고 옮긴다(화면 전체 복사 비용 절약)
    var rx = Math.max(0, Math.floor(x0 - 40)), ry = Math.max(0, Math.floor(y - size * 1.1)), rw = Math.min(W - rx, Math.ceil(tw + 80)), rh = Math.min(H - ry, Math.ceil(size * 1.45));
    if (rw <= 0 || rh <= 0) return { size: size, width: tw };
    sc.clearRect(rx, ry, rw, rh);
    sc.save(); sc.translate(0, y); sc.scale(1, sy); sc.translate(0, -y);
    var fillPts = [[x0 - 10, y - cap - 20], [x0 + tw + 10, y - cap - 20], [x0 + tw + 10, y + 20], [x0 - 10, y + 20]];
    hatch(sc, ink, fillPts, { progress: o.progress, light: o.light, spacing: o.spacing || (ink === 'paper' ? 7.5 : ink === 'blueprint' ? 10 : 8), color: o.color || (ink === 'paper' ? (o.accent ? I.accent : I.line) : I.line), t: o.t, seed: o.seed, width: o.hatchWidth || (ink === 'paper' ? 2.2 : undefined), cross: o.cross });
    sc.globalCompositeOperation = 'destination-in'; sc.fillStyle = '#000'; sc.textBaseline = 'alphabetic'; sc.fillText(text, x0, y);
    sc.globalCompositeOperation = 'source-over';
    if (o.outline !== false) {
      sc.lineJoin = 'round'; sc.strokeStyle = o.color || (o.accent ? I.accent : I.line);
      if (ink === 'paper') { sc.globalAlpha = 0.85; sc.lineWidth = 2; sc.strokeText(text, x0, y); sc.globalAlpha = 0.4; sc.lineWidth = 1.2; sc.strokeText(text, x0 + 1.6, y + 1.2); }
      else if (ink === 'blueprint') { sc.lineWidth = 2; sc.strokeText(text, x0, y); }
      else { sc.lineWidth = 2.5; sc.strokeText(text, x0, y); }
    }
    sc.restore(); sc.globalAlpha = 1;
    c.drawImage(s, rx, ry, rw, rh, rx, ry, rw, rh);
    return { size: size, width: tw, x0: x0, cap: cap, box: box };
  }

  // 작은 레이블: 크기·굵기·자간 기본값은 테마(label.size, font.label, label.tracking)
  function label(c, ink, text, x, y, o) {
    o = o || {}; var size = o.size || STYLE.label.size, track = (o.tracking === undefined ? STYLE.label.tracking : o.tracking) * size;
    c.save(); c.fillStyle = o.color || (o.accent ? INK[ink].accent : INK[ink].label); c.font = (o.weight || STYLE.font.label) + ' ' + size + 'px ' + FONT; c.textBaseline = 'alphabetic';
    var chars = String(text).split(''), widths = chars.map(function (ch) { return c.measureText(ch).width; }), tw = widths.reduce(function (a, b) { return a + b; }, 0) + track * (chars.length - 1);
    var vis = o.chars === undefined ? chars.length : Math.floor(o.chars), cx = o.align === 'right' ? x - tw : o.align === 'center' ? x - tw / 2 : x;
    for (var i = 0; i < vis && i < chars.length; i++) { c.fillText(chars[i], cx, y); cx += widths[i] + track; }
    c.restore(); return tw;
  }
  // 모서리 레이블: 왼쪽 위 'FIG. 07 — GEAR', 오른쪽 아래 'BEAT 27 / 60'
  function corners(c, ink, fig, beat) { var m = STYLE.margin; var k = STYLE.label.corner || {}; label(c, ink, fig, m.x, m.y + 22, { size: k.size, tracking: k.tracking }); label(c, ink, beat, W - m.x, H - m.y + 10, { size: k.size, tracking: k.tracking, align: 'right' }); }

  // 배경 + 격자(테마 grid.size 간격, grid.major칸마다 진하게)
  function background(c, ink) {
    if (ink === 'paper') c.drawImage(paperTexture(), 0, 0); else { c.fillStyle = INK[ink].bg; c.fillRect(0, 0, W, H); }
    var g = INK[ink].grid, a1 = INK[ink].gridAlpha[0], a2 = INK[ink].gridAlpha[1], gs = STYLE.grid.size, mj = STYLE.grid.major;
    if (!gs) return;
    c.save(); c.strokeStyle = g; c.lineWidth = ink === 'paper' ? 1.4 : 1.2;
    for (var x = 0, i = 0; x <= W; x += gs, i++) { c.globalAlpha = i % mj === 0 ? a2 : a1; c.beginPath(); c.moveTo(x + 0.5, 0); c.lineTo(x + 0.5, H); c.stroke(); }
    for (var y = 0, j = 0; y <= H; y += gs, j++) { c.globalAlpha = j % mj === 0 ? a2 : a1; c.beginPath(); c.moveTo(0, y + 0.5); c.lineTo(W, y + 0.5); c.stroke(); }
    c.restore();
  }

  // 잉크 한 겹: 배경 → 잉크 레이어에 장면 → (종이면 이 지우기 + multiply) → 합성. clip(c)로 영역 제한(전환용)
  function pass(c, ink, draw, clip) {
    needTheme(); c.save();
    if (clip) { c.beginPath(); clip(c); c.clip(); }
    background(c, ink);
    var L = layer('ink'), lc = L.getContext('2d');
    lc.setTransform(1, 0, 0, 1, 0, 0); lc.globalCompositeOperation = 'source-over'; lc.globalAlpha = 1; lc.clearRect(0, 0, W, H);
    draw(lc, ink);
    if (ink === 'paper') { lc.globalCompositeOperation = 'destination-out'; lc.globalAlpha = 0.55; lc.drawImage(toothTexture(), 0, 0); lc.globalAlpha = 1; lc.globalCompositeOperation = 'source-over'; if (INK.paper.blend === 'multiply') c.globalCompositeOperation = 'multiply'; }
    c.drawImage(L, 0, 0); c.globalCompositeOperation = 'source-over';
    c.restore();
  }
  // 전환 1: 모양이 화면을 단단한 경계로 덮음 → clip 함수 반환
  function floodClip(pts) { return function (c) { c.moveTo(pts[0][0], pts[0][1]); for (var i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.closePath(); }; }
  // 전환 2: 수평 주사선 하나. y 위쪽은 새 잉크
  function scanClip(y) { return function (c) { c.rect(0, 0, W, y); }; }
  function scanLine(c, y, ink) { c.save(); c.fillStyle = INK[ink].line; c.fillRect(0, y - 2, W, 4); c.fillStyle = INK[ink].core; c.fillRect(0, y - 0.6, W, 1.2); c.restore(); }

  // ---------- 재생기 ----------
  // opts = {canvas, duration, render(ctx,t), loop, poster(움직임 줄이기 때 멈출 시각), onTime(t)}
  function player(opts) {
    var cv = opts.canvas, ctx = cv.getContext('2d'); cv.width = W; cv.height = H;
    var t = 0, playing = true, speed = 1, last = null, dur = opts.duration;
    var reduce = false; try { reduce = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
    function draw() { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; opts.render(ctx, t); if (opts.onTime) opts.onTime(t, playing); }
    function tick(now) {
      if (last !== null && playing) { t += (now - last) / 1000 * speed; if (t >= dur) { if (opts.loop === false) { t = dur; playing = false; } else t = t % dur; } }
      last = now; draw(); requestAnimationFrame(tick);
    }
    var api = {
      seek: function (s) { t = clamp(s, 0, dur); draw(); }, play: function () { playing = true; }, pause: function () { playing = false; },
      toggle: function () { playing = !playing; return playing; }, speed: function (v) { speed = v; }, get time() { return t; }, get playing() { return playing; }, duration: dur
    };
    if (reduce) { playing = false; t = opts.poster || 0; }
    var start = function () { requestAnimationFrame(tick); };
    needTheme();
    var loads = STYLE.font.load || [];
    if (loads.length && document.fonts && document.fonts.load) Promise.all(loads.map(function (f) { return document.fonts.load(f); })).then(start, start); else start();
    global.__DI_seek = api.seek; // 검증 스크립트용
    return api;
  }

  global.DI = { W: W, H: H, INK: INK, STYLE: STYLE, STAGES: STAGES, FONT: FONT, THEME: null, setTheme: setTheme, themeFrom: themeFrom, checkTheme: checkTheme, cssVars: cssVars,
    color: { hex2rgb: hex2rgb, rgb2hex: rgb2hex, mix: mixHex, rgba: rgba, lum: lum, contrast: contrast }, clamp: clamp, lerp: lerp, mix: mix, hash: hash, rng: rng, ease: ease, track: track, beats: beats, bars: bars, geo: geo,
    path: path, wobble: wobble, stroke: stroke, segments: segments, hatch: hatch, type: type, label: label, corners: corners, background: background,
    pass: pass, floodClip: floodClip, scanClip: scanClip, scanLine: scanLine, player: player };
  if (global.DI_THEME) setTheme(global.DI_THEME); // 엔진보다 먼저 둔 테마가 있으면 바로 적용
})(window);
