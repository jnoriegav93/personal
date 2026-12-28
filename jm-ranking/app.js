"use strict";
/* JM Ranking. Las canciones viven en canciones.json; aquí solo se guarda el orden de cada persona (localStorage). */

const VERSION = "1228.06";    // al publicar, cambiarla también en index.html y sw.js (?v=)
const CLAVE = "jmranking:v1";
const $ = s => document.querySelector(s);
const vista = $("#vista"), hoja = $("#hoja"), cuerpo = $("#hojaCuerpo");
const esc = t => String(t ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

let artista = "", ALBUMES = [], CANCION = new Map(), ALBUM = new Map();
let E = null;                 // estado guardado
const deshacer = {};          // historial por lista, solo mientras la app está abierta
let puedeGuardar = true;
let sonando = null;           // id de la canción que suena
let cargando = null;          // id de la canción que se está abriendo
const PAISES = "PE MX AR BO BR CA CL CO CR CU DO EC ES GT HN NI PA PR PY SV US UY VE DE AU FR GB IT JP PT CH".split(" ");
const SEXOS = { m: "Mujer", h: "Hombre", o: "Otro", n: "Prefiero no decirlo" };

/* ---------- Iconos y carátulas dibujadas con código ---------- */
const ico = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  info: ico('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.6v.1"/>'),
  asa: ico('<path d="M5 9h14M5 15h14"/>'),
  atras: ico('<path d="M15 5l-7 7 7 7"/>'),
  undo: ico('<path d="M8 5L4 9l4 4M4 9h10a5 5 0 010 10h-3"/>'),
  compartir: ico('<path d="M12 15V4M8 7.5L12 4l4 3.5M5 13v6h14v-6"/>'),
  reset: ico('<path d="M5 12a7 7 0 107-7H8M11 2L8 5l3 3"/>'),
  arriba: ico('<path d="M12 19V5M6 11l6-6 6 6"/>'),
  abajo: ico('<path d="M12 5v14M6 13l6 6 6-6"/>'),
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>',
  pausa: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 6v12M15.5 6v12" stroke-width="4"/></svg>',
  fuera: ico('<path d="M13 5h6v6M19 5l-8 8M10 6H6a1 1 0 00-1 1v11a1 1 0 001 1h11a1 1 0 001-1v-4"/>'),
  cerrar: ico('<path d="M6 6l12 12M18 6L6 18"/>'),
};
const serie = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join("");
const lleno = 'fill="currentColor" stroke="none"';
const MOTIVOS = {
  arcos: serie(6, i => `<path d="M${8 + i * 7} 100a${42 - i * 7} ${42 - i * 7} 0 01${84 - i * 14} 0"/>`) + serie(6, i => `<path d="M${8 + i * 7} 0a${42 - i * 7} ${42 - i * 7} 0 00${84 - i * 14} 0"/>`),
  luna: `<circle cx="50" cy="50" r="27" ${lleno}/><circle cx="50" cy="50" r="36"/><path d="M14 16h.1M84 12h.1M90 70h.1M12 78h.1M68 92h.1M34 8h.1"/>`,
  horizonte: `<path d="M22 58a28 28 0 0156 0z" ${lleno}/><path d="M6 58h88M14 68h72M24 78h52M36 88h28"/>`,
  ventanas: serie(4, i => `<path d="M${9 + i * 22} 90V${40 - (i % 2) * 14}a8 8 0 0116 0V90z"/>`),
  rayos: serie(12, i => { const a = i * Math.PI / 6, c = Math.cos(a), s = Math.sin(a); return `<path d="M${(50 + 20 * c).toFixed(1)} ${(50 + 20 * s).toFixed(1)}L${(50 + 42 * c).toFixed(1)} ${(50 + 42 * s).toFixed(1)}"/>`; }) + `<circle cx="50" cy="50" r="11" ${lleno}/>`,
  montes: `<path d="M-4 84L30 34l22 32 16-22 36 40z" ${lleno}/><path d="M4 64L30 24l20 29 18-25 28 36M8 94h84"/>`,
  sobre: '<path d="M12 26h76v50H12zM12 26l38 30 38-30M12 76l28-28M88 76L60 48"/>',
  anillos: '<circle cx="38" cy="42" r="26"/><circle cx="62" cy="58" r="26"/><circle cx="38" cy="42" r="14"/><circle cx="62" cy="58" r="14"/>',
  ondas: serie(7, i => `<path d="M-4 ${20 + i * 11}q13-13 27 0t27 0 27 0 27 0"/>`),
  monedas: serie(9, i => `<circle cx="${22 + (i % 3) * 28}" cy="${22 + (i / 3 | 0) * 28}" r="10" ${i % 2 ? lleno : ""}/>`),
};
const motivo = al => `<svg viewBox="0 0 100 100" aria-hidden="true">${MOTIVOS[al.motivo] || MOTIVOS.anillos}</svg>`;
const claro = hex => { const n = parseInt(hex.slice(1), 16), l = v => (v /= 255) <= .04 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; return .2126 * l(n >> 16) + .7152 * l(n >> 8 & 255) + .0722 * l(n & 255) > .24; };
const tinta = al => claro(al.color) ? "#17130c" : "#ffffff";
const tono = al => `style="--c:${al.color};--t:${tinta(al)}"`;
const https = u => /^https:\/\//.test(u || "") ? u : "";
// Portada oficial servida por Spotify; si no carga (sin internet o enlace caído) queda el dibujo propio.
const foto = al => https(al.portada) ? `<img src="${esc(al.portada)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : "";
const cara = al => `<span class="cara" ${tono(al)}>${motivo(al)}${foto(al)}</span>`;
// largo: botón con texto, el de los duelos del torneo
const botonOir = (c, largo) => idSpotify(c) ? `<button class="oir${largo ? " largo" : ""}" ${tono(c.album)} data-a="oir" data-id="${esc(c.id)}" ${rotulo(c.id)}>${icoOir(c.id, largo)}</button>` : "";
const ONDITA = '<span class="ondita"><i></i><i></i><i></i><i></i></span>';
const icoOir = (id, largo) => largo ? (cargando === id ? '<i class="giro"></i>Abriendo' : sonando === id ? ONDITA + "Sonando" : I.play + "Escuchar") : cargando === id ? '<i class="giro"></i>' : sonando === id ? I.pausa : I.play;
const rotulo = id => `aria-label="${sonando === id ? "Pausar" : "Escuchar un fragmento de"} ${esc(CANCION.get(id).nombre)}"`;
const idSpotify = c => (/\/track\/([0-9A-Za-z]{22})/.exec(c.spotify || "") || [])[1];

/* ---------- Estado ---------- */
const vacio = () => ({ v: 1, albumes: {}, discos: null, total: null, extras: [], torneo: null, campeonas: [], perfil: null });
const textos = x => Array.isArray(x) ? [...new Set(x.filter(t => typeof t === "string"))] : null;

function limpiar(x) {
  if (!x || typeof x !== "object" || x.v !== 1) return null;
  const e = vacio();
  for (const [k, l] of Object.entries(x.albumes || {})) if (ALBUM.has(k) && textos(l)) e.albumes[k] = textos(l);
  e.discos = textos(x.discos); e.total = textos(x.total);
  e.extras = (textos(x.extras) || []).filter(k => ALBUM.has(k));
  // Torneos terminados, del más nuevo al más viejo. Los de antes de 1227.25 solo guardaron el id de la campeona.
  e.campeonas = (Array.isArray(x.campeonas) ? x.campeonas : []).map(c => {
    if (typeof c === "string") return CANCION.has(c) ? c : null;
    const t = limpiarTorneo(c); return t && terminado(t) ? { ...t, fecha: Number.isFinite(c.fecha) ? c.fecha : 0 } : null;
  }).filter(Boolean).slice(0, MAX_TORNEOS);
  e.perfil = limpiarPerfil(x.perfil);
  e.torneo = limpiarTorneo(x.torneo);
  // El último torneo terminado todavía está completo: se recupera entero
  if (e.torneo && terminado(e.torneo) && e.campeonas[0] === jugar(e.torneo).campeona) e.campeonas[0] = { ...e.torneo, fecha: 0 };
  return e;
}
const MAX_TORNEOS = 20, duelosDe = t => t.siembra.length - (t.tercero ? 0 : 1), terminado = t => t.votos.length === duelosDe(t);
// tercero: antes de la final se juega el duelo por el tercer puesto. Los torneos terminados antes de 1227.26 no lo tienen;
// los que quedaron a medias, sin haber jugado la final, lo ganan aquí.
function limpiarTorneo(t) {
  const s = t && textos(t.siembra);
  if (!s || ![16, 32, 64].includes(s.length) || !s.every(id => CANCION.has(id)) || !Array.isArray(t.votos) || !t.votos.every(v => v === 0 || v === 1)) return null;
  const r = { siembra: s, votos: t.votos, tercero: t.tercero === true || t.votos.length < s.length - 1 };
  return r.votos.length <= duelosDe(r) ? r : null;
}
function limpiarPerfil(p) {
  if (!p || typeof p !== "object") return null;
  const edad = parseInt(p.edad, 10), r = {
    nombre: String(p.nombre || "").trim().slice(0, 30), edad: edad >= 5 && edad <= 110 ? edad : "",
    pais: PAISES.includes(p.pais) ? p.pais : "", sexo: Object.hasOwn(SEXOS, p.sexo) ? p.sexo : "" };
  return Object.values(r).some(Boolean) ? r : null;
}
function leer() {
  try { return limpiar(JSON.parse(localStorage.getItem(CLAVE))) || vacio(); } catch { return vacio(); }
}
function guardar() {
  try { localStorage.setItem(CLAVE, JSON.stringify(E)); }
  catch { if (puedeGuardar) avisar("Tu navegador no deja guardar. El orden se perderá al cerrar."); puedeGuardar = false; }
}

const activos = () => ALBUMES.filter(a => a.tipo !== "extra" || E.extras.includes(a.id));
const base = k =>
  k === "discos" ? activos().filter(a => a.rankeable !== false).map(a => a.id)
  : k === "total" ? ordenInicial()
  : ALBUM.get(k.slice(6)).canciones.map(c => c.id);
const guardado = k => k.startsWith("album:") ? E.albumes[k.slice(6)] : E[k];
const poner = (k, l) => { if (!k.startsWith("album:")) E[k] = l; else if (l) E.albumes[k.slice(6)] = l; else delete E.albumes[k.slice(6)]; };

// Orden guardado + canciones nuevas al final; ignora lo que ya no exista o esté apagado.
function lista(k) {
  const b = base(k), g = guardado(k);
  if (!g) return b;
  const hay = new Set(b), ya = new Set(g);
  return [...g.filter(id => hay.has(id)), ...b.filter(id => !ya.has(id))];
}
// Guarda el orden visible sin perder el sitio de las canciones opcionales apagadas.
function fijar(k, visibles) {
  const antes = guardado(k), v = new Set(visibles), cola = [...visibles];
  (deshacer[k] ||= []).push(antes ? [...antes] : null);
  poner(k, [...(antes || []).map(id => v.has(id) ? cola.shift() : id), ...cola]);
  guardar();
}
// Primero los n.º 1 de cada disco, luego los n.º 2…, siguiendo el orden de tus discos.
function ordenInicial() {
  const puesto = new Map(lista("discos").map((id, i) => [id, i]));
  return activos()
    .flatMap(a => lista("album:" + a.id).map((id, i) => ({ id, i, d: puesto.get(a.id) ?? 99 })))
    .sort((x, y) => x.i - y.i || x.d - y.d).map(x => x.id);
}

/* ---------- Vistas ---------- */
const meta = c => [c.con && "con " + c.con, c.duracion].filter(Boolean).join(" · ");
const nombreAlbum = a => a.nombre + (a.anio ? ` (${a.anio})` : "");

function filas(k, ids, fija) {
  const discos = k === "discos", total = k === "total", pos = fija && new Map(lista(k).map((id, i) => [id, i]));
  return ids.map((id, i) => {
    const c = discos ? ALBUM.get(id) : CANCION.get(id), al = discos ? c : c.album;
    const sub = discos ? [c.tipo === "extra" && "Extra", c.anio, c.canciones.length + " canciones"].filter(Boolean).join(" · ") : total ? al.nombre : meta(c);
    return `<li data-id="${esc(id)}"><span class="num">${(fija ? pos.get(id) : i) + 1}</span>${discos ? cara(al) : botonOir(c)}
      <button class="txt" data-a="info" data-k="${esc(k)}" aria-label="${esc(c.nombre)}. Ver detalles y mover de puesto"><b>${esc(c.nombre)}</b><small>${esc(sub)}</small></button>
      ${fija ? "" : `<button class="asa" aria-label="Mover ${esc(c.nombre)}. Usa las flechas arriba y abajo">${I.asa}</button>`}</li>`;
  }).join("");
}
const herramientas = (k, extra = "") => `<div class="herramientas tres">
  <button class="chico" data-a="deshacer" data-k="${esc(k)}" ${deshacer[k]?.length ? "" : "disabled"}>${I.undo}Deshacer</button>
  <button class="chico" data-a="compartir" data-k="${esc(k)}">${I.compartir}Compartir</button>
  ${extra || `<button class="chico" data-a="restablecer" data-k="${esc(k)}" ${guardado(k) ? "" : "disabled"}>${I.reset}Original</button>`}</div>`;

const VISTAS = {
  albumes() {
    const est = ALBUMES.filter(a => a.tipo !== "extra"), ext = ALBUMES.filter(a => a.tipo === "extra");
    const estado = a => E.albumes[a.id]
      ? `<small class="listo">N.º 1: ${esc(CANCION.get(lista("album:" + a.id)[0]).nombre)}</small>`
      : `<small>${a.canciones.length} canciones por ordenar</small>`;
    // El listón va sobre el borde y no encima de la portada: Spotify pide no taparla
    const tarjeta = a => `<a class="disco" href="#/album/${a.id}">${a.tipo === "extra" ? '<span class="liston">Extra</span>' : ""}${cara(a)}<strong>${esc(a.nombre)}</strong>${estado(a)}</a>`;
    return `<div class="intro"><h1>Elige un disco y ordénalo</h1>
        <p>Arrastra las canciones de ${esc(artista)} hasta dejarlas a tu gusto. Es solo por diversión: aquí no hay respuestas correctas.</p></div>
      <div class="rejilla">${est.map(tarjeta).join("")}${ext.map(a => `<div class="extra">${tarjeta(a)}
        <div class="contar"><span>Contar en Total y Torneo</span><button class="palanca" role="switch" aria-checked="${E.extras.includes(a.id)}" data-a="extra" data-id="${a.id}" aria-label="Contar ${esc(a.nombre)} en el ranking total y en el torneo"></button></div></div>`).join("")}</div>`;
  },
  album(id) {
    const a = ALBUM.get(id); if (!a) return VISTAS.albumes();
    const k = "album:" + id;
    return `<div class="compacta" ${tono(a)} inert><a href="#/albumes" aria-label="Volver a los discos">${I.atras}</a>${cara(a)}<strong>${esc(a.nombre)}</strong></div>
      <div class="portada" ${tono(a)}>${a.portada ? `<span class="tapa">${cara(a)}</span>` : motivo(a)}<a class="volver" href="#/albumes">${I.atras}Discos</a>
        <div><h1>${esc(a.nombre)}</h1><p>${[a.tipo === "extra" && "Extra", a.anio, a.canciones.length + " canciones"].filter(Boolean).join(" · ")}</p></div></div>
      ${herramientas(k)}<ol class="lista" data-k="${k}">${filas(k, lista(k))}</ol>`;
  },
  discos() {
    return `<div class="intro"><h1>Tus discos, en orden</h1><p>Arrastra desde las dos rayas de la derecha.</p></div>
      ${herramientas("discos")}<ol class="lista" data-k="discos">${filas("discos", lista("discos"))}</ol>`;
  },
  total() {
    const n = base("total").length;
    if (!E.total) {
      const est = activos(), hechos = est.filter(a => E.albumes[a.id]).length;
      return `<div class="intro"><h1>Tu ranking total</h1>
        <p>Para que no ordenes ${n} canciones desde cero, lo armamos con lo que ya elegiste: primero tus n.º 1 de cada disco, después tus n.º 2, y así. Luego lo ajustas.</p></div>
        <p style="margin-bottom:20px"><b>Llevas ${hechos} de ${est.length} discos ordenados.</b> ${hechos < est.length ? "Puedes armarlo ya; de los que faltan se usa el orden original." : "Todo listo para armarlo."}</p>
        <div class="pila"><button class="btn fuerte ancho" data-a="armar">Armar mi ranking total</button>
        ${hechos < est.length ? '<a class="btn ancho" href="#/albumes">Ordenar más discos</a>' : ""}</div>`;
    }
    return `<div class="intro"><h1>Tu ranking total</h1><p>${n} canciones. Para saltos largos, toca el nombre y escribe el puesto.</p></div>
      <input class="buscar" type="search" placeholder="Buscar una canción" aria-label="Buscar una canción">
      ${herramientas("total", `<button class="chico" data-a="armar" aria-label="Armar de nuevo">${I.reset}Rearmar</button>`)}
      <ol class="lista" data-k="total">${filas("total", lista("total"))}</ol>`;
  },
  torneo(i) {
    if (E.campeonas[i]?.siembra) return finTorneo(partida("torneo:" + i), i);
    const t = E.torneo;
    if (!t) return inicioTorneo();
    const j = jugar(t);
    return j.campeona ? finTorneo(j) : duelo(j);
  },
};

let ruta = [];
function pintar(arriba) {
  ruta = location.hash.replace(/^#\/?/, "").split("/");
  let nombre = Object.hasOwn(VISTAS, ruta[0]) ? ruta[0] : "albumes";
  document.body.dataset.vista = nombre;
  vista.innerHTML = VISTAS[nombre](ruta[1]);
  document.querySelectorAll(".pestanas a").forEach(a => {
    const es = a.hash === "#/" + (nombre === "album" ? "albumes" : nombre);
    es ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  });
  if (arriba) { scrollTo(0, 0); vista.focus({ preventScroll: true }); }
  prepararSonido(); alDesplazar();
}

/* ---------- Al desplazar: cabecera compacta del disco y barra de sonido que se aparta al bajar ---------- */
let yAntes = 0;
function alDesplazar() {
  const y = Math.max(0, scrollY), p = $(".portada"), c = $(".compacta");
  if (c) { const ver = p.getBoundingClientRect().bottom < 64; c.classList.toggle("ver", ver); c.inert = !ver; }
  if (document.body.classList.contains("arrastrando")) { yAntes = y; return; }
  const fin = innerHeight + y > document.documentElement.scrollHeight - 40;
  if (Math.abs(y - yAntes) > 8 || y < 8 || fin) { $("#sonido").classList.toggle("aparte", y > yAntes && y > 80 && !fin); yAntes = y; }
}
addEventListener("scroll", alDesplazar, { passive: true });

/* ---------- Arrastrar ---------- */
function refrescarFila(ol) {
  [...ol.children].forEach((li, i) => li.querySelector(".num").textContent = i + 1);
  document.querySelectorAll('[data-a="deshacer"],[data-a="restablecer"]').forEach(b =>
    b.disabled = b.dataset.a === "deshacer" ? !deshacer[b.dataset.k]?.length : !guardado(b.dataset.k));
}
function soltar(ol, li, a) {
  const de = [...ol.children].indexOf(li);
  if (de === a) return;
  const ids = lista(ol.dataset.k); ids.splice(a, 0, ids.splice(de, 1)[0]);
  li.remove(); ol.insertBefore(li, ol.children[a] || null);
  fijar(ol.dataset.k, ids); refrescarFila(ol);
}
vista.addEventListener("pointerdown", e => {
  const asa = e.target.closest(".asa"); if (!asa || e.button || document.body.classList.contains("arrastrando")) return;
  const li = asa.closest("li"), ol = li.parentNode, hijos = [...ol.children], alto = li.offsetHeight;
  const de = hijos.indexOf(li), y0 = e.clientY + scrollY, num = li.querySelector(".num");
  let y = e.clientY, a = de, vivo = true;
  asa.setPointerCapture(e.pointerId);
  ol.classList.add("moviendo"); li.classList.add("va"); document.body.classList.add("arrastrando");
  navigator.vibrate?.(8);
  const colocar = () => {
    const d = Math.max(-de * alto, Math.min((hijos.length - 1 - de) * alto, y + scrollY - y0));
    li.style.transform = `translateY(${d}px)`;
    const n = de + Math.round(d / alto);
    if (n === a) return;
    a = n; num.textContent = a + 1;
    hijos.forEach((h, i) => { if (h !== li) h.style.transform = i > de && i <= a ? `translateY(${-alto}px)` : i < de && i >= a ? `translateY(${alto}px)` : ""; });
  };
  const rodar = () => {
    if (!vivo) return;
    const sup = 130, inf = innerHeight - ($("#sonido").hidden ? 150 : 230);
    const dy = y - e.clientY;   // solo rueda hacia donde vas, no por agarrar una fila junto al borde
    const v = y < sup && dy < -10 ? (y - sup) / 6 : y > inf && dy > 10 ? (y - inf) / 6 : 0;
    if (v) { scrollBy(0, Math.max(-18, Math.min(18, v))); colocar(); }
    requestAnimationFrame(rodar);
  };
  const mover = ev => { if (ev.pointerId === e.pointerId) { y = ev.clientY; colocar(); } };
  const fin = ev => {
    if (ev.pointerId !== e.pointerId || !vivo) return;
    vivo = false;
    ["pointermove", "pointerup", "pointercancel", "lostpointercapture"].forEach(t => asa.removeEventListener(t, t === "pointermove" ? mover : fin));
    ol.classList.remove("moviendo"); li.classList.remove("va"); document.body.classList.remove("arrastrando");
    hijos.forEach(h => h.style.transform = "");
    if (ev.type === "pointerup") soltar(ol, li, a); else refrescarFila(ol);
  };
  asa.addEventListener("pointermove", mover);
  ["pointerup", "pointercancel", "lostpointercapture"].forEach(t => asa.addEventListener(t, fin));
  requestAnimationFrame(rodar);
});
vista.addEventListener("contextmenu", e => { if (e.target.closest(".asa")) e.preventDefault(); });
vista.addEventListener("keydown", e => {
  const asa = e.target.closest(".asa"), d = { ArrowUp: -1, ArrowDown: 1 }[e.key];
  if (!asa || !d) return;
  e.preventDefault();
  const li = asa.closest("li"), ol = li.parentNode, n = [...ol.children].indexOf(li) + d;
  if (n < 0 || n >= ol.children.length) return;
  soltar(ol, li, n); asa.focus(); avisar(`Puesto ${n + 1}`);
});

/* ---------- Hojas (información, compartir, ajustes) ---------- */
const cerrarBtn = `<button class="redondo" data-a="cerrar" aria-label="Cerrar">${I.cerrar}</button>`;
function abrir(html) { cuerpo.innerHTML = html; if (!hoja.open) hoja.showModal(); hoja.scrollTop = 0; }
hoja.addEventListener("click", e => { if (e.target === hoja) hoja.close(); });

const enlace = (nombre, propio, buscador, q) => `<a class="btn" target="_blank" rel="noopener" href="${esc(https(propio) || buscador + encodeURIComponent(q))}">${https(propio) ? "Abrir en " : "Buscar en "}${nombre}</a>`;
function info(id, k) {
  const disco = k === "discos", c = disco ? ALBUM.get(id) : CANCION.get(id), al = disco ? c : c.album;
  const q = `${artista} ${c.nombre.replace(/\s*\(extras Deluxe\)/, " Deluxe")}`, l = k && lista(k), p = l ? l.indexOf(id) : -1;
  const datos = disco ? [c.anio, c.canciones.length + " canciones"] : [c.nro && "Pista " + c.nro, c.duracion, c.con && "con " + c.con];
  abrir(`<div class="cab">${cara(al)}<div><h2>${esc(c.nombre)}</h2>
      <small>${disco ? "" : esc(nombreAlbum(al)) + "<br>"}${esc(datos.filter(Boolean).join(" · "))}</small></div>${cerrarBtn}</div>
    ${!disco && idSpotify(c) ? `<button class="btn fuerte ancho" data-a="oirDesdeHoja" data-id="${esc(id)}">${sonando === id ? I.pausa + "Pausar" : I.play + "Escuchar fragmento"}</button>` : ""}
    <div class="par">${enlace("Spotify", c.spotify, "https://open.spotify.com/search/", q)}${enlace("YouTube", c.youtube, "https://www.youtube.com/results?search_query=", q)}</div>
    ${p < 0 ? "" : `<form class="bloque" data-id="${esc(id)}" data-k="${esc(k)}"><b>Puesto ${p + 1} de ${l.length}</b>
      <div class="mover"><button type="button" class="btn" data-a="subir" aria-label="Subir un puesto" ${p ? "" : "disabled"}>${I.arriba}</button>
      <button type="button" class="btn" data-a="bajar" aria-label="Bajar un puesto" ${p < l.length - 1 ? "" : "disabled"}>${I.abajo}</button>
      <input type="number" inputmode="numeric" min="1" max="${l.length}" value="${p + 1}" aria-label="Mover al puesto"><button class="btn">Mover</button></div></form>`}`);
}
function moverA(id, k, n) {
  const l = lista(k), de = l.indexOf(id); n = Math.max(0, Math.min(l.length - 1, n));
  if (n !== de) { l.splice(n, 0, l.splice(de, 1)[0]); fijar(k, l); repintar(); }
  return n;
}
// Repinta sin perder la búsqueda escrita
function repintar() { const q = $(".buscar")?.value; pintar(); if (q) { $(".buscar").value = q; filtrar(q); } }
cuerpo.addEventListener("submit", e => {
  e.preventDefault();
  if (e.target.id === "fPerfil") { E.perfil = limpiarPerfil(Object.fromEntries(new FormData(e.target))); guardar(); hoja.close(); return avisar(E.perfil ? "Perfil guardado" : "Perfil vacío"); }
  const n = parseInt(e.target.querySelector("input").value, 10); if (!n) return;
  const { id, k } = e.target.dataset, p = moverA(id, k, n - 1);
  hoja.close(); avisar(`Ahora está en el puesto ${p + 1}`);
  const li = vista.querySelector(`li[data-id="${CSS.escape(id)}"]`); li?.scrollIntoView({ block: "center" });
});

function ajustes() {
  abrir(`<div class="cab"><div><h2>Respaldo y ajustes</h2></div>${cerrarBtn}</div>
    <p class="suave">Tu ranking vive solo en este navegador. Si borras sus datos o cambias de teléfono, se pierde, así que guarda una copia.</p>
    <div class="par"><button class="btn" data-a="exportar">Guardar copia</button><button class="btn" data-a="importar">Cargar copia</button></div>
    <div class="bloque pila"><button class="btn ancho" data-a="borrar">Borrar todo y empezar de cero</button></div>
    <p class="bloque suave">Página de un fan, hecha solo por diversión. No es oficial ni tiene relación con ${esc(artista)} o su disquera. Las portadas y la música vienen de Spotify y YouTube, y pertenecen a sus dueños.<br><br>Versión ${VERSION}</p>`);
}
function perfil() {
  const p = E.perfil || {}, dn = new Intl.DisplayNames(["es"], { type: "region" });
  const op = (l, v) => `<option value="">Sin indicar</option>` + l.map(([k, t]) => `<option value="${k}" ${k === v ? "selected" : ""}>${esc(t)}</option>`).join("");
  abrir(`<div class="cab"><div><h2>Tu perfil</h2></div>${cerrarBtn}</div>
    <p class="suave">Todo es opcional y se guarda solo en este dispositivo. Tu nombre aparece en las imágenes que compartes.</p>
    <form id="fPerfil" class="campos">
      <label>Nombre<input name="nombre" maxlength="30" autocomplete="given-name" value="${esc(p.nombre)}"></label>
      <label>Edad<input name="edad" type="number" inputmode="numeric" min="5" max="110" value="${esc(p.edad)}"></label>
      <label>País<select name="pais">${op(PAISES.map(c => [c, dn.of(c)]), p.pais)}</select></label>
      <label>Sexo<select name="sexo">${op(Object.entries(SEXOS), p.sexo)}</select></label>
      <button class="btn fuerte ancho">Guardar perfil</button></form>
    <div class="bloque"><b>Comparte JM Ranking</b><p class="suave" style="margin:4px 0 12px">Se envía solo el enlace de la página, no tu perfil ni tu ranking.</p>
      <button class="btn ancho" data-a="compartirPagina">${I.compartir}Compartir la página</button></div>
    <div class="bloque"><b>Apoya la página</b><p class="suave" style="margin:4px 0 12px">Un aporte voluntario para mantenerla y seguir uniendo a la comunidad.</p>
      <button class="btn ancho" data-a="apoyar">Ver cómo apoyar</button></div>`);
}
const APOYO = { kofi: "https://ko-fi.com/j3nvpe", lemon: "$jnoriegav" };
function apoyar() {
  abrir(`<div class="cab"><div><h2>Apoya la página</h2></div>${cerrarBtn}</div>
    <p>JM Ranking es gratis y la hace un fan para la comunidad. Tu aporte ayuda a mantenerla y mejorarla. Es voluntario: sin aportar tienes exactamente lo mismo.</p>
    <p class="suave" style="margin-top:8px">El dinero es para el creador de esta página, no para José Madero ni su equipo.</p>
    <div class="bloque"><b>Desde Perú</b><p class="suave" style="margin-top:4px">Con Lemon, Yape o Plin. El monto lo eliges tú; S/ 2, 3 o 5 ya ayudan.</p>
      <img class="qr" src="qr-lemon.png" width="220" height="220" alt="Código QR para aportar. El destino es Lemon Cash.">
      <p class="suave nota">Al pagar puede salir "Lemon Cash" como destino. Si estás en este mismo celular, guarda el QR y súbelo desde tu galería en la app con la que pagas.</p>
      <div class="par"><a class="btn" href="qr-lemon.png" download="apoyo-jm-ranking.png">Guardar QR</a><button class="btn" id="copiarLemon">Copiar ${APOYO.lemon}</button></div>
      <p class="suave nota">${APOYO.lemon} es el usuario para enviar de Lemon a Lemon.</p></div>
    <div class="bloque"><b>Desde otros países</b><p class="suave" style="margin:4px 0 12px">Con PayPal, a través de Ko-fi.</p>
      <a class="btn fuerte ancho" href="${APOYO.kofi}" target="_blank" rel="noopener noreferrer">Apoyar en Ko-fi</a></div>`);
  $("#copiarLemon").onclick = async () => { try { await navigator.clipboard.writeText(APOYO.lemon); avisar("Usuario copiado"); } catch { prompt("Copia este usuario:", APOYO.lemon); } };
}
const enlacePagina = () => new URL("./", location.href.split(/[?#]/)[0]).href;
// Texto que acompaña a la imagen e invita a usar la app
function textoCompartir(k) {
  const n = id => (k === "discos" ? ALBUM : CANCION).get(id).nombre, fin = `JM Ranking (gratis, hecho por un fan): ${enlacePagina()}`;
  if (k.startsWith("torneo")) return `🏆 "${n(partida(k).campeona)}" ganó mi torneo de canciones de ${artista}. ¿Cuál ganaría el tuyo?\n\nJuégalo en ${fin}`;
  const top = lista(k).slice(0, 3).map((id, i) => `${i + 1}. ${n(id)}`).join("\n");
  const de = k === "discos" ? `Mis discos favoritos de ${artista}` : k === "total" ? `Mi top de canciones de ${artista}` : `Mi ranking de "${ALBUM.get(k.slice(6)).nombre}", de ${artista}`;
  return `🎵 ${de}:\n${top}\n\n¿Y el tuyo? Ármalo en ${fin}`;
}
async function compartirPagina() {
  const url = enlacePagina(), datos = { title: "JM Ranking", text: `Ordena a tu gusto las canciones de ${artista} y arma tu torneo:`, url };
  if (navigator.share) { try { return await navigator.share(datos); } catch (e) { if (e.name === "AbortError") return; } }
  try { await navigator.clipboard.writeText(url); avisar("Enlace copiado"); } catch { prompt("Copia este enlace:", url); }
}
function confirmar(titulo, texto, si, accion) {
  abrir(`<div class="cab"><div><h2>${titulo}</h2></div></div><p class="suave">${texto}</p>
    <div class="par"><button class="btn" data-a="cerrar">Cancelar</button><button class="btn fuerte" id="si">${si}</button></div>`);
  $("#si").onclick = () => { hoja.close(); accion(); };
}
function descargar(blob, nombre) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nombre;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 9000);
}
$("#archivo").addEventListener("change", async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  let n = null; try { n = limpiar(JSON.parse(await f.text())); } catch { }
  if (!n) return avisar("Ese archivo no es una copia de JM Ranking.");
  confirmar("¿Cargar esta copia?", "Reemplaza el ranking que tienes ahora en este dispositivo.", "Cargar", () => {
    E = n; for (const k in deshacer) delete deshacer[k]; guardar(); pintar(true); avisar("Copia cargada");
  });
});

let relojAviso;
function avisar(t) {
  const a = $("#aviso"); (hoja.open ? hoja : document.body).append(a); a.textContent = t; a.classList.add("ver");
  clearTimeout(relojAviso); relojAviso = setTimeout(() => a.classList.remove("ver"), 2600);
}

/* ---------- Escuchar un fragmento (reproductor oficial de Spotify) ---------- */
// Sin sesión de Spotify suena un fragmento de unos 30 segundos; con sesión puede sonar completa.
// Se prepara al entrar a una pantalla con canciones, para que el primer toque responda rápido.
let apiSpotify, control, creando, actual = null, empezo = false, pendiente = null, relojCarga, silencio = 0;
const uriDe = id => "spotify:track:" + idSpotify(CANCION.get(id));
const cargarSpotify = () => apiSpotify ||= new Promise((ok, mal) => {
  window.onSpotifyIframeApiReady = ok;
  const g = document.createElement("script"); g.src = "https://open.spotify.com/embed/iframe-api/v1"; g.async = true;
  g.onerror = () => mal(new Error("sin conexión")); setTimeout(() => mal(new Error("tardó demasiado")), 12000);
  document.head.append(g);
}).catch(e => { apiSpotify = null; throw e; });

function pintarOir() {
  document.querySelectorAll('[data-a="oir"]').forEach(b => {
    b.innerHTML = icoOir(b.dataset.id, b.classList.contains("largo"));
    b.setAttribute("aria-label", `${sonando === b.dataset.id ? "Pausar" : "Escuchar un fragmento de"} ${CANCION.get(b.dataset.id).nombre}`);
  });
}
function estadoSonido(suena, carga) {
  if (sonando === suena && cargando === carga) return;
  sonando = suena; cargando = carga; aMano = false; pintarOir(); asomarBarra();
}
// En el torneo la barra solo asoma mientras suena o carga, o si hay que tocar ▶ en ella (aMano).
let aMano = false;
const asomarBarra = () => $("#sonido").classList.toggle("oculta", ruta[0] === "torneo" && !(sonando || cargando || pendiente || aMano));
function barraSonido(ver) {
  asomarBarra();
  $("#sonido").hidden = !ver; document.body.classList.toggle("con-sonido", ver);
  if (ver) { $("#sonido").classList.remove("aparte"); yAntes = Math.max(0, scrollY); }
}
// Primera canción de la pantalla actual, o null si ahí no se escucha nada.
const primera = () => $("#vista .oir")?.dataset.id || null;

function crearReproductor(id) {
  return creando ||= cargarSpotify().then(api => new Promise((ok, mal) => {
    actual = id; empezo = false; $("#marco").innerHTML = "<div></div>";
    const limite = setTimeout(() => mal(new Error("el reproductor no respondió")), 12000);
    api.createController($("#marco").firstChild, { uri: uriDe(id), width: "100%", height: 80, theme: "dark" }, ct => {
      ct.addListener("ready", () => { clearTimeout(limite); control = ct; ok(ct); if (pendiente) tocar(pendiente); });
      ct.addListener("playback_update", e => {
        const { isPaused, playingURI } = e.data;
        if (playingURI && actual && playingURI !== uriDe(actual)) return;   // aviso tardío de la canción anterior
        if (!isPaused && Date.now() < silencio) return ct.pause();        // arrancó justo después de pedir silencio
        if (!isPaused) { empezo = true; pendiente = null; clearTimeout(relojCarga); estadoSonido(actual, null); }
        else if (!pendiente) estadoSonido(null, null);
      });
    });
  })).catch(e => { control = null; actual = null; $("#marco").innerHTML = ""; throw e; }).finally(() => { creando = null; });
}
function tocar(id) {
  if (actual !== id) { actual = id; empezo = false; control.loadUri(uriDe(id)); }
  control.play();
}
async function prepararSonido() {
  const id = primera();
  barraSonido(!!(control || creando) && !!(id || sonando || cargando));
  if (!id || control || creando || navigator.connection?.saveData || !navigator.onLine) return;
  barraSonido(true);
  try { await crearReproductor(id); } catch { if (!pendiente) barraSonido(false); }
}
function pausarSonido() {
  aMano = false; asomarBarra();
  if (!sonando && !cargando && !pendiente) return;
  pendiente = null; clearTimeout(relojCarga); silencio = Date.now() + 2500;
  control?.pause(); estadoSonido(null, null);
}
async function oir(id) {
  silencio = 0;
  if (control && actual === id && empezo) { pendiente = null; return control.togglePlay(); }
  pendiente = id; estadoSonido(null, id); barraSonido(true);
  clearTimeout(relojCarga);
  relojCarga = setTimeout(() => { if (pendiente === id && control) { pendiente = null; estadoSonido(null, null); aMano = true; asomarBarra(); avisar("Toca ▶ en el reproductor de abajo"); } }, 9000);
  if (control) return tocar(id);
  try { await crearReproductor(id); }   // al quedar listo toca lo pendiente
  catch { pendiente = null; clearTimeout(relojCarga); estadoSonido(null, null); barraSonido(false); avisar("No se pudo conectar con Spotify. Revisa tu internet."); }
}
function infoSonido() {
  const id = actual || pendiente || primera(); if (!id) return;
  const k = ruta[0] === "total" && E.total ? "total" : ruta[0] === "torneo" ? undefined : "album:" + CANCION.get(id).album.id;
  info(id, k && lista(k).includes(id) ? k : undefined);
}

/* ---------- Abrir con: lleva la canción a la app de música que prefiera cada persona ---------- */
// propio: campo de canciones.json con el enlace exacto. Sin él, se abre la búsqueda de esa app ya escrita.
const APPS = [
  ["Spotify", "spotify", "https://open.spotify.com/search/", '<path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"/>'],
  ["YouTube", "youtube", "https://www.youtube.com/results?search_query=", '<path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>'],
  ["YouTube Music", "", "https://music.youtube.com/search?q=", '<path d="M12 0C5.376 0 0 5.376 0 12s5.376 12 12 12 12-5.376 12-12S18.624 0 12 0zm0 19.104c-3.924 0-7.104-3.18-7.104-7.104S8.076 4.896 12 4.896s7.104 3.18 7.104 7.104-3.18 7.104-7.104 7.104zm0-13.332c-3.432 0-6.228 2.796-6.228 6.228S8.568 18.228 12 18.228s6.228-2.796 6.228-6.228S15.432 5.772 12 5.772zM9.684 15.54V8.46L15.816 12l-6.132 3.54z"/>'],
  ["Apple Music", "", "https://music.apple.com/search?term=", '<path d="M23.994 6.124a9.23 9.23 0 00-.24-2.19c-.317-1.31-1.062-2.31-2.18-3.043a5.022 5.022 0 00-1.877-.726 10.496 10.496 0 00-1.564-.15c-.04-.003-.083-.01-.124-.013H5.986c-.152.01-.303.017-.455.026-.747.043-1.49.123-2.193.4-1.336.53-2.3 1.452-2.865 2.78-.192.448-.292.925-.363 1.408-.056.392-.088.785-.1 1.18 0 .032-.007.062-.01.093v12.223c.01.14.017.283.027.424.05.815.154 1.624.497 2.373.65 1.42 1.738 2.353 3.234 2.801.42.127.856.187 1.293.228.555.053 1.11.06 1.667.06h11.03a12.5 12.5 0 001.57-.1c.822-.106 1.596-.35 2.295-.81a5.046 5.046 0 001.88-2.207c.186-.42.293-.87.37-1.324.113-.675.138-1.358.137-2.04-.002-3.8 0-7.595-.003-11.393zm-6.423 3.99v5.712c0 .417-.058.827-.244 1.206-.29.59-.76.962-1.388 1.14-.35.1-.706.157-1.07.173-.95.045-1.773-.6-1.943-1.536a1.88 1.88 0 011.038-2.022c.323-.16.67-.25 1.018-.324.378-.082.758-.153 1.134-.24.274-.063.457-.23.51-.516a.904.904 0 00.02-.193c0-1.815 0-3.63-.002-5.443a.725.725 0 00-.026-.185c-.04-.15-.15-.243-.304-.234-.16.01-.318.035-.475.066-.76.15-1.52.303-2.28.456l-2.325.47-1.374.278c-.016.003-.032.01-.048.013-.277.077-.377.203-.39.49-.002.042 0 .086 0 .13-.002 2.602 0 5.204-.003 7.805 0 .42-.047.836-.215 1.227-.278.64-.77 1.04-1.434 1.233-.35.1-.71.16-1.075.172-.96.036-1.755-.6-1.92-1.544-.14-.812.23-1.685 1.154-2.075.357-.15.73-.232 1.108-.31.287-.06.575-.116.86-.177.383-.083.583-.323.6-.714v-.15c0-2.96 0-5.922.002-8.882 0-.123.013-.25.042-.37.07-.285.273-.448.546-.518.255-.066.515-.112.774-.165.733-.15 1.466-.296 2.2-.444l2.27-.46c.67-.134 1.34-.27 2.01-.403.22-.043.442-.088.663-.106.31-.025.523.17.554.482.008.073.012.148.012.223.002 1.91.002 3.822 0 5.732z"/>'],
  ["Deezer", "", "https://www.deezer.com/search/", '<path d="M.693 10.024c.381 0 .693-1.256.693-2.807 0-1.55-.312-2.807-.693-2.807C.312 4.41 0 5.666 0 7.217s.312 2.808.693 2.808ZM21.038 1.56c-.364 0-.684.805-.91 2.096C19.765 1.446 19.184 0 18.526 0c-.78 0-1.464 2.036-1.784 5-.312-2.158-.788-3.536-1.325-3.536-.745 0-1.386 2.704-1.62 6.472-.442-1.932-1.083-3.145-1.793-3.145s-1.35 1.213-1.793 3.145c-.242-3.76-.874-6.463-1.628-6.463-.537 0-1.013 1.378-1.325 3.535C6.938 2.036 6.262 0 5.474 0c-.658 0-1.247 1.447-1.602 3.665-.217-1.291-.546-2.105-.91-2.105-.675 0-1.221 2.807-1.221 6.272 0 3.466.546 6.273 1.221 6.273.277 0 .537-.476.736-1.273.32 2.928.996 4.938 1.776 4.938.606 0 1.143-1.204 1.507-3.11.251 3.622.875 6.195 1.602 6.195.46 0 .875-1.023 1.187-2.677C10.142 21.6 11 24 12.004 24c1.005 0 1.863-2.4 2.235-5.822.312 1.654.727 2.677 1.186 2.677.728 0 1.352-2.573 1.603-6.195.364 1.906.9 3.11 1.507 3.11.78 0 1.455-2.01 1.775-4.938.208.797.46 1.273.737 1.273.675 0 1.22-2.807 1.22-6.273-.008-3.457-.553-6.272-1.23-6.272ZM23.307 10.024c.381 0 .693-1.256.693-2.807 0-1.55-.312-2.807-.693-2.807-.381 0-.693 1.256-.693 2.807s.312 2.808.693 2.808Z"/>'],
];
function abrirCon(id) {
  const c = CANCION.get(id), q = encodeURIComponent(`${artista} ${c.nombre}`);
  abrir(`<div class="cab">${cara(c.album)}<div><h2>${esc(c.nombre)}</h2><small>Abrir con</small></div>${cerrarBtn}</div>
    <ul class="apps">${APPS.map(([n, propio, busca, d]) => { const u = propio && https(c[propio]);
      return `<li><a href="${esc(u || busca + q)}" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg><b>${n}</b><small>${u ? "Canción directa" : "Búsqueda"}</small></a></li>`; }).join("")}</ul>
    <p class="suave nota">Se abre fuera de JM Ranking. Tu torneo queda guardado donde lo dejaste.</p>`);
}

/* ---------- Torneo ---------- */
// Cuadro clásico: 1 contra el último, 2 contra el penúltimo… así las favoritas solo se cruzan al final.
function cuadro(n) { let o = [0]; while (o.length < n) { const m = o.length * 2 - 1; o = o.flatMap(x => [x, m - x]); } return o; }
const RONDAS = { 3: "Mejor tercero", 2: "Final", 4: "Semifinal", 8: "Cuartos de final", 16: "Octavos de final" };
const nombreRonda = n => RONDAS[n] || `Ronda de ${n}`;

// Todo el torneo se reconstruye a partir de la siembra y los votos.
function jugar({ siembra, votos, tercero }) {
  let vivos = cuadro(siembra.length).map(i => siembra[i]), v = 0; const hist = [], columnas = [vivos], todos = siembra.length - (tercero ? 0 : 1); let tercer = null;
  while (vivos.length > 1) {
    if (tercero && vivos.length === 2) {
      const [a, b] = hist.slice(-2).map(h => h.pierde);
      if (v >= votos.length) return { a, b, ronda: 3, n: 1, de: 1, hechos: v, todos };
      const g = votos[v++]; tercer = { ronda: 3, gana: g ? b : a, pierde: g ? a : b };
    }
    const sig = [];
    for (let i = 0; i < vivos.length; i += 2) {
      if (v >= votos.length) return { a: vivos[i], b: vivos[i + 1], ronda: vivos.length, n: i / 2 + 1, de: vivos.length / 2, hechos: v, todos };
      const g = votos[v++]; hist.push({ ronda: vivos.length, gana: vivos[i + g], pierde: vivos[i + 1 - g] }); sig.push(vivos[i + g]);
    }
    vivos = sig; columnas.push(sig);
  }
  return { campeona: vivos[0], hist, columnas, tercer };
}
// "torneo" es el actual; "torneo:3", el cuarto de la lista de anteriores. Sin hist, solo se conoce la campeona.
function partida(k) {
  const t = k === "torneo" ? E.torneo : E.campeonas[+k.slice(7)];
  return typeof t === "string" ? { campeona: t } : jugar(t);
}
function anteriores(desde) {
  const l = E.campeonas.slice(desde); if (!l.length) return "";
  return `<h2 class="seccion">Torneos anteriores</h2><ul class="camino anteriores">${l.map((t, i) => {
    const k = "torneo:" + (i + desde), c = CANCION.get(partida(k).campeona), n = t.siembra?.length;
    const datos = [c.album.nombre, n && `${n} canciones`, t.fecha && new Date(t.fecha).toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric" })].filter(Boolean).join(" · ");
    const dentro = `${cara(c.album)}<span><b>${esc(c.nombre)}</b><small>${esc(datos)}</small></span>`;
    return `<li>${n ? `<a href="#/torneo/${i + desde}">${dentro}</a>` : `<div>${dentro}</div>`}<button class="redondo" data-a="compartir" data-k="${k}" aria-label="Compartir el torneo que ganó ${esc(c.nombre)}">${I.compartir}</button></li>`;
  }).join("")}</ul>${l.some(t => t.siembra) ? '<p class="suave nota">Toca un torneo para ver todos sus duelos.</p>' : ""}${l.some(t => typeof t === "string") ? '<p class="suave nota">De los torneos más antiguos solo se guardó la campeona, así que se comparten con un solo diseño.</p>' : ""}`;
}
function inicioTorneo() {
  const n = base("total").length, tams = [16, 32, 64].filter(x => x <= n);
  return `<div class="intro"><h1>Torneo de la mejor canción</h1><p>Dos canciones, eliges una, y así hasta que quede la campeona. Puedes salir y seguir después.</p></div>
    <form id="fTorneo"><fieldset class="opciones"><legend>¿Cuántas canciones compiten?</legend><div class="fila">
      ${tams.map(x => `<label><input type="radio" name="n" value="${x}" ${x === tams[Math.min(1, tams.length - 1)] ? "checked" : ""}><span>${x}<small>${x} duelos</small></span></label>`).join("")}</div></fieldset>
    <fieldset class="opciones"><legend>¿Quiénes entran?</legend><div class="fila">
      <label><input type="radio" name="q" value="top" checked><span>Mis mejores<small>según tus rankings</small></span></label>
      <label><input type="radio" name="q" value="azar"><span>Al azar<small>entran por sorteo</small></span></label></div></fieldset>
    <button class="btn fuerte ancho">Empezar torneo</button></form>
    ${anteriores(0)}`;
}
function carta(id, v) {
  const c = CANCION.get(id);
  return `<div class="puesto"><div class="carta" ${tono(c.album)}><button class="elegir" data-a="votar" data-v="${v}">${cara(c.album)}<span class="texto"><span class="gran">${esc(c.nombre)}</span><small>${esc(c.album.nombre)}</small></span></button><div class="acciones">${botonOir(c, true)}<button class="con" data-a="abrirCon" data-id="${esc(id)}" aria-label="Abrir ${esc(c.nombre)} con otra app">${I.fuera}</button></div></div></div>`;
}
const duelo = j => `<div class="ronda" style="padding-top:10px"><h1 style="font-size:32px">${nombreRonda(j.ronda)}</h1><span>${j.de > 1 ? `Duelo ${j.n} de ${j.de}` : j.ronda === 3 ? "Falta la final" : "Último duelo"}</span></div>
  <div class="avance" role="progressbar" aria-valuemin="0" aria-valuemax="${j.todos}" aria-valuenow="${j.hechos}" aria-label="Avance del torneo"><i style="width:${j.hechos / j.todos * 100}%"></i></div>
  <div class="duelo">${carta(j.a, 0)}<div class="vs">VS</div>${carta(j.b, 1)}</div><p class="suave nota">Toca la que prefieras</p>
  <div class="herramientas"><button class="chico" data-a="desvotar" ${j.hechos ? "" : "disabled"}>${I.undo}Duelo anterior</button><button class="chico" data-a="salirTorneo">${I.cerrar}Abandonar</button></div>`;
const mini = (id, texto, dato) => `<li>${cara(CANCION.get(id).album)}<b>${esc(texto)}</b><span>${esc(dato)}</span></li>`;
function finTorneo(j, i) {
  const { campeona, hist, tercer } = j, c = CANCION.get(campeona), n = id => CANCION.get(id).nombre, pasado = i !== undefined;
  const suyo = hist.filter(h => h.gana === campeona).reverse(), semis = hist.filter(h => h.ronda === 4).map(h => h.pierde);
  const puestos = [campeona, hist.at(-1).pierde, ...(tercer ? [tercer.gana, tercer.pierde] : semis)];
  const rondas = [2, ...(tercer ? [3] : []), 4, 8, 16, 32, 64].map(x => [x, x === 3 ? [tercer] : hist.filter(h => h.ronda === x)]).filter(([, l]) => l.length);
  return `${pasado ? `<a class="atras" href="#/torneo">${I.atras}Torneos</a>` : ""}<div class="campeona" ${tono(c.album)}><p><b>Tu canción campeona</b></p>${cara(c.album)}<h1>${esc(c.nombre)}</h1><p>${esc(nombreAlbum(c.album))}</p></div>
    <div class="pila"><button class="btn fuerte ancho" data-a="compartir" data-k="torneo${pasado ? ":" + i : ""}">${I.compartir}Compartir resultados</button>
      ${!pasado && E.total && lista("total")[0] !== campeona ? '<button class="btn ancho" data-a="coronar">Ponerla n.º 1 en mi ranking total</button>' : ""}
      ${pasado ? "" : '<button class="btn ancho" data-a="otroTorneo">Jugar otro torneo</button>'}</div>
    <h2 class="seccion">Podio</h2><ol class="camino mini puestos">${puestos.map((id, x) => `<li><i class="num">${!tercer && x === 3 ? 3 : x + 1}</i>${mini(id, n(id), CANCION.get(id).album.nombre).slice(4)}`).join("")}</ol>
    <h2 class="seccion">Así llegó</h2><ul class="camino mini">${suyo.map(h => mini(h.pierde, "Venció a " + n(h.pierde), nombreRonda(h.ronda))).join("")}</ul>
    <h2 class="seccion">Todos los duelos</h2>${rondas.map(([x, l]) => `<details class="duelos" ${x < 8 ? "open" : ""}><summary>${nombreRonda(x)}<small>${l.length === 1 ? "1 duelo" : l.length + " duelos"}</small></summary>
      <ul class="camino mini">${l.map(h => `<li>${cara(CANCION.get(h.gana).album)}<div><b>${esc(n(h.gana))}</b><small>le ganó a ${esc(n(h.pierde))}</small></div></li>`).join("")}</ul></details>`).join("")}
    ${pasado ? "" : anteriores(1)}`;
}
vista.addEventListener("submit", e => {
  e.preventDefault(); if (e.target.id !== "fTorneo") return;
  const d = new FormData(e.target), n = +d.get("n"), orden = lista("total");
  let s = orden;
  if (d.get("q") === "azar") {
    const m = [...orden]; for (let i = m.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [m[i], m[j]] = [m[j], m[i]]; }
    const entra = new Set(m.slice(0, n)); s = orden.filter(id => entra.has(id));
  }
  E.torneo = { siembra: s.slice(0, n), votos: [], tercero: true }; guardar(); pintar(true);
});

/* ---------- Imagen para compartir ---------- */
const T = '"Titulos",sans-serif', S = '"Texto",sans-serif', OSCURO = "#121016", CREMA = "#f4f1ea", GRIS = "#b3adbb", ORO = "#efbd2a";
const FIRMA = "JM Ranking · hecho por un fan, solo por diversión · Portadas: Spotify";
// Portadas para dibujar en las imágenes. Si una no carga, devuelve null y se usa el dibujo propio.
const tapas = new Map();
function cargarTapa(al) {
  const u = https(al.portada); if (!u) return Promise.resolve(null);
  if (!tapas.has(u)) tapas.set(u, new Promise(ok => {
    const im = new Image(), no = () => { tapas.delete(u); ok(null); }, reloj = setTimeout(no, 6000);
    im.crossOrigin = "anonymous"; im.onload = () => { clearTimeout(reloj); ok(im); }; im.onerror = () => { clearTimeout(reloj); no(); }; im.src = u;
  }));
  return tapas.get(u);
}
const aBlob = cv => new Promise(ok => cv.toBlob(ok, "image/png"));

// Lienzo con ayudas de dibujo. txt achica la letra hasta que quepa; parrafo reparte en líneas y devuelve cuánto ocupó.
async function lienzo(W, H, fondo, t) {
  await Promise.all(["800 80px Titulos", "600 40px Texto", "400 30px Texto"].map(f => document.fonts.load(f, "Añ1")));
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const x = cv.getContext("2d"); x.fillStyle = fondo; x.fillRect(0, 0, W, H);
  const txt = (s, px, py, tam, max, fuente, peso, color = t, min = 18) => {
    do x.font = `${peso} ${tam}px ${fuente}`; while (x.measureText(s).width > max && (tam -= 1) >= min);
    if (x.measureText(s).width > max) { while (s && x.measureText(s + "…").width > max) s = s.slice(0, -1); s = s.trimEnd() + "…"; }
    x.fillStyle = color; x.fillText(s, px, py);
  };
  const parrafo = (s, px, py, tam, max, lineas, min, fuente = T, peso = 800, color = t, alto = .98) => {
    let l; const partir = () => {
      x.font = `${peso} ${tam}px ${fuente}`; l = [""];
      for (const p of s.split(" ")) { const n = (l.at(-1) + " " + p).trim(); if (x.measureText(n).width > max && l.at(-1)) l.push(p); else l[l.length - 1] = n; }
      return l.length > lineas || l.some(q => x.measureText(q).width > max);
    };
    while (partir() && tam > min) tam -= 2;
    if (l.length > lineas) l = [...l.slice(0, lineas - 1), l.slice(lineas - 1).join(" ")];
    if (py !== null) l.forEach((q, i) => txt(q, px, py + (i + 1) * tam * alto, tam, max, fuente, peso, color, tam));
    return l.length * tam * alto;
  };
  const caja = (px, py, w, h, rad, color, borde) => { x.beginPath(); x.roundRect(px, py, w, h, rad); x.fillStyle = color; x.fill(); if (borde) { x.strokeStyle = borde; x.lineWidth = 2; x.stroke(); } };
  const dibujo = async (al, px, py, z, alfa) => {
    const c = tinta(al), im = new Image();
    im.src = "data:image/svg+xml," + encodeURIComponent(motivo(al).replace("<svg", `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900" color="${c}" fill="none" stroke="${c}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"`));
    await im.decode(); x.globalAlpha = alfa; x.drawImage(im, px, py, z, z); x.globalAlpha = 1;
  };
  // Portada completa, sin recortar ni escribirle encima
  const tapa = async (al, px, py, z) => {
    const im = await cargarTapa(al), rad = Math.min(16, z * .07);
    if (im) { x.save(); x.beginPath(); x.roundRect(px, py, z, z, rad); x.clip(); x.drawImage(im, px, py, z, z); x.restore(); }
    else { caja(px, py, z, z, rad, al.color); await dibujo(al, px, py, z, 1); }
    x.beginPath(); x.roundRect(px, py, z, z, rad); x.strokeStyle = "#ffffff40"; x.lineWidth = 2; x.stroke();
  };
  const franja = () => ALBUMES.filter(a => a.tipo !== "extra").forEach((a, i, l) => { x.fillStyle = a.color; x.fillRect(i * W / l.length, 0, W / l.length + 1, 26); });
  return { cv, x, W, H, txt, parrafo, caja, dibujo, tapa, franja };
}

