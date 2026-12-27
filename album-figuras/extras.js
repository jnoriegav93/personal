// Lectura de varias figuras, compartir, intercambio por QR, estadísticas e instalación.

/* ---------- Varias a la vez ---------- */
let varias = false, pistas = [];
function ponerModo(si) {
  varias = si; pistas = []; lugar = null;
  document.querySelectorAll("#modoLectura button").forEach(b => b.setAttribute("aria-pressed", (b.dataset.m === "varias") === si));
  $("chips").hidden = si || capturando; $("formas").hidden = si || $("barra").hidden; $("btnVarias").hidden = !si;
  if (si) { mirarVarias(); $("btnRegistrar").hidden = true; }
}
document.querySelectorAll("#modoLectura button").forEach(b => b.onclick = () => ponerModo(b.dataset.m === "varias"));

async function leerVarias() {
  const v = visible(), m = muestrear(video, v.x, v.y, v.w, v.h), kM = m.media.w / m.w, ahora = Date.now();
  const formatos = (album()?.formatos ?? []).filter(f => sirve(f) && f.tipo === "num");
  const quads = Vision.buscarFiguras(m.varias, true).map(q => escalar(q, m.w / m.varias.width));
  for (const q of quads) {
    const r = formatos.length ? Vision.reconocer(m.media, () => [escalar(q, kM)], formatos, .5) : null;
    const cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4, lado = Math.sqrt((q[2][0] - q[0][0]) ** 2 + (q[2][1] - q[0][1]) ** 2);
    let p = pistas.find(p => p.t !== ahora && Math.hypot(p.cx - cx, p.cy - cy) < lado * .3);
    if (!p) pistas.push(p = { votos: {}, codigo: "", conocida: false });
    Object.assign(p, { cx, cy, lado, q, t: ahora });
    if (!r?.aceptado) continue;
    p.conocida = true;
    const zona = zonaMovida(r), t = m.trozo(escalar(r.q, m.kP / kM), zona), a = Vision.aislar(t.img, t.q, zona, r.formato.aspecto);
    if (!a) continue;
    const { codigo, puntos } = leerRapido(a);
    if (codigo) p.votos[codigo] = Math.min(6, (p.votos[codigo] ?? 0) + puntos);
    const [[c1, n1] = ["", 0], [, n2] = ["", 0]] = Object.entries(p.votos).sort((a, b) => b[1] - a[1]);
    p.codigo = n1 >= PUNTOS && n1 >= n2 + 1 ? c1 : "";
  }
  pistas = pistas.filter(p => ahora - p.t < 700);
  // Dibujo: cada figura con su número encima.
  const k = 900 / Math.max(m.w, m.h), c = capa.getContext("2d");
  capa.width = m.w * k; capa.height = m.h * k; c.lineJoin = "round"; c.textAlign = "center"; c.textBaseline = "middle";
  for (const p of pistas) {
    const tipo = p.codigo ? "ok" : "falta";
    c.beginPath(); p.q.forEach(([x, y], i) => c[i ? "lineTo" : "moveTo"](x * k, y * k)); c.closePath(); c.lineWidth = 6; c.strokeStyle = COLOR[tipo]; c.stroke();
    const t = p.codigo || (p.conocida ? "…" : "?"), y = (p.cy - p.lado * .3) * k; c.font = "700 40px system-ui,sans-serif";
    const w = c.measureText(t).width + 30; c.fillStyle = COLOR[tipo]; c.beginPath(); c.roundRect(p.cx * k - w / 2, y - 27, w, 54, 14); c.fill(); c.fillStyle = "#0a0f24"; c.fillText(t, p.cx * k, y + 2);
  }
  mirarVarias();
}
function mirarVarias() {
  const l = pistas.filter(p => p.codigo).length, n = pistas.length, b = $("btnVarias");
  b.disabled = !l; b.textContent = l ? `Agregar ${l}` : "Agregar";
  if (!activo) return;
  if (!n) decir("Falta extender las figuras: separadas entre sí, sobre un fondo liso que contraste");
  else if (l < n) decir(`Leídas ${l} de ${n}. Mantén firme, o acércate a las que falten`);
  else decir(`${l === 1 ? "1 figura leída" : `${l} figuras leídas`}. Si alguna quedó sin marco, sepárala o usa un fondo liso`, "ok");
}
$("btnVarias").onclick = () => {
  const l = pistas.filter(p => p.codigo).map(p => p.codigo);
  if (!l.length) return;
  l.forEach((c, i) => aceptar(c, 1, i < l.length - 1));
  avisar(`${l.length} a la lista: ${l.join(", ")}. Cambia las figuras antes de volver a agregar`, "ok");
  pistas = []; mirarVarias();
};

