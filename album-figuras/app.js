// Álbum de figuras: reconoce el formato del reverso, lee el código y lleva el inventario local.
const CDN = "https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js";
const COINCIDENCIAS = 3;      // lecturas iguales seguidas para aceptar
const CONFIANZA_MIN = 60;     // confianza mínima del OCR (0 a 100)
const PARECIDO_MIN = 0.55;    // parecido mínimo del diseño para reconocer un formato (0 a 1)
const RETIRO_MS = 900;        // tiempo sin figura a la vista antes de poder contar otra igual
const CLAVE = "album-figuras";

const $ = id => document.getElementById(id);
const crear = (tag, props = {}, ...hijos) => { const e = Object.assign(document.createElement(tag), props); e.append(...hijos); return e; };
const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/* ---------- Datos ---------- */
let bd = { version: 1, albumes: [], activo: null, modo: "agregar" };
try { bd = JSON.parse(localStorage.getItem(CLAVE)) ?? bd; } catch { /* primera vez */ }
function guardar() {
  try { localStorage.setItem(CLAVE, JSON.stringify(bd)); return true; }
  catch { alert("No se pudo guardar: el almacenamiento está lleno o bloqueado. Exporta una copia desde Inventario."); return false; }
}
const album = () => bd.albumes.find(a => a.id === bd.activo);
const cantidad = c => album()?.inventario[c] ?? 0;
function sumar(codigo, n) {
  const inv = album().inventario, v = Math.max(0, (inv[codigo] ?? 0) + n);
  if (v) inv[codigo] = v; else delete inv[codigo];
  guardar(); pintarInventario();
}
const orientacion = asp => asp < 1 ? "Vertical" : "Horizontal";

