// Тест «cutout»-анимации: один скелет котика (туловище → голова, хвост, 4 лапы) и одни анимации
// на все породы. Порода = набор картинок частей + точки крепления (out/<порода>/rig.json).
const BREEDS = ['maine', 'sphynx', 'munchkin'];
const NAMES = { maine: 'Мейн-кун', sphynx: 'Сфинкс', munchkin: 'Манчкин' };
const ORDER = ['hf', 'ff', 'tail', 'torso', 'hn', 'fn', 'head']; // порядок отрисовки: дальние лапы → … → голова
const cv = document.getElementById('c'), ctx = cv.getContext('2d');
let W = 0, H = 0, dpr = 1;
function resize() { dpr = devicePixelRatio || 1; W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
addEventListener('resize', resize); resize();

const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
const cats = [];
let loading = true;
// грузим все породы параллельно, рисовать начинаем сразу (пока — надпись «Загружаю»)
Promise.all(BREEDS.map(async b => {
  try {
    const rig = await (await fetch(`./out/${b}/rig.json?${Date.now()}`)).json();
    await Promise.all(Object.values(rig.parts).map(async p => { p.img = await load(`./out/${b}/${p.file}`); }));
    return { id: b, rig, x: 0, dir: 1 };
  } catch { return null; } // порода ещё не нарезана
})).then(list => { cats.push(...list.filter(Boolean)); loading = false; });

let anim = 'sit', speed = 1, showBones = false, T = 0;
document.querySelectorAll('[data-a]').forEach(btn => btn.onclick = () => {
  anim = btn.dataset.a; T = 0;
  document.querySelectorAll('[data-a]').forEach(b => b.classList.toggle('on', b === btn));
});
document.getElementById('slow').onclick = e => { speed = speed === 1 ? 0.3 : 1; e.target.classList.toggle('on', speed !== 1); };
document.getElementById('bones').onclick = e => { showBones = !showBones; e.target.classList.toggle('on', showBones); };

const R = d => d * Math.PI / 180;
const lerp = (a, b, k) => a + (b - a) * k;
const ease = k => k < 0 ? 0 : k > 1 ? 1 : k * k * (3 - 2 * k);

/** Поза: углы в градусах (относительно туловища; у туловища — к миру), сдвиги в долях высоты лапы. */
function pose(name, t, legLen) {
  const p = { dx: 0, dy: 0, body: 0, head: 0, tail: 15, fn: 0, ff: 0, hn: 0, hf: 0, sy: 1, sx: 1 };
  if (name === 'sit') {
    const br = Math.sin(t * 2.2);
    p.body = -30; p.dy = legLen * 0.32;
    p.fn = 30; p.ff = 30;
    p.hn = -58; p.hf = -52;
    p.tail = 22 + Math.sin(t * 1.3) * 5; // хвост лежит на полу и подёргивается
    p.head = 26 + Math.sin(t * 0.7) * 4;
    p.sy = 1 + br * 0.015; p.sx = 1 - br * 0.008;
  } else if (name === 'run') {
    const ph = t * Math.PI * 2 * 2.1;
    const s = Math.sin(ph);
    p.dy = -Math.abs(Math.sin(ph)) * legLen * 0.1;
    p.body = s * 7;
    p.fn = Math.sin(ph) * 42; p.ff = Math.sin(ph + 0.7) * 42;
    p.hn = Math.sin(ph + Math.PI) * 42; p.hf = Math.sin(ph + Math.PI + 0.7) * 42;
    p.tail = 25 + Math.sin(ph * 0.5) * 12;
    p.head = -p.body * 0.8 + Math.sin(ph * 2) * 2;
    p.sy = 1 - Math.abs(Math.cos(ph)) * 0.04;
  } else if (name === 'jump') {
    const per = 1.5, k = (t % per) / per;
    if (k < 0.22) { // присед
      const c = ease(k / 0.22);
      p.dy = legLen * 0.22 * c; p.body = -4 * c; p.sy = 1 - 0.07 * c; p.sx = 1 + 0.05 * c;
      p.fn = 18 * c; p.ff = 18 * c; p.hn = -30 * c; p.hf = -30 * c; p.tail = 15 - 10 * c; p.head = 6 * c;
    } else if (k < 0.72) { // полёт
      const a = (k - 0.22) / 0.5;
      p.dy = -Math.sin(a * Math.PI) * legLen * 1.5;
      p.body = lerp(-24, 22, ease(a));
      p.fn = lerp(-55, 25, ease(a)); p.ff = p.fn + 10;
      p.hn = lerp(55, -10, ease(a)); p.hf = p.hn - 10;
      p.tail = lerp(40, 5, a); p.head = -p.body * 0.6;
      p.sy = 1 + Math.sin(a * Math.PI) * 0.05;
    } else { // приземление
      const c = 1 - ease((k - 0.72) / 0.28);
      p.dy = legLen * 0.2 * c; p.body = 6 * c; p.sy = 1 - 0.08 * c; p.sx = 1 + 0.06 * c;
      p.fn = -10 * c; p.ff = -10 * c; p.hn = -25 * c; p.hf = -25 * c; p.tail = 15; p.head = -6 * c;
    }
  }
  return p;
}

function drawPart(part, scale) {
  const w = part.img.width * scale, h = part.img.height * scale;
  ctx.drawImage(part.img, -part.pivot[0] * w, -part.pivot[1] * h, w, h);
  if (showBones) { ctx.fillStyle = '#e33'; ctx.beginPath(); ctx.arc(0, 0, 5, 0, 7); ctx.fill(); }
}

function drawCat(cat, gx, gy, t, size) {
  const { parts, attach } = cat.rig;
  const torso = parts.torso;
  const scale = size / torso.img.width;
  const tw = torso.img.width * scale, th = torso.img.height * scale;
  const legLen = parts.hn.img.height * scale * (1 - parts.hn.pivot[1]);
  const p = pose(anim, t, legLen);
  // где на туловище крепится часть (в пикселях от пивота туловища)
  const at = k => [(attach[k][0] - torso.pivot[0]) * tw, (attach[k][1] - torso.pivot[1]) * th];
  // корень: туловище стоит так, чтобы задние лапы доставали до земли
  const rootY = gy - (at('hn')[1] + legLen) * (cat.rig.legScale ?? 1);
  ctx.save();
  ctx.translate(gx + p.dx, rootY + p.dy);
  ctx.scale(cat.dir, 1);
  ctx.rotate(R(p.body));
  const order = ORDER;
  for (const k of order) {
    ctx.save();
    if (k === 'torso') { ctx.scale(p.sx, p.sy); drawPart(torso, scale); }
    else { const [ax, ay] = at(k); ctx.translate(ax * p.sx, ay * p.sy); ctx.rotate(R(p[k])); drawPart(parts[k], scale); }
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
    let gx = slot * (i + 0.5) + size * 0.3; // хвост длинный — сдвигаем, чтобы котик целиком был по центру
    if (anim === 'run') { c.x = (c.x + dt * size * 1.6) % slot; gx = slot * i + c.x; }
    else c.x = gx - slot * i;
    // тень: рисуем после расчёта позы, но под котиком — через отдельный холст не нужно, просто считаем высоту заранее
    const lift = c.lift ?? 0, k = Math.max(0.35, 1 - Math.max(0, -lift) * 0.35);
    ctx.fillStyle = `rgba(60,30,10,${0.18 * k})`; ctx.beginPath(); ctx.ellipse(gx, gy + 4, size * 0.45 * k, size * 0.07 * k, 0, 0, 7); ctx.fill();
    c.lift = drawCat(c, gx, gy, T + i * 0.37, size);
    ctx.fillStyle = '#5b3a29'; ctx.font = '600 18px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(NAMES[c.id] ?? c.id, slot * (i + 0.5), gy + 60);
  });
  if (!cats.length) { ctx.fillStyle = '#5b3a29'; ctx.font = '600 22px system-ui'; ctx.textAlign = 'center'; ctx.fillText(loading ? 'Загружаю котиков…' : 'Части ещё не нарезаны', W / 2, H * 0.45); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
