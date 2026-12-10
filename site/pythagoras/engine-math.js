/* drafting-ink math module v1.2 — engine.js 다음에 불러온다.
 * DI.expr  : 수식 문자열 → 함수 (eval/new Function 없이 직접 파싱 → 아티팩트 CSP에서도 동작)
 * DI.num   : 심프슨 적분, 누적 사다리꼴, 수치 미분, 이분법, 표본화, 숫자 포맷
 * DI.plane : 수학 좌표 ↔ 화면 좌표, 축·눈금·레이블
 * DI.geo.trim / pointAt / tangentAt : 경로를 호 길이 비율로 자르기·위치·접선
 * DI.arrow, DI.dot : 잉크별 화살표·점
 * DI.inset, DI.bracket, DI.labelAt : 확대경 원형 창, 치수 괄호, 시각에 맞춰 타자되는 레이블
 */
(function (DI) {
  'use strict';
  var geo = DI.geo, clamp = DI.clamp, lerp = DI.lerp;

  // ---------- 수식 파서 ----------
  // 문법: + - * / ^, 괄호, 암묵적 곱(2t, βt, 2sin(t)), 함수 sin cos tan asin acos atan sinh cosh tanh exp log ln sqrt abs min max, 상수 pi π e
  var FUNCS = { sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
    exp: Math.exp, log: Math.log, ln: Math.log, sqrt: Math.sqrt, abs: Math.abs, min: Math.min, max: Math.max };
  var CONSTS = { pi: Math.PI, 'π': Math.PI, e: Math.E };
  function compile(src, vars) {
    vars = vars || ['t'];
    var names = Object.keys(FUNCS).concat(Object.keys(CONSTS), vars).sort(function (a, b) { return b.length - a.length; });
    var toks = [], s = String(src), i = 0;
    while (i < s.length) {
      var ch = s[i];
      if (/\s/.test(ch)) { i++; continue; }
      var m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
      if (m) { toks.push({ k: 'n', v: parseFloat(m[1]) }); i += m[1].length; continue; }
      if ('+-*/^(),'.indexOf(ch) >= 0) { toks.push({ k: ch }); i++; continue; }
      var hit = null; for (var j = 0; j < names.length; j++) if (s.substr(i, names[j].length) === names[j]) { hit = names[j]; break; }
      if (!hit) throw new Error('알 수 없는 기호: "' + s.slice(i, i + 6) + '"');
      toks.push({ k: FUNCS[hit] ? 'f' : CONSTS[hit] !== undefined ? 'c' : 'v', v: hit }); i += hit.length;
    }
    var p = 0;
    function peek() { return toks[p]; }
    function eat(k) { var t = toks[p]; if (!t || t.k !== k) throw new Error('"' + k + '"가 필요한 자리'); p++; return t; }
    function startsPrimary(t) { return t && (t.k === 'n' || t.k === 'v' || t.k === 'c' || t.k === 'f' || t.k === '('); }
    function expr() { var a = term(); while (peek() && (peek().k === '+' || peek().k === '-')) { var op = toks[p++].k, b = term(); a = op === '+' ? add(a, b) : sub(a, b); } return a; }
    function term() {
      var a = unary();
      for (;;) {
        var t = peek();
        if (t && (t.k === '*' || t.k === '/')) { p++; var b = unary(); a = t.k === '*' ? mul(a, b) : div(a, b); }
        else if (startsPrimary(t)) { a = mul(a, power()); } // 암묵적 곱
        else return a;
      }
    }
    function unary() { var t = peek(); if (t && t.k === '-') { p++; var u = unary(); return function (e) { return -u(e); }; } if (t && t.k === '+') { p++; return unary(); } return power(); }
    function power() { var b = primary(); if (peek() && peek().k === '^') { p++; var x = unary(); return function (e) { return Math.pow(b(e), x(e)); }; } return b; }
    function primary() {
      var t = toks[p++]; if (!t) throw new Error('식이 끝났습니다');
      if (t.k === 'n') { var v = t.v; return function () { return v; }; }
      if (t.k === 'c') { var cv = CONSTS[t.v]; return function () { return cv; }; }
      if (t.k === 'v') { var name = t.v; return function (e) { return e[name]; }; }
      if (t.k === '(') { var inner = expr(); eat(')'); return inner; }
      if (t.k === 'f') {
        var fn = FUNCS[t.v], args = [];
        if (peek() && peek().k === '(') { p++; args.push(expr()); while (peek() && peek().k === ',') { p++; args.push(expr()); } eat(')'); }
        else args.push(power()); // sin t 처럼 괄호 없는 인수
        return function (e) { return fn.apply(null, args.map(function (a) { return a(e); })); };
      }
      throw new Error('"' + t.k + '" 위치가 잘못됨');
    }
    function add(a, b) { return function (e) { return a(e) + b(e); }; }
    function sub(a, b) { return function (e) { return a(e) - b(e); }; }
    function mul(a, b) { return function (e) { return a(e) * b(e); }; }
    function div(a, b) { return function (e) { return a(e) / b(e); }; }
    if (!toks.length) throw new Error('식이 비어 있습니다');
    var root = expr(); if (p < toks.length) throw new Error('해석하지 못한 부분이 남음');
    return root; // root({t:0.3, β:1.04})
  }

  // ---------- 수치 ----------
  var num = {
    simpson: function (f, a, b, n) { n = n || 400; if (n % 2) n++; var h = (b - a) / n, s = f(a) + f(b); for (var i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2); return s * h / 3; },
    simpsonSamples: function (ys, dx) { var n = ys.length - 1; if (n % 2) return num.trapz(ys, dx); var s = ys[0] + ys[n]; for (var i = 1; i < n; i++) s += ys[i] * (i % 2 ? 4 : 2); return s * dx / 3; },
    trapz: function (ys, dx) { var s = 0; for (var i = 1; i < ys.length; i++) s += (ys[i] + ys[i - 1]) * dx / 2; return s; },
    cumtrapz: function (ys, dx) { var o = [0]; for (var i = 1; i < ys.length; i++) o.push(o[i - 1] + (ys[i] + ys[i - 1]) * dx / 2); return o; },
    deriv: function (f, x, h) { h = h || 1e-5; return (f(x + h) - f(x - h)) / (2 * h); },
    bisect: function (g, lo, hi, it) { it = it || 100; var glo = g(lo); for (var i = 0; i < it; i++) { var m = (lo + hi) / 2, gm = g(m); if ((gm > 0) === (glo > 0)) { lo = m; glo = gm; } else hi = m; } return (lo + hi) / 2; },
    sample: function (f, a, b, n) { var o = []; for (var i = 0; i <= n; i++) o.push(f(a + (b - a) * i / n)); return o; },
    interp: function (ys, u) { var n = ys.length - 1, x = clamp(u) * n, i = Math.min(n - 1, Math.floor(x)); return lerp(ys[i], ys[i + 1], x - i); },
    niceTicks: function (lo, hi, count) { var span = hi - lo, raw = span / (count || 5), mag = Math.pow(10, Math.floor(Math.log10(raw))), st = [1, 2, 2.5, 5, 10].map(function (k) { return k * mag; }).find(function (k) { return k >= raw; }), o = []; for (var v = Math.ceil(lo / st) * st; v <= hi + 1e-9; v += st) o.push(+v.toFixed(10)); return o; },
    fmt: function (v, d) { d = d === undefined ? 3 : d; var r = (Math.abs(v) < Math.pow(10, -d) / 2 ? 0 : v).toFixed(d); return r; }
  };

  // ---------- 좌표평면 ----------
  // o = {box:[x0,x1,y0,y1], rect:[px,py,pw,ph], equal:true}  → 화면 사각형 안에 수학 상자를 맞춤(equal이면 축척 동일)
  function plane(o) {
    var b = o.box, r = o.rect, sx = r[2] / (b[1] - b[0]), sy = r[3] / (b[3] - b[2]);
    if (o.equal) sx = sy = Math.min(sx, sy);
    var cx = r[0] + r[2] / 2, cy = r[1] + r[3] / 2, mx = (b[0] + b[1]) / 2, my = (b[2] + b[3]) / 2;
    var P = function (q) { return [cx + (q[0] - mx) * sx, cy - (q[1] - my) * sy]; };
    return {
      sx: sx, sy: sy, rect: r, P: P, pts: function (a) { return a.map(P); }, X: function (v) { return cx + (v - mx) * sx; }, Y: function (v) { return cy - (v - my) * sy; },
      inv: function (q) { return [mx + (q[0] - cx) / sx, my - (q[1] - cy) / sy]; },
      vis: [mx - r[2] / 2 / sx, mx + r[2] / 2 / sx, my - r[3] / 2 / sy, my + r[3] / 2 / sy]
    };
  }
  // 축: o = {progress, xAxisAt(기본 y=0, 범위 밖이면 아래 끝), yAxisAt(없으면 y축 생략), xTicks, yTicks, fmt, xLabel, yLabel, labels(0..1 레이블 타자), t}
  function axes(c, ink, pl, o) {
    o = o || {}; var v = pl.vis, pr = o.progress === undefined ? 1 : o.progress, lab = o.labels === undefined ? 1 : o.labels, fmt = o.fmt || function (x) { return String(x); };
    var ya = o.xAxisAt !== undefined ? o.xAxisAt : (v[2] <= 0 && v[3] >= 0 ? 0 : v[2]), yPx = pl.Y(ya);
    var x0 = pl.rect[0], x1 = pl.rect[0] + pl.rect[2];
    if (pr > 0) DI.stroke(c, ink, [[x0, yPx], [lerp(x0, x1, pr), yPx]], { t: o.t, seed: 21, width: ink === 'paper' ? 2.6 : 2.5 });
    (o.xTicks || []).forEach(function (tv, i) { var X = pl.X(tv); if (X < x0 - 1 || X > lerp(x0, x1, pr) + 1) return;
      DI.stroke(c, ink, [[X, yPx - 8], [X, yPx + 8]], { t: o.t, seed: 40 + i, width: 2 });
      var s = fmt(tv); DI.label(c, ink, s, X, yPx + 38, { size: 22, weight: 600, tracking: 0.06, align: 'center', chars: s.length * lab }); });
    if (o.yAxisAt !== undefined) {
      var X0 = pl.X(o.yAxisAt), yTop = pl.rect[1], yBot = pl.rect[1] + pl.rect[3];
      if (pr > 0) DI.stroke(c, ink, [[X0, yBot], [X0, lerp(yBot, yTop, pr)]], { t: o.t, seed: 22, width: ink === 'paper' ? 2.6 : 2.5 });
      (o.yTicks || []).forEach(function (tv, i) { var Y = pl.Y(tv); if (Y > yBot + 1 || Y < lerp(yBot, yTop, pr) - 1) return;
        DI.stroke(c, ink, [[X0 - 8, Y], [X0 + 8, Y]], { t: o.t, seed: 60 + i, width: 2 });
        var s = fmt(tv); DI.label(c, ink, s, X0 - 18, Y + 8, { size: 22, weight: 600, tracking: 0.06, align: 'right', chars: s.length * lab }); });
      if (o.yLabel) DI.label(c, ink, o.yLabel, X0 + 16, yTop + 6, { size: 22, weight: 700, tracking: 0.18, chars: o.yLabel.length * lab });
    }
    if (o.xLabel) DI.label(c, ink, o.xLabel, x1, yPx - 18, { size: 22, weight: 700, tracking: 0.18, align: 'right', chars: o.xLabel.length * lab });
    return yPx;
  }

  // ---------- 경로 도구 ----------
  function cum(pts) { var s = [0]; for (var i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return s; }
  // 호 길이 비율 p까지만 남긴 경로(선이 그려지는 효과)
  geo.trim = function (pts, p) {
    p = clamp(p); if (p >= 1) return pts; if (p <= 0) return [pts[0], pts[0]];
    var s = cum(pts), L = s[s.length - 1] * p, o = [pts[0]];
    for (var i = 1; i < pts.length; i++) { if (s[i] < L) { o.push(pts[i]); continue; } var u = (L - s[i - 1]) / (s[i] - s[i - 1] || 1); o.push([lerp(pts[i - 1][0], pts[i][0], u), lerp(pts[i - 1][1], pts[i][1], u)]); break; }
    return o;
  };
  geo.pointAt = function (pts, p) { var t = geo.trim(pts, p); return t[t.length - 1]; };

  // ---------- 화살표·점 ----------
  function arrow(c, ink, a, b, o) {
    o = o || {}; var dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); if (L < 2) return;
    var ux = dx / L, uy = dy / L, h = Math.min(o.head || 18, L * 0.45), w = h * 0.5;
    DI.stroke(c, ink, [a, b], Object.assign({}, o, { closed: false }));
    DI.stroke(c, ink, [[b[0] - ux * h - uy * w, b[1] - uy * h + ux * w], b, [b[0] - ux * h + uy * w, b[1] - uy * h - ux * w]], Object.assign({}, o, { closed: false, seed: (o.seed || 1) + 5 }));
  }
  // o = {r, hollow, accent, scale}
  function dot(c, ink, p, o) {
    o = o || {}; var r = (o.r || 9) * (o.scale === undefined ? 1 : o.scale); if (r < 0.5) return;
    var I = DI.INK[ink], col = o.accent ? I.accent : I.line, ring = geo.circle(r, 28, p[0], p[1]);
    if (o.hollow) {
      c.save(); c.fillStyle = ink === 'paper' ? DI.color.rgba(I.bg, 0.9) : I.bg; c.beginPath(); c.arc(p[0], p[1], r, 0, 7); c.fill(); c.restore();
      DI.stroke(c, ink, ring, { closed: true, accent: o.accent, width: ink === 'hologram' ? 3 : 2.4, t: o.t, seed: o.seed });
    } else {
      c.save(); c.fillStyle = col; c.globalAlpha = ink === 'paper' ? 0.9 : 1; c.beginPath(); c.arc(p[0], p[1], r, 0, 7); c.fill();
      if (ink === 'hologram') { c.fillStyle = I.core; c.beginPath(); c.arc(p[0], p[1], r * 0.45, 0, 7); c.fill(); }
      c.restore();
    }
  }

  // 시각 lt에 맞춰 start부터 dur초 동안 타자되는 레이블
  function labelAt(c, ink, s, x, y, o, lt, start, dur) { var oo = Object.assign({ size: 22, weight: 700, tracking: 0.14 }, o || {}); oo.chars = s.length * clamp((lt - start) / (dur || 0.4)); if (oo.chars < 1) return; DI.label(c, ink, s, x, y, oo); }
  // 치수 괄호(세로): x에서 y0~y1
  function bracket(c, ink, lt, x, y0, y1) { DI.stroke(c, ink, [[x - 10, y0], [x, y0], [x, y1], [x - 10, y1]], { accent: true, width: 3, t: lt }); }
  // 확대경: 화면 점 src 주변을 f배로 키워 at에 반지름 r 원형 창으로. prog(초)로 스프링 등장. items(map)에서 map(p)로 좌표를 바꿔 그린다
  function inset(c, ink, lt, src, at, r, f, prog, items) {
    var sc = DI.ease.spring(26)(prog); if (sc < 0.02) return;
    var map = function (p) { return [at[0] + (p[0] - src[0]) * f, at[1] + (p[1] - src[1]) * f]; }, rr = r * sc, dd = Math.hypot(src[0] - at[0], src[1] - at[1]) || 1;
    DI.stroke(c, ink, [src, [at[0] + (src[0] - at[0]) / dd * rr, at[1] + (src[1] - at[1]) / dd * rr]], { dash: true, t: lt, accent: true });
    c.save(); c.beginPath(); c.arc(at[0], at[1], rr, 0, Math.PI * 2); c.clip(); c.fillStyle = DI.INK[ink].bg; c.fillRect(at[0] - rr, at[1] - rr, 2 * rr, 2 * rr); items(map); c.restore();
    DI.stroke(c, ink, geo.circle(rr, 90, at[0], at[1]), { closed: true, accent: true, width: 3.5, t: lt });
    DI.label(c, ink, '×' + f, at[0] + rr * 0.72, at[1] - rr * 0.72, { size: 22, weight: 800, tracking: 0.1, accent: true });
  }

  DI.expr = { compile: compile, FUNCS: FUNCS, CONSTS: CONSTS };
  DI.num = num; DI.plane = plane; DI.axes = axes; DI.arrow = arrow; DI.dot = dot; DI.labelAt = labelAt; DI.bracket = bracket; DI.inset = inset;
})(window.DI);
