// Intercambios sin servidor: el álbum, las solicitudes y las respuestas viajan dentro de enlaces.
const nombreAlbum = a => a.plantilla ? "@" + a.plantilla : a.nombre;
const nombreReal = n => PLANTILLAS.find(p => "@" + p.id === n)?.nombre ?? n;
const buscarAlbum = n => bd.albumes.find(a => n.startsWith("@") ? a.plantilla === n.slice(1) : a.nombre.trim().toLowerCase() === n.trim().toLowerCase());
const miNombre = () => bd.perfil?.nombre || "Coleccionista";
/* La misma figura puede estar en varios cambios a la vez: gana quien la cambie primero.
   Nada se bloquea; cada figura se marca según lo que pasó con ella en los demás. */
const VENCE = 7 * 864e5; // días de espera antes de marcar una propuesta como sin respuesta
const abierta = s => ["pendiente", "aceptada", "vencida"].includes(s.estado);
const otros = (a, c, lado, menos) => (bd.solicitudes ?? []).filter(s => s !== menos && abierta(s) && s[lado].includes(c) && buscarAlbum(s.album) === a);
const conseguida = (a, c) => a.inventario[c] > 0 || (a.temporal ?? []).some(x => x.c === c);
// Marca de una figura dentro de un cambio abierto: [clase, símbolo, explicación] o null.
function marca(a, c, lado, s) {
  if (!a || !abierta(s)) return null;
  if (s.idas?.includes(c)) return ["ida", "✕", lado === "recibo" ? `${s.nombre} ya la cambió con otra persona` : `${s.nombre} ya la consiguió con otra persona`];
  if (lado === "recibo") return conseguida(a, c) ? ["hecha", "✓", "Ya la conseguiste"] : otros(a, c, lado, s).length ? ["varias", "⇄", "Pedida a otras personas"] : null;
  if (!(a.inventario[c] > 0)) return ["fuera", "✕", "Ya la cambiaste o no la tienes"];
  if (a.inventario[c] === 1) return ["unica", "1", "Es tu única copia"];
  return otros(a, c, lado, s).length ? ["varias", "⇄", "Ofrecida a otras personas"] : null;
}
const resueltas = (a, s) => ({ recibo: s.recibo.filter(c => marca(a, c, "recibo", s)?.[0] === "hecha"), doy: s.doy.filter(c => ["fuera", "unica"].includes(marca(a, c, "doy", s)?.[0])) });
// Figuras de este cambio que de mi lado ya no van. s.idas guarda las que la otra persona avisó; s.avisado, las que yo le avisé.
const misIdas = s => { const a = buscarAlbum(s.album); if (!a || !abierta(s)) return []; const q = resueltas(a, s); return [...q.recibo, ...q.doy].sort(orden); };
const faltaAvisar = s => /^[0-9a-f]{10}$/.test(s.id) && (s.dir === "env" || s.estado === "aceptada") && misIdas(s).join() !== (s.avisado ?? "");
const repetidas = a => Object.entries(a.inventario).filter(([, n]) => n > 1).map(([c, n]) => ({ c, n: n - 1 })).sort((x, y) => orden(x.c, y.c));
function vencer() { let n = 0; for (const s of bd.solicitudes ?? []) if (s.dir === "env" && s.estado === "pendiente" && Date.now() - s.t > VENCE) { s.estado = "vencida"; n++; } if (n) guardar(); }
const base = () => location.origin + location.pathname;
const aB64 = b => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const deB64 = t => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const enc = encodeURIComponent, texto = (t, n) => decodeURIComponent(t).replace(/[\u0000-\u001f]/g, "").slice(0, n);
function seleccionar(a) { if (a !== album()) { bd.activo = a.id; guardar(); limpiarResultado(); pintar(); } }

/* ---------- Enlaces compactos ----------
   Todo va en bytes: tipo, datos y un byte de control para detectar enlaces cortados. */
class Bytes {
  constructor(b = []) { this.b = b; this.i = 0; }
  n(v) { while (v > 127) { this.b.push(v & 127 | 128); v >>>= 7; } this.b.push(v); return this; }
  t(v) { const u = new TextEncoder().encode(v); this.n(u.length); this.b.push(...u); return this; }
  ln() { let v = 0, k = 0, x; do { if (this.i >= this.b.length || k > 21) throw 0; x = this.b[this.i++]; v |= (x & 127) << k; k += 7; } while (x > 127); return v; }
  lt(max) { const n = this.ln(); if (n > max * 4 || this.i + n > this.b.length) throw 0; this.i += n; return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(this.b.slice(this.i - n, this.i))).replace(/[\u0000-\u001f]/g, "").slice(0, max); }
}
const control = b => b.reduce((s, x) => (s * 31 + x) & 255, 7);
const cerrarEnlace = w => `${base()}#${aB64(new Uint8Array([...w.b, control(w.b)]))}`;
function abrirBytes(t) { const b = [...deB64(t)]; if (b.length < 4 || control(b.slice(0, -1)) !== b.at(-1)) throw 0; return new Bytes(b.slice(0, -1)); }
const TIPO = { cambio: 11, solicitud: 12, respuesta: 13, aviso: 14 }, DIA = 864e5;
function escribirAlbum(w, a) { w.t(nombreAlbum(a)).n(a.total ?? 0); const x = aparte(a); w.n(x.length); for (const t of x) w.t(t.prefijo).n(t.cantidad); return esperados(a); }
function leerAlbum(w) {
  const nombre = w.lt(60), total = w.ln(), k = w.ln(), tipos = []; if (!nombre || total > 2000 || k > 30) throw 0;
  for (let i = 0; i < k; i++) { const prefijo = w.lt(4), cantidad = w.ln(); if (!/^[A-Z]{1,4}$/.test(prefijo) || cantidad < 1 || cantidad > 300) throw 0; tipos.push({ modo: "aparte", prefijo, cantidad }); }
  return { nombre, total, lista: esperados({ total, tipos }) };
}
// Estado de cada figura: 0 falta, 1 la tiene, 2 tiene repetida. Se guarda de la forma que ocupe menos.
function empacar(e) {
  const a = [0], b = [1];
  for (let i = 0; i < e.length; i += 5) { let v = 0; for (let j = 4; j >= 0; j--) v = v * 3 + (e[i + j] ?? 0); a.push(v); }
  for (let i = 0; i < e.length;) { let n = 1; while (n < 64 && e[i + n] === e[i]) n++; b.push(e[i] << 6 | n - 1); i += n; }
  return b.length < a.length ? b : a;
}
function desempacar(b, largo) {
  const e = [];
  for (const v of b.slice(1)) if (b[0] === 0) { let x = v; for (let j = 0; j < 5; j++) { e.push(x % 3); x = x / 3 | 0; } } else for (let n = (v & 63) + 1; n; n--) e.push(v >> 6);
  if (e.length < largo || e.length > largo + 4 || e.some(x => x > 2)) throw 0; return e.slice(0, largo);
}

