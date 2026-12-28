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
  marcar("varias"); avisar(`${l.length} a la lista: ${l.join(", ")}. Cambia las figuras antes de volver a agregar`, "ok");
  pistas = []; mirarVarias();
};

/* ---------- Compartir ---------- */
const lista = que => que === "faltan" ? codigos().filter(c => !cantidad(c)) : repetidas(album()).map(x => x.n > 1 ? `${x.c} (×${x.n})` : x.c);
function textoCompartir() {
  const a = album(), q = $("cQue").value, p = [`*${a.nombre}*`];
  if (q !== "repetidas") { const l = lista("faltan"); p.push(`Me faltan (${l.length}): ${l.join(", ") || "ninguna"}`); }
  if (q !== "faltan") { const l = lista("repetidas"); p.push(`Tengo repetidas (${l.length}): ${l.join(", ") || "ninguna"}`); }
  if ($("cEnlace").checked && a.total) p.push(`Mira qué podemos cambiar:\n${enlaceCambio()}`);
  return p.join("\n\n");
}
function abrirCompartir(que) {
  if (!album()) return editarAlbum(null);
  $("cSinTotal").hidden = !!album().total; $("cFila").hidden = !album().total;
  $("cQue").value = album().total ? que : "repetidas";
  mirarCompartir(); $("dCompartir").showModal(); marcar("compartir");
}
const mirarCompartir = () => { $("cTexto").value = textoCompartir(); };
$("btnCompartir").onclick = () => abrirCompartir("ambas");
$("cQue").onchange = $("cEnlace").onchange = mirarCompartir;
$("cWhats").onclick = () => whatsapp($("cTexto").value);
$("cOtras").hidden = !navigator.share;
$("cOtras").onclick = () => navigator.share({ text: $("cTexto").value }).catch(() => {});
$("cCopiar").onclick = async () => { try { await navigator.clipboard.writeText($("cTexto").value); avisar("Lista copiada", "ok"); } catch { avisar("No se pudo copiar. Selecciona el texto y cópialo a mano"); } };
$("cCerrar").onclick = () => $("dCompartir").close();

/* ---------- Compartir la app ---------- */
const enlaceApp = () => new URL("app.html", base()).href; // página con su propia tarjeta para WhatsApp
const textoApp = () => `Uso esta app para llevar mis álbumes de figuras: escanea, cuenta las que faltan y ayuda a cambiar repetidas. Es gratis:\n${enlaceApp()}`;
document.querySelectorAll("[data-compartir]").forEach(b => b.onclick = async () => {
  $("apOtras").hidden = !navigator.share; $("dApp").showModal();
  try {
    await script("lib/qrcode.js"); const q = qrcode(0, "M"); q.addData(enlaceApp()); q.make();
    const n = q.getModuleCount(), e = Math.ceil(600 / (n + 8)), c = $("qrApp"), x = c.getContext("2d");
    c.width = c.height = (n + 8) * e; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.fillStyle = "#000";
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (q.isDark(i, j)) x.fillRect((j + 4) * e, (i + 4) * e, e, e);
  } catch (err) { console.error(err); $("qrApp").hidden = true; }
});
$("apWhats").onclick = () => whatsapp(textoApp());
$("apOtras").onclick = () => navigator.share({ title: "Álbum de figuras", text: textoApp() }).catch(() => {});
$("apCopiar").onclick = async () => { try { await navigator.clipboard.writeText(enlaceApp()); avisar("Enlace copiado", "ok"); } catch { avisar("No se pudo copiar. Usa WhatsApp u otra app"); } };

/* ---------- Estadísticas ---------- */
$("btnStats").onclick = () => {
  const a = album(); if (!a) return editarAlbum(null);
  mirarStats(); $("dStats").showModal();
};
function mirarStats() {
  const a = album(), v = Object.values(a.inventario), dist = codigos().filter(c => cantidad(c)).length, total = v.reduce((s, n) => s + n, 0), k = contarAlbum(a), T = k.total, por = a.porSobre ?? 5;
  const faltan = k.faltan, dato = (n, t) => crear("div", {}, crear("b", { textContent: n }), crear("span", { textContent: t }));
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
  marcar("copia");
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
