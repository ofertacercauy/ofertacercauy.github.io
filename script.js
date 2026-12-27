/* =========================================
   OFERTACERCA - SISTEMA PRINCIPAL
   Las ofertas están en datos/ofertas.js y los comercios en directorio.js
========================================= */

const OFERTAS_POR_TANDA = 9;
const REBAJAS_POR_TANDA = 12;
const TARJETAS = ["BROU crédito", "BROU débito", "Santander", "Scotiabank", "BBVA", "Itaú", "PassCard", "Prex"];

let categoriaActual = "todos";
let criterioOrden = "";
let ofertasVisibles = OFERTAS_POR_TANDA;
let rebajasVisibles = REBAJAS_POR_TANDA;
let tarjetasElegidas = [];
let soloMias = false;
let ultimosFiltros = "";

try {
    // Antes había una sola opción "BROU": ahora son crédito y débito
    const guardadas = (JSON.parse(localStorage.getItem("misTarjetas")) || [])
        .flatMap(nombre => nombre === "BROU" ? ["BROU crédito", "BROU débito"] : nombre);
    tarjetasElegidas = TARJETAS.filter(nombre => guardadas.includes(nombre));
    soloMias = localStorage.getItem("soloMisTarjetas") === "1";
} catch {
    // Sin almacenamiento disponible se muestran todas las tarjetas.
}


/* =========================================
   VIGENCIA Y DÍAS DE LAS OFERTAS
========================================= */

function textoKm(km) {
    return km < 1 ? `${Math.max(100, Math.round(km * 10) * 100)} m` : `${km.toFixed(1).replace(".", ",")} km`;
}

function fechaDeHoy() {
    const hoy = new Date();
    const dos = numero => String(numero).padStart(2, "0");
    return `${hoy.getFullYear()}-${dos(hoy.getMonth() + 1)}-${dos(hoy.getDate())}`;
}

const TODAS_LAS_OFERTAS = [
    ...(window.OFERTAS || []),
    ...(window.OFERTAS_AUTO?.ofertas || [])
].filter(oferta => {
    const hoy = fechaDeHoy();
    return (!oferta.desde || oferta.desde <= hoy) && (!oferta.hasta || hoy <= oferta.hasta);
});

function ofertasVigentes() {
    return TODAS_LAS_OFERTAS;
}

// ¿Se paga con una de las tarjetas que marcó la persona?
function esMia(oferta) {
    const banco = oferta.banco || "BROU";
    if (banco !== "BROU") return tarjetasElegidas.includes(banco);
    // Lo que dice el medio de pago manda; si no aclara, se mira el detalle
    const texto = /cr[eé]dito|d[eé]bito/i.test(oferta.pago) ? oferta.pago : `${oferta.detalle} ${oferta.condiciones || ""}`;
    const credito = /cr[eé]dito/i.test(texto), debito = /d[eé]bito/i.test(texto);
    return tarjetasElegidas.includes("BROU crédito") && (credito || !debito || /Platinum|Oro/.test(texto)) ||
        tarjetasElegidas.includes("BROU débito") && (debito || !credito);
}

function tengoTarjeta(oferta) {
    return !tarjetasElegidas.length || !soloMias || esMia(oferta);
}

// true, false, o null si el banco pone fechas o condiciones especiales
function valeHoy(oferta) {
    if (oferta.diasTexto) return null;
    return !oferta.dias || oferta.dias.includes(new Date().getDay());
}

function textoDias(oferta) {
    if (oferta.diasTexto) return oferta.diasTexto;
    if (!oferta.dias) return "Todos los días";
    const nombres = ["domingos", "lunes", "martes", "miércoles", "jueves", "viernes", "sábados"];
    // La semana empieza el lunes
    const dias = [...oferta.dias]
        .sort((a, b) => (a + 6) % 7 - (b + 6) % 7)
        .map(dia => nombres[dia]);
    const texto = dias.length > 1
        ? `${dias.slice(0, -1).join(", ")} y ${dias.at(-1)}`
        : dias[0];
    return texto[0].toUpperCase() + texto.slice(1);
}

function textoFecha(fecha) {
    return fecha.split("-").reverse().join("/");
}


/* =========================================
   BUSCADOR, CATEGORÍAS Y ZONA
========================================= */

function buscarComercio() {
    window.directorioComercios?.buscar(
        document.getElementById("buscador").value
    );
}

// Baja hasta donde haya resultados: primero los precios, después los descuentos y al final los comercios
function irAResultados() {
    const preciosPrimero = !["restaurante", "turismo", "automotor"].includes(categoriaActual);
    const hay = {
        rebajas: !document.getElementById("rebajas").hidden && document.querySelector(".rebaja"),
        ofertas: document.querySelector(".ofertas-grid article")
    };
    const destino = (preciosPrimero ? ["rebajas", "ofertas"] : ["ofertas", "rebajas"]).find(id => hay[id]);
    if (destino) return document.getElementById(destino).scrollIntoView();
    window.directorioComercios?.irAResultados();
}

// Botón "Buscar" o tecla Enter
function buscarYMostrar() {
    buscarComercio();
    window.directorioComercios?.soltarCategoriaSiVacio();
    irAResultados();
}

function filtrarCategoria(categoria, bajar = true) {
    categoriaActual = categoria;
    document.querySelectorAll("[data-categoria]").forEach(boton =>
        boton.setAttribute("aria-pressed", String(boton.dataset.categoria === categoria)));
    window.directorioComercios?.elegirCategoria(categoria);
    if (bajar) irAResultados();
}

function obtenerUbicacion() {
    window.directorioComercios?.pedirUbicacion();
}

function elegirZona(zona) {
    window.directorioComercios?.elegirZona(zona);
}

function filtrarDistancia() {
    window.directorioComercios?.elegirRadio(
        document.getElementById("radioBusqueda").value
    );
}