/* ---------- Código del álbum (QR y enlace) ---------- */
function enlaceCambio(a = album()) {
  const w = new Bytes([TIPO.cambio]).t(bd.perfil?.nombre ?? "").n(Math.floor(Date.now() / DIA)), l = escribirAlbum(w, a);
  w.b.push(...empacar(l.map(c => !a.inventario[c] ? 0 : a.inventario[c] > 1 ? 2 : 1)));
  return cerrarEnlace(w);
}
function leerCompacto(w) {
  const persona = w.lt(30), dia = w.ln(), a = leerAlbum(w), e = desempacar(w.b.slice(w.i), a.lista.length); if (!a.total) throw 0;
  return { nombre: a.nombre, total: a.total, lista: new Set(a.lista), tengo: new Set(a.lista.filter((_, i) => e[i])), rep: a.lista.filter((_, i) => e[i] === 2), persona, dias: Math.max(0, Math.floor(Date.now() / DIA) - dia) };
}
// Enlaces de versiones anteriores.
function leerCambio(t) {
  try {
    let p = t.split("#cambio=")[1].split("~");
    if (p[0] === "1") p = ["2", p[1], p[2], "", p[3], p[4], ""]; // enlaces de versiones anteriores
    const total = +p[2];
    if (p[0] !== "2" || !Number.isInteger(total) || total < 1 || total > 2000) return null;
    const extra = p[3] ? p[3].split("_").map(x => { const [, a, n] = /^([A-Z]{1,4})\.(\d{1,3})$/.exec(x); return { modo: "aparte", prefijo: a, cantidad: +n }; }) : [];
    const lista = esperados({ total, tipos: extra }), tengo = deB64(p[4]), rep = deB64(p[5]);
    if (tengo.length !== Math.ceil(lista.length / 8) || rep.length !== tengo.length) return null;
    const saca = b => lista.filter((_, i) => b[i >> 3] >> (i & 7) & 1);
    return { nombre: texto(p[1], 60), total, lista: new Set(lista), tengo: new Set(saca(tengo)), rep: saca(rep), persona: texto(p[6] ?? "", 30) };
  } catch { return null; }
}