/* ---------- Compartir ---------- */
const lista = que => codigos().filter(c => que === "faltan" ? !cantidad(c) : cantidad(c) > 1).map(c => que === "repetidas" && cantidad(c) > 2 ? `${c} (×${cantidad(c) - 1})` : c);
function textoCompartir() {
  const a = album(), q = $("cQue").value, p = [`*${a.nombre}*`];
  if (q !== "repetidas") { const l = lista("faltan"); p.push(`Me faltan (${l.length}): ${l.join(", ") || "ninguna"}`); }
  if (q !== "faltan") { const l = lista("repetidas"); p.push(`Tengo repetidas (${l.length}): ${l.join(", ") || "ninguna"}`); }
  if ($("cEnlace").checked && a.total) p.push(`Compara con tu álbum: ${enlaceCambio()}`);
  return p.join("\n\n");
}
const mirarCompartir = () => { $("cTexto").value = textoCompartir(); };
$("btnCompartir").onclick = () => {
  if (!album()) return editarAlbum(null);
  $("cSinTotal").hidden = !!album().total; $("cFila").hidden = !album().total;
  if (!album().total) $("cQue").value = "repetidas";
  mirarCompartir(); $("dCompartir").showModal();
};
$("cQue").onchange = $("cEnlace").onchange = mirarCompartir;
$("cWhats").onclick = () => window.open("https://wa.me/?text=" + encodeURIComponent($("cTexto").value), "_blank", "noopener");
$("cOtras").hidden = !navigator.share;
$("cOtras").onclick = () => navigator.share({ text: $("cTexto").value }).catch(() => {});
$("cCopiar").onclick = async () => { try { await navigator.clipboard.writeText($("cTexto").value); avisar("Lista copiada", "ok"); } catch { avisar("No se pudo copiar. Selecciona el texto y cópialo a mano"); } };
$("cCerrar").onclick = () => $("dCompartir").close();

/* ---------- Intercambio ----------
   El código lleva: versión, álbum, total, y un bit por figura (la tengo / la tengo repetida). */
const aB64 = b => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const deB64 = t => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
function codigoCambio() {
  const a = album(), n = Math.ceil(a.total / 8), tengo = new Uint8Array(n), rep = new Uint8Array(n);
  for (let i = 0; i < a.total; i++) { const c = cantidad(String(i + 1)); if (c) tengo[i >> 3] |= 1 << (i & 7); if (c > 1) rep[i >> 3] |= 1 << (i & 7); }
  return ["1", encodeURIComponent(a.plantilla ? "@" + a.plantilla : a.nombre), a.total, aB64(tengo), aB64(rep)].join("~");
}
const enlaceCambio = () => location.origin + location.pathname + "#cambio=" + codigoCambio();
function leerCambio(texto) {
  try {
    const [v, n, t, h, r] = texto.split("#cambio=")[1].split("~"), total = +t;
    if (v !== "1" || !Number.isInteger(total) || total < 1 || total > 2000) return null;
    const tengo = deB64(h), rep = deB64(r), largo = Math.ceil(total / 8), nombre = decodeURIComponent(n).slice(0, 60);
    if (tengo.length !== largo || rep.length !== largo) return null;
    const saca = b => Array.from({ length: total }, (_, i) => i).filter(i => b[i >> 3] >> (i & 7) & 1).map(i => String(i + 1));
    return { nombre, total, tengo: new Set(saca(tengo)), rep: saca(rep) };
  } catch { return null; }
}
const script = src => new Promise((ok, mal) => { if (document.querySelector(`script[src="${src}"]`)?.dataset.ok) return ok(); const s = crear("script", { src }); s.onload = () => { s.dataset.ok = 1; ok(); }; s.onerror = () => { s.remove(); mal(new Error("No se pudo cargar el módulo de códigos QR.")); }; document.head.append(s); });

