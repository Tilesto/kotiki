// Тест «cutout»-анимации: один скелет котика (туловище → голова, хвост, 4 лапы) и одни анимации
// на все породы. Порода = набор картинок частей + точки крепления + где глаза (out/<порода>/rig.json).
// Живость: моргание (веки рисуются поверх глаз), гибкий хвост (режется на полоски и гнётся),
// пружинки на голове и хвосте, плавный переход между анимациями.
const BREEDS = ['maine', 'sphynx', 'munchkin'];
const NAMES = { maine: 'Мейн-кун', sphynx: 'Сфинкс', munchkin: 'Манчкин' };
const ORDER = ['hf', 'ff', 'tail', 'torso', 'hn', 'fn', 'head']; // дальние лапы → хвост → туловище → ближние → голова
const OUT = '#4a2a1c';
const cv = document.getElementById('c');
let ctx = cv.getContext('2d');
let W = 0, H = 0, dpr = 1;
function resize() { dpr = devicePixelRatio || 1; W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
addEventListener('resize', resize); resize();

const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
/** Цвет «века»: шерсть/кожа вокруг глаза — светлая половина пикселей кольца вокруг него (без контуров и полосок). */
function lidColor(img, fx, fy, rx, ry) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, img.width, img.height).data;
  const px = [];
  for (let k = 0; k < 64; k++) for (const rr of [1.35, 1.55, 1.75]) {
    const a = k / 64 * Math.PI * 2;
    if (Math.sin(a) > 0.3) continue; // нижнюю часть кольца пропускаем — там щёки и рот
    const x = Math.round((fx + Math.cos(a) * rx * rr) * img.width), y = Math.round((fy + Math.sin(a) * ry * rr) * img.height);
    if (x < 0 || y < 0 || x >= img.width || y >= img.height) continue;
    const i = (y * img.width + x) * 4;
    if (d[i + 3] > 220) px.push([d[i], d[i + 1], d[i + 2], d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11]);
  }
  if (!px.length) return '#e8b890';
  px.sort((p, q) => q[3] - p[3]);
  const top = px.slice(Math.floor(px.length * 0.15), Math.max(2, Math.floor(px.length * 0.6)));
  const m = j => top.reduce((s, p) => s + p[j], 0) / top.length | 0;
  return `rgb(${m(0)},${m(1)},${m(2)})`;
}

const cats = [];
let loading = true;
Promise.all(BREEDS.map(async b => {
  try {
    const rig = await (await fetch(`./out/${b}/rig.json?${Date.now()}`)).json();
    await Promise.all(Object.values(rig.parts).map(async p => { p.img = await load(`./out/${b}/${p.file}`); }));
    rig.lids = (rig.eyes ?? []).map(([fx, fy, rx, ry]) => lidColor(rig.parts.head.img, fx, fy, rx, ry));
    return { id: b, rig, x: 0, dir: 1, blinkAt: 1 + Math.random() * 2, blinkT: -1, spring: {} };
  } catch { return null; }
})).then(list => { cats.push(...list.filter(Boolean)); loading = false; });

let anim = 'sit', prevAnim = 'sit', animAt = 0, prevAt = 0, speed = 1, showBones = false, T = 0;
document.querySelectorAll('[data-a]').forEach(btn => btn.onclick = () => {
  if (btn.dataset.a === anim) return;
  prevAnim = anim; prevAt = animAt; anim = btn.dataset.a; animAt = T;
  document.querySelectorAll('[data-a]').forEach(b => b.classList.toggle('on', b === btn));
});
document.getElementById('slow').onclick = e => { speed = speed === 1 ? 0.3 : 1; e.target.classList.toggle('on', speed !== 1); };
document.getElementById('bones').onclick = e => { showBones = !showBones; e.target.classList.toggle('on', showBones); };

const R = d => d * Math.PI / 180;
const lerp = (a, b, k) => a + (b - a) * k;
const ease = k => k < 0 ? 0 : k > 1 ? 1 : k * k * (3 - 2 * k);
/** Плавный «шум» из суммы синусов — для оглядываний. */
const wobble = (t, s) => Math.sin(t * 0.53 + s) * 0.6 + Math.sin(t * 0.31 + s * 2.1) * 0.4;

/** Поза: углы в градусах (относительно туловища; у туловища — к миру), сдвиги — в пикселях.
 *  tail — угол корня хвоста, curl — общий изгиб к кончику, wave/wph — волна по хвосту. */