async function imagen(k) {
  const disco = k.startsWith("album:") && ALBUM.get(k.slice(6)), quien = E.perfil?.nombre, m = 80, W = 1080, H = 1350;
  const L = await lienzo(W, H, disco ? disco.color : OSCURO, disco ? tinta(disco) : CREMA), { txt } = L;
  const ancho = W - 2 * m - (disco ? 210 : 0);
  if (disco) await L.tapa(disco, W - m - 180, 60, 180); else L.franja();
  txt(disco ? disco.nombre : k === "discos" ? "Mis discos en orden" : "Mi Top 10", m, 160, 104, ancho, T, 800);
  txt((quien ? `Ranking de ${quien} · ` : disco ? "Mi ranking del disco · " : "") + artista, m, 218, 36, ancho, S, 400);
  for (const [i, id] of lista(k).slice(0, 10).entries()) {
    const c = k === "discos" ? ALBUM.get(id) : CANCION.get(id), y = 318 + i * 98, sangria = disco ? 100 : 178;
    txt(String(i + 1), m, y, 66, 90, T, 800);
    if (!disco) await L.tapa(c.album || c, m + 86, y - 58, 74);
    txt(c.nombre, m + sangria, y - 6, 42, W - 2 * m - sangria, S, 600);
  }
  txt(FIRMA, m, H - 52, 28, W - 2 * m, S, 400);
  return aBlob(L.cv);
}

