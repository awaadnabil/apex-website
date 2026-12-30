/**
 * LAP 26 as a film: every frame is a pure function of time, drawn at 1080 × 1920.
 * It mirrors the pages in the app (src/components/lap in awaadnabil/apex).
 */
export const W = 1080, H = 1920, U = 3, FPS = 30;
const BEAT = 60 / 124;
export const PAGE_S = 16 * BEAT;
const LAST_S = 5.2; // the whole film stays under a minute
const SCENE = { cover: 0, distance: 1, map: 2, clock: 3, longest: 4, calendar: 5, crew: 6, poster: 7 };
export const LOOKS = {
  volt: { bg: '#021012', ink: '#F2FFFE', pop: '#C8FF4A', glow: '#00C8C8' },
  heat: { bg: '#1C0403', ink: '#FFF6EC', pop: '#FFD02E', glow: '#FF3A1E' },
  chrome: { bg: '#08090B', ink: '#FFFFFF', pop: '#FFFFFF', glow: '#7F8C99' },
  coast: { bg: '#0B0612', ink: '#FFF3F7', pop: '#F0D6A2', glow: '#FF4F69' },
};
const FOCUS = { cover: [180, 210], distance: [197, 323], map: [180, 300], clock: [181, 182], longest: [180, 330], calendar: [180, 60], crew: [205, 150], poster: [180, 320] };
const LAMPS = [[182, 355, 150, 0], [152, 280, 110, 1], [231, 262, 110, 0], [275, 248, 110, 1], [206, 185, 90, 0], [129, 200, 70, 1], [271, 157, 70, 0], [224, 105, 80, 1], [240, 105, 80, 1], [164, 105, 60, 0], [180, 20, 80, 1], [205, 20, 80, 0]];
const HAIRPINS = [135,606,165,590,183,560,180,528,195,505,235,470,250,445,270,425,273,412,258,408,235,435,205,445,215,430,232,400,235,365,262,345,280,332,270,326,235,340,200,355,190,350,225,325,262,305,258,300,222,315,195,328,155,355,143,352,150,325,160,305,196,292,190,285,150,295,125,300,110,320,105,310,118,288,160,262,222,248,215,241,160,240,98,238,100,232,150,218,204,206,190,200,100,198,44,196,45,190,110,165,145,140,209,130,140,130,138,120,155,108,160,95,185,88,221,92,200,88,122,88,160,75,190,68,185,58,203,50];

// ── time ──
const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const out = (p) => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * p));
const inout = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const arrive = (t, delay, dur, ease = out) => ease(cl((t - delay) / dur));
/** A spring that lands within `dur`, with one soft overshoot. */
const land = (t, delay, dur, damp = 0.6) => {
  const p = (t - delay) / dur;
  if (p <= 0) return 0;
  if (p >= 1.6) return 1;
  return 1 - Math.exp(-5.2 * p) * Math.cos(p * Math.PI * 2 * (1 - damp) * 1.6);
};
const hit = (t, fall = 5) => Math.exp((-fall * (t % BEAT)) / BEAT);
const loop = (t, beats) => (t / (beats * BEAT)) % 1;
const sway = (t, beats) => 0.5 - 0.5 * Math.cos((Math.PI * t) / (beats * BEAT));

// ── lines ──
function measure(pts) {
  const at = [0];
  for (let i = 2; i < pts.length; i += 2) at.push(at[at.length - 1] + Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]));
  return { pts, at, len: at[at.length - 1] };
}
function along(l, f) {
  const want = cl(f) * l.len;
  let i = 1;
  while (i < l.at.length - 1 && l.at[i] < want) i++;
  const seg = l.at[i] - l.at[i - 1] || 1;
  const k = cl((want - l.at[i - 1]) / seg);
  const p = l.pts;
  return [p[2 * i - 2] + (p[2 * i] - p[2 * i - 2]) * k, p[2 * i - 1] + (p[2 * i + 1] - p[2 * i - 1]) * k];
}
const pin = measure(HAIRPINS);

export function plan(d) {
  let at = 0;
  const scenes = d.p.filter((p) => p in SCENE).map((page, i, all) => {
    const dur = i === all.length - 1 ? LAST_S : PAGE_S;
    const s = { page, at, dur, music: SCENE[page] * PAGE_S };
    at += dur;
    return s;
  });
  return { scenes, seconds: at };
}

const img = (src) => new Promise((ok, no) => {
  const i = new Image();
  i.onload = () => ok(i);
  i.onerror = () => no(new Error('art'));
  i.src = src;
});
const tint = (source, color) => {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.drawImage(source, 0, 0, 256, 256);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color;
  g.fillRect(0, 0, 256, 256);
  return c;
};

