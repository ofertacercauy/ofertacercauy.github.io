/* OFERTACERCA - LO PROPIO DE LA APP
   Filtros en el celular, zona recordada, avisos de quienes prueban e instalación. */

// A dónde llegan los avisos. Con los dos vacíos, cada persona elige por dónde compartirlo.
const AVISOS_DESTINO = {
    whatsapp: "59899902761",  // con código de país y sin signos: 598...
    correo: ""
};

// Contador de visitas (GoatCounter): sin cookies ni datos personales. Vacío: no se cuenta.
const VISITAS = "ofertacerca";

const porId = id => document.getElementById(id);
const enCelular = matchMedia("(max-width: 900px)");

function guardar(clave, valor) {
    try {
        localStorage.setItem(clave, valor);
    } catch {
        // Si no se puede guardar, vale solo para esta visita.
    }
}

/* ---------- Filtros ---------- */

function abrirFiltros(abrir) {
    if (!enCelular.matches) {
        if (abrir) {
            document.querySelector(".marketplace").scrollIntoView();
            porId("zonaManual").focus({ preventScroll: true });
        }
        return;
    }
    document.body.classList.toggle("filtros-abiertos", abrir);
    if (abrir) porId("zonaManual").focus({ preventScroll: true });
    else document.querySelector(".boton-zona").focus({ preventScroll: true });
}

const fondo = document.createElement("button");
fondo.type = "button";
fondo.className = "fondo-filtros";
fondo.setAttribute("aria-label", "Cerrar los filtros");
fondo.addEventListener("click", () => abrirFiltros(false));
document.body.append(fondo);
addEventListener("keydown", evento => {
    if (evento.key === "Escape" && document.body.classList.contains("filtros-abiertos")) abrirFiltros(false);
});
enCelular.addEventListener("change", () => document.body.classList.remove("filtros-abiertos"));

/* ---------- Zona ---------- */

function mostrarZona() {
    const selector = porId("zonaManual");
    const km = porId("radioBusqueda").value;
    const lugar = selector.value ? selector.selectedOptions[0].textContent
        : window.directorioComercios?.estado().hayUbicacion ? "Tu ubicación" : "";
    porId("zonaActual").textContent = lugar ? lugar + (km ? ` · ${km} km` : "") : "Elegí tu zona";
}

new MutationObserver(mostrarZona).observe(porId("miUbicacion"), { childList: true, characterData: true, subtree: true });
porId("radioBusqueda").addEventListener("change", () => { guardar("radio", porId("radioBusqueda").value); mostrarZona(); });
porId("zonaManual").addEventListener("change", () => {
    guardar("zona", porId("zonaManual").value);
    guardar("radio", porId("radioBusqueda").value);
});

// Al volver a abrir la app se usa la última zona elegida
try {
    const zona = localStorage.getItem("zona"), radio = localStorage.getItem("radio");
    if (zona && [...porId("zonaManual").options].some(o => o.value === zona)) {
        porId("zonaManual").value = zona;
        elegirZona(zona);
        if (radio !== null && radio !== porId("radioBusqueda").value) window.directorioComercios.elegirRadio(radio);
    }
} catch {
    // Sin almacenamiento se empieza sin zona.
}
mostrarZona();

// Enlaces compartidos: ?buscar=... abre la app con esa búsqueda
const compartido = new URLSearchParams(location.search).get("buscar");
if (compartido) {
    porId("buscador").value = compartido.slice(0, 120);
    buscarYMostrar();
    history.replaceState(null, "", location.pathname);
}
// Enlaces de ejemplo para comercios: ?ejemplo=... muestra su ficha como destacada
const ejemplo = new URLSearchParams(location.search).get("ejemplo");
if (ejemplo && window.directorioComercios?.verEjemplo(ejemplo.slice(0, 300))) mostrarZona();
document.querySelector('[data-categoria="todos"]').setAttribute("aria-pressed", "true");
porId("portada-resumen").textContent =
    `${(window.REBAJAS?.productos.length || 0).toLocaleString("es-UY")} precios rebajados y ` +
    `${ofertasVigentes().length.toLocaleString("es-UY")} descuentos con tarjeta de comercios de Uruguay.`;

/* ---------- Barra de abajo: marca en qué parte estás ---------- */