/* =========================================
   MOSTRAR OFERTAS
   directorio.js la llama cada vez que cambia un filtro
========================================= */

function crearElemento(etiqueta, clase, texto) {
    const elemento = document.createElement(etiqueta);
    if (clase) elemento.className = clase;
    if (texto) elemento.textContent = texto;
    return elemento;
}

// Los dibujos están en index.html como <symbol id="i-...">
function crearIcono(nombre) {
    const plantilla = document.createElement("template");
    plantilla.innerHTML = `<svg class="icono" aria-hidden="true"><use href="#i-${nombre}"></use></svg>`;
    return plantilla.content.firstChild;
}

function conIcono(elemento, nombre) {
    elemento.prepend(crearIcono(nombre), " ");
    return elemento;
}

// Botón para mandar una oferta por WhatsApp. El enlace abre la app buscando eso mismo.
function crearCompartir(nombre, lineas, clase = "", texto = "") {
    const publicada = location.protocol === "https:";
    const mensaje = [...lineas.filter(Boolean),
        publicada && `Lo vi en OfertaCerca: ${location.origin}${location.pathname}?buscar=${encodeURIComponent(nombre)}`
    ].filter(Boolean).join("\n");
    const enlace = crearElemento("a", `boton-compartir ${clase}`.trim());
    enlace.href = `https://wa.me/?text=${encodeURIComponent(mensaje)}`;
    enlace.target = "_blank";
    enlace.rel = "noopener noreferrer";
    enlace.setAttribute("aria-label", `Compartir ${nombre} por WhatsApp`);
    enlace.title = "Compartir por WhatsApp";
    enlace.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.5l6.8-4M8.6 13.5l6.8 4"/></svg>`;
    enlace.append(texto);
    return enlace;
}

function compartirOferta(oferta, clase, texto) {
    const lugar = [oferta.localidad, (oferta.departamentos || []).length < 4 && (oferta.departamentos || []).join(", ")]
        .filter(Boolean).join(" - ");
    return crearCompartir(oferta.titulo, [
        `🏷️ *${oferta.titulo}*: ${oferta.beneficio} con ${oferta.pago}`,
        `📅 ${textoDias(oferta)}${oferta.hasta ? `, hasta el ${textoFecha(oferta.hasta)}` : ""}`,
        oferta.tope && `Tope: ${oferta.tope}`,
        lugar && `📍 ${lugar}`,
        `Condiciones: ${oferta.fuente}`
    ], clase, texto);
}

const ICONOS = {
    supermercado: "carro",
    restaurante: "cubiertos",
    ropa: "remera",
    farmacia: "pastilla",
    tecnologia: "celular",
    ferreteria: "llave",
    hogar: "casa",
    automotor: "auto",
    servicios: "tijera",
    turismo: "valija",
};

function textoLugar(oferta, cerca, km) {
    const lugar = [oferta.localidad, (oferta.departamentos || []).join(", ")]
        .filter(Boolean).join(" - ");
    if (km !== null && km !== undefined) {
        return oferta.puntos || cerca
            ? `A ${textoKm(km)}${cerca && !oferta.puntos ? `: ${cerca.comercio}` : ""}`
            : `${lugar} (${km < 1 ? "en tu zona" : `a unos ${Math.round(km)} km`})`;
    }
    if (lugar) return lugar;
    return cerca ? "" : "Consultá los locales adheridos";
}

function crearTarjetaOferta(oferta, cerca, km) {
    const tarjeta = crearElemento("article", "comercio");

    const portada = crearElemento("div", "portada-oferta");
    portada.append(crearFoto(fotoOferta(oferta), "logo-local", iconoRubro(oferta.titulo, oferta.categoria, oferta.tipoLocal)));
    const hoy = valeHoy(oferta);
    portada.append(crearElemento("span", "etiqueta-descuento", oferta.beneficio));
    if (esMia(oferta)) portada.append(crearElemento("span", "etiqueta-mia", "Tu tarjeta"));
    if (hoy !== null) {
        portada.append(crearElemento("span", hoy ? "etiqueta-hoy vale-hoy" : "etiqueta-hoy",
            hoy ? "Vale hoy" : "Hoy no"));
    }

    const datos = crearElemento("div", "datos-producto");
    datos.append(
        crearElemento("p", "tipo-producto", `${oferta.banco || "BROU"} · ${textoDias(oferta)}`),
        crearElemento("h3", "", oferta.titulo),
        crearElemento("p", "nombre-producto", oferta.detalle)
    );

    const lugar = textoLugar(oferta, cerca, km);
    if (lugar) datos.append(conIcono(crearElemento("p", "ubicacion", lugar), "pin"));

    const info = crearElemento("div", "info-promocion");
    info.append(conIcono(crearElemento("p", "", oferta.pago), "tarjeta"));
    if (oferta.tope) info.append(crearElemento("p", "", `Tope de descuento: ${oferta.tope}.`));
    info.append(crearElemento("p", "", oferta.hasta
        ? `Vigente hasta el ${textoFecha(oferta.hasta)}.`
        : "La entidad no publica fecha de fin."));
    if (oferta.condiciones) {
        info.append(crearElemento("p", "condiciones-promocion", oferta.condiciones));
    }
    datos.append(info);

    if (cerca) {
        const ver = crearElemento("button", "boton-comercios", cerca.cantidad === 1
            ? "Ver el comercio"
            : `Ver ${cerca.cantidad.toLocaleString("es-UY")} comercios`);
        ver.type = "button";
        ver.addEventListener("click", () =>
            window.directorioComercios.verOferta(oferta.id, oferta.titulo));
        datos.append(ver);
    }

    const enlace = crearElemento("a", "boton-oferta", "Ver promoción oficial");
    enlace.href = oferta.fuente;
    enlace.target = "_blank";
    enlace.rel = "noopener noreferrer";
    datos.append(enlace, compartirOferta(oferta, "ancho", "Compartir por WhatsApp"));

    tarjeta.append(portada, datos);
    return tarjeta;
}

