// Álbum de figuras: reconoce el formato del reverso, lee el código y lleva el inventario local.
const CDN = "https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js";
const PUNTOS = 2;             // lecturas iguales seguidas para aceptar (las dudosas valen la mitad)
const SEGURO = 0.9, DUDOSO = 0.6; // confianza del lector de dígitos (0 a 1)
const CONFIANZA_MIN = 60;     // confianza mínima del OCR (0 a 100)
const PARECIDO_MIN = 0.55;    // parecido mínimo del diseño para reconocer un formato (0 a 1)
const RETIRO_MS = 900;        // tiempo sin figura a la vista antes de poder contar otra igual
const CLAVE = "album-figuras";

const $ = id => document.getElementById(id);
const crear = (tag, props = {}, ...hijos) => { const e = Object.assign(document.createElement(tag), props); e.append(...hijos); return e; };
const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// Mensajes con estado: "falta" (amarillo), "error" (rojo) u "ok" (verde).
function poner(el, texto, tipo) {
  if (el.textContent !== texto) el.textContent = texto;
  if (el.dataset.t !== tipo) { el.dataset.t = tipo; el.classList.remove("falta", "error", "ok"); if (tipo) el.classList.add(tipo); }
}
let relojAviso;
function avisar(texto, tipo = "error") {
  const a = $("aviso"); (document.querySelector("dialog[open]") ?? document.body).append(a);
  poner(a, texto, tipo); a.hidden = false;
  clearTimeout(relojAviso); relojAviso = setTimeout(() => a.hidden = true, 4500);
}
/* ---------- Ventanas ----------
   Toda ventana lleva botón de cerrar y deja quieta la pantalla de atrás. */
for (const d of document.querySelectorAll("dialog")) {
  d.autofocus = true; d.tabIndex = -1;
  const x = crear("button", { type: "button", className: "redondo cerrar", textContent: "✕", ariaLabel: "Cerrar" });
  x.onclick = () => d.close(); d.prepend(x);
  d.addEventListener("close", () => document.documentElement.classList.toggle("modal", !!document.querySelector("dialog[open]")));
}
const abrirVentana = HTMLDialogElement.prototype.showModal;
HTMLDialogElement.prototype.showModal = function () { abrirVentana.call(this); document.documentElement.classList.add("modal"); this.scrollTop = 0; };
document.addEventListener("touchmove", e => {
  if (!document.documentElement.classList.contains("modal")) return;
  for (let n = e.target; n && n !== document.body; n = n.parentElement) { if (n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY)) return; if (n.matches?.("input,textarea,dialog")) break; }
  if (e.cancelable) e.preventDefault();
}, { passive: false });
function confirmar(texto, si = "Aceptar") {
  $("yTexto").textContent = texto; $("ySi").textContent = si; $("dConfirma").showModal();
  return new Promise(ok => {
    const d = $("dConfirma"); let v = false;
    $("ySi").onclick = () => { v = true; d.close(); }; $("yNo").onclick = () => d.close();
    d.addEventListener("close", () => ok(v), { once: true });
  });
}

/* ---------- Pestañas con indicador que se desliza ---------- */
function acomodar(g) {
  const b = g.querySelector("[aria-pressed=true]"); if (!b || !b.offsetWidth) return;
  g.style.setProperty("--x", b.offsetLeft + "px"); g.style.setProperty("--w", b.offsetWidth + "px");
  if (!g.classList.contains("lista")) requestAnimationFrame(() => requestAnimationFrame(() => g.classList.add("lista"))); // la primera vez, sin animar
}
for (const g of document.querySelectorAll(".formas")) {
  g.prepend(crear("span", { className: "desliza" }));
  new MutationObserver(() => acomodar(g)).observe(g, { subtree: true, attributes: true, attributeFilter: ["aria-pressed"] });
  new ResizeObserver(() => acomodar(g)).observe(g);
}
// Hace entrar un contenido desde el lado hacia el que se avanza.
function entrar(el, hacia) { el.classList.remove("desde-der", "desde-izq"); void el.offsetWidth; if (hacia) el.classList.add(hacia > 0 ? "desde-der" : "desde-izq"); }
const globo = (id, n) => { const g = $(id), antes = g.textContent; g.hidden = !n; g.textContent = n > 99 ? "99+" : n; if (n && g.textContent !== antes) { g.classList.remove("salta"); void g.offsetWidth; g.classList.add("salta"); } };

const chip = (c, t) => { const e = document.querySelector(`#chips [data-c=${c}]`); if (e.className !== t) e.className = t; };
const chips = (f, m, n) => { chip("figura", f); chip("formato", m); chip("numero", n); };

/* ---------- Datos ---------- */
let bd = { version: 1, albumes: [], activo: null, modo: "agregar" };
try { bd = JSON.parse(localStorage.getItem(CLAVE)) ?? bd; } catch { /* primera vez */ }
function guardar() {
  try { localStorage.setItem(CLAVE, JSON.stringify(bd)); return true; }
  catch { avisar("No se pudo guardar: el almacenamiento está lleno o bloqueado. Exporta una copia desde Perfil."); return false; }
}
const album = () => bd.albumes.find(a => a.id === bd.activo);
const marcar = (que, n = 1) => { const m = bd.marcas ??= {}; if (!m[que]) { m[que] = n; guardar(); } }; // hechos que cuentan para los logros
/* Stickers del álbum: los numerados (1…total) y los especiales con código aparte (E1, E2…). */
const aparte = a => (a.tipos ?? []).filter(t => t.modo === "aparte");
const esperados = a => [...Array.from({ length: a.total ?? 0 }, (_, i) => String(i + 1)), ...aparte(a).flatMap(t => Array.from({ length: t.cantidad }, (_, i) => t.prefijo + (i + 1)))];
const tipoDe = (a, c) => (a.tipos ?? []).find(t => t.modo === "aparte" ? c.startsWith(t.prefijo) && /^\d+$/.test(c.slice(t.prefijo.length)) : t.numeros.includes(c));
const cantidad = c => album()?.inventario[c] ?? 0;
function sumar(codigo, n) {
  const inv = album().inventario, v = Math.max(0, (inv[codigo] ?? 0) + n);
  if (v) inv[codigo] = v; else delete inv[codigo];
  guardar(); pintarInventario();
}
const forma = asp => asp > .9 && asp < 1.11 ? "c" : asp < 1 ? "v" : "h";
const orientacion = asp => ({ v: "Vertical", h: "Horizontal", c: "Cuadrada" })[forma(asp)];
const sirve = f => !!(f.muestra || f.plantilla); // los guardados con versiones viejas no tienen lo necesario

// Formatos incluidos: se agregan una vez al álbum cuyo nombre coincide.
const plantillaDe = nombre => PLANTILLAS.find(p => p.coincide.test(nombre));
function incluirPlantilla(a, forzar) {
  const p = plantillaDe(a.nombre);
  if (!p || (a.plantilla === p.id && !forzar)) return false;
  a.plantilla = p.id;
  for (const { rasgos, ...f } of p.formatos) if (!a.formatos.some(x => x.id === f.id)) a.formatos.push({ ...f, plantilla: p.id });
  return true;
}
if (bd.albumes.map(a => incluirPlantilla(a)).some(Boolean)) guardar();
if (bd.solicitudes && !bd.validacion) for (const s of bd.solicitudes) if (s.estado === "aceptada") s.estado = "hecha"; // antes se aplicaban al aceptar
bd.validacion = true;

// Código leído → código válido del álbum, o "".
function normalizar(texto, tipo) {
  const t = texto.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (tipo === "alfa") {
    if (t.length > 8 || !/\d/.test(t)) return "";
    const c = t.replace(/^([A-Z]*)0+(?=\d)/, "$1"), a = album();
    return !a?.total || a.formatos.some(f => f.tipo === "alfa") || esperados(a).includes(c) ? c : "";
  }
  if (!/^\d{1,4}$/.test(t)) return "";
  const n = +t, total = album()?.total;
  return n >= 1 && (!total || n <= total) ? String(n) : "";
}

/* ---------- OCR ---------- */
let worker, tipoOCR;
const lienzoOCR = document.createElement("canvas");
let cargaOCR;
function prepararOCR() {
  return cargaOCR ??= (async () => {
    if (!window.Tesseract) await new Promise((ok, mal) => {
      const s = crear("script", { src: CDN, onload: ok });
      s.onerror = () => { s.remove(); mal(new Error("No se pudo descargar el lector. Revisa tu conexión e inténtalo de nuevo.")); };
      document.head.append(s);
    });
    worker = await Tesseract.createWorker("eng", 1);
  })().catch(e => { cargaOCR = null; throw e; });
}
let fueraDeRango = "";
// Lector rápido de dígitos. Devuelve el código y cuánto vale la lectura.
function leerRapido(a) {
  const l = Vision.leerNumero(a);
  if (l.conf < DUDOSO) return { ...l, codigo: "", puntos: 0 };
  const codigo = normalizar(l.texto, "num");
  if (!codigo) fueraDeRango = String(+l.texto);
  return { ...l, codigo, puntos: l.conf >= SEGURO ? 1 : .5 };
}
// Lector general (Tesseract): para letras y tipografías raras.
async function leerCodigo(a, tipo) {
  const { imagen, piezas } = a.limpiar();
  if (tipoOCR !== tipo) {
    await worker.setParameters({
      tessedit_pageseg_mode: "7",
      tessedit_char_whitelist: "0123456789" + (tipo === "alfa" ? "ABCDEFGHIJKLMNOPQRSTUVWXYZ" : "")
    });
    tipoOCR = tipo;
  }
  lienzoOCR.width = imagen.width; lienzoOCR.height = imagen.height;
  lienzoOCR.getContext("2d").putImageData(imagen, 0, 0);
  const { data } = await worker.recognize(lienzoOCR, {}, { text: true });
  if (data.confidence < CONFIANZA_MIN) return "";
  // Si hay más trazos que caracteres, el OCR se saltó alguno (999 → 99).
  if (data.text.replace(/\s/g, "").length < piezas) return "";
  const codigo = normalizar(data.text, tipo), n = data.text.replace(/\D/g, "");
  if (!codigo && tipo === "num" && n) fueraDeRango = String(+n);
  return codigo;
}