// Ancho y alto del cuadro completo según cuántas canciones compiten
const medidaCompleto = n => [(Math.log2(n) + 1) * 290 + 70, Math.max(1350, 390 + n * 76)];
/* Diseños del torneo. Para agregar otro: una función más y su nombre en esta lista. */
const DISENOS = {
  campeona: ["Campeona", async j => {
    const c = CANCION.get(j.campeona), al = c.album, L = await lienzo(1080, 1350, al.color, tinta(al)), m = 80, a = 920;
    await L.tapa(al, m, 90, 600);
    L.txt(E.perfil?.nombre ? `La campeona de ${E.perfil.nombre}` : "Mi canción campeona", m, 800, 44, a, S, 600);
    const y = 830 + L.parrafo(c.nombre, m, 830, 150, a, 2, 60);
    L.txt(`${artista} · ${nombreAlbum(al)}`, m, y + 70, 38, a, S, 400);
    L.txt(FIRMA, m, 1298, 28, a, S, 400);
    return L.cv;
  }],
  camino: ["Camino al título", async j => {
    const c = CANCION.get(j.campeona), al = c.album, t = tinta(al), L = await lienzo(1080, 1350, al.color, t), m = 80, a = 920;
    await L.tapa(al, 1080 - m - 190, 74, 190);
    L.txt(E.perfil?.nombre ? `El torneo de ${E.perfil.nombre}` : "Así ganó mi torneo", m, 120, 38, a - 220, S, 600);
    const y0 = 140 + Math.max(L.parrafo(c.nombre, m, 140, 112, a - 220, 2, 60) + 56, 170), suyos = j.hist.filter(h => h.gana === j.campeona);
    const paso = (1240 - y0) / suyos.length, tam = Math.min(62, paso * .46);
    for (const [i, h] of suyos.entries()) {
      const y = y0 + i * paso, v = CANCION.get(h.pierde), final = h.ronda === 2;
      L.x.globalAlpha = final ? 1 : .16; L.caja(m, y, a, paso - 14, 18, t); L.x.globalAlpha = 1;
      const color = final ? al.color : t, medio = y + (paso - 14) / 2;
      const z = Math.min(150, paso - 34), izq = m + 10 + z + 22, libre = a - z - 60;
      await L.tapa(v.album, m + 10, medio - z / 2, z);
      L.txt(nombreRonda(h.ronda), izq, medio - tam * .28, Math.min(30, paso * .22), libre, S, 600, color);
      L.txt(`vs. ${v.nombre}`, izq, medio + tam * .72, tam, libre, T, 800, color, 30);
    }
    L.txt(FIRMA, m, 1298, 28, a, S, 400);
    return L.cv;
  }],
  podio: ["Podio", async j => {
    const L = await lienzo(1080, 1350, OSCURO, CREMA), final = j.hist.at(-1), semis = j.tercer ? [j.tercer.gana, j.tercer.pierde] : j.hist.filter(h => h.ronda === 4).map(h => h.pierde), m = 60;
    L.franja(); titulo(L, "Mi podio", m);
    const bloque = async (id, n, px, py, w, h, max, eti) => {
      const c = CANCION.get(id), t = tinta(c.album);
      L.caja(px, py, w, h + 40, [26, 26, 0, 0], c.album.color, "#ffffff26");
      L.txt(n, px + 26, py + max * 1.75, max * 1.7, w - 52, T, 800, t);
      const z = max * 2.1; await L.tapa(c.album, px + w - 20 - z, py + 20, z);
      const y = py + max * 2.45 + L.parrafo(c.nombre, px + 26, py + max * 2.45, max, w - 52, 4, 30, T, 800, t, 1.02);
      L.txt(c.album.nombre, px + 26, y + 40, 28, w - 52, S, 400, t);
      L.txt(eti, px + 26, py + h - 24, 27, w - 52, S, 600, t);
    };
    const base = 1010, w = 310;
    await bloque(final.pierde, "2", m, 460, w, base - 460, 56, "Subcampeona");
    await bloque(j.campeona, "1", m + w + 15, 290, w, base - 290, 68, "Campeona");
    // sin duelo por el tercer puesto (torneos antiguos), las dos semifinalistas comparten escalón
    await bloque(semis[0], "3", m + 2 * (w + 15), 560, w, base - 560, 50, j.tercer ? "Mejor tercero" : "Semifinalista");
    L.x.fillStyle = OSCURO; L.x.fillRect(0, base, 1080, 60);
    const c = CANCION.get(semis[1]); L.caja(m, base + 24, 960, 150, 22, c.album.color, "#ffffff26"); await L.tapa(c.album, m + 960 - 132, base + 40, 118);
    L.txt(j.tercer ? "4" : "3", m + 28, base + 132, 96, 80, T, 800, tinta(c.album));
    L.txt(c.nombre, m + 110, base + 98, 54, 690, T, 800, tinta(c.album)); L.txt(`${c.album.nombre} · ${j.tercer ? "Cuarto puesto" : "Semifinalista"}`, m + 110, base + 143, 28, 690, S, 400, tinta(c.album));
    L.txt(FIRMA, m, 1298, 28, 960, S, 400, GRIS);
    return L.cv;
  }],
  final: ["Cuadro final", j => llaves(j.columnas.slice(-4), "Fase final", 1080, 1350, j.tercer)],
  completo: ["Cuadro completo", j => {
    const n = j.columnas[0].length;
    return llaves(j.columnas, `Torneo de ${n} canciones`, ...medidaCompleto(n), j.tercer);
  }],
};
function titulo(L, s, m) {
  L.txt(s, m, 150, 96, L.W - 2 * m, T, 800);
  L.txt((E.perfil?.nombre ? `El torneo de ${E.perfil.nombre} · ` : "") + artista, m, 204, 34, L.W - 2 * m, S, 400, GRIS);
}
// Cuadro de llaves: una columna por ronda y la campeona al final. El recorrido de la campeona va en dorado.
async function llaves(cols, nombre, W, H, tercer) {
  const L = await lienzo(W, H, OSCURO, CREMA), { x } = L, m = 50, hueco = 34, camp = cols.at(-1)[0];
  L.franja(); titulo(L, nombre, m);
  const w = (W - 2 * m - hueco * (cols.length - 1)) / cols.length, y0 = 290, area = H - y0 - 100, fila = area / cols[0].length;
  const cy = (c, i) => y0 + area / cols[c].length * (i + .5), cx = c => m + c * (w + hueco), alto = c => Math.min(fila - 10, 104) * (c === cols.length - 1 ? 1.25 : 1);
  cols.forEach((col, c) => {
    const n = col.length;
    L.txt(n === 1 ? "Campeona" : nombreRonda(n), cx(c), y0 - 22, 25, w, S, 600, n === 1 ? ORO : GRIS);
    if (c) col.forEach((id, i) => [0, 1].forEach(d => {
      const gano = cols[c - 1][i * 2 + d] === id; x.beginPath(); x.strokeStyle = gano ? (id === camp ? ORO : "#8b8494") : "#3d3746"; x.lineWidth = gano && id === camp ? 6 : 3;
      const px = cx(c) - hueco, py = cy(c - 1, i * 2 + d); x.moveTo(px, py); x.lineTo(px + hueco / 2, py); x.lineTo(px + hueco / 2, cy(c, i)); x.lineTo(cx(c), cy(c, i)); if (!gano) x.globalAlpha = .6; x.stroke(); x.globalAlpha = 1;
    }));
  });
  cols.forEach((col, c) => col.forEach((id, i) => {
    const s = CANCION.get(id), al = s.album, h = alto(c), y = cy(c, i) - h / 2, fuera = c < cols.length - 1 && cols[c + 1][i >> 1] !== id;
    L.caja(cx(c), y, w, h, 12, fuera ? "#25212c" : al.color, id === camp ? ORO : "#ffffff26");
    if (fuera) L.caja(cx(c) + 9, y + 9, 7, h - 18, 4, al.color, "#ffffff33");
    const px = cx(c) + (fuera ? 26 : 14), a = w - (fuera ? 38 : 28), color = fuera ? GRIS : tinta(al), lin = h > 58 ? (h > 90 ? 3 : 2) : 1, max = h > 90 ? 28 : 25;
    const q = L.parrafo(s.nombre, px, null, max, a, lin, 19, S, 600, color, 1.12);
    L.parrafo(s.nombre, px, y + (h - q) / 2 - 5, max, a, lin, 19, S, 600, color, 1.12);
  }));
  const u = cols.length - 1;
  await L.tapa(CANCION.get(camp).album, cx(u), cy(u, 0) - alto(u) / 2 - w - 18, w);
  if (tercer) {
    const c = CANCION.get(tercer.gana), h = 104, y = y0 + area - h - 6, t = tinta(c.album);
    L.txt("Mejor tercero", cx(u), y - 16, 25, w, S, 600, GRIS);
    L.caja(cx(u), y, w, h, 12, c.album.color, "#ffffff26");
    const q = L.parrafo(c.nombre, cx(u) + 14, null, 28, w - 28, 3, 19, S, 600, t, 1.12);
    L.parrafo(c.nombre, cx(u) + 14, y + (h - q) / 2 - 5, 28, w - 28, 3, 19, S, 600, t, 1.12);
  }
  L.txt(FIRMA, m, H - 40, 26, W - 2 * m, S, 400, GRIS);
  return L.cv;
}

