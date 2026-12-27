// Interpreta números dictados en español: "doce, ciento sesenta y uno por dos".
const Voz = (() => {
  const V = { cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300, cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600, seiscientas: 600, setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900 };
  // Devuelve { figuras: [{ c, n }], orden: "" | "borrar" | "terminar" }
  function interpretar(texto) {
    const t = texto.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/(\d)\s*[x×*]\s*(\d)/g, "$1 por $2").replace(/[,.;:]/g, " , ").trim();
    if (/\b(borra|borrar|quita|quitar|elimina|eliminar)\b/.test(t)) return { figuras: [], orden: "borrar" };
    if (/^(termina|terminar|listo|deten|detener|parar|para|basta)\b/.test(t)) return { figuras: [], orden: "terminar" };
    const figuras = [];
    let v = null, nivel = 0, y = false, cant = false;
    const cerrar = () => {
      if (v === null) return;
      if (cant && figuras.length) figuras.at(-1).n = v; else figuras.push({ c: v, n: 1 });
      v = null; nivel = 0; cant = false;
    };
    for (const p of t.split(/\s+/)) {
      if (p === "y") { y = true; continue; }
      if (p === "por") { cerrar(); cant = true; }
      else if (p === "veces" || p === "vez") { cerrar(); if (figuras.length > 1) { const q = figuras.pop(); figuras.at(-1).n = q.c; } }
      else if (/^\d+$/.test(p)) { cerrar(); v = +p; cerrar(); }
      else if (p in V) {
        const x = V[p];
        if (v !== null && nivel === 100 && x < 100 && x > 0) { v += x; nivel = x >= 30 && x % 10 === 0 ? 10 : 1; }
        else if (v !== null && nivel === 10 && y && x > 0 && x < 10) { v += x; nivel = 1; }
        else { cerrar(); v = x; nivel = x >= 100 ? 100 : x >= 30 ? 10 : 1; }
      } else cerrar();
      y = false;
    }
    cerrar();
    return { figuras, orden: "" };
  }

  // Escucha frase por frase y se reactiva sola hasta que se detiene.
  const API = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  let r = null;
  function iniciar({ alOir, alParcial, alError, alCambiar }) {
    if (!API) return alError("Este navegador no permite dictar. Prueba con Chrome.");
    const idioma = /^es/i.test(navigator.language) ? navigator.language : "es-419";
    const este = r = new API();
    let grave = false, inicio = 0, hecho = false;
    Object.assign(este, { lang: idioma, continuous: false, interimResults: true, maxAlternatives: 1 });
    este.onstart = () => { hecho = false; };
    este.onresult = e => { // algunos teléfonos repiten el resultado final: se usa una sola vez por frase
      if (hecho || r !== este) return;
      const x = e.results[e.results.length - 1], t = x[0].transcript;
      if (x.isFinal === false) return alParcial?.(t);
      hecho = true; alOir(t);
    };
    este.onerror = e => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      grave = true;
      alError({ "not-allowed": "No hay permiso para usar el micrófono. Actívalo en los ajustes del navegador para este sitio.", "service-not-allowed": "El dictado está desactivado en este navegador.", "network": "El dictado necesita internet. Revisa tu conexión.", "audio-capture": "No se encontró un micrófono disponible." }[e.error] ?? "El dictado se detuvo. Inténtalo de nuevo.");
    };
    este.onend = () => {
      if (r !== este) return;
      if (grave) return detener(alCambiar);
      setTimeout(() => { if (r === este) try { inicio = Date.now(); este.start(); } catch { detener(alCambiar); } }, Date.now() - inicio < 400 ? 800 : 120);
    };
    try { inicio = Date.now(); este.start(); alCambiar(true); } catch { r = null; alError("No se pudo iniciar el dictado."); }
  }
  function detener(alCambiar) { const x = r; r = null; try { x?.abort(); } catch { /* ya estaba detenido */ } alCambiar?.(false); }
  return { interpretar, iniciar, detener, get activo() { return !!r; } };
})();