/* ---------- Imagen ---------- */
// De una fuente (video o imagen) saca color reducido, gris medio y gris completo.
const lc = [0, 1, 2, 3].map(() => document.createElement("canvas").getContext("2d", { willReadFrequently: true }));
// Copiar la imagen completa es lo más lento en un teléfono: se toma una versión de 640 px y,
// del original, solo el trozo del número.
function muestrear(fuente, sx, sy, sw, sh) {
  const tomar = (ctx, de, x, y, w, h, W, H) => { ctx.canvas.width = W; ctx.canvas.height = H; ctx.drawImage(de, x, y, w, h, 0, 0, W, H); return ctx.getImageData(0, 0, W, H); };
  const k = lado => Math.min(1, lado / Math.max(sw, sh)), kP = k(1600), kM = k(640);
  const media = Vision.aGris(tomar(lc[1], fuente, sx, sy, sw, sh, Math.round(sw * kM), Math.round(sh * kM)));
  let chica, plena;
  return {
    media, w: sw, h: sh, kP,
    get chica() { const { w, h } = media, k = Math.min(1, 240 / Math.max(w, h)); return chica ??= tomar(lc[0], lc[1].canvas, 0, 0, w, h, Math.round(w * k), Math.round(h * k)); },
    get varias() { return tomar(lc[0], lc[1].canvas, 0, 0, media.w, media.h, Math.round(media.w * .7), Math.round(media.h * .7)); },
    get plena() { return plena ??= Vision.aGris(tomar(lc[2], fuente, sx, sy, sw, sh, Math.round(sw * kP), Math.round(sh * kP))); },
    trozo(q, z) {
      const m = Math.max(z.w, z.h) * .6, ps = [[z.x - m, z.y - m], [z.x + z.w + m, z.y - m], [z.x + z.w + m, z.y + z.h + m], [z.x - m, z.y + z.h + m]].map(([u, v]) => Vision.punto(q, u, v));
      const lim = (v, t) => Math.max(0, Math.min(t, Math.round(v))), xs = ps.map(p => p[0]), ys = ps.map(p => p[1]), W = Math.round(sw * kP), H = Math.round(sh * kP);
      const x = lim(Math.min(...xs), W - 8), y = lim(Math.min(...ys), H - 8), w = Math.max(8, lim(Math.max(...xs), W) - x), h = Math.max(8, lim(Math.max(...ys), H) - y);
      return { img: Vision.aGris(tomar(lc[3], fuente, sx + x / kP, sy + y / kP, w / kP, h / kP, w, h)), q: q.map(p => [p[0] - x, p[1] - y]) };
    }
  };
}
const escalar = (q, k) => q.map(p => [p[0] * k, p[1] * k]);
function detectar(m) {
  return Vision.buscarFiguras(m.chica).map(q => escalar(q, m.w / m.chica.width));
}
const zonaMovida = r => ({ ...r.formato.zona, x: r.formato.zona.x + r.dx, y: r.formato.zona.y + r.dy });

// Rasgos de cada formato, calculados desde su imagen de muestra.
const rasgosDe = new Map();
async function prepararFormatos() {
  for (const p of PLANTILLAS) for (const f of p.formatos) if (!rasgosDe.has(f.id)) rasgosDe.set(f.id, Vision.leerRasgos(f.rasgos));
  for (const f of bd.albumes.flatMap(a => a.formatos)) {
    if (!f.muestra || rasgosDe.has(f.id)) continue;
    try {
      const im = new Image(); im.src = f.muestra; await im.decode();
      const c = document.createElement("canvas"); c.width = im.width; c.height = im.height;
      const x = c.getContext("2d"); x.drawImage(im, 0, 0);
      rasgosDe.set(f.id, Vision.rasgosMuestra(Vision.aGris(x.getImageData(0, 0, c.width, c.height))));
    } catch (e) { console.error("No se pudo preparar el formato", f.nombre, e); }
  }
}

/* ---------- Cámara ---------- */
const video = $("video"), capa = $("capa");
let flujo, audio, activo = false, enBucle = false, luz = false, formaGuia = "v", capturando = false, dudaDesde = 0, sinNumeroDesde = 0, lugar = null, ultimaMuestra = null;
let candidato = "", iguales = 0, contado = "", vistoEn = 0, ultimoFormato = "";

async function abrirCamara(camara) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Este navegador no permite usar la cámara. Abre la página con HTTPS en Chrome o Safari.");
  const pedir = cual => navigator.mediaDevices.getUserMedia({ audio: false, video: { ...cual, width: { ideal: 1920 }, height: { ideal: 1080 } } });
  const trasera = { facingMode: { ideal: "environment" } }, id = camara ?? bd.camara;
  try { flujo = await pedir(id ? { deviceId: { exact: id } } : trasera); }
  catch (e) { if (!id || e.name === "NotAllowedError") throw e; delete bd.camara; flujo = await pedir(trasera); }
  video.srcObject = flujo;
  await video.play();
  const pista = flujo.getVideoTracks()[0], cap = pista.getCapabilities?.() ?? {};
  if (cap.focusMode?.includes("continuous")) pista.applyConstraints({ advanced: [{ focusMode: "continuous" }] }).catch(() => {});
  luz = false; $("btnLuz").setAttribute("aria-pressed", "false");
  prepararZoom(pista);
}
// Muchos teléfonos no enfocan de muy cerca: con zoom se lee desde más lejos y nítido.
function prepararZoom(pista, intento = 0) {
  if (pista.readyState !== "live") return;
  const z = pista.getCapabilities?.().zoom;
  if (!z || z.max < 1.5) { if (intento < 3) setTimeout(() => prepararZoom(pista, intento + 1), 400); $("zooms").hidden = true; return; }
  $("zooms").hidden = false;
  $("zooms").replaceChildren(...[1, 1.5, 2, 3].filter(n => n >= z.min && n <= z.max).map(n => crear("button", { textContent: n + "×", onclick: () => ponerZoom(n) })));
  ponerZoom(Math.min(bd.zoom ?? 1.5, z.max));
}
async function ponerZoom(n) {
  try { await flujo.getVideoTracks()[0].applyConstraints({ advanced: [luz ? { zoom: n, torch: true } : { zoom: n }] }); }
  catch { return avisar("No se pudo cambiar el zoom."); }
  if (bd.zoom !== n) { bd.zoom = n; guardar(); }
  for (const b of $("zooms").children) b.setAttribute("aria-pressed", parseFloat(b.textContent) === n);
}
function cerrarCamara() { flujo?.getTracks().forEach(t => t.stop()); flujo = null; }

// Parte del video que se ve en pantalla (object-fit: cover).
function visible() {
  const W = video.clientWidth, H = video.clientHeight, k = Math.max(W / video.videoWidth, H / video.videoHeight);
  const w = W / k, h = H / k;
  return { x: (video.videoWidth - w) / 2, y: (video.videoHeight - h) / 2, w, h };
}
function marcoGuia(w, h) {
  const f = (album()?.formatos ?? []).find(f => forma(f.aspecto) === formaGuia);
  const asp = f?.aspecto ?? { v: .74, h: 1.35, c: 1 }[formaGuia];
  const alto = Math.min(h * .72, w * .88 / asp), ancho = alto * asp, x = (w - ancho) / 2, y = (h - alto) / 2;
  return [[x, y], [x + ancho, y], [x + ancho, y + alto], [x, y + alto]];
}
const COLOR = { ok: "#4ade80", falta: "#facc15", error: "#fb8585" };
function dibujar(m, guia, q, zona, color) {
  const k = 700 / Math.max(m.w, m.h), c = capa.getContext("2d");
  capa.width = m.w * k; capa.height = m.h * k;
  const trazo = (p, col, guiones = [], g = 5) => {
    c.beginPath(); p.forEach(([x, y], i) => c[i ? "lineTo" : "moveTo"](x * k, y * k)); c.closePath();
    c.setLineDash(guiones); c.lineJoin = "round"; c.lineWidth = g; c.strokeStyle = col; c.stroke();
  };
  if (!q) return trazo(guia, color, [16, 11]);
  trazo(q, color);
  if (zona) {
    const l = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], pt = (u, v) => l(l(q[0], q[1], u), l(q[3], q[2], u), v);
    const { x, y, w, h } = zona, n = 28;
    trazo(zona.circulo ? Array.from({ length: n }, (_, i) => pt(x + w / 2 * (1 + Math.cos(i / n * 6.2832)), y + h / 2 * (1 + Math.sin(i / n * 6.2832))))
      : [pt(x, y), pt(x + w, y), pt(x + w, y + h), pt(x, y + h)], color, [], 4);
  }
}
const decir = (t, tipo = "falta") => poner($("estado"), t, tipo);

async function leerCuadro() {
  if (varias && !capturando) return leerVarias();
  const v = visible(), m = muestrear(video, v.x, v.y, v.w, v.h);
  const guia = marcoGuia(m.w, m.h), forzado = $("selFormato").value;
  let figuras; // buscar bordes cuesta: solo si hace falta
  const bordes = () => figuras ??= detectar(m);
  ultimaMuestra = { m, guia };
  if (capturando) {
    const figura = bordes()[0];
    const bien = figura && forma(Vision.aspecto(figura)) === formaGuia;
    dibujar(m, guia, figura, null, bien ? COLOR.ok : COLOR.falta);
    chip("figura", bien ? "ok" : "falta");
    if (bien) decir(`Forma ${orientacion(Vision.aspecto(figura)).toLowerCase()} detectada. Ya puedes capturar`, "ok");
    else if (figura) decir(`La figura se ve ${orientacion(Vision.aspecto(figura)).toLowerCase()}. Elige esa forma arriba`);
    else decir("Falta encuadrar: alinea la figura con el marco amarillo");
    return;
  }
  const todos = (album()?.formatos ?? []).filter(sirve), formatos = todos.filter(f => !forzado || f.id === forzado);
  const kM = m.media.w / m.w, ahora = Date.now();
  let r = lugar && ahora - lugar.t < 700 && formatos.some(f => f.id === lugar.formato.id) ? Vision.seguir(m.media, lugar) : null;
  let intento = r;
  if (!r && formatos.length) {
    intento = Vision.reconocer(m.media, () => [...bordes(), guia].map(q => escalar(q, kM)), formatos.map(f => ({ ...f, rasgos: rasgosDe.get(f.id) })).sort((a, b) => (b.id === ultimoFormato) - (a.id === ultimoFormato)), forzado ? .35 : PARECIDO_MIN);
    r = intento?.aceptado ? intento : null;
  }
  lugar = r && { q: r.q, formato: r.formato, t: ahora };
  if (!r) {
    const figura = bordes()[0];
    // Un cuadro movido no es un error: se avisa en rojo solo si la duda se mantiene.
    if (!figura) dudaDesde = 0; else dudaDesde ||= ahora;
    const ajena = figura && ahora - dudaDesde > 900;
    $("btnRegistrar").hidden = !ajena && formatos.length > 0;
    dibujar(m, guia, figura, null, ajena ? COLOR.error : COLOR.falta);
    chips(figura ? "ok" : "falta", ajena ? "error" : "falta", "falta");
    if (!formatos.length) decir("Falta guardar un formato. Encuadra un reverso y toca Guardar este formato");
    else if (ajena) decir(`Formato no guardado (figura ${orientacion(Vision.aspecto(figura)).toLowerCase()})${intento && intento.s > .3 ? `. Se parece ${Math.round(intento.s * 100)} % a "${intento.formato.nombre}"` : ""}`, "error");
    else decir(figura ? "Figura encontrada. Falta reconocer el formato, mantén firme" : "Falta la figura: acércala hasta llenar el marco");
    if (ahora - vistoEn > RETIRO_MS) contado = "";
    candidato = ""; iguales = 0;
    return;
  }
  dudaDesde = 0; $("btnRegistrar").hidden = true;
  vistoEn = ahora; ultimoFormato = r.formato.id;
  if (forma(r.formato.aspecto) !== formaGuia) elegirForma(forma(r.formato.aspecto));
  const zona = zonaMovida(r), pintar = tipo => dibujar(m, guia, escalar(r.q, 1 / kM), zona, COLOR[tipo]);
  const giro = ["", ", girada", ", de cabeza", ", girada"][Vision.giro(r.q)], que = orientacion(r.formato.aspecto) + giro;
  fueraDeRango = "";
  const t = m.trozo(escalar(r.q, m.kP / kM), zona), a = Vision.aislar(t.img, t.q, zona, r.formato.aspecto);
  let codigo = "", puntos = 0, nitidez = 1;
  if (a && r.formato.tipo === "num") ({ codigo, puntos, nitidez } = leerRapido(a));
  if (codigo || fueraDeRango) sinNumeroDesde = 0; else sinNumeroDesde ||= ahora;
  const espera = sinNumeroDesde ? ahora - sinNumeroDesde : 0;
  // El lector general es lento: solo para letras, o si el rápido no puede con una imagen nítida.
  if (a && !codigo && !contado && worker && (r.formato.tipo === "alfa" || (espera > 1500 && nitidez > .5))) { fueraDeRango = ""; codigo = await leerCodigo(a, r.formato.tipo); puntos = .67; }
  if (!activo) return;
  if (!codigo) {
    iguales = 0;
    if (contado) return pintar("ok"); // ya se leyó; se espera a que la retiren
    pintar(fueraDeRango ? "error" : "falta"); chips("ok", "ok", fueraDeRango ? "error" : "falta");
    return fueraDeRango ? decir(`Se leyó ${fueraDeRango}, pero el álbum llega hasta ${album().total}`, "error") : decir(espera > 700 && nitidez < .5 ? "Número borroso. Aleja un poco el teléfono o cambia el zoom" : espera > 700 ? `${que}. No se ve bien el número: evita sombras o enciende el flash` : `${que}. Falta leer el número, mantén firme`);
  }
  iguales = codigo === candidato ? iguales + puntos : puntos;
  candidato = codigo;
  if (iguales >= PUNTOS && codigo !== contado) { contado = codigo; aceptar(codigo); marcar("camara"); }
  const listo = codigo === contado;
  pintar(listo ? "ok" : "falta"); chips("ok", "ok", listo ? "ok" : "falta");
  decir(listo ? `${que}. Número ${codigo} leído. Retírala y pon la siguiente` : `${que}. Leyendo ${codigo}, mantén firme`, listo ? "ok" : "falta");
}