let urlPrevia, disenoElegido = "campeona", claveCompartida, turno = 0;
async function compartir(k) {
  const torneo = k.startsWith("torneo") && partida(k), yo = ++turno, d = torneo && !torneo.hist ? "campeona" : disenoElegido; claveCompartida = k;
  const elegir = torneo?.hist ? `<div class="disenos" role="group" aria-label="Diseño de la imagen">${Object.entries(DISENOS).map(([id, [n]]) => `<button class="chico" data-a="diseno" data-id="${id}" aria-pressed="${id === d}">${n}</button>`).join("")}</div>` : "";
  const cab = `<div class="cab"><div><h2>Compartir</h2></div>${cerrarBtn}</div>${elegir}`;
  // La hoja se arma completa desde el inicio, con un esqueleto del tamaño exacto de la imagen: al llegar solo se cambia, sin mover nada
  const n = torneo?.hist ? torneo.columnas[0].length : 0, [W, H] = d === "completo" && torneo ? medidaCompleto(n) : [1080, 1350];
  const archivo = b => new File([b], torneo ? `mi-torneo-${d}.png` : "mi-jm-ranking.png", { type: "image/png" });
  const puede = navigator.canShare?.({ files: [archivo(new Blob(["x"]))] }), texto = textoCompartir(k), baja = hoja.open ? hoja.scrollTop : 0;
  abrir(`${cab}<div class="marcoPrevia" style="--razon:${W / H}" aria-busy="true"><div class="previa esqueleto" role="status" aria-label="Creando imagen"></div></div>
    ${d === "completo" && torneo ? '<p class="suave nota">Tiene todos los duelos. Se lee mejor al ampliarla.</p>' : ""}
    <div class="${puede ? "par" : "bloque"}"><button class="btn ${puede ? "" : "fuerte ancho"}" id="bajarImg" disabled>Descargar</button>${puede ? '<button class="btn fuerte" id="enviarImg" disabled>Compartir</button>' : ""}</div>
    <div class="bloque"><b>Texto para acompañarla</b><p class="textoCompartir">${esc(texto)}</p><button class="btn ancho" id="copiarTexto">Copiar texto</button>
      <p class="suave nota">Algunas apps, como Instagram, solo reciben la imagen. Ahí pega el texto.</p></div>`);
  hoja.scrollTop = baja;
  $("#copiarTexto").onclick = async () => { try { await navigator.clipboard.writeText(texto); avisar("Texto copiado"); } catch { prompt("Copia este texto:", texto); } };
  const marco = $(".marcoPrevia"), im = new Image(), vigente = () => yo === turno && hoja.open && marco.isConnected; let blob;
  try {
    blob = torneo ? await aBlob(await DISENOS[d][1](torneo)) : await imagen(k); if (!blob) throw new Error("sin imagen");
    if (!vigente()) return;
    URL.revokeObjectURL(urlPrevia); im.src = urlPrevia = URL.createObjectURL(blob);
    im.className = "previa"; im.alt = `Imagen con ${torneo ? "tu torneo: " + DISENOS[d][0] : "tu ranking"}`; await im.decode().catch(() => {});
  } catch (e) { console.error(e); if (vigente()) marco.innerHTML = "<p>No se pudo crear la imagen. Cierra y vuelve a intentarlo.</p>"; return; }
  if (!vigente()) return;
  marco.replaceChildren(im); marco.removeAttribute("aria-busy");
  const f = archivo(blob), bajar = $("#bajarImg"), enviar = $("#enviarImg");
  bajar.disabled = false; bajar.onclick = () => descargar(blob, f.name);
  if (enviar) { enviar.disabled = false; enviar.onclick = () => navigator.share({ files: [f], text: texto }).catch(e => { if (e.name !== "AbortError") avisar("No se pudo compartir. Prueba con Descargar."); }); }
}