/* ---------- Pantalla ---------- */
let tabCambio = "rep";
function verTab(t) {
  tabCambio = t;
  const l = [...document.querySelectorAll("#tabsCambio button")], i = l.findIndex(b => b.dataset.t === t), antes = l.findIndex(b => b.getAttribute("aria-pressed") === "true");
  l.forEach(b => b.setAttribute("aria-pressed", b.dataset.t === t));
  for (const x of ["rep", "qr", "sol"]) $("c-" + x).hidden = x !== t;
  if (i !== antes) entrar($("c-" + t), i - antes);
  if (t === "qr") pintarQR();
}
document.querySelectorAll("#tabsCambio button").forEach(b => b.onclick = () => verTab(b.dataset.t));
const porAtender = s => (s.dir === "rec" && s.estado === "pendiente") || s.estado === "aceptada" || faltaAvisar(s);
const insignia = ([clase, simbolo, t]) => crear("i", { className: `insignia ${clase}`, textContent: simbolo, title: t, ariaLabel: t });
const vacio = t => crear("p", { className: "glass tarjeta", textContent: t });
function pintarCambiar() {
  vencer();
  $("repAlbumes").replaceChildren(...(bd.albumes.length ? bd.albumes.map(a => {
    const l = repetidas(a), d = crear("details", { className: "glass tarjeta repAlbum", open: a === album() });
    d.append(crear("summary", {}, `${a.nombre} (${l.reduce((s, x) => s + x.n, 0)})`));
    if (!l.length) { d.append(crear("p", { textContent: "Todavía no tienes repetidas en este álbum." })); return d; }
    const boton = (t, f, c = "") => crear("button", { textContent: t, className: c, onclick: f });
    d.append(crear("div", { className: "fichas" }, ...l.map(x => { const n = otros(a, x.c, "doy").length, e = crear("span", { textContent: x.n > 1 ? `${x.c} ×${x.n}` : x.c }); if (n) e.append(insignia(["varias", n, `Ofrecida en ${n} ${n === 1 ? "cambio" : "cambios"}`])); return e; })), ...(l.some(x => otros(a, x.c, "doy").length) ? [crear("p", { className: "nota", textContent: "El número indica en cuántos cambios abiertos la ofreces." })] : []),
      crear("div", { className: "fila" },
        boton("WhatsApp", () => { seleccionar(a); abrirCompartir("repetidas"); }, "principal"),
        boton("Copiar", async e => copiar(`*${a.nombre}*\n\nTengo repetidas (${l.length}): ${l.map(x => x.n > 1 ? `${x.c} (×${x.n})` : x.c).join(", ")}`)),
        boton("Código QR", () => { seleccionar(a); verTab("qr"); })));
    return d;
  }) : [vacio("Agrega un álbum en Inicio para empezar.")]));
  const sol = bd.solicitudes ?? [], porVer = sol.filter(porAtender).length;
  $("nSol").hidden = !porVer; $("nSol").textContent = porVer; pintarGlobos();
  const fecha = t => new Date(t).toLocaleDateString("es", { day: "numeric", month: "short" });
  const E = { pendiente: ["t-falta", "Pendiente"], aceptada: ["t-falta", "Por validar"], hecha: ["t-ok", "Completada"], rechazada: ["t-error", "Rechazada"], cancelada: ["t-error", "Cancelada"], vencida: ["t-falta", "Sin respuesta"] };
  $("solLista").replaceChildren(...(sol.length ? sol.map(s => {
    const [c, t] = E[s.estado], al = buscarAlbum(s.album), q = [...new Set([...misIdas(s), ...(al && abierta(s) ? s.idas ?? [] : [])])].sort(orden), R = s.real, b = crear("button", { className: "glass sol" }, crear("div", { className: "inicial", textContent: s.nombre.charAt(0).toUpperCase() }),
      crear("div", {}, crear("strong", { textContent: s.dir === "rec" ? `${s.nombre} te propone un cambio` : `Tu propuesta a ${s.nombre}` }), crear("small", { textContent: `${nombreReal(s.album)}. ${R ? `Recibiste ${R.recibo.length} de ${s.recibo.length}, entregaste ${R.doy.length} de ${s.doy.length}` : `Recibes ${s.recibo.length}, entregas ${s.doy.length}`}. ${fecha(s.t)}` }), ...(q.length ? [crear("small", { className: "t-falta", textContent: `Ya no ${q.length === 1 ? "va" : "van"}: ${q.join(", ")}${faltaAvisar(s) ? ". Falta avisarle" : ""}` })] : [])), crear("em", { className: c, textContent: t }));
    b.onclick = () => verSolicitud(s); return b;
  }) : [vacio("No hay solicitudes. Escanea el código de otra persona o abre su enlace para proponerle un cambio.")]));
  const h = bd.cambios ?? [];
  $("cambLista").replaceChildren(...(h.length ? h.slice(0, 30).map(x => crear("details", { className: "glass tarjeta" }, crear("summary", {}, `${x.nombre}, ${fecha(x.t)}`), crear("p", { textContent: `${nombreReal(x.album)}` }),
    crear("p", { textContent: `Recibiste: ${x.recibo.join(", ") || "ninguna"}` }), crear("p", { textContent: `Entregaste: ${x.doy.join(", ") || "ninguna"}` }))) : [vacio("Aquí quedarán los cambios que registres.")]));
  if (tabCambio === "qr") pintarQR();
}
const script = src => new Promise((ok, mal) => { if (document.querySelector(`script[src="${src}"]`)?.dataset.ok) return ok(); const s = crear("script", { src }); s.onload = () => { s.dataset.ok = 1; ok(); }; s.onerror = () => { s.remove(); mal(new Error("No se pudo cargar el módulo de códigos QR.")); }; document.head.append(s); });
async function pintarQR() {
  const a = album(), bien = !!a?.total;
  $("qrNombre").textContent = miNombre(); $("qrAlbum").textContent = a?.nombre ?? "Sin álbum seleccionado";
  $("qrSinTotal").hidden = bien; $("qrMio").hidden = !bien; $("btnEnlace").disabled = !bien; $("btnQrGrande").hidden = !bien;
  if (!bien || $("vCambiar").hidden) return;
  try {
    await script("lib/qrcode.js");
    const q = qrcode(0, "L"); q.addData(enlaceCambio()); q.make();
    const n = q.getModuleCount(); for (const c of [$("qrMio"), $("qrGrande")]) { const e = Math.max(4, Math.floor(900 / (n + 8))), x = c.getContext("2d");
    c.width = c.height = (n + 8) * e; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.fillStyle = "#000";
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (q.isDark(i, j)) x.fillRect((j + 4) * e, (i + 4) * e, e, e); }
  } catch (err) { console.error(err); avisar(err.message); }
}
async function copiar(t) { try { await navigator.clipboard.writeText(t); avisar("Copiado. Ya puedes pegarlo en WhatsApp", "ok"); } catch { avisar("No se pudo copiar. Usa el botón de WhatsApp"); } }

$("btnQrGrande").onclick = () => { $("qNombre").textContent = miNombre(); $("qAlbum").textContent = album().nombre; $("dQR").showModal(); };
$("btnGuiaCambio").onclick = $("btnAyudaCambio").onclick = () => Tutorial.abrir("cambio");

