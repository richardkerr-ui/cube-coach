{
const $ = id => document.getElementById(id);
const NAMES = { W: 'white', Y: 'yellow', R: 'red', O: 'orange', B: 'blue', G: 'green' };
const RGB = { W: [235, 235, 235], Y: [235, 210, 40], R: [185, 25, 40], O: [250, 110, 35], B: [20, 80, 190], G: [20, 150, 75] };
const LETTERS = Object.keys(NAMES), FACES = Cube.FACES;
const CENTERS = { U: 'W', R: 'R', F: 'G', D: 'Y', L: 'O', B: 'B' };
const calm = matchMedia('(prefers-reduced-motion:reduce)');
const cube = new Cube3D($('cube'));
let view = 'home', facelets = null, brush = 'W';

function say(id, text) { $(id).textContent = text || ''; $(id).hidden = !text; }
function show(v) {
  if (v !== 'scan') stopCamera();
  if (v !== 'play') playing = false;
  view = v; document.body.dataset.view = v;
  document.querySelectorAll('.view').forEach(e => { e.hidden = e.id !== v; });
  scrollTo(0, 0);
}

/* ---------- color reading ---------- */
function lab([r, g, b]) {
  const l = [r, g, b].map(c => (c /= 255) > .04045 ? ((c + .055) / 1.055) ** 2.4 : c / 12.92);
  const f = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  const x = f((.4124 * l[0] + .3576 * l[1] + .1805 * l[2]) / .9505), y = f(.2126 * l[0] + .7152 * l[1] + .0722 * l[2]),
    z = f((.0193 * l[0] + .1192 * l[1] + .9505 * l[2]) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
// lightness counts less than hue: shadows change it most
const dist = (a, b) => Math.hypot((a[0] - b[0]) * .5, a[1] - b[1], a[2] - b[2]);
const REF = Object.fromEntries(LETTERS.map(k => [k, lab(RGB[k])]));
const guess = rgb => { const c = lab(rgb); return LETTERS.reduce((a, b) => dist(c, REF[b]) < dist(c, REF[a]) ? b : a); };

// The six centers define the colors; every color gets exactly nine stickers.
function classify(samples) {
  const labs = samples.map(lab), centers = FACES.map((_, i) => labs[i * 9 + 4]);
  let best = null, cost = Infinity;
  (function perm(done, left, c) {
    if (c >= cost) return;
    if (!left.length) { best = done; cost = c; return; }
    for (const k of left) perm(done.concat(k), left.filter(q => q !== k), c + dist(centers[done.length], REF[k]));
  })([], LETTERS, 0);
  let means = centers, out;
  for (let round = 0; round < 3; round++) {
    out = Array(54).fill(-1); const room = Array(6).fill(8), pairs = [];
    FACES.forEach((_, i) => { out[i * 9 + 4] = i; });
    labs.forEach((c, i) => { if (i % 9 !== 4) means.forEach((m, k) => pairs.push([dist(c, m), i, k])); });
    pairs.sort((a, b) => a[0] - b[0]);
    for (const [, i, k] of pairs) if (out[i] < 0 && room[k]) { out[i] = k; room[k]--; }
    means = means.map((_, k) => { const g = labs.filter((_, i) => out[i] === k); return [0, 1, 2].map(j => g.reduce((s, c) => s + c[j], 0) / 9); });
  }
  return out.map(k => best[k]);
}

/* ---------- scanning ---------- */
const SCAN = [
  { f: 'F', name: 'Front', rx: 0, ry: 0, hint: () => 'Hold the cube with any side facing the camera and fill the grid. This side is your front. Remember which side is on top.' },
  { f: 'R', name: 'Right', rx: 0, ry: -90, hint: () => 'Keep the same side on top. Turn the cube so its right side faces the camera.' },
  { f: 'B', name: 'Back', rx: 0, ry: -180, hint: () => 'Same side on top. Turn it the same way again to show the back.' },
  { f: 'L', name: 'Left', rx: 0, ry: -270, hint: () => 'Same side on top. Turn it the same way once more to show the left side.' },
  { f: 'U', name: 'Top', rx: -90, ry: -360, hint: c => `Bring the ${c} front back around, then tip the top toward the camera. The ${c} side should now point at the floor.` },
  { f: 'D', name: 'Bottom', rx: 90, ry: -360, hint: c => `Bring the ${c} front back around, then tip the bottom toward the camera. The ${c} side should now point at the ceiling.` },
];
let scans = {}, at = 0, mode = 'camera', stream = null, mirror = false, photo = null, pan = [0, 0], cells = null, loop = 0;
const canvas = $('view'), ctx = canvas.getContext('2d', { willReadFrequently: true });
const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true });
$('grid').innerHTML = '<i></i>'.repeat(9);

function stopCamera() { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; cancelAnimationFrame(loop); }

async function startCamera() {
  stopCamera();
  try {
    if (!navigator.mediaDevices) throw new Error('none');
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } } });
    if (view !== 'scan' || mode !== 'camera') { s.getTracks().forEach(t => t.stop()); return; }
    stream = s;
    const facing = s.getVideoTracks()[0].getSettings().facingMode;
    mirror = facing ? facing === 'user' : !matchMedia('(pointer:coarse)').matches;
    video.srcObject = s; await video.play(); tick();
  } catch (e) {
    if (view !== 'scan') return;
    stopCamera(); setMode('photo');
    say('scanMsg', "The camera isn't available here, so use photos. Take one of each side and line it up with the grid.");
  }
}
let lastRead = 0;
function tick(now = 0) {
  if (!stream) return;
  loop = requestAnimationFrame(tick);
  if (now - lastRead < 80 || !video.videoWidth) return;
  lastRead = now; draw();
}
function draw() {
  const src = mode === 'camera' ? video : photo;
  const w = src && (src.videoWidth || src.width), h = src && (src.videoHeight || src.height), N = canvas.width;
  cells = null;
  if (w) {
    const flip = mode === 'camera' && mirror, k = N / Math.min(w, h) * (mode === 'photo' ? +$('zoom').value : 1);
    const lim = d => Math.max(0, (d * k - N) / 2);
    if (mode === 'photo') pan = [Math.max(-lim(w), Math.min(lim(w), pan[0])), Math.max(-lim(h), Math.min(lim(h), pan[1]))];
    const [px, py] = mode === 'photo' ? pan : [0, 0];
    ctx.save(); ctx.translate(N / 2 + px, N / 2 + py); ctx.scale(flip ? -k : k, k); ctx.drawImage(src, -w / 2, -h / 2); ctx.restore();
    const cell = N / 4, r = Math.round(cell * .18), seen = [];
    for (let i = 0; i < 9; i++) {
      const x = N / 8 + cell * (i % 3 + .5), y = N / 8 + cell * (Math.floor(i / 3) + .5);
      const d = ctx.getImageData(x - r, y - r, 2 * r, 2 * r).data, sum = [0, 0, 0];
      for (let j = 0; j < d.length; j += 4) for (let c = 0; c < 3; c++) sum[c] += d[j + c];
      seen.push(sum.map(v => v / (d.length / 4)));
    }
    [...$('grid').children].forEach((el, i) => el.style.setProperty('--c', COLORS[guess(seen[i])]));
    // on a mirrored preview the screen's left column is the cube's right column
    cells = seen.map((_, i) => seen[flip ? Math.floor(i / 3) * 3 + 2 - i % 3 : i]);
  } else {
    ctx.fillStyle = '#111'; ctx.fillRect(0, 0, N, N);
    [...$('grid').children].forEach(el => el.style.removeProperty('--c'));
  }
  $('capture').disabled = !cells;
}
function setMode(m) {
  mode = m; photo = null; pan = [0, 0]; $('zoom').value = 1;
  $('pick').hidden = m === 'camera'; $('zoomRow').hidden = true;
  $('swapMode').textContent = m === 'camera' ? 'Use photos instead' : 'Try the live camera';
  if (m === 'photo') stopCamera();
  draw();
}
function scanStep() {
  const s = SCAN[at], front = scans.F ? NAMES[guess(scans.F[4])] : 'first';
  $('scanTitle').textContent = `${s.name} side, ${at + 1} of 6`;
  $('scanHint').textContent = s.hint(front);
  $('scanBack').textContent = at ? 'Redo last side' : 'Back';
  cube.paint(FACES.flatMap(f => scans[f] ? scans[f].map(guess) : Array(9).fill('?')));
  cube.look(s.rx * .8 - (s.rx ? 0 : 16), s.ry - 14, true);
  if (mode === 'photo') setMode('photo');
}
function beginScan(m) { scans = {}; at = 0; say('scanMsg'); show('scan'); setMode(m); scanStep(); if (m === 'camera') startCamera(); }

