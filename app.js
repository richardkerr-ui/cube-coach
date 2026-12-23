{
const $ = id => document.getElementById(id);
const NAMES = { W: 'white', Y: 'yellow', R: 'red', O: 'orange', B: 'blue', G: 'green' };
const LETTERS = Object.keys(NAMES), FACES = Cube.FACES;
const CENTERS = { U: 'W', R: 'R', F: 'G', D: 'Y', L: 'O', B: 'B' };
const calm = matchMedia('(prefers-reduced-motion:reduce)');
// index.html loads every file with the same ?v=, so browsers never mix old and new copies
const VERSION = new URL(document.currentScript.src).search;
const cube = new Cube3D($('cube'));
let view = 'home', facelets = null, brush = 'W';
const swatch = k => `<i class="sw" style="--c:${COLORS[k]}"></i>`;

function say(id, text) { $(id).textContent = text || ''; $(id).hidden = !text; }
function show(v) {
  if (v !== 'scan') stopCamera();
  if (v !== 'play') playing = false;
  view = v; document.body.dataset.view = v;
  document.querySelectorAll('.view').forEach(e => { e.hidden = e.id !== v; });
  scrollTo(0, 0);
}

/* ---------- scanning ---------- */
const SEQ = ['W', 'G', 'R', 'B', 'O', 'Y'];
let scans = {}, want = 'W', mode = 'camera', stream = null, mirror = false, photo = null, pan = [0, 0], cells = null, loop = 0;
let rough = 0, last = null, still = 0, rest = 0; // for automatic capture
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
    say('scanMsg', "The camera isn't available here, so use photos. Take one of each side.");
  }
}
let lastRead = 0;
function tick(now = 0) {
  if (!stream) return;
  loop = requestAnimationFrame(tick);
  if (now - lastRead < 80 || !video.videoWidth) return;
  lastRead = now; draw(); watch(now);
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
    const cell = N / 4, r = Math.round(cell * .2), seen = [];
    rough = 0;
    for (let i = 0; i < 9; i++) {
      const x = N / 8 + cell * (i % 3 + .5), y = N / 8 + cell * (Math.floor(i / 3) + .5);
      const d = ctx.getImageData(x - r, y - r, 2 * r, 2 * r).data, ch = [[], [], []];
      for (let j = 0; j < d.length; j += 12) for (let c = 0; c < 3; c++) ch[c].push(d[j + c]);
      // the middle value ignores glare and printed logos
      seen.push(ch.map(v => { v.sort((a, b) => a - b); rough = Math.max(rough, v[Math.floor(v.length * .85)] - v[Math.floor(v.length * .15)]); return v[v.length >> 1]; }));
    }
    // on a mirrored preview the screen's left column is the cube's right column
    cells = seen.map((_, i) => seen[flip ? Math.floor(i / 3) * 3 + 2 - i % 3 : i]);
  } else {
    ctx.fillStyle = '#111'; ctx.fillRect(0, 0, N, N);
  }
  $('capture').disabled = !cells;
}
const gap = (a, b) => a.reduce((s, c, i) => s + Scan.dist(c, b[i]), 0) / 9;
function sameSide(now) { // which captured side is this, at any angle?
  return SEQ.find(k => { let v = scans[k] && scans[k].rgb.map(c => Scan.feature(c)); for (let n = 0; v && n < 4; n++, v = Scan.quarter(v)) if (gap(now, v) < 10) return true; });
}
// Captures by itself once a new side with the right center is held still.
function watch(now) {
  if (!cells || now < rest) return;
  const f = cells.map(c => Scan.feature(c));
  const moved = last ? cells.flat().reduce((s, v, i) => s + Math.abs(v - last[i]), 0) / 27 : 99;
  still = moved < 6 && rough < 45 ? still + 1 : 0; last = cells.flat();
  const spread = Math.max(...f.map(a => Math.max(...f.map(b => Scan.dist(a, b)))));
  if (rough >= 45 || spread < 25) return live('Fill the grid with one side');
  if (sameSide(f)) return live(`Now show ${NAMES[want]}`);
  const tint = scans.W && Scan.tintOf(scans.W.rgb[4]);
  if (!Scan.plausible(cells[4], want, tint)) return live(`Looking for the ${NAMES[want]} center`);
  live('Hold still');
  // wait longer when only two colors show, in case it isn't a cube
  if (still >= (new Set(cells.map(Scan.guess)).size > 2 ? 6 : 14)) take();
}
function live(t) { if ($('live').textContent !== t) $('live').textContent = t; $('live').hidden = !t; }
function setMode(m) {
  mode = m; photo = null; pan = [0, 0]; $('zoom').value = 1; still = 0; last = null;
  $('pick').hidden = m === 'camera'; $('zoomRow').hidden = true; live('');
  $('capture').textContent = m === 'camera' ? 'Capture now' : 'Use this photo';
  $('swapMode').textContent = m === 'camera' ? 'Use photos instead' : 'Use the live camera';
  if (m === 'photo') stopCamera();
  draw();
}
function scanStep() {
  $('scanTitle').innerHTML = `Show the side with the ${swatch(want)}<b>${NAMES[want]}</b> center`;
  $('scanHint').textContent = mode === 'camera' ? 'Any way up is fine. Fill the grid and hold still.' : 'Any way up is fine.';
  $('grid').style.setProperty('--want', COLORS[want]);
  $('tray').innerHTML = SEQ.map(k => `<button id="side${k}" data-k="${k}" style="--c:${COLORS[k]}" class="${k === want ? 'now' : ''}" aria-label="${NAMES[k]} side${scans[k] ? ', done. Scan again' : ''}">${scans[k] ? `<img src="${scans[k].thumb}" alt="">` : ''}</button>`).join('');
  if (mode === 'photo') setMode('photo');
}
function beginScan(m) { scans = {}; want = 'W'; say('scanMsg'); show('scan'); setMode(m); scanStep(); if (m === 'camera') startCamera(); }
function thumb() {
  const c = document.createElement('canvas'), N = canvas.width, x = c.getContext('2d'); c.width = c.height = 120;
  if (mode === 'camera' && mirror) { x.translate(120, 0); x.scale(-1, 1); }
  x.drawImage(canvas, N / 8, N / 8, N * .75, N * .75, 0, 0, 120, 120); return c.toDataURL('image/jpeg', .8);
}
function take() {
  if (!cells) return;
  scans[want] = { rgb: cells, thumb: thumb() };
  still = 0; rest = performance.now() + 900; say('scanMsg');
  const got = want; want = SEQ.find(k => !scans[k]);
  if (!want) return finishScan();
  scanStep(); live(`Got ${NAMES[got]}`);
  $('finder').classList.remove('got'); void $('finder').offsetWidth; $('finder').classList.add('got');
}
function finishScan() {
  const read = Scan.read(SEQ.map(k => scans[k].rgb), SEQ);
  shot = read.colors;
  if (read.cubes.length) openReady(read.cubes); else openReview("These sides don't fit together yet. Compare each picture with the colors beside it and fix any that differ.");
}
$('capture').onclick = () => { if (mode === 'camera') draw(); take(); };
$('scanBack').onclick = () => goHome();
$('tray').onclick = e => { const b = e.target.closest('button'); if (b) { want = b.dataset.k; delete scans[want]; still = 0; scanStep(); } };
$('swapMode').onclick = () => { say('scanMsg'); if (mode === 'camera') { setMode('photo'); scanStep(); } else { setMode('camera'); scanStep(); startCamera(); } };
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
// After a scan, shot holds the colors side by side in SEQ order. By hand it is null and facelets is edited.
let shot = null, cubes = [], pick = 0;
function drawReview() {
  for (const b of $('palette').children) b.setAttribute('aria-pressed', b.dataset.k === brush);
  document.body.classList.toggle('pics', !!shot);
  $('net').hidden = !!shot; $('cards').hidden = !shot;
  if (shot) {
    $('cards').innerHTML = SEQ.map((k, s) => `<div class="card"><img src="${scans[k].thumb}" alt="Your ${NAMES[k]} side"><div class="face">` +
      shot.slice(s * 9, s * 9 + 9).map((c, i) => `<button data-i="${s * 9 + i}" style="--c:${COLORS[c]}" aria-label="${NAMES[k]} side, sticker ${i + 1}, ${NAMES[c]}"></button>`).join('') +
      `</div><button class="link" data-redo="${k}">Scan ${NAMES[k]} again</button></div>`).join('');
    cube.paint(Array(54).fill('?')); return;
  }
  for (const b of $('net').querySelectorAll('button')) {
    const i = +b.dataset.i, c = facelets[i];
    b.style.setProperty('--c', COLORS[c]);
    b.setAttribute('aria-label', `${FACE_NAME[Cube.SLOTS[i].face]} sticker ${i % 9 + 1}, ${NAMES[c] || 'empty'}`);
  }
  cube.paint(facelets);
}
function openReview(msg) {
  show('review'); say('reviewMsg', msg); cube.look(-28, -36, true);
  $('reviewHelp').textContent = shot ? "Your picture is on the left and what I read is on the right. Pick a color, then tap any sticker that's wrong." : 'Pick a color, then tap the stickers. The 3D cube shows how the sides fold together.';
  drawReview();
}
$('palette').onclick = e => { if (e.target.dataset.k) { brush = e.target.dataset.k; drawReview(); } };
$('net').onclick = $('cards').onclick = e => {
  const { i, redo } = e.target.dataset;
  if (redo) { want = redo; delete scans[redo]; say('scanMsg'); show('scan'); setMode(mode); scanStep(); if (mode === 'camera') startCamera(); }
  else if (i) { (shot || facelets)[+i] = brush; say('reviewMsg'); drawReview(); }
};
function trySolve(st) { try { return Cube.validate(st).length ? null : Cube.solve(st); } catch { return null; } }
$('solve').onclick = () => {
  const st = shot || facelets, many = k => st.filter(c => c === k).length;
  if (many('?')) return say('reviewMsg', `${many('?')} stickers still need a color.`);
  if (new Set([0, 1, 2, 3, 4, 5].map(i => st[i * 9 + 4])).size < 6) return say('reviewMsg', 'The six center stickers must all be different colors.');
  const off = LETTERS.filter(k => many(k) !== 9);
  if (off.length) return say('reviewMsg', 'Each color needs nine stickers. Right now: ' + off.map(k => `${many(k)} ${NAMES[k]}`).join(', ') + '.');
  const found = !shot && trySolve(st) ? [st] : Scan.arrange(st);
  if (!found.length) return say('reviewMsg', "These colors can't exist on a working cube, so at least one is still wrong. If every side matches yours, a corner or edge piece may have been twisted in place.");
  openReady(found);
};