/* ---------- Tutorial animado (botón ?) ---------- */
let paso = 0;
const PASOS = [
  ["Ordena cada disco", "Entra a un disco y arrastra las canciones desde las dos rayas de la derecha. También puedes tocar el nombre y escribir el puesto.",
    (a, c) => `<i class="num n1">1</i><i class="num n2">2</i><i class="num n3">3</i>${[0, 1, 2].map(i => `<div class="f f${i + 1}"><b>${esc(c[i].nombre)}</b>${I.asa}</div>`).join("")}<i class="dedo"></i>`],
  ["Escucha mientras decides", "Toca ▶ para oír un fragmento oficial de Spotify sin salir de la app. Tócalo otra vez para pausarlo.",
    (a, c) => `<div class="f f1"><span class="oir" ${tono(a[0])}><em>${I.play}</em><em>${I.pausa}</em></span><b>${esc(c[0].nombre)}</b></div><div class="onda">${serie(14, i => `<i style="animation-delay:-${(i * 37 % 10) / 10}s"></i>`)}</div><i class="dedo"></i>`],
  ["Junta todo en Discos y Total", "En Discos ordenas los álbumes. En Total se arma tu lista completa con lo que ya elegiste, y la ajustas a tu gusto.",
    (a, c) => [0, 1, 2].map(i => `<div class="col c${i + 1}">${cara(a[i])}</div>`).join("") + [0, 1, 2].map(i => `<div class="f f${i + 1}"><i class="num">${i + 1}</i><b>${esc(a[i].canciones[0].nombre)}</b></div>`).join("")],
  ["Juega el torneo", "Salen dos canciones y eliges una. Antes de la final se define el mejor tercero, y al terminar tienes tu podio del 1 al 4.",
    (a, c) => [0, 1].map(i => `<div class="carta k${i + 1}" ${tono(a[i + 4])}>${cara(a[i + 4])}<b class="gran">${esc(a[i + 4].canciones[0].nombre)}</b></div>`).join("") + '<i class="dedo"></i>'],
  ["Comparte tus resultados", "Cada ranking y cada torneo se vuelve una imagen con las portadas. Los torneos tienen cinco diseños, y puedes volver a los anteriores cuando quieras.",
    (a, c) => `<div class="hojita" ${tono(a[0])}>${motivo(a[0])}<b class="gran">Mi Top</b><i></i><i></i><i></i></div><div class="sube">${I.compartir}</div><span class="globo g1">¿Y el tuyo?</span><span class="globo g2">¡La mía!</span>`],
];
function tutorial() {
  const [t, d, f] = PASOS[paso], a = ALBUMES.filter(x => x.tipo !== "extra"), fin = paso === PASOS.length - 1;
  abrir(`<div class="cab"><div><h2>Cómo funciona</h2><small>Paso ${paso + 1} de ${PASOS.length}</small></div>${cerrarBtn}</div>
    <div class="escena e${paso + 1}" aria-hidden="true">${f(a, a[0].canciones)}</div>
    <div class="paso"><h2>${t}</h2><p>${d}</p></div>
    <div class="par"><button class="btn" data-a="pasoTutorial" data-v="-1" ${paso ? "" : "disabled"}>Atrás</button><button class="btn fuerte" data-a="${fin ? "cerrar" : "pasoTutorial"}" data-v="1">${fin ? "Entendido" : "Siguiente"}</button></div>
    ${fin ? '<p class="suave nota">Puedes guardar una copia de tus rankings desde el botón de ajustes, arriba a la derecha.</p>' : ""}`);
}

