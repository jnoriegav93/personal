// Visión por computadora sin dependencias: localizar la figura, enderezarla,
// comparar su diseño con los formatos registrados y aislar el número.
const Vision = (() => {
  const media = a => a.reduce((s, x) => s + x, 0) / a.length;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  function aGris({ data, width, height }) {
    const g = new Uint8Array(width * height);
    for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    return { d: g, w: width, h: height };
  }

  // Transforma (u,v) del cuadrado unidad al cuadrilátero [supIzq, supDer, infDer, infIzq].
  function mapa(q) {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
    const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3;
    const dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
    const den = dx1 * dy2 - dx2 * dy1 || 1e-9;
    const g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den;
    const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3;
    return (u, v) => { const w = g * u + h * v + 1; return [(a * u + b * v + x0) / w, (d * u + e * v + y0) / w]; };
  }

  // Recorta la zona {x,y,w,h} (relativa a la figura) en una imagen gris W×H.
  function enderezar(img, q, W, H, z = { x: 0, y: 0, w: 1, h: 1 }) {
    const m = mapa(q), out = new Uint8Array(W * H), { d, w, h } = img;
    for (let j = 0, k = 0; j < H; j++) for (let i = 0; i < W; i++, k++) {
      let [x, y] = m(z.x + z.w * (i + .5) / W, z.y + z.h * (j + .5) / H);
      x = Math.max(0, Math.min(w - 1.001, x - .5)); y = Math.max(0, Math.min(h - 1.001, y - .5));
      const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, p = yi * w + xi;
      out[k] = (d[p] * (1 - fx) + d[p + 1] * fx) * (1 - fy) + (d[p + w] * (1 - fx) + d[p + w + 1] * fx) * fy;
    }
    return { d: out, w: W, h: H };
  }

  function otsu(valores) {
    const hist = new Float64Array(256);
    let suma = 0;
    for (const v of valores) { hist[v]++; suma += v; }
    let n0 = 0, s0 = 0, mejor = -1, umbral = 128;
    for (let t = 0; t < 255; t++) {
      n0 += hist[t]; s0 += t * hist[t];
      const n1 = valores.length - n0;
      if (!n0 || !n1) continue;
      const v = n0 * n1 * (s0 / n0 - (suma - s0) / n1) ** 2;
      if (v > mejor) { mejor = v; umbral = t; }
    }
    return umbral;
  }

  function componentes(mascara, w, h) {
    const et = new Int32Array(w * h), lista = [], pila = [];
    for (let s = 0; s < et.length; s++) {
      if (!mascara[s] || et[s]) continue;
      const c = { id: lista.length + 1, n: 0, x0: w, y0: h, x1: 0, y1: 0 };
      lista.push(c); et[s] = c.id; pila.push(s);
      while (pila.length) {
        const p = pila.pop(), x = p % w, y = (p / w) | 0;
        c.n++;
        if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x;
        if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
        if (x > 0 && mascara[p - 1] && !et[p - 1]) { et[p - 1] = c.id; pila.push(p - 1); }
        if (x < w - 1 && mascara[p + 1] && !et[p + 1]) { et[p + 1] = c.id; pila.push(p + 1); }
        if (y > 0 && mascara[p - w] && !et[p - w]) { et[p - w] = c.id; pila.push(p - w); }
        if (y < h - 1 && mascara[p + w] && !et[p + w]) { et[p + w] = c.id; pila.push(p + w); }
      }
    }
    return { et, lista };
  }

  function envolvente(pts) {
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cruz = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const mitad = ps => {
      const r = [];
      for (const p of ps) { while (r.length > 1 && cruz(r.at(-2), r.at(-1), p) <= 0) r.pop(); r.push(p); }
      r.pop(); return r;
    };
    return mitad(pts).concat(mitad(pts.slice().reverse()));
  }
  const area = q => Math.abs(q.reduce((s, p, i) => { const n = q[(i + 1) % q.length]; return s + p[0] * n[1] - n[0] * p[1]; }, 0)) / 2;

  // Busca la figura como la mancha que se distingue del fondo. Prueba varios umbrales, porque una
  // esquina oscura puede confundirse con un fondo oscuro. ImageData pequeña → lista de esquinas, la mejor primero.
  function buscarFiguras({ data, width: w, height: h }) {
    const r = [], g = [], b = [];
    const borde = (x, y) => { const i = (y * w + x) * 4; r.push(data[i]); g.push(data[i + 1]); b.push(data[i + 2]); };
    for (let x = 0; x < w; x++) for (const y of [0, 1, 2, h - 3, h - 2, h - 1]) borde(x, y);
    for (let y = 0; y < h; y++) for (const x of [0, 1, 2, w - 3, w - 2, w - 1]) borde(x, y);
    const med = a => a.sort((x, y) => x - y)[a.length >> 1], R = med(r), G = med(g), B = med(b);
    const dif = new Uint8Array(w * h);
    for (let i = 0, j = 0; j < dif.length; i += 4, j++)
      dif[j] = Math.min(255, (Math.abs(data[i] - R) + Math.abs(data[i + 1] - G) + Math.abs(data[i + 2] - B)) / 2);
    const o = Math.max(14, Math.min(60, otsu(dif) * .8)), halladas = [];
    for (const t of [...new Set([o, 12, 20, 32].map(Math.round))]) {
    const { et, lista } = componentes(dif.map(v => v > t ? 1 : 0), w, h);
    for (const c of lista.sort((a, b) => b.n - a.n).slice(0, 2)) {
      if (c.x0 < 2 || c.y0 < 2 || c.x1 > w - 3 || c.y1 > h - 3) continue;
      const pts = [];
      for (let y = c.y0; y <= c.y1; y++) {
        let a = -1, z = -1;
        for (let x = c.x0; x <= c.x1; x++) if (et[y * w + x] === c.id) { if (a < 0) a = x; z = x; }
        if (a >= 0) pts.push([a, y], [z + 1, y], [a, y + 1], [z + 1, y + 1]);
      }
      const hull = envolvente(pts);
      let mejor = null;
      for (let i = 0; i < hull.length; i++) { // rectángulo de área mínima
        const p = hull[i], n = hull[(i + 1) % hull.length], a = Math.atan2(n[1] - p[1], n[0] - p[0]);
        const co = Math.cos(a), se = Math.sin(a), us = hull.map(q => q[0] * co + q[1] * se), vs = hull.map(q => q[1] * co - q[0] * se);
        const m = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)], A = (m[1] - m[0]) * (m[3] - m[2]);
        if (!mejor || A < mejor.A) mejor = { A, co, se, m };
      }
      const { co, se, m: [u0, u1, v0, v1] } = mejor;
      let q = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => [u * co - v * se, u * se + v * co])
        .map(e => { const p = hull.reduce((a, p) => dist(p, e) < dist(a, e) ? p : a); return dist(p, e) < .1 * Math.min(u1 - u0, v1 - v0) ? p : e; });
      const k = q.indexOf(q.reduce((a, p) => p[0] + p[1] < a[0] + a[1] ? p : a)); // empieza arriba a la izquierda
      q = q.slice(k).concat(q.slice(0, k));
      const A = area(q), asp = aspecto(q);
      const lleno = area(hull) / A;
      if (A > w * h * .06 && lleno > .85 && lleno < 1.12 && asp > .42 && asp < 2.4 && !halladas.some(f => f.q.every((p, i) => dist(p, q[i]) < 2)))
        halladas.push({ q, nota: Math.abs(1 - lleno) - .0000001 * A });
    }
    }
    return halladas.sort((a, b) => a.nota - b.nota).slice(0, 3).map(f => f.q);
  }

  const aspecto = q => (dist(q[0], q[1]) + dist(q[3], q[2])) / (dist(q[0], q[3]) + dist(q[1], q[2]) || 1);
  const girar = (q, r) => [0, 1, 2, 3].map(i => q[(i + r) % 4]);

  /* Firma: miniatura gris del diseño, para reconocer formato y giro. */
  const LARGO = 48, CORTO = 34, tamFirma = asp => asp < 1 ? [CORTO, LARGO] : [LARGO, CORTO];
  function firma(img, q, asp) {
    const [w, h] = tamFirma(asp), n = 3, g = enderezar(img, q, w * n, h * n), out = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) s += g.d[(y * n + j) * w * n + x * n + i];
      out.push(Math.round(s / n / n));
    }
    return out;
  }
  // Correlación entre firmas, sin contar el número, tolerando pequeños corrimientos.
  function parecido(a, b, asp, zona) {
    const t = correlacion(a, b, asp, zona);
    if (t.s < .3) return t;
    const e = correlacion(bordes(a, asp), bordes(b, asp), asp, zona);
    return { ...e, s: (t.s + e.s) / 2 };
  }
  // Fuerza de los bordes: distingue diseños que solo coinciden en claro y oscuro.
  function bordes(f, asp) {
    const [w, h] = tamFirma(asp), out = new Array(f.length).fill(0);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      out[i] = Math.sqrt(Math.hypot(f[i + 1] - f[i - 1], f[i + w] - f[i - w]));
    }
    return out;
  }
  function correlacion(a, b, asp, zona) {
    const [w, h] = tamFirma(asp);
    let mejor = { s: -1, dx: 0, dy: 0 };
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      let n = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
      for (let y = 3; y < h - 3; y++) for (let x = 3; x < w - 3; x++) {
        const u = x / w, v = y / h;
        if (u > zona.x && u < zona.x + zona.w && v > zona.y && v < zona.y + zona.h) continue;
        const p = a[y * w + x], r = b[(y + dy) * w + x + dx];
        n++; sa += p; sb += r; aa += p * p; bb += r * r; ab += p * r;
      }
      const s = (ab - sa * sb / n) / Math.sqrt(Math.max(1, (aa - sa * sa / n) * (bb - sb * sb / n)));
      if (s > mejor.s) mejor = { s, dx: dx / w, dy: dy / h };
    }
    return mejor;
  }

  // Elige formato y giro. candidatos: esquinas posibles de la figura.
  function reconocer(img, candidatos, formatos, minimo) {
    let mejor = null;
    for (const q0 of candidatos) for (let r = 0; r < 4; r++) {
      const q = girar(q0, r), asp = aspecto(q);
      for (const f of formatos) {
        if (Math.abs(Math.log(asp / f.aspecto)) > .22) continue;
        const p = parecido(f.firma, firma(img, q, f.aspecto), f.aspecto, f.zona);
        if (p.s >= minimo && (!mejor || p.s > mejor.s)) mejor = { ...p, q, giro: r, formato: f };
      }
    }
    return mejor;
  }

  // Aísla el número: devuelve imagen limpia (tinta negra, fondo blanco) o null.
  function aislar(img, q, zona, asp) {
    const M = .22, H = 110;
    const px = Math.min(zona.w, zona.h / asp) * M, py = px * asp; // mismo margen físico en ambos ejes
    const z = { x: zona.x - px, y: zona.y - py, w: zona.w + 2 * px, h: zona.h + 2 * py };
    const W = Math.max(30, Math.min(600, Math.round(H * z.w * asp / z.h)));
    const g = enderezar(img, q, W, H, z), t = otsu(g.d);
    let osc = 0, so = 0, sc = 0;
    for (const v of g.d) if (v <= t) { osc++; so += v; } else sc += v;
    const cl = g.d.length - osc;
    if (!osc || !cl || sc / cl - so / osc < 28) return null; // sin contraste
    const claro = osc > cl; // número claro sobre fondo oscuro
    const { et, lista } = componentes(g.d.map(v => (v <= t) !== claro ? 1 : 0), W, H);
    const mx = px / z.w * W, my = py / z.h * H, alto = H - 2 * my;
    const quedan = [], vecinos = [];
    let marco = false;
    for (const c of lista) {
      const cw = c.x1 - c.x0 + 1, ch = c.y1 - c.y0 + 1, cx = (c.x0 + c.x1) / 2, cy = (c.y0 + c.y1) / 2;
      const lados = (c.x0 === 0) + (c.x1 === W - 1) + (c.y0 === 0) + (c.y1 === H - 1);
      if (lados > 1) { marco ||= c.n > 25; continue; }               // arco de un círculo o recuadro
      if (ch < alto * .3 || c.n < 25) continue;                      // ruido, puntos, guiones
      if (cx < mx || cx > W - mx || cy < my || cy > H - my) { vecinos.push({ ...c, lados }); continue; }
      if (cw > W * .8 && ch > H * .8 && c.n < cw * ch * .35) { marco = true; continue; } // anillo completo
      if (lados) return null;                                        // dígito cortado: descartar el cuadro
      quedan.push(c);
    }
    if (!quedan.length) return null;
    // Un vecino del mismo alto y renglón es otro dígito del número: se incluye, o se descarta el cuadro si está cortado.
    for (let hubo = true; hubo;) {
      hubo = false;
      for (const v of vecinos) {
        const cerca = quedan.some(c => {
          const a = c.y1 - c.y0 + 1, b = v.y1 - v.y0 + 1;
          return Math.abs(a - b) < a * .25 && Math.abs(c.y0 - v.y0) < a * .3 && Math.max(v.x0 - c.x1, c.x0 - v.x1) < a * .5;
        });
        if (!cerca) continue;
        if (v.lados) return null;
        vecinos.splice(vecinos.indexOf(v), 1); quedan.push(v); hubo = true; break;
      }
    }
    const x0 = Math.min(...quedan.map(c => c.x0)), x1 = Math.max(...quedan.map(c => c.x1));
    const y0 = Math.min(...quedan.map(c => c.y0)), y1 = Math.max(...quedan.map(c => c.y1));
    const ids = new Set(quedan.map(c => c.id)), P = 28, w = x1 - x0 + 1 + 2 * P, h = y1 - y0 + 1 + 2 * P;
    const out = new ImageData(w, h);
    out.data.fill(255);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (ids.has(et[y * W + x])) {
      const i = ((y - y0 + P) * w + x - x0 + P) * 4;
      out.data[i] = out.data[i + 1] = out.data[i + 2] = 0;
    }
    return { imagen: out, claro, marco, piezas: quedan.length };
  }

  return { aGris, enderezar, buscarFiguras, aspecto, girar, firma, reconocer, aislar, media };
})();