// Historial por día, para las estadísticas.
function anotar(n, r, a = album()) {
  const h = a.historial ??= {}, d = new Date().toLocaleDateString("sv"), x = h[d] ??= { n: 0, r: 0 };
  x.n += n; x.r += r;
}

// Círculos de aviso en la barra y, si la app está instalada, en su icono.
function pintarGlobos() {
  const b = temporal().reduce((s, x) => s + (x.n ?? 1), 0), c = (bd.solicitudes ?? []).filter(porAtender).length, p = Object.keys(bd.logros ?? {}).filter(l => !(bd.logrosVistos ?? []).includes(l)).length;
  globo("gBib", b); globo("gCam", c); globo("gPer", p);
  const n = b + c + p; try { (n ? navigator.setAppBadge?.(n) : navigator.clearAppBadge?.())?.catch?.(() => {}); } catch { /* sin soporte */ }
}

/* ---------- Lista temporal ----------
   Lo escaneado espera aquí hasta que la persona lo agrega a la biblioteca o lo limpia. */
const contar = (n, r) => `${n} ${n === 1 ? "nueva" : "nuevas"}, ${r} ${r === 1 ? "repetida" : "repetidas"}`;
const temporal = () => album() ? album().temporal ??= [] : [];
const enLista = c => temporal().filter(x => x.c === c).reduce((s, x) => s + (x.n ?? 1), 0);
function aceptar(codigo, n = 1, callado = false) {
  const previas = cantidad(codigo) + enLista(codigo);
  temporal().unshift({ c: codigo, n, id: nuevoId() }); guardar();
  $("resultado").className = "glass tarjeta resultado " + (previas ? "repetida" : "nueva");
  $("codigo").textContent = codigo;
  $("veredicto").textContent = (previas ? "Repetida" : "Nueva") + (n > 1 ? ` ×${n}` : "");
  $("detalle").textContent = previas ? `Ya tenías ${previas}. En la lista` : "No la tenías. En la lista";
  if (callado) return;
  navigator.vibrate?.(previas ? [50, 60, 50] : 80);
  if (audio) (previas ? [420, 420] : [1100]).forEach((f, i) => {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * .14;
    o.frequency.value = f; g.gain.value = .12; o.connect(g).connect(audio.destination); o.start(t); o.stop(t + .09);
  });
  pintarTemporal();
}
function resumir(l) { // cuántas son nuevas, en el orden en que se leyeron
  const vistos = {}, nueva = {};
  let n = 0, total = 0;
  for (const x of [...l].reverse()) { const v = vistos[x.c] ?? cantidad(x.c); nueva[x.id] = v === 0; if (!v) n++; vistos[x.c] = v + (x.n ?? 1); total += x.n ?? 1; }
  return { nueva, n, total, r: total - n };
}
function pintarTemporal() {
  const l = temporal(), { nueva, n, total, r } = resumir(l);
  $("tarjetaPend").hidden = !total; $("pendTexto").textContent = `${total} por guardar`; pintarGlobos();
  $("tTotal").textContent = total; $("tResumen").textContent = l.length ? contar(n, r) : "Lo que escanees, escribas o dictes aparecerá aquí";
  $("tabla").hidden = $("tAcciones").hidden = !l.length;
  $("tFilas").replaceChildren(...l.map((x, i) => {
    const quitar = crear("button", { textContent: "✕", className: "redondo", ariaLabel: `Quitar ${x.c}` });
    quitar.onclick = () => { album().temporal = l.filter(y => y !== x); guardar(); pintarTemporal(); pintarKpis(); };
    return crear("tr", {}, crear("td", { textContent: l.length - i }), crear("td", {}, crear("b", { textContent: x.c }), x.n > 1 ? ` ×${x.n}` : ""),
      crear("td", { className: nueva[x.id] ? "t-ok" : "t-rep", textContent: nueva[x.id] ? "✓ Nueva" : "Repetida" }), crear("td", {}, quitar));
  }));
}
$("tAgregar").onclick = () => {
  const l = temporal(), inv = album().inventario, { n, r } = resumir(l);
  for (const x of l) inv[x.c] = (inv[x.c] ?? 0) + (x.n ?? 1);
  album().temporal = []; anotar(n, r);
  if (!guardar()) return;
  limpiarResultado(); pintar(); avisar(`Agregado a la biblioteca: ${contar(n, r)}`, "ok");
};
$("tLimpiar").onclick = async () => {
  if (!await confirmar(`¿Limpiar la lista de ${$("tTotal").textContent} figuras? No se agregarán a la biblioteca.`)) return;
  album().temporal = []; guardar(); limpiarResultado(); pintarTemporal();
};
function limpiarResultado() {
  $("resultado").className = "glass tarjeta resultado"; $("codigo").textContent = "—"; $("veredicto").textContent = "Sin lecturas";
  $("detalle").textContent = "El último número leído aparecerá aquí"; contado = candidato = ""; iguales = 0;
}

async function bucle() {
  if (enBucle) return;
  enBucle = true;
  try { while (activo) { if (video.videoWidth) await leerCuadro(); await new Promise(r => setTimeout(r, 15)); } }
  catch (e) { console.error(e); pausar("La lectura se detuvo. Toca Reanudar para continuar.", "error"); }
  finally { enBucle = false; }
}
function pausar(t = "En pausa. Toca Reanudar para seguir", tipo = "falta") { activo = false; video.pause(); $("btnPausa").textContent = "Reanudar"; decir(t, tipo); }
async function reanudar() {
  try { if (!flujo?.active) await abrirCamara(); else await video.play(); } catch (e) { return decir(mensajeError(e), "error"); }
  candidato = ""; iguales = 0; activo = true; $("btnPausa").textContent = "Pausar"; bucle();
}
const mensajeError = e => ({
  NotAllowedError: "No hay permiso para usar la cámara. Actívalo en los ajustes del navegador para este sitio.",
  NotFoundError: "No se encontró ninguna cámara.",
  NotReadableError: "Otra aplicación está usando la cámara. Ciérrala e inténtalo de nuevo."
})[e.name] ?? e.message ?? "No se pudo iniciar.";

$("btnIniciar").onclick = async () => {
  if (!album()) return editarAlbum(null);
  if (!album().formatos.some(sirve)) entrarCaptura();
  const b = $("btnIniciar"); b.disabled = true; $("error").textContent = "";
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    audio ??= AC ? new AC() : null; audio?.resume();
    navigator.storage?.persist?.();
    b.textContent = "Abriendo cámara…"; await abrirCamara();
    const soloNumeros = album().formatos.filter(sirve).every(f => f.tipo === "num");
    if (soloNumeros) setTimeout(() => prepararOCR().catch(console.error), 4000); // de respaldo, sin esperar
    else { b.textContent = "Cargando lector…"; await prepararOCR(); }
    $("inicio").hidden = true; $("barra").hidden = false; $("formas").hidden = varias && !capturando;
    await reanudar();
  } catch (e) { console.error(e); cerrarCamara(); $("error").textContent = mensajeError(e); decir("Falta activar la cámara"); }
  finally { b.disabled = false; b.textContent = "Activar cámara"; }
};
$("btnPausa").onclick = () => { if (!activo) return reanudar(); pausar(); cerrarCamara(); luz = false; $("btnLuz").setAttribute("aria-pressed", "false"); };
function elegirForma(f) { formaGuia = f; document.querySelectorAll("#formas button").forEach(b => b.setAttribute("aria-pressed", b.dataset.f === f)); }
document.querySelectorAll("#formas button").forEach(b => b.onclick = () => elegirForma(b.dataset.f));

// Modo captura: la cámara solo encuadra, para guardar un formato nuevo.
function entrarCaptura() { capturando = true; $("captura").hidden = $("btnCapturar").hidden = $("btnSalirCaptura").hidden = false; $("btnPausa").hidden = $("btnRegistrar").hidden = true; $("lectura").hidden = $("chips").hidden = $("modoLectura").hidden = $("btnVarias").hidden = true; $("formas").hidden = $("barra").hidden; }
function salirCaptura() { capturando = false; $("captura").hidden = $("btnCapturar").hidden = $("btnSalirCaptura").hidden = true; $("btnPausa").hidden = false; $("lectura").hidden = $("modoLectura").hidden = false; $("chips").hidden = varias; $("btnVarias").hidden = !varias; $("formas").hidden = varias || $("barra").hidden; }
$("btnSalirCaptura").onclick = salirCaptura;
$("btnConCamara").onclick = () => {
  if (!album()) return editarAlbum(null);
  entrarCaptura(); irA("Escanear");
  if ($("inicio").hidden) reanudar(); else $("btnIniciar").click();
};
// Enciende o apaga el flash y comprueba que de verdad respondió.
async function ponerFlash(si) {
  const pista = flujo?.getVideoTracks()[0], cap = pista?.getCapabilities?.() ?? {};
  if (!pista) return false;
  try { await pista.applyConstraints({ advanced: [{ torch: si }] }); } catch { return false; }
  if (!cap.torch && pista.getSettings?.().torch !== si) return false;
  luz = si; $("btnLuz").setAttribute("aria-pressed", si);
  return true;
}
// Algunos teléfonos tienen varias cámaras traseras y solo una maneja el flash.
async function buscarCamaraConFlash() {
  const actual = flujo.getVideoTracks()[0].getSettings?.().deviceId;
  const otras = (await navigator.mediaDevices.enumerateDevices?.() ?? []).filter(d => d.kind === "videoinput" && d.deviceId && d.deviceId !== actual && !/front|frontal|user|selfie/i.test(d.label));
  for (const d of otras) {
    cerrarCamara();
    try {
      await abrirCamara(d.deviceId); await new Promise(r => setTimeout(r, 500));
      if (await ponerFlash(true)) { bd.camara = d.deviceId; guardar(); return true; }
    } catch (e) { console.error(e); }
  }
  if (otras.length) { cerrarCamara(); await abrirCamara(actual); }
  return false;
}
let buscoFlash = false;
$("btnLuz").onclick = async () => {
  if (!flujo) return avisar("Falta activar la cámara", "falta");
  const b = $("btnLuz"); b.disabled = true;
  try {
    if (await ponerFlash(!luz)) return;
    if (!luz && !buscoFlash) {
      buscoFlash = true; const seguia = activo; activo = false; decir("Buscando una cámara con flash…");
      let bien = false;
      try { bien = await buscarCamaraConFlash(); } finally { if (seguia) await reanudar(); }
      if (bien) return;
    }
    Tutorial.abrir("flash");
  } finally { b.disabled = false; }
};
let volver = false;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { volver = activo; if (activo) { pausar(); cerrarCamara(); } } else if (volver) reanudar();
});

