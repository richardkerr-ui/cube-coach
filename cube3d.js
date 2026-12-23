/* CSS 3D cube. Sticker elements stay in fixed slots; a turn rotates the
   elements of one layer, then the caller repaints with the new state. */
const COLORS = { W: '#f7f7f4', Y: '#ffd500', R: '#c8102e', O: '#ff6a13', B: '#0a53d6', G: '#009b48', '?': '#73757d' };

class Cube3D {
  constructor(host) {
    this.host = host; this.rx = -28; this.ry = -36; this.gen = 0; this.state = null;
    this.el = document.createElement('div'); this.el.className = 'c3'; host.append(this.el);
    this.items = []; this.stk = [];
    for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++)
      if (x || y || z) for (const f of Cube.FACES) this.add('body', [x, y, z], Cube.NORMAL[f], 1, 0.5);
    for (const s of Cube.SLOTS) this.stk.push(this.add('stk', s.p, s.n, 0.88, 0.512));
    this.resizer = new ResizeObserver(() => this.layout()); this.resizer.observe(host);
    this.layout(); this.look();
    let last = null;
    host.addEventListener('pointerdown', e => { last = [e.clientX, e.clientY]; host.setPointerCapture(e.pointerId); this.el.classList.remove('glide'); });
    host.addEventListener('pointermove', e => {
      if (!last) return;
      this.ry += (e.clientX - last[0]) * 0.5;
      this.rx = Math.max(-90, Math.min(90, this.rx - (e.clientY - last[1]) * 0.5));
      last = [e.clientX, e.clientY]; this.look();
    });
    for (const t of ['pointerup', 'pointercancel']) host.addEventListener(t, () => { last = null; });
  }
  add(cls, p, n, size, off) {
    const el = document.createElement('div'); el.className = cls; this.el.append(el);
    const a = n[1] ? [1, 0, 0] : [0, 1, 0];
    const cross = (b, c) => [b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0]];
    const u = cross(a, n), v = cross(n, u);
    this.items.push({ el, p, size, u, v, w: n, t: p.map((c, i) => c + n[i] * off) });
    return el;
  }
  layout() {
    this.S = Math.max(16, Math.min(this.host.clientWidth, this.host.clientHeight) / 5.6);
    for (const it of this.items) {
      const s = it.size * this.S;
      Object.assign(it.el.style, { width: s + 'px', height: s + 'px', left: -s / 2 + 'px', top: -s / 2 + 'px' });
      this.place(it);
    }
  }
  place(it, axis, a) {
    const c = Math.cos(a || 0), s = Math.sin(a || 0);
    const r = ([x, y, z]) => !a ? [x, y, z] : axis === 0 ? [x, y * c - z * s, y * s + z * c]
      : axis === 1 ? [x * c + z * s, y, z * c - x * s] : [x * c - y * s, x * s + y * c, z];
    const col = (v, k, w) => { const q = r(v); return [q[0] * k, -q[1] * k, q[2] * k].map(n => n.toFixed(4)).join() + ',' + w; };
    it.el.style.transform = `matrix3d(${col(it.u, 1, 0)},${col(it.v, -1, 0)},${col(it.w, 1, 0)},${col(it.t, this.S, 1)})`;
  }
  look(rx, ry, glide) {
    if (rx !== undefined) { this.rx = rx; this.ry = ry; }
    this.el.classList.toggle('glide', !!glide);
    this.el.style.transform = `rotateX(${this.rx}deg) rotateY(${this.ry}deg)`;
  }
  paint(st) {
    this.gen++; this.items.forEach(it => this.place(it));
    this.state = st; this.stk.forEach((el, i) => { el.style.background = COLORS[st[i]]; });
  }
  // resolves true when finished, false if a later paint() interrupted it
  turn(move, ms) {
    const m = Cube.parseMove(move), total = m.q * Math.PI / 2, gen = ++this.gen;
    const sel = this.items.filter(it => m.layers.includes(it.p[m.axis]));
    ms *= Math.abs(m.mult) === 2 ? 1.5 : 1;
    return new Promise(done => {
      const t0 = performance.now();
      const frame = now => {
        if (gen !== this.gen) return done(false);
        const t = ms ? Math.min(1, Math.max(0, (now - t0) / ms)) : 1, e = t < .5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);
        sel.forEach(it => this.place(it, m.axis, total * e));
        if (t < 1) requestAnimationFrame(frame); else done(true);
      };
      requestAnimationFrame(frame);
    });
  }
}