$('capture').onclick = () => {
  if (mode === 'camera') draw();
  if (!cells) return;
  scans[SCAN[at].f] = cells; at++;
  if (at < 6) return scanStep();
  facelets = classify(FACES.flatMap(f => scans[f])); openReview();
};
$('scanBack').onclick = () => { if (!at) return goHome(); at--; delete scans[SCAN[at].f]; scanStep(); };
$('swapMode').onclick = () => { say('scanMsg'); if (mode === 'camera') setMode('photo'); else { setMode('camera'); startCamera(); } };
$('file').onchange = async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  const url = URL.createObjectURL(file), img = new Image();
  try {
    img.src = url; await img.decode();
    // shrink once so dragging stays smooth
    const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    photo = c; pan = [0, 0]; $('zoom').value = 1; $('pick').hidden = true; $('zoomRow').hidden = false;
    say('scanMsg', 'Drag the photo and zoom until each sticker sits in its own square.'); draw();
  } catch { say('scanMsg', "That file couldn't be opened as a photo. Try a JPEG or PNG."); }
  URL.revokeObjectURL(url);
};
$('zoom').oninput = draw;
let drag = null;
canvas.onpointerdown = e => { if (photo) { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); } };
canvas.onpointermove = e => {
  if (!drag) return;
  const k = canvas.width / canvas.clientWidth;
  pan = [pan[0] + (e.clientX - drag[0]) * k, pan[1] + (e.clientY - drag[1]) * k]; drag = [e.clientX, e.clientY]; draw();
};
canvas.onpointerup = canvas.onpointercancel = () => { drag = null; };