/* ---------- getting ready ---------- */
function openReady(list, example) {
  cubes = list.map(Scan.hold); pick = 0; show('ready'); cube.look(-28, -36, true);
  $('differs').hidden = !!example; drawReady(example ? "This is an example cube, so there's nothing to match." : '');
}
function drawReady(note) {
  facelets = cubes[pick]; cube.paint(facelets);
  const top = facelets[4], front = facelets[22];
  $('holdBox').innerHTML = `<p>${swatch(top)}<span><b>${NAMES[top]}</b> center on top</span></p><p>${swatch(front)}<span><b>${NAMES[front]}</b> center facing you</span></p>`;
  $('readyHelp').textContent = note || (cubes.length > 1 ? `Your scan fits ${cubes.length} cubes. This is number ${pick + 1}. If yours looks different, see the next one.` : 'Check that your cube matches the picture. Keep holding it this way for the whole solve.');
}
$('begin').onclick = () => openPlay('');
$('differs').onclick = () => {
  if (pick + 1 < cubes.length) { pick++; return drawReady(); }
  if (cubes.length > 1) { pick = 0; drawReady(); }
  openReview(shot ? 'Compare each picture with the colors beside it and fix any that differ.' : 'Compare the stickers with your cube and fix any that differ.');
};

/* ---------- player ---------- */
const STEPS = {
  orient: ['Hold white side down', 'This only changes how you hold the cube. No layer turns.'],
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
      worker = worker || new Worker('fast-worker.js' + VERSION);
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
$('goHand').onclick = () => { shot = null; facelets = FACES.flatMap(f => Array.from({ length: 9 }, (_, i) => i === 4 ? CENTERS[f] : '?')); openReview(); };
$('goDemo').onclick = () => { shot = null; openReady([scrambled()], true); };
$('restart1').onclick = $('restart2').onclick = goHome;

const hot = window.claude && window.claude.hot;
function start(d) {
  goHome();
  if (d && Array.isArray(d.facelets) && d.facelets.length === 54) {
    facelets = d.facelets;
    if (d.view === 'review') openReview(); else if (d.view === 'ready' && trySolve(facelets)) openReady([facelets]); else if (d.view === 'play' && trySolve(facelets)) openPlay('', d.pos | 0);
  }
}
if (hot && hot.snapshot) hot.snapshot(() => ({ view, facelets, pos }));
if (hot && hot.ready) hot.ready(start); else start(hot && hot.data);
}