/* ---------- Registro de formatos ---------- */
const editor = $("editor"), ec = editor.getContext("2d");
let ed = null; // { foto, q, paso, giro, zona, asp, analisis }
let reanudarLuego = false;

function abrirEditor(foto, q, auto) {
  reanudarLuego = activo; if (activo) pausar();
  ed = { foto, q, auto, giro: 0, zona: null, leido: null };
  $("fNombre").value = $("fDescripcion").value = "";
  if (!$("dFormato").open) $("dFormato").showModal();
  paso(1);
}
function cerrarEditor() { $("dFormato").close(); }
$("dFormato").addEventListener("close", () => { ed = null; if (reanudarLuego && !$("vEscanear").hidden) reanudar(); reanudarLuego = false; });

const AYUDA = {
  1: ["Arrastra los cuatro puntos hasta las esquinas del papel, no del dibujo.", "Si hay varias figuras apiladas, marca solo la de arriba.", "Si tu foto ya está recortada, toca <b>Usar toda la foto</b>."],
  2: ["Si el número no se ve derecho, toca <b>Girar</b>.", "Con el dedo, arrastra un recuadro sobre el número.", "Si está dentro de un círculo, la app tomará todo el círculo."]
};
function paso(n) {
  ed.paso = n;
  $("ePaso1").hidden = n !== 1; $("ePaso2").hidden = n !== 2;
  $("eEtapa").textContent = `Paso ${n} de 2`;
  $("eTitulo").textContent = n === 1 ? "Ajusta las esquinas" : "Marca el número";
  $("eAyuda").innerHTML = AYUDA[n].map(t => `<li>${t}</li>`).join("");
  if (n === 2) enderezarMuestra(); else mirarEsquinas();
  pintarEditor(); $("dFormato").scrollTop = 0;
}
// Comprueba que las cuatro esquinas formen una figura posible.
function esquinasValidas() {
  const q = ed.q, giros = q.map((p, i) => { const b = q[(i + 1) % 4], c = q[(i + 2) % 4]; return (b[0] - p[0]) * (c[1] - b[1]) - (b[1] - p[1]) * (c[0] - b[0]); });
  const lado = Math.min(...q.map((p, i) => Math.hypot(p[0] - q[(i + 1) % 4][0], p[1] - q[(i + 1) % 4][1])));
  return giros.every(g => g > 0) && lado > 60;
}
function mirarEsquinas() {
  const bien = esquinasValidas();
  $("eSeguir").disabled = !bien;
  if (!bien) poner($("eLectura"), "Las esquinas se cruzan o están muy juntas. Sepáralas", "error");
  else if (ed.auto) poner($("eLectura"), `Bordes encontrados: figura ${orientacion(Vision.aspecto(ed.q)).toLowerCase()}. Corrígelos si hace falta`, "ok");
  else poner($("eLectura"), "Falta ajustar las esquinas a mano", "falta");
}
function revisar() { // lista de lo que falta para guardar
  const z = !!ed.zona, leido = ed.leido, item = (t, c) => crear("li", { className: c, textContent: t });
  $("eLista").replaceChildren(
    item(`Forma: ${orientacion(ed.asp).toLowerCase()}`, "ok"),
    item(z ? (ed.zona.circulo ? "Número marcado, con su círculo" : "Número marcado") : "Falta marcar el número", z ? "ok" : "falta"),
    item(leido ? `Se leyó ${leido}` : z && leido === "" ? "No se pudo leer el número" : "Falta leer el número", leido ? "ok" : z && leido === "" ? "error" : "falta"));
  $("eGuardar").disabled = !leido;
  document.querySelectorAll("#eFormas button").forEach(b => b.setAttribute("aria-pressed", b.dataset.f === forma(ed.asp)));
}
function enderezarMuestra() {
  const { foto } = ed, m = ed.m ??= muestrear(foto, 0, 0, foto.width, foto.height);
  ed.qr = Vision.girar(ed.q, ed.giro); ed.asp = Vision.aspecto(ed.qr); ed.zona = null; ed.leido = null;
  const L = 700, w = Math.round(ed.asp < 1 ? L * ed.asp : L), h = Math.round(ed.asp < 1 ? L : L / ed.asp);
  const g = Vision.enderezar(m.plena, escalar(ed.qr, m.plena.w / m.w), w, h), im = new ImageData(w, h);
  for (let i = 0; i < g.d.length; i++) { im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = g.d[i]; im.data[i * 4 + 3] = 255; }
  ed.recta = document.createElement("canvas"); ed.recta.width = w; ed.recta.height = h; ed.recta.getContext("2d").putImageData(im, 0, 0);
  poner($("eLectura"), "Falta marcar el número: arrastra un recuadro sobre él", "falta"); revisar();
}
function pintarEditor() {
  const base = ed.paso === 1 ? ed.foto : ed.recta, k = Math.min(900 / Math.max(base.width, base.height), 1);
  editor.width = base.width * k; editor.height = base.height * k; editor.style.maxHeight = "42dvh";
  ec.drawImage(base, 0, 0, editor.width, editor.height);
  ec.strokeStyle = ec.fillStyle = COLOR[ed.paso === 1 ? (esquinasValidas() ? "ok" : "error") : ed.leido ? "ok" : ed.leido === "" ? "error" : "falta"]; ec.lineWidth = 6;
  if (ed.paso === 1) {
    ec.beginPath(); ed.q.forEach(([x, y], i) => ec[i ? "lineTo" : "moveTo"](x * k, y * k)); ec.closePath(); ec.stroke();
    for (const [x, y] of ed.q) { ec.beginPath(); ec.arc(x * k, y * k, 18, 0, 7); ec.globalAlpha = .7; ec.fill(); ec.globalAlpha = 1; }
  } else if (ed.zona) {
    const { x, y, w, h, circulo } = ed.zona, W = editor.width, H = editor.height;
    ec.beginPath();
    if (circulo) ec.ellipse((x + w / 2) * W, (y + h / 2) * H, w / 2 * W, h / 2 * H, 0, 0, 7); else ec.rect(x * W, y * H, w * W, h * H);
    ec.stroke();
  }
}
let arrastre = null;
const punto = e => { const r = editor.getBoundingClientRect(), f = v => Math.max(0, Math.min(1, v)); return [f((e.clientX - r.left) / r.width), f((e.clientY - r.top) / r.height)]; };
editor.onpointerdown = e => {
  editor.setPointerCapture(e.pointerId);
  const p = punto(e);
  if (ed.paso === 1) {
    const d = ed.q.map(c => Math.hypot(c[0] - p[0] * ed.foto.width, c[1] - p[1] * ed.foto.height));
    arrastre = d.indexOf(Math.min(...d));
  } else arrastre = p;
};
editor.onpointermove = e => {
  if (arrastre === null || !ed) return;
  const p = punto(e);
  if (ed.paso === 1) { ed.q[arrastre] = [p[0] * ed.foto.width, p[1] * ed.foto.height]; ed.auto = true; mirarEsquinas(); }
  else { ed.leido = null; ed.zona = { x: Math.min(p[0], arrastre[0]), y: Math.min(p[1], arrastre[1]), w: Math.abs(p[0] - arrastre[0]), h: Math.abs(p[1] - arrastre[1]) }; }
  pintarEditor();
};
editor.onpointerup = editor.onpointercancel = () => { arrastre = null; if (ed?.paso === 2 && ed.zona) analizar(); };

// Lee la muestra con el mismo proceso de la cámara y describe sus características.
async function analizar() {
  const actual = ed, z = ed.zona, sal = $("eLectura");
  ed.leido = null;
  if (z.w < .02 || z.h < .02) { ed.zona = null; poner(sal, "Recuadro muy pequeño. Arrastra el dedo de una esquina a otra del número", "falta"); revisar(); return pintarEditor(); }
  poner(sal, "Leyendo el número…", "falta"); revisar();
  const tipo = $("fTipo").value; fueraDeRango = "";
  let codigo = "", a = null;
  try {
    const qp = escalar(ed.qr, ed.m.plena.w / ed.m.w);
    if (!z.circulo) { const c = Vision.circuloDeZona(ed.m.plena, qp, z, ed.asp); if (c) { Object.assign(z, c, { circulo: true }); pintarEditor(); } }
    a = Vision.aislar(ed.m.plena, qp, z, ed.asp);
    if (a && tipo === "num") codigo = leerRapido(a).codigo;
    if (a && !codigo && !fueraDeRango) { await prepararOCR(); codigo = await leerCodigo(a, tipo); }
  } catch (e) { console.error(e); return poner(sal, mensajeError(e), "error"); }
  if (ed !== actual || ed.zona !== z) return;
  const cx = z.x + z.w / 2, cy = z.y + z.h / 2, tercio = (v, n) => n[v < .36 ? 0 : v > .64 ? 2 : 1];
  const vert = tercio(cy, ["arriba", "al centro", "abajo"]), hor = tercio(cx, ["a la izquierda", "", "a la derecha"]);
  const lugar = vert === "al centro" && hor ? hor : [vert, hor || (vert === "al centro" ? "" : "al centro")].filter(Boolean).join(" ");
  $("fDescripcion").value = `${orientacion(ed.asp)}. Número ${lugar}` + (a ? `, ${a.claro ? "claro sobre fondo oscuro" : "oscuro sobre fondo claro"}${a.marco ? `, ${z.circulo ? "dentro de un círculo" : "dentro de un recuadro"}` : ""}` : "") + ".";
  if (!$("fNombre").value) $("fNombre").value = `${orientacion(ed.asp)}, ${lugar}`;
  ed.leido = codigo;
  if (codigo) poner(sal, `Se leyó: ${codigo}. Si no coincide con la figura, marca el número otra vez`, "ok");
  else if (fueraDeRango && album().total) poner(sal, `Se leyó ${fueraDeRango}, pero el álbum llega hasta ${album().total}. Corrige el total o marca de nuevo`, "error");
  else poner(sal, "No se pudo leer. Marca de nuevo el número completo o usa una foto más nítida y cercana", "error");
  revisar(); pintarEditor();
}
$("fTipo").onchange = () => ed?.zona && analizar();
$("eCancelar").onclick = cerrarEditor;
$("eCompleta").onclick = () => { const { width: w, height: h } = ed.foto; ed.q = [[0, 0], [w, 0], [w, h], [0, h]]; paso(2); };
$("eSeguir").onclick = () => paso(2);
$("eVolver").onclick = () => paso(1);
$("eAuto").onclick = () => {
  const q = detectar(muestrear(ed.foto, 0, 0, ed.foto.width, ed.foto.height))[0];
  if (q) { ed.q = q; ed.auto = true; mirarEsquinas(); pintarEditor(); } else poner($("eLectura"), "No se distinguen los bordes. Ajusta las esquinas a mano", "error");
};
document.querySelectorAll("#eFormas button").forEach(b => b.onclick = () => {
  const hoy = forma(ed.asp), f = b.dataset.f;
  if (f === hoy) return;
  if (f === "c" || hoy === "c") return poner($("eLectura"), `Las esquinas marcan una figura ${orientacion(ed.asp).toLowerCase()}. Vuelve al paso 1 para corregirlas`, "error");
  $("eGirar").click();
});
$("eGirar").onclick = () => { ed.giro = (ed.giro + 1) % 4; enderezarMuestra(); pintarEditor(); };
$("ePaso2").onsubmit = e => {
  e.preventDefault();
  const muestra = document.createElement("canvas"), k = 480 / Math.max(ed.recta.width, ed.recta.height), z = ed.zona;
  const w = muestra.width = Math.round(ed.recta.width * k), h = muestra.height = Math.round(ed.recta.height * k), mc = muestra.getContext("2d");
  mc.imageSmoothingQuality = "high"; mc.drawImage(ed.recta, 0, 0, w, h);
  const miniatura = muestra.toDataURL("image/jpeg", .8);
  mc.fillStyle = "#808080"; mc.fillRect(z.x * w, z.y * h, z.w * w, z.h * h); // el número cambia: no debe contar como rasgo
  album().formatos.push({
    id: nuevoId(), nombre: $("fNombre").value.trim(), descripcion: $("fDescripcion").value.trim(), tipo: $("fTipo").value,
    aspecto: ed.asp, zona: ed.zona, firma: Vision.firma(ed.m.media, escalar(ed.qr, ed.m.media.w / ed.m.w), ed.asp), miniatura, muestra: muestra.toDataURL("image/jpeg", .8)
  });
  if (!guardar()) { album().formatos.pop(); return; }
  prepararFormatos(); salirCaptura(); pintar(); cerrarEditor(); avisar("Formato guardado. Ya puedes escanear figuras con este diseño", "ok");
};
$("btnRegistrar").onclick = $("btnCapturar").onclick = () => {
  if (!ultimaMuestra) return avisar("Falta activar la cámara", "falta");
  const { m, guia } = ultimaMuestra, v = visible(), k = Math.min(1, 1600 / Math.max(v.w, v.h)), foto = document.createElement("canvas");
  foto.width = Math.round(v.w * k); foto.height = Math.round(v.h * k); foto.getContext("2d").drawImage(video, v.x, v.y, v.w, v.h, 0, 0, foto.width, foto.height);
  const figura = detectar(muestrear(foto, 0, 0, foto.width, foto.height))[0];
  abrirEditor(foto, figura ?? escalar(guia, foto.width / m.w), !!figura);
};
$("btnSubir").onclick = () => album() ? $("archivoMuestra").click() : editarAlbum(null);
$("archivoMuestra").onchange = async e => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  try {
    const b = await createImageBitmap(f, { imageOrientation: "from-image" }), k = Math.min(1, 1600 / Math.max(b.width, b.height));
    const foto = document.createElement("canvas"); foto.width = b.width * k; foto.height = b.height * k; foto.getContext("2d").drawImage(b, 0, 0, foto.width, foto.height);
    const { width: w, height: h } = foto, i = .03;
    const hallada = detectar(muestrear(foto, 0, 0, w, h))[0];
    abrirEditor(foto, hallada ?? [[w * i, h * i], [w * (1 - i), h * i], [w * (1 - i), h * (1 - i)], [w * i, h * (1 - i)]], !!hallada);
  } catch (err) { console.error(err); avisar("No se pudo abrir esa imagen."); }
};

