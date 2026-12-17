// Generates the 16 landing illustrations (site/images/tavole/tNN.svg and tNN.dark.svg).
// Treatments: solid, off-register (shifted ink outline), outline (thin edge on a light tint)
// and ring (thick edge only). Edges are drawn inside each shape, so its outer edge matches
// the geometry. Coordinates are on a 0–100 grid, written out at 240×240.
//
//   node site/tools/tavole.mjs [outDir] [model.json]
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = process.argv[2] || path.join(here, '../images/tavole');
const jsonOut = process.argv[3];
const THEMES = {
  light: { paper: '#f7f5ed', y: '#f2b830', r: '#d33f2a', b: '#244cc7', k: '#1c1c19' },
  dark: { paper: '#171714', y: '#f2bb3d', r: '#ed6049', b: '#7893ff', k: '#f5f0e2' },
};
const TINT = 0.16;
const SW = 1;
const RING = 3.2; // anello e perimetro: 7.7 px a 240 // spessore del filo, in unità su 100 (2.4 px a 240)

const f = v => +v.toFixed(2);
const xf = (pts, cx, cy, deg) => {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return pts.map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]);
};
const poly = pts => 'M' + pts.map(p => f(p[0]) + ' ' + f(p[1])).join('L') + 'Z';
const circ = (cx, cy, r) => `M${f(cx - r)} ${f(cy)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
const own = { T: 'y', Q: 'r', O: 'b', D: 'k' };
// Contorni e anelli stanno DENTRO la forma: il bordo esterno coincide con la geometria.
const insetPoly = (pts, dl) => {
  if (!dl) return pts;
  const n = pts.length, cx = pts.reduce((v, p) => v + p[0], 0) / n, cy = pts.reduce((v, p) => v + p[1], 0) / n;
  const lines = pts.map((a, i) => {
    const b = pts[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    let nx = -dy / L, ny = dx / L;
    if ((cx - a[0]) * nx + (cy - a[1]) * ny < 0) { nx = -nx; ny = -ny; }
    return { p: [a[0] + nx * dl, a[1] + ny * dl], d: [dx / L, dy / L] };
  });
  const cross = (u, v) => u[0] * v[1] - u[1] * v[0];
  return lines.map((l2, i) => {
    const l1 = lines[(i - 1 + n) % n], t = cross([l2.p[0] - l1.p[0], l2.p[1] - l1.p[1]], l2.d) / cross(l1.d, l2.d);
    return [l1.p[0] + l1.d[0] * t, l1.p[1] + l1.d[1] * t];
  });
};
const pathOf = ({ k, cx, cy, s, rot = 0, th }, inset = 0) => {
  if (k === 'O') return circ(cx, cy, s / 2 - inset);
  let pts;
  if (k === 'T') pts = [[0, -s / 2], [s / 2, s / 2], [-s / 2, s / 2]];
  else if (k === 'Q') pts = [[-s / 2, -s / 2], [s / 2, -s / 2], [s / 2, s / 2], [-s / 2, s / 2]];
  else { const h = th ?? 4; pts = [[-s / 2, -h / 2], [s / 2, -h / 2], [s / 2, h / 2], [-s / 2, h / 2]]; }
  return poly(insetPoly(xf(pts, cx, cy, rot), inset));
};

// pezzo: [k, cx, cy, s, {rot, c, t, th}] e sw = spessore del contorno, con t = 's' pieno | 'r' fuori registro | 'c' contorno | 'o' anello
const OFF = 2.6; // spostamento del fuori registro, uguale in tutte le tavole
const shapesOf = pieces => pieces.flatMap(([k, cx, cy, s, o = {}]) => {
  const p = { k, cx, cy, s, rot: o.rot || 0, th: o.th };
  const c = o.c || own[k], t = o.t || 's', d = pathOf(p);
  if (t === 's') return [{ d, fill: c }];
  if (t === 'o') return [{ d: pathOf(p, RING / 2), stroke: c, sw: RING }];
  if (t === 'c') { const sw = o.sw ?? SW; return [{ d, fill: 't' + c }, { d: pathOf(p, sw / 2), stroke: c, sw }]; }
  return [{ d, fill: c }, { d: pathOf({ ...p, cx: cx + OFF, cy: cy - OFF }, SW / 2), stroke: 'k' }];
});

const T = (cx, cy, s, o) => ['T', cx, cy, s, o];
const Q = (cx, cy, s, o) => ['Q', cx, cy, s, o];
const O = (cx, cy, s, o) => ['O', cx, cy, s, o];
const D = (cx, cy, s, o) => ['D', cx, cy, s, o];
const R = { t: 'r' }, C = { t: 'c' }, L = { t: 'o' };

const r2 = Math.SQRT1_2;
const tavole = [
  // Fila: tre pezzi da 24 con fughe da 6, linea larga quanto la fila, a 5 di distanza.
  { n: 'Tre in fila', alt: 'Un triangolo giallo, un quadrato rosso fuori registro e un anello blu sopra una linea scura', p: [
    T(20, 45.5, 24), Q(50, 45.5, 24, R), O(80, 45.5, 24, L), D(50, 64.5, 84, { th: 4 })] },
  // Bersaglio: tre cerchi concentrici e un trattino radiale a 45°.
  { n: 'Bersaglio', alt: 'Un anello blu attorno a un disco rosso fuori registro con un centro giallo, e un trattino radiale', p: [
    O(50, 50, 76, L), O(50, 50, 46, { c: 'r', t: 'r' }), O(50, 50, 16, { c: 'y' }), D(50 + 47 * r2, 50 + 47 * r2, 10, { rot: 45, th: 3.5 })] },
  // Scala: quadrati 16/24/36 che si toccano negli spigoli; cerchio e trattino simmetrici rispetto alla scala.
  { n: 'Scala', alt: 'Tre quadrati rossi che crescono a scala toccandosi negli spigoli, un cerchio blu e un trattino', p: [
    Q(20, 80, 16), Q(40, 60, 24, L), Q(70, 30, 36, R), O(72, 72, 16), D(28, 28, 20, { rot: 45, th: 3.5 })] },
  // Piramide: triangoli da 22 su passo 26, le file sfalsate di mezzo passo, linea di base sotto.
  { n: 'Piramide', alt: 'Sei triangoli gialli disposti a piramide sopra una linea di base', p: [
    T(50, 20.5, 22, R), T(37, 46.5, 22, C), T(63, 46.5, 22, C), T(24, 72.5, 22), T(50, 72.5, 22, L), T(76, 72.5, 22), D(50, 89, 74, { th: 3 })] },
  // Eclisse: i due dischi su un asse a 45°, quadrato e trattino sull'asse perpendicolare.
  { n: 'Eclisse', alt: 'Un grande disco blu coperto in parte da un disco giallo chiaro, con un piccolo quadrato rosso e un trattino', p: [
    O(42, 58, 56), O(64, 36, 36, { c: 'y', t: 'c' }), Q(80, 80, 14, R), D(20, 20, 16, { rot: 45, th: 3.5 })] },
  // Griglia: quadrato latino 3×3, angoli vuoti, centro fuori registro.
  { n: 'Griglia', alt: 'Una griglia tre per tre di triangoli, quadrati e cerchi, con gli angoli vuoti', p: [
    // Contorni più spessi del passo delle particelle, o un lato può cadere tra due file e sparire.
    T(20, 20, 22, { ...C, sw: 1.6 }), Q(50, 20, 20), O(80, 20, 20, L),
    O(20, 50, 20), T(50, 50, 22, R), Q(80, 50, 20),
    Q(20, 80, 20, L), O(50, 80, 20), T(80, 80, 22, { ...C, sw: 1.6 })] },
  // Rosa dei venti: quattro triangoli verso l'esterno, simmetria a due assi, anello al centro.
  { n: 'Rosa dei venti', alt: 'Quattro triangoli che puntano verso l\'esterno attorno a un anello blu', p: [
    T(50, 26, 24), T(74, 50, 24, { rot: 90, c: 'r', t: 'c' }), T(50, 74, 24, { rot: 180 }), T(26, 50, 24, { rot: 270, c: 'r', t: 'c' }), O(50, 50, 14, L)] },
  // Portale: il disco poggia sull'architrave, i pilastri lo sostengono, il triangolo sta a terra.
  { n: 'Portale', alt: 'Un disco blu appoggiato su un architrave scuro sostenuto da due quadrati rossi, con un triangolo giallo tra i pilastri', p: [
    O(50, 35.5, 34, R), D(50, 55, 72, { th: 5 }), Q(26, 69.5, 24), Q(74, 69.5, 24, L), T(50, 73.5, 16)] },
  // Diagonale: coppie speculari rispetto alla linea.
  { n: 'Diagonale', alt: 'Una lunga diagonale scura tra un disco blu e un triangolo giallo, con due piccoli pezzi alle estremità', p: [
    D(50, 50, 110, { rot: 45, th: 3 }), O(66, 34, 26), T(34, 66, 26, R), O(88, 12, 8, { c: 'r' }), Q(12, 88, 8)] },
  // Colonna: tre pezzi da 22 con fughe da 5, una linea verticale alta quanto la colonna.
  { n: 'Colonna', alt: 'Un triangolo, un quadrato e un cerchio impilati accanto a una linea verticale della stessa altezza', p: [
    D(30, 50, 76, { rot: 90, th: 3 }), T(60, 23, 22), Q(60, 50, 22, R), O(60, 77, 22, C)] },
  // Crescendo: cerchi che crescono, fughe uguali, tutti appoggiati alla stessa base.
  { n: 'Crescendo', alt: 'Cinque cerchi che crescono da sinistra a destra, appoggiati sulla stessa linea', p: [
    O(9, 57.5, 5, { c: 'r' }), O(20.5, 56, 8), O(35.5, 54, 12, { c: 'y', t: 'c' }), O(55.5, 51, 18, { c: 'r' }), O(81.5, 48, 24, L), D(50, 63.5, 87, { th: 3 })] },
  // Annidati: cornice, quadrato a 15°, quadrato a 30°, tutti sullo stesso centro.
  { n: 'Annidati', alt: 'Una cornice quadrata rossa con dentro un quadrato blu ruotato e un piccolo quadrato giallo ruotato ancora', p: [
    Q(50, 46, 72, L), Q(50, 46, 46, { c: 'b', rot: 15 }), Q(50, 46, 22, { c: 'y', rot: 30, t: 'r' }), D(50, 90, 24, { th: 3.5 })] },
  // Orizzonte: le montagne poggiano esattamente sulla linea, il sole sta sopra la montagna piccola.
  { n: 'Orizzonte', alt: 'Un sole rosso sopra due montagne blu appoggiate sulla linea dell\'orizzonte', p: [
    O(76, 30, 24, { c: 'r', t: 'r' }), T(32, 58.25, 44, { c: 'b' }), T(64, 65.25, 30, { c: 'b', t: 'c' }), D(50, 82, 80, { th: 3.5 })] },
  // Scacchi: scacchiera 5×5 su passo 18; il disco sostituisce una casella.
  { n: 'Scacchi', alt: 'Una scacchiera di quadrati rossi in cui un disco blu prende il posto di una casella', p: [
    Q(14, 14, 14, L), Q(50, 14, 14), Q(86, 14, 14, L),
    Q(32, 32, 14), Q(68, 32, 14),
    Q(14, 50, 14), Q(50, 50, 14, R), Q(86, 50, 14),
    Q(32, 68, 14), O(68, 68, 26),
    Q(14, 86, 14, L), Q(50, 86, 14), Q(86, 86, 14, L)] },
  // Orbita: disco, orbita gialla, centro rosso; il pianeta sta sull'orbita a 45°.
  { n: 'Orbita', alt: 'Un disco rosso al centro di un disco blu chiaro, con un\'orbita gialla e un piccolo pianeta giallo su di essa', p: [
    O(50, 50, 72, C), O(50, 50, 48, { c: 'y', t: 'o' }), O(50, 50, 22, { c: 'r', t: 'r' }), O(50 + 22.4 * r2, 50 - 22.4 * r2, 10, { c: 'y' })] },
  // Firma: il logo con tre punti allineati sotto ciascun pezzo.
  { n: 'Firma', alt: 'Il logo di moteflux: triangolo, quadrato e cerchio sopra una linea, con tre piccoli cerchi sotto', p: [
    T(20, 39, 24), Q(50, 39, 24), O(80, 39, 24), D(50, 58.5, 84, { th: 4 }), O(20, 72, 10, { c: 'y', t: 'c' }), O(50, 72, 10, { c: 'r' }), O(80, 72, 10, L)] },
];

const hex = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const mix = (a, b, t) => '#' + hex(a).map((v, i) => Math.round(v * t + hex(b)[i] * (1 - t)).toString(16).padStart(2, '0')).join('');
const S = 2.4;
const scaleD = d => d.replace(/([MLa])([^MLaZ]+)/g, (m, cmd, args) => {
  const n = args.trim().split(/[\s,]+/).map(Number);
  const idx = cmd === 'a' ? [0, 1, 5, 6] : n.map((_, i) => i);
  for (const i of idx) n[i] = n[i] * S;
  return cmd + n.map(f).join(' ');
});

const svg = (shapes, th) => {
  const col = c => c[0] === 't' && c.length === 2 ? mix(th[c[1]], th.paper, TINT) : th[c];
  const body = shapes.map(s => s.stroke
    ? `  <path d="${scaleD(s.d)}" fill="none" stroke="${col(s.stroke)}" stroke-width="${f((s.sw || SW) * S)}" stroke-linejoin="round"/>`
    : `  <path d="${scaleD(s.d)}" fill="${col(s.fill)}"/>`).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">\n${body}\n</svg>\n`;
};

fs.mkdirSync(outDir, { recursive: true });
const model = tavole.map((t, i) => {
  const shapes = shapesOf(t.p), id = 't' + String(i + 1).padStart(2, '0');
  fs.writeFileSync(path.join(outDir, id + '.svg'), svg(shapes, THEMES.light));
  fs.writeFileSync(path.join(outDir, id + '.dark.svg'), svg(shapes, THEMES.dark));
  return { id, name: t.n, alt: t.alt, shapes };
});
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(model));
console.log(model.length, 'tavole');