// Código leído → código válido del álbum, o "".
function normalizar(texto, tipo) {
  const t = texto.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (tipo === "alfa") return t.length <= 8 && /\d/.test(t) ? t.replace(/^0+(?=\d)/, "") : "";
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
async function leerCodigo({ imagen, piezas }, tipo) {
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
  return normalizar(data.text, tipo);
}

/* ---------- Imagen ---------- */
// De una fuente (video o imagen) saca color reducido, gris medio y gris completo.
const lc = [0, 1, 2].map(() => document.createElement("canvas").getContext("2d", { willReadFrequently: true }));
function muestrear(fuente, sx, sy, sw, sh) {
  const a = (ctx, ancho) => {
    const k = Math.min(1, ancho / Math.max(sw, sh));
    ctx.canvas.width = Math.round(sw * k); ctx.canvas.height = Math.round(sh * k);
    ctx.drawImage(fuente, sx, sy, sw, sh, 0, 0, ctx.canvas.width, ctx.canvas.height);
    return ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
  };
  const chica = a(lc[0], 240), media = Vision.aGris(a(lc[1], 640)), plena = Vision.aGris(a(lc[2], 1600));
  return { chica, media, plena, w: sw, h: sh };
}
const escalar = (q, k) => q.map(p => [p[0] * k, p[1] * k]);
function detectar(m) {
  return Vision.buscarFiguras(m.chica).map(q => escalar(q, m.w / m.chica.width));
}
const zonaMovida = r => ({ ...r.formato.zona, x: r.formato.zona.x + r.dx, y: r.formato.zona.y + r.dy });

// Rasgos de cada formato, calculados desde su imagen de muestra.
const rasgosDe = new Map();
async function prepararFormatos() {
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
let flujo, audio, activo = false, enBucle = false, luz = false, guiaVertical = true, ultimaMuestra = null;
let candidato = "", iguales = 0, contado = "", vistoEn = 0, ultimoFormato = "";

async function abrirCamara() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Este navegador no permite usar la cámara. Abre la página con HTTPS en Chrome o Safari.");
  flujo = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
  video.srcObject = flujo;
  await video.play();
  const pista = flujo.getVideoTracks()[0], cap = pista.getCapabilities?.() ?? {};
  if (cap.focusMode?.includes("continuous")) pista.applyConstraints({ advanced: [{ focusMode: "continuous" }] }).catch(() => {});
  luz = false; $("btnLuz").setAttribute("aria-pressed", "false"); $("btnLuz").hidden = !cap.torch;
}
function cerrarCamara() { flujo?.getTracks().forEach(t => t.stop()); flujo = null; }

// Parte del video que se ve en pantalla (object-fit: cover).
function visible() {
  const W = video.clientWidth, H = video.clientHeight, k = Math.max(W / video.videoWidth, H / video.videoHeight);
  const w = W / k, h = H / k;
  return { x: (video.videoWidth - w) / 2, y: (video.videoHeight - h) / 2, w, h };
}
function marcoGuia(w, h) {
  const fs = album()?.formatos ?? [], f = fs.find(f => (f.aspecto < 1) === guiaVertical) ?? fs[0];
  let asp = f?.aspecto ?? .72;
  if ((asp < 1) !== guiaVertical) asp = 1 / asp;
  const alto = Math.min(h * .72, w * .84 / asp), ancho = alto * asp, x = (w - ancho) / 2, y = (h * .9 - alto) / 2;
  return [[x, y], [x + ancho, y], [x + ancho, y + alto], [x, y + alto]];
}
function dibujar(m, guia, q, zona, color) {
  const k = 700 / Math.max(m.w, m.h), c = capa.getContext("2d");
  capa.width = m.w * k; capa.height = m.h * k;
  const trazo = (p, col, guiones = []) => {
    c.beginPath(); p.forEach(([x, y], i) => c[i ? "lineTo" : "moveTo"](x * k, y * k)); c.closePath();
    c.setLineDash(guiones); c.lineWidth = 4; c.strokeStyle = col; c.stroke();
  };
  if (!q) return trazo(guia, "#ffffffb0", [14, 10]);
  trazo(q, color);
  if (zona) {
    const l = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], pt = (u, v) => l(l(q[0], q[1], u), l(q[3], q[2], u), v);
    trazo([pt(zona.x, zona.y), pt(zona.x + zona.w, zona.y), pt(zona.x + zona.w, zona.y + zona.h), pt(zona.x, zona.y + zona.h)], color);
  }
}
const decir = t => { if ($("estado").textContent !== t) $("estado").textContent = t; };

async function leerCuadro() {
  const v = visible(), m = muestrear(video, v.x, v.y, v.w, v.h);
  const guia = marcoGuia(m.w, m.h), figuras = detectar(m), figura = figuras[0], forzado = $("selFormato").value;
  ultimaMuestra = { m, figura, guia };
  const formatos = (album()?.formatos ?? []).filter(f => !forzado || f.id === forzado);
  const kM = m.media.w / m.w, kP = m.plena.w / m.w;
  const cands = [...figuras, guia].map(q => escalar(q, kM));
  const intento = formatos.length ? Vision.reconocer(m.media, cands, formatos.map(f => ({ ...f, rasgos: rasgosDe.get(f.id) })).sort((a, b) => (b.id === ultimoFormato) - (a.id === ultimoFormato)), forzado ? .35 : PARECIDO_MIN) : null;
  const r = intento?.aceptado ? intento : null;
  $("btnRegistrar").hidden = !!r;
  if (!r) {
    dibujar(m, guia, figura, null, "#ffffff");
    const pista = intento && intento.s > .3 ? `. Lo más parecido: ${intento.formato.nombre} (${Math.round(intento.s * 100)} %)` : "";
    decir(figura ? `Figura ${orientacion(Vision.aspecto(figura)).toLowerCase()} con formato no registrado${pista}` :
      formatos.length ? `Buscando una figura. Acércala hasta llenar el marco${pista}` : "Este álbum aún no tiene formatos. Enfoca un reverso y regístralo");
    if (Date.now() - vistoEn > RETIRO_MS) contado = "";
    candidato = ""; iguales = 0;
    return;
  }
  vistoEn = Date.now(); ultimoFormato = r.formato.id;
  const zona = zonaMovida(r);
  dibujar(m, guia, escalar(r.q, 1 / kM), zona, "#ffc83d");
  const giro = ["", ", girada 90°", ", de cabeza", ", girada 90°"][r.giro];
  const a = Vision.aislar(m.plena, escalar(r.q, kP / kM), zona, r.formato.aspecto);
  const codigo = a ? await leerCodigo(a, r.formato.tipo) : "";
  if (!activo) return;
  decir(`${orientacion(r.formato.aspecto)}${giro} · ${r.formato.nombre}${codigo ? "" : " · leyendo el número, mantén firme"}`);
  if (!codigo) { iguales = 0; return; }
  iguales = codigo === candidato ? iguales + 1 : 1;
  candidato = codigo;
  if (iguales >= COINCIDENCIAS && codigo !== contado) { contado = codigo; aceptar(codigo, r.formato); }
}