/* ---------- Álbumes ---------- */
let editando = null, tiposEd = [], postersEd = [];
function editarAlbum(a, nombre) {
  editando = a;
  $("tituloAlbum").textContent = a ? "Gestionar álbum" : "Nuevo álbum";
  $("aNombre").value = a?.nombre ?? nombre ?? "";
  $("aTotal").value = a?.total ?? ""; $("aVoz").checked = a ? !!a.voz : true; $("aSobre").value = a?.porSobre ?? 5; $("aMas").hidden = !a; $("aError").hidden = true;
  $("aFormatos").textContent = `Formatos de lectura (${a?.formatos.filter(sirve).length ?? 0})`;
  tiposEd = (a?.tipos ?? []).map(t => ({ ...t, texto: t.modo === "dentro" ? comprimir(t.numeros) : "" })); postersEd = (a?.posters ?? []).map(p => ({ ...p }));
  pintarTiposEd(); pintarPostersEd(); mirarAlbum();
  document.querySelectorAll("#dAlbum details").forEach(d => d.open = false);
  $("dAlbum").showModal(); $("dAlbum").scrollTop = 0;
}
const mirarAlbum = () => { $("aIncluidos").hidden = !plantillaDe($("aNombre").value); $("aSinTotal").hidden = !!$("aTotal").value; };
$("aNombre").oninput = $("aTotal").oninput = mirarAlbum;
// "10-12, 35" ↔ ["10","11","12","35"]
function expandir(t) {
  const l = new Set();
  for (const p of t.split(/[,;\s]+/).filter(Boolean)) {
    const m = /^(\d{1,4})(?:-(\d{1,4}))?$/.exec(p); if (!m) return null;
    const a = +m[1], b = +(m[2] ?? m[1]); if (a < 1 || b < a || b > 2000) return null;
    for (let i = a; i <= b; i++) l.add(i);
  }
  return [...l].sort((a, b) => a - b).map(String);
}
function comprimir(l) {
  const n = l.map(Number), p = [];
  for (let i = 0, j; i < n.length; i = j + 1) { for (j = i; n[j + 1] === n[j] + 1;) j++; p.push(j > i ? `${n[i]}-${n[j]}` : n[i]); }
  return p.join(", ");
}
const quitarFila = (l, x, f) => crear("button", { type: "button", textContent: "✕", className: "redondo", ariaLabel: "Quitar", onclick: () => { l.splice(l.indexOf(x), 1); f(); } });
function pintarTiposEd() {
  $("nTipos").textContent = tiposEd.length || "";
  $("tiposEd").replaceChildren(...tiposEd.map(t => {
    const nombre = crear("input", { value: t.nombre, placeholder: "Nombre, ej.: Brillantes", maxLength: 30, ariaLabel: "Nombre del tipo", oninput: e => t.nombre = e.target.value });
    const modo = crear("select", { className: "todo", ariaLabel: "Dónde están", onchange: e => { t.modo = e.target.value; pintarTiposEd(); } }, crear("option", { value: "dentro", textContent: "Dentro de la numeración" }), crear("option", { value: "aparte", textContent: "Con código aparte" })); modo.value = t.modo;
    const f = crear("div", { className: "filaEd" }, nombre, quitarFila(tiposEd, t, pintarTiposEd), modo);
    if (t.modo === "dentro") f.append(crear("input", { className: "todo", value: t.texto ?? "", placeholder: "Números, ej.: 10-20, 35", ariaLabel: "Números", oninput: e => t.texto = e.target.value }));
    else f.append(crear("div", { className: "par" }, crear("input", { value: t.prefijo ?? "", placeholder: "Letras, ej.: E", maxLength: 4, ariaLabel: "Letras del código", oninput: e => t.prefijo = e.target.value }), crear("input", { type: "number", min: 1, max: 300, inputMode: "numeric", value: t.cantidad ?? "", placeholder: "Cantidad", ariaLabel: "Cantidad", oninput: e => t.cantidad = +e.target.value })));
    return f;
  }));
}
function pintarPostersEd() {
  $("nPosters").textContent = postersEd.length || "";
  $("postersEd").replaceChildren(...postersEd.map(p => crear("div", { className: "filaEd" }, crear("input", { value: p.nombre, placeholder: "Nombre del modelo", maxLength: 40, ariaLabel: "Nombre del póster", oninput: e => p.nombre = e.target.value }), quitarFila(postersEd, p, pintarPostersEd))));
}
$("masTipo").onclick = () => { tiposEd.push({ id: nuevoId(), nombre: "", modo: "dentro", texto: "" }); pintarTiposEd(); };
$("masPoster").onclick = () => { postersEd.push({ id: nuevoId(), nombre: "", n: 0 }); pintarPostersEd(); };
// Convierte lo escrito en tipos válidos, o lanza el mensaje de error.
function leerTipos(total) {
  const usados = new Set();
  return tiposEd.map(t => {
    const nombre = t.nombre.trim(); if (!nombre) throw new Error("Falta el nombre de un tipo de sticker especial");
    if (t.modo === "dentro") {
      const numeros = expandir(t.texto ?? "");
      if (!numeros?.length) throw new Error(`Revisa los números de "${nombre}". Escríbelos así: 10-20, 35`);
      if (total && +numeros.at(-1) > total) throw new Error(`"${nombre}" incluye el ${numeros.at(-1)}, pero el álbum llega hasta ${total}`);
      return { id: t.id, nombre, modo: "dentro", numeros };
    }
    const prefijo = (t.prefijo ?? "").trim().toUpperCase();
    if (!/^[A-Z]{1,4}$/.test(prefijo)) throw new Error(`Falta el código de "${nombre}": de 1 a 4 letras, por ejemplo E`);
    if (usados.has(prefijo)) throw new Error(`Dos tipos usan el código ${prefijo}. Cambia uno`); usados.add(prefijo);
    if (!Number.isInteger(t.cantidad) || t.cantidad < 1 || t.cantidad > 300) throw new Error(`Falta la cantidad de "${nombre}" (de 1 a 300)`);
    return { id: t.id, nombre, modo: "aparte", prefijo, cantidad: t.cantidad };
  });
}
$("fAlbum").onsubmit = e => {
  e.preventDefault();
  const nombre = $("aNombre").value.trim() || "Sin nombre", total = +$("aTotal").value || null, posters = postersEd.map(p => ({ ...p, nombre: p.nombre.trim() })).filter(p => p.nombre);
  let tipos; try { tipos = leerTipos(total); } catch (err) { $("aError").textContent = err.message; $("aError").hidden = false; $("aError").scrollIntoView({ block: "center" }); return; }
  const nuevo = !editando;
  if (nuevo) { editando = { id: nuevoId(), nombre, total, formatos: [], inventario: {} }; bd.albumes.push(editando); bd.activo = editando.id; limpiarResultado(); }
  Object.assign(editando, { nombre, total, tipos, posters, voz: $("aVoz").checked, porSobre: Math.min(50, Math.max(1, +$("aSobre").value || 5)) }); if (!editando.voz) Voz.detener(vozCambio);
  incluirPlantilla(editando); guardar(); pintar(); $("dAlbum").close();
  if (nuevo) { irA("Inventario"); avisar("Álbum listo. Toca + para agregar tus figuras", "ok"); }
};
$("dAlbum").addEventListener("input", () => { $("aError").hidden = true; });
$("aCancelar").onclick = () => $("dAlbum").close();
$("aFormatos").onclick = () => { const a = editando; $("dAlbum").close(); seleccionar(a); irA("Formatos"); };
$("aBorrar").onclick = async () => {
  if (!await confirmar(`¿Eliminar "${editando.nombre}" con sus formatos e inventario? No se puede deshacer.`)) return;
  bd.albumes = bd.albumes.filter(a => a !== editando); if (!album()) bd.activo = bd.albumes[0]?.id ?? null;
  guardar(); limpiarResultado(); pintar(); $("dAlbum").close(); irA("Inicio");
};
/* Selector de álbum: los guardados, el catálogo y un buscador. */
const llano = t => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
function pintarSelector() {
  const q = llano($("bTexto").value.trim()), va = n => llano(n).includes(q), mios = bd.albumes.filter(a => va(a.nombre)), cat = PLANTILLAS.filter(p => va(p.nombre) && !bd.albumes.some(a => a.plantilla === p.id));
  $("bMios").replaceChildren(...(mios.length ? mios.map(a => {
    const k = contarAlbum(a), act = a === album(), b = crear("button", { className: act ? "activo" : "" }, crear("img", { className: "tapa", src: tapa(a), alt: "" }), crear("span", {}, crear("strong", { textContent: a.nombre }), crear("small", { textContent: k.total ? `${k.tengo} de ${k.total}, ${porcentaje(k.tengo, k.total)}` : `${k.distintas} figuras` })), crear("em", { textContent: act ? "✓ Activo" : "" }));
    b.onclick = () => { Voz.detener(vozCambio); seleccionar(a); $("dAlbumes").close(); };
    return crear("li", {}, b);
  }) : [crear("p", { textContent: bd.albumes.length ? "Ningún álbum tuyo coincide." : "Todavía no tienes álbumes." })]));
  $("bCatalogo").replaceChildren(...(cat.length ? cat.map(p => crear("li", {}, crear("button", { onclick: () => { $("dAlbumes").close(); editarAlbum(null, p.nombre); } }, crear("img", { className: "tapa", src: tapa(p), alt: "" }), crear("span", {}, crear("strong", { textContent: p.nombre }), crear("small", { textContent: `${p.formatos.length} formatos incluidos` })), crear("em", { textContent: "Agregar" })))) : [crear("p", { textContent: q ? "Nada en el catálogo con ese nombre. Puedes registrarlo." : "Ya agregaste todo el catálogo." })]));
}
$("selAlbum").onclick = () => { $("bTexto").value = ""; pintarSelector(); $("dAlbumes").showModal(); };
$("bTexto").oninput = pintarSelector;
$("bNuevo").onclick = () => { const n = $("bTexto").value.trim(); $("dAlbumes").close(); editarAlbum(null, n); };