function pose(name, t, legLen, seed) {
  const p = { dx: 0, dy: 0, body: 0, head: 0, tail: 15, curl: 25, wave: 6, wph: t * 2, fn: 0, ff: 0, hn: 0, hf: 0, sy: 1, sx: 1 };
  if (name === 'sit') {
    const br = Math.sin(t * 2.2);
    p.body = -30; p.dy = legLen * 0.32;
    p.fn = 30; p.ff = 30; p.hn = -58; p.hf = -52;
    p.tail = 22; p.curl = 30 + Math.sin(t * 0.9 + seed) * 12; // хвост лежит на полу, кончик загибается и ходит
    p.wave = 7; p.wph = t * 1.6;
    p.head = 24 + wobble(t, seed) * 9; // оглядывается
    p.sy = 1 + br * 0.018; p.sx = 1 - br * 0.009;
  } else if (name === 'run') {
    const ph = t * Math.PI * 2 * 2.1;
    p.dy = -Math.abs(Math.sin(ph)) * legLen * 0.1;
    p.body = Math.sin(ph) * 6;
    p.fn = Math.sin(ph) * 42; p.ff = Math.sin(ph + 0.7) * 42;
    p.hn = Math.sin(ph + Math.PI) * 42; p.hf = Math.sin(ph + Math.PI + 0.7) * 42;
    p.tail = 22 + Math.sin(ph) * 5; p.curl = 30; p.wave = 14; p.wph = ph;
    p.head = -p.body * 0.8;
    p.sy = 1 - Math.abs(Math.cos(ph)) * 0.04;
  } else if (name === 'jump') {
    const per = 1.6, k = (t % per) / per;
    p.head = wobble(t, seed) * 3;
    if (k < 0.24) { // присед
      const c = ease(k / 0.24);
      p.dy = legLen * 0.22 * c; p.body = -4 * c; p.sy = 1 - 0.08 * c; p.sx = 1 + 0.05 * c;
      p.fn = 18 * c; p.ff = 18 * c; p.hn = -30 * c; p.hf = -30 * c; p.tail = 15 - 12 * c; p.curl = 20 - 30 * c; p.head += 8 * c;
    } else if (k < 0.72) { // полёт
      const a = (k - 0.24) / 0.48;
      p.dy = -Math.sin(a * Math.PI) * legLen * 1.5;
      p.body = lerp(-24, 20, ease(a));
      p.fn = lerp(-55, 25, ease(a)); p.ff = p.fn + 10;
      p.hn = lerp(55, -10, ease(a)); p.hf = p.hn - 10;
      p.tail = lerp(35, 10, a); p.curl = lerp(-10, 50, a); p.head += -p.body * 0.6;
      p.sy = 1 + Math.sin(a * Math.PI) * 0.05; p.sx = 1 - Math.sin(a * Math.PI) * 0.03;
    } else { // приземление
      const c = 1 - ease((k - 0.72) / 0.28);
      p.dy = legLen * 0.2 * c; p.body = 6 * c; p.sy = 1 - 0.09 * c; p.sx = 1 + 0.06 * c;
      p.fn = -10 * c; p.ff = -10 * c; p.hn = -25 * c; p.hf = -25 * c; p.tail = 15; p.curl = 25 + 20 * c; p.head += -8 * c;
    }
  }
  return p;
}

/** Пружинка: значение догоняет цель с небольшим перелётом — даёт «мягкость» голове и хвосту. */
function spring(st, key, target, dt, k = 140, d = 15) {
  const s = st[key] ??= { v: target, vel: 0 };
  s.vel += ((target - s.v) * k - s.vel * d) * dt;
  s.v += s.vel * dt;
  return s.v;
}

function drawPart(part, scale) {
  const w = part.img.width * scale, h = part.img.height * scale;
  ctx.drawImage(part.img, -part.pivot[0] * w, -part.pivot[1] * h, w, h);
  if (showBones) { ctx.fillStyle = '#e33'; ctx.beginPath(); ctx.arc(0, 0, 5, 0, 7); ctx.fill(); }
}

