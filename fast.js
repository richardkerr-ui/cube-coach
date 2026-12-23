/* Fast solver: Kociemba's two-phase method.
   Phase 1 reaches a cube that needs only U, D and half turns of the other sides.
   Phase 2 finishes it with those turns. It keeps looking for a shorter total
   until the time runs out, so the result is short but not proven shortest. */
(function (G) {
  'use strict';
  const C = G.Cube, F = C.FACES;
  const at = s => F.indexOf(s[0]) * 9 + +s[1] - 1;
  const CF = ['U9 R1 F3', 'U7 F1 L3', 'U1 L1 B3', 'U3 B1 R3', 'D3 F9 R7', 'D1 L9 F7', 'D7 B9 L7', 'D9 R9 B7'].map(s => s.split(' ').map(at));
  const EF = ['U6 R2', 'U8 F2', 'U4 L2', 'U2 B2', 'D6 R8', 'D2 F8', 'D4 L8', 'D8 B8', 'F6 R4', 'F4 L6', 'B6 L4', 'B4 R6'].map(s => s.split(' ').map(at));
  const faceOf = i => Math.floor(i / 9);
  const cNames = CF.map(c => c.map(faceOf).join('')), eNames = EF.map(e => e.map(faceOf).join(''));

  function toCubie(f) { // f: 54 face numbers
    const q = { cp: [], co: [], ep: [], eo: [] };
    for (const c of CF) for (let o = 0; o < 3; o++) {
      const k = cNames.indexOf('' + f[c[o]] + f[c[(o + 1) % 3]] + f[c[(o + 2) % 3]]);
      if (k >= 0) { q.cp.push(k); q.co.push(o); }
    }
    for (const e of EF) for (let o = 0; o < 2; o++) {
      const k = eNames.indexOf('' + f[e[o]] + f[e[1 - o]]);
      if (k >= 0) { q.ep.push(k); q.eo.push(o); }
    }
    return q;
  }
  const mul = (a, m) => ({
    cp: m.cp.map(i => a.cp[i]), co: m.cp.map((i, j) => (a.co[i] + m.co[j]) % 3),
    ep: m.ep.map(i => a.ep[i]), eo: m.ep.map((i, j) => a.eo[i] ^ m.eo[j]),
  });

  const MOVES = F.flatMap(f => [f, f + '2', f + "'"]);
  const P2 = MOVES.map((m, i) => i).filter(i => 'UD'.includes(MOVES[i][0]) || MOVES[i][1] === '2');
  const solved = Array.from({ length: 54 }, (_, i) => faceOf(i));
  const CUBIE = MOVES.map(m => toCubie(C.applyMove(solved, m)));

  // ---------- coordinates ----------
  const getTwist = co => { let t = 0; for (let i = 0; i < 7; i++) t = t * 3 + co[i]; return t; };
  const setTwist = t => { const co = Array(8); let s = 0; for (let i = 6; i >= 0; i--) { co[i] = t % 3; s += co[i]; t = (t - co[i]) / 3; } co[7] = (3 - s % 3) % 3; return co; };
  const getFlip = eo => { let t = 0; for (let i = 0; i < 11; i++) t = t * 2 + eo[i]; return t; };
  const setFlip = t => { const eo = Array(12); let s = 0; for (let i = 10; i >= 0; i--) { eo[i] = t & 1; s ^= eo[i]; t >>= 1; } eo[11] = s; return eo; };
  const MASKS = [], MASK_ID = new Int16Array(4096);
  for (let m = 0; m < 4096; m++) { let n = 0; for (let b = m; b; b &= b - 1) n++; if (n === 4) { MASK_ID[m] = MASKS.length; MASKS.push(m); } }
  const maskOf = ep => ep.reduce((m, e, i) => e > 7 ? m | 1 << i : m, 0);
  const rank = p => { let r = 0; const n = p.length; for (let i = 0; i < n; i++) { let c = 0; for (let j = i + 1; j < n; j++) if (p[j] < p[i]) c++; r = r * (n - i) + c; } return r; };
  const unrank = (r, n) => {
    const d = Array(n); for (let i = n - 1; i >= 0; i--) { d[i] = r % (n - i); r = Math.floor(r / (n - i)); }
    const pool = Array.from({ length: n }, (_, i) => i); return d.map(k => pool.splice(k, 1)[0]);
  };

  let T = null;
  function tables() {
    if (T) return T;
    const table = (size, moves, step) => {
      const t = new Uint16Array(size * moves.length);
      for (let i = 0; i < size; i++) { const f = step(i); moves.forEach((m, k) => { t[i * moves.length + k] = f(CUBIE[m]); }); }
      return t;
    };
    const all = MOVES.map((_, i) => i);
    const twist = table(2187, all, i => { const a = setTwist(i); return m => getTwist(m.cp.map((k, j) => (a[k] + m.co[j]) % 3)); });
    const flip = table(2048, all, i => { const a = setFlip(i); return m => getFlip(m.ep.map((k, j) => a[k] ^ m.eo[j])); });
    const slice = table(495, all, i => { const a = MASKS[i]; return m => MASK_ID[m.ep.reduce((r, k, j) => r | ((a >> k) & 1) << j, 0)]; });
    const cp = table(40320, P2, i => { const a = unrank(i, 8); return m => rank(m.cp.map(k => a[k])); });
    const ep = table(40320, P2, i => { const a = unrank(i, 8); return m => rank(m.ep.slice(0, 8).map(k => a[k])); });
    const sp = table(24, P2, i => { const a = unrank(i, 4); return m => rank(m.ep.slice(8).map(k => a[k - 8])); });
    // distance to goal for a pair of coordinates, by breadth-first search
    const prune = (A, B, nb, n, start) => {
      const size = A.length / n * nb, d = new Int8Array(size).fill(-1), queue = new Int32Array(size);
      let head = 0, tail = 1; queue[0] = start; d[start] = 0;
      while (head < tail) {
        const x = queue[head++], a = Math.floor(x / nb), b = x % nb;
        for (let k = 0; k < n; k++) { const y = A[a * n + k] * nb + B[b * n + k]; if (d[y] < 0) { d[y] = d[x] + 1; queue[tail++] = y; } }
      }
      return d;
    };
    const goal = MASK_ID[0xf00];
    T = { twist, flip, slice, cp, ep, sp, goal,
      pt: prune(twist, slice, 495, 18, goal), pf: prune(flip, slice, 495, 18, goal),
      pc: prune(cp, sp, 24, 10, 0), pe: prune(ep, sp, 24, 10, 0) };
    return T;
  }

  function solve(st, ms = 1500) {
    const t = tables(), stop = Date.now() + ms;
    const centers = F.map((_, i) => st[i * 9 + 4]);
    const start = toCubie(st.map(c => centers.indexOf(c)));
    if (start.cp.length !== 8 || start.ep.length !== 12) throw new Error('UNSOLVABLE');
    let best = null, limit = 31, nodes = 0, over = false;
    const one = [], two = [];
    const skip = (f, last) => f === last || (last >= 3 && f === last - 3); // same side, or opposite sides in the wrong order

    function phase2(cp, ep, sp, left, last) {
      if (Math.max(t.pc[cp * 24 + sp], t.pe[ep * 24 + sp]) > left) return false;
      if (!left) return true;
      for (let k = 0; k < 10; k++) {
        const f = Math.floor(P2[k] / 3);
        if (skip(f, last)) continue;
        two.push(P2[k]);
        if (phase2(t.cp[cp * 10 + k], t.ep[ep * 10 + k], t.sp[sp * 10 + k], left - 1, f)) return true;
        two.pop();
      }
      return false;
    }
    function finish(last) {
      let q = start; for (const m of one) q = mul(q, CUBIE[m]);
      const cp = rank(q.cp), ep = rank(q.ep.slice(0, 8)), sp = rank(q.ep.slice(8).map(e => e - 8));
      const from = Math.max(t.pc[cp * 24 + sp], t.pe[ep * 24 + sp]);
      // long endings are slow to search, so only allow them until something is found
      const most = Math.min(limit - 1 - one.length, best ? 11 : 18);
      for (let d = from; d <= most; d++) {
        two.length = 0;
        if (phase2(cp, ep, sp, d, last)) { best = [one.map(m => MOVES[m]), two.map(m => MOVES[m])]; limit = one.length + d; return; }
      }
    }
    function phase1(tw, fl, sl, left, last) {
      if (over || ((++nodes & 1023) === 0 && best && Date.now() > stop)) { over = true; return; }
      if (Math.max(t.pt[tw * 495 + sl], t.pf[fl * 495 + sl]) > left) return;
      if (!left) { finish(last); if (best && ((limit <= 19 && one.length > 8) || Date.now() > stop)) over = true; return; }
      for (let m = 0; m < 18 && !over; m++) {
        const f = Math.floor(m / 3);
        if (skip(f, last)) continue;
        one.push(m);
        phase1(t.twist[tw * 18 + m], t.flip[fl * 18 + m], t.slice[sl * 18 + m], left - 1, f);
        one.pop();
      }
    }
    const tw = getTwist(start.co), fl = getFlip(start.eo), sl = MASK_ID[maskOf(start.ep)];
    for (let d = 0; d < limit && d <= 20 && !over; d++) phase1(tw, fl, sl, d, -1);
    return [{ id: 'setup', moves: best[0] }, { id: 'finish', moves: best[1] }].filter(s => s.moves.length);
  }
  G.FastCube = { solve, tables, toCubie, CORNERS: CF, EDGES: EF };
})(typeof window !== 'undefined' ? window : globalThis);