function mostrarOfertas() {
    const contenedor = document.querySelector(".ofertas-grid");
    const directorio = window.directorioComercios;
    if (!contenedor || !directorio) return;

    const { departamento, porOferta, radio, hayUbicacion } = directorio.estado();
    const consulta = document.getElementById("buscador")?.value || "";

    // Al cambiar un filtro se vuelve a la primera tanda
    const filtros = JSON.stringify([departamento, radio, hayUbicacion, consulta,
        categoriaActual, tarjetasElegidas, soloMias, criterioOrden]);
    if (filtros !== ultimosFiltros) {
        ultimosFiltros = filtros;
        ofertasVisibles = OFERTAS_POR_TANDA;
        rebajasVisibles = REBAJAS_POR_TANDA;
    }

    const distancias = new Map();
    const ofertas = ofertasVigentes().filter(oferta => {
        if (!tengoTarjeta(oferta)) return false;
        if (categoriaActual !== "todos" && oferta.categoria !== categoriaActual) return false;

        const km = porOferta.get(oferta.id)?.km ?? directorio.kmHasta(oferta);
        // Si vale en este departamento pero el único local ubicado queda lejos, no engañar con los km
        const lejos = km > 40 && oferta.departamentos?.length > 1 &&
            oferta.departamentos.includes(departamento) && !oferta.puntos;
        distancias.set(oferta.id, lejos ? null : km);

        // Unida a comercios: se muestra si alguno está entre los resultados
        if (porOferta.has(oferta.id)) return true;
        if (oferta.comercios && departamento) return false;

        if (km !== null) {
            if (radio && km > radio) return false;
        }
        if ((km === null || !radio) && departamento && oferta.departamentos &&
            !oferta.departamentos.includes(departamento)) {
            return false;
        }

        return directorio.coincide([oferta.titulo, oferta.detalle, oferta.pago, oferta.localidad,
            ...(oferta.departamentos || [])].filter(Boolean).join(" "), consulta);
    });

    const orden = criterioOrden || (hayUbicacion ? "cercania" : "hoy");
    const selector = document.getElementById("ordenOfertas");
    if (selector) selector.value = orden;
    const km = oferta => distancias.get(oferta.id) ?? Infinity;
    const hoy = oferta => valeHoy(oferta) === true ? 0 : valeHoy(oferta) === null ? 1 : 2;
    ofertas.sort((a, b) => {
        // Siempre primero lo que se paga con las tarjetas propias
        if (esMia(a) !== esMia(b)) return esMia(b) - esMia(a);
        if (orden === "vence") {
            return (a.hasta || "9999").localeCompare(b.hasta || "9999");
        }
        if (orden !== "descuento" && hoy(a) !== hoy(b)) return hoy(a) - hoy(b);
        if (orden === "cercania" && km(a) !== km(b)) return km(a) - km(b);
        if (orden === "hoy") {
            // Primero las que se sabe en cuántos comercios valen
            const alcance = o => porOferta.get(o.id)?.cantidad || 0;
            if (alcance(a) !== alcance(b)) return alcance(b) - alcance(a);
        }
        return b.descuento - a.descuento;
    });

    contenedor.replaceChildren(...ofertas.slice(0, ofertasVisibles).map(oferta =>
        crearTarjetaOferta(oferta, porOferta.get(oferta.id), distancias.get(oferta.id))));

    if (!ofertas.length) {
        contenedor.append(crearElemento("p", "ofertas-vacio",
            "No hay ofertas vigentes con esos filtros. Abajo podés ver los comercios."));
    }

    const verMas = document.getElementById("ver-mas-ofertas");
    verMas.hidden = ofertas.length <= ofertasVisibles;
    verMas.textContent = `Ver más ofertas (quedan ${ofertas.length - ofertasVisibles})`;

    // Con un radio elegido se separa lo confirmado de lo que no informa ubicación exacta
    const ubicadas = ofertas.filter(oferta => distancias.get(oferta.id) !== null).length;
    document.querySelector(".contador-ofertas").textContent = radio && hayUbicacion
        ? `${ubicadas} a menos de ${radio} km · ${ofertas.length - ubicadas} sin distancia exacta`
        : ofertas.length + (ofertas.length === 1 ? " oferta" : " ofertas");

    mostrarHoy(consulta, porOferta, radio, hayUbicacion);
    mostrarRebajas(consulta);
}


/* =========================================
   HOY TE CONVIENE
   Lo que seguro vale hoy, con tus tarjetas y a una distancia conocida
========================================= */

const HOY_CANTIDAD = 6;
const HOY_KM = 20;  // si no se eligió una distancia
const HOY_AMPLIAR = [10, 20, 50];  // si no hay nada tan cerca, se busca hasta acá
const HOY_MINIMO = 3;  // al ampliar, se sigue hasta juntar estos

// Los descuentos que seguro valen hoy hasta esa distancia
function elegirParaHoy(porOferta, limite) {
    const candidatas = ofertasVigentes()
        .filter(oferta => (!tarjetasElegidas.length || esMia(oferta)) && valeHoy(oferta) === true)
        .map(oferta => ({ oferta, cerca: porOferta.get(oferta.id),
            km: porOferta.get(oferta.id)?.km ?? window.directorioComercios.kmHasta(oferta) }))
        .filter(({ km }) => km !== null && km <= limite)
        // Primero lo que no vale todos los días, después el descuento más grande y lo más cercano
        .sort((a, b) => Boolean(b.oferta.dias) - Boolean(a.oferta.dias) ||
            b.oferta.descuento - a.oferta.descuento || a.km - b.km);

    // Variado: un comercio una sola vez y no más de dos por rubro
    const elegidas = [], nombres = new Set(), rubros = {};
    for (const candidata of candidatas) {
        const { titulo, categoria } = candidata.oferta;
        const nombre = titulo.toLowerCase();
        if (nombres.has(nombre) || (rubros[categoria] || 0) >= 2) continue;
        nombres.add(nombre);
        rubros[categoria] = (rubros[categoria] || 0) + 1;
        elegidas.push(candidata);
        if (elegidas.length === HOY_CANTIDAD) break;
    }
    return elegidas;
}