/* ---------- Vistas ---------- */
const orden = (a, b) => a.localeCompare(b, "es", { numeric: true });
function codigos() { const a = album(); return a ? [...new Set([...esperados(a), ...Object.keys(a.inventario)])].sort(orden) : []; }
let tabBib = "num", filtro = "todas";
const pasaFiltro = c => filtro === "todas" || (filtro === "faltan" ? !cantidad(c) : cantidad(c) > 1);
const filtrados = () => codigos().filter(pasaFiltro);
function pintarInventario() {
  const a = album(), k = a ? contarAlbum(a) : { distintas: 0, rep: 0, total: 0 };
  const cifra = (n, t) => crear("div", {}, crear("b", { textContent: n }), crear("span", { textContent: t }));
  $("cifras").replaceChildren(cifra(k.total ? `${k.tengo} de ${k.total}` : k.distintas, "distintas"), cifra(k.rep, "repetidas"), ...(k.total ? [cifra(k.faltan, "faltan")] : []));
  $("progreso").style.width = k.total ? `${k.tengo / k.total * 100}%` : "0"; $("progresoT").textContent = k.total ? porcentaje(k.tengo, k.total) : "";
  $("sinTotal").hidden = !a || !!a.total;
  const esp = tabBib === "esp", tipos = a?.tipos ?? [], piezas = [];
  $("leyEsp").hidden = esp || !tipos.length;
  const ficha = c => {
    const t = tipoDe(a, c), n = cantidad(c), b = crear("button", { className: (n ? "tengo" : "") + (t ? " esp" : ""), ariaLabel: `${c}${t ? `, ${t.nombre}` : ""}: ${n ? `tienes ${n}` : "te falta"}` }, c);
    if (n > 1) b.append(crear("small", { textContent: "×" + n }));
    b.onclick = () => {
      const ver = () => { $("qValor").textContent = cantidad(c); $("qMenos").disabled = !cantidad(c); };
      $("qTitulo").textContent = `Figura ${c}${t ? ` (${t.nombre})` : ""}: ¿cuántas tienes?`; ver();
      $("qMas").onclick = () => { sumar(c, 1); ver(); }; $("qMenos").onclick = () => { sumar(c, -1); ver(); };
      $("dCantidad").showModal();
    };
    return b;
  };
  if (esp) for (const t of tipos) {
    const todos = t.modo === "aparte" ? codigos().filter(c => tipoDe(a, c) === t) : t.numeros, ver = todos.filter(pasaFiltro);
    piezas.push(crear("h3", { textContent: `${t.nombre}: ${todos.filter(c => cantidad(c)).length} de ${todos.length}` }), ...(ver.length ? ver.map(ficha) : [crear("p", { textContent: "No hay figuras en esta lista." })]));
  } else piezas.push(...filtrados().filter(c => tipoDe(a, c)?.modo !== "aparte").map(ficha));
  const falta = (t) => [crear("p", { textContent: t }), crear("button", { className: "ancho gestionar", textContent: "Agregarlos en Editar", onclick: () => editarAlbum(a) })];
  if (esp && a && !tipos.length) piezas.push(...falta("Este álbum todavía no tiene stickers especiales."));
  $("rejilla").replaceChildren(...(piezas.length ? piezas : [crear("p", { textContent: a ? "No hay figuras en esta lista." : "Agrega un álbum en Inicio para empezar." })]));
  const ps = a?.posters ?? [], pos = tabBib === "pos"; $("tarjetaPosters").hidden = !pos; $("rejilla").hidden = $("filtro").hidden = $("leyenda").hidden = pos;
  if (pos && !ps.length) return $("listaPosters").replaceChildren(...falta("Este álbum todavía no tiene modelos de pósters."));
  $("listaPosters").replaceChildren(...ps.map(p => {
    const poner = d => { p.n = Math.max(0, (p.n ?? 0) + d); guardar(); pintarInventario(); };
    return crear("li", {}, crear("span", { className: p.n ? "t-ok" : "t-falta", textContent: `${p.n ? "✓" : "!"} ${p.nombre}` }), crear("button", { textContent: "−", className: "redondo", ariaLabel: `Quitar ${p.nombre}`, disabled: !p.n, onclick: () => poner(-1) }), crear("output", { textContent: p.n ?? 0 }), crear("button", { textContent: "+", className: "redondo", ariaLabel: `Agregar ${p.nombre}`, onclick: () => poner(1) }));
  }));
}
function pintar() {
  const a = album();
  $("selNombre").textContent = a?.nombre ?? "";
  $("cabecera").hidden = !a;
  $("selFormato").replaceChildren(crear("option", { value: "", textContent: "Automático" }), ...(a?.formatos ?? []).filter(sirve).map(f => crear("option", { value: f.id, textContent: f.nombre })));
  $("listaFormatos").replaceChildren(...(a?.formatos ?? []).map(f => {
    const quitar = crear("button", { textContent: "Quitar" });
    quitar.onclick = async () => { if (await confirmar(`¿Quitar el formato "${f.nombre}"? El inventario no cambia.`)) { a.formatos = a.formatos.filter(x => x !== f); guardar(); pintar(); } };
    return crear("li", { className: "glass" }, crear("img", { src: f.miniatura ?? esquema(f), alt: "" }), crear("div", {}, crear("strong", { textContent: f.nombre }), crear("p", { textContent: f.descripcion }), crear("p", { className: sirve(f) ? "t-ok" : "t-falta", textContent: f.plantilla ? "✓ Incluido en la app" : sirve(f) ? "✓ Guardado y listo" : "! Desactualizado: quítalo y guárdalo de nuevo" })), quitar);
  }));
  const utiles = (a?.formatos ?? []).filter(sirve), hay = f => utiles.some(x => forma(x.aspecto) === f);
  const estado = (t, bien, boton, accion) => { const li = crear("li", { className: bien ? "ok" : "falta" }, t); if (boton && !bien) li.append(crear("button", { textContent: boton, onclick: accion })); return li; };
  $("faltantes").replaceChildren(estado(hay("v") ? "Formato vertical guardado" : "Falta un formato vertical", hay("v")), estado(hay("h") ? "Formato horizontal guardado" : "Falta un formato horizontal", hay("h")));
  $("previos").replaceChildren(
    estado(a ? `Álbum: ${a.nombre}` : "Falta crear un álbum", !!a, "Crear", () => editarAlbum(null)),
    estado(a?.total ? `Total: ${a.total} figuras` : "Falta el total de figuras", !!a?.total, a && "Poner", () => editarAlbum(a)),
    estado(utiles.length ? `Formatos listos: ${utiles.length}` : "Falta guardar un formato", !!utiles.length),
    estado("Falta activar la cámara", false));
  const p = a && plantillaDe(a.nombre);
  $("btnRestaurar").hidden = !p || p.formatos.every(f => a.formatos.some(x => x.id === f.id));
  pintarInventario(); pintarTemporal(); pintarInicio(); pintarCambiar(); pintarPerfil();
}
$("btnRestaurar").onclick = () => { incluirPlantilla(album(), true); guardar(); pintar(); };
$("btnAyuda").onclick = () => Tutorial.abrir();
$("dTutorial").addEventListener("close", () => { bd.visto = true; guardar(); });
$("qListo").onclick = () => $("dCantidad").close();
const pestañas = (id, f) => document.querySelectorAll(`#${id} button`).forEach((b, i, l) => b.onclick = () => {
  const antes = [...l].findIndex(x => x.getAttribute("aria-pressed") === "true"); if (antes === i) return;
  l.forEach(x => x.setAttribute("aria-pressed", x === b)); f(b.dataset.t, i - antes);
});
pestañas("tabsBib", (t, d) => { tabBib = t; pintarInventario(); entrar(t === "pos" ? $("tarjetaPosters") : $("rejilla"), d); });
pestañas("filtro", (t, d) => { filtro = t; pintarInventario(); entrar($("rejilla"), d); });

// Dibujo esquemático para los formatos incluidos (no llevan foto).
function esquema({ aspecto: p, zona: z }) {
  const w = p < 1 ? 100 * p : 100, h = p < 1 ? 100 : 100 / p;
  return "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" rx="5" fill="#f6efe6"/><rect x="5" y="5" width="${w - 10}" height="${h - 10}" fill="#d29a7c"/><rect x="${w * .27}" y="${h * .14}" width="${w * .46}" height="${h * .13}" rx="3" fill="#f6efe6"/><ellipse cx="${(z.x + z.w / 2) * w}" cy="${(z.y + z.h / 2) * h}" rx="${z.w / 2 * w}" ry="${z.h / 2 * h}" fill="#fff" stroke="#8a4a2e" stroke-width="2"/><text x="${(z.x + z.w / 2) * w}" y="${(z.y + z.h / 2) * h + 4}" font-size="11" font-family="sans-serif" font-weight="700" text-anchor="middle" fill="#8a4a2e">12</text></svg>`);
}
$("btnCopiar").onclick = () => {
  if (album()) copiar(`${album().nombre}, ${filtro === "todas" ? "todas" : filtro}: ` + filtrados().map(c => filtro !== "faltan" && cantidad(c) > 1 ? `${c} (×${cantidad(c)})` : c).join(", "));
};
let vista = "Inicio", previa = "Inicio";
function irA(v) {
  const lugar = { Inicio: 0, Formatos: .5, Inventario: 1, Escanear: 2, Cambiar: 3, Perfil: 4 }, hacia = lugar[v] - lugar[vista];
  if (v !== vista) { if (vista !== "Formatos" && vista !== "Escanear") previa = vista; vista = v; }
  const nav = document.querySelector("nav"), i = { Inicio: 0, Formatos: 0, Inventario: 1, Escanear: 2, Cambiar: 3, Perfil: 4 }[v];
  nav.style.setProperty("--i", i); nav.classList.toggle("escaneando", v === "Escanear");
  document.querySelectorAll("nav [data-v]").forEach(x => x.dataset.v === v || (v === "Formatos" && x.dataset.v === "Inicio") ? x.setAttribute("aria-current", "page") : x.removeAttribute("aria-current"));
  for (const x of ["Inicio", "Escanear", "Inventario", "Formatos", "Cambiar", "Perfil"]) $("v" + x).hidden = x !== v;
  $("btnAtras").hidden = v !== "Escanear" && v !== "Formatos"; $("logoCab").hidden = !$("btnAtras").hidden;
  if (v !== "Escanear") { if (activo) pausar(); cerrarCamara(); salirCaptura(); Voz.detener(vozCambio); }
  if (v === "Cambiar") pintarCambiar();
  if (v === "Perfil") verLogros();
  entrar($("v" + v), hacia);
  quieta = Date.now() + 400; scrollTo(0, 0); nav.classList.remove("oculta");
}
$("btnAtras").onclick = () => irA(vista === "Formatos" ? "Inicio" : previa);
// La barra se esconde mientras se desplaza la página y vuelve al detenerse.
let quieta = 0, ultimoY = 0, relojBarra;
addEventListener("scroll", () => {
  const nav = document.querySelector("nav"), y = scrollY, d = Math.abs(y - ultimoY);
  if (Date.now() < quieta) { ultimoY = y; return; }
  if (d > 4) { nav.classList.add("oculta"); ultimoY = y; }
  clearTimeout(relojBarra); relojBarra = setTimeout(() => nav.classList.remove("oculta"), 280);
}, { passive: true });
// Lo que está por agregar se revisa en la pantalla de escaneo, junto a la lista.
function verLista() { irA("Escanear"); $("btnVoz").scrollIntoView({ block: "center" }); }
$("btnRevisar").onclick = verLista;
$("btnAgregarPend").onclick = () => $("tAgregar").click();
document.querySelectorAll("nav [data-v]").forEach(b => b.onclick = () => irA(b.dataset.v));

/* ---------- Inicio ---------- */
// 100 % solo si está completo; así un redondeo no anuncia un final que no llegó.
const porcentaje = (n, t) => !t || !n ? "0 %" : n >= t ? "100 %" : n / t < .01 ? "<1 %" : `${Math.min(99, Math.round(n / t * 100))} %`;
function contarAlbum(a) {
  const n = Object.values(a.inventario), rep = n.reduce((s, x) => s + x - 1, 0), lista = a.total ? esperados(a) : [], tengo = a.total ? lista.filter(c => a.inventario[c]).length : n.length;
  return { tengo, rep, distintas: n.length, total: lista.length, faltan: lista.length - tengo, pendientes: (a.temporal ?? []).reduce((s, x) => s + (x.n ?? 1), 0) };
}
function pintarKpis() {
  const l = bd.albumes.map(contarAlbum), suma = c => l.reduce((s, k) => s + k[c], 0), con = l.filter(k => k.total), T = con.reduce((s, k) => s + k.total, 0), tengo = con.reduce((s, k) => s + k.tengo, 0);
  const desde = new Date(Date.now() - 6 * 864e5).toLocaleDateString("sv"), hoy = new Date().toLocaleDateString("sv"), num = n => n.toLocaleString("es");
  const nuevas = d => bd.albumes.reduce((s, a) => s + Object.entries(a.historial ?? {}).reduce((s, [f, x]) => f >= d ? s + x.n : s, 0), 0);
  $("tarjetaKpi").hidden = !l.length;
  $("aroT").textContent = T ? porcentaje(tengo, T) : "—"; $("aro").setAttribute("aria-label", T ? `Avance total: ${porcentaje(tengo, T)}` : "Sin total");
  $("aroV").style.strokeDashoffset = 100 - (T ? tengo / T * 100 : 0); $("aroV").style.opacity = tengo && T ? 1 : 0;
  $("kpiTexto").textContent = T ? `${num(tengo)} de ${num(T)} figuras${con.length > 1 ? ` en ${con.length} álbumes` : ""}` : "Falta poner el total de figuras en tus álbumes";
  const dato = (n, t, c = "") => crear("div", {}, crear("b", { className: c, textContent: num(n) }), crear("span", { textContent: t }));
  const p = suma("pendientes");
  $("kpis").replaceChildren(dato(suma("faltan"), "faltan", "t-falta"), dato(suma("rep"), "repetidas", "t-rep"), dato(suma("distintas") + suma("rep"), "figuras en total"),
    dato(nuevas(hoy), "nuevas hoy", "t-ok"), dato(nuevas(desde), "nuevas en 7 días", "t-ok"), dato(p, "por agregar", p ? "t-falta" : ""));
}
// Portada propia de cada álbum, dibujada a partir de su nombre.
function tapa(a) {
  let h = 7; for (const c of a.nombre) h = (h * 31 + c.charCodeAt(0)) % 360;
  const ini = a.nombre.replace(/\b(los|las|el|la|del|de|y)\b/gi, "").trim().split(/\s+/).map(p => p[0]).join("").slice(0, 3).toUpperCase().replace(/[<>&]/g, ""), g = `g${h}`;
  const rayos = Array.from({ length: 12 }, (_, i) => `<path d="M42 46L${42 + 120 * Math.cos(i * .5236)} ${46 + 120 * Math.sin(i * .5236)}L${42 + 120 * Math.cos(i * .5236 + .24)} ${46 + 120 * Math.sin(i * .5236 + .24)}z" fill="#fff" opacity=".1"/>`).join("");
  return "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 84 104"><defs><linearGradient id="${g}" x2="1" y2="1"><stop stop-color="hsl(${h} 70% 45%)"/><stop offset="1" stop-color="hsl(${(h + 55) % 360} 70% 26%)"/></linearGradient></defs><rect width="84" height="104" fill="url(#${g})"/>${rayos}<rect x="0" width="9" height="104" fill="#0003"/><rect x="24" y="20" width="36" height="46" rx="5" fill="#fff" transform="rotate(-7 42 43)" opacity=".35"/><rect x="24" y="20" width="36" height="46" rx="5" fill="#fff" transform="rotate(5 42 43)"/><path d="M42 30l4 8.5 9 1-6.7 6.200 1.900 9-8.200-4.600-8.200 4.600 1.900-9-6.7-6.200 9-1z" fill="hsl(${h} 70% 45%)" transform="rotate(5 42 43)"/><text x="46" y="90" font-family="sans-serif" font-weight="700" font-size="17" fill="#fff" text-anchor="middle">${ini}</text></svg>`);
}
const ICONO = { falta: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.300c-.7.3-1 .8-1 1.700M12 16.800v.1"/>', rep: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>', tengo: '<path d="M6 4h12a1 1 0 0 1 1 1v15l-7-4-7 4V5a1 1 0 0 1 1-1z"/>' };
function dato3(k) {
  const d = crear("div", { className: "datos" });
  for (const [i, n, c, t] of [["falta", k.faltan, "t-falta", "Faltan"], ["rep", k.rep, "t-rep", "Repetidas"], ["tengo", k.tengo, "t-ok", "Tienes"]]) { if (i === "falta" && !k.total) continue; const s = crear("span", { className: c, title: t, ariaLabel: `${t}: ${n}` }); s.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONO[i]}</svg>`; s.append(n); d.append(s); }
  return d;
}
function pintarInicio() {
  $("sinAlbumes").hidden = bd.albumes.length > 0;
  $("misAlbumes").replaceChildren(...bd.albumes.map(a => {
    const k = contarAlbum(a), act = a === album(), barra = crear("div", { className: "progreso" }, crear("i")); barra.firstChild.style.width = k.total ? `${k.tengo / k.total * 100}%` : "0";
    return crear("li", { className: act ? "activo" : "" }, crear("img", { className: "tapa", src: tapa(a), alt: "" }),
      crear("div", {}, ...(act ? [crear("span", { className: "sello", textContent: "✓ Activo" })] : []), crear("strong", { textContent: a.nombre }),
        crear("small", { className: k.total ? "" : "t-falta", textContent: (k.total ? `${k.total} stickers en total` : "Falta el total de stickers") + (k.pendientes ? `. ${k.pendientes} por agregar` : "") }),
        ...(k.total ? [crear("div", { className: "medidor" }, barra, crear("b", { textContent: porcentaje(k.tengo, k.total) }))] : []), dato3(k)),
      crear("div", { className: "fila" }, crear("button", { textContent: "Editar", ariaLabel: `Editar ${a.nombre}`, onclick: () => editarAlbum(a) }), crear("button", { className: "principal", textContent: "Abrir", ariaLabel: `Abrir ${a.nombre}`, onclick: () => { seleccionar(a); irA("Inventario"); } })));
  }));
  $("catalogo").replaceChildren(...PLANTILLAS.map(p => {
    const ya = bd.albumes.some(a => a.plantilla === p.id), b = crear("button", { textContent: ya ? "✓ Agregado" : "Agregar", className: ya ? "t-ok" : "principal", disabled: ya });
    b.onclick = () => editarAlbum(null, p.nombre);
    return crear("li", {}, crear("div", {}, crear("strong", { textContent: p.nombre }), crear("small", { textContent: `${p.formatos.length} formatos incluidos` })), b);
  }));
  pintarKpis();
  $("puntoNuevo").hidden = bd.novedades === VERSION;
}
$("dManual").addEventListener("close", () => { if (mHubo) verLista(); });
$("btnRegistrarAlbum").onclick = () => editarAlbum(null);
document.querySelectorAll(".numVersion").forEach(e => e.textContent = VERSION);
$("btnNovedades").onclick = () => {
  $("nLista").replaceChildren(...NOVEDADES.flatMap((x, i) => [crear("h3", { className: i ? "" : "actual", textContent: /^\d/.test(x.v) ? `Versión ${x.v}${i ? "" : " (actual)"}` : x.v }), crear("ul", { className: "puntos" }, ...x.cambios.map(t => crear("li", { textContent: t })))]));
  bd.novedades = VERSION; guardar(); pintarInicio(); $("dNovedades").showModal(); $("dNovedades").scrollTop = 0;
};
$("nCerrar").onclick = () => $("dNovedades").close();

/* ---------- Agregar a mano ---------- */
let mCant = 1, mRango = false, mUltimo = null, mHubo = false;
const leerMano = () => { const v = $("mNumero").value.trim(); return v ? normalizar(v, /[a-z]/i.test(v) ? "alfa" : "num") : ""; };
// Revisa lo escrito: { codigos } si se puede agregar, y el mensaje con su color.
function revisarMano() {
  const T = album().total, fuera = T ? `el álbum va del 1 al ${T}${mRango ? "" : aparte(album()).map(t => `, y de ${t.prefijo}1 a ${t.prefijo}${t.cantidad}`).join("")}` : "escribe un número mayor que 0";
  if (!mRango) {
    const c = leerMano(), tengo = c && cantidad(c) + enLista(c);
    if (!$("mNumero").value.trim()) return { t: "Falta escribir el número", e: "falta" };
    if (!c) return { t: `Número no válido: ${fuera}`, e: "error" };
    return { codigos: [c], t: tengo ? `Repetida: ya tienes ${tengo}` : "Nueva: no la tienes", e: "ok" };
  }
  const a = $("mDesde").value.trim(), b = $("mHasta").value.trim();
  if (!a || !b) return { t: a ? "Falta escribir hasta qué número" : "Falta escribir desde qué número", e: "falta" };
  const d = +normalizar(a, "num"), h = +normalizar(b, "num");
  if (!d || !h) return { t: `Número no válido: ${fuera}`, e: "error" };
  if (d > h) return { t: "El primer número debe ser menor que el último", e: "error" };
  if (h - d >= 1000) return { t: "Agrega como máximo 1000 figuras por vez", e: "error" };
  const codigos = Array.from({ length: h - d + 1 }, (_, i) => String(d + i)), nuevas = codigos.filter(c => !cantidad(c) && !enLista(c)).length;
  return { codigos, t: `${codigos.length === 1 ? "1 figura" : `${codigos.length} figuras`}: ${contar(nuevas, codigos.length * mCant - nuevas)}`, e: "ok" };
}
function mirarMano() {
  const r = revisarMano(), n = (r.codigos?.length ?? 0) * mCant;
  poner($("mEstado"), r.t, r.e);
  $("mCantidad").textContent = mCant; $("mMenos").disabled = mCant <= 1; $("mMas").disabled = mCant >= 99;
  $("mAgregar").disabled = !r.codigos; $("mAgregar").textContent = n > 1 ? `Agregar ${n}` : "Agregar";
  $("mDeshacer").hidden = !mUltimo;
}
function modoMano(rango) {
  mRango = rango; mCant = 1;
  document.querySelectorAll("#mModo button").forEach(b => b.setAttribute("aria-pressed", (b.dataset.m === "rango") === rango));
  $("mUna").hidden = rango; $("mRango").hidden = !rango; $("mTextoCant").textContent = rango ? "Cantidad de cada una" : "Cantidad";
  mirarMano(); $(rango ? "mDesde" : "mNumero").focus();
}
document.querySelectorAll("#mModo button").forEach(b => b.onclick = () => modoMano(b.dataset.m === "rango"));
$("btnManual").onclick = () => {
  if (!album()) return editarAlbum(null);
  $("mNumero").inputMode = album().formatos.some(f => f.tipo === "alfa") || aparte(album()).length ? "text" : "numeric";
  $("mNumero").value = $("mDesde").value = $("mHasta").value = ""; mUltimo = null; mHubo = false; $("dManual").showModal(); modoMano(mRango);
};
$("mNumero").oninput = $("mDesde").oninput = $("mHasta").oninput = mirarMano;
$("mMenos").onclick = () => { mCant--; mirarMano(); };
$("mMas").onclick = () => { mCant++; mirarMano(); };
$("mCerrar").onclick = () => $("dManual").close();
$("fMano").onsubmit = e => {
  e.preventDefault();
  const { codigos: l } = revisarMano(); if (!l) return;
  const previo = temporal().length, x = mCant > 1 ? ` ×${mCant}` : "";
  if (l.length === 1) aceptar(l[0], mCant);
  else { // un rango se guarda de una sola vez
    album().temporal = [...l.map(c => ({ c, n: mCant, id: nuevoId() })).reverse(), ...temporal()];
    if (!guardar()) { album().temporal = temporal().slice(l.length); return; }
    limpiarResultado(); pintarTemporal(); navigator.vibrate?.(80);
  }
  mHubo = true;
  mUltimo = new Set(temporal().slice(0, temporal().length - previo).map(y => y.id));
  avisar(`${l.length === 1 ? l[0] : `Del ${l[0]} al ${l.at(-1)}`}${x} en la lista`, "ok");
  $("mNumero").value = $("mDesde").value = $("mHasta").value = ""; mCant = 1; mirarMano(); pintarKpis(); $(mRango ? "mDesde" : "mNumero").focus();
};
$("mDeshacer").onclick = () => {
  album().temporal = temporal().filter(x => !mUltimo.has(x.id)); mUltimo = null; mHubo = false;
  guardar(); limpiarResultado(); pintarTemporal(); pintarKpis(); mirarMano(); avisar("Se quitó lo último que agregaste", "ok");
};

/* ---------- Voz (se activa por álbum) ---------- */
let anotadas = [];
function vozCambio(si) { if (!si && $("dEscucha").open) $("dEscucha").close(); }
function pintarNotas() {
  $("vCuenta").textContent = anotadas.reduce((s, x) => s + x.n, 0); $("vBorrar").disabled = !anotadas.length;
  $("vNotas").replaceChildren(...anotadas.map(x => { const li = crear("li", { className: (x.rep ? "rep" : "") + (x.vieja ? "" : " entra"), textContent: x.n > 1 ? `${x.c} ×${x.n}` : x.c, title: x.rep ? "Repetida" : "Nueva" }); x.vieja = true; return li; }));
}
let relojMicro;
function anotando() { // el micrófono se vuelve lápiz un momento
  $("vMicro").classList.add("anota"); $("vTitulo").textContent = "Anotando";
  clearTimeout(relojMicro); relojMicro = setTimeout(() => { $("vMicro").classList.remove("anota"); $("vTitulo").textContent = "Te escucho"; $("vOido").textContent = ""; }, 1100);
}
function borrarNota() {
  const x = anotadas.shift(), e = $("vozEstado");
  if (!x) return poner(e, "No hay nada anotado para borrar", "falta");
  album().temporal = temporal().filter(y => y.id !== x.id); guardar(); limpiarResultado(); pintarTemporal(); pintarNotas();
  poner(e, `Quitada la ${x.c}`, "ok");
}
function oir(texto) {
  const { figuras, orden } = Voz.interpretar(texto), e = $("vozEstado");
  $("vOido").textContent = `"${texto}"`;
  if (orden === "terminar") return Voz.detener(vozCambio);
  if (orden === "borrar") return borrarNota();
  const bien = [], mal = [];
  for (const { c, n } of figuras) {
    const k = normalizar(String(c), "num");
    if (!k || n < 1 || n > 99) { mal.push(c); continue; }
    const rep = cantidad(k) + enLista(k) > 0;
    aceptar(k, n); anotadas.unshift({ c: k, n, rep, id: temporal()[0].id }); bien.push(n > 1 ? `${k} ×${n}` : k);
  }
  if (bien.length) { pintarNotas(); anotando(); marcar("voz"); }
  if (mal.length) poner(e, `${bien.length ? `Anotado: ${bien.join(", ")}. ` : ""}No válido: ${mal.join(", ")}. Di un número y haz una pausa`, "error");
  else if (bien.length) poner(e, `Anotado: ${bien.join(", ")}`, "ok");
  else poner(e, "No entendí un número. Inténtalo de nuevo", "error");
}
function dictar() {
  const AC = window.AudioContext || window.webkitAudioContext;
  audio ??= AC ? new AC() : null; audio?.resume();
  if (activo) { pausar(); cerrarCamara(); } // el video compite con el micrófono y gasta batería
  anotadas = []; pintarNotas(); $("vOido").textContent = ""; $("vTitulo").textContent = "Te escucho"; $("vMicro").classList.remove("anota", "oye");
  poner($("vozEstado"), "Di un número, por ejemplo: doce, o doce por tres", "falta");
  $("dEscucha").showModal();
  Voz.iniciar({ alOir: oir, alCambiar: vozCambio, alError: t => { Voz.detener(vozCambio); avisar(t); },
    alParcial: t => { clearTimeout(relojMicro); $("vMicro").classList.remove("anota"); $("vTitulo").textContent = "Te escucho"; $("vMicro").classList.add("oye"); $("vOido").textContent = t; } });
}
function abrirVoz() {
  if (!album()) return editarAlbum(null);
  if (album().voz) dictar(); else $("dVoz").showModal();
}
$("btnVoz").onclick = abrirVoz;
$("vBorrar").onclick = borrarNota;
$("vListo").onclick = () => Voz.detener(vozCambio);
$("dEscucha").addEventListener("close", () => {
  if (Voz.activo) Voz.detener();
  if (!anotadas.length) return;
  verLista();
  avisar(`${$("vCuenta").textContent} en la lista. Revísalas y toca Agregar a biblioteca`, "ok");
});
$("zCancelar").onclick = () => $("dVoz").close();
$("zActivar").onclick = () => { album().voz = true; guardar(); $("dVoz").close(); dictar(); };

/* ---------- Botón + ---------- */
$("btnMas").onclick = () => {
  if (!album()) { avisar("Primero agrega un álbum", "falta"); return editarAlbum(null); }
  $("gAlbum").textContent = `Álbum: ${album().nombre}`;
  navigator.vibrate?.(20); $("btnMas").classList.add("abierto"); $("dAgregar").showModal();
};
$("dAgregar").addEventListener("close", () => $("btnMas").classList.remove("abierto"));
$("dAgregar").onclick = e => {
  const g = e.target.closest("[data-g]")?.dataset.g;
  if (!g) { if (e.target === $("dAgregar")) $("dAgregar").close(); return; }
  $("dAgregar").close();
  if (g === "dictar") return abrirVoz();
  if (g === "mano") return $("btnManual").click();
  irA("Escanear"); if (!$("inicio").hidden) $("btnIniciar").click(); else if (!activo) reanudar();
};
document.addEventListener("visibilitychange", () => { if (document.hidden) Voz.detener(vozCambio); });

/* ---------- Vaciar biblioteca ---------- */
$("btnVaciar").onclick = () => {
  const a = editando;
  const t = Object.values(a.inventario).reduce((s, n) => s + n, 0);
  if (!t) return avisar("La biblioteca de este álbum ya está vacía", "falta");
  $("xTitulo").textContent = `¿Vaciar "${a.nombre}"?`;
  $("xTexto").textContent = `Se borrarán ${t} figuras (${Object.keys(a.inventario).length} distintas) de este álbum. Los demás álbumes no cambian.`;
  $("xAcepto").checked = false; $("xVaciar").disabled = true; $("dVaciar").showModal();
};
$("xAcepto").onchange = e => { $("xVaciar").disabled = !e.target.checked; };
$("xExportar").onclick = () => $("btnExportar").click();
$("xCancelar").onclick = () => $("dVaciar").close();
$("xVaciar").onclick = () => { editando.inventario = {}; $("dVaciar").close(); $("dAlbum").close(); if (guardar()) { limpiarResultado(); pintar(); avisar("Biblioteca vaciada", "ok"); } };

/* ---------- Copia de seguridad ---------- */
$("btnExportar").onclick = () => {
  marcar("copia"); const a = crear("a", { href: URL.createObjectURL(new Blob([JSON.stringify(bd)], { type: "application/json" })), download: `figuras-${new Date().toISOString().slice(0, 10)}.json` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$("btnImportar").onclick = () => $("archivoCopia").click();
$("archivoCopia").onchange = async e => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  try {
    const n = JSON.parse(await f.text());
    const bien = Array.isArray(n.albumes) && n.albumes.every(a => a.id && a.inventario && Array.isArray(a.formatos) && a.formatos.every(f => Array.isArray(f.firma) && f.zona && (f.plantilla || String(f.miniatura).startsWith("data:image/"))));
    if (!bien) throw 0;
    if (!await confirmar(`La copia tiene ${n.albumes.length} álbum(es) y reemplazará todos los datos actuales. ¿Continuar?`)) return;
    bd = { version: 1, modo: "agregar", ...n }; rasgosDe.clear(); guardar(); limpiarResultado(); pintar(); prepararFormatos();
  } catch { avisar("Ese archivo no es una copia válida."); }
};
function arrancar() {
pintar();
prepararFormatos();
// Pantalla de inicio: dura poco y se puede saltar con un toque.
{
  const sp = $("splash");
  let listo = false;
  const salir = () => {
    if (listo) return;
    listo = true; sp.classList.add("fuera"); setTimeout(() => sp.remove(), 400);
    if (hayEnlace()) abrirEnlace(); else if (!bd.visto) Tutorial.abrir();
  };
  sp.onclick = salir; setTimeout(salir, 2000);
}
}