function aceptar(codigo, formato) {
  const antes = cantidad(codigo), agregar = bd.modo === "agregar", b = $("btnAccion");
  if (agregar) sumar(codigo, 1);
  $("resultado").className = "resultado " + (antes ? "repetida" : "nueva");
  $("codigo").textContent = codigo;
  $("veredicto").textContent = antes ? "Repetida" : "Nueva";
  const tienes = n => n ? `Tienes ${n}` : "No la tienes";
  $("detalle").textContent = agregar ? `Agregada. ${tienes(antes + 1)}` : tienes(antes);
  b.hidden = false; b.disabled = false; b.textContent = agregar ? "Deshacer" : "Agregar";
  const idAlbum = bd.activo;
  b.onclick = () => {
    if (bd.activo !== idAlbum) return;
    sumar(codigo, agregar ? -1 : 1);
    $("detalle").textContent = `${agregar ? "Deshecho" : "Agregada"}. ${tienes(cantidad(codigo))}`;
    b.disabled = true;
  };
  navigator.vibrate?.(antes ? [50, 60, 50] : 80);
  if (audio) (antes ? [420, 420] : [1100]).forEach((f, i) => {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * .14;
    o.frequency.value = f; g.gain.value = .12; o.connect(g).connect(audio.destination); o.start(t); o.stop(t + .09);
  });
}
function limpiarResultado() {
  $("resultado").className = "resultado"; $("codigo").textContent = "—"; $("veredicto").textContent = "Sin lecturas";
  $("detalle").textContent = ""; $("btnAccion").hidden = true; contado = candidato = ""; iguales = 0;
}

async function bucle() {
  if (enBucle) return;
  enBucle = true;
  try { while (activo) { if (video.videoWidth) await leerCuadro(); await new Promise(r => setTimeout(r, 50)); } }
  catch (e) { console.error(e); pausar("La lectura se detuvo. Toca Reanudar para continuar."); }
  finally { enBucle = false; }
}
function pausar(t = "En pausa") { activo = false; video.pause(); $("btnPausa").textContent = "Reanudar"; decir(t); }
async function reanudar() {
  try { if (!flujo?.active) await abrirCamara(); else await video.play(); } catch (e) { return decir(mensajeError(e)); }
  candidato = ""; iguales = 0; activo = true; $("btnPausa").textContent = "Pausar"; bucle();
}
const mensajeError = e => ({
  NotAllowedError: "No hay permiso para usar la cámara. Actívalo en los ajustes del navegador para este sitio.",
  NotFoundError: "No se encontró ninguna cámara.",
  NotReadableError: "Otra aplicación está usando la cámara. Ciérrala e inténtalo de nuevo."
})[e.name] ?? e.message ?? "No se pudo iniciar.";