/* ---------- review ---------- */
const NET = { U: [2, 1], L: [1, 2], F: [2, 2], R: [3, 2], B: [4, 2], D: [2, 3] };
const FACE_NAME = { U: 'Top', L: 'Left', F: 'Front', R: 'Right', B: 'Back', D: 'Bottom' };
$('palette').innerHTML = LETTERS.map(k => `<button id="paint${k}" data-k="${k}" style="--c:${COLORS[k]}" aria-label="${NAMES[k]}"></button>`).join('');
$('net').innerHTML = Object.entries(NET).map(([f, [c, r]]) => `<div class="face" style="grid-column:${c};grid-row:${r}">` +
  Array.from({ length: 9 }, (_, i) => `<button data-i="${FACES.indexOf(f) * 9 + i}"></button>`).join('') + '</div>').join('');
function drawReview() {
  for (const b of $('palette').children) b.setAttribute('aria-pressed', b.dataset.k === brush);
  for (const b of $('net').querySelectorAll('button')) {
    const i = +b.dataset.i, c = facelets[i];
    b.style.setProperty('--c', COLORS[c]);
    b.setAttribute('aria-label', `${FACE_NAME[Cube.SLOTS[i].face]} sticker ${i % 9 + 1}, ${NAMES[c] || 'empty'}`);
  }
  cube.paint(facelets);
}
function openReview() { show('review'); say('reviewMsg'); cube.look(-28, -36, true); drawReview(); }
$('palette').onclick = e => { if (e.target.dataset.k) { brush = e.target.dataset.k; drawReview(); } };
$('net').onclick = e => { if (e.target.dataset.i) { facelets[+e.target.dataset.i] = brush; say('reviewMsg'); drawReview(); } };