export async function makeFilm(canvas, d) {
  const g = canvas.getContext('2d', { alpha: false });
  const c = LOOKS[d.c];
  const ar = d.l === 'ar';
  const T = d.t;
  const { scenes, seconds } = plan(d);
  const need = [...new Set(scenes.map((s) => s.page))];
  const [glow, ridge, ...pics] = await Promise.all([img('/lap/art/glow.png'), img('/lap/art/ridge.png'), ...need.map((p) => img(`/lap/art/${d.c}-${p}.jpg`))]);
  const art = Object.fromEntries(need.map((p, i) => [p, pics[i]]));
  const white = tint(glow, '#FFFFFF'), popGlow = tint(glow, c.pop), hue = tint(glow, c.glow);
  await Promise.all(['100px Anton', '700 40px Inter', '600 40px Inter', '800 40px Tight', ...(ar ? ['700 40px Plex', '600 40px Plex'] : [])].map((f) => document.fonts.load(f, ar ? 'لفة 26' : 'LAP 26')));
  const roads = (d.r ?? []).map(measure), lands = d.g ?? [], trace = d.x?.length ? measure(d.x) : null;

  // ── type ──
  const DIGITS = 'Anton', DISPLAY = ar ? '700 S Plex' : 'S Anton';
  const font = (spec, s) => spec.replace('S', `${Math.round(s)}px`);
  const EDGE = 22 * U, WIDE = W - 2 * EDGE;
  const caps = (s) => (ar ? s : s.toUpperCase());
  const setFont = (kind, s) => {
    g.font = kind === 'big' ? font(DISPLAY, s * (ar ? 0.74 : 1)) : kind === 'num' ? `${Math.round(s)}px ${DIGITS}` : `${kind === 'soft' ? 600 : 700} ${Math.round(s)}px ${ar ? 'Plex' : 'Inter'}`;
  };
  const fit = (kind, s, text, max) => {
    setFont(kind, s);
    const w = g.measureText(text).width;
    return w > max ? (s * max) / w : s;
  };
  const wrap = (kind, s, text, max) => {
    setFont(kind, s);
    const lines = [''];
    for (const w of text.split(' ')) {
      const next = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${w}` : w;
      if (g.measureText(next).width > max && lines[lines.length - 1]) lines.push(w);
      else lines[lines.length - 1] = next;
    }
    return lines;
  };
  /** Blocks stack upwards from the foot of the frame, like in the app. */
  const line = (text, delay, soft) => ({ kind: soft ? 'soft' : 'bold', size: 17 * U, lh: 26 * U, color: c.ink, text, delay });
  const big = (text, size, color, delay) => ({ kind: 'big', size, lh: size * (ar ? 1.05 : 1.16), color, text: caps(text), delay });
  const num = (text, size, delay) => ({ kind: 'num', roll: true, size, lh: size * 1.2, color: c.pop, text, delay });

  function put(text, x, y, align) {
    g.direction = ar ? 'rtl' : 'ltr';
    g.textAlign = align ?? (ar ? 'right' : 'left');
    g.textBaseline = 'middle';
    g.fillText(text, x, y);
  }
  function block(b, y, t) {
    const x = ar ? W - EDGE : EDGE;
    g.fillStyle = b.color;
    if (b.roll) {
      // odometer
      setFont('num', b.size);
      g.direction = 'ltr';
      g.textBaseline = 'middle';
      const cw = Array.from(b.text, (ch) => g.measureText(ch).width);
      const total = cw.reduce((a, w) => a + w, 0) + (b.after ? 0 : 0);
      let cx = ar ? W - EDGE - total : EDGE;
      if (ar && b.unit) cx -= b.unitW + 10 * U;
      Array.from(b.text).forEach((ch, i) => {
        const mid = cx + cw[i] / 2;
        g.textAlign = 'center';
        if (/\d/.test(ch)) {
          const v = arrive(t, b.delay + i * 0.09, 1.15 + i * 0.17);
          if (v >= 1) g.fillText(ch, mid, y + b.lh / 2);
          else {
            g.save();
            g.beginPath();
            g.rect(cx - 12, y, cw[i] + 24, b.lh);
            g.clip();
            for (let k = 0; k <= 6; k++) {
              const yy = y + b.lh / 2 + (k - 6 * v) * b.lh;
              if (yy > y - b.lh && yy < y + 2 * b.lh) g.fillText(String((Number(ch) + 4 + k) % 10), mid, yy);
            }
            g.restore();
          }
        } else g.fillText(ch, mid, y + b.lh / 2);
        cx += cw[i];
      });
      if (b.unit) {
        g.fillStyle = c.ink;
        g.font = ar ? font(DISPLAY, 36 * U) : `${48 * U}px Anton`;
        g.textAlign = 'left';
        g.direction = ar ? 'rtl' : 'ltr';
        if (ar) { g.textAlign = 'right'; g.fillText(b.unit, W - EDGE, y + b.lh * 0.74); }
        else g.fillText(b.unit, cx + 10 * U, y + b.lh * 0.7);
      }
      return;
    }
    const v = arrive(t, b.delay, 0.85);
    if (v <= 0) return;
    g.save();
    g.beginPath();
    g.rect(0, y - (b.over ?? 0), W, b.lh + (b.over ?? 0));
    g.clip();
    g.globalAlpha *= Math.min(1, v * 8);
    setFont(b.kind, b.size);
    put(b.text, (b.x ?? 0) * (ar ? -1 : 1) + x, y + b.lh / 2 + (1 - v) * b.lh * 1.1);
    g.restore();
  }
  function foot(blocks, t) {
    const list = blocks.flatMap((b) => (b.kind === 'soft' || b.kind === 'bold' ? wrap(b.kind, b.size, b.text, WIDE - (b.x ?? 0)).map((text, i) => ({ ...b, text, delay: b.delay + i * 0.06 })) : [b]));
    let y = H - 92 * U;
    for (const b of list.slice().reverse()) {
      y -= b.lh + (b.gap ?? 0);
      block(b, y, t);
    }
    return y;
  }

  // ── pictures ──
  const spot = (pic, x, y, size, a) => {
    if (a <= 0.01) return;
    g.save();
    g.globalAlpha *= Math.min(1, a);
    g.globalCompositeOperation = 'lighter';
    g.drawImage(pic, x - size / 2, y - size / 2, size, size);
    g.restore();
  };
  const grad = (y0, y1, stops) => {
    const l = g.createLinearGradient(0, y0, 0, y1);
    for (const [o, a] of stops) l.addColorStop(o, c.bg + Math.round(a * 255).toString(16).padStart(2, '0'));
    g.fillStyle = l;
    g.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0));
  };
  const dim = (a) => { g.save(); g.globalAlpha = a; g.fillStyle = c.bg; g.fillRect(0, 0, W, H); g.restore(); };
  const stroke = (l, upto, color, w, a = 1) => {
    if (upto <= 0 || !l.len) return;
    g.save();
    g.globalAlpha *= a;
    g.strokeStyle = color;
    g.lineWidth = w;
    g.lineCap = g.lineJoin = 'round';
    if (upto < 1) g.setLineDash([l.len * upto, l.len + 10]);
    g.beginPath();
    for (let i = 0; i < l.pts.length; i += 2) g[i ? 'lineTo' : 'moveTo'](l.pts[i], l.pts[i + 1]);
    g.stroke();
    g.restore();
  };

  function picture(page, t, p, stays) {
    const pic = art[page];
    const [fx, fy] = FOCUS[page].map((n) => n * U);
    const go = stays ? 0 : cl((p - 0.94) / 0.06);
    const s = 1.32 - 0.3 * arrive(t, 0, 1.7) + (stays ? 0 : p * 0.07) + go ** 3 * 0.8 + hit(t, 4) * 0.012;
    g.save();
    g.translate(fx, fy);
    g.scale(s, s);
    g.translate(-fx, -fy);
    if (page === 'distance') {
      const a = loop(t, 4);
      for (const [q, al] of [[(a + 0.5) % 1, 1], [a, 1 - Math.abs(2 * a - 1)]]) {
        g.save();
        g.globalAlpha = al;
        g.translate(fx, fy);
        g.scale(2.1 ** q, 2.1 ** q);
        g.drawImage(pic, -fx, -fy, W, H);
        g.restore();
      }
    } else if (page === 'clock') {
      const D = 1010 * U;
      g.save();
      g.translate(fx, fy);
      g.rotate(-loop(t, 96) * Math.PI * 2);
      g.drawImage(pic, -D / 2, -D / 2, D, D);
      g.restore();
      g.drawImage(ridgeInk, 0, 460 * U, W, 180 * U);
    } else g.drawImage(pic, 0, 0, W, H);
    if (page === 'cover') {
      spot(hue, 180 * U, 209 * U, 330 * U, 0.12 + 0.5 * hit(t, 3.2));
      g.save();
      g.beginPath();
      g.rect(144.5 * U, 173.5 * U, 71 * U, 66 * U);
      g.clip();
      g.fillStyle = '#000';
      g.beginPath();
      g.arc(180 * U, 209 * U, 35.5 * U, 0, 7);
      g.fill();
      g.restore();
      g.fillStyle = c.ink;
      for (let i = 0; i < 3; i++) {
        const q = (loop(t, 2) + i / 3) % 1, z = q ** 3, k = 0.03 + z * 0.97;
        g.save();
        g.globalAlpha = Math.min(1, q * 2.5) * cl(1 - z / 0.42);
        g.translate(180 * U, 243 * U);
        g.scale(k, k);
        g.beginPath();
        g.roundRect(-15 * U, 330 * U, 32 * U, 190 * U, 4 * U);
        g.fill();
        g.restore();
      }
    }
    if (page === 'crew') {
      const odd = loop(t, 2) >= 0.5 ? 1 : 0;
      for (const [x, y, r, o] of LAMPS) spot(white, x * U, y * U, r * U, 0.05 + 0.95 * hit(t, 3.2) * (o === odd ? 1 : 0.15));
    }
    if (page === 'longest') {
      const [x, y] = along(pin, loop(t, 10));
      spot(popGlow, x * U, y * U, 62 * U, 1);
      spot(white, x * U, y * U, 26 * U, 1);
    }
    g.restore();
  }
  const ridgeInk = tint(ridge, c.bg);

  // ── pages ──
  const PAGES = {
    cover(t) {
      const word = ar ? ['20', d.y] : ['LAP', d.y];
      const size = (ar ? 164 : 126) * U, lh = size * 1.2, base = H - 92 * U - 26 * U;
      const lines = wrap('soft', 17 * U, T.cover, WIDE).length;
      const y = base - (lines - 1) * 26 * U - lh + 4 * U;
      foot([line(T.cover, 0.9, true)], t);
      setFont('num', size);
      const letters = word.flatMap((w, k) => Array.from(w, (ch) => ({ ch, k, w: g.measureText(ch).width })));
      const gap = ar ? 0 : 14 * U;
      let x = ar ? W - EDGE - letters.reduce((a, l) => a + l.w, 0) : EDGE;
      letters.forEach((l, i) => {
        if (i && letters[i - 1].k !== l.k) x += gap;
        const v = land(t, 0.12 + i * 0.081, 0.8, 0.62), f = arrive(t, 8 * BEAT + i * 0.081, 0.9);
        if (v > 0) {
          g.save();
          g.globalAlpha *= Math.min(1, v * 4);
          g.translate(x + l.w / 2, y + lh / 2 + (1 - v) * size * 1.6);
          g.scale(1, Math.max(0.02, Math.abs(Math.cos((1 - v) * 1.4 + f * Math.PI * 2))));
          setFont('num', size);
          g.fillStyle = l.k ? c.pop : c.ink;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.direction = 'ltr';
          g.fillText(l.ch, 0, 0);
          g.restore();
        }
        x += l.w;
      });
      const n = big(d.n, fit('big', 30 * U, caps(d.n), WIDE), c.ink, 0.7);
      block(n, y - n.lh + 6 * U, t);
    },
    distance(t) {
      const n = T.d.n, s = fit('num', (n.length >= 6 ? 112 : n.length >= 5 ? 138 : n.length >= 3 ? 210 : 250) * U, n, WIDE);
      foot([line(T.d.k, 0.2), num(n, s, 0.06), { ...big(T.d.u, 46 * U, c.ink, 0.62), gap: -8 * U }, line(T.d.b, 0.78, true)], t);
    },
    map(t) {
      foot([line(T.m.k, 0.26), big(T.m.t, fit('big', 66 * U, caps(T.m.t), WIDE), c.pop, 0.42), line(T.m.b, 0.58, true)], t);
    },
    clock(t) {
      const cx = 181 * U, cy = 196 * U, max = Math.max(...d.h), R = 118 * U;
      const at = (arrive(t, 0.26, 24 * 0.062, inout) + loop(t, 8)) % 1;
      g.save();
      g.translate(cx, cy);
      for (let i = 0; i < 12; i++) {
        g.save();
        g.rotate(at * Math.PI * 2 - (i * 3.5 * Math.PI) / 180);
        g.globalAlpha *= 0.9 * (1 - i / 12) ** 2;
        g.fillStyle = c.pop;
        g.fillRect(-1.25 * U, -R - 20 * U, 2.5 * U, R - 14 * U);
        g.restore();
      }
      d.h.forEach((n, h) => {
        const v = land(t, 0.26 + h * 0.062, 0.65, 0.5);
        if (v <= 0) return;
        const hot = n > 0 && n === max, since = (at * 24 - h + 48) % 24;
        const k = v * (1 + (n && since < 4 ? Math.exp(-since * 0.9) * 0.22 : 0) + (hot ? hit(t, 4) * 0.1 : 0));
        const len = ((n ? 16 : 7) + (n / max) * 74) * U * k, w = (n ? 11 : 3) * U;
        g.save();
        g.rotate((h / 24) * Math.PI * 2);
        g.globalAlpha *= (n ? 1 : 0.5) * Math.min(1, v * 2);
        g.fillStyle = hot ? c.pop : c.ink;
        g.beginPath();
        g.roundRect(-w / 2, -42 * U - len, w, len, w / 2);
        g.fill();
        g.restore();
      });
      g.fillStyle = c.ink;
      g.font = `700 ${11 * U}px Inter`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.direction = 'ltr';
      for (const h of [0, 6, 12, 18]) {
        const a = (h / 24) * Math.PI * 2 - Math.PI / 2;
        g.fillText(String(h).padStart(2, '0'), Math.cos(a) * 24 * U, Math.sin(a) * 24 * U);
      }
      g.restore();
      const pct = Math.round(T.c.p * (1 - (1 - cl((t - 0.26) / 1.5)) ** 4)) + '%';
      const y = foot([line(T.c.k, 0.2), { kind: 'gap', lh: 132 * U * 1.2, size: 1, text: '', delay: 99, color: c.pop }, { ...big(T.c.t, fit('big', 44 * U, caps(T.c.t), WIDE), c.ink, 0.9), gap: -8 * U }, line(T.c.b, 1.06, true)], t);
      setFont('num', 132 * U);
      g.fillStyle = c.pop;
      g.direction = 'ltr';
      g.textAlign = ar ? 'right' : 'left';
      g.textBaseline = 'middle';
      g.fillText(pct, ar ? W - EDGE : EDGE, y + 26 * U + (132 * U * 1.2) / 2);
    },
    longest(t) {
      const s = (T.l.n.length > 3 ? 150 : 190) * U, chip = 74 * U, side = trace ? chip + 14 * U : 0;
      g.font = ar ? font(DISPLAY, 36 * U) : `${48 * U}px Anton`;
      const unitW = g.measureText(T.l.km).width;
      const y = foot([{ ...line(T.l.k, 0.2), x: side }, { ...big(T.l.w, 36 * U, c.ink, 0.36), x: side }, { ...num(T.l.n, s, 0.12), unit: T.l.km, unitW }, { ...line(T.l.b, 0.7, true), gap: -14 * U }], t);
      if (trace) {
        g.save();
        g.translate(ar ? W - EDGE - chip : EDGE, y);
        g.scale(chip / 300, chip / 300);
        stroke(trace, arrive(t, 0.5, 2.2, inout), c.pop, 15);
        g.restore();
      }
    },
    calendar(t) {
      const from = 84 * U, cell = WIDE / 31, rowH = Math.min(58 * U, (H - 92 * U - from - 200 * U) / T.k.m.length);
      const gap = Math.min(0.121, 2.2 / (T.k.m.length * 6));
      const up = arrive(t, 7 * BEAT, 0.48);
      T.k.m.forEach(([label, days, ridden], i) => {
        const v = arrive(t, 0.12 + i * 0.07, 0.48);
        if (v <= 0) return;
        const wave = -10 * U * up * Math.exp((-5 * (((t - i * 0.09 * BEAT) % BEAT + BEAT) % BEAT)) / BEAT);
        const y = from + i * rowH + wave, th = Math.min(20 * U, rowH * 0.5);
        g.save();
        g.globalAlpha *= v;
        g.translate((ar ? 1 : -1) * (1 - v) * 60, 0);
        g.fillStyle = c.ink;
        setFont('bold', Math.min(14 * U, rowH * 0.36));
        put(label, ar ? W - EDGE : EDGE, y + th / 2);
        const cx = (day) => (ar ? W - EDGE - (day - 0.5) * cell : EDGE + (day - 0.5) * cell), cy = y + th + 9 * U;
        for (let day = 1; day <= days; day++) {
          const r = ridden[day];
          if (!r) {
            g.save();
            g.globalAlpha *= 0.45;
            g.beginPath();
            g.arc(cx(day), cy, 1.6 * U, 0, 7);
            g.fill();
            g.restore();
            continue;
          }
          const q = land(t, 0.3 + (i * 6 + Math.floor((day - 1) / 6)) * gap, 0.55, 0.5);
          if (q <= 0) continue;
          g.save();
          g.fillStyle = c.pop;
          const rad = (2.8 + (r / 10) * 3) * U, yy = cy - (1 - q) * 70 * U;
          g.globalAlpha *= 0.2 * Math.min(1, q * 3);
          g.beginPath(); g.arc(cx(day), yy, rad * 2, 0, 7); g.fill();
          g.globalAlpha = v * Math.min(1, q * 3) * leave;
          g.beginPath(); g.arc(cx(day), yy, rad, 0, 7); g.fill();
          g.restore();
        }
        g.restore();
      });
      foot([line(T.k.k, 0.2), big(T.k.t, fit('big', 62 * U, caps(T.k.t), WIDE), c.pop, 0.5), line(T.k.b, 0.66, true)], t);
    },
    crew(t) {
      foot([line(T.w.k, 0.2), num(T.w.n, 176 * U, 0.06), { ...big(T.w.t, fit('big', 42 * U, caps(T.w.t), WIDE), c.ink, 0.62), gap: -12 * U }, line(T.w.b, 0.78, true)], t);
    },
    poster(t) {
      const v = land(t, 0.12, 1.1, 0.62), sw = sway(t, 8), turn = arrive(t, 5 * BEAT, 1.3);
      if (v <= 0) return;
      for (let i = 0; i < 26; i++) {
        const q = cl((t - 0.56) / 2.6);
        if (q <= 0 || q >= 1) break;
        const a = (i / 26) * Math.PI * 2 + (i % 3) * 0.2, r = (190 + ((i * 53) % 130)) * U, k = 1 - (1 - q) ** 4;
        g.save();
        g.globalAlpha *= q > 0.75 ? (1 - q) * 4 : 1;
        g.translate(W / 2 + Math.cos(a) * r * k, H / 2 + Math.sin(a) * r * 1.35 * k + q * q * 260 * U);
        g.rotate((((i * 71) % 5) * Math.PI - 6) * k);
        g.scale(1, Math.cos(q * 14 + i));
        g.fillStyle = [c.pop, c.glow, c.ink][i % 3];
        g.fillRect(-15, -24, (7 + (i % 3) * 4) * U, (12 + (i % 4) * 5) * U);
        g.restore();
      }
      drawPass(t, sw);
      const th = ((1 - v) * -180 + turn * 360 + sw * 14 - 7) * (Math.PI / 180), cos = Math.cos(th), sin = Math.sin(th);
      g.save();
      g.translate(W / 2, 46 * U + PH / 2 + 24 * U + (1 - v) * 300 * U);
      g.transform(Math.abs(cos) < 0.02 ? 0.02 : cos, sin * 0.07, 0, 1, 0, 0);
      g.drawImage(pass, -PW / 2, -PH / 2);
      g.restore();
    },
  };

  function invite(site, t) {
    const v = arrive(t, 2 * BEAT, 0.5), y = H - 40 * U;
    g.save();
    g.globalAlpha *= v;
    g.translate(0, (1 - v) * 24 * U);
    g.fillStyle = c.pop;
    g.beginPath();
    g.roundRect(26 * U, y - 25 * U, W - 52 * U, 50 * U, 25 * U);
    g.fill();
    g.fillStyle = '#0A0A0A';
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.direction = ar ? 'rtl' : 'ltr';
    g.font = `700 ${12 * U}px ${ar ? 'Plex' : 'Inter'}`;
    g.fillText(ar ? 'سوّ فيلمك مجاناً' : 'Make yours free', W / 2, y - 10 * U);
    g.direction = 'ltr';
    g.font = `800 ${17 * U}px Tight`;
    g.fillText(site, W / 2, y + 9 * U);
    g.restore();
  }

  // ── the pass ──
  const PW = 308 * U, PH = 488 * U, IN = 9 * U;
  const pass = document.createElement('canvas');
  pass.width = PW;
  pass.height = PH;
  const face = document.createElement('canvas');
  face.width = PW - 2 * IN;
  face.height = PH - 2 * IN;
  function drawFace() {
    const f = face.getContext('2d'), w = face.width, h = face.height, pad = 16 * U, x0 = ar ? w - pad : pad, x1 = ar ? pad : w - pad;
    f.fillStyle = c.bg;
    f.fillRect(0, 0, w, h);
    f.fillStyle = c.ink;
    f.textBaseline = 'middle';
    const small = (s = 13) => (f.font = `700 ${s * U}px ${ar ? 'Plex' : 'Inter'}`);
    small();
    f.direction = 'ltr';
    f.textAlign = ar ? 'right' : 'left';
    f.fillText(`APEX · LAP ${d.y}`, x0, pad + 10 * U);
    f.textAlign = ar ? 'left' : 'right';
    let name = d.n;
    while (f.measureText(name).width > w * 0.45 && name.length > 2) name = name.slice(0, -2) + '…';
    f.fillText(name, x1, pad + 10 * U);
    const words = caps(T.p.t).split(' ');
    let ts = 78 * U;
    f.font = font(DISPLAY, ts * (ar ? 0.74 : 1));
    const longest = Math.max(...words.map((q) => f.measureText(q).width));
    ts = Math.min(ts, (ts * (w - 2 * pad)) / longest);
    f.font = font(DISPLAY, ts * (ar ? 0.74 : 1));
    const lines = [''];
    for (const q of words) {
      const next = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${q}` : q;
      if (f.measureText(next).width > w - 2 * pad && lines[lines.length - 1]) lines.push(q);
      else lines[lines.length - 1] = next;
    }
    f.fillStyle = c.pop;
    f.direction = ar ? 'rtl' : 'ltr';
    f.textAlign = ar ? 'right' : 'left';
    let y = pad + 28 * U;
    for (const l of lines.slice(0, 3)) { f.fillText(l, x0, y + ts * 0.58); y += ts * 1.14; }
    const statY = h - pad - 62 * U, n = T.p.s.length;
    f.direction = 'ltr';
    // columns as wide as they need to be, spread edge to edge
    const vs = (T.p.s[0][0].length > 4 ? 32 : 38) * U;
    const ws = T.p.s.map(([a, b]) => { f.font = `${vs}px Anton`; const p = f.measureText(a).width; small(); return Math.max(p, f.measureText(b).width); });
    const gap = (w - 2 * pad - ws.reduce((a, b) => a + b, 0)) / (n - 1);
    let cx = 0;
    T.p.s.forEach(([a, b], i) => {
      const x = ar ? w - pad - cx : pad + cx;
      f.textAlign = ar ? 'right' : 'left';
      f.fillStyle = c.ink;
      f.font = `${vs}px Anton`;
      f.fillText(a, x, statY + 22 * U);
      small();
      f.fillText(b, x, statY + 54 * U);
      cx += ws[i] + gap;
    });
    const box = { x: pad, y: y + 8 * U, w: w - 2 * pad, h: statY - y - 14 * U };
    // Only roads on the map page count: one far away would shrink the rest to a dot.
    const near = roads.filter((r) => r.pts.every((n, i) => n >= 0 && n <= (i % 2 ? H : W)));
    if (near.length) {
      let a = 1e9, b = 1e9, e = -1e9, k = -1e9;
      for (const r of near) for (let i = 0; i < r.pts.length; i += 2) { a = Math.min(a, r.pts[i]); e = Math.max(e, r.pts[i]); b = Math.min(b, r.pts[i + 1]); k = Math.max(k, r.pts[i + 1]); }
      const s = Math.min((box.w - 30) / Math.max(1, e - a), (box.h - 30) / Math.max(1, k - b));
      f.save();
      f.translate(box.x + box.w / 2 - ((a + e) / 2) * s, box.y + box.h / 2 - ((b + k) / 2) * s);
      f.scale(s, s);
      f.lineCap = f.lineJoin = 'round';
      for (const [col, lw, al] of [[c.glow, 27, 0.3], [c.ink, 7, 1]]) {
        f.strokeStyle = col; f.lineWidth = lw / s; f.globalAlpha = al;
        for (const r of near) { f.beginPath(); for (let i = 0; i < r.pts.length; i += 2) f[i ? 'lineTo' : 'moveTo'](r.pts[i], r.pts[i + 1]); f.stroke(); }
      }
      f.restore();
    } else {
      const max = Math.max(...d.m, 1), bw = box.w / 12;
      f.fillStyle = c.glow;
      d.m.forEach((m, i) => { const q = Math.max(8, (m / max) * box.h * 0.8); f.fillRect(box.x + i * bw + bw * 0.2, box.y + box.h - q, bw * 0.6, q); });
    }
  }
  drawFace();
  function drawPass(t, sw) {
    const p = pass.getContext('2d');
    p.clearRect(0, 0, PW, PH);
    p.save();
    p.beginPath();
    p.roundRect(0, 0, PW, PH, 28 * U);
    p.clip();
    p.drawImage(art.poster, -60 * U + (sw - 0.5) * 90 * U, -60 * U - (sw - 0.5) * 70 * U, W + 80 * U, PH + 120 * U);
    p.save();
    p.beginPath();
    p.roundRect(IN, IN, PW - 2 * IN, PH - 2 * IN, 20 * U);
    p.clip();
    p.drawImage(face, IN, IN);
    p.restore();
    const q = Math.min(1, loop(t, 8) * 2.2), x = (-420 + q * 840) * U + PW / 2;
    p.translate(x, PH / 2);
    p.rotate(0.31);
    const l = p.createLinearGradient(-55 * U, 0, 55 * U, 0);
    l.addColorStop(0, 'rgba(255,255,255,0)'); l.addColorStop(0.5, 'rgba(255,255,255,.42)'); l.addColorStop(1, 'rgba(255,255,255,0)');
    p.fillStyle = l;
    p.fillRect(-55 * U, -PH, 110 * U, PH * 2);
    p.restore();
  }

  function mapArt(t) {
    g.save();
    if (lands.length) {
      g.globalAlpha *= 0.6 * arrive(t, 0.3, 1.5);
      g.strokeStyle = c.ink;
      g.lineWidth = 3;
      for (const l of lands) { g.beginPath(); for (let i = 0; i < l.length; i += 2) g[i ? 'lineTo' : 'moveTo'](l[i], l[i + 1]); g.stroke(); }
      g.globalAlpha = leave;
    }
    const glowIn = arrive(t, 2.2, 1.2), first = Math.max(0, roads.length - 5);
    for (const w of [39, 21]) for (const r of roads) stroke(r, glowIn > 0 ? 1 : 0, c.pop, w, 0.14 * glowIn);
    roads.forEach((r, i) => (i < first ? stroke(r, 1, c.pop, 6.6, arrive(t, 0.3, 1.5)) : stroke(r, arrive(t, 0.5 + ((i - first) / 5) * 1.9, 1.3, inout), c.pop, 7.8)));
    if (t > 3) roads.slice(-3).forEach((r, i) => {
      const [x, y] = along(r, loop(t, 5 + (i % 2) * 2)), a = cl((t - 3 - i * 0.12) / 0.3);
      spot(popGlow, x, y, 40 * U, a);
      spot(white, x, y, 16 * U, a);
    });
    g.restore();
  }

  let leave = 1;
  const DIM = { map: 0.42, poster: 0.66, calendar: 0.25 };
  const HIGH = { longest: 0.78, crew: 0.7, clock: 0.7, distance: 0.7 };
  function draw(time) {
    const i = Math.max(0, scenes.findIndex((s, k) => time < s.at + s.dur || k === scenes.length - 1));
    const { page, at, dur } = scenes[i], t = Math.max(0, time - at), stays = i === scenes.length - 1, p = cl(t / dur);
    g.globalAlpha = 1;
    g.fillStyle = c.bg;
    g.fillRect(0, 0, W, H);
    picture(page, t, p, stays);
    if (DIM[page]) dim(DIM[page]);
    leave = stays ? 1 : 1 - cl((p - 0.955) / 0.045);
    g.globalAlpha = leave;
    if (page === 'map') mapArt(t);
    g.globalAlpha = 1;
    const top = H * (1 - (HIGH[page] ?? 0.58));
    grad(top, H, [[0, 0], [0.25, 0.4], [0.55, 0.85], [1, 1]]);
    grad(0, H * 0.13, [[0, 0.7], [1, 0]]);
    g.globalAlpha = leave;
    PAGES[page](t);
    g.globalAlpha = 1;
    // Every film asks the next rider to make one: getapexmena.com/2026.
    const site = `getapexmena.com/20${d.y}`;
    if (page === 'poster') { invite(site, t); } else {
    g.fillStyle = c.ink;
    g.direction = 'ltr';
    g.textBaseline = 'middle';
    g.font = `800 ${14 * U}px Tight`;
    g.textAlign = 'left';
    let x = EDGE;
    for (const ch of 'APEX') { g.fillText(ch, x, H - 58 * U); x += g.measureText(ch).width + 5 * U; }
    g.font = `700 ${11 * U}px Inter`;
    g.textAlign = 'right';
    g.fillText(site, W - EDGE, H - 58 * U);
    }
    if (i > 0 && t < 0.42) { g.globalAlpha = (1 - arrive(t, 0, 0.42)) * 0.9; g.fillStyle = c.ink; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    // No fade in: the first frame is the picture chats and stories show.
    if (stays && dur - t < 0.5) { g.globalAlpha = cl(1 - (dur - t) / 0.5); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
  }
  return { draw, scenes, seconds };
}
