// Perfil: nombre, nivel, logros y apariencia. Todo se calcula y guarda en el teléfono.
const TRAZOS = {
  figura: '<rect x="24" y="18" width="16" height="22" rx="2.5"/><path d="M28 34h8M28 24h8"/>', pila: '<rect x="20" y="22" width="14" height="19" rx="2"/><path d="M26 18h15v20"/>', album: '<path d="M21 18h20a3 3 0 0 1 3 3v19H21zM27 18v22M32 26h7"/>',
  copa: '<path d="M24 18h16v8a8 8 0 0 1-16 0zM24 21h-4c0 5 2 7 4 7M40 21h4c0 5-2 7-4 7M32 34v5M26 41h12"/>', cambio: '<path d="M20 25h22l-5-5M44 34H22l5 5"/>', rayo: '<path d="M34 16 23 32h8l-2 12 12-17h-8z"/>',
  micro: '<rect x="28" y="16" width="8" height="15" rx="4"/><path d="M23 28a9 9 0 0 0 18 0M32 37v5"/>', lente: '<path d="M20 25v-4a3 3 0 0 1 3-3h4M37 18h4a3 3 0 0 1 3 3v4M44 34v4a3 3 0 0 1-3 3h-4M27 41h-4a3 3 0 0 1-3-3v-4M26 29.500h12"/>'.replace(".5", ".5"),
  mesa: '<rect x="20" y="18" width="10" height="10" rx="2"/><rect x="34" y="18" width="10" height="10" rx="2"/><rect x="20" y="32" width="10" height="10" rx="2"/><rect x="34" y="32" width="10" height="10" rx="2"/>', escudo: '<path d="M32 16l11 4v9c0 7-5 11-11 13-6-2-11-6-11-13v-9zM27 29l4 4 7-8"/>', enviar: '<path d="M20 30 44 18l-8 24-6-9zM30 33l14-15"/>'
};
const RAREZA = { comun: ["#64748b", "#cbd5e1", "Común"], raro: ["#2563eb", "#93c5fd", "Raro"], epico: ["#7c3aed", "#d8b4fe", "Épico"], leyenda: ["#b45309", "#fcd34d", "Legendario"] };
const LOGROS = [
  ["primera", "Primera pegada", "Agrega tu primera figura", "figura", "comun", 1, 50, s => s.distintas], ["diez", "Sobre abierto", "Reúne 10 figuras distintas", "figura", "comun", 10, 60, s => s.distintas],
  ["cien", "Centenar", "Reúne 100 figuras distintas", "pila", "raro", 100, 150, s => s.distintas], ["trescientas", "Gran colección", "Reúne 300 figuras distintas", "pila", "epico", 300, 300, s => s.distintas],
  ["lente", "Buen ojo", "Escanea una figura con la cámara", "lente", "comun", 1, 50, s => s.m.camara], ["mesa", "Mesa llena", "Lee varias figuras a la vez", "mesa", "comun", 1, 60, s => s.m.varias], ["voz", "A viva voz", "Registra una figura por voz", "micro", "comun", 1, 60, s => s.m.voz],
  ["racha", "Gran día", "Consigue 20 nuevas en un día", "rayo", "raro", 20, 120, s => s.dia], ["rep", "Para cambiar", "Junta 25 repetidas", "pila", "comun", 25, 60, s => s.rep],
  ["cambio", "Primer trato", "Registra un intercambio", "cambio", "comun", 1, 80, s => s.cambios], ["cambios", "Negociante", "Registra 10 intercambios", "cambio", "epico", 10, 300, s => s.cambios], ["enviar", "Se busca", "Comparte tu lista o tu enlace", "enviar", "comun", 1, 50, s => s.m.compartir],
  ["mitad", "A medio camino", "Llega al 50 % de un álbum", "album", "raro", 50, 200, s => s.pct], ["completo", "Álbum lleno", "Completa un álbum", "copa", "leyenda", 100, 1000, s => s.pct], ["tres", "Coleccionista múltiple", "Lleva 3 álbumes", "album", "raro", 3, 120, s => s.albumes], ["copia", "Precavido", "Guarda una copia de seguridad", "escudo", "comun", 1, 60, s => s.m.copia]
].map(([id, n, d, i, r, meta, xp, v]) => ({ id, n, d, i, r, meta, xp, v }));
const TITULOS = [[1, "Principiante"], [3, "Aficionado"], [6, "Coleccionista"], [10, "Coleccionista experto"], [15, "Maestro"], [20, "Leyenda"]];
const medalla = l => { const [a, b] = RAREZA[l.r]; return `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 2l26 15v30L32 62 6 47V17z" fill="${a}" stroke="${b}" stroke-width="3" stroke-linejoin="round"/><path d="M32 9l20 11.500v23L32 55 12 43.500v-23z" fill="#ffffff1f"/><g fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${TRAZOS[l.i]}</g></svg>`; };
function resumenPerfil() {
  const l = bd.albumes.map(contarAlbum), suma = c => l.reduce((s, k) => s + k[c], 0);
  return { distintas: suma("distintas"), rep: suma("rep"), albumes: l.length, cambios: (bd.cambios ?? []).length, m: { camara: 0, varias: 0, voz: 0, compartir: 0, copia: 0, ...bd.marcas },
    dia: Math.max(0, ...bd.albumes.flatMap(a => Object.values(a.historial ?? {}).map(x => x.n))), pct: Math.max(0, ...l.filter(k => k.total).map(k => k.tengo >= k.total ? 100 : Math.min(99, Math.floor(k.tengo / k.total * 100)))) };
}
const xpDe = n => 50 * n * (n - 1); // experiencia con la que empieza cada nivel
let primeraVez = !bd.logros;
function revisarLogros(s) {
  const g = bd.logros ??= {}, nuevos = LOGROS.filter(l => !g[l.id] && l.v(s) >= l.meta);
  if (nuevos.length || primeraVez) { for (const l of nuevos) g[l.id] = Date.now(); guardar(); }
  if (nuevos.length && !primeraVez && !$("splash")) setTimeout(() => avisar(nuevos.length === 1 ? `Logro obtenido: ${nuevos[0].n}` : `${nuevos.length} logros obtenidos`, "ok"), 5200);
  if (primeraVez) bd.logrosVistos = Object.keys(g); bd.logrosVistos ??= Object.keys(g); primeraVez = false;
}
let nuevosLogros = [];
function verLogros() { const g = Object.keys(bd.logros ?? {}); nuevosLogros = g.filter(l => !(bd.logrosVistos ?? []).includes(l)); if (nuevosLogros.length) { bd.logrosVistos = g; guardar(); } pintarPerfil(); }
function pintarPerfil() {
  const p = bd.perfil ??= { nombre: "", desde: Date.now() }, s = resumenPerfil(); revisarLogros(s);
  pintarGlobos(); const g = bd.logros, xp = s.distintas * 10 + s.rep * 2 + LOGROS.reduce((t, l) => t + (g[l.id] ? l.xp : 0), 0);
  let n = 1; while (xpDe(n + 1) <= xp) n++;
  const num = x => x.toLocaleString("es"), a = xpDe(n), b = xpDe(n + 1);
  $("pAvatar").textContent = miNombre().charAt(0).toUpperCase(); $("pNombre").textContent = miNombre();
  $("pNivel").textContent = `Nivel ${n}. ${TITULOS.findLast(t => n >= t[0])[1]}`; $("pBarra").style.width = `${(xp - a) / (b - a) * 100}%`; $("pXp").textContent = `${num(xp)} de ${num(b)} XP`;
  $("pDesde").textContent = `Coleccionista desde ${new Date(p.desde).toLocaleDateString("es", { month: "long", year: "numeric" })}. Modo local.`;
  const dato = (n, t) => crear("div", {}, crear("b", { textContent: num(n) }), crear("span", { textContent: t }));
  $("pKpis").replaceChildren(dato(s.albumes, s.albumes === 1 ? "álbum" : "álbumes"), dato(s.distintas, "figuras distintas"), dato(s.cambios, s.cambios === 1 ? "intercambio" : "intercambios"));
  const tengo = LOGROS.filter(l => g[l.id]).sort((x, y) => g[y.id] - g[x.id]), falta = LOGROS.filter(l => !g[l.id]).sort((x, y) => y.v(s) / y.meta - x.v(s) / x.meta);
  $("lCuenta").textContent = `${tengo.length} de ${LOGROS.length}`;
  const item = l => { const e = crear("li", { className: g[l.id] ? "" : "no" }); e.innerHTML = medalla(l); e.append(l.n); if (nuevosLogros.includes(l.id)) e.append(crear("em", { textContent: "Nuevo" })); return e; };
  $("lResumen").replaceChildren(...[...tengo, ...falta].slice(0, 4).map(item));
  const px = falta[0]; $("lProximo").replaceChildren();
  if (px) { const e = crear("div", { className: "proximo" }), v = Math.min(px.v(s), px.meta), barra = crear("div", { className: "progreso" }, crear("i")); e.innerHTML = medalla(px); barra.firstChild.style.width = `${v / px.meta * 100}%`;
    e.append(crear("div", {}, crear("small", { textContent: "Próximo logro" }), crear("div", {}, crear("strong", { textContent: px.n })), crear("div", { textContent: px.d }), crear("div", { className: "medidor" }, barra, crear("b", { textContent: `${v}/${px.meta}` })))); $("lProximo").append(e); }
  const f = document.querySelector("#lFiltro [aria-pressed=true]").dataset.l;
  $("lLista").replaceChildren(...LOGROS.filter(l => f === "todos" || (f === "tengo") === !!g[l.id]).map(l => { const e = crear("li", { className: g[l.id] ? "" : "no" }); e.innerHTML = medalla(l);
    e.append(crear("div", {}, crear("strong", { textContent: l.n }), crear("div", { textContent: l.d }), crear("small", { textContent: `${RAREZA[l.r][2]}, ${l.xp} XP. ${g[l.id] ? "✓ Obtenido" : `${Math.min(l.v(s), l.meta)} de ${l.meta}`}` }))); return e; }));
}
document.querySelectorAll("#lFiltro button").forEach(b => b.onclick = () => { document.querySelectorAll("#lFiltro button").forEach(x => x.setAttribute("aria-pressed", x === b)); pintarPerfil(); entrar($("lLista"), 1); });
$("btnLogros").onclick = () => { $("dLogros").showModal(); };
$("lCerrar").onclick = () => $("dLogros").close();
$("btnNombre").onclick = () => { $("pEntrada").value = bd.perfil?.nombre ?? ""; $("dNombre").showModal(); };
$("pCancelar").onclick = () => $("dNombre").close();
$("fNombrePerfil").onsubmit = e => { e.preventDefault(); bd.perfil.nombre = $("pEntrada").value.trim(); guardar(); $("dNombre").close(); pintarPerfil(); };

function ponerTema(t) {
  document.documentElement.dataset.tema = t; try { localStorage.setItem("album-figuras-tema", t); } catch { /* no se recuerda */ }
  document.querySelector("meta[name=theme-color]").content = t === "claro" ? "#eef2ff" : "#020617";
  document.querySelectorAll("#temas button").forEach(b => b.setAttribute("aria-pressed", b.dataset.tema === t));
}
document.querySelectorAll("#temas button").forEach(b => b.onclick = () => ponerTema(b.dataset.tema));
ponerTema(document.documentElement.dataset.tema === "claro" ? "claro" : "oscuro");
$("btnAyudaFlash").onclick = () => Tutorial.abrir("flash");