$("btnCambio").onclick = async () => {
  if (!album()) return editarAlbum(null);
  if (!album().total) { avisar("Falta el total de figuras para poder comparar", "falta"); return editarAlbum(album()); }
  verCambio("mio"); $("dCambio").showModal();
  try {
    await script("lib/qrcode.js");
    const q = qrcode(0, "L"); q.addData(enlaceCambio()); q.make();
    const n = q.getModuleCount(), c = $("qrMio"), e = Math.max(4, Math.floor(900 / (n + 8))), x = c.getContext("2d");
    c.width = c.height = (n + 8) * e; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.fillStyle = "#000";
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (q.isDark(i, j)) x.fillRect((j + 4) * e, (i + 4) * e, e, e);
  } catch (err) { console.error(err); avisar(err.message); }
};
function verCambio(p) { for (const x of ["mio", "leer", "res"]) $("k-" + x).hidden = x !== p; if (p !== "leer") pararQR(); $("dCambio").scrollTop = 0; }
let qrFlujo = null;
function pararQR() { qrFlujo?.getTracks().forEach(t => t.stop()); qrFlujo = null; }
$("kEscanear").onclick = async () => {
  verCambio("leer"); poner($("kEstado"), "Apunta al código QR de la otra persona", "falta");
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
        if (t && qrFlujo === mio) { const d = leerCambio(t); if (d) return comparar(d); poner($("kEstado"), "Ese QR no es de Álbum de figuras", "error"); }
      }
      await new Promise(r => setTimeout(r, 120));
    }
  } catch (e) { console.error(e); pararQR(); poner($("kEstado"), mensajeError(e), "error"); }
};
let cambio = null;
function comparar(d) {
  const p = PLANTILLAS.find(p => "@" + p.id === d.nombre), igual = s => s.trim().toLowerCase(), nombre = p?.nombre ?? d.nombre;
  const a = bd.albumes.find(a => p ? a.plantilla === p.id : igual(a.nombre) === igual(d.nombre));
  if (!a) { pararQR(); return avisar(`No tienes el álbum "${nombre}". Agrégalo en Inicio para comparar`); }
  if (a !== album()) { bd.activo = a.id; guardar(); limpiarResultado(); pintar(); }
  const mio = a.total ?? d.total;
  cambio = { recibo: new Set(), doy: new Set() };
  const recibir = d.rep.filter(c => +c <= mio && !cantidad(c)), dar = codigos().filter(c => /^\d+$/.test(c) && +c <= d.total && cantidad(c) > 1 && !d.tengo.has(c));
  verCambio("res"); if (!$("dCambio").open) $("dCambio").showModal();
  $("kTitulo").textContent = nombre;
  $("kOtro").textContent = `La otra persona tiene ${d.tengo.size} de ${d.total}.`;
  $("kDistinto").hidden = !a.total || a.total === d.total; $("kDistinto").textContent = `Los totales no coinciden: tú tienes ${a.total} y la otra persona ${d.total}. Revisen cuál es el correcto`;
  const fichas = (el, l, set) => $(el).replaceChildren(...(l.length ? l.map(c => { const b = crear("button", { type: "button", textContent: c }); b.setAttribute("aria-pressed", false); b.onclick = () => { set.has(c) ? set.delete(c) : set.add(c); b.setAttribute("aria-pressed", set.has(c)); mirarCambio(); }; return b; }) : [crear("p", { textContent: "Ninguna por ahora." })]));
  $("kNR").textContent = recibir.length; $("kND").textContent = dar.length;
  fichas("kRecibo", recibir, cambio.recibo); fichas("kDoy", dar, cambio.doy);
  $("kAplicar").hidden = $("kResumen").hidden = !recibir.length && !dar.length;
  mirarCambio();
}
function mirarCambio() {
  const r = cambio.recibo.size, d = cambio.doy.size;
  $("kAplicar").disabled = !(r + d);
  poner($("kResumen"), r + d ? `Recibes ${r} y das ${d}` : "Falta tocar las figuras que van a cambiar", r + d ? "ok" : "falta");
}
$("kAplicar").onclick = () => {
  const inv = album().inventario;
  for (const c of cambio.recibo) inv[c] = (inv[c] ?? 0) + 1;
  for (const c of cambio.doy) if (--inv[c] <= 0) delete inv[c];
  anotar(cambio.recibo.size, 0);
  const t = `Intercambio registrado: recibiste ${cambio.recibo.size} y diste ${cambio.doy.size}`;
  guardar(); limpiarResultado(); pintar(); $("dCambio").close(); avisar(t, "ok");
};
$("kCerrar").onclick = () => $("dCambio").close();
$("kMio").onclick = () => $("btnCambio").click();
$("dCambio").addEventListener("close", pararQR);
function abrirEnlace() {
  if (!location.hash.startsWith("#cambio=")) return;
  const d = leerCambio(location.hash); history.replaceState(null, "", location.pathname + location.search);
  if (d) comparar(d); else avisar("Ese enlace de intercambio está incompleto o dañado");
}
addEventListener("hashchange", abrirEnlace);

/* ---------- Estadísticas ---------- */
$("btnStats").onclick = () => {
  const a = album(); if (!a) return editarAlbum(null);
  $("sSobre").value = a.porSobre ?? 5; mirarStats(); $("dStats").showModal();
};
$("sSobre").oninput = () => { const n = +$("sSobre").value; if (n >= 1 && n <= 50) { album().porSobre = n; guardar(); } mirarStats(); };
function mirarStats() {
  const a = album(), v = Object.values(a.inventario), dist = codigos().filter(c => cantidad(c)).length, total = v.reduce((s, n) => s + n, 0), T = a.total, por = a.porSobre ?? 5;
  const faltan = T ? codigos().filter(c => /^\d+$/.test(c) && !cantidad(c)).length : 0, dato = (n, t) => crear("div", {}, crear("b", { textContent: n }), crear("span", { textContent: t }));
  const num = n => Math.round(n).toLocaleString("es");
  $("sCifras").replaceChildren(...(T ? [dato(`${Math.round((T - faltan) / T * 100)} %`, "completo")] : []), dato(num(total), "figuras en total"), dato(num(total - dist), "repetidas"));
  $("sSinTotal").hidden = !!T; $("sEstima").hidden = !T;
  if (T) {
    let h = 0; for (let i = 1; i <= faltan; i++) h += 1 / i;
    $("sEstima").replaceChildren(...(faltan ? [
      crear("p", { textContent: `La próxima figura tiene ${Math.round(faltan / T * 100)} % de probabilidad de ser nueva.` }),
      crear("p", {}, "Para terminar sin intercambiar harían falta cerca de ", crear("b", { textContent: `${num(Math.ceil(T * h / por))} sobres` }), ` (${num(T * h)} figuras).`),
      crear("p", { textContent: "Es un promedio que supone que todas salen con la misma frecuencia. Con intercambios baja mucho." })] : [crear("p", { className: "msj ok", textContent: "¡Álbum completo!" })]));
  }
  const dias = Object.entries(a.historial ?? {}).sort((x, y) => y[0].localeCompare(x[0])).slice(0, 14);
  $("sSinDias").hidden = !!dias.length; $("sTabla").hidden = !dias.length;
  $("sDias").replaceChildren(...dias.map(([d, x]) => crear("tr", {}, crear("td", { textContent: new Date(d + "T12:00").toLocaleDateString("es", { weekday: "short", day: "numeric", month: "short" }) }), crear("td", { className: "t-ok", textContent: x.n }), crear("td", { className: "t-rep", textContent: x.r }))));
}
$("sCerrar").onclick = () => $("dStats").close();

/* ---------- Compartir la copia (Drive, correo…) ---------- */
const archivoCopia = () => new File([JSON.stringify(bd)], `figuras-${new Date().toLocaleDateString("sv")}.json`, { type: "application/json" });
$("btnEnviarCopia").onclick = async () => {
  const f = archivoCopia(), txt = new File([f], f.name + ".txt", { type: "text/plain" }); // algunos teléfonos solo comparten texto
  const files = [f, txt].find(x => navigator.canShare?.({ files: [x] }));
  if (!files) { avisar("Este navegador no puede enviar archivos. Se descargará la copia", "falta"); return $("btnExportar").click(); }
  try { await navigator.share({ files: [files], title: "Copia de Álbum de figuras" }); } catch (e) { if (e.name !== "AbortError") $("btnExportar").click(); }
};

/* ---------- Instalar y usar sin internet ---------- */
let instalar = null;
const instalada = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
$("tarjetaInstalar").hidden = !!instalada;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); instalar = e; });
addEventListener("appinstalled", () => { $("tarjetaInstalar").hidden = true; avisar("App instalada. Ábrela desde su icono", "ok"); });
$("btnInstalar").onclick = async () => {
  if (instalar) { instalar.prompt(); await instalar.userChoice; instalar = null; return; }
  $("ayudaInstalar").hidden = false;
};
if ("serviceWorker" in navigator) {
  const ofrecer = w => { $("hayVersion").hidden = false; $("btnActualizar").onclick = () => { $("btnActualizar").disabled = true; w.postMessage("actualizar"); }; };
  const habia = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(r => {
    if (r.waiting && habia) ofrecer(r.waiting);
    r.addEventListener("updatefound", () => { const w = r.installing; w.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) ofrecer(w); }); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) r.update().catch(() => {}); });
  }).catch(console.error);
  let recargo = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (recargo || $("hayVersion").hidden) return; recargo = true; location.reload(); });
}

arrancar();