/* ---------- Enviar un enlace ---------- */
const whatsapp = t => window.open("https://wa.me/?text=" + enc(t), "_blank", "noopener");
function ofrecerEnlace(titulo, ayuda, t) {
  $("hTitulo").textContent = titulo; $("hAyuda").textContent = ayuda; $("hTexto").value = t; $("hOtras").hidden = !navigator.share;
  $("dEnlace").showModal(); marcar("compartir");
}
$("hWhats").onclick = () => whatsapp($("hTexto").value);
$("hOtras").onclick = () => navigator.share({ text: $("hTexto").value }).catch(() => {});
$("hCopiar").onclick = () => copiar($("hTexto").value);
$("hCerrar").onclick = () => $("dEnlace").close();
$("btnEnlace").onclick = () => ofrecerEnlace("Enlace para intercambiar", "Quien lo abra verá qué tienes, qué te falta y qué pueden cambiar.", `¿Cambiamos figuras de ${album().nombre}? Mira qué te sirve:\n${enlaceCambio()}`);

/* ---------- Escanear el código de otra persona ---------- */
function verCambio(p) { for (const x of ["leer", "res"]) $("k-" + x).hidden = x !== p; if (p !== "leer") pararQR(); $("dCambio").scrollTop = 0; }
let qrFlujo = null;
function pararQR() { qrFlujo?.getTracks().forEach(t => t.stop()); qrFlujo = null; }
$("kEscanear").onclick = async () => {
  if (!album()) return editarAlbum(null);
  verCambio("leer"); if (!$("dCambio").open) $("dCambio").showModal();
  poner($("kEstado"), "Apunta al código QR de la otra persona", "falta");
  try {
    let lee;
    if (globalThis.BarcodeDetector && (await BarcodeDetector.getSupportedFormats()).includes("qr_code")) { const d = new BarcodeDetector({ formats: ["qr_code"] }); lee = async c => (await d.detect(c))[0]?.rawValue; }
    else { await script("lib/jsQR.js"); lee = async (c, x) => jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height)?.data; }
    const mio = qrFlujo = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } } });
    if ($("k-leer").hidden || !$("dCambio").open) return pararQR();
    const v = $("kVideo"); v.srcObject = mio; await v.play();
    const c = document.createElement("canvas"), x = c.getContext("2d", { willReadFrequently: true });
    while (qrFlujo === mio) {
      if (v.videoWidth) {
        const k = Math.min(1, 900 / Math.max(v.videoWidth, v.videoHeight)); c.width = v.videoWidth * k; c.height = v.videoHeight * k; x.drawImage(v, 0, 0, c.width, c.height);
        const t = await lee(c, x);
        if (t && qrFlujo === mio) { if (esEnlace(t)) { pararQR(); $("dCambio").close(); return procesarEnlace(t); } poner($("kEstado"), "Ese QR no es de Álbum de figuras", "error"); }
      }
      await new Promise(r => setTimeout(r, 120));
    }
  } catch (e) { console.error(e); pararQR(); poner($("kEstado"), mensajeError(e), "error"); }
};
$("kCerrar").onclick = () => $("dCambio").close();
$("dCambio").addEventListener("close", pararQR);