const enlaces = [...document.querySelectorAll(".barra-abajo a")];
const secciones = enlaces.map(a => document.querySelector(a.hash));
let pendiente = false;
function marcarSeccion() {
    pendiente = false;
    let actual = 0;
    secciones.forEach((seccion, i) => {
        if (i && seccion && !seccion.hidden && seccion.getBoundingClientRect().top < innerHeight * 0.4) actual = i;
    });
    enlaces.forEach((a, i) => i === actual ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current"));
}
addEventListener("scroll", () => {
    if (!pendiente) requestAnimationFrame(marcarSeccion);
    pendiente = true;
}, { passive: true });
addEventListener("scrollend", marcarSeccion);
new ResizeObserver(marcarSeccion).observe(porId("inicio"));
document.querySelectorAll('a[href="#inicio"]').forEach(a => a.addEventListener("click", evento => {
    evento.preventDefault();
    scrollTo({ top: 0 });
}));

/* ---------- Cartel de prueba: si se cierra, vuelve a los 7 días ---------- */

const SEMANA = 7 * 24 * 60 * 60 * 1000;
const cartel = porId("cartel-prueba");
if (cartel) {
    let cerrado = 0;
    try {
        cerrado = Number(localStorage.getItem("cartelCerrado"));
    } catch {
        // Sin almacenamiento se muestra siempre.
    }
    cartel.hidden = Date.now() - cerrado < SEMANA;
    porId("cerrar-cartel").addEventListener("click", () => {
        guardar("cartelCerrado", Date.now());
        cartel.hidden = true;
    });
}

/* ---------- Avisos ---------- */

// Con motivo y comercio, viene desde la tarjeta de ese comercio
let avisoComercio = "";
let avisoMotivo = "";

function abrirAviso(motivo = "", comercio = null) {
    porId("aviso-estado").textContent = "";
    if (comercio || avisoComercio) porId("aviso-texto").value = "";
    avisoComercio = comercio
        ? [comercio.nombre, comercio.direccion, comercio.localidad, comercio.departamento].filter(Boolean).join(", ") : "";
    avisoMotivo = comercio ? motivo : "";
    const opciones = [...porId("aviso-tipo").options];
    porId("aviso-tipo").selectedIndex = Math.max(0, opciones.findIndex(o => avisoMotivo && o.dataset.motivo === avisoMotivo));
    porId("aviso-comercio").hidden = !avisoComercio;
    porId("aviso-comercio").textContent = avisoComercio;
    porId("aviso-texto").placeholder = avisoMotivo === "cerro" ? "Opcional: si se mudó, contanos a dónde"
        : avisoMotivo === "foto" ? "Opcional: la foto se adjunta en el paso siguiente"
        : "Por ejemplo: en tal comercio el precio era otro";
    porId("aviso").showModal();
}

porId("aviso-enviar").addEventListener("click", async () => {
    const detalle = porId("aviso-texto").value.trim();
    const estado = porId("aviso-estado");
    const motivo = porId("aviso-tipo").selectedOptions[0].dataset.motivo;
    if (!detalle && !(avisoComercio && motivo)) {
        estado.textContent = "Escribí qué viste antes de enviarlo.";
        return porId("aviso-texto").focus();
    }
    const texto = [
        `OfertaCerca - ${porId("aviso-tipo").value}`,
        avisoComercio ? `Comercio: ${avisoComercio}` : null, detalle || null, "",
        `Zona: ${porId("zonaActual").textContent}`,
        `Categoría: ${categoriaActual}`,
        porId("buscador").value ? `Búsqueda: ${porId("buscador").value}` : null,
        `Datos del ${textoMomento(Object.values(window.REBAJAS?.fuentes || {}).sort().at(-1))}`
    ].filter(linea => linea !== null).join("\n");
    const falta = motivo === "foto" ? "adjuntá la foto y tocá Enviar." : "falta que toques Enviar.";
    if (AVISOS_DESTINO.whatsapp) {
        open(`https://wa.me/${AVISOS_DESTINO.whatsapp}?text=${encodeURIComponent(texto)}`, "_blank", "noopener");
        estado.textContent = "Se abrió WhatsApp con el aviso: " + falta;
    } else if (AVISOS_DESTINO.correo) {
        location.href = `mailto:${AVISOS_DESTINO.correo}?subject=${encodeURIComponent("Aviso de OfertaCerca")}&body=${encodeURIComponent(texto)}`;
        estado.textContent = "Se abrió tu correo con el aviso: " + falta;
    } else {
        try {
            if (navigator.share && enCelular.matches) {
                await navigator.share({ text: texto });
                estado.textContent = "Listo, gracias.";
            } else {
                await navigator.clipboard.writeText(texto);
                estado.textContent = "Aviso copiado: pegalo en un mensaje para quien te pasó la app.";
            }
        } catch (error) {
            estado.textContent = error.name === "AbortError" ? "No se envió." : "No se pudo compartir. Copiá el texto y mandalo por mensaje.";
        }
    }
});

/* ---------- Visitas: solo en la página publicada ---------- */

// Quien abre una vez con #no-contar deja de contarse en ese dispositivo; con #contar vuelve
if (location.hash === "#no-contar") guardar("noContar", "1");
if (location.hash === "#contar") guardar("noContar", "");
let contar = VISITAS && location.hostname === "ofertacercauy.github.io" && !navigator.webdriver;
try {
    contar = contar && !localStorage.getItem("noContar");
} catch {
    // Sin almacenamiento se cuenta igual.
}
if (contar) {
    const instalada = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
    new Image().src = `https://${VISITAS}.goatcounter.com/count?` + new URLSearchParams({
        p: instalada ? "/app-instalada" : "/navegador",
        t: instalada ? "Abrieron la app instalada" : "Abrieron en el navegador",
        r: document.referrer.startsWith(location.origin) ? "" : document.referrer,
        rnd: Date.now()
    });
}

/* ---------- Instalación y uso sin conexión (solo cuando está publicada) ---------- */

if (location.protocol.startsWith("http")) {
    const manifiesto = document.createElement("link");
    manifiesto.rel = "manifest";
    manifiesto.href = "app.webmanifest";
    document.head.append(manifiesto);
    navigator.serviceWorker?.register("sw.js").catch(error => console.warn("Sin modo sin conexión:", error));

    addEventListener("beforeinstallprompt", evento => {
        evento.preventDefault();
        const boton = porId("instalar");
        boton.hidden = false;
        boton.onclick = async () => {
            await evento.prompt();
            boton.hidden = true;
        };
    });
}
