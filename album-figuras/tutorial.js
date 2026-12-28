// Tutorial con escenas SVG animadas. Las figuras son dibujos genéricos.
const Tutorial = (() => {
  const OK = "#4ade80", FALTA = "#facc15", ERR = "#fb8585";
  const dorso = (w, h, n) => `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="6" fill="#f6efe6"/><rect x="${-w / 2 + 6}" y="${-h / 2 + 6}" width="${w - 12}" height="${h - 12}" rx="3" fill="#d29a7c"/><path d="M${-w / 2 + 6} ${h / 2 - 6}L${-w * .12} ${h * .18}L${w * .1} ${h / 2 - 6}zM${w * .02} ${h / 2 - 6}L${w * .27} ${h * .12}L${w / 2 - 6} ${h / 2 - 6}z" fill="#b97a5a"/><rect x="${-w * .3}" y="${-h / 2 + 14}" width="${w * .6}" height="11" rx="3" fill="#f6efe6"/><circle r="17" fill="#fffaf3" stroke="#8a4a2e" stroke-width="2.5"/><text y="6" text-anchor="middle" font-size="17" font-weight="700" fill="#8a4a2e">${n}</text>`;
  const chip = (x, t, clase) => `<g transform="translate(${x} 204)"><rect x="-40" y="-13" width="80" height="26" rx="13" fill="#1b2350" stroke="${FALTA}" stroke-width="1.5"/><g class="${clase}"><rect x="-40" y="-13" width="80" height="26" rx="13" fill="#14532d" stroke="${OK}" stroke-width="1.5"/></g><text y="5" text-anchor="middle" font-size="13" fill="#fff">${t}</text></g>`;
  const dedo = c => `<g class="${c}"><circle r="15" fill="#fff" opacity=".3"/><circle r="8" fill="#fff"/></g>`;
  const marco = (w, h, c, k = "") => `<path class="${k}" d="M${-w / 2} ${-h / 2 + 18}v-18h18M${w / 2 - 18} ${-h / 2}h18v18M${w / 2} ${h / 2 - 18}v18h-18M${-w / 2 + 18} ${h / 2}h-18v-18" fill="none" stroke="${c}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
  let desc = "";
  const svg = (css, cuerpo) => `<svg viewBox="0 0 320 230" role="img" aria-label="${desc}"><style>
    #tEscena svg *{transform-box:view-box}
    ${css.replace(/@k (\w+)/g, "@keyframes $1").replace(/anim:(\w+)/g, "animation:$1 6s ease-in-out infinite")}
    @media (prefers-reduced-motion:reduce){#tEscena svg *{animation-play-state:paused!important;animation-delay:-4.2s!important}}
  </style>${cuerpo}</svg>`;

  const general = [
    { t: "Crea tu álbum", p: "En <b>Inicio</b>, agrega un álbum del catálogo, como Los Caballeros del Zodiaco, que ya trae sus formatos. O <b>registra uno nuevo</b> con su nombre y <b>total de figuras</b>.",
      d: "Un álbum cuyas casillas se van llenando",
      e: () => svg(`.c{opacity:0;anim:c1}.a2{animation-delay:.35s!important}.a3{animation-delay:.7s!important}.a4{animation-delay:1.05s!important}.a5{animation-delay:1.4s!important}@k c1{0%,12%{opacity:0}20%,90%{opacity:1}100%{opacity:0}}`,
        `<rect x="50" y="25" width="220" height="180" rx="14" fill="#3b4aa8"/><path d="M160 25v180" stroke="#2a3680" stroke-width="4"/>` +
        [[70, 45], [112, 45], [70, 118], [180, 45], [222, 118], [112, 118], [222, 45], [180, 118]].map(([x, y], i) => `<rect x="${x}" y="${y}" width="32" height="${62}" rx="5" fill="none" stroke="${FALTA}" stroke-width="2" stroke-dasharray="5 4"/>` + (i < 5 ? `<g class="c a${i + 1}"><rect x="${x}" y="${y}" width="32" height="62" rx="5" fill="#d29a7c" stroke="${OK}" stroke-width="2"/><circle cx="${x + 16}" cy="${y + 31}" r="9" fill="#fff"/></g>` : "")).join("")) },
    { t: "Pon la figura boca abajo", p: "El número está en el <b>reverso</b>. Coloca <b>una sola</b> figura sobre la mesa, sin otras debajo, con buena luz y sin sombras sobre el número.",
      d: "Una figura se voltea y muestra el número del reverso",
      e: () => svg(`.f{transform-origin:160px 112px;anim:fr}.r{transform-origin:160px 112px;anim:rv}@k fr{0%,25%{transform:scaleX(1)}38%,92%{transform:scaleX(0)}100%{transform:scaleX(1)}}@k rv{0%,38%{transform:scaleX(0)}51%,82%{transform:scaleX(1)}92%,100%{transform:scaleX(0)}}`,
        `<path d="M20 215L62 130H258L300 215z" fill="#ffffff14"/><g class="f"><g transform="translate(160 112)"><rect x="-62" y="-85" width="124" height="170" rx="6" fill="#fff"/><rect x="-55" y="-78" width="110" height="156" rx="4" fill="#5b8def"/><path d="M0-42l12 27 29 3-22 19 6 29-25-15-25 15 6-29-22-19 29-3z" fill="#ffe07a"/></g></g><g class="r"><g transform="translate(160 112)">${dorso(124, 170, 24)}</g></g>`) },
    { t: "Encuádrala", p: "Hay figuras <b>verticales</b>, <b>horizontales</b> y <b>cuadradas</b>. Acércala hasta llenar el marco. La app detecta la forma sola: el borde pasa de <b class='t-falta'>amarillo</b> a <b class='t-ok'>verde</b>.",
      d: "El marco se ajusta a una figura vertical y luego a una horizontal",
      e: () => svg(`.v{anim:v}.h{anim:h}.z{transform-origin:160px 105px;anim:z}.am{anim:am}.ve{anim:ve}@k v{0%,45%{opacity:1}50%,95%{opacity:0}100%{opacity:1}}@k h{0%,45%{opacity:0}50%,95%{opacity:1}100%{opacity:0}}@k z{0%{transform:scale(.6) rotate(-9deg)}18%,45%{transform:none}50%{transform:scale(.6) rotate(9deg)}68%,95%{transform:none}100%{transform:scale(.6) rotate(-9deg)}}@k am{0%,18%{opacity:1}22%,45%{opacity:0}50%,68%{opacity:1}72%,95%{opacity:0}100%{opacity:1}}@k ve{0%,18%{opacity:0}22%,45%{opacity:1}50%,68%{opacity:0}72%,95%{opacity:1}100%{opacity:0}}`,
        `<g class="v"><g class="z"><g transform="translate(160 105)">${dorso(116, 160, 24)}</g></g><g transform="translate(160 105)">${marco(136, 180, FALTA, "am")}${marco(136, 180, OK, "ve")}</g><text x="160" y="219" text-anchor="middle" font-size="14" fill="#fff">Vertical</text></g>
         <g class="h"><g class="z"><g transform="translate(160 105)">${dorso(188, 132, 7)}</g></g><g transform="translate(160 105)">${marco(210, 152, FALTA, "am")}${marco(210, 152, OK, "ve")}</g><text x="160" y="219" text-anchor="middle" font-size="14" fill="#fff">Horizontal</text></g>`) },
    { t: "Guarda un formato nuevo", p: "Solo si el diseño es nuevo, en <b>Editar</b>, <b>Formatos de lectura</b>. <b>1.</b> Ajusta las cuatro esquinas. <b>2.</b> Arrastra un recuadro sobre el número. Si está en un círculo, la app lo reconoce completo. <b>3.</b> Comprueba lo leído y guarda.",
      d: "Un dedo ajusta una esquina y luego marca el número",
      e: () => svg(`.q{anim:q}.d{anim:d}.m{transform-origin:138px 88px;anim:m}.o{anim:o}.l{anim:l}@k q{0%,10%{d:path("M84 34L252 46L234 176L86 176z")}26%,100%{d:path("M86 34L234 34L234 176L86 176z")}}@k d{0%,10%{transform:translate(252px,46px)}26%{transform:translate(234px,34px)}38%{transform:translate(138px,86px)}56%{transform:translate(184px,126px)}64%{transform:translate(184px,126px);opacity:1}70%,100%{transform:translate(184px,126px);opacity:0}}@k m{0%,38%{transform:scale(0)}56%,64%{transform:scale(1);opacity:1}70%,100%{transform:scale(1);opacity:0}}@k o{0%,66%{opacity:0}74%,96%{opacity:1}100%{opacity:0}}@k l{0%,74%{opacity:0}80%,96%{opacity:1}100%{opacity:0}}`,
        `<g transform="translate(160 105)">${dorso(148, 142, 24)}</g><path class="q" d="M86 34L234 34L234 176L86 176z" fill="none" stroke="${FALTA}" stroke-width="3"/><rect class="m" x="138" y="86" width="46" height="40" fill="none" stroke="${FALTA}" stroke-width="3"/><circle class="o" cx="160" cy="105" r="22" fill="none" stroke="${OK}" stroke-width="4"/>${dedo("d")}<g class="l"><rect x="92" y="188" width="136" height="30" rx="15" fill="#14532d" stroke="${OK}"/><text x="160" y="208" text-anchor="middle" font-size="14" fill="#fff">✓ Se leyó: 24</text></g>`) },
    { t: "Escanea", p: "Apunta sin acercarte demasiado. Cuando <b>Figura</b>, <b>Formato</b> y <b>Número</b> estén en verde, te dirá si es <b class='t-ok'>Nueva</b> o <b class='t-rep'>Repetida</b>. Todo empieza con el botón <b>+</b>.",
      d: "La cámara recorre la figura y los tres indicadores pasan a verde",
      e: () => svg(`.s{anim:s}.k1{anim:k1}.k2{anim:k2}.k3{anim:k3}.n{transform-origin:236px 60px;anim:n}@k s{0%{transform:translateY(0)}25%{transform:translateY(140px)}50%{transform:translateY(0);opacity:1}56%,100%{opacity:0}}@k k1{0%,14%{opacity:0}18%,95%{opacity:1}100%{opacity:0}}@k k2{0%,30%{opacity:0}34%,95%{opacity:1}100%{opacity:0}}@k k3{0%,50%{opacity:0}54%,95%{opacity:1}100%{opacity:0}}@k n{0%,54%{transform:scale(0)}62%,95%{transform:scale(1)}100%{transform:scale(0)}}`,
        `<g transform="translate(130 98)">${dorso(112, 154, 24)}${marco(128, 170, FALTA)}${marco(128, 170, OK, "k3")}</g><rect class="s" x="70" y="24" width="120" height="4" rx="2" fill="#93c5fd"/>${chip(70, "Figura", "k1")}${chip(160, "Formato", "k2")}${chip(250, "Número", "k3")}<g class="n"><rect x="198" y="30" width="104" height="60" rx="14" fill="#14532d" stroke="${OK}" stroke-width="2"/><text x="250" y="58" text-anchor="middle" font-size="24" font-weight="700" fill="#fff">24</text><text x="250" y="78" text-anchor="middle" font-size="14" fill="${OK}">Nueva</text></g>`) },
    { t: "Qué significa cada color", p: "<b class='t-falta'>Amarillo</b>: falta algo, sigue la indicación. <b class='t-error'>Rojo</b>: hay un error, como un formato no guardado. <b class='t-ok'>Verde</b>: correcto. En <b>Biblioteca</b> ves las que tienes y las que faltan.",
      d: "Tres señales: amarillo falta, rojo error, verde correcto",
      e: () => svg(`.p{anim:p}.p2{animation-delay:.6s!important}.p3{animation-delay:1.2s!important}@k p{0%{opacity:.25;transform:translateX(-14px)}12%,88%{opacity:1;transform:none}100%{opacity:.25;transform:translateX(-14px)}}`,
        [[FALTA, "!", "Falta: acerca la figura", "#3d3410"], [ERR, "✕", "Error: formato no guardado", "#4a1a24"], [OK, "✓", "Correcto: número leído", "#14402a"]].map(([c, s, t, f], i) => `<g class="p p${i + 1}"><rect x="24" y="${24 + i * 64}" width="272" height="50" rx="16" fill="${f}" stroke="${c}" stroke-width="2"/><circle cx="52" cy="${49 + i * 64}" r="13" fill="${c}"/><text x="52" y="${54 + i * 64}" text-anchor="middle" font-size="15" font-weight="800" fill="#0a0f24">${s}</text><text x="76" y="${54 + i * 64}" font-size="15" fill="#fff">${t}</text></g>`).join("")) }
  ];

  const tel = `<rect x="104" y="12" width="112" height="206" rx="16" fill="#0a0f24" stroke="#fff" stroke-width="3"/>`;
  const linterna = c => `<path d="M-7 -12h14v5l-4 6v13h-6v-13l-4 -6z" fill="${c}"/>`;
  const flash = [
    { t: "Prueba primero en Chrome", p: "El flash solo se puede encender desde algunos navegadores. En Android abre esta página en <b>Chrome</b>, activa la cámara y toca <b>Flash</b>. En iPhone puede no estar disponible.",
      d: "Un dedo toca el botón Flash dentro de la página",
      e: () => svg(`.d{anim:d}.f{anim:f}.y{anim:y}@k d{0%,15%{transform:translate(250px,215px)}40%{transform:translate(160px,186px)}46%{transform:translate(160px,186px) scale(.8)}52%,90%{transform:translate(160px,186px)}100%{transform:translate(250px,215px)}}@k f{0%,46%{opacity:0}52%,94%{opacity:1}100%{opacity:0}}@k y{0%,46%{opacity:0}52%,94%{opacity:.35}100%{opacity:0}}`,
        `${tel}<g transform="translate(160 96) scale(.75)">${dorso(100, 136, 24)}</g><rect class="y" x="107" y="15" width="106" height="200" rx="14" fill="#fff6c2"/><rect x="126" y="172" width="68" height="28" rx="14" fill="#2a3360" stroke="#fff8"/><rect class="f" x="126" y="172" width="68" height="28" rx="14" fill="${FALTA}"/><text x="160" y="191" text-anchor="middle" font-size="14" font-weight="700" fill="#fff">Flash</text><text class="f" x="160" y="191" text-anchor="middle" font-size="14" font-weight="700" fill="#1b1600">Flash</text>${dedo("d")}`) },
    { t: "Usa la linterna del teléfono", p: "Toca <b>Pausar</b>, desliza desde arriba el panel rápido y toca <b>Linterna</b>. Luego toca <b>Reanudar</b>. En muchos Android se apaga al abrir la cámara; si te pasa, usa el siguiente paso.",
      d: "Un dedo desliza el panel rápido hacia abajo y toca la linterna",
      e: () => svg(`.pn{anim:pn}.d{anim:d}.on{anim:on}@k pn{0%,12%{transform:translateY(-130px)}34%,92%{transform:none}100%{transform:translateY(-130px)}}@k d{0%,12%{transform:translate(160px,24px)}34%{transform:translate(160px,140px)}52%{transform:translate(133px,62px)}58%{transform:translate(133px,62px) scale(.8)}64%,92%{transform:translate(133px,62px)}100%{transform:translate(160px,24px)}}@k on{0%,58%{opacity:0}64%,92%{opacity:1}100%{opacity:0}}`,
        `<clipPath id="cp"><rect x="106" y="14" width="108" height="202" rx="14"/></clipPath>${tel}<g clip-path="url(#cp)"><g transform="translate(160 150) scale(.6)">${dorso(100, 136, 24)}</g><g class="pn"><rect x="106" y="14" width="108" height="122" fill="#2a3360"/>${[[133, 62], [187, 62], [133, 106], [187, 106]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="17" fill="#fff2"/>`).join("")}<g transform="translate(133 62)">${linterna("#fff")}</g><g class="on" transform="translate(133 62)"><circle r="17" fill="${FALTA}"/>${linterna("#1b1600")}</g></g></g>${dedo("d")}`) },
    { t: "Ilumina desde un lado", p: "Una lámpara o la linterna de otro teléfono funciona igual de bien. Ponla <b>a un lado</b>, no de frente: así no deja brillo sobre el número. La app también lee con poca luz.",
      d: "Una lámpara ilumina la figura desde un lado y el número pasa a verde",
      e: () => svg(`.lz{anim:lz}.g{anim:g}@k lz{0%,18%{opacity:0}30%,92%{opacity:.55}100%{opacity:0}}@k g{0%,45%{opacity:0}54%,92%{opacity:1}100%{opacity:0}}`,
        `<path d="M20 215H300" stroke="#fff4" stroke-width="3"/><path d="M40 214h44M62 214V120L92 74" fill="none" stroke="#c3cbe0" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M78 62l34 26 6-24-20-16z" fill="#8f99ff"/><path class="lz" d="M112 86L118 66L262 60L250 206L140 206z" fill="#fff1a8"/><g transform="translate(205 128)">${dorso(108, 150, 24)}<circle class="g" r="23" fill="none" stroke="${OK}" stroke-width="5"/></g>`) }
  ];

  const mini = (x, y, n, c, cls = "") => `<g class="${cls}"><g transform="translate(${x} ${y})"><rect x="-17" y="-22" width="34" height="44" rx="5" fill="#f6efe6"/><rect x="-13" y="-18" width="26" height="36" rx="3" fill="${c}"/><circle r="10" fill="#fff"/><text y="4" text-anchor="middle" font-size="11" font-weight="700" fill="#333">${n}</text></g></g>`;
  const fono = (x, c) => `<rect x="${x}" y="22" width="104" height="186" rx="15" fill="#0a0f24" stroke="${c}" stroke-width="3"/>`;
  const V = "#d29a7c", A = "#8ea2ff";
  const cambio = [
    { t: "Muestra tu código", p: "En <b>Cambiar</b>, <b>Mi código</b>, una persona muestra su QR y la otra lo escanea. Si están lejos, usa <b>Compartir enlace</b> y mándalo por WhatsApp.",
      d: "Un teléfono escanea el código QR de otro",
      e: () => svg(`.s{anim:s}.o{anim:o}@k s{0%,100%{transform:translateY(0)}50%{transform:translateY(70px)}}@k o{0%,48%{opacity:0}56%,94%{opacity:1}100%{opacity:0}}`,
        `${fono(36, "#fff")}${fono(180, A)}<rect x="52" y="74" width="72" height="72" rx="6" fill="#fff"/>${[[58, 80], [100, 80], [58, 122]].map(([x, y]) => `<rect x="${x}" y="${y}" width="18" height="18" fill="none" stroke="#000" stroke-width="5"/>`).join("")}<path d="M84 84h8v8M84 100h30M100 110v26M84 116v20M112 118v10" stroke="#000" stroke-width="5" fill="none"/><g transform="translate(232 110)">${marco(76, 76, FALTA)}${marco(76, 76, OK, "o")}</g><rect class="s" x="196" y="74" width="72" height="4" rx="2" fill="#93c5fd"/>`) },
    { t: "Elige qué cambiar", p: "La app compara los álbumes y propone un cambio parejo. Toca una figura para quitarla o agregarla y luego <b>Enviar solicitud</b>.",
      d: "Dos figuras que se cruzan entre dos personas",
      e: () => svg(`.i{anim:i}.j{anim:j}@k i{0%,15%{transform:translate(0,0)}50%,80%{transform:translate(150px,0)}100%{transform:translate(0,0)}}@k j{0%,15%{transform:translate(0,0)}50%,80%{transform:translate(-150px,0)}100%{transform:translate(0,0)}}`,
        `<circle cx="85" cy="42" r="18" fill="#4f46e5"/><text x="85" y="48" text-anchor="middle" font-size="16" font-weight="700" fill="#fff">Tú</text><circle cx="235" cy="42" r="18" fill="#16a34a"/><text x="235" y="48" text-anchor="middle" font-size="16" font-weight="700" fill="#fff">A</text><path d="M120 42h80" stroke="#fff5" stroke-width="2" stroke-dasharray="5 5"/>${mini(85, 100, 91, V, "i")}${mini(235, 160, 7, A, "j")}`) },
    { t: "Espera la respuesta", p: "La otra persona abre tu enlace y acepta o rechaza. Te devuelve otro enlace: <b>ábrelo</b> y el cambio pasa a <b class='t-falta'>Por validar</b> en Solicitudes.",
      d: "Un mensaje va y otro vuelve con un visto",
      e: () => svg(`.m1{anim:m1}.m2{anim:m2}@k m1{0%{transform:translateX(-40px);opacity:0}15%,90%{transform:none;opacity:1}100%{opacity:0}}@k m2{0%,42%{transform:translateX(40px);opacity:0}58%,90%{transform:none;opacity:1}100%{opacity:0}}`,
        `<g class="m1"><rect x="30" y="40" width="190" height="62" rx="18" fill="#3b4aa8"/><text x="50" y="66" font-size="14" fill="#fff">Te doy: 91</text><text x="50" y="86" font-size="14" fill="#fff">Me das: 7</text></g><g class="m2"><rect x="96" y="126" width="196" height="56" rx="18" fill="#14532d" stroke="${OK}"/><text x="116" y="160" font-size="16" fill="#fff">✓ Acepté tu cambio</text></g>`) },
    { t: "Valida al juntarse", p: "A veces falta alguna figura. En <b>Solicitudes</b>, abre el cambio y <b>quita las que no te trajeron</b>. Solo cuenta lo que confirmes.",
      d: "De tres figuras, una se desmarca porque no llegó",
      e: () => svg(`.v1{anim:v1}.v2{anim:v2}.x{anim:x}.d{anim:d}@k v1{0%,12%{opacity:0}18%,94%{opacity:1}100%{opacity:0}}@k v2{0%,24%{opacity:0}30%,94%{opacity:1}100%{opacity:0}}@k x{0%,56%{opacity:0}62%,94%{opacity:1}100%{opacity:0}}@k d{0%,34%{transform:translate(300px,215px)}52%{transform:translate(250px,110px)}58%{transform:translate(250px,110px) scale(.8)}64%{transform:translate(250px,110px);opacity:1}72%,100%{transform:translate(290px,190px);opacity:0}}`,
        `${mini(70, 100, 91, V)}${mini(160, 100, 92, V)}${mini(250, 100, 93, V)}${[[70, "v1"], [160, "v2"]].map(([x, c]) => `<g class="${c}"><circle cx="${x}" cy="150" r="13" fill="${OK}"/><path d="M${x - 5} 150l4 4 7-8" fill="none" stroke="#0a0f24" stroke-width="3" stroke-linecap="round"/></g>`).join("")}<g class="x"><rect x="230" y="75" width="40" height="50" rx="6" fill="#0a0f24bb"/><circle cx="250" cy="150" r="13" fill="${ERR}"/><path d="M245 145l10 10M255 145l-10 10" stroke="#0a0f24" stroke-width="3" stroke-linecap="round"/></g>${dedo("d")}`) },
    { t: "Guárdalas en tu biblioteca", p: "Lo recibido llega a tu <b>lista por guardar</b> y verás un número en la barra. Revísala en <b>Biblioteca</b> y toca <b>Agregar</b>.",
      d: "Una figura entra al álbum y el contador de la barra desaparece",
      e: () => svg(`.e{anim:e}.g{transform-origin:178px 62px;anim:g}@k e{0%,20%{transform:translate(-90px,0)}50%,92%{transform:none}100%{transform:translate(-90px,0)}}@k g{0%,48%{transform:scale(1)}58%,94%{transform:scale(0)}100%{transform:scale(1)}}`,
        `<path d="M120 60h66a14 14 0 0 1 14 14v100a14 14 0 0 1-14 14h-66z" fill="#3b4aa8"/><path d="M134 60v128" stroke="#2a3680" stroke-width="4"/>${mini(168, 124, 91, V, "e")}<g class="g"><circle cx="198" cy="62" r="17" fill="#ef4444"/><text x="198" y="68" text-anchor="middle" font-size="16" font-weight="700" fill="#fff">2</text></g>`) }
  ];

  const $ = id => document.getElementById(id);
  let pasos = general;
  let n = 0;
  function ver(i) {
    n = i; const p = pasos[i], fin = i === pasos.length - 1;
    $("tEscena").innerHTML = (desc = p.d, p.e()); $("tEtapa").textContent = `Paso ${i + 1} de ${pasos.length}`;
    $("tTitulo").textContent = p.t; $("tTexto").innerHTML = p.p;
    $("tAtras").textContent = "Atrás"; $("tAtras").disabled = !i; $("tSiguiente").textContent = fin ? (pasos !== general ? "Entendido" : "Empezar") : "Siguiente";
    $("tPuntos").replaceChildren(...pasos.map((_, j) => Object.assign(document.createElement("i"), { className: j === i ? "aqui" : "" })));
    $("dTutorial").scrollTop = 0;
  }
  $("tAtras").onclick = () => ver(n - 1);
  $("tSiguiente").onclick = () => n < pasos.length - 1 ? ver(n + 1) : $("dTutorial").close();
  $("dTutorial").addEventListener("close", () => { $("tEscena").innerHTML = ""; });
  return { abrir(guia) { pasos = ({ flash, cambio })[guia] ?? general; ver(0); $("dTutorial").showModal(); } };
})();