/** Хвост режется на тонкие полоски от корня к кончику; каждая чуть поворачивается — хвост гнётся. */
function drawTail(part, scale, curl, wave, ph) {
  const img = part.img, iw = img.width, ih = img.height;
  const rx = part.pivot[0] * iw, py = part.pivot[1] * ih;
  if (iw - rx > 1) ctx.drawImage(img, rx, 0, iw - rx, ih, 0, -py * scale, (iw - rx) * scale, ih * scale);
  const N = 30, sw = rx / N;
  ctx.save();
  let prevA = 0;
  for (let k = 0; k < N; k++) {
    const s = (k + 0.5) / N;
    const a = curl * s * s + wave * Math.sin(ph - s * 3.2) * s;
    ctx.rotate(R(a - prevA)); prevA = a;
    const x0 = Math.max(0, rx - (k + 1) * sw);
    ctx.drawImage(img, x0, 0, sw + 4, ih, -sw * scale, -py * scale, (sw + 4) * scale, ih * scale);
    ctx.translate(-sw * scale, 0);
  }
  ctx.restore();
  if (showBones) { ctx.fillStyle = '#e33'; ctx.beginPath(); ctx.arc(0, 0, 5, 0, 7); ctx.fill(); }
}

/** Веки поверх глаз: k — насколько закрыто (0…1). Закрытый глаз — дужка «︶». */
function drawLids(rig, scale, k) {
  if (k <= 0.02) return;
  const head = rig.parts.head, w = head.img.width * scale, h = head.img.height * scale;
  rig.eyes.forEach(([fx, fy, rx, ry], i) => {
    const ex = (fx - head.pivot[0]) * w, ey = (fy - head.pivot[1]) * h;
    const ax = rx * w * 1.2, ay = ry * h * 1.2;
    ctx.save();
    ctx.beginPath(); ctx.ellipse(ex, ey, ax, ay, 0, 0, Math.PI * 2); ctx.clip();
    const edge = ey - ay + 2 * ay * k; // нижний край века
    ctx.fillStyle = rig.lids[i];
    ctx.beginPath();
    ctx.moveTo(ex - ax * 1.2, ey - ay * 1.2);
    ctx.lineTo(ex + ax * 1.2, ey - ay * 1.2);
    ctx.lineTo(ex + ax * 1.2, edge);
    ctx.quadraticCurveTo(ex, edge + ay * 0.35 * k, ex - ax * 1.2, edge);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    // ресничная линия по краю века
    ctx.strokeStyle = OUT; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, w * 0.018);
    ctx.beginPath();
    if (k > 0.85) { // закрыт: дужка
      ctx.moveTo(ex - ax * 0.85, ey - ay * 0.05);
      ctx.quadraticCurveTo(ex, ey + ay * 0.55, ex + ax * 0.85, ey - ay * 0.05);
    } else {
      const half = Math.sqrt(Math.max(0, 1 - ((edge - ey) / ay) ** 2)) * ax;
      ctx.moveTo(ex - half, edge); ctx.quadraticCurveTo(ex, edge + ay * 0.35 * k, ex + half, edge);
    }
    ctx.stroke();
  });
}

/** Сколько закрыты глаза: моргание раз в 2–5 с, иногда двойное. */
let forceBlink = -1; // для отладки: держать веки на k
function blinkAmount(c, dt) {
  if (forceBlink >= 0) return forceBlink;
  c.blinkAt -= dt;
  if (c.blinkT < 0 && c.blinkAt <= 0) { c.blinkT = 0; c.double = Math.random() < 0.25; }
  if (c.blinkT < 0) return 0;
  c.blinkT += dt;
  const dur = 0.17, x = c.blinkT / dur;
  if (x >= 1) {
    if (c.double) { c.double = false; c.blinkT = -0.0001; c.blinkAt = 0.12; }
    else { c.blinkT = -1; c.blinkAt = 2 + Math.random() * 3; }
    return 0;
  }
  return x < 0.4 ? ease(x / 0.4) : x < 0.55 ? 1 : 1 - ease((x - 0.55) / 0.45);
}

function mix(a, b, k) { const o = {}; for (const key in b) o[key] = lerp(a[key], b[key], k); return o; }

