/* Cube model + beginner (layer by layer) solver.
   Coordinates: x = right, y = up, z = toward the viewer (front).
   State: array of 54 color letters in face order U R F D L B, each face
   row-major as seen looking straight at that face. */
(function (G) {
  'use strict';
  const FACES = ['U', 'R', 'F', 'D', 'L', 'B'];
  const NORMAL = { U: [0, 1, 0], R: [1, 0, 0], F: [0, 0, 1], D: [0, -1, 0], L: [-1, 0, 0], B: [0, 0, -1] };
  const UP = NORMAL.U;

  function faceletPos(face, idx) {
    const r = Math.floor(idx / 3), c = idx % 3;
    switch (face) {
      case 'U': return [c - 1, 1, r - 1];
      case 'D': return [c - 1, -1, 1 - r];
      case 'F': return [c - 1, 1 - r, 1];
      case 'B': return [1 - c, 1 - r, -1];
      case 'R': return [1, 1 - r, 1 - c];
      case 'L': return [-1, 1 - r, c - 1];
    }
  }

  const SLOTS = [];
  FACES.forEach(f => { for (let i = 0; i < 9; i++) SLOTS.push({ p: faceletPos(f, i), n: NORMAL[f].slice(), face: f, idx: i }); });
  const key = (p, n) => p.join(',') + '|' + n.join(',');
  const SLOT_INDEX = new Map(SLOTS.map((s, i) => [key(s.p, s.n), i]));

  // quarter turns q, positive = counter-clockwise looking from +axis (right-hand rule)
  function rot(v, axis, q) {
    let [x, y, z] = v; q = ((q % 4) + 4) % 4;
    for (let k = 0; k < q; k++) {
      if (axis === 0) [y, z] = [-z, y];
      else if (axis === 1) [x, z] = [z, -x];
      else [x, y] = [-y, x];
    }
    return [x, y, z];
  }

  const ALL = [-1, 0, 1];
  const MOVE_DEF = {
    R: { axis: 0, layers: [1], q: -1 }, L: { axis: 0, layers: [-1], q: 1 },
    U: { axis: 1, layers: [1], q: -1 }, D: { axis: 1, layers: [-1], q: 1 },
    F: { axis: 2, layers: [1], q: -1 }, B: { axis: 2, layers: [-1], q: 1 },
    x: { axis: 0, layers: ALL, q: -1 }, y: { axis: 1, layers: ALL, q: -1 }, z: { axis: 2, layers: ALL, q: -1 },
  };

  function parseMove(m) {
    const base = m[0], suf = m.slice(1);
    const mult = suf === "'" ? -1 : suf === '2' ? 2 : 1;
    const d = MOVE_DEF[base];
    if (!d) throw new Error('Unknown move ' + m);
    return { base, mult, axis: d.axis, layers: d.layers, q: d.q * mult };
  }

  const PERM = {};
  function permFor(m) {
    if (!PERM[m]) {
      const pm = parseMove(m);
      PERM[m] = SLOTS.map((s, i) => pm.layers.includes(s.p[pm.axis])
        ? SLOT_INDEX.get(key(rot(s.p, pm.axis, pm.q), rot(s.n, pm.axis, pm.q))) : i);
    }
    return PERM[m];
  }
  function applyMove(st, m) {
    const p = permFor(m), out = new Array(54);
    for (let i = 0; i < 54; i++) out[p[i]] = st[i];
    return out;
  }
  const applyMoves = (st, ms) => { for (const m of ms) st = applyMove(st, m); return st; };
  function invertMove(m) {
    const pm = parseMove(m);
    return pm.mult === 2 ? m : pm.mult === 1 ? pm.base + "'" : pm.base;
  }
  function simplify(moves) {
    const out = [];
    for (const m of moves) {
      const pm = parseMove(m);
      if (out.length && out[out.length - 1][0] === pm.base) {
        const prev = parseMove(out.pop());
        const q = (((prev.mult + pm.mult) % 4) + 4) % 4;
        if (q === 1) out.push(pm.base);
        else if (q === 2) out.push(pm.base + '2');
        else if (q === 3) out.push(pm.base + "'");
      } else out.push(m);
    }
    return out;
  }

  // ---------- piece helpers ----------
  const add = (...vs) => vs.reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
  const colorAt = (st, p, n) => st[SLOT_INDEX.get(key(p, n))];
  const center = (st, n) => colorAt(st, n, n);
  const POS_EDGES = [], POS_CORNERS = [];
  for (const x of ALL) for (const y of ALL) for (const z of ALL) {
    const nz = (x !== 0) + (y !== 0) + (z !== 0);
    if (nz === 2) POS_EDGES.push([x, y, z]);
    if (nz === 3) POS_CORNERS.push([x, y, z]);
  }
  function normalsOf(p) {
    const ns = [];
    for (let a = 0; a < 3; a++) if (p[a]) { const n = [0, 0, 0]; n[a] = p[a]; ns.push(n); }
    return ns;
  }
  const piece = (st, p) => normalsOf(p).map(n => colorAt(st, p, n));
  const sig = cols => cols.slice().sort().join('');
  function findPiece(st, cols) {
    const list = cols.length === 2 ? POS_EDGES : POS_CORNERS, s = sig(cols);
    for (const p of list) if (sig(piece(st, p)) === s) return p;
    return null;
  }
  const pieceSolved = (st, p) => normalsOf(p).every(n => colorAt(st, p, n) === center(st, n));
  const positioned = (st, p) => sig(piece(st, p)) === sig(normalsOf(p).map(n => center(st, n)));
  function isSolved(st) {
    for (let f = 0; f < 6; f++) { const c = st[f * 9 + 4]; for (let i = 0; i < 9; i++) if (st[f * 9 + i] !== c) return false; }
    return true;
  }

  // ---------- validation ----------
  function validate(st) {
    const errs = [];
    if (st.some(c => !c || c === '?')) { errs.push('Some stickers still have no color.'); return errs; }
    const centers = FACES.map((f, i) => st[i * 9 + 4]);
    if (new Set(centers).size !== 6) errs.push('The six center stickers must all be different colors.');
    const counts = {};
    st.forEach(c => counts[c] = (counts[c] || 0) + 1);
    for (const c in counts) if (counts[c] !== 9) errs.push(`There are ${counts[c]} ${c} stickers (should be 9).`);
    if (errs.length) return errs;
    for (const [list, label] of [[POS_CORNERS, 'corner'], [POS_EDGES, 'edge']]) {
      const homes = new Set(list.map(p => sig(normalsOf(p).map(n => center(st, n)))));
      const seen = new Set();
      for (const p of list) {
        const s = sig(piece(st, p));
        if (!homes.has(s)) { errs.push(`One ${label} has a color combination that doesn't exist on a real cube.`); break; }
        if (seen.has(s)) { errs.push(`Two ${label}s have the same colors.`); break; }
        seen.add(s);
      }
    }
    return errs;
  }

  // ---------- solver ----------
  const SIDES = ['F', 'R', 'B', 'L'];
  const RIGHT = { F: 'R', R: 'B', B: 'L', L: 'F' };
  const LEFT = { F: 'L', L: 'B', B: 'R', R: 'F' };
  const FACE_MOVES = [];
  FACES.forEach(f => ['', "'", '2'].forEach(s => FACE_MOVES.push(f + s)));
  const OPP = { U: 'D', D: 'U', R: 'L', L: 'R', F: 'B', B: 'F' };
  const ORDER = { U: 0, D: 1, R: 2, L: 3, F: 4, B: 5 };
  const inv = m => m.endsWith("'") ? m[0] : m.endsWith('2') ? m : m + "'";
  const P = (f) => f + "'";

  function searchSeq(st, goal, maxDepth, moves) {
    moves = moves || FACE_MOVES;
    const path = [];
    function dfs(s, depth, last) {
      if (depth === 0) return goal(s);
      for (const m of moves) {
        const f = m[0];
        if (last && (f === last || (OPP[f] === last && ORDER[f] < ORDER[last]))) continue;
        path.push(m);
        if (dfs(applyMove(s, m), depth - 1, f)) return true;
        path.pop();
      }
      return false;
    }
    for (let d = 0; d <= maxDepth; d++) if (dfs(st, d, null)) return path.slice();
    return null;
  }
  // breadth search over "macro" move sequences
  function macroSearch(st, macros, goal, maxDepth) {
    let frontier = [{ s: st, seq: [] }];
    if (goal(st)) return [];
    for (let d = 0; d < maxDepth; d++) {
      const next = [];
      for (const node of frontier) for (const mac of macros) {
        const s = applyMoves(node.s, mac), seq = node.seq.concat(mac);
        if (goal(s)) return seq;
        next.push({ s, seq });
      }
      frontier = next;
    }
    return null;
  }
  const uTurns = k => Array(k).fill('U');

  function solve(input) {
    let st = input.slice();
    const steps = [];
    let cur = null;
    const begin = id => { cur = { id, moves: [] }; };
    const doM = ms => { for (const m of ms) { st = applyMove(st, m); cur.moves.push(m); } };
    const end = () => { cur.moves = simplify(cur.moves); if (cur.moves.length) steps.push(cur); };
    const fail = why => { throw new Error('UNSOLVABLE: ' + why); };

    // 0. white center to the bottom
    begin('orient');
    const white = 'W';
    const rots = [[], ['x'], ["x'"], ['x2'], ['z'], ["z'"]].find(r => center(applyMoves(st, r), NORMAL.D) === white);
    if (!rots) fail('no white center');
    doM(rots); end();

    const W = center(st, NORMAL.D), Y = center(st, UP);
    const crossSolved = s => SIDES.every(f => pieceSolved(s, add(NORMAL.D, NORMAL[f])));

    // 1. daisy + 2. white cross
    if (!crossSolved(st)) {
      begin('daisy');
      const petals = s => SIDES.filter(f => colorAt(s, add(UP, NORMAL[f]), UP) === W).length;
      let guard = 0;
      while (petals(st) < 4 && guard++ < 8) {
        const n = petals(st);
        const seq = searchSeq(st, s => petals(s) > n, 6);
        if (!seq) fail('daisy');
        doM(seq);
      }
      end();

      begin('cross');
      guard = 0;
      while (!crossSolved(st) && guard++ < 24) {
        let did = false;
        for (const f of SIDES) {
          const p = add(UP, NORMAL[f]);
          if (colorAt(st, p, UP) === W && colorAt(st, p, NORMAL[f]) === center(st, NORMAL[f])) { doM([f + '2']); did = true; }
        }
        if (!did) doM(['U']);
      }
      if (!crossSolved(st)) fail('cross');
      end();
    }

    // 3. white corners
    begin('corners');
    const trigger = f => { const r = RIGHT[f]; return [r, 'U', P(r), "U'"]; };
    for (const f of SIDES) {
      const r = RIGHT[f];
      const target = add(NORMAL.D, NORMAL[f], NORMAL[r]);
      if (pieceSolved(st, target)) continue;
      const cols = [W, center(st, NORMAL[f]), center(st, NORMAL[r])];
      let p = findPiece(st, cols);
      if (p[1] === -1) {
        const f2 = SIDES.find(s => sig(add(NORMAL.D, NORMAL[s], NORMAL[RIGHT[s]]).map(String)) === sig(p.map(String)) &&
          add(NORMAL.D, NORMAL[s], NORMAL[RIGHT[s]]).join() === p.join());
        doM(trigger(f2));
        p = findPiece(st, cols);
      }
      let g = 0;
      while (!(p[0] === target[0] && p[2] === target[2]) && g++ < 4) { doM(['U']); p = findPiece(st, cols); }
      g = 0;
      while (!pieceSolved(st, target) && g++ < 6) doM(trigger(f));
      if (!pieceSolved(st, target)) fail('corner');
    }
    end();

    // 4. middle layer edges
    begin('middle');
    const rightAlg = f => { const r = RIGHT[f]; return ['U', r, "U'", P(r), "U'", P(f), 'U', f]; };
    const leftAlg = f => { const l = LEFT[f]; return ["U'", P(l), 'U', l, 'U', f, "U'", P(f)]; };
    const midSlots = SIDES.map(f => add(NORMAL[f], NORMAL[RIGHT[f]]));
    const middleSolved = () => midSlots.every(p => pieceSolved(st, p));
    let guard = 0;
    while (!middleSolved() && guard++ < 16) {
      const cand = POS_EDGES.find(p => p[1] === 1 && !piece(st, p).includes(Y));
      if (cand) {
        const cols = piece(st, cand);
        let p = cand, g = 0;
        const sideN = q => [q[0], 0, q[2]];
        while (colorAt(st, p, sideN(p)) !== center(st, sideN(p)) && g++ < 4) { doM(['U']); p = findPiece(st, cols); }
        const f = FACES.find(F => NORMAL[F].join() === sideN(p).join());
        if (colorAt(st, p, UP) === center(st, NORMAL[RIGHT[f]])) doM(rightAlg(f)); else doM(leftAlg(f));
      } else {
        const f = SIDES.find(F => !pieceSolved(st, add(NORMAL[F], NORMAL[RIGHT[F]])));
        doM(rightAlg(f));
      }
    }
    if (!middleSolved()) fail('middle');
    end();

    // 5. yellow cross
    begin('yellowCross');
    const fru = ['F', 'R', 'U', "R'", "U'", "F'"];
    const yUp = (s, f) => colorAt(s, add(UP, NORMAL[f]), UP) === Y;
    const crossUp = s => SIDES.every(f => yUp(s, f));
    guard = 0;
    while (!crossUp(st) && guard++ < 6) {
      const count = SIDES.filter(f => yUp(st, f)).length;
      if (count === 0) { doM(fru); continue; }
      let done = false;
      for (let k = 0; k < 4 && !done; k++) {
        const s = applyMoves(st, uTurns(k));
        if ((yUp(s, 'L') && yUp(s, 'R')) || (yUp(s, 'B') && yUp(s, 'L'))) { doM(uTurns(k).concat(fru)); done = true; }
      }
      if (!done) fail('yellow cross');
    }
    if (!crossUp(st)) fail('yellow cross');
    end();

    // 6. yellow edges match side centers
    begin('yellowEdges');
    const sune = f => { const r = RIGHT[f]; return [r, 'U', P(r), 'U', r, 'U2', P(r), 'U']; };
    const edgesMatch = s => SIDES.every(f => colorAt(s, add(UP, NORMAL[f]), NORMAL[f]) === center(s, NORMAL[f]));
    const alignK = s => { for (let k = 0; k < 4; k++) if (edgesMatch(applyMoves(s, uTurns(k)))) return k; return -1; };
    const macrosE = [];
    for (let k = 0; k < 4; k++) for (const f of SIDES) macrosE.push(uTurns(k).concat(sune(f)));
    const seqE = macroSearch(st, macrosE, s => alignK(s) >= 0, 3);
    if (!seqE) fail('yellow edges');
    doM(seqE); doM(uTurns(alignK(st)));
    end();

    // 7. position yellow corners
    begin('positionCorners');
    const niklas = f => { const r = RIGHT[f], l = LEFT[f]; return ['U', r, "U'", P(l), 'U', P(r), "U'", l]; };
    const uCorners = POS_CORNERS.filter(p => p[1] === 1);
    const allPos = s => uCorners.every(p => positioned(s, p));
    const seqC = macroSearch(st, SIDES.map(niklas), allPos, 4);
    if (!seqC) fail('corner positions');
    doM(seqC);
    end();

    // 8. orient yellow corners
    begin('orientCorners');
    const ufr = [1, 1, 1];
    const allUp = () => uCorners.every(p => colorAt(st, p, UP) === Y);
    guard = 0;
    while (!allUp() && guard++ < 8) {
      let k = 0; while (colorAt(st, ufr, UP) === Y && k++ < 4) doM(['U']);
      let r = 0; while (colorAt(st, ufr, UP) !== Y && r++ < 6) doM(["R'", "D'", 'R', 'D']);
    }
    for (let k = 0; k < 4 && !isSolved(st); k++) doM(['U']);
    end();

    if (!isSolved(st)) fail('final');
    return steps;
  }

  function solvedState(centers) { // centers: {U:'W', ...}
    const st = [];
    FACES.forEach(f => { for (let i = 0; i < 9; i++) st.push(centers[f]); });
    return st;
  }
  function randomScramble(n) {
    n = n || 25; const out = []; let last = '';
    while (out.length < n) {
      const m = FACE_MOVES[Math.floor(Math.random() * FACE_MOVES.length)];
      if (m[0] === last) continue;
      last = m[0]; out.push(m);
    }
    return out;
  }

  G.Cube = {
    FACES, NORMAL, SLOTS, parseMove, applyMove, applyMoves, invertMove, simplify,
    solve, validate, isSolved, solvedState, randomScramble, inv,
  };
})(typeof window !== 'undefined' ? window : globalThis);