/* ---------- Comparar y proponer ---------- */
let cambio = null;
function comparar(d) {
  const a = buscarAlbum(d.nombre), nombre = nombreReal(d.nombre);
  if (!a) return avisar(`No tienes el álbum "${nombre}". Agrégalo en Inicio y abre el enlace otra vez`);
  seleccionar(a);
  if (d.dias > 2) setTimeout(() => avisar(`Esta lista es de hace ${d.dias} días y puede haber cambiado. Pídele un enlace nuevo`, "falta"), 300);
  const validas = a.total ? new Set(esperados(a)) : d.lista;
  const recibir = d.rep.filter(c => validas.has(c) && !cantidad(c) && !enLista(c)), dar = repetidas(a).map(x => x.c).filter(c => d.lista.has(c) && !d.tengo.has(c));
  const m = Math.min(recibir.length, dar.length);
  cambio = { recibo: new Set(m ? recibir.slice(0, m) : recibir), doy: new Set(dar.slice(0, m)), persona: d.persona || "Otra persona" };
  verCambio("res"); if (!$("dCambio").open) $("dCambio").showModal();
  $("kTitulo").textContent = d.persona ? `Cambio con ${d.persona}` : "Resultado";
  $("kOtro").textContent = `${nombre}. Tiene ${d.tengo.size} de ${d.lista.size}.`;
  const otro = a.total && a.total !== d.total; $("kDistinto").hidden = !otro;
  if (otro) $("kDistinto").textContent = `Los totales no coinciden: tú tienes ${a.total} y la otra persona ${d.total}. Revisen cuál es el correcto`;
  const fichas = (el, l, set) => $(el).replaceChildren(...(l.length ? l.map(c => { const b = crear("button", { type: "button", textContent: c }); b.setAttribute("aria-pressed", set.has(c)); b.onclick = () => { set.has(c) ? set.delete(c) : set.add(c); b.setAttribute("aria-pressed", set.has(c)); mirarCambio(); }; return b; }) : [crear("p", { textContent: "Ninguna por ahora." })]));
  fichas("kRecibo", recibir, cambio.recibo); fichas("kDoy", dar, cambio.doy);
  $("kAyuda").hidden = $("kSolicitar").hidden = $("kAplicar").hidden = !recibir.length && !dar.length;
  mirarCambio();
}
function mirarCambio() {
  const r = cambio.recibo.size, d = cambio.doy.size, nada = !(r + d);
  $("kNR").textContent = r; $("kND").textContent = d; $("kAplicar").disabled = $("kSolicitar").disabled = nada;
  poner($("kResumen"), nada ? "Falta elegir figuras para cambiar" : r === d ? `Cambio parejo: ${r} por ${d}` : `Recibes ${r} y entregas ${d}`, nada ? "falta" : "ok");
}
// Lo entregado sale de la biblioteca; lo recibido espera en la lista por guardar.
function aplicarCambio(a, recibo, doy, nombre) {
  a.temporal = [...recibo.map(c => ({ c, n: 1, id: nuevoId(), de: nombre })), ...(a.temporal ?? [])];
  for (const c of doy) if (a.inventario[c] && --a.inventario[c] <= 0) delete a.inventario[c];
  (bd.cambios ??= []).unshift({ t: Date.now(), nombre, album: nombreAlbum(a), recibo, doy }); bd.cambios.length = Math.min(bd.cambios.length, 200);
}
const avisoCambio = (r, d) => `Intercambio registrado. ${r ? `${r} por guardar en Biblioteca` : "No recibiste figuras"}, ${d} entregadas`;
$("kAplicar").onclick = () => {
  aplicarCambio(album(), [...cambio.recibo], [...cambio.doy], cambio.persona);
  guardar(); limpiarResultado(); pintar(); $("dCambio").close(); avisar(avisoCambio(cambio.recibo.size, cambio.doy.size), "ok");
};
// La solicitud se escribe desde el punto de vista de quien la recibe: primero lo que recibe, después lo que entrega.
function escribirGrupo(w, l, g) { const n = g.map(c => l.indexOf(c)).filter(i => i >= 0).sort((x, y) => x - y); w.n(n.length); n.forEach((v, i) => w.n(i ? v - n[i - 1] - 1 : v)); }
function leerGrupo(w, l) { const n = w.ln(); if (n > 600) throw 0; let v = -1; return Array.from({ length: n }, () => { v += w.ln() + 1; if (!l[v]) throw 0; return l[v]; }); }
function escribirCodigo(w, id) { for (let i = 0; i < 10; i += 2) w.b.push(parseInt(id.slice(i, i + 2), 16)); return w; }
// Aviso de que algunas figuras del cambio ya no van. Lo puede enviar cualquiera de los dos.
function enlaceAviso(s) { const w = escribirCodigo(new Bytes([TIPO.aviso]), s.id).t(miNombre()); escribirGrupo(w, escribirAlbum(w, buscarAlbum(s.album)), misIdas(s)); return cerrarEnlace(w); }
function enlaceSolicitud(s) {
  if (!/^[0-9a-f]{10}$/.test(s.id)) return `${base()}#solicitud=` + ["1", s.id, enc(miNombre()), enc(s.album), s.doy.join("."), s.recibo.join(".")].join("~");
  const a = buscarAlbum(s.album), w = new Bytes([TIPO.solicitud]); for (let i = 0; i < 10; i += 2) w.b.push(parseInt(s.id.slice(i, i + 2), 16));
  w.t(miNombre()); const l = escribirAlbum(w, a);
  for (const g of [s.doy, s.recibo, misIdas(s)]) escribirGrupo(w, l, g);
  return cerrarEnlace(w);
}
const nuevoCodigo = () => [...crypto.getRandomValues(new Uint8Array(5))].map(x => x.toString(16).padStart(2, "0")).join("");
const mensajeSolicitud = s => { const f = misIdas(s), l = g => g.filter(c => !f.includes(c)).join(", ") || "ninguna"; return `Te propongo un cambio de ${nombreReal(s.album)}.\n\nTe doy: ${l(s.doy)}\nMe das: ${l(s.recibo)}${f.length ? `\nYa no van: ${f.join(", ")}` : ""}\n\nAcepta o rechaza aquí:\n${enlaceSolicitud(s)}`; };
$("kSolicitar").onclick = () => {
  const s = { id: nuevoCodigo(), dir: "env", nombre: cambio.persona, album: nombreAlbum(album()), recibo: [...cambio.recibo], doy: [...cambio.doy], estado: "pendiente", t: Date.now() };
  (bd.solicitudes ??= []).unshift(s); s.avisado = misIdas(s).join(); guardar(); $("dCambio").close(); irA("Cambiar"); verTab("sol"); pintarCambiar();
  ofrecerEnlace("Enviar solicitud", "Mándale este mensaje. Cuando responda, te llegará otro enlace: ábrelo para continuar.", mensajeSolicitud(s));
};

/* ---------- Recibir solicitudes y respuestas ---------- */
const codigosDe = t => { const l = t ? t.split(".") : []; if (l.length > 600 || l.some(c => !/^[A-Z]{0,4}\d{1,4}$/.test(c))) throw 0; return [...new Set(l)]; };
const esEnlace = t => /#(cambio|solicitud|respuesta)=/.test(t) || /#[A-Za-z0-9_-]{6,}$/.test(t);
function procesarEnlace(t) {
  if (/#[A-Za-z0-9_-]{6,}$/.test(t)) try {
    const w = abrirBytes(t.split("#").pop()), tipo = w.b[w.i++], id = () => Array.from({ length: 5 }, () => { const x = w.b[w.i++]; if (x === undefined) throw 0; return x.toString(16).padStart(2, "0"); }).join("");
    if (tipo === TIPO.cambio) return comparar(leerCompacto(w));
    if (tipo === TIPO.solicitud) {
      const i = id(), nombre = w.lt(30), a = leerAlbum(w), rec = leerGrupo(w, a.lista), doy = leerGrupo(w, a.lista);
      return recibirSolicitud(i, nombre, a.nombre, rec, doy, w.i < w.b.length ? leerGrupo(w, a.lista) : []);
    }
    if (tipo === TIPO.respuesta) { const i = id(), si = w.ln(); const nombre = w.lt(30); return recibirRespuesta(i, si === 1, nombre, w.i < w.b.length ? leerGrupo(w, leerAlbum(w).lista) : []); }
    if (tipo === TIPO.aviso) { const i = id(), nombre = w.lt(30); return recibirAviso(i, nombre, leerGrupo(w, leerAlbum(w).lista)); }
    throw 0;
  } catch (e) { console.error(e); return avisar("Ese enlace está incompleto o dañado. Pide que te lo envíen otra vez"); }
  if (t.includes("#cambio=")) { const d = leerCambio(t); return d ? comparar(d) : avisar("Ese enlace de intercambio está incompleto o dañado"); }
  try {
    if (t.includes("#solicitud=")) {
      const [v, id, n, al, rec, doy] = t.split("#solicitud=")[1].split("~");
      if (v !== "1" || !/^[a-z0-9]{6,20}$/.test(id)) throw 0;
      return recibirSolicitud(id, texto(n, 30), texto(al, 60), codigosDe(rec), codigosDe(doy));
    }
    const [v, id, r, n] = t.split("#respuesta=")[1].split("~"); if (v !== "1" || !/^[ar]$/.test(r)) throw 0;
    recibirRespuesta(id, r === "a", texto(n ?? "", 30));
  } catch { avisar("Ese enlace está incompleto o dañado"); }
}
function anotarIdas(s, idas) { const antes = (s.idas ?? []).join(); s.idas = idas.filter(c => s.recibo.includes(c) || s.doy.includes(c)); return s.idas.join() !== antes; }
const textoIdas = s => s.idas.length ? `${s.nombre} avisa que ya no ${s.idas.length === 1 ? "va la" : "van"} ${s.idas.join(", ")}` : `${s.nombre} actualizó el cambio: todas siguen en pie`;
function recibirAviso(id, nombre, idas) {
  const s = (bd.solicitudes ?? []).find(s => s.id === id);
  irA("Cambiar"); verTab("sol");
  if (!s) return avisar("Ese aviso es de un cambio que no está en este teléfono");
  if (!abierta(s)) { verSolicitud(s); return avisar("Ese cambio ya está cerrado", "falta"); }
  s.nombre = nombre || s.nombre; const c = anotarIdas(s, idas); guardar(); pintar(); verSolicitud(s); avisar(c ? textoIdas(s) : "Ya tenías este aviso", "falta");
}
function recibirSolicitud(id, nombre, al, recibo, doy, idas = []) {
  if (!recibo.length && !doy.length) throw 0;
  let s = (bd.solicitudes ??= []).find(s => s.id === id);
  irA("Cambiar"); verTab("sol");
  if (s?.dir === "env") return avisar("Esta solicitud la enviaste tú. Compártela con la otra persona", "falta");
  if (!s) { s = { id, dir: "rec", nombre: nombre || "Otra persona", album: al, recibo, doy, estado: "pendiente", t: Date.now() }; bd.solicitudes.unshift(s); anotarIdas(s, idas); guardar(); }
  else if (s.estado === "pendiente" || s.estado === "aceptada") {
    Object.assign(s, { recibo, doy, nombre: nombre || s.nombre }); if (anotarIdas(s, idas)) setTimeout(() => avisar(textoIdas(s), "falta"), 200); guardar();
  }
  pintarCambiar(); verSolicitud(s);
}
function recibirRespuesta(id, si, nombre, idas = []) {
  const s = (bd.solicitudes ?? []).find(s => s.id === id && s.dir === "env");
  irA("Cambiar"); verTab("sol");
  if (!s) return avisar("Esa respuesta es de una solicitud que no está en este teléfono");
  if (s.estado === "cancelada") { verSolicitud(s); return avisar("Cancelaste esta solicitud antes de que respondiera. Avísale", "error"); }
  if (s.estado !== "pendiente" && s.estado !== "vencida") { verSolicitud(s); return avisar("Esa respuesta ya estaba registrada", "falta"); }
  s.nombre = nombre || s.nombre;
  if (si && !buscarAlbum(s.album)) return avisar(`No tienes el álbum "${nombreReal(s.album)}"`);
  s.estado = si ? "aceptada" : "rechazada"; anotarIdas(s, idas); guardar(); limpiarResultado(); pintar(); verSolicitud(s);
  avisar(si ? `${s.nombre} aceptó. Cuando se junten, confirma aquí lo que se cambió${s.idas.length ? `. Ya no ${s.idas.length === 1 ? "va la" : "van"} ${s.idas.join(", ")}` : ""}` : `${s.nombre} rechazó el cambio`, si ? "ok" : "error");
}
let viendo = null, hecho = null;
function verSolicitud(s) {
  viendo = s; const a = buscarAlbum(s.album), rec = s.dir === "rec", pend = s.estado === "pendiente" || s.estado === "vencida", val = s.estado === "aceptada" && !!a, R = s.real;
  $("oTitulo").textContent = val ? `Validar cambio con ${s.nombre}` : rec ? `${s.nombre} te propone un cambio` : `Tu propuesta a ${s.nombre}`; $("oTexto").textContent = nombreReal(s.album);
  // Por defecto se marca lo que todavía tiene sentido cambiar.
  if (val) hecho = { recibo: new Set(s.recibo.filter(c => !conseguida(a, c) && !s.idas?.includes(c))), doy: new Set(s.doy.filter(c => a.inventario[c] > 1 && !s.idas?.includes(c))), masR: [], masD: [] };
  pintarFichas(val);
  $("oAyuda").hidden = $("oValidar").hidden = $("oMasR").hidden = $("oMasD").hidden = !val; $("oEntradaR").value = $("oEntradaD").value = "";
  const q = a && (pend || val) ? resueltas(a, s) : { recibo: [], doy: [] }, sin = q.doy.filter(c => !(a.inventario[c] > 0)), unica = q.doy.filter(c => a.inventario[c] === 1), notas = [];
  if (abierta(s) && s.idas?.length) notas.push([`${s.nombre} ya cambió con otra persona: ${s.idas.join(", ")}`, "falta"]);
  if (q.recibo.length) notas.push([`✓ Ya conseguiste: ${q.recibo.join(", ")}. Te llegaría repetida`, "falta"]);
  if (sin.length) notas.push([`Ya cambiaste o no tienes: ${sin.join(", ")}`, "error"]);
  if (unica.length) notas.push([`Es tu única copia: ${unica.join(", ")}. Si la entregas, te quedas sin ella`, "falta"]);
  const mas = a && (pend || val) ? [...new Set([...s.recibo.flatMap(c => otros(a, c, "recibo", s)), ...s.doy.flatMap(c => otros(a, c, "doy", s))])] : [];
  if (mas.length) notas.push([`⇄ Hay figuras que también negocias con ${[...new Set(mas.map(x => x.nombre))].join(", ")}`, ""]);
  $("oNotas").replaceChildren(...notas.map(([t, c]) => crear("p", { className: `msj ${c}`, textContent: t })));
  if (!a) poner($("oEstado"), "No tienes este álbum. Agrégalo en Inicio para continuar", "error");
  else if (val) mirarValidar();
  else if (rec && pend && sin.length) poner($("oEstado"), "Puedes aceptar, pero al juntarse solo entregarás lo que tengas", "falta");
  else poner($("oEstado"), { pendiente: rec ? "Falta tu respuesta" : "Falta que responda. Su respuesta llega en otro enlace", hecha: R ? `Completada. Recibiste ${R.recibo.length} y entregaste ${R.doy.length}` : "Completada", rechazada: "Rechazada", cancelada: "Cancelada", vencida: "Lleva más de 7 días sin respuesta. Puedes reenviarla o cancelarla" }[s.estado], { pendiente: "falta", hecha: "ok", rechazada: "error", cancelada: "error", vencida: "falta" }[s.estado]);
  $("oAcciones").hidden = !rec || !pend; $("oAceptar").disabled = !a || (sin.length === s.doy.length && s.doy.length > 0);
  const idas = misIdas(s);
  $("oActualizar").hidden = !faltaAvisar(s); $("oActualizar").textContent = idas.length ? `Avisar a ${s.nombre} que ya no ${idas.length === 1 ? "va la" : "van"} ${idas.length > 4 ? `${idas.length} figuras` : idas.join(", ")}` : `Avisar a ${s.nombre} que todas siguen en pie`; $("oCancelar").hidden = !((pend && !rec) || val);
  $("oReenviar").hidden = rec ? !["aceptada", "rechazada"].includes(s.estado) : !pend; $("oReenviar").textContent = rec ? "Volver a enviar mi respuesta" : "Volver a enviar la solicitud";
  if (!$("dSolicitud").open) $("dSolicitud").showModal();
}
function pintarFichas(val) {
  const s = viendo, a = buscarAlbum(s.album);
  for (const [el, lado, mas] of [["oRecibo", "recibo", "masR"], ["oDoy", "doy", "masD"]]) {
    const l = [...s[lado], ...(val ? hecho[mas] : (s.real?.[lado] ?? []).filter(c => !s[lado].includes(c)))];
    $(el).replaceChildren(...(l.length ? l.map(c => {
      const m = marca(a, c, lado, s), t = m ? `${c}. ${m[2]}` : c;
      const b = val ? crear("button", { type: "button", textContent: c, title: t, disabled: lado === "doy" && !(a.inventario[c] > 0) }) : crear("span", { textContent: c, title: t, className: s.real && !s.real[lado].includes(c) ? "no" : "" });
      if (m) { b.append(insignia(m)); if (m[0] !== "varias") b.classList.add("gris"); }
      if (val) { b.setAttribute("aria-pressed", hecho[lado].has(c)); b.onclick = () => { hecho[lado].has(c) ? hecho[lado].delete(c) : hecho[lado].add(c); b.setAttribute("aria-pressed", hecho[lado].has(c)); mirarValidar(); }; }
      return b;
    }) : [crear("p", { textContent: "Ninguna" })]));
  }
}
// Al juntarse pueden aparecer figuras que no estaban en el acuerdo.
function agregarOtra(lado) {
  const e = $(lado === "recibo" ? "oEntradaR" : "oEntradaD"), a = buscarAlbum(viendo.album), v = e.value.trim(); if (!v) return e.focus();
  const antes = bd.activo; bd.activo = a.id; const c = normalizar(v, /[a-z]/i.test(v) ? "alfa" : "num"); bd.activo = antes;
  if (!c) return avisar(`${v} no es un número de este álbum`);
  if (lado === "doy" && !(a.inventario[c] > 0)) return avisar(`No tienes la ${c} para entregarla`);
  const mas = hecho[lado === "recibo" ? "masR" : "masD"]; if (!viendo[lado].includes(c) && !mas.includes(c)) mas.push(c);
  hecho[lado].add(c); e.value = ""; pintarFichas(true); mirarValidar(); e.focus();
}
$("oMasR").onsubmit = e => { e.preventDefault(); agregarOtra("recibo"); };
$("oMasD").onsubmit = e => { e.preventDefault(); agregarOtra("doy"); };
// Le manda a la otra persona lo que ya no va, para que lo vea en gris igual que aquí.
function avisarCambio(s) {
  const f = misIdas(s), t = s.dir === "env" && s.estado !== "aceptada" ? mensajeSolicitud(s)
    : `Sobre nuestro cambio de ${nombreReal(s.album)}: ${f.length ? `ya no ${f.length === 1 ? "va la" : "van"} ${f.join(", ")}` : "todas las figuras siguen en pie"}.\n\nÁbrelo para actualizarlo:\n${enlaceAviso(s)}`;
  s.avisado = f.join(); guardar(); pintarCambiar();
  ofrecerEnlace(`Avisar a ${s.nombre}`, "Al abrir este enlace, esas figuras le saldrán en gris también.", t);
}
$("oActualizar").onclick = () => { const s = viendo; $("dSolicitud").close(); avisarCambio(s); };
// Tras cerrar un cambio, propone avisar a quienes esperaban las mismas figuras.
let avisando = false;
function ofrecerAvisos() {
  const l = (bd.solicitudes ?? []).filter(faltaAvisar); avisando = l.length > 0; if (!l.length) return;
  $("wLista").replaceChildren(...l.map(s => { const f = misIdas(s); return crear("li", {}, crear("div", { className: "inicial", textContent: s.nombre.charAt(0).toUpperCase() }), crear("span", {}, crear("strong", { textContent: s.nombre }), crear("small", { textContent: f.length ? `Ya no ${f.length === 1 ? "va la" : "van"} ${f.join(", ")}` : "Todas siguen en pie" })), crear("button", { className: "principal", textContent: "Avisar", onclick: () => { avisando = false; $("dAvisos").close(); avisando = true; avisarCambio(s); } })); }));
  $("dAvisos").showModal();
}
$("wCerrar").onclick = () => $("dAvisos").close();
$("dAvisos").addEventListener("close", () => { if (!$("dEnlace").open) avisando = false; });
$("dEnlace").addEventListener("close", () => { if (avisando) ofrecerAvisos(); });
function mirarValidar() {
  const r = hecho.recibo.size, d = hecho.doy.size, R = viendo.recibo.length, D = viendo.doy.length, todo = r === R && d === D && !hecho.masR.length && !hecho.masD.length;
  poner($("oEstado"), todo ? `Se cambió todo: recibes ${r} y entregas ${d}` : `Recibes ${r} (acordadas ${R}) y entregas ${d} (acordadas ${D})`, todo ? "ok" : "falta");
  $("oValidar").textContent = r + d ? "Confirmar lo que se cambió" : "No se cambió nada";
}
$("oCancelar").onclick = async () => {
  const s = viendo; $("dSolicitud").close();
  if (!await confirmar(`¿Cancelar el cambio con ${s.nombre}? Avísale, porque su teléfono no se entera.`, "Cancelar cambio")) return verSolicitud(s);
  s.estado = "cancelada"; guardar(); pintar(); avisar("Cambio cancelado", "ok");
};
$("oValidar").onclick = () => {
  const s = viendo, a = buscarAlbum(s.album), r = [...hecho.recibo].sort(orden), d = [...hecho.doy].filter(c => a.inventario[c] > 0).sort(orden);
  s.estado = "hecha"; s.real = { recibo: r, doy: d }; seleccionar(a); if (r.length + d.length) aplicarCambio(a, r, d, s.nombre);
  guardar(); limpiarResultado(); pintar(); $("dSolicitud").close();
  avisar(r.length + d.length ? avisoCambio(r.length, d.length) : "Cambio cerrado sin figuras", "ok"); ofrecerAvisos();
};
function enlaceRespuesta(s) {
  if (!/^[0-9a-f]{10}$/.test(s.id)) return `${base()}#respuesta=1~${s.id}~${s.estado !== "rechazada" ? "a" : "r"}~${enc(miNombre())}`; // solicitud de una versión anterior
  const w = new Bytes([TIPO.respuesta]); for (let i = 0; i < 10; i += 2) w.b.push(parseInt(s.id.slice(i, i + 2), 16));
  w.n(s.estado !== "rechazada" ? 1 : 0).t(miNombre()); const f = misIdas(s); if (f.length) escribirGrupo(w, escribirAlbum(w, buscarAlbum(s.album)), f);
  return cerrarEnlace(w);
}
const mensajeRespuesta = s => `${s.estado !== "rechazada" ? "Acepté" : "Esta vez no puedo aceptar"} tu cambio de ${nombreReal(s.album)}. Ábrelo para continuar:\n${enlaceRespuesta(s)}`;
function responder(si) {
  const s = viendo, a = buscarAlbum(s.album); if (s.estado !== "pendiente" || (si && !a)) return verSolicitud(s);
  s.estado = si ? "aceptada" : "rechazada"; if (si) s.avisado = misIdas(s).join(); guardar(); limpiarResultado(); pintar(); $("dSolicitud").close(); // la respuesta ya lleva lo que no va
  ofrecerEnlace("Avísale", si ? "Envíale la respuesta. Cuando se junten, confirma en Solicitudes lo que se cambió de verdad." : "Envíale la respuesta para que lo sepa.", mensajeRespuesta(s));
}
$("oAceptar").onclick = () => responder(true);
$("oRechazar").onclick = () => responder(false);
$("oReenviar").onclick = () => { const s = viendo; s.avisado = misIdas(s).join(); guardar(); $("dSolicitud").close(); s.dir === "env" ? ofrecerEnlace("Enviar solicitud", "Mándale este mensaje.", mensajeSolicitud(s)) : ofrecerEnlace("Avísale", "Envíale tu respuesta.", mensajeRespuesta(s)); };
$("oCerrar").onclick = () => $("dSolicitud").close();
const hayEnlace = () => esEnlace(location.hash);
function abrirEnlace() { if (!hayEnlace()) return; const h = location.hash; history.replaceState(null, "", location.pathname + location.search); procesarEnlace(h); }
addEventListener("hashchange", abrirEnlace);