function drawCat(cat, gx, gy, size, dt) {
  const { parts, attach } = cat.rig;
  const torso = parts.torso;
  const scale = size / torso.img.width;
  const tw = torso.img.width * scale, th = torso.img.height * scale;
  const legLen = parts.hn.img.height * scale * (1 - parts.hn.pivot[1]);
  const seed = BREEDS.indexOf(cat.id) * 1.7;
  // плавный переход: 0,35 с смешиваем старую и новую анимацию
  let p = pose(anim, T - animAt + seed * 0.2, legLen, seed);
  const bk = ease((T - animAt) / 0.35);
  if (bk < 1) p = mix(pose(prevAnim, T - prevAt + seed * 0.2, legLen, seed), p, bk);
  const st = cat.spring;
  p.head = spring(st, 'head', p.head, dt, 90, 11);
  p.tail = spring(st, 'tail', p.tail, dt, 60, 8);
  p.curl = spring(st, 'curl', p.curl, dt, 40, 7);
  const blink = blinkAmount(cat, dt);
  const at = k => [(attach[k][0] - torso.pivot[0]) * tw, (attach[k][1] - torso.pivot[1]) * th];
  const rootY = gy - (at('hn')[1] + legLen);
  ctx.save();
  ctx.translate(gx + p.dx, rootY + p.dy);
  ctx.scale(cat.dir, 1);
  ctx.rotate(R(p.body));
  for (const k of ORDER) {
    ctx.save();
    if (k === 'torso') { ctx.scale(p.sx, p.sy); drawPart(torso, scale); }
    else {
      const [ax, ay] = at(k);
      ctx.translate(ax * p.sx, ay * p.sy);
      ctx.rotate(R(p[k]));
      if (k === 'tail') drawTail(parts.tail, scale, p.curl, p.wave, p.wph);
      else drawPart(parts[k], scale);
      if (k === 'head') drawLids(cat.rig, scale, blink);
    }
    ctx.restore();
  }
  ctx.restore();
  return p.dy / legLen;
}

let prev = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - prev) / 1000) * speed; prev = now; T += dt;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const gy = H * 0.68;
  ctx.fillStyle = '#c98a55'; ctx.fillRect(0, gy, W, H - gy);
  ctx.fillStyle = 'rgba(0,0,0,.08)'; for (let x = 0; x < W; x += 90) ctx.fillRect(x, gy, 3, H - gy);
  const n = Math.max(1, cats.length), slot = W / n, base = Math.min(slot * 0.3, H * 0.26);
  cats.forEach((c, i) => {
    const size = base * (c.rig.size ?? 1);
    const home = slot * (i + 0.5) + size * 0.3; // хвост длинный — сдвигаем, чтобы котик был по центру
    if (anim === 'run') c.x = ((c.x ?? home - slot * i) + dt * size * 1.6) % slot;
    else c.x = lerp(c.x ?? home - slot * i, home - slot * i, Math.min(1, dt * 3)); // после бега — плавно домой
    const gx = slot * i + c.x;
    const lift = c.lift ?? 0, k = Math.max(0.35, 1 - Math.max(0, -lift) * 0.35);
    ctx.fillStyle = `rgba(60,30,10,${0.18 * k})`; ctx.beginPath(); ctx.ellipse(gx, gy + 4, size * 0.45 * k, size * 0.07 * k, 0, 0, 7); ctx.fill();
    c.lift = drawCat(c, gx, gy, size, dt);
    ctx.fillStyle = '#5b3a29'; ctx.font = '600 18px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(NAMES[c.id] ?? c.id, slot * (i + 0.5), gy + 60);
  });
  if (!cats.length) { ctx.fillStyle = '#5b3a29'; ctx.font = '600 22px system-ui'; ctx.textAlign = 'center'; ctx.fillText(loading ? 'Загружаю котиков…' : 'Части ещё не нарезаны', W / 2, H * 0.45); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// для проверки: kotikiTest.blink() — все моргнут
/** Картинка котика целиком (стоит, вид сбоку) на прозрачном фоне — для внешних генераторов. */
function still(id, size = 700) {
  const c = cats.find(x => x.id === id); if (!c) return null;
  const off = document.createElement('canvas'); off.width = size * 2.6; off.height = size * 1.8;
  const keep = ctx, keepAnim = anim, keepT = T, keepAt = animAt;
  ctx = off.getContext('2d'); anim = 'stand'; animAt = T - 10;
  c.spring = {}; forceBlink = 0;
  drawCat(c, off.width * 0.62, off.height * 0.92, size, 0);
  ctx = keep; anim = keepAnim; T = keepT; animAt = keepAt; forceBlink = -1; c.spring = {};
  return off.toDataURL('image/png');
}
window.kotikiTest = { still, hold(k) { forceBlink = k; }, blink() { cats.forEach(c => { c.blinkAt = 0; c.blinkT = -1; }); }, cats };
