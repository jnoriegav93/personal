// Acceso por dispositivo. Cada dispositivo tiene una llave privada que no se puede exportar;
// dispositivos.json guarda el menú cifrado (AES-256-GCM) y, para cada dispositivo aprobado, una copia
// de la clave del menú que solo su llave puede abrir (ECDH P-256 + HKDF + AES-GCM).
const S = crypto.subtle, enc = new TextEncoder(), dec = new TextDecoder();
export const ARCHIVO = "dispositivos.json", PREFIJO = "JNV1.", VUELTAS = 600000;
const CURVA = { name: "ECDH", namedCurve: "P-256" };

export const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const deB64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const azar = n => crypto.getRandomValues(new Uint8Array(n));

async function cifrar(clave, datos) { const iv = azar(12); return { iv: b64(iv), d: b64(await S.encrypt({ name: "AES-GCM", iv }, clave, datos)) }; }
const abrir = (clave, c) => S.decrypt({ name: "AES-GCM", iv: deB64(c.iv) }, clave, deB64(c.d));
export const cifrarTexto = (clave, t) => cifrar(clave, enc.encode(t));
export const abrirTexto = async (clave, c) => dec.decode(await abrir(clave, c));
const importarMenu = b => S.importKey("raw", b, "AES-GCM", true, ["encrypt", "decrypt"]);
export const claveNueva = () => S.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);

// El código es la llave pública sin el primer byte (siempre 4).
const publica = codigo => { const b = deB64(codigo.slice(PREFIJO.length)); if (b.length !== 64) throw new Error("código incompleto"); return S.importKey("raw", new Uint8Array([4, ...b]), CURVA, true, []); };
export const buscarCodigo = texto => (/JNV1\.[A-Za-z0-9_-]{86}(?![A-Za-z0-9_-])/.exec(texto.replace(/\s+/g, " ")) || [])[0] || null;
export async function huella(codigo) {
  const h = [...new Uint8Array(await S.digest("SHA-256", enc.encode(codigo)))].slice(0, 4).map(x => x.toString(16).padStart(2, "0")).join("").toUpperCase();
  return h.slice(0, 4) + "-" + h.slice(4);
}
async function claveCompartida(privada, otra, codigo) {
  const k = await S.importKey("raw", await S.deriveBits({ name: "ECDH", public: otra }, privada, 256), "HKDF", false, ["deriveKey"]);
  return S.deriveKey({ name: "HKDF", hash: "SHA-256", salt: enc.encode(codigo), info: enc.encode("jnv-menu-v1") }, k, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/* ---------- Dispositivo ---------- */
function base(modo, f) {
  return new Promise((ok, mal) => {
    const r = indexedDB.open("jnv-acceso", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("llaves");
    r.onerror = () => mal(r.error);
    r.onsuccess = () => { const t = r.result.transaction("llaves", modo), q = f(t.objectStore("llaves")); t.oncomplete = () => { ok(q.result); r.result.close(); }; t.onerror = t.onabort = () => mal(t.error); };
  });
}
export async function miDispositivo() {
  let par = await base("readonly", s => s.get("par"));
  if (!par) {
    const nuevo = await S.generateKey(CURVA, false, ["deriveBits"]);
    await base("readwrite", s => s.add(nuevo, "par")).catch(() => { });   // si otra pestaña la creó antes, se usa esa
    par = await base("readonly", s => s.get("par"));
    navigator.storage?.persist?.();
  }
  return { privada: par.privateKey, codigo: PREFIJO + b64(new Uint8Array(await S.exportKey("raw", par.publicKey)).slice(1)) };
}
export async function leerArchivo() {
  const r = await fetch(`${ARCHIVO}?t=${Date.now()}`, { cache: "no-store" });
  if (!r.ok) throw new Error("archivo " + r.status);
  return r.json();
}
// Devuelve el contenido del menú, o null si el dispositivo no está aprobado.
export async function entrar(datos, { privada, codigo }) {
  const yo = datos.dispositivos.find(d => d.codigo === codigo); if (!yo) return null;
  const epk = await S.importKey("raw", deB64(yo.epk), CURVA, false, []);
  const menu = await importarMenu(await abrir(await claveCompartida(privada, epk, codigo), yo.clave));
  return JSON.parse(await abrirTexto(menu, datos.menu));
}

/* ---------- Administrador ---------- */
const deMaestra = async (maestra, sal, vueltas) => S.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: vueltas },
  await S.importKey("raw", enc.encode(maestra.toUpperCase().replace(/[^A-Z0-9]/g, "")), "PBKDF2", false, ["deriveKey"]), { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
export async function abrirComoAdmin(datos, maestra) {
  const kek = await deMaestra(maestra, deB64(datos.admin.sal), datos.admin.vueltas);
  return { kek, menu: await importarMenu(await abrir(kek, datos.admin.clave)) };
}
async function envolver(menu, codigo) {
  const e = await S.generateKey(CURVA, true, ["deriveBits"]), k = await claveCompartida(e.privateKey, await publica(codigo), codigo);
  return { epk: b64(await S.exportKey("raw", e.publicKey)), clave: await cifrar(k, await S.exportKey("raw", menu)) };
}
export async function crear(maestra, contenido) {
  const sal = azar(16), menu = await claveNueva(), kek = await deMaestra(maestra, sal, VUELTAS);
  return { v: 1, admin: { sal: b64(sal), vueltas: VUELTAS, clave: await cifrar(kek, await S.exportKey("raw", menu)) }, menu: await cifrarTexto(menu, JSON.stringify(contenido)), dispositivos: [] };
}
export async function aprobar(datos, { menu }, codigo, nombre) {
  const d = { id: await huella(codigo), codigo, ...await envolver(menu, codigo), nombre: await cifrarTexto(menu, nombre || "Sin nombre"), fecha: new Date().toISOString().slice(0, 10) };
  return { ...datos, dispositivos: [...datos.dispositivos.filter(x => x.codigo !== codigo), d] };
}
// Quita un dispositivo y cambia la clave del menú, para que su copia anterior ya no sirva.
export async function quitar(datos, llaves, codigo) {
  const menu = await claveNueva(), quedan = datos.dispositivos.filter(d => d.codigo !== codigo);
  const nuevos = await Promise.all(quedan.map(async d => ({ ...d, ...await envolver(menu, d.codigo), nombre: await cifrarTexto(menu, await abrirTexto(llaves.menu, d.nombre)) })));
  return {
    llaves: { kek: llaves.kek, menu },
    datos: { ...datos, admin: { ...datos.admin, clave: await cifrar(llaves.kek, await S.exportKey("raw", menu)) }, menu: await cifrarTexto(menu, await abrirTexto(llaves.menu, datos.menu)), dispositivos: nuevos },
  };
}
export const aTexto = d => `{\n  "v": ${d.v},\n  "admin": ${JSON.stringify(d.admin)},\n  "menu": ${JSON.stringify(d.menu)},\n  "dispositivos": [${d.dispositivos.map(x => "\n    " + JSON.stringify(x)).join(",")}${d.dispositivos.length ? "\n  " : ""}]\n}\n`;