$("btnIniciar").onclick = async () => {
  if (!album()) return editarAlbum(null);
  const b = $("btnIniciar"); b.disabled = true; $("error").textContent = "";
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    audio ??= AC ? new AC() : null; audio?.resume();
    navigator.storage?.persist?.();
    b.textContent = "Abriendo cámara…"; await abrirCamara();
    b.textContent = "Cargando lector…"; await prepararOCR();
    $("inicio").hidden = true; $("barra").hidden = false;
    await reanudar();
  } catch (e) { console.error(e); cerrarCamara(); $("error").textContent = mensajeError(e); }
  finally { b.disabled = false; b.textContent = "Activar cámara"; }
};
$("btnPausa").onclick = () => activo ? pausar() : reanudar();
$("btnGuia").onclick = () => { guiaVertical = !guiaVertical; };
$("btnLuz").onclick = async () => {
  try { await flujo.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: !luz }] }); luz = !luz; $("btnLuz").setAttribute("aria-pressed", luz); }
  catch { decir("No se pudo cambiar la linterna."); }
};
let volver = false;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { volver = activo; if (activo) { pausar(); cerrarCamara(); } } else if (volver) reanudar();
});

/* ---------- Registro de formatos ---------- */
const editor = $("editor"), ec = editor.getContext("2d");
let ed = null; // { foto, q, paso, giro, zona, asp, analisis }
let reanudarLuego = false;

function abrirEditor(foto, q) {
  reanudarLuego = activo; if (activo) pausar();
  ed = { foto, q, giro: 0, zona: null };
  $("fNombre").value = "";
  if (!$("dFormato").open) $("dFormato").showModal();
  paso(1);
}
function cerrarEditor() { $("dFormato").close(); }
$("dFormato").addEventListener("close", () => { ed = null; if (reanudarLuego && !$("vEscanear").hidden) reanudar(); reanudarLuego = false; });

function paso(n) {
  ed.paso = n;
  $("ePaso1").hidden = n !== 1; $("ePaso2").hidden = n !== 2;
  $("eTitulo").textContent = n === 1 ? "Ajusta las esquinas" : "Marca el número";
  $("eAyuda").textContent = n === 1 ? "Arrastra los cuatro puntos hasta las esquinas de la figura." : "Gira la figura hasta que se lea derecha. Luego arrastra un recuadro que cubra solo el número.";
  if (n === 2) enderezarMuestra();
  pintarEditor();
}
function enderezarMuestra() {
  const { foto } = ed, m = ed.m ??= muestrear(foto, 0, 0, foto.width, foto.height);
  ed.qr = Vision.girar(ed.q, ed.giro); ed.asp = Vision.aspecto(ed.qr); ed.zona = null; ed.analisis = null;
  const L = 700, w = Math.round(ed.asp < 1 ? L * ed.asp : L), h = Math.round(ed.asp < 1 ? L : L / ed.asp);
  const g = Vision.enderezar(m.plena, escalar(ed.qr, m.plena.w / m.w), w, h), im = new ImageData(w, h);
  for (let i = 0; i < g.d.length; i++) { im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = g.d[i]; im.data[i * 4 + 3] = 255; }
  ed.recta = document.createElement("canvas"); ed.recta.width = w; ed.recta.height = h; ed.recta.getContext("2d").putImageData(im, 0, 0);
  $("eGuardar").disabled = true; $("eLectura").textContent = `Orientación: ${orientacion(ed.asp).toLowerCase()}. Falta marcar el número.`;
}
function pintarEditor() {
  const base = ed.paso === 1 ? ed.foto : ed.recta, k = Math.min(900 / Math.max(base.width, base.height), 1);
  editor.width = base.width * k; editor.height = base.height * k; editor.style.maxHeight = "46dvh";
  ec.drawImage(base, 0, 0, editor.width, editor.height);
  ec.strokeStyle = "#ffc83d"; ec.fillStyle = "#ffc83d"; ec.lineWidth = 5;
  if (ed.paso === 1) {
    ec.beginPath(); ed.q.forEach(([x, y], i) => ec[i ? "lineTo" : "moveTo"](x * k, y * k)); ec.closePath(); ec.stroke();
    for (const [x, y] of ed.q) { ec.beginPath(); ec.arc(x * k, y * k, 18, 0, 7); ec.globalAlpha = .7; ec.fill(); ec.globalAlpha = 1; }
  } else if (ed.zona) { const z = ed.zona; ec.strokeRect(z.x * editor.width, z.y * editor.height, z.w * editor.width, z.h * editor.height); }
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
  if (ed.paso === 1) ed.q[arrastre] = [p[0] * ed.foto.width, p[1] * ed.foto.height];
  else ed.zona = { x: Math.min(p[0], arrastre[0]), y: Math.min(p[1], arrastre[1]), w: Math.abs(p[0] - arrastre[0]), h: Math.abs(p[1] - arrastre[1]) };
  pintarEditor();
};
editor.onpointerup = editor.onpointercancel = () => { arrastre = null; if (ed?.paso === 2 && ed.zona) analizar(); };