function trySolve(st) { try { return Cube.validate(st).length ? null : Cube.solve(st); } catch { return null; } }
// A side held at the wrong angle, or left and right swapped, usually leaves one arrangement that works.
function repair(st) {
  const turnFace = a => [6, 3, 0, 7, 4, 1, 8, 5, 2].map(i => a[i]);
  const faces = FACES.map((_, i) => { const v = [st.slice(i * 9, i * 9 + 9)]; while (v.length < 4) v.push(turnFace(v[v.length - 1])); return v; });
  const found = new Map();
  for (const order of [[0, 1, 2, 3, 4, 5], [0, 4, 2, 3, 1, 5]]) for (let n = 0; n < 4096; n++) {
    const s = order.flatMap((f, i) => faces[f][(n >> (2 * i)) & 3]), id = s.join('');
    if (!found.has(id) && trySolve(s)) { found.set(id, s); if (found.size > 1) return null; }
  }
  return found.size ? [...found.values()][0] : null;
}
$('solve').onclick = () => {
  const count = LETTERS.map(k => [k, facelets.filter(c => c === k).length]);
  if (facelets.includes('?')) return say('reviewMsg', `${facelets.filter(c => c === '?').length} stickers still need a color.`);
  const off = count.filter(c => c[1] !== 9);
  if (off.length) return say('reviewMsg', 'Each color needs nine stickers. Right now: ' + off.map(([k, n]) => `${n} ${NAMES[k]}`).join(', ') + '.');
  if (new Set(FACES.map((_, i) => facelets[i * 9 + 4])).size < 6) return say('reviewMsg', 'The six center stickers must all be different colors.');
  let note = '';
  if (!trySolve(facelets)) {
    const fixed = repair(facelets);
    if (!fixed) return say('reviewMsg', "These colors can't exist on a working cube. Compare each side with yours. If they all match, a corner or edge piece may have been twisted in place.");
    facelets = fixed; note = 'One or more sides were scanned at a different angle, so I rotated them to fit. Check that the 3D cube matches yours before you start.';
  }
  openPlay(note);
};

/* ---------- player ---------- */
const STEPS = {
  orient: ['Turn white to the bottom', 'Move the whole cube, not a layer. From here on, keep holding it this way.'],
  daisy: ['Make a daisy', 'Bring the four white edges up around the yellow center, like petals.'],
  cross: ['Build the white cross', "Match each petal's side color to its center, then turn that side twice to send the petal down."],
  corners: ['Place the white corners', 'Park a corner above its home, then repeat the same four turns until it drops in the right way round.'],
  middle: ['Fill the middle layer', 'Find a top edge with no yellow, match it to its center, then slot it to the left or right.'],
  yellowCross: ['Make the yellow cross', "One short pattern, F R U R' U' F', takes the top from a dot to an L, a line and then a cross."],
  yellowEdges: ['Line up the yellow edges', 'This pattern moves the top edges around until each one matches its side.'],
  positionCorners: ['Move the last corners home', 'This cycles three corners at a time. They only need to be in the right spot, even if twisted.'],
  orientCorners: ['Twist the last corners', "Repeat R' D' R D until the front right corner shows yellow on top, then turn only the top to bring the next one over. The lower layers look broken until the end. That's normal."],
};
const FAST_STEPS = {
  setup: ['Set up the shortcut', 'These turns look random, but they leave a cube that needs only top turns, bottom turns and half turns. Hold yours the way the 3D cube is shown.'],
  finish: ['Run it home', 'Only top turns, bottom turns and half turns from here. The cube looks scrambled until the last few.'],
};
Object.assign(STEPS, FAST_STEPS);
let method = 'easy', job = 0, worker = null;
try { if (localStorage.getItem('method') === 'fast') method = 'fast'; } catch {}

