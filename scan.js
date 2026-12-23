/* Turns six pictures of a cube into one cube.
   1. classify: name the 54 stickers, judging color mix rather than brightness.
   2. arrange: work out which way up each side goes. Sides may come in any
      order at any angle, because very few arrangements make a real cube.
   3. read: both of the above, plus swapping doubtful stickers (red and orange,
      say) when the first reading can't exist.
   Results are held white side down with green in front. */
(function (G) {
  'use strict';
  const C = G.Cube, F = C.FACES, LETTERS = ['W', 'Y', 'R', 'O', 'B', 'G'];
  const lin = c => (c /= 255) > .04045 ? ((c + .055) / 1.055) ** 2.4 : c / 12.92;
  // color with brightness divided out, plus a little of the brightness itself
  function feature(rgb, tint) {
    const l = rgb.map((c, i) => Math.max(.001, lin(c)) / (tint ? tint[i] : 1)), m = Math.max(...l);
    const f = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
    const [r, g, b] = l.map(c => c / m);
    const x = f((.4124 * r + .3576 * g + .1805 * b) / .9505), y = f(.2126 * r + .7152 * g + .0722 * b), z = f((.0193 * r + .1192 * g + .9505 * b) / 1.089);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z), 25 * Math.cbrt(m)];
  }
  // how the light colors something white
  function tintOf(white) { const l = white.map(lin), top = Math.max(.001, ...l); return l.map(c => Math.max(.35, c / top)); }
  // Could this center be the color asked for? Once white is known, tint corrects the rest.
  function plausible(rgb, want, tint) {
    if (want === 'W') { const l = rgb.map(lin); return Math.min(...l) > .12 * Math.max(...l) && l[0] > .4 * l[2] && l[0] > .4 * l[1]; }
    const c = feature(rgb, tint), d = k => dist(c, REF_F[k]), best = LETTERS.reduce((a, b) => d(b) < d(a) ? b : a);
    // red and orange are too close to refuse either; read() sorts them out
    return d(want) < 1.2 * d(best) || ('RO'.includes(want) && 'RO'.includes(best));
  }
  const dist = (a, b) => Math.hypot((a[0] - b[0]) * .6, a[1] - b[1], a[2] - b[2], a[3] - b[3]);
  const REF = { W: [235, 235, 235], Y: [235, 210, 40], R: [185, 25, 40], O: [250, 110, 35], B: [20, 80, 190], G: [20, 150, 75] };
  const REF_F = Object.fromEntries(LETTERS.map(k => [k, feature(REF[k])]));
  const guess = rgb => { const c = feature(rgb); return LETTERS.reduce((a, b) => dist(c, REF_F[b]) < dist(c, REF_F[a]) ? b : a); };

  function classify(sides, told) { // sides: 6 arrays of 9 rgb; told: center colors, if known
    const flat = sides.flat(), mids = sides.map(s => s[4]);
    const known = told ? told.indexOf('W') : -1;
    // the least colorful center is white; its tint is the light's tint
    const grey = c => Math.min(...c.map(lin)) / Math.max(.001, ...c.map(lin));
    const white = (known >= 0 ? mids[known] : mids.reduce((a, b) => grey(b) > grey(a) ? b : a)), tint = tintOf(white);
    const feats = flat.map(c => feature(c, tint)), centers = sides.map((_, i) => feats[i * 9 + 4]);
    let names = told || null, cost = Infinity;
    if (!told) (function perm(done, left, c) {
      if (c >= cost) return;
      if (!left.length) { names = done; cost = c; return; }
      for (const k of left) perm(done.concat(k), left.filter(q => q !== k), c + dist(centers[done.length], REF_F[k]));
    })([], LETTERS, 0);
    let means = centers, out, d;
    for (let round = 0; round < 4; round++) {
      d = feats.map(c => means.map(m => dist(c, m)));
      out = Array(54).fill(-1); const room = Array(6).fill(8), pairs = [];
      for (let i = 0; i < 6; i++) out[i * 9 + 4] = i;
      d.forEach((row, i) => { if (i % 9 !== 4) row.forEach((v, k) => pairs.push([v - Math.min(...row.filter((_, j) => j !== k)), i, k])); });
      pairs.sort((a, b) => a[0] - b[0]);
      for (const [, i, k] of pairs) if (out[i] < 0 && room[k]) { out[i] = k; room[k]--; }
      means = means.map((_, k) => { const g = feats.filter((_, i) => out[i] === k); return [0, 1, 2, 3].map(j => g.reduce((s, c) => s + c[j], 0) / 9); });
    }
    // cheapest trades between two stickers, most doubtful first
    const trades = [];
    for (let i = 0; i < 54; i++) for (let j = i + 1; j < 54; j++) {
      if (i % 9 === 4 || j % 9 === 4 || out[i] === out[j]) continue;
      trades.push([d[i][out[j]] + d[j][out[i]] - d[i][out[i]] - d[j][out[j]], i, j]);
    }
    trades.sort((a, b) => a[0] - b[0]);
    return { colors: out.map(k => names[k]), trades: trades.slice(0, 40).map(t => t.slice(1)) };
  }

  // ---------- fitting the sides together ----------
  const STANDARD = { U: 'Y', R: 'O', F: 'G', D: 'W', L: 'R', B: 'B' };
  const SCHEMES = [];
  for (const u of ['Y', 'R', 'O', 'B', 'G']) {
    const ring = ['G', 'Y', 'R', 'O', 'B'].filter(c => c !== u), [f, a, b, c] = ring;
    for (const [r, k, l] of [[a, b, c], [a, c, b], [b, a, c], [b, c, a], [c, a, b], [c, b, a]]) SCHEMES.push({ U: u, D: 'W', F: f, R: r, B: k, L: l });
  }
  const quarter = a => [6, 3, 0, 7, 4, 1, 8, 5, 2].map(i => a[i]);
  const ORDER = [0, 2, 1, 5, 4, 3]; // U F R B L D
  const faceOf = i => Math.floor(i / 9);
  const PIECES = ORDER.map((f, n) => {
    const placed = ORDER.slice(0, n + 1), ready = s => s.some(i => faceOf(i) === f) && s.every(i => placed.includes(faceOf(i)));
    return { corners: G.FastCube.CORNERS.filter(ready), edges: G.FastCube.EDGES.filter(ready) };
  });
  const spin = (a, b, c) => a < b && a < c ? a + b + c : b < c ? b + c + a : c + a + b;
  const odd = p => { let n = 0; for (let i = 0; i < p.length; i++) for (let j = 0; j < i; j++) if (p[j] > p[i]) n ^= 1; return n; };

  function fit(colors, scheme, max) { // every way to turn the sides into a solvable cube
    const st = Array(54).fill('?'), found = new Map();
    const views = F.map(f => {
      const i = [0, 1, 2, 3, 4, 5].find(k => colors[k * 9 + 4] === scheme[f]);
      if (i === undefined) return [];
      const v = [colors.slice(i * 9, i * 9 + 9)]; for (let k = 0; k < 3; k++) v.push(quarter(v[k]));
      return v.filter((a, k) => v.findIndex(b => b.join() === a.join()) === k);
    });
    const homeC = new Set(G.FastCube.CORNERS.map(c => spin(...c.map(i => scheme[F[faceOf(i)]]))));
    const homeE = new Set(G.FastCube.EDGES.map(e => e.map(i => scheme[F[faceOf(i)]]).sort().join('')));
    (function place(n, used) {
      if (found.size >= max) return;
      if (n === 6) {
        const at = F.map(f => scheme[f]), q = G.FastCube.toCubie(st.map(c => at.indexOf(c)));
        const sum = a => a.reduce((x, y) => x + y, 0);
        if (q.cp.length === 8 && q.ep.length === 12 && sum(q.co) % 3 === 0 && sum(q.eo) % 2 === 0 && odd(q.cp) === odd(q.ep)) found.set(st.join(''), st.slice());
        return;
      }
      for (const v of views[ORDER[n]]) {
        for (let i = 0; i < 9; i++) st[ORDER[n] * 9 + i] = v[i];
        const now = new Set(used); let ok = true;
        for (const c of PIECES[n].corners) { const s = spin(st[c[0]], st[c[1]], st[c[2]]); if (!homeC.has(s) || now.has(s)) { ok = false; break; } now.add(s); }
        if (ok) for (const e of PIECES[n].edges) { const s = [st[e[0]], st[e[1]]].sort().join(''); if (!homeE.has(s) || now.has(s)) { ok = false; break; } now.add(s); }
        if (ok) place(n + 1, now);
      }
    })(0, new Set());
    return [...found.values()];
  }
  function arrange(colors, max = 24) {
    const usual = fit(colors, STANDARD, max);
    if (usual.length) return usual;
    for (const s of SCHEMES) { const r = fit(colors, s, max); if (r.length) return r; } // cubes with another color layout
    return [];
  }
  const swap = (c, [i, j]) => { const n = c.slice(); [n[i], n[j]] = [n[j], n[i]]; return n; };
  function repair({ colors, trades }) {
    const attempt = c => { const r = fit(c, STANDARD, 24); return r.length ? { colors: c, cubes: r } : null; };
    for (const t of trades) { const r = attempt(swap(colors, t)); if (r) return r; }
    const few = trades.slice(0, 24);
    for (let b = 1; b < few.length; b++) for (let a = 0; a < b; a++) {
      if (few[a].some(i => few[b].includes(i))) continue;
      const r = attempt(swap(swap(colors, few[a]), few[b])); if (r) return r;
    }
    return null;
  }
  // told may be wrong (orange shown when red was asked for), so fall back to the colors themselves
  function read(sides, told) {
    const tries = (told ? [told, null] : [null]).map(t => classify(sides, t));
    for (const t of tries) { const cubes = arrange(t.colors); if (cubes.length) return { colors: t.colors, cubes }; }
    for (const t of tries) { const r = repair(t); if (r) return r; }
    return { colors: tries[0].colors, cubes: [] };
  }

  // the same cube, held white side down with green in front when possible
  function hold(st) {
    const spinY = s => [s, ...['y', 'y2', "y'"].map(m => C.applyMove(s, m))];
    const down = [[], ['z2'], ['x'], ["x'"], ['z'], ["z'"]].map(m => C.applyMoves(st, m)).find(s => s[31] === 'W');
    return down ? spinY(down).find(s => s[22] === 'G') || down : st;
  }
  G.Scan = { classify, arrange, read, hold, guess, feature, dist, quarter, STANDARD, tintOf, plausible };
})(typeof window !== 'undefined' ? window : globalThis);