// Lee la muestra con el mismo proceso de la cámara y describe sus características.
async function analizar() {
  const actual = ed, z = ed.zona, sal = $("eLectura");
  if (z.w < .02 || z.h < .02) { ed.zona = null; $("eGuardar").disabled = true; return pintarEditor(); }
  sal.textContent = "Leyendo el número…"; $("eGuardar").disabled = true;
  const tipo = $("fTipo").value;
  let codigo = "", a = null;
  try {
    await prepararOCR();
    a = Vision.aislar(ed.m.plena, escalar(ed.qr, ed.m.plena.w / ed.m.w), z, ed.asp);
    if (a) codigo = await leerCodigo(a, tipo);
  } catch (e) { console.error(e); sal.textContent = mensajeError(e); return; }
  if (ed !== actual || ed.zona !== z) return;
  const cx = z.x + z.w / 2, cy = z.y + z.h / 2, tercio = (v, n) => n[v < .36 ? 0 : v > .64 ? 2 : 1];
  const vert = tercio(cy, ["arriba", "al centro", "abajo"]), hor = tercio(cx, ["a la izquierda", "", "a la derecha"]);
  const lugar = vert === "al centro" && hor ? hor : [vert, hor || (vert === "al centro" ? "" : "al centro")].filter(Boolean).join(" ");
  $("fDescripcion").value = `${orientacion(ed.asp)}. Número ${lugar}` + (a ? `, ${a.claro ? "claro sobre fondo oscuro" : "oscuro sobre fondo claro"}${a.marco ? ", dentro de un círculo o recuadro" : ""}` : "") + ".";
  if (!$("fNombre").value) $("fNombre").value = `${orientacion(ed.asp)}, ${lugar}`;
  sal.textContent = codigo ? `Se leyó: ${codigo}. Si no es correcto, ajusta el recuadro.` : "No se pudo leer el número. Ajusta el recuadro, dejando dentro solo el número, o usa una imagen más nítida.";
  $("eGuardar").disabled = !codigo;
}
$("fTipo").onchange = () => ed?.zona && analizar();
$("eCancelar").onclick = cerrarEditor;
$("eCompleta").onclick = () => { const { width: w, height: h } = ed.foto; ed.q = [[0, 0], [w, 0], [w, h], [0, h]]; paso(2); };
$("eSeguir").onclick = () => paso(2);
$("eVolver").onclick = () => paso(1);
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
  prepararFormatos(); $("fNombre").value = ""; pintar(); cerrarEditor();
};
$("btnRegistrar").onclick = () => {
  if (!ultimaMuestra) return;
  const { m, figura, guia } = ultimaMuestra, foto = document.createElement("canvas");
  foto.width = lc[2].canvas.width; foto.height = lc[2].canvas.height; foto.getContext("2d").drawImage(lc[2].canvas, 0, 0);
  abrirEditor(foto, escalar(figura ?? guia, foto.width / m.w));
};
$("btnSubir").onclick = () => album() ? $("archivoMuestra").click() : editarAlbum(null);
$("archivoMuestra").onchange = async e => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  try {
    const b = await createImageBitmap(f, { imageOrientation: "from-image" }), k = Math.min(1, 1600 / Math.max(b.width, b.height));
    const foto = document.createElement("canvas"); foto.width = b.width * k; foto.height = b.height * k; foto.getContext("2d").drawImage(b, 0, 0, foto.width, foto.height);
    const { width: w, height: h } = foto, i = .03;
    abrirEditor(foto, detectar(muestrear(foto, 0, 0, w, h))[0] ?? [[w * i, h * i], [w * (1 - i), h * i], [w * (1 - i), h * (1 - i)], [w * i, h * (1 - i)]]);
  } catch (err) { console.error(err); alert("No se pudo abrir esa imagen."); }
};

/* ---------- Álbumes ---------- */
let editando = null;
function editarAlbum(a) {
  editando = a;
  $("tituloAlbum").textContent = a ? "Editar álbum" : "Nuevo álbum";
  $("aNombre").value = a?.nombre ?? (bd.albumes.length ? "" : "Caballeros del Zodiaco");
  $("aTotal").value = a?.total ?? ""; $("aBorrar").hidden = !a;
  $("dAlbum").showModal();
}
$("fAlbum").onsubmit = () => {
  const nombre = $("aNombre").value.trim() || "Sin nombre", total = +$("aTotal").value || null;
  if (editando) Object.assign(editando, { nombre, total });
  else { const a = { id: nuevoId(), nombre, total, formatos: [], inventario: {} }; bd.albumes.push(a); bd.activo = a.id; limpiarResultado(); }
  guardar(); pintar();
};
$("aCancelar").onclick = () => $("dAlbum").close();
$("aBorrar").onclick = () => {
  if (!confirm(`¿Eliminar "${editando.nombre}" con sus formatos e inventario? No se puede deshacer.`)) return;
  bd.albumes = bd.albumes.filter(a => a !== editando); bd.activo = bd.albumes[0]?.id ?? null;
  guardar(); limpiarResultado(); pintar(); $("dAlbum").close();
};
$("btnNuevoAlbum").onclick = () => editarAlbum(null);
$("btnAlbum").onclick = () => editarAlbum(album());
$("selAlbum").onchange = e => { bd.activo = e.target.value; guardar(); limpiarResultado(); pintar(); };
$("modo").onchange = e => { bd.modo = e.target.value; guardar(); };

/* ---------- Vistas ---------- */
const orden = (a, b) => a.localeCompare(b, "es", { numeric: true });
function codigos() {
  const a = album(); if (!a) return [];
  return [...new Set([...Array.from({ length: a.total ?? 0 }, (_, i) => String(i + 1)), ...Object.keys(a.inventario)])].sort(orden);
}
const filtrados = () => { const f = $("filtro").value; return codigos().filter(c => f === "todas" || (f === "faltan" ? !cantidad(c) : cantidad(c) > 1)); };
function pintarInventario() {
  const a = album(), inv = Object.values(a?.inventario ?? {}), rep = inv.reduce((s, n) => s + n - 1, 0);
  const cifra = (n, t) => crear("div", {}, crear("b", { textContent: n }), crear("span", { textContent: t }));
  $("cifras").replaceChildren(cifra(inv.length + (a?.total ? ` de ${a.total}` : ""), "distintas"), cifra(rep, "repetidas"),
    ...(a?.total ? [cifra(codigos().filter(c => !cantidad(c)).length, "faltan")] : []));
  const lista = filtrados();
  $("rejilla").replaceChildren(...(lista.length ? lista.map(c => {
    const n = cantidad(c), b = crear("button", { className: n ? "tengo" : "", ariaLabel: `${c}: ${n}` }, c);
    if (n > 1) b.append(crear("small", { textContent: "×" + n }));
    b.onclick = () => {
      const r = prompt(`Figura ${c}: ¿cuántas tienes?`, n);
      if (r !== null && /^\d{1,3}$/.test(r.trim())) sumar(c, +r - n);
    };
    return b;
  }) : [crear("p", { textContent: a ? "No hay figuras en esta lista." : "Crea un álbum para empezar." })]));
}
function pintar() {
  const a = album();
  $("selAlbum").replaceChildren(...(bd.albumes.length ? bd.albumes.map(x => crear("option", { value: x.id, textContent: x.nombre, selected: x === a })) : [crear("option", { textContent: "Sin álbumes" })]));
  $("btnAlbum").disabled = !a; $("modo").value = bd.modo;
  $("selFormato").replaceChildren(crear("option", { value: "", textContent: "Automático" }), ...(a?.formatos ?? []).map(f => crear("option", { value: f.id, textContent: f.nombre })));
  $("listaFormatos").replaceChildren(...(a?.formatos ?? []).map(f => {
    const quitar = crear("button", { textContent: "Quitar" });
    quitar.onclick = () => { if (confirm(`¿Quitar el formato "${f.nombre}"? El inventario no cambia.`)) { a.formatos = a.formatos.filter(x => x !== f); guardar(); pintar(); } };
    return crear("li", {}, crear("img", { src: f.miniatura, alt: "" }), crear("div", {}, crear("strong", { textContent: f.nombre }), crear("p", { textContent: f.descripcion }), ...(f.muestra ? [] : [crear("p", { className: "aviso", textContent: "Guardado con la versión anterior. Quítalo y regístralo de nuevo para que se reconozca mejor." })])), quitar);
  }));
  pintarInventario();
}
$("filtro").onchange = pintarInventario;
$("btnCopiar").onclick = async () => {
  const b = $("btnCopiar"), f = $("filtro"), t = `${album()?.nombre ?? ""} · ${f.selectedOptions[0].text}: ` + filtrados().map(c => f.value !== "faltan" && cantidad(c) > 1 ? `${c} (×${cantidad(c)})` : c).join(", ");
  try { await navigator.clipboard.writeText(t); b.textContent = "Copiada"; } catch { b.textContent = "No se pudo"; }
  setTimeout(() => b.textContent = "Copiar lista", 1300);
};
$("fManual").onsubmit = e => {
  e.preventDefault();
  if (!album()) return editarAlbum(null);
  const v = $("manual").value, c = normalizar(v, /[a-z]/i.test(v) ? "alfa" : "num");
  if (!c) return alert("Ese código no es válido para este álbum.");
  sumar(c, 1); $("manual").value = "";
};
document.querySelectorAll("nav button").forEach(b => b.onclick = () => {
  document.querySelectorAll("nav button").forEach(x => x === b ? x.setAttribute("aria-current", "page") : x.removeAttribute("aria-current"));
  for (const v of ["Escanear", "Inventario", "Formatos"]) $("v" + v).hidden = v !== b.dataset.v;
  if (b.dataset.v !== "Escanear" && activo) pausar();
});

/* ---------- Copia de seguridad ---------- */
$("btnExportar").onclick = () => {
  const a = crear("a", { href: URL.createObjectURL(new Blob([JSON.stringify(bd)], { type: "application/json" })), download: `figuras-${new Date().toISOString().slice(0, 10)}.json` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$("btnImportar").onclick = () => $("archivoCopia").click();
$("archivoCopia").onchange = async e => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  try {
    const n = JSON.parse(await f.text());
    const bien = Array.isArray(n.albumes) && n.albumes.every(a => a.id && a.inventario && Array.isArray(a.formatos) && a.formatos.every(f => Array.isArray(f.firma) && f.zona && String(f.miniatura).startsWith("data:image/")));
    if (!bien) throw 0;
    if (!confirm(`La copia tiene ${n.albumes.length} álbum(es) y reemplazará todos los datos actuales. ¿Continuar?`)) return;
    bd = { version: 1, modo: "agregar", ...n }; rasgosDe.clear(); guardar(); limpiarResultado(); pintar(); prepararFormatos();
  } catch { alert("Ese archivo no es una copia válida."); }
};
pintar();
prepararFormatos();