// The search takes a second or two, so it runs in a worker; without one it runs here.
function fastSolve(st) {
  const here = () => new Promise(r => setTimeout(r, 50)).then(() => FastCube.solve(st));
  if (worker === false) return here();
  return new Promise((done, fail) => {
    const id = job;
    const giveUp = () => { if (worker) worker.terminate(); worker = false; here().then(done, fail); };
    const timer = setTimeout(giveUp, 10000);
    try {
      worker = worker || new Worker('fast-worker.js');
      worker.onerror = () => { clearTimeout(timer); giveUp(); };
      worker.onmessage = e => { if (e.data.id !== id) return; clearTimeout(timer); e.data.steps ? done(e.data.steps) : fail(new Error(e.data.error)); };
      worker.postMessage({ id, st });
    } catch { clearTimeout(timer); giveUp(); }
  });
}
let steps = [], flat = [], states = [], pos = 0, playing = false, busy = false, moving = 0, run = 0;

function describe(m, st) {
  const { base: b, mult } = Cube.parseMove(m), half = mult === 2, back = mult === -1;
  if (b === 'x') return half ? 'Flip the whole cube upside down by tipping it forward twice.' : `Tip the whole cube so the front goes to the ${back ? 'bottom' : 'top'}.`;
  if (b === 'z') return `Roll the whole cube a quarter turn ${back ? 'counterclockwise' : 'clockwise'}, like a steering wheel.`;
  const side = `the ${FACE_NAME[b].toLowerCase()} (${NAMES[st[FACES.indexOf(b) * 9 + 4]]})`;
  if (half) return `Turn ${side} side halfway around.`;
  const way = { R: ['up, away from you', 'down, toward you'], L: ['down, toward you', 'up, away from you'], U: ['to the left', 'to the right'],
    D: ['to the right', 'to the left'], F: ['clockwise', 'counterclockwise'], B: ['so its top moves left', 'so its top moves right'] }[b][+back];
  return `Turn ${side} side ${way}.`;
}
async function openPlay(note, start = 0) {
  const id = ++job;
  playing = false; run++; busy = false;
  for (const m of ['easy', 'fast']) $(m).setAttribute('aria-pressed', m === method);
  $('advNote').hidden = method !== 'fast';
  if (method === 'fast') {
    show('play'); cube.paint(facelets); cube.look(-28, -36, true); say('playNote', note);
    $('stepTitle').textContent = 'Finding a short route'; $('stepWhy').textContent = 'This takes a second or two.';
    $('move').hidden = true; $('chips').innerHTML = $('steps').innerHTML = $('count').textContent = '';
    flat = []; states = [facelets.slice()]; pos = 0;
    for (const b of ['prev', 'auto', 'next']) $(b).disabled = true;
    let found;
    try { found = await fastSolve(facelets.slice()); } catch { found = null; }
    if (id !== job || view !== 'play') return;
    if (!found) { method = 'easy'; return openPlay("The advanced route didn't work this time, so here's the beginner one."); }
    steps = found;
  } else steps = Cube.solve(facelets);
  flat = []; states = [facelets.slice()];
  steps.forEach((s, i) => { s.start = flat.length; s.moves.forEach(m => { flat.push({ m, i }); states.push(Cube.applyMove(states[states.length - 1], m)); }); });
  show('play'); say('playNote', note); cube.look(-28, -36, true);
  $('steps').innerHTML = steps.map((s, i) => `<li><button data-i="${i}"><span>${STEPS[s.id][0]}</span><span>${s.moves.length} ${s.moves.length === 1 ? 'turn' : 'turns'}</span></button></li>`).join('');
  jump(Math.min(start, flat.length));
}
// The real cube is at the current turn, so a switch partway carries on from there.
function setMethod(m) {
  if (m === method) return;
  method = m; try { localStorage.setItem('method', m); } catch {}
  const partway = pos > 0 && pos < flat.length;
  if (partway) facelets = states[pos].slice();
  openPlay(partway ? 'Carrying on from where your cube is now.' : '');
}
$('easy').onclick = () => setMethod('easy');
$('fast').onclick = () => setMethod('fast');
function jump(n) { run++; busy = false; pos = n; cube.paint(states[pos]); drawPlay(); }
function drawPlay() {
  const end = pos >= flat.length, i = end ? -1 : flat[pos].i, s = steps[i];
  $('stepTitle').textContent = end ? 'Solved!' : STEPS[s.id][0];
  $('stepWhy').textContent = end ? (flat.length ? 'Every side matches. Scramble it and try the stages from memory.' : 'This cube is already solved.') : STEPS[s.id][1];
  if (pos) say('playNote');
  $('advNote').hidden = method !== 'fast' || pos > 0;
  $('move').hidden = end;
  if (!end) { $('moveCode').textContent = flat[pos].m; $('moveText').textContent = describe(flat[pos].m, states[pos]); }
  $('chips').innerHTML = end ? '' : s.moves.map((m, k) => { const n = s.start + k; return `<button data-n="${n}" class="${n < pos ? 'done' : n === pos ? 'now' : ''}">${m}</button>`; }).join('');
  const now = $('chips').querySelector('.now');
  if (now) $('chips').scrollTop = now.offsetTop - $('chips').offsetTop - 40;
  [...$('steps').querySelectorAll('button')].forEach((b, k) => b.classList.toggle('now', k === i));
  $('count').textContent = `${pos} of ${flat.length} turns done`;
  $('prev').disabled = !pos; $('next').disabled = $('auto').disabled = end;
  if (end) playing = false;
  $('auto').textContent = playing ? 'Pause' : 'Play';
}
async function go(d) {
  // a tap during a turn finishes that turn at once, then starts the next
  if (busy) jump(pos + moving);
  if (pos + d < 0 || pos + d > flat.length) return false;
  busy = true; moving = d; const id = ++run;
  const done = await cube.turn(d > 0 ? flat[pos].m : Cube.invertMove(flat[pos - 1].m), calm.matches ? 0 : +$('speed').value);
  if (!done || id !== run) return false;
  busy = false; pos += d; cube.paint(states[pos]); drawPlay(); return true;
}
let autoId = 0;
async function autoplay() {
  const id = ++autoId;
  while (playing && id === autoId && view === 'play') {
    if (!busy && !await go(1)) break;
    await new Promise(r => setTimeout(r, +$('speed').value * .5));
  }
}
$('next').onclick = () => { playing = false; drawPlay(); go(1); };
$('prev').onclick = () => { playing = false; drawPlay(); go(-1); };
$('auto').onclick = () => { playing = !playing; drawPlay(); if (playing) autoplay(); };
$('chips').onclick = e => { if (e.target.dataset.n) { playing = false; jump(+e.target.dataset.n); } };
$('steps').onclick = e => { const b = e.target.closest('button'); if (b) { playing = false; jump(steps[+b.dataset.i].start); } };
addEventListener('keydown', e => {
  if (view !== 'play' || /SELECT|INPUT/.test(e.target.tagName)) return;
  if (e.key === 'ArrowRight') $('next').click();
  if (e.key === 'ArrowLeft') $('prev').click();
  if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); $('auto').click(); }
});

/* ---------- start ---------- */
const scrambled = () => Cube.applyMoves(Cube.solvedState(CENTERS), Cube.randomScramble());
function goHome() { show('home'); cube.paint(scrambled()); cube.look(-28, -36, true); }
$('goCam').onclick = () => beginScan('camera');
$('goPhoto').onclick = () => beginScan('photo');
$('goHand').onclick = () => { facelets = FACES.flatMap(f => Array.from({ length: 9 }, (_, i) => i === 4 ? CENTERS[f] : '?')); openReview(); };
$('goDemo').onclick = () => { facelets = scrambled(); openPlay(''); };
$('restart1').onclick = $('restart2').onclick = goHome;

const hot = window.claude && window.claude.hot;
function start(d) {
  goHome();
  if (d && Array.isArray(d.facelets) && d.facelets.length === 54) {
    facelets = d.facelets;
    if (d.view === 'review') openReview(); else if (d.view === 'play' && trySolve(facelets)) openPlay('', d.pos | 0);
  }
}
if (hot && hot.snapshot) hot.snapshot(() => ({ view, facelets, pos }));
if (hot && hot.ready) hot.ready(start); else start(hot && hot.data);
}
