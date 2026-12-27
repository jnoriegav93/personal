// Visión por computadora sin dependencias: localizar la figura, enderezarla,
// comparar su diseño con los formatos registrados y aislar el número.
const Vision = (() => {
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
  // Con varias=true devuelve todas las figuras de la imagen, no las mejores hipótesis de una sola.
  function buscarFiguras({ data, width: w, height: h }, varias) {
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
    for (const c of lista.sort((a, b) => b.n - a.n).slice(0, varias ? 14 : 2)) {
      if (varias && c.n < w * h * .008) break;
      if ((c.x0 < 2) + (c.y0 < 2) + (c.x1 > w - 3) + (c.y1 > h - 3) > (varias ? 0 : 1)) continue; // puede rozar un solo lado de la imagen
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
      if (A > w * h * (varias ? .012 : .06) && (!varias || (A < w * h * .45 && lleno > .9)) && lleno > .85 && lleno < 1.12 && asp > .42 && asp < 2.4 && !halladas.some(f => f.q.every((p, i) => dist(p, q[i]) < 2)))
        halladas.push({ q, nota: Math.abs(1 - lleno) - .0000001 * A });
    }
    }
    halladas.sort((a, b) => a.nota - b.nota);
    if (!varias) return halladas.slice(0, 3).map(f => f.q);
    const centro = q => [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2], unicas = [];
    for (const { q } of halladas) if (!unicas.some(o => dist(centro(o), centro(q)) < dist(q[0], q[2]) * .3)) unicas.push(q);
    return unicas;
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

  // Elige el formato: primero por los rasgos del impreso y, si no alcanzan, por los bordes.
  // Toda hipótesis se confirma comparando el diseño completo. Devuelve el mejor intento, aceptado o no.
  function reconocer(img, buscarBordes, formatos, minimo) {
    let mejor = null;
    const probar = (q, f, n) => {
      const p = parecido(f.firma, firma(img, q, f.aspecto), f.aspecto, f.zona), ventaja = Math.min(.2, n * .006);
      if (!mejor || p.s + ventaja > mejor.total) mejor = { ...p, total: p.s + ventaja, q, formato: f, rasgos: n };
    };
    let cuadro = null;
    for (const f of formatos) {
      if (!f.rasgos) continue;
      const u = ubicar(f.rasgos, cuadro ??= rasgos(img, NIVELES_CUADRO));
      if (u) for (const { q, n } of u.quads) probar(q, f, n);
      if (mejor && mejor.rasgos >= 25 && mejor.s > .78) break; // seguro: no hace falta mirar los demás
    }
    // Con muchos rasgos el parecido puede ser menor: hay dedos, brillos o textos distintos.
    const exigencia = m => m.rasgos >= 25 ? minimo - .2 : m.rasgos >= 12 ? minimo - .1 : minimo;
    if (!mejor || mejor.s < exigencia(mejor)) for (const q0 of buscarBordes()) for (let r = 0; r < 4; r++) {
      const q = girar(q0, r), asp = aspecto(q);
      for (const f of formatos) if (Math.abs(Math.log(asp / f.aspecto)) < .22) probar(q, f, 0);
    }
    if (!mejor) return null;
    return { ...mejor, aceptado: mejor.s >= exigencia(mejor) };
  }

  // Entre un cuadro y el siguiente la figura casi no se mueve: basta comprobar el último lugar.
  function seguir(img, { q, formato: f }) {
    let p = parecido(f.firma, firma(img, q, f.aspecto), f.aspecto, f.zona);
    if (p.s < .7) return null;
    if (p.dx || p.dy) { const m = mapa(q); q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => m(u + p.dx, v + p.dy)); p = { ...p, dx: 0, dy: 0 }; }
    return { ...p, q, formato: f };
  }

  /* ---------- Rasgos del impreso (tipo ORB) ----------
     Ubican la figura por su dibujo, aunque no se vean los bordes: en la mano, sobre
     fondo claro o con objetos alrededor. */
  const PARES = (() => { // 256 comparaciones pseudoaleatorias fijas
    let e = 12345;
    const azar = () => (e = (e * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const g = () => Math.max(-12, Math.min(12, Math.sqrt(-2 * Math.log(azar() + 1e-9)) * Math.cos(6.2832 * azar()) * 6));
    return Float32Array.from({ length: 1024 }, g);
  })();
  const CIRCULO = [[0, -3], [1, -3], [2, -2], [3, -1], [3, 0], [3, 1], [2, 2], [1, 3], [0, 3], [-1, 3], [-2, 2], [-3, 1], [-3, 0], [-3, -1], [-2, -2], [-1, -3]];

  function reducir(img, k) {
    if (k === 1) return img;
    const w = Math.round(img.w * k), h = Math.round(img.h * k);
    return enderezar(suavizar(img, k < .6 ? 2 : 1), [[0, 0], [img.w, 0], [img.w, img.h], [0, img.h]], w, h);
  }
  function suavizar({ d, w, h }, veces = 1) {
    for (let v = 0; v < veces; v++) {
      const t = new Uint16Array(w * h), o = new Uint8Array(d);
      for (let y = 0; y < h; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) t[i] = d[i - 1] + 2 * d[i] + d[i + 1];
      for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) o[i] = (t[i - w] + 2 * t[i] + t[i + w]) >> 4;
      d = o;
    }
    return { d, w, h };
  }
  // img: gris. niveles: [[escala, máximo de puntos], …]. Posiciones devueltas en píxeles de img.
  function rasgos(img, niveles) {
    const xs = [], ys = [], angs = [], desc = [];
    for (const [k, max] of niveles) {
      const im = reducir(img, k), { d, w, h } = im, B = 17, U = 14, puntos = [];
      if (w < 2 * B + 8 || h < 2 * B + 8) continue;
      const des = CIRCULO.map(([x, y]) => y * w + x), nota = new Float32Array(w * h);
      for (let y = B; y < h - B; y++) for (let x = B, i = y * w + B; x < w - B; x++, i++) {
        const c = d[i], a = c + U, b = c - U, n = d[i + des[0]], s = d[i + des[8]], e = d[i + des[4]], o = d[i + des[12]];
        const mas = (n > a) + (s > a) + (e > a) + (o > a), men = (n < b) + (s < b) + (e < b) + (o < b);
        if (mas < 2 && men < 2) continue;
        let r = 0, q = 0, ok = false; // 9 seguidos más claros o más oscuros
        for (let j = 0; j < 25; j++) {
          const v = d[i + des[j & 15]];
          r = v > a ? r + 1 : 0; q = v < b ? q + 1 : 0;
          if (r > 8 || q > 8) { ok = true; break; }
        }
        if (!ok) continue;
        let xx = 0, yy = 0, xy = 0;
        for (let v = -3; v <= 3; v++) for (let u = -3, j = i + v * w - 3; u <= 3; u++, j++) {
          const gx = d[j + 1] - d[j - 1], gy = d[j + w] - d[j - w]; xx += gx * gx; yy += gy * gy; xy += gx * gy;
        }
        nota[i] = (xx + yy) / 2 - Math.sqrt((xx - yy) ** 2 / 4 + xy * xy);
        if (nota[i] > 400) puntos.push(i);
      }
      // Máximos locales, repartidos en una cuadrícula para cubrir toda la figura.
      const celdas = new Map(), C = Math.max(24, Math.round(Math.sqrt(w * h / 100)));
      for (const i of puntos) {
        const v = nota[i];
        if (v < nota[i - 1] || v <= nota[i + 1] || v < nota[i - w] || v <= nota[i + w] || v < nota[i - w - 1] || v <= nota[i + w + 1] || v < nota[i - w + 1] || v <= nota[i + w - 1]) continue;
        const c = ((i / w / C) | 0) * 1000 + ((i % w) / C | 0);
        celdas.has(c) ? celdas.get(c).push(i) : celdas.set(c, [i]);
      }
      const elegidos = [];
      for (const l of celdas.values()) l.sort((a, b) => nota[b] - nota[a]);
      for (let v = 0, hay = true; hay && elegidos.length < max; v++) {
        hay = false;
        for (const l of celdas.values()) if (v < l.length && elegidos.length < max) { elegidos.push(l[v]); hay = true; }
      }
      const b = suavizar(im, 2).d;
      for (const i of elegidos) {
        const x = i % w, y = (i / w) | 0;
        let m10 = 0, m01 = 0;
        for (let v = -12; v <= 12; v++) { const l = Math.sqrt(150 - v * v) | 0; for (let u = -l; u <= l; u++) { const g = b[i + v * w + u]; m10 += u * g; m01 += v * g; } }
        const an = Math.atan2(m01, m10), co = Math.cos(an), se = Math.sin(an);
        for (let p = 0, q = 0; p < 8; p++) {
          let bits = 0;
          for (let j = 0; j < 32; j++, q += 4) {
            const a = b[i + Math.round(PARES[q] * se + PARES[q + 1] * co) * w + Math.round(PARES[q] * co - PARES[q + 1] * se)];
            const c = b[i + Math.round(PARES[q + 2] * se + PARES[q + 3] * co) * w + Math.round(PARES[q + 2] * co - PARES[q + 3] * se)];
            bits = bits << 1 | (a < c);
          }
          desc.push(bits);
        }
        xs.push((x + .5) / k); ys.push((y + .5) / k); angs.push(an);
      }
    }
    return { n: xs.length, xs, ys, angs, desc: Int32Array.from(desc), w: img.w, h: img.h };
  }
  // Empaqueta rasgos en texto (base64) para incluir formatos sin su foto, y los vuelve a leer.
  function guardarRasgos(r) {
    const b = new DataView(new ArrayBuffer(6 + r.n * 38));
    [r.n, r.w, r.h].forEach((v, i) => b.setUint16(i * 2, v, true));
    for (let i = 0, p = 6; i < r.n; i++, p += 38) {
      b.setUint16(p, Math.round(r.xs[i] * 50), true); b.setUint16(p + 2, Math.round(r.ys[i] * 50), true); b.setInt16(p + 4, Math.round(r.angs[i] * 1e4), true);
      for (let j = 0; j < 8; j++) b.setInt32(p + 6 + j * 4, r.desc[i * 8 + j], true);
    }
    let t = ""; for (const c of new Uint8Array(b.buffer)) t += String.fromCharCode(c);
    return btoa(t);
  }
  function leerRasgos(texto) {
    const b = new DataView(Uint8Array.from(atob(texto), c => c.charCodeAt(0)).buffer), [n, w, h] = [0, 2, 4].map(p => b.getUint16(p, true));
    const r = { n, w, h, xs: [], ys: [], angs: [], desc: new Int32Array(n * 8) };
    for (let i = 0, p = 6; i < n; i++, p += 38) {
      r.xs.push(b.getUint16(p, true) / 50); r.ys.push(b.getUint16(p + 2, true) / 50); r.angs.push(b.getInt16(p + 4, true) / 1e4);
      for (let j = 0; j < 8; j++) r.desc[i * 8 + j] = b.getInt32(p + 6 + j * 4, true);
    }
    return r;
  }
  const bits = v => { v -= v >>> 1 & 0x55555555; v = (v & 0x33333333) + (v >>> 2 & 0x33333333); return (v + (v >>> 4) & 0x0f0f0f0f) * 0x01010101 >>> 24; };

  // Resuelve por mínimos cuadrados A·x = b (Gauss sobre las ecuaciones normales).
  function resolver(filas, n) {
    const M = Array.from({ length: n }, () => new Float64Array(n + 1));
    for (const f of filas) for (let i = 0; i < n; i++) for (let j = 0; j <= n; j++) M[i][j] += f[i] * f[j];
    for (let i = 0; i < n; i++) {
      let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
      [M[i], M[p]] = [M[p], M[i]];
      if (Math.abs(M[i][i]) < 1e-10) return null;
      for (let j = 0; j < n; j++) if (j !== i) { const f = M[j][i] / M[i][i]; if (f) for (let k = i; k <= n; k++) M[j][k] -= f * M[i][k]; }
    }
    return M.map((f, i) => f[n] / f[i]);
  }

  // Busca la muestra ref dentro del cuadro. Devuelve hipótesis de esquinas y cuántos rasgos coinciden.
  function ubicar(ref, cuadro) {
    const pares = [];
    for (let i = 0; i < cuadro.n; i++) {
      let m = 81, s = 257, jm = -1;
      for (let j = 0; j < ref.n; j++) {
        let t = 0;
        for (let p = 0, a = i * 8, b = j * 8; p < 8 && t < s; p++) t += bits(cuadro.desc[a + p] ^ ref.desc[b + p]);
        if (t >= s) continue;
        const mismo = jm >= 0 && Math.abs(ref.xs[j] - ref.xs[jm]) + Math.abs(ref.ys[j] - ref.ys[jm]) < 14;
        if (t < m) { if (!mismo && jm >= 0) s = m; m = t; jm = j; } else if (!mismo) s = t;
      }
      if (jm >= 0 && m < s * .88) pares.push({ x: ref.xs[jm] / ref.w - .5, y: (ref.ys[jm] - ref.h / 2) / ref.w, X: cuadro.xs[i] / cuadro.w, Y: cuadro.ys[i] / cuadro.w, a: cuadro.angs[i] - ref.angs[jm], m });
    }
    if (pares.length < 8) return null;
    pares.sort((a, b) => a.m - b.m); if (pares.length > 250) pares.length = 250;
    const vuelta = a => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
    let mejor = [], semilla = 7;
    const al = n => (semilla = (semilla * 16807) % 2147483647) % n, N = pares.length;
    for (let it = 0; it < 1500; it++) { // semejanza a partir de dos pares coherentes
      const p = pares[al(Math.min(N, 30 + it / 5 | 0))], q = pares[al(N)], dx = q.x - p.x, dy = q.y - p.y, dd = dx * dx + dy * dy;
      if (dd < .02) continue;
      const DX = q.X - p.X, DY = q.Y - p.Y, a = (dx * DX + dy * DY) / dd, b = (dx * DY - dy * DX) / dd, k = Math.hypot(a, b), an = Math.atan2(b, a);
      if (k < .2 || k > 1.6 || vuelta(an - p.a) > .45 || vuelta(an - q.a) > .45) continue;
      const tx = p.X - a * p.x + b * p.y, ty = p.Y - b * p.x - a * p.y, dentro = [], tol = (.035 * k) ** 2;
      for (const o of pares) if ((a * o.x - b * o.y + tx - o.X) ** 2 + (b * o.x + a * o.y + ty - o.Y) ** 2 < tol && vuelta(an - o.a) < .6) dentro.push(o);
      if (dentro.length > mejor.length) mejor = dentro;
    }
    const lugares = l => new Set(l.map(o => `${o.x * 25 | 0},${o.y * 25 | 0}`)).size;
    if (mejor.length < 7 || lugares(mejor) < 6) return null;
    const hh = ref.h / ref.w / 2, esquinas = [[-.5, -hh], [.5, -hh], [.5, hh], [-.5, hh]], quads = [];
    const ajustar = (proy, tol) => {
      let l = mejor, f = null;
      for (let v = 0; v < 4; v++) {
        const filas = l.flatMap(o => proy
          ? [[o.x, o.y, 1, 0, 0, 0, -o.x * o.X, -o.y * o.X, o.X], [0, 0, 0, o.x, o.y, 1, -o.x * o.Y, -o.y * o.Y, o.Y]]
          : [[o.x, o.y, 1, 0, 0, 0, o.X], [0, 0, 0, o.x, o.y, 1, o.Y]]);
        const c = resolver(filas, proy ? 8 : 6); if (!c) return;
        f = (x, y) => { const z = proy ? c[6] * x + c[7] * y + 1 : 1; return [(c[0] * x + c[1] * y + c[2]) / z, (c[3] * x + c[4] * y + c[5]) / z]; };
        l = pares.filter(o => { const p = f(o.x, o.y); return Math.hypot(p[0] - o.X, p[1] - o.Y) < tol; });
        if (l.length < (proy ? 12 : 6)) return;
      }
      const q = esquinas.map(e => f(...e).map(v => v * cuadro.w)), giros = q.map((p, i) => { const b = q[(i + 1) % 4], c = q[(i + 2) % 4]; return (b[0] - p[0]) * (c[1] - b[1]) - (b[1] - p[1]) * (c[0] - b[0]); });
      if (giros.every(g => g > 0) && Math.abs(Math.log(aspecto(q) * ref.h / ref.w)) < .4) quads.push({ q, n: l.length });
    };
    ajustar(false, .02); ajustar(false, .01); ajustar(true, .01); ajustar(true, .006);
    return quads.length ? { quads, n: mejor.length } : null;
  }
  const NIVELES_REF = [[1, 260], [.78, 220], [.6, 180], [.46, 140], [.36, 90]], NIVELES_CUADRO = [[1, 650], [.7, 250]];

  /* ---------- Número ---------- */
  // Busca un círculo alrededor de (cx,cy): el que tenga el borde más parejo en todo el contorno.
  const ANG = Array.from({ length: 36 }, (_, i) => [Math.cos(i * Math.PI / 18), Math.sin(i * Math.PI / 18)]);
  function buscarCirculo(img, cx, cy, corr, r0, r1) {
    const { d, w, h } = suavizar(img, 2), en = (x, y) => d[(y + .5 | 0) * w + (x + .5 | 0)];
    const nota = (x, y, r, salto = 1) => {
      if (x - r < 4 || y - r < 4 || x + r > w - 5 || y + r > h - 5) return 0;
      let s = 0, mas = 0, men = 0;
      for (let i = 0; i < 36; i += salto) { const [c, e] = ANG[i]; const g = en(x + c * (r - 2.5), y + e * (r - 2.5)) - en(x + c * (r + 2.5), y + e * (r + 2.5)); s += Math.max(-60, Math.min(60, g)); if (g > 5) mas++; else if (g < -5) men++; }
      return Math.abs(s) / 36 * salto * (Math.max(mas, men) / 36 * salto) ** 2;
    };
    let mejor = { n: 0 };
    const ver = (x, y, r, t) => { const n = nota(x, y, r, t); if (n > mejor.n) mejor = { n, x, y, r }; };
    for (let r = r0; r <= r1; r += 2) for (let y = cy - corr; y <= cy + corr; y += 3) for (let x = cx - corr; x <= cx + corr; x += 3) ver(x, y, r, 3);
    if (!mejor.n) return null;
    const b = { ...mejor }; mejor.n = 0;
    for (let r = b.r - 2; r <= b.r + 2; r++) for (let y = b.y - 2; y <= b.y + 2; y++) for (let x = b.x - 2; x <= b.x + 2; x++) ver(x, y, r);
    return mejor.n > 7 ? mejor : null;
  }

  // Al registrar: si la zona marcada está dentro de un círculo, devuelve la zona de todo el círculo.
  function circuloDeZona(img, q, zona, asp) {
    const largo = 640, W = Math.round(asp < 1 ? largo * asp : largo), H = Math.round(asp < 1 ? largo : largo / asp), g = enderezar(img, q, W, H);
    const w = zona.w * W, h = zona.h * H, cx = (zona.x + zona.w / 2) * W, cy = (zona.y + zona.h / 2) * H, m = Math.max(w, h) / 2;
    const c = buscarCirculo(g, cx, cy, Math.min(24, m * .8), Math.max(12, m * .85), Math.min(W, H) * .32);
    return c && { x: (c.x - c.r) / W, y: (c.y - c.r) / H, w: 2 * c.r / W, h: 2 * c.r / H };
  }

  // Une los cortes de las letras tipo esténcil: engorda k píxeles y vuelve a adelgazar.
  function cerrar(m, w, h, k) {
    const pasar = (e, val) => { // máximo (val 1) o mínimo (val 0) en ventana de 2k+1, por ejes
      const t = new Uint8Array(e.length).fill(1 - val), o = new Uint8Array(e.length).fill(1 - val);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (e[y * w + x] === val) for (let u = Math.max(0, x - k); u <= Math.min(w - 1, x + k); u++) t[y * w + u] = val;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (t[y * w + x] === val) for (let v = Math.max(0, y - k); v <= Math.min(h - 1, y + k); v++) o[v * w + x] = val;
      return o;
    };
    return pasar(pasar(m, 1), 0);
  }

  // Aísla el número: ubica su caja y, a pedido, da una imagen limpia (tinta negra, fondo blanco). null si no hay número.
  function aislar(img, q, zona, asp) {
    let W, H, g, dentro, lejos, alto, mx = 0, my = 0;
    if (zona.circulo) {
      W = H = 280;
      const M = .4, px = zona.w * M, py = zona.h * M, R = W / 2 / (1 + 2 * M);
      g = enderezar(img, q, W, H, { x: zona.x - px, y: zona.y - py, w: zona.w + 2 * px, h: zona.h + 2 * py });
      const c = buscarCirculo(g, W / 2, H / 2, 24, R * .86, R * 1.14) ?? { x: W / 2, y: H / 2, r: R * .94 }, rr = (c.r * .96) ** 2;
      lejos = i => Math.hypot(i % W - c.x, (i / W | 0) - c.y) / c.r;
      dentro = i => (i % W - c.x) ** 2 + ((i / W | 0) - c.y) ** 2 < rr;
      alto = c.r;
    } else {
      const M = .22, px = Math.min(zona.w, zona.h / asp) * M, py = px * asp; // mismo margen físico en ambos ejes
      const z = { x: zona.x - px, y: zona.y - py, w: zona.w + 2 * px, h: zona.h + 2 * py };
      H = 130; W = Math.max(30, Math.min(700, Math.round(H * z.w * asp / z.h)));
      g = enderezar(img, q, W, H, z);
      dentro = () => true; mx = px / z.w * W; my = py / z.h * H; alto = H - 2 * my;
    }
    const usados = [];
    for (let i = 0; i < g.d.length; i++) if (dentro(i)) usados.push(g.d[i]);
    const t = otsu(usados);
    let osc = 0, so = 0, sc = 0;
    for (const v of usados) if (v <= t) { osc++; so += v; } else sc += v;
    const cl = usados.length - osc;
    if (!osc || !cl || sc / cl - so / osc < 9) return null; // sin contraste
    const claro = osc > cl; // número claro sobre fondo oscuro
    const { et, lista } = componentes(g.d.map((v, i) => dentro(i) && (v <= t) !== claro ? 1 : 0), W, H);
    let quedan = [], marco = !!zona.circulo;
    const vecinos = [];
    if (zona.circulo) {
      const fondo = new Float32Array(lista.length + 1).fill(9); // qué tan adentro llega cada trazo
      for (let i = 0; i < et.length; i++) if (et[i]) fondo[et[i]] = Math.min(fondo[et[i]], lejos(i));
      for (const c of lista) {
        if (c.n < 25 || Math.max(c.x1 - c.x0, c.y1 - c.y0) + 1 < alto * .1) continue;
        if (fondo[c.id] < .8) quedan.push(c); // lo que solo vive junto al borde es resto del círculo
      }
    } else for (const c of lista) {
      const cw = c.x1 - c.x0 + 1, ch = c.y1 - c.y0 + 1, cx = (c.x0 + c.x1) / 2, cy = (c.y0 + c.y1) / 2;
      const lados = (c.x0 === 0) + (c.x1 === W - 1) + (c.y0 === 0) + (c.y1 === H - 1);
      if (lados > 1) { marco ||= c.n > 25; continue; }               // arco de un círculo o recuadro
      if (ch < alto * .12 || c.n < 25) continue;                     // ruido y puntos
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
    const y0 = Math.min(...quedan.map(c => c.y0)), y1 = Math.max(...quedan.map(c => c.y1)), hn = y1 - y0 + 1;
    const x0 = Math.min(...quedan.map(c => c.x0)), x1 = Math.max(...quedan.map(c => c.x1));
    if (hn < 14) return null;
    const limpiar = () => {
    const ids = new Set(quedan.map(c => c.id)), P = 30, w = x1 - x0 + 1 + 2 * P, h = hn + 2 * P;
    let m = new Uint8Array(w * h);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (ids.has(et[y * W + x])) m[(y - y0 + P) * w + x - x0 + P] = 1;
    m = cerrar(m, w, h, Math.max(1, Math.round(hn * .03)));
    // Cuenta dígitos: trazos que se solapan en horizontal son del mismo dígito.
    const grupos = [];
    for (const c of componentes(m, w, h).lista.sort((a, b) => a.x0 - b.x0)) {
      const u = grupos.at(-1);
      if (u && (u.x1 - c.x0 > Math.min(u.x1 - u.x0, c.x1 - c.x0) * .3 || Math.max(u.x1, c.x1) - u.x0 < hn * .75)) { u.x1 = Math.max(u.x1, c.x1); u.y0 = Math.min(u.y0, c.y0); u.y1 = Math.max(u.y1, c.y1); }
      else grupos.push({ ...c });
    }
    const out = new ImageData(w, h);
    out.data.fill(255);
    for (let i = 0; i < m.length; i++) if (m[i]) out.data[i * 4] = out.data[i * 4 + 1] = out.data[i * 4 + 2] = 0;
    return { imagen: out, piezas: grupos.filter(c => c.y1 - c.y0 > hn * .5).length };
    };
    return { claro, marco, g, W, H, caja: [x0, y0, x1 + 1, y1 + 1], usable: zona.circulo ? i => lejos(i) < .88 : dentro, limpiar };
  }

  /* ---------- Lector de dígitos ---------- */
  const capas = RED_DIGITOS.map(({ f, c, k, w, b }) => ({ f, c, b, w: Float32Array.from(Int8Array.from(atob(w), x => x.charCodeAt(0)), v => v * k) }));
  function clasificar(x) {
    for (const [n, { f, c, b, w }] of capas.entries()) {
      const y = Float32Array.from(b);
      for (let i = 0; i < f; i++) { const v = x[i]; if (v) for (let j = 0, p = i * c; j < c; j++) y[j] += v * w[p + j]; }
      if (n < capas.length - 1) for (let j = 0; j < c; j++) if (y[j] < 0) y[j] = 0;
      x = y;
    }
    const m = Math.max(...x), e = x.map(v => Math.exp(v - m)), t = e.reduce((a, v) => a + v, 0);
    return e.map(v => v / t);
  }
  // Lee el número aislado. Prueba distintos cortes entre dígitos y se queda con el más seguro.
  function leerNumero({ g, W, H, caja: [x0, y0, x1, y1], claro, usable }) {
    const d = suavizar({ d: g.d, w: W, h: H }).d, v = [], N = new Float32Array(W * H), h = y1 - y0, w = x1 - x0;
    for (let i = 0; i < d.length; i += 3) if (usable(i)) v.push(claro ? 255 - d[i] : d[i]);
    v.sort((a, b) => a - b);
    const lo = v[v.length * .015 | 0], hi = v[v.length * .8 | 0], k = 1 / Math.max(1, hi - lo);
    for (let i = 0; i < N.length; i++) N[i] = Math.max(0, Math.min(1.2, (hi - (claro ? 255 - d[i] : d[i])) * k));
    if (w < h * .15 || w > h * 4.2) return { texto: "", conf: 0, nitidez: 0 };
    // Nitidez: qué tan brusco es el paso de papel a tinta.
    const saltos = [];
    for (let y = y0; y < y1; y += 2) for (let x = Math.max(2, x0 - 4), i = y * W + x; x < Math.min(W - 3, x1 + 4); x++, i++) saltos.push(Math.abs(N[i + 2] - N[i - 2]));
    saltos.sort((a, b) => b - a);
    const nitidez = saltos[saltos.length * .04 | 0] ?? 0;
    // Cortes posibles: valles de tinta por columna.
    const col = new Float32Array(w + 1);
    for (let x = 0; x <= w; x++) for (let y = y0; y < y1; y++) col[x] += N[y * W + Math.min(W - 1, x0 + x)];
    let cortes = [];
    for (let x = Math.round(h * .16); x < w - h * .16; x++) {
      let min = true;
      for (let u = -4; u <= 4 && min; u++) if (col[x + u] < col[x] || (u < 0 && col[x + u] === col[x])) min = false;
      if (min) cortes.push(x);
    }
    for (const n of [2, 3]) if (w > h * .4 * n) for (let i = 1; i < n; i++) { const c = Math.round(w * i / n); if (!cortes.some(x => Math.abs(x - c) < h * .08)) cortes.push(c); }
    cortes = [0, ...cortes.sort((a, b) => a - b), w];
    const memo = new Map(), parche = (a, b) => {
      const c = a * 1000 + b; if (memo.has(c)) return memo.get(c);
      const X = new Float32Array(385), an = b - a;
      for (let j = 0; j < 72; j++) { const y = Math.min(H - 1, y0 + (j + .5) / 72 * h | 0) * W, f = (j / 3 | 0) * 16; for (let i = 0; i < 48; i++) X[f + (i / 3 | 0)] += N[y + Math.min(W - 1, x0 + a + (i + .5) / 48 * an | 0)] / 9; }
      X[384] = an / h;
      const q = clasificar(X); let m = 0; for (let i = 1; i < 10; i++) if (q[i] > q[m]) m = i;
      memo.set(c, { n: m, p: q[m] }); return memo.get(c);
    };
    let mejor = { texto: "", conf: 0 }, otro = 0;
    const andar = (i, texto, conf) => {
      if (conf < .2 || texto.length > 4) return;
      if (i === cortes.length - 1) {
        if (texto === mejor.texto) mejor.conf = Math.max(conf, mejor.conf);
        else if (conf > mejor.conf) { otro = mejor.conf; mejor = { texto, conf }; } else otro = Math.max(otro, conf);
        return;
      }
      for (let j = i + 1; j < cortes.length; j++) {
        const an = cortes[j] - cortes[i];
        if (an < h * .16) continue; if (an > h * 1.15) break;
        const q = parche(cortes[i], cortes[j]); andar(j, texto + q.n, conf * q.p);
      }
    };
    andar(0, "", 1);
    return { texto: mejor.texto, conf: mejor.conf * (1 - otro * .5), nitidez };
  }

  const giro = ([a, b]) => (Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) / (Math.PI / 2)) + 4) % 4; // cuartos de vuelta
  const punto = (q, u, v) => mapa(q)(u, v);

  return { giro, punto, aGris, enderezar, buscarFiguras, aspecto, girar, firma, reconocer, seguir, aislar, leerNumero, circuloDeZona, guardarRasgos, leerRasgos, rasgosMuestra: img => rasgos(img, NIVELES_REF) };
})();