function mostrarHoy(consulta, porOferta, radio, hayUbicacion) {
    const seccion = document.getElementById("hoy");
    if (!seccion) return;
    // Al buscar o elegir una categoría van directo los resultados
    seccion.hidden = Boolean(consulta.trim()) || categoriaActual !== "todos";
    if (seccion.hidden) return;

    const dia = new Date().toLocaleDateString("es-UY", { weekday: "long" });
    document.getElementById("hoy-titulo").textContent = `Hoy ${dia} te conviene`;
    const lista = document.getElementById("hoy-lista");
    const info = document.getElementById("hoy-info");
    const boton = document.getElementById("hoy-boton");
    const tarjetas = tarjetasElegidas.length ? `con ${tarjetasElegidas.join(", ")}` : "con cualquier tarjeta";
    boton.hidden = hayUbicacion;
    if (!hayUbicacion) {
        info.textContent = "Elegí tu zona y te mostramos los descuentos que valen hoy cerca tuyo.";
        return lista.replaceChildren();
    }

    const limite = radio || HOY_KM;
    let elegidas = elegirParaHoy(porOferta, limite);
    let hasta = limite;
    if (!elegidas.length) {
        const todos = window.directorioComercios.masCercanoPorOferta();
        for (const km of HOY_AMPLIAR.filter(km => km > limite)) {
            const otras = elegirParaHoy(todos, km);
            if (otras.length > elegidas.length) [elegidas, hasta] = [otras, km];
            if (elegidas.length >= HOY_MINIMO) break;
        }
    }
    const maximo = Math.max(limite, ...HOY_AMPLIAR);
    info.textContent = !elegidas.length
        ? `Hoy no encontramos descuentos confirmados a menos de ${maximo} km, ${tarjetas}. Más abajo están los de otros días y los que no informan dónde valen.`
        : hasta > limite
            ? `Hoy no hay a menos de ${limite} km, ${tarjetas}. Estos son los más cercanos, hasta ${hasta} km.`
            : `Descuentos que valen hoy a menos de ${limite} km, ${tarjetas}.`;

    lista.replaceChildren(...elegidas.map(({ oferta, cerca, km }) => {
        const tarjeta = crearElemento("article", "hoy-tarjeta");
        const icono = crearFoto(fotoOferta(oferta), "hoy-icono", iconoRubro(oferta.titulo, oferta.categoria, oferta.tipoLocal));
        const titulo = crearElemento("h3");
        const enlace = crearElemento("a", "enlace-tarjeta", oferta.titulo);
        enlace.href = oferta.fuente;
        enlace.target = "_blank";
        enlace.rel = "noopener noreferrer";
        titulo.append(enlace);
        const datos = crearElemento("div", "hoy-datos");
        datos.append(
            crearElemento("p", "hoy-beneficio", oferta.beneficio),
            titulo,
            crearElemento("p", "", oferta.pago),
            crearElemento("p", "", textoDias(oferta) + (oferta.tope ? ` · Tope ${oferta.tope}` : "")),
            conIcono(crearElemento("p", "hoy-lugar", textoLugar(oferta, cerca, km)), "pin")
        );
        tarjeta.append(icono, datos, compartirOferta(oferta, "chico"));
        return tarjeta;
    }));
}


/* =========================================
   PRECIOS REBAJADOS (datos/rebajas.js)
========================================= */

// Solo para ordenar juntos los precios en pesos y en dólares; se muestra siempre el precio publicado
const PESOS_POR_DOLAR = 42;

// Con qué categoría aparece cada cadena; el resto son supermercados.
// Las de datos/tiendas.json traen el rubro en los datos.
const RUBRO_TIENDA = {
    ...window.REBAJAS?.rubros,
    "Farmashop": "farmacia", "San Roque": "farmacia",
    "Burger King": "restaurante", "McDonald's": "restaurante",
    "Cifer": "ferreteria", "Barraca Luissi": "ferreteria",
    "Forum": "ropa", "Si Si": "ropa", "Stadium": "ropa", "Legacy": "ropa", "Lolita": "ropa",
    "Daniel Cassin": "ropa", "Hering": "ropa", "Guapa": "ropa", "Toto": "ropa"
};

const ICONO_SECCION = {
    "Almacén": "carro",
    "Bebidas": "vaso",
    "Bebés": "regalo",
    "Bicicletas": "bici",
    "Calzado": "bolsa",
    "Comida rápida": "cubiertos",
    "Congelados": "copo",
    "Cuidado personal": "gota",
    "Ferretería": "llave",
    "Frescos": "hoja",
    "Hogar": "casa",
    "Juguetes y deportes": "regalo",
    "Juguetes y librería": "regalo",
    "Limpieza": "gota",
    "Mascotas": "huella",
    "Óptica": "lentes",
    "Perfumes y maquillaje": "brillo",
    "Ropa": "remera",
    "Salud": "cruz",
    "Tecnología": "celular",
};

// Dibujo de cada rubro, para cuando no hay logo del local
const ICONO_TIPO = {
    "Heladería": "helado",
    "Panadería": "pan",
    "Cafetería": "taza",
    "Bar": "cerveza",
    "Comida rápida": "hamburguesa",
    "Rotisería y delicatessen": "parrilla",
    "Fábrica de pastas": "pasta",
    "Carnicería": "carne",
    "Pescadería": "pescado",
    "Frutería y verdulería": "manzana",
    "Quesería": "queso",
    "Almacén": "bolsa",
    "Mayorista": "caja",
    "Quiosco": "tienda",
    "Alojamiento y turismo": "cama",
    "Agencia de viajes": "avion",
    "Información turística": "mapa",
    "Peluquería": "tijera",
    "Belleza": "brillo",
    "Perfumería y cosmética": "labial",
    "Taller mecánico": "llave",
    "Repuestos automotores": "llave",
    "Lavadero de autos": "gota",
    "Estación de servicio": "surtidor",
    "Neumáticos": "rueda",
    "Motos": "moto",
    "Automotor": "auto",
    "Bicicletas": "bici",
    "Ferretería": "llave",
    "Pinturería": "rodillo",
    "Pintura": "rodillo",
    "Construcción": "ladrillos",
    "Materiales de construcción": "ladrillos",
    "Carpintería": "llave",
    "Electricista": "enchufe",
    "Sanitaria": "gota",
    "Garrafas y gas": "llama",
    "Muebles y hogar": "sillon",
    "Bazar": "taza",
    "Vivero y jardinería": "hoja",
    "Agro": "hoja",
    "Florería": "flor",
    "Calzado": "zapato",
    "Vestimenta": "remera",
    "Sastrería": "tijera",
    "Joyería": "anillo",
    "Óptica": "lentes",
    "Farmacia": "pastilla",
    "Salud": "cruz",
    "Veterinaria": "huella",
    "Mascotas": "huella",
    "Banco": "banco",
    "Cajero": "billete",
    "Préstamos": "billete",
    "Correo": "sobre",
    "Informática": "computadora",
    "Electrónica": "enchufe",
    "Telefonía": "celular",
    "Librería": "libro",
    "Papelería": "libro",
    "Fotocopias e impresión": "impresora",
    "Fotografía": "camara",
    "Lavandería": "lavarropas",
    "Juguetería": "juguete",
    "Regalos": "regalo",
    "Deportes": "pelota",
    "Centro comercial": "bolsa",
    "Comercio": "tienda",
    "Tienda": "tienda"
};

// En la gastronomía el nombre suele decir más que el tipo: "Heladería...", "Pizzería..."
const ICONO_COMIDA = [
    [/helad|gelat|ice cream|\b(grido|pecas|freddo|la cigale)\b/, "helado"],
    [/pizz/, "pizza"],
    [/panader|confiter|pasteler|bakery|alfajor|medialuna/, "pan"],
    [/chivit|burger|hamburg/, "hamburguesa"],
    [/parrill|asador|churrasq|rotiser/, "parrilla"],
    [/\bcafe|cafeter|coffee/, "taza"],
    [/\b(pub|bar|cervecer\w*|beer|birra)\b/, "cerveza"],
    [/pescad|marisc/, "pescado"],
    [/pastas\b/, "pasta"]
];

// Fondo del dibujo según el rubro, para reconocerlo de un vistazo cuando no hay logo
const COLOR_DIBUJO = Object.fromEntries(Object.entries({
    "#c2410c": "pizza hamburguesa parrilla cubiertos pasta queso llama",
    "#b91c1c": "carne surtidor",
    "#92590b": "pan taza cerveza ladrillos",
    "#be185d": "helado tijera labial brillo flor anillo",
    "#15803d": "manzana hoja carro huella",
    "#0f766e": "pastilla cruz gota lavarropas pescado lentes",
    "#1d4ed8": "celular computadora enchufe impresora camara avion sobre",
    "#334e68": "llave rueda moto auto banco billete bici",
    "#6d28d9": "remera zapato juguete regalo pelota libro",
    "#a16207": "sillon cama rodillo caja casa",
    "#0e7490": "tienda bolsa mapa"
}).flatMap(([color, dibujos]) => dibujos.split(" ").map(dibujo => [dibujo, color])));

function iconoRubro(nombre, categoria, tipo) {
    const simple = sinTildes(nombre);
    const comida = categoria === "restaurante" && ICONO_COMIDA.find(([regla]) => regla.test(simple));
    return comida ? comida[1] : ICONO_TIPO[tipo] || ICONOS[categoria] || "tienda";
}

function sinTildes(texto) {
    return String(texto).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

// Logo oficial de cada cadena, tomado de su propia web: [comienzo del nombre, rubro, dirección]
const LOGOS_CADENA = [
    ["grido", "restaurante", "argentina.gridohelado.com/wp-content/uploads/2021/03/cropped-grido-logo_g-1-180x180.png"],
    ["pecas", "restaurante", "graph.facebook.com/388786217914211/picture?type=large"],
    ["burger king", "restaurante", "www.burgerking.com.uy/images/logo-bk.svg"],
    ["subway", "restaurante", "subway.com.uy/wp-content/uploads/2023/10/Subway.logo_.8.5.svg-1024x204.png"],
    ["starbucks", "restaurante", "www.starbucks.com.uy/icons/apple-touch-icon.png"],
    ["sbarro", "restaurante", "sbarro.com/wp-content/themes/foundationpress/assets/images/icons/apple-icon-180x180.png?v=2"],
    ["mostaza", "restaurante", "www.mostazaweb.com.ar/wp-content/uploads/2026/12/MOSTAZA-Favicon-512x512-1-300x300.png"],
    ["porto vanila", "restaurante", "portovanila.com/wp-content/uploads/cropped-logo-cuadrado-180x180.png"],
    ["la cigale", "restaurante", "lacigale.com.uy/web/image/1357-a270363f/Logo_La_Cigale-Recortado.webp"],
    ["medialunas calentitas", "restaurante", "medialunascalentitas.com/wp-content/uploads/2026/10/logoMLC.svg"],
    ["fans", "restaurante", "storage.googleapis.com/mellow-dff6e.appspot.com/brands/fans/profile/fans.webp"],
    ["ta ta", "supermercado", "www.tata.com.uy/icons/icon-256x256.png"],
    ["el dorado", "supermercado", "eldoradouy.vtexassets.com/assets/vtex/assets-builder/eldoradouy.fizzmod-theme/7.0.7/img/logo2___c2f2226cd2891ec61ee83af2b91163cd.svg"],
    ["disco", "supermercado", "www.disco.com.uy/img/Disco/icon.png"],
    ["devoto", "supermercado", "www.devoto.com.uy/img/Devoto/icon.png"],
    ["macro mercado", "supermercado", "www.macromercado.com.uy/wp-content/themes/locurasleal/img/logo.svg"],
    ["cifer", "ferreteria", "www.cifer.com.uy/artworks/artworks_cifercomuy/apple-touch-icon.png"],
    ["toto", "ropa", "totouy.vtexassets.com/assets/vtex/assets-builder/totouy.totouy-app/1.3.2/seo/apple-touch-icon-180___dc1cb30e2ace4b96c3b9ade4fa9b8d3f.png"],
    ["tata", "supermercado", "www.tata.com.uy/icons/icon-256x256.png"],
    ["macromercado", "supermercado", "www.macromercado.com.uy/wp-content/themes/locurasleal/img/logo.svg"]
];

function logoCadena(nombre, rubro) {
    const simple = `${sinTildes(nombre)} `;
    return LOGOS_CADENA.find(([cadena, suRubro]) => suRubro === rubro && simple.startsWith(`${cadena} `))?.[2];
}

function fotoOferta(oferta) {
    return { foto: logoCadena(oferta.titulo, oferta.categoria) || oferta.foto };
}

// La foto o el logo se muestran desde la web de la tienda, el banco o el local. Si no hay o no cargan, queda el ícono.
function crearFoto(producto, clase = "rebaja-foto", dibujo = ICONO_SECCION[producto.seccion]) {
    const marco = crearElemento("span", clase);
    const icono = () => {
        marco.classList.remove("con-foto");
        marco.replaceChildren(crearIcono(dibujo || "etiqueta"));
    };
    marco.setAttribute("aria-hidden", "true");
    marco.style.setProperty("--rubro", COLOR_DIBUJO[dibujo] || "#0c7a38");
    icono(); // se ve hasta que llega la foto
    if (!producto.foto) return marco;
    const foto = document.createElement("img");
    foto.loading = "lazy";
    foto.referrerPolicy = "no-referrer";
    foto.alt = "";
    foto.addEventListener("error", icono, { once: true });
    foto.addEventListener("load", () => {
        marco.querySelector("svg")?.remove();
        marco.classList.add("con-foto");
    }, { once: true });
    foto.src = producto.foto.startsWith("iconos/") ? producto.foto : `https://${producto.foto}`;
    marco.append(foto);
    return marco;
}

function mostrarRebajas(consulta) {
    const seccion = document.getElementById("rebajas");
    const directorio = window.directorioComercios;
    const { radio, hayUbicacion } = directorio.estado();
    const tienda = document.getElementById("tiendaRebajas").value;
    const elegida = document.getElementById("seccionRebajas").value;
    const orden = document.getElementById("ordenRebajas").value;
    const fechas = window.REBAJAS?.fuentes || {};

    // Con una distancia elegida quedan solo las cadenas que tienen un local ahí
    const distancias = new Map(Object.keys(fechas).map(nombre => [nombre, directorio.masCercano(nombre)]));
    const deLaCategoria = nombre => categoriaActual === "todos" ||
        categoriaActual === (RUBRO_TIENDA[nombre] || "supermercado");
    const tiendas = Object.keys(fechas).filter(nombre => deLaCategoria(nombre) &&
        (!radio || !hayUbicacion || (distancias.get(nombre) ?? Infinity) <= radio));

    const enPesos = p => p.precio * (p.moneda === "USD" ? PESOS_POR_DOLAR : 1);
    const hoyTexto = new Date().toLocaleDateString("sv-SE");  // AAAA-MM-DD, hora local
    const buscar = donde => (window.REBAJAS?.productos || []).filter(producto =>
        (!producto.hasta || producto.hasta >= hoyTexto) &&
        donde.includes(producto.tienda) &&
        (!tienda || producto.tienda === tienda) &&
        (!elegida || producto.seccion === elegida) &&
        directorio.coincide(`${producto.nombre} ${producto.seccion} ${producto.tienda}`, consulta));
    // "cambio" trae el día del último cambio de precio y lo que costaba hasta entonces
    const baja = p => p.cambio ? 1 - p.precio / p.cambio[1] : 0;
    const lista = buscar(tiendas).filter(p => orden !== "bajaron" || baja(p) > 0).sort((a, b) =>
        orden === "precio" ? enPesos(a) - enPesos(b) : orden === "bajaron" ? baja(b) - baja(a) : b.descuento - a.descuento);

    if (orden === "rebaja" && !tienda && !consulta) {
        // Portada variada: la mayor rebaja de cada cadena, después la segunda de cada una...
        const puesto = new Map(), vistos = {};
        lista.forEach(p => puesto.set(p, vistos[p.tienda] = (vistos[p.tienda] || 0) + 1));
        lista.sort((a, b) => puesto.get(a) - puesto.get(b) || b.descuento - a.descuento);
    }

    // Si se buscó algo y cerca no hay, se ofrece lo que hay en el resto del país
    const lejos = consulta && !lista.length && radio && hayUbicacion
        ? buscar(Object.keys(fechas).filter(deLaCategoria)).length : 0;
    seccion.hidden = !lejos && (!tiendas.length || (!lista.length && !elegida && !tienda && orden !== "bajaron"));
    if (seccion.hidden) return;

    const precio = (numero, moneda) => (moneda || "$") + " " + numero.toLocaleString("es-UY", {
        minimumFractionDigits: Number.isInteger(numero) ? 0 : 2, maximumFractionDigits: 2
    });
    const diaMes = fecha => `${fecha.slice(8)}/${fecha.slice(5, 7)}`;
    const cerca = nombre => {
        const km = distancias.get(nombre);
        return km !== null && km < 100 ? ` · a ${textoKm(km)}` : "";
    };

    const masVieja = (tiendas.length ? tiendas : Object.keys(fechas)).map(nombre => fechas[nombre]).sort()[0];
    document.getElementById("rebajas-info").textContent =
        `${lista.length.toLocaleString("es-UY")} productos. Precios de las tiendas online, ` +
        `leídos el ${textoMomento(masVieja)}. En el local pueden variar.`;
    document.getElementById("rebajas-notas").textContent =
        "Tocá un producto para verlo en la web de la tienda. Las fotos son de cada tienda. " +
        "Revisamos los precios todos los días desde el 22/12/2026: si uno cambió en las últimas dos semanas, decimos cuánto costaba." +
        (tiendas.includes("Ta-Ta") ? " Los de Ta-Ta son los de la zona de Maldonado." : "") +
        (tiendas.some(t => ["ropa", "tecnologia", "hogar"].includes(RUBRO_TIENDA[t]))
            ? " En ropa, tecnología y hogar son las promos de la tienda online: preguntá si también valen en el local." : "") +
        (lista.some(p => p.moneda === "USD") ? " Los que dicen USD están en dólares." : "") +
        (lista.some(p => p.tienda === "Burger King")
            ? " Atención: Burger King sigue publicando estos cupones, pero son de hace meses y su enlace de canje no funciona: preguntá en el local antes de ir por ellos." : "");

    document.getElementById("rebajas-lista").replaceChildren(
        ...lista.slice(0, rebajasVisibles).map(producto => {
            const tarjeta = crearElemento("article", "rebaja");
            const enlace = crearElemento("a", "enlace-tarjeta", producto.nombre);
            enlace.href = producto.fuente;
            enlace.target = "_blank";
            enlace.rel = "noopener noreferrer";
            const titulo = crearElemento("h3");
            titulo.append(enlace);
            const precios = crearElemento("p", "rebaja-precio", precio(producto.precio, producto.moneda));
            precios.append(crearElemento("span", "rebaja-descuento",
                producto.descuento ? `${producto.descuento}% menos` : "Promo"));
            tarjeta.append(
                crearFoto(producto),
                titulo,
                crearElemento("s", "", producto.antes ? precio(producto.antes, producto.moneda) : ""),
                precios,
                ...(producto.cambio ? [crearElemento("p", `rebaja-cambio ${baja(producto) > 0 ? "baja" : "sube"}`,
                    `${baja(producto) > 0 ? "▼ Bajó" : "▲ Subió"} el ${diaMes(producto.cambio[0])}: estaba ${precio(producto.cambio[1], producto.moneda)}` +
                    (producto.minimo ? `. El más bajo desde el ${diaMes(producto.minimo)}` : ""))] : []),
                crearElemento("p", "rebaja-tienda",
                    [producto.tienda, producto.nota,
                        producto.hasta && `hasta el ${producto.hasta.slice(8)}/${producto.hasta.slice(5, 7)}`].filter(Boolean).join(" · ") + cerca(producto.tienda)),
                crearCompartir(producto.nombre, [
                    `🏷️ *${producto.nombre}*`,
                    `${precio(producto.precio, producto.moneda)}${producto.antes ? ` (antes ${precio(producto.antes, producto.moneda)})` : ""} en ${producto.tienda}`,
                    producto.nota,
                    producto.hasta && `Hasta el ${textoFecha(producto.hasta)}`,
                    producto.fuente
                ], "chico")
            );
            return tarjeta;
        }));
    if (!lista.length) {
        const vacio = crearElemento("p", "ofertas-vacio", lejos
            ? `No hay a menos de ${radio} km, pero ${lejos === 1 ? "hay 1 producto" : `hay ${lejos.toLocaleString("es-UY")} productos`} en tiendas del resto del país. `
            : "No hay rebajas con esos filtros.");
        if (lejos) {
            const ampliar = crearElemento("button", "boton-ampliar", "Ver en todo el país");
            ampliar.type = "button";
            ampliar.addEventListener("click", () => {
                document.getElementById("radioBusqueda").value = "";
                filtrarDistancia();
            });
            vacio.append(ampliar);
        }
        document.getElementById("rebajas-lista").append(vacio);
    }

    const verMas = document.getElementById("ver-mas-rebajas");
    verMas.hidden = lista.length <= rebajasVisibles;
    verMas.textContent = `Ver más productos (quedan ${lista.length - rebajasVisibles})`;
}


/* =========================================
   MIS TARJETAS Y FECHA DE ACTUALIZACIÓN
========================================= */

function textoMomento(momento) {
    const [fecha, hora] = (momento || "").split("T");
    return hora ? `${textoFecha(fecha)} a las ${hora}` : textoFecha(fecha);
}

// Se pueden marcar en "Hoy te conviene" (botones) o en los filtros (casillas): es la misma lista
function mostrarTarjetas() {
    document.querySelectorAll("[data-tarjeta]").forEach(control => {
        const elegida = tarjetasElegidas.includes(control.dataset.tarjeta);
        if (control.type === "checkbox") control.checked = elegida;
        else control.setAttribute("aria-pressed", String(elegida));
    });
    const solo = document.getElementById("soloMias");
    solo.checked = soloMias && tarjetasElegidas.length > 0;
    solo.disabled = !tarjetasElegidas.length;
}

function guardarTarjetas() {
    try {
        localStorage.setItem("misTarjetas", JSON.stringify(tarjetasElegidas));
        localStorage.setItem("soloMisTarjetas", soloMias ? "1" : "");
    } catch {
        // Si no se puede guardar, vale solo para esta visita.
    }
    mostrarTarjetas();
    window.directorioComercios?.actualizar();
}

function cambiarTarjeta(nombre) {
    tarjetasElegidas = TARJETAS.filter(t => tarjetasElegidas.includes(t) !== (t === nombre));
    guardarTarjetas();
}

function crearFiltroTarjetas() {
    const botones = document.getElementById("hoy-tarjetas");
    const casillas = document.getElementById("misTarjetas-lista");
    TARJETAS.forEach(nombre => {
        const boton = crearElemento("button", "ficha-tarjeta", nombre);
        boton.type = "button";
        boton.dataset.tarjeta = nombre;
        boton.addEventListener("click", () => cambiarTarjeta(nombre));
        botones.append(boton);

        const etiqueta = crearElemento("label", "opcion-tarjeta");
        const casilla = document.createElement("input");
        casilla.type = "checkbox";
        casilla.dataset.tarjeta = nombre;
        casilla.addEventListener("change", () => cambiarTarjeta(nombre));
        etiqueta.append(casilla, ` ${nombre}`);
        casillas.append(etiqueta);
    });
    document.getElementById("soloMias").addEventListener("change", evento => {
        soloMias = evento.target.checked;
        guardarTarjetas();
    });
    mostrarTarjetas();
}

function mostrarActualizacion() {
    const fechas = Object.values(window.OFERTAS_AUTO?.fuentes || {}).sort();
    const masVieja = fechas[0] || window.OFERTAS_VERIFICADAS;
    if (!masVieja) return;
    const dias = Math.floor((Date.now() - new Date(masVieja)) / 86400000);
    document.getElementById("ofertas-verificadas").textContent =
        `Tomadas de las webs oficiales. Última actualización: ${textoMomento(masVieja)}` +
        (window.OFERTAS_VERIFICADAS
            ? ` (Prex y algunas de BROU y PassCard: revisadas a mano el ${textoFecha(window.OFERTAS_VERIFICADAS)}).` : ".") +
        (dias > 3 ? ` Atención: hace ${dias} días: confirmá antes de comprar.` : "");
}


/* =========================================
   ORDEN DE LAS OFERTAS
========================================= */

function crearSelectorOrden() {
    const titulo = document.querySelector("#ofertas .titulo-ofertas");
    if (!titulo || document.getElementById("ordenOfertas")) return;

    const selector = document.createElement("select");
    selector.id = "ordenOfertas";
    selector.setAttribute("aria-label", "Ordenar ofertas");
    selector.innerHTML = `
        <option value="hoy">Primero las que valen hoy</option>
        <option value="cercania">Más cercanas</option>
        <option value="descuento">Mayor descuento</option>
        <option value="vence">Las que vencen antes</option>
    `;
    selector.style.padding = "10px";
    selector.style.border = "1px solid #e5e8eb";
    selector.style.borderRadius = "8px";
    selector.style.background = "white";
    selector.style.fontSize = "13px";
    selector.style.cursor = "pointer";

    selector.addEventListener("change", () => {
        criterioOrden = selector.value;
        mostrarOfertas();
    });

    titulo.appendChild(selector);
}


/* =========================================
   INICIALIZACIÓN
========================================= */

document.addEventListener("DOMContentLoaded", () => {
    crearSelectorOrden();

    crearFiltroTarjetas();
    mostrarActualizacion();

    document.getElementById("ver-mas-ofertas").addEventListener("click", () => {
        ofertasVisibles += OFERTAS_POR_TANDA * 2;
        mostrarOfertas();
    });
    document.getElementById("ver-mas-rebajas").addEventListener("click", () => {
        rebajasVisibles += REBAJAS_POR_TANDA * 2;
        mostrarOfertas();
    });

    const productos = window.REBAJAS?.productos || [];
    [["tiendaRebajas", "tienda"], ["seccionRebajas", "seccion"], ["ordenRebajas", null]].forEach(([id, campo]) => {
        const lista = document.getElementById(id);
        if (campo) {
            [...new Set(productos.map(p => p[campo]))].sort((a, b) => a.localeCompare(b, "es"))
                .forEach(nombre => lista.add(new Option(nombre, nombre)));
        }
        lista.addEventListener("change", () => {
            rebajasVisibles = REBAJAS_POR_TANDA;
            mostrarOfertas();
        });
    });

    mostrarOfertas();
    actualizarFavoritos();
});

/* =========================================
   FAVORITOS
========================================= */

function alternarFavorito(boton) {

    const tarjeta = boton.closest("article.comercio");

    if (!tarjeta) return;

    const titulo = tarjeta.querySelector("h3");

    if (!titulo) return;

    const nombre = titulo.innerText;

    let favoritos = JSON.parse(
        localStorage.getItem("favoritos")
    ) || [];

    if (favoritos.includes(nombre)) {

        favoritos = favoritos.filter(function(item) {
            return item !== nombre;
        });

    } else {

        favoritos.push(nombre);

    }

    localStorage.setItem(
        "favoritos",
        JSON.stringify(favoritos)
    );

    actualizarFavoritos();

}


/* =========================================
   ACTUALIZAR ESTADO DE FAVORITOS
========================================= */

function actualizarFavoritos() {

    const favoritos = JSON.parse(
        localStorage.getItem("favoritos")
    ) || [];

    document.querySelectorAll(".comercio").forEach(function(comercio) {

        const titulo = comercio.querySelector("h3");
        const boton = comercio.querySelector(".boton-favorito");

        if (!titulo || !boton) return;

        if (favoritos.includes(titulo.innerText)) {

            boton.innerText = "♥ Guardado en favoritos";

        } else {

            boton.innerText = "♡ Guardar en favoritos";

        }

    });

}