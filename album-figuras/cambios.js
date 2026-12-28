// Intercambios sin servidor: el álbum, las solicitudes y las respuestas viajan dentro de enlaces.
const nombreAlbum = a => a.plantilla ? "@" + a.plantilla : a.nombre;
const nombreReal = n => PLANTILLAS.find(p => "@" + p.id === n)?.nombre ?? n;
const buscarAlbum = n => bd.albumes.find(a => n.startsWith("@") ? a.plantilla === n.slice(1) : a.nombre.trim().toLowerCase() === n.trim().toLowerCase());
const miNombre = () => bd.perfil?.nombre || "Coleccionista";
const repetidas = a => Object.entries(a.inventario).filter(([, n]) => n > 1).map(([c, n]) => ({ c, n: n - 1 })).sort((x, y) => orden(x.c, y.c));
const base = () => location.origin + location.pathname;
const aB64 = b => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const deB64 = t => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const enc = encodeURIComponent, texto = (t, n) => decodeURIComponent(t).replace(/[\u0000-\u001f]/g, "").slice(0, n);
function seleccionar(a) { if (a !== album()) { bd.activo = a.id; guardar(); limpiarResultado(); pintar(); } }

/* ---------- Código del álbum (QR y enlace) ---------- */
function enlaceCambio(a = album()) {
  const l = esperados(a), n = Math.ceil(l.length / 8), tengo = new Uint8Array(n), rep = new Uint8Array(n);
  l.forEach((c, i) => { const q = a.inventario[c] ?? 0; if (q) tengo[i >> 3] |= 1 << (i & 7); if (q > 1) rep[i >> 3] |= 1 << (i & 7); });
  return `${base()}#cambio=` + ["2", enc(nombreAlbum(a)), a.total, aparte(a).map(t => `${t.prefijo}.${t.cantidad}`).join("_"), aB64(tengo), aB64(rep), enc(miNombre())].join("~");
}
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
const porAtender = s => (s.dir === "rec" && s.estado === "pendiente") || s.estado === "aceptada";
const vacio = t => crear("p", { className: "glass tarjeta", textContent: t });
function pintarCambiar() {
  $("repAlbumes").replaceChildren(...(bd.albumes.length ? bd.albumes.map(a => {
    const l = repetidas(a), d = crear("details", { className: "glass tarjeta repAlbum", open: a === album() });
    d.append(crear("summary", {}, `${a.nombre} (${l.reduce((s, x) => s + x.n, 0)})`));
    if (!l.length) { d.append(crear("p", { textContent: "Todavía no tienes repetidas en este álbum." })); return d; }
    const boton = (t, f, c = "") => crear("button", { textContent: t, className: c, onclick: f });
    d.append(crear("div", { className: "fichas" }, ...l.map(x => crear("span", { textContent: x.n > 1 ? `${x.c} ×${x.n}` : x.c }))),
      crear("div", { className: "fila" },
        boton("WhatsApp", () => { seleccionar(a); abrirCompartir("repetidas"); }, "principal"),
        boton("Copiar", async e => copiar(`*${a.nombre}*\n\nTengo repetidas (${l.length}): ${l.map(x => x.n > 1 ? `${x.c} (×${x.n})` : x.c).join(", ")}`)),
        boton("Código QR", () => { seleccionar(a); verTab("qr"); })));
    return d;
  }) : [vacio("Agrega un álbum en Inicio para empezar.")]));
  const sol = bd.solicitudes ?? [], porVer = sol.filter(porAtender).length;
  $("nSol").hidden = !porVer; $("nSol").textContent = porVer; pintarGlobos();
  const fecha = t => new Date(t).toLocaleDateString("es", { day: "numeric", month: "short" });
  const E = { pendiente: ["t-falta", "Pendiente"], aceptada: ["t-falta", "Por validar"], hecha: ["t-ok", "Completada"], rechazada: ["t-error", "Rechazada"] };
  $("solLista").replaceChildren(...(sol.length ? sol.map(s => {
    const [c, t] = E[s.estado], b = crear("button", { className: "glass sol" }, crear("div", { className: "inicial", textContent: s.nombre.charAt(0).toUpperCase() }),
      crear("div", {}, crear("strong", { textContent: s.dir === "rec" ? `${s.nombre} te propone un cambio` : `Tu propuesta a ${s.nombre}` }), crear("small", { textContent: `${nombreReal(s.album)}. Recibes ${s.recibo.length}, entregas ${s.doy.length}. ${fecha(s.t)}` })), crear("em", { className: c, textContent: t }));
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
$("btnEnlace").onclick = () => ofrecerEnlace("Enlace para intercambiar", "Quien lo abra verá qué tienes, qué te falta y qué pueden cambiar.", `Mira qué figuras de ${album().nombre} podemos cambiar: ${enlaceCambio()}`);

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
        if (t && qrFlujo === mio) { if (/#(cambio|solicitud|respuesta)=/.test(t)) { pararQR(); $("dCambio").close(); return procesarEnlace(t); } poner($("kEstado"), "Ese QR no es de Álbum de figuras", "error"); }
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
// La solicitud se escribe desde el punto de vista de quien la recibe.
const enlaceSolicitud = s => `${base()}#solicitud=` + ["1", s.id, enc(miNombre()), enc(s.album), s.doy.join("."), s.recibo.join(".")].join("~");
const mensajeSolicitud = s => `Te propongo un cambio de ${nombreReal(s.album)}.\n\nTe doy: ${s.doy.join(", ") || "ninguna"}\nMe das: ${s.recibo.join(", ") || "ninguna"}\n\nAcéptalo o recházalo aquí: ${enlaceSolicitud(s)}`;
$("kSolicitar").onclick = () => {
  const s = { id: nuevoId(), dir: "env", nombre: cambio.persona, album: nombreAlbum(album()), recibo: [...cambio.recibo], doy: [...cambio.doy], estado: "pendiente", t: Date.now() };
  (bd.solicitudes ??= []).unshift(s); guardar(); $("dCambio").close(); irA("Cambiar"); verTab("sol"); pintarCambiar();
  ofrecerEnlace("Enviar solicitud", "Mándale este mensaje. Cuando responda, te llegará otro enlace: ábrelo para continuar.", mensajeSolicitud(s));
};

/* ---------- Recibir solicitudes y respuestas ---------- */
const codigosDe = t => { const l = t ? t.split(".") : []; if (l.length > 600 || l.some(c => !/^[A-Z]{0,4}\d{1,4}$/.test(c))) throw 0; return [...new Set(l)]; };
function procesarEnlace(t) {
  if (t.includes("#cambio=")) { const d = leerCambio(t); return d ? comparar(d) : avisar("Ese enlace de intercambio está incompleto o dañado"); }
  try {
    if (t.includes("#solicitud=")) {
      const [v, id, n, al, rec, doy] = t.split("#solicitud=")[1].split("~");
      if (v !== "1" || !/^[a-z0-9]{6,20}$/.test(id)) throw 0;
      let s = (bd.solicitudes ??= []).find(s => s.id === id);
      if (s?.dir === "env") { irA("Cambiar"); verTab("sol"); return avisar("Esta solicitud la enviaste tú. Compártela con la otra persona", "falta"); }
      if (!s) {
        s = { id, dir: "rec", nombre: texto(n, 30) || "Otra persona", album: texto(al, 60), recibo: codigosDe(rec), doy: codigosDe(doy), estado: "pendiente", t: Date.now() };
        if (!s.recibo.length && !s.doy.length) throw 0;
        bd.solicitudes.unshift(s); guardar();
      }
      irA("Cambiar"); verTab("sol"); pintarCambiar(); return verSolicitud(s);
    }
    const [v, id, r, n] = t.split("#respuesta=")[1].split("~"), s = (bd.solicitudes ?? []).find(s => s.id === id && s.dir === "env");
    if (v !== "1" || !/^[ar]$/.test(r)) throw 0;
    irA("Cambiar"); verTab("sol");
    if (!s) return avisar("Esa respuesta es de una solicitud que no está en este teléfono");
    if (s.estado !== "pendiente") { verSolicitud(s); return avisar("Esa respuesta ya estaba registrada", "falta"); }
    s.nombre = texto(n ?? "", 30) || s.nombre;
    if (r === "a") {
      if (!buscarAlbum(s.album)) return avisar(`No tienes el álbum "${nombreReal(s.album)}"`);
      s.estado = "aceptada";
    } else s.estado = "rechazada";
    guardar(); limpiarResultado(); pintar(); verSolicitud(s);
    avisar(r === "a" ? `${s.nombre} aceptó. Cuando se junten, confirma aquí lo que se cambió` : `${s.nombre} rechazó el cambio`, r === "a" ? "ok" : "error");
  } catch { avisar("Ese enlace está incompleto o dañado"); }
}
let viendo = null, hecho = null;
function verSolicitud(s) {
  viendo = s; const a = buscarAlbum(s.album), rec = s.dir === "rec", pend = s.estado === "pendiente", val = s.estado === "aceptada" && !!a;
  $("oTitulo").textContent = val ? `Validar cambio con ${s.nombre}` : rec ? `${s.nombre} te propone un cambio` : `Tu propuesta a ${s.nombre}`; $("oTexto").textContent = nombreReal(s.album);
  hecho = { recibo: new Set(s.recibo), doy: new Set(s.doy.filter(c => a?.inventario[c] > 0)) };
  const f = (el, l, set) => $(el).replaceChildren(...(l.length ? l.map(c => {
    if (!val) return crear("span", { textContent: c });
    const b = crear("button", { type: "button", textContent: c, disabled: el === "oDoy" && !(a.inventario[c] > 0) }); b.setAttribute("aria-pressed", set.has(c));
    b.onclick = () => { set.has(c) ? set.delete(c) : set.add(c); b.setAttribute("aria-pressed", set.has(c)); mirarValidar(); }; return b;
  }) : [crear("p", { textContent: "Ninguna" })]));
  f("oRecibo", s.recibo, hecho.recibo); f("oDoy", s.doy, hecho.doy);
  $("oAyuda").hidden = $("oValidar").hidden = !val;
  const sin = a && pend ? s.doy.filter(c => !(a.inventario[c] > 0)) : [], unica = a && pend ? s.doy.filter(c => a.inventario[c] === 1) : [];
  if (!a) poner($("oEstado"), "No tienes este álbum. Agrégalo en Inicio para continuar", "error");
  else if (val) mirarValidar();
  else if (sin.length) poner($("oEstado"), `Ya no tienes: ${sin.join(", ")}. No se puede aceptar`, "error");
  else if (unica.length) poner($("oEstado"), `Cuidado: solo tienes una de ${unica.join(", ")}. Si la cambias, te quedarás sin ella`, "falta");
  else poner($("oEstado"), { pendiente: rec ? "Falta tu respuesta" : "Falta que responda. Su respuesta llega en otro enlace", hecha: "Completada", rechazada: "Rechazada" }[s.estado], { pendiente: "falta", hecha: "ok", rechazada: "error" }[s.estado]);
  $("oAcciones").hidden = !rec || !pend; $("oAceptar").disabled = !a || sin.length > 0;
  $("oReenviar").hidden = rec ? pend : !pend; $("oReenviar").textContent = rec ? "Volver a enviar mi respuesta" : "Volver a enviar la solicitud";
  if (!$("dSolicitud").open) $("dSolicitud").showModal();
}
function mirarValidar() {
  const r = hecho.recibo.size, d = hecho.doy.size, R = viendo.recibo.length, D = viendo.doy.length, todo = r === R && d === D;
  poner($("oEstado"), todo ? `Se cambió todo: recibes ${r} y entregas ${d}` : `Recibes ${r} de ${R} y entregas ${d} de ${D}`, todo ? "ok" : "falta");
  $("oValidar").textContent = r + d ? "Confirmar lo que se cambió" : "No se cambió nada";
}
$("oValidar").onclick = () => {
  const s = viendo, a = buscarAlbum(s.album), r = s.recibo.filter(c => hecho.recibo.has(c)), d = s.doy.filter(c => hecho.doy.has(c));
  s.estado = "hecha"; seleccionar(a); if (r.length + d.length) aplicarCambio(a, r, d, s.nombre);
  guardar(); limpiarResultado(); pintar(); $("dSolicitud").close(); avisar(r.length + d.length ? avisoCambio(r.length, d.length) : "Cambio cerrado sin figuras", "ok");
};
const mensajeRespuesta = s => `${s.estado !== "rechazada" ? "Acepté" : "Esta vez no puedo aceptar"} tu cambio de ${nombreReal(s.album)}. Abre este enlace para continuar: ${base()}#respuesta=1~${s.id}~${s.estado !== "rechazada" ? "a" : "r"}~${enc(miNombre())}`;
function responder(si) {
  const s = viendo; if (s.estado !== "pendiente") return;
  s.estado = si ? "aceptada" : "rechazada"; guardar(); limpiarResultado(); pintar(); $("dSolicitud").close();
  ofrecerEnlace("Avísale", si ? "Envíale la respuesta. Cuando se junten, confirma en Solicitudes lo que se cambió de verdad." : "Envíale la respuesta para que lo sepa.", mensajeRespuesta(s));
}
$("oAceptar").onclick = () => responder(true);
$("oRechazar").onclick = () => responder(false);
$("oReenviar").onclick = () => { const s = viendo; $("dSolicitud").close(); s.dir === "env" ? ofrecerEnlace("Enviar solicitud", "Mándale este mensaje.", mensajeSolicitud(s)) : ofrecerEnlace("Avísale", "Envíale tu respuesta.", mensajeRespuesta(s)); };
$("oCerrar").onclick = () => $("dSolicitud").close();
const hayEnlace = () => /^#(cambio|solicitud|respuesta)=/.test(location.hash);
function abrirEnlace() { if (!hayEnlace()) return; const h = location.hash; history.replaceState(null, "", location.pathname + location.search); procesarEnlace(h); }
addEventListener("hashchange", abrirEnlace);