/* ---------- Acciones ---------- */
let votando = false;
const ACCIONES = {
  tutorial: () => { paso = 0; tutorial(); },
  pasoTutorial: b => { paso += +b.dataset.v; tutorial(); $("#hoja .fuerte").focus({ preventScroll: true }); },
  ajustes, perfil, apoyar, compartirPagina, infoSonido, cerrar: () => hoja.close(),
  oir: b => oir(b.dataset.id),
  abrirCon: b => abrirCon(b.dataset.id),
  oirDesdeHoja: b => { hoja.close(); oir(b.dataset.id); },
  info: b => info(b.dataset.id || b.closest("li").dataset.id, b.dataset.k),
  subir: b => mueve(b, -1), bajar: b => mueve(b, 1),
  compartir: b => compartir(b.dataset.k),
  diseno: b => { disenoElegido = b.dataset.id; compartir(claveCompartida); },
  deshacer(b) { const k = b.dataset.k; if (!deshacer[k]?.length) return; poner(k, deshacer[k].pop()); guardar(); repintar(); },
  restablecer(b) {
    const k = b.dataset.k, que = k === "discos" ? "de tus discos" : `de "${esc(ALBUM.get(k.slice(6)).nombre)}"`;
    confirmar("¿Volver al orden original?", `Se borra el orden ${que} que hiciste. Solo podrás recuperarlo con Deshacer mientras no cierres la app.`, "Volver al original", () => {
      (deshacer[k] ||= []).push(guardado(k)); poner(k, null); guardar(); repintar(); avisar("Volvió al orden original");
    });
  },
  armar() {
    const antes = E.total, nuevo = ordenInicial();
    if (antes) (deshacer.total ||= []).push(antes);
    E.total = nuevo; guardar(); pintar(true); avisar(antes ? "Listo. Puedes deshacerlo si no te gusta" : "Listo. Ahora ajústalo a tu gusto");
  },
  extra(b) {
    const id = b.dataset.id, si = !E.extras.includes(id);
    E.extras = si ? [...E.extras, id] : E.extras.filter(x => x !== id); guardar(); b.setAttribute("aria-checked", si);
  },
  votar(b) {
    if (votando) return; votando = true; pausarSonido();
    b.closest(".carta").classList.add("gana");
    document.querySelectorAll(".carta").forEach(c => c.classList.contains("gana") || c.classList.add("pierde"));
    E.torneo.votos.push(+b.dataset.v); const j = jugar(E.torneo);
    if (j.campeona) E.campeonas = [{ siembra: [...E.torneo.siembra], votos: [...E.torneo.votos], tercero: E.torneo.tercero, fecha: Date.now() }, ...E.campeonas].slice(0, MAX_TORNEOS);
    guardar();
    setTimeout(() => { votando = false; if (ruta[0] === "torneo") pintar(j.campeona); }, 380);
  },
  desvotar() { if (!votando) { E.torneo.votos.pop(); guardar(); pintar(); } },
  salirTorneo: () => confirmar("¿Abandonar el torneo?", "Se pierden los duelos que ya jugaste.", "Abandonar", () => { E.torneo = null; guardar(); pintar(true); }),
  otroTorneo() { E.torneo = null; guardar(); pintar(true); },
  coronar() { const id = jugar(E.torneo).campeona; if (lista("total").includes(id)) moverA(id, "total", 0); pintar(); avisar("Ya es tu n.º 1"); },
  exportar: () => descargar(new Blob([JSON.stringify(E)], { type: "application/json" }), "jm-ranking-copia.json"),
  importar: () => $("#archivo").click(),
  borrar: () => confirmar("¿Borrar todo?", "Se eliminan tus rankings y tu torneo de este dispositivo. No se puede deshacer.", "Borrar todo", () => { E = vacio(); for (const k in deshacer) delete deshacer[k]; guardar(); pintar(true); avisar("Empezaste de cero"); }),
};
function mueve(b, d) {
  const { id, k } = b.closest("form").dataset;
  moverA(id, k, lista(k).indexOf(id) + d); info(id, k);
  const mismo = cuerpo.querySelector(`[data-a="${d < 0 ? "subir" : "bajar"}"]`); if (!mismo.disabled) mismo.focus();
}
document.addEventListener("click", e => { const b = e.target.closest("[data-a]"); if (b && !b.disabled) ACCIONES[b.dataset.a](b); });

const plano = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function filtrar(q) {
  q = plano(q.trim()); const l = lista("total"), r = q ? l.filter(id => { const c = CANCION.get(id); return plano(c.nombre + " " + c.album.nombre).includes(q); }) : l;
  $(".lista").innerHTML = filas("total", r, !!q) || '<p class="cargando">Ninguna canción coincide.</p>';
}
vista.addEventListener("input", e => { if (e.target.matches(".buscar")) filtrar(e.target.value); });

/* ---------- Arranque ---------- */
async function iniciar() {
  try {
    const r = await fetch("canciones.json"); if (!r.ok) throw new Error(r.status);
    const d = await r.json(); artista = d.artista; ALBUMES = d.albumes;
    for (const a of ALBUMES) { if (!/^#[0-9a-f]{6}$/i.test(a.color)) a.color = "#555555"; ALBUM.set(a.id, a); for (const c of a.canciones) { c.album = a; CANCION.set(c.id, c); } }
  } catch (err) {
    console.error(err);
    vista.innerHTML = '<div class="intro"><h1>No se pudieron cargar las canciones</h1><p>Revisa tu conexión y vuelve a intentarlo.</p></div><button class="btn fuerte ancho" onclick="location.reload()">Reintentar</button>';
    return;
  }
  $("#version").textContent = "Versión " + VERSION;
  E = leer(); pintar();
  addEventListener("hashchange", () => { if (hoja.open) hoja.close(); pintar(true); });
  // Si está abierta en otra pestaña, se mantienen iguales.
  addEventListener("storage", e => { if (e.key === CLAVE) { E = leer(); pintar(); } });
}
iniciar();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => { });
