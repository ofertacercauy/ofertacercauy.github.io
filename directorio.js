async function cargarDirectorio() {
    // Evita insertar el directorio dos veces si el archivo se carga accidentalmente más de una vez.
    const anterior = document.getElementById("directorio-comercios");
    if (anterior) anterior.remove();

    const contenedor = document.createElement("section");
    contenedor.id = "directorio-comercios";
    contenedor.innerHTML = `
        <h2><svg class="icono" aria-hidden="true"><use href="#i-tienda"></use></svg> Comercios</h2>
        <p id="cantidad-comercios">Cargando comercios...</p>
        <p id="estado-ubicacion">Ubicación no detectada.</p>

        <div class="directorio-filtros">
            <input type="search" id="buscar-directorio"
                placeholder="Buscar comercio, rubro, dirección o localidad..."
                aria-label="Buscar comercios">
            <select id="filtro-departamento" aria-label="Filtrar por departamento">
                <option value="">Todos los departamentos</option>
                <option value="__sin_departamento__">Sin departamento informado</option>
            </select>
            <select id="filtro-tipo" aria-label="Filtrar por rubro">
                <option value="">Todos los rubros</option>
            </select>
            <select id="filtro-radio" aria-label="Filtrar por distancia">
                <option value="">Cualquier distancia</option>
                <option value="1">Hasta 1 km</option>
                <option value="5">Hasta 5 km</option>
                <option value="10">Hasta 10 km</option>
                <option value="20">Hasta 20 km</option>
                <option value="50">Hasta 50 km</option>
            </select>
            <select id="filtro-oferta" aria-label="Filtrar por oferta">
                <option value="">Con y sin ofertas</option>
                <option value="todas">Solo comercios con oferta</option>
            </select>
            <button type="button" id="limpiar-filtros">Limpiar filtros</button>
        </div>

        <button type="button" id="buscar-cercanos"><svg class="icono" aria-hidden="true"><use href="#i-pin"></use></svg> Encontrar comercios cerca mío</button>
        <div class="directorio-grid" id="lista-comercios" aria-live="polite"></div>
        <div class="directorio-paginacion">
            <button type="button" id="mostrar-mas-comercios" style="display:none;">
                Mostrar más comercios
            </button>
        </div>

        <div class="directorio-atribucion">
            <p><strong>Fuentes de información:</strong></p>
            <p>Comercios originales: Guiadeo / supermercados.com.uy. Licencia CC BY 4.0.</p>
            <p>Datos geográficos: © OpenStreetMap contributors. Licencia ODbL 1.0.</p>
            <p>Más comercios: Overture Maps Foundation, con datos de Meta, Microsoft, Foursquare y otros. Licencias CDLA Permissive 2.0 y Apache 2.0.</p>
            <p>«Destacado» es un espacio de promoción de OfertaCerca. Esos comercios aparecen primeros en su rubro, hasta 10 km a la redonda.</p>
            <p>La presencia en el directorio no confirma actividad comercial actual ni horarios vigentes.</p>
        </div>
    `;

    // Va al final: primero los precios y descuentos, después los comercios
    const ofertas = document.getElementById("ofertas");
    if (ofertas) ofertas.insertAdjacentElement("afterend", contenedor);
    else document.body.appendChild(contenedor);

    const $ = id => document.getElementById(id);
    const cantidad = $("cantidad-comercios");
    const lista = $("lista-comercios");
    const estadoUbicacion = $("estado-ubicacion");
    const buscador = $("buscar-directorio");
    const filtroDepartamento = $("filtro-departamento");
    const filtroTipo = $("filtro-tipo");
    const filtroRadio = $("filtro-radio");
    const filtroOferta = $("filtro-oferta");
    const botonCercanos = $("buscar-cercanos");
    const botonMostrarMas = $("mostrar-mas-comercios");
    const botonLimpiar = $("limpiar-filtros");

    const TEXTO_SIN_UBICACION = "Usá tu ubicación o elegí una zona para ver qué hay cerca.";
    let ubicacionUsuario = null;
    let textoUbicacion = TEXTO_SIN_UBICACION;
    const zonas = new Map();
    const zonasPorNombre = new Map();
    const localesDeCadena = new Map();
    const textosSimples = new Map();
    let comercios = [];
    let resultadosActuales = [];
    const POR_PAGINA = 30;
    let cantidadVisible = POR_PAGINA;

    const normalizar = valor => String(valor ?? "")
        .toLocaleLowerCase("es")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim();

    // CATEGORÍAS DE LA PORTADA: qué rubros incluye cada botón
    const CATEGORIAS = {
        supermercado: { nombre: "Supermercados", tipos: ["Supermercado", "Mayorista"] },
        restaurante: { nombre: "Gastronomía", tipos: [
            "Restaurante", "Comida rápida", "Bar", "Cafetería", "Heladería", "Gastronomía",
            "Rotisería y delicatessen", "Fábrica de pastas", "Catering"
        ] },
        ropa: { nombre: "Ropa y calzado", tipos: ["Vestimenta", "Calzado"] },
        farmacia: { nombre: "Farmacias", tipos: ["Farmacia"] },
        tecnologia: { nombre: "Tecnología", tipos: ["Electrónica", "Telefonía", "Informática"] },
        ferreteria: { nombre: "Ferreterías", tipos: [
            "Ferretería", "Pinturería", "Construcción", "Materiales de construcción"
        ] },
        hogar: { nombre: "Hogar", tipos: ["Muebles y hogar", "Bazar", "Vivero y jardinería"] },
        automotor: { nombre: "Automotores", tipos: [
            "Automotor", "Repuestos automotores", "Neumáticos", "Taller mecánico", "Motos",
            "Lavadero de autos", "Estación de servicio"
        ] },
        servicios: { nombre: "Servicios", tipos: [
            "Servicios", "Oficios y servicios", "Peluquería", "Belleza", "Óptica", "Veterinaria",
            "Lavandería", "Electricista", "Sanitaria", "Carpintería", "Pintura", "Fotografía",
            "Sastrería", "Fotocopias e impresión", "Banco", "Cajero", "Correo", "Préstamos"
        ] },
        turismo: { nombre: "Turismo", tipos: [
            "Alojamiento y turismo", "Información turística", "Agencia de viajes"
        ] }
    };

    // BÚSQUEDA POR PALABRAS: el texto de cada comercio se prepara una sola vez
    const PALABRAS_IGNORADAS = new Set(["a", "de", "del", "el", "en", "la", "las", "los", "y"]);
    const indice = new Map();

    const simplificar = valor => normalizar(valor).replace(/[^a-z0-9]+/g, " ").trim();

    // Qué ofertas valen en cada comercio. Hay dos formas de unirlas:
    //  - por regla (campo "comercios"): un rubro o una cadena entera;
    //  - por nombre: el beneficio es de un local, que tiene que llamarse igual y estar ahí.
    const conRegla = ofertasVigentes().filter(oferta => oferta.comercios);
    const porPrimeraPalabra = new Map();
    ofertasVigentes().filter(oferta => !oferta.comercios).forEach(oferta => {
        const nombre = simplificar(oferta.titulo);
        if (nombre.length < 4) return;
        const clave = nombre.split(" ")[0];
        if (!porPrimeraPalabra.has(clave)) porPrimeraPalabra.set(clave, []);
        porPrimeraPalabra.get(clave).push({ oferta, nombre: ` ${nombre} ` });
    });

    // «El Botero» y «Botero», o «Farmacia Machado» y «Machado»: el mismo nombre sin el rubro ni el artículo
    const GENERICAS = new Set(("restaurante restaurant resto restobar bar cafe cafeteria coffee pizzeria parrilla parrillada " +
        "chiviteria chiveteria heladeria helados gelateria panaderia confiteria farmacia ferreteria pintureria optica libreria " +
        "tienda hotel the el la los las").split(" "));
    const nucleo = valor => simplificar(valor).split(" ").filter(p => !GENERICAS.has(p)).join("");
    const porNucleo = new Map();
    ofertasVigentes().filter(oferta => !oferta.comercios && (oferta.puntos || oferta.localidad)).forEach(oferta => {
        const clave = nucleo(oferta.titulo);
        if (clave.length < 4) return;
        if (!porNucleo.has(clave)) porNucleo.set(clave, []);
        porNucleo.get(clave).push(oferta);
    });

    function ofertasDelComercio(comercio) {
        const nombre = ` ${simplificar(comercio.nombre)} `;
        const marca = ` ${simplificar(leerTag(comercio, ["brand"]))} `;
        const enZona = oferta =>
            !oferta.departamentos || oferta.departamentos.includes(comercio.departamento);

        const reglas = conRegla.filter(oferta => {
            const regla = oferta.comercios;
            return enZona(oferta) && regla.tipos.includes(comercio.tipo) &&
                (!regla.nombres || regla.nombres.some(n =>
                    nombre.includes(` ${n}`) || marca.includes(` ${n}`))) &&
                !(regla.excluir || []).some(n => nombre.includes(` ${n}`));
        });

        const coordenadas = obtenerCoordenadas(comercio);
        const locales = (porPrimeraPalabra.get(nombre.trim().split(" ")[0]) || [])
            .filter(({ oferta, nombre: buscado }) => {
                if (!nombre.startsWith(buscado)) return false;
                if (oferta.puntos) {
                    return coordenadas && oferta.puntos.some(([lat, lon]) =>
                        distanciaKm(coordenadas, { lat, lon }) <= 0.3);
                }
                // De la lista de adheridos: tiene que ser la sucursal de esa localidad
                if (oferta.adherido && comercio.localidad &&
                    simplificar(comercio.localidad) !== simplificar(oferta.localidad)) return false;
                const categoria = CATEGORIAS[oferta.categoria];
                return enZona(oferta) &&
                    (oferta.departamentos || buscado.length >= 10) &&
                    (comercio.tipo === "Comercio" || categoria?.tipos.includes(comercio.tipo));
            })
            .map(({ oferta }) => oferta);

        // Con el nombre parecido se pide más: mismo rubro, y el mismo punto o la misma localidad.
        // En Montevideo hay nombres repetidos: también el mismo número de puerta, salvo las cadenas (Grido)
        const candidatas = porNucleo.get(nucleo(comercio.nombre)) || [];
        const puerta = String(comercio.direccion || "").match(/\b\d{3,5}\b/)?.[0];
        const mismaPuerta = oferta => candidatas.length > 4 || comercio.localidad !== "Montevideo" ||
            Boolean(puerta && new RegExp(`\\b${puerta}\\b`).test(oferta.detalle || ""));
        const parecidos = candidatas.filter(oferta =>
            !locales.includes(oferta) &&
            (comercio.tipo === "Comercio" || CATEGORIAS[oferta.categoria]?.tipos.includes(comercio.tipo) ||
                oferta.categoria === "restaurante" && comercio.tipo === "Panadería") &&
            (oferta.puntos
                ? coordenadas && oferta.puntos.some(([lat, lon]) => distanciaKm(coordenadas, { lat, lon }) <= 0.3)
                : oferta.departamentos?.includes(comercio.departamento) && comercio.localidad && mismaPuerta(oferta) &&
                    oferta.localidad.split(",").some(l => simplificar(l) === simplificar(comercio.localidad))));

        return [...reglas, ...locales, ...parecidos];
    }

    // COMERCIOS DESTACADOS (datos/destacados.js)
    const KM_DESTACADO = 10;
    const hoy = new Date().toLocaleDateString("sv-SE");  // AAAA-MM-DD
    const mismoLugar = (a, b) => ["nombre", "localidad", "departamento"].every(campo =>
        simplificar(a[campo]) === simplificar(b[campo]));

    function prepararDestacados() {
        (window.DESTACADOS || []).filter(d => d.desde <= hoy && hoy <= d.hasta).forEach(destacado => {
            const suyos = comercios.filter(comercio => mismoLugar(comercio, destacado) &&
                (!destacado.direccion || !comercio.direccion || simplificar(comercio.direccion) === simplificar(destacado.direccion)));
            if (suyos.length !== 1) {
                return console.warn(`Destacado sin aplicar: ${destacado.nombre} coincide con ${suyos.length} comercios.`);
            }
            const [comercio] = suyos;
            ["foto", "whatsapp", "horario", "direccion"].forEach(campo => {
                if (destacado[campo]) comercio[campo] = destacado[campo];
            });
            comercio.dc = 0;  // lo confirmó el propio comercio
            comercio.destacado = destacado;
        });
    }

    // Los enlaces de ejemplo (?ejemplo=...) muestran cómo quedaría un comercio. Con #ejemplos, cada ficha trae el suyo.
    const armandoEjemplos = location.hash === "#ejemplos";
    const claveEjemplo = c => [c.nombre, c.direccion, c.localidad, c.departamento].filter(Boolean).join(", ");

    // Solo las de las tarjetas que eligió la persona
    const ofertasActivas = comercio => comercio.ofertas.filter(tengoTarjeta);

    function prepararIndice() {
        comercios.forEach(comercio => {
            comercio.ofertas = ofertasDelComercio(comercio);
            // Si el banco no publica imagen, el descuento usa la de ese local, y si no el dibujo de su rubro
            comercio.ofertas.forEach(oferta => {
                if (oferta.comercios) return;
                oferta.tipoLocal ||= comercio.tipo;
                oferta.foto ||= comercio.foto || fotoFacebook(comercio);
            });
            const categorias = Object.values(CATEGORIAS)
                .filter(categoria => categoria.tipos.includes(comercio.tipo))
                .map(categoria => categoria.nombre);
            indice.set(comercio, {
                nombre: ` ${simplificar(comercio.nombre)} `,
                texto: ` ${simplificar([
                    // "Cibo. Empanadas. 20% Off...": lo que vende, según el descuento de ese mismo local
                    ...comercio.ofertas.filter(oferta => !oferta.comercios)
                        .map(oferta => (oferta.detalle || "").split(". ")[0].slice(0, 60)),
                    comercio.nombre, comercio.tipo, comercio.direccion, comercio.barrio,
                    comercio.localidad,
                    comercio.departamento, comercio.telefono, ...categorias
                ].join(" "))} `
            });
        });
    }

    function obtenerPalabras(busqueda) {
        const todas = busqueda.split(" ").filter(Boolean);
        const utiles = todas.filter(palabra => !PALABRAS_IGNORADAS.has(palabra));
        return utiles.length ? utiles : todas;
    }

    function contienePalabra(texto, palabra, varias) {
        // En "ta ta" cada parte se busca exacta, para no traer "Tacuarembó".
        if (varias && palabra.length < 3) return texto.includes(` ${palabra} `);
        if (texto.includes(` ${palabra}`)) return true;
        // Plurales: "farmacias", "bares"
        if (palabra.length > 4 && palabra.endsWith("s")) {
            return texto.includes(` ${palabra.slice(0, -1)} `) ||
                (palabra.endsWith("es") && texto.includes(` ${palabra.slice(0, -2)} `));
        }
        return false;
    }

    function primerValor(objeto, nombres) {
        for (const nombre of nombres) {
            const valor = objeto?.[nombre];
            if (valor !== undefined && valor !== null && String(valor).trim() !== "") {
                return valor;
            }
        }
        return "";
    }

    function leerTag(comercio, nombres) {
        const tags = comercio.osm_tags || comercio.tags || comercio.etiquetas || {};
        return primerValor(tags, nombres);
    }

    function obtenerCoordenadas(comercio) {
        const lat = Number(primerValor(comercio, ["lat", "latitude", "latitud"]));
        const lon = Number(primerValor(comercio, ["lon", "lng", "longitude", "longitud"]));
        if (!Number.isFinite(lat) || !Number.isFinite(lon) ||
            lat < -90 || lat > 90 || lon < -180 || lon > 180 ||
            !primerValor(comercio, ["lat", "latitude", "latitud"]) ||
            !primerValor(comercio, ["lon", "lng", "longitude", "longitud"])) {
            return null;
        }
        return { lat, lon };
    }

    function distanciaKm(a, b) {
        const R = 6371;
        const rad = grados => grados * Math.PI / 180;
        const dLat = rad(b.lat - a.lat);
        const dLon = rad(b.lon - a.lon);
        const h = Math.sin(dLat / 2) ** 2 +
            Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) *
            Math.sin(dLon / 2) ** 2;
        return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
    }

    function normalizarComercio(original) {
        const departamento = primerValor(original, [
            "departamento", "department", "addr:department", "state", "province"
        ]) || leerTag(original, ["addr:department", "department", "state", "province"]);

        const tipo = primerValor(original, [
            "tipo", "rubro", "categoria", "category", "shop", "amenity", "craft", "office"
        ]) || leerTag(original, ["shop", "amenity", "craft", "office"]);

        const lat = primerValor(original, ["lat", "latitude", "latitud"]);
        const lon = primerValor(original, ["lon", "lng", "longitude", "longitud"]);

        return {
            ...original,
            nombre: primerValor(original, ["nombre", "name", "comercio"]) || "Comercio sin nombre",
            tipo: tipo || "Comercio",
            departamento: String(departamento || "").trim(),
            direccion: primerValor(original, ["direccion", "address", "addr:full"]) ||
                leerTag(original, ["addr:full"]),
            barrio: primerValor(original, ["barrio"]) ||
                leerTag(original, ["addr:suburb", "addr:neighbourhood"]),
            localidad: primerValor(original, ["localidad", "city", "town", "village"]) ||
                leerTag(original, ["addr:city", "addr:town", "addr:village"]),
            telefono: primerValor(original, ["telefono", "phone", "contact:phone"]),
            whatsapp: primerValor(original, ["whatsapp", "contact:whatsapp"]),
            web: primerValor(original, ["web", "website", "contact:website"]),
            instagram: primerValor(original, ["instagram", "contact:instagram"]),
            horario: primerValor(original, ["horario", "opening_hours"]),
            lat,
            lon
        };
    }

    function crearOpcion(select, valor, texto) {
        const opcion = document.createElement("option");
        opcion.value = valor;
        opcion.textContent = texto;
        select.appendChild(opcion);
    }

    function cargarFiltros() {
        const departamentos = [...new Set(
            comercios.map(c => c.departamento).filter(Boolean)
        )].sort((a, b) => a.localeCompare(b, "es"));

        const tipos = [...new Set(
            comercios.map(c => c.tipo).filter(Boolean)
        )].sort((a, b) => a.localeCompare(b, "es"));

        departamentos.forEach(valor => crearOpcion(filtroDepartamento, valor, valor));

        const crearGrupo = etiqueta => {
            const grupo = document.createElement("optgroup");
            grupo.label = etiqueta;
            filtroTipo.appendChild(grupo);
            return grupo;
        };
        const grupoCategorias = crearGrupo("Categorías");
        Object.entries(CATEGORIAS).forEach(([clave, categoria]) =>
            crearOpcion(grupoCategorias, `categoria:${clave}`, categoria.nombre));
        const grupoRubros = crearGrupo("Rubros");
        tipos.forEach(valor => crearOpcion(grupoRubros, valor, valor));
    }

    // La ubicación es una sola para las ofertas y los comercios.
    function fijarUbicacion(ubicacion, mensaje) {
        ubicacionUsuario = ubicacion;
        textoUbicacion = mensaje;
        cantidadVisible = POR_PAGINA;
        mostrarComercios();
    }

    function buscarUbicacionUsuario() {
        if (!navigator.geolocation) {
            textoUbicacion = "Este navegador no da la ubicación. Elegí tu zona en la lista.";
            actualizarPanelZona();
            return;
        }

        textoUbicacion = "Buscando tu ubicación...";
        botonCercanos.disabled = true;
        actualizarPanelZona();

        navigator.geolocation.getCurrentPosition(
            posicion => {
                botonCercanos.disabled = false;
                const zonaManual = $("zonaManual");
                if (zonaManual) zonaManual.value = "";
                fijarUbicacion({
                    lat: posicion.coords.latitude,
                    lon: posicion.coords.longitude
                }, "Ubicación detectada. Se muestra primero lo más cercano.");
            },
            error => {
                botonCercanos.disabled = false;
                textoUbicacion = (error.code === 1
                    ? "El navegador no tiene permiso para ver tu ubicación."
                    : "No se pudo detectar tu ubicación.") + " Elegí tu zona en la lista.";
                actualizarPanelZona();
            },
            { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
        );
    }

    function actualizarPanelZona() {
        estadoUbicacion.textContent = textoUbicacion;
        const panel = $("miUbicacion");
        if (panel) {
            panel.textContent = filtroRadio.value && !ubicacionUsuario
                ? "Para usar la distancia, primero activá tu ubicación o elegí una zona."
                : textoUbicacion;
        }
        const radioPanel = $("radioBusqueda");
        if (radioPanel) radioPanel.value = filtroRadio.value;
    }

    // Zonas para elegir a mano: el centro es la mediana de sus comercios.
    function cargarZonas() {
        const selector = $("zonaManual");
        if (!selector) return;
        const grupos = new Map();
        comercios.forEach(comercio => {
            const coordenadas = obtenerCoordenadas(comercio);
            if (!coordenadas || !comercio.localidad || !comercio.departamento) return;
            const clave = `${comercio.departamento}|${comercio.localidad}`;
            if (!grupos.has(clave)) grupos.set(clave, []);
            grupos.get(clave).push(coordenadas);
        });
        const mediana = valores => valores.sort((a, b) => a - b)[Math.floor(valores.length / 2)];
        const porDepartamento = {};
        grupos.forEach((puntos, clave) => {
            if (puntos.length < 5) return;
            const [departamento, localidad] = clave.split("|");
            zonas.set(clave, {
                lat: mediana(puntos.map(p => p.lat)),
                lon: mediana(puntos.map(p => p.lon)),
                nombre: localidad
            });
            zonasPorNombre.set(simplificar(`${departamento} ${localidad}`), zonas.get(clave));
            (porDepartamento[departamento] ??= []).push([clave, localidad]);
        });
        Object.keys(porDepartamento).sort((a, b) => a.localeCompare(b, "es")).forEach(departamento => {
            const grupo = document.createElement("optgroup");
            grupo.label = departamento;
            porDepartamento[departamento]
                .sort((a, b) => a[1].localeCompare(b[1], "es"))
                .forEach(([clave, localidad]) => crearOpcion(grupo, clave, localidad));
            selector.appendChild(grupo);
        });
    }

    function agregarTexto(tarjeta, texto, clase = "", icono = "") {
        if (texto === null || texto === undefined || String(texto).trim() === "") return;
        const elemento = document.createElement("p");
        elemento.textContent = texto;
        if (clase) elemento.className = clase;
        if (icono) conIcono(elemento, icono);
        tarjeta.appendChild(elemento);
    }

    function agregarEnlace(contenedor, url, texto, icono) {
        if (!url) return;
        try {
            const destino = new URL(String(url).startsWith("http") ? url : `https://${url}`);
            if (!["https:", "http:"].includes(destino.protocol)) return;
            const enlace = document.createElement("a");
            enlace.href = destino.href;
            enlace.textContent = texto;
            conIcono(enlace, icono);
            enlace.target = "_blank";
            enlace.rel = "noopener noreferrer";
            enlace.className = "boton-directorio";
            contenedor.appendChild(enlace);
        } catch {
            // Se omite el enlace si la dirección web no es válida.
        }
    }

    // Foto de perfil actual de su página. "sf" marca las páginas que no tienen.
    function fotoFacebook(comercio) {
        return comercio.fb && !comercio.sf ? `graph.facebook.com/${comercio.fb}/picture?type=large` : "";
    }

    function crearTarjeta(comercio) {
        const tarjeta = document.createElement("article");
        tarjeta.className = "directorio-card";

        // La imagen de su propia web, el logo de su cadena o el que publica un banco para ese mismo local
        const rubro = Object.entries(CATEGORIAS).find(([, categoria]) => categoria.tipos.includes(comercio.tipo))?.[0];
        const foto = comercio.foto || logoCadena(comercio.nombre, rubro) ||
            comercio.ofertas.find(oferta => oferta.foto && !oferta.comercios)?.foto || fotoFacebook(comercio);
        tarjeta.appendChild(crearFoto({ foto }, "directorio-foto", iconoRubro(comercio.nombre, rubro, comercio.tipo)));

        const { destacado } = comercio;
        if (destacado) {
            tarjeta.classList.add("es-destacado");
            agregarTexto(tarjeta, destacado.ejemplo ? "Destacado (ejemplo)" : "Destacado", "directorio-destacado", "brillo");
            if (destacado.ejemplo) agregarTexto(tarjeta, "Así se vería la ficha. No está publicada.", "directorio-aviso");
        }

        const nombre = document.createElement("h3");
        nombre.textContent = comercio.nombre;
        tarjeta.appendChild(nombre);

        const tipo = document.createElement("p");
        tipo.textContent = comercio.tipo;
        tipo.className = "directorio-tipo";
        tarjeta.appendChild(tipo);

        agregarTexto(tarjeta, comercio.direccion || "Dirección no informada", "", "pin");

        // La localidad calculada por cercanía se muestra como "Zona", no como dato exacto.
        const localidad = [
            comercio.barrio,
            comercio.localidad && (comercio.localidad_calculada && comercio.departamento !== "Montevideo"
                ? `Zona ${comercio.localidad}` : comercio.localidad),
            comercio.departamento
        ].filter((valor, i, todos) => valor && todos.indexOf(valor) === i).join(" - ");
        agregarTexto(tarjeta, localidad || "Localidad/departamento no informado");

        if (comercio.horario) agregarTexto(tarjeta, comercio.horario, "", "reloj");
        if (comercio.dc) agregarTexto(tarjeta, "Dato sin confirmar: consultá si está abierto antes de ir.", "directorio-aviso");

        const coordenadas = obtenerCoordenadas(comercio);
        if (ubicacionUsuario && coordenadas) {
            agregarTexto(tarjeta,
                `A ${textoKm(distanciaKm(ubicacionUsuario, coordenadas))} de distancia`, "", "mapa");
        }

        if (destacado?.oferta && !(destacado.ofertaHasta < hoy)) {
            agregarTexto(tarjeta, destacado.oferta +
                (destacado.ofertaHasta ? ` · Hasta el ${textoFecha(destacado.ofertaHasta)}` : ""), "directorio-oferta es-del-local", "etiqueta");
        }

        // Primero los descuentos con las tarjetas de la persona
        const activas = ofertasActivas(comercio).sort((a, b) => esMia(b) - esMia(a));
        // Una cadena puede tener la misma oferta anotada en cada local: se dice una vez
        const textos = new Map();
        activas.forEach(oferta => {
            const texto = `${esMia(oferta) ? "Tu tarjeta: " : ""}${oferta.beneficio} con ${oferta.banco || "BROU"} · ${textoDias(oferta)}`;
            if (!textos.has(texto)) textos.set(texto, esMia(oferta) ? "directorio-oferta es-mia" : "directorio-oferta");
        });
        [...textos].slice(0, 3).forEach(([texto, clase]) => agregarTexto(tarjeta, texto, clase, "etiqueta"));
        if (textos.size > 3) agregarTexto(tarjeta, `y ${textos.size - 3} ${textos.size === 4 ? "oferta" : "ofertas"} más`);

        const botones = document.createElement("div");
        botones.className = "directorio-botones";

        if (destacado?.ejemplo && !comercio.whatsapp) {
            const muestra = document.createElement("span");
            muestra.textContent = "WhatsApp";
            conIcono(muestra, "charla");
            muestra.className = "boton-directorio es-whatsapp";
            botones.appendChild(muestra);
        }

        if (comercio.telefono) {
            const telefono = String(comercio.telefono);
            const llamar = document.createElement("a");
            llamar.href = `tel:${telefono.replace(/[^\d+]/g, "")}`;
            llamar.textContent = "Llamar";
            conIcono(llamar, "telefono");
            llamar.className = "boton-directorio";
            botones.appendChild(llamar);
        }

        if (comercio.whatsapp) {
            const numero = String(comercio.whatsapp).replace(/\D/g, "");
            if (numero) {
                const whatsapp = document.createElement("a");
                whatsapp.href = `https://wa.me/${numero}` +
                    (destacado ? `?text=${encodeURIComponent("¡Hola! Los vi en OfertaCerca. ")}` : "");
                whatsapp.target = "_blank";
                whatsapp.rel = "noopener noreferrer";
                whatsapp.textContent = "WhatsApp";
                conIcono(whatsapp, "charla");
                whatsapp.className = destacado ? "boton-directorio es-whatsapp" : "boton-directorio";
                botones.appendChild(whatsapp);
            }
        }

        agregarEnlace(botones, comercio.web, "Sitio web", "mundo");
        agregarEnlace(botones, comercio.instagram, "Instagram", "camara");
        if (comercio.fb && !/facebook/i.test(comercio.web || "")) {
            agregarEnlace(botones, `https://www.facebook.com/${comercio.fb}`, "Facebook", "facebook");
        }

        const mapa = document.createElement("a");
        mapa.href = coordenadas
            ? `https://www.google.com/maps?q=${coordenadas.lat},${coordenadas.lon}`
            : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                `${comercio.nombre}, ${comercio.direccion}, ${comercio.departamento}, Uruguay`
            )}`;
        mapa.target = "_blank";
        mapa.rel = "noopener noreferrer";
        mapa.textContent = "Cómo llegar";
        conIcono(mapa, "mapa");
        mapa.className = "boton-directorio";
        botones.appendChild(mapa);

        tarjeta.appendChild(botones);

        // Avisos de los vecinos: abren el formulario con este comercio ya cargado
        const avisos = document.createElement("div");
        avisos.className = "directorio-avisar";
        [["¿Cerró o se mudó?", "cerro"], ...(foto ? [] : [["Mandar foto", "foto"]])].forEach(([texto, motivo]) => {
            const boton = document.createElement("button");
            boton.type = "button";
            boton.textContent = texto;
            boton.setAttribute("aria-label", `${texto} ${comercio.nombre}`);
            boton.addEventListener("click", () => abrirAviso(motivo, comercio));
            avisos.appendChild(boton);
        });
        if (armandoEjemplos) {
            const enlace = `${location.origin}${location.pathname}?ejemplo=${encodeURIComponent(claveEjemplo(comercio))}`;
            [["Ver ejemplo destacado", enlace], ["Mandar ejemplo", `https://wa.me/?text=${encodeURIComponent(
                `Así quedaría ${comercio.nombre} como destacado en OfertaCerca:\n${enlace}`)}`]].forEach(([texto, destino]) => {
                const a = document.createElement("a");
                a.href = destino;
                a.target = "_blank";
                a.rel = "noopener noreferrer";
                a.textContent = texto;
                avisos.appendChild(a);
            });
        }
        tarjeta.appendChild(avisos);
        return tarjeta;
    }

    function mostrarComercios() {
        const busqueda = simplificar(buscador.value);
        const palabras = obtenerPalabras(busqueda);
        const departamento = filtroDepartamento.value;
        const tipo = filtroTipo.value;
        const categoria = CATEGORIAS[tipo.replace("categoria:", "")];
        const radio = Number(filtroRadio.value);

        let resultados = comercios.filter(comercio => {
            const { texto } = indice.get(comercio);
            const coincideTexto = palabras.every(palabra =>
                contienePalabra(texto, palabra, palabras.length > 1));

            const coincideDepartamento = !departamento ||
                (departamento === "__sin_departamento__"
                    ? !comercio.departamento
                    : normalizar(comercio.departamento) === normalizar(departamento));

            const coincideTipo = !tipo || (categoria
                ? categoria.tipos.includes(comercio.tipo)
                : normalizar(comercio.tipo) === normalizar(tipo));
            const coincideOferta = !filtroOferta.value || (filtroOferta.value === "todas"
                ? ofertasActivas(comercio).length > 0
                : ofertasActivas(comercio).some(oferta => oferta.id === filtroOferta.value));
            return coincideTexto && coincideDepartamento && coincideTipo && coincideOferta;
        });

        // Sin ubicación: primero coincidencia exacta en el nombre, después en el resto.
        if (busqueda && !ubicacionUsuario) {
            const orden = c => {
                const { nombre, texto } = indice.get(c);
                if (nombre.includes(` ${busqueda} `)) return 0;
                return texto.includes(` ${busqueda} `) ? 1 : 2;
            };
            resultados.sort((a, b) => orden(a) - orden(b));
        }

        if (radio) {
            if (!ubicacionUsuario) {
                estadoUbicacion.textContent =
                    "Para filtrar por distancia, primero activá tu ubicación o elegí una zona.";
            } else {
                resultados = resultados.filter(comercio => {
                    // Sin dirección publicada: se toma el centro de su localidad
                    const coordenadas = obtenerCoordenadas(comercio) ||
                        zonas.get(`${comercio.departamento}|${comercio.localidad}`);
                    return coordenadas && distanciaKm(ubicacionUsuario, coordenadas) <= radio;
                });
            }
        }

        if (ubicacionUsuario) {
            resultados.sort((a, b) => {
                const ca = obtenerCoordenadas(a);
                const cb = obtenerCoordenadas(b);
                const da = ca ? distanciaKm(ubicacionUsuario, ca) : Infinity;
                const db = cb ? distanciaKm(ubicacionUsuario, cb) : Infinity;
                return da - db;
            });
        }

        // Los destacados van primeros solo al buscar o elegir un rubro, y si quedan cerca
        if (tipo || busqueda) {
            const primero = comercio => {
                if (!comercio.destacado) return false;
                const coordenadas = obtenerCoordenadas(comercio);
                return !ubicacionUsuario || Boolean(coordenadas) && distanciaKm(ubicacionUsuario, coordenadas) <= KM_DESTACADO;
            };
            resultados = [...resultados.filter(primero), ...resultados.filter(c => !primero(c))];
        }

        resultadosActuales = resultados;
        actualizarPanelZona();
        mostrarOfertas();
        cantidad.textContent =
            `${resultados.length.toLocaleString("es-UY")} de ${comercios.length.toLocaleString("es-UY")} comercios encontrados`;

        lista.replaceChildren();

        if (!resultados.length) {
            const mensaje = document.createElement("p");
            mensaje.className = "directorio-sin-resultados";
            mensaje.textContent = "No encontramos comercios con esos filtros.";
            lista.appendChild(mensaje);
            botonMostrarMas.style.display = "none";
            return;
        }

        resultados.slice(0, cantidadVisible).forEach(comercio => {
            lista.appendChild(crearTarjeta(comercio));
        });

        if (cantidadVisible < resultados.length) {
            botonMostrarMas.style.display = "inline-block";
            botonMostrarMas.textContent =
                `Mostrar más comercios (${(resultados.length - cantidadVisible).toLocaleString("es-UY")} restantes)`;
        } else {
            botonMostrarMas.style.display = "none";
        }
    }

    try {
        // Este es el archivo ampliado con los registros nacionales.
        // datos/comercios_ampliado.js (cargado en index.html) es necesario para abrir la
        // página con doble clic: ahí el navegador bloquea fetch(). Si falta, se pide el JSON.
        let datos = window.DATOS_COMERCIOS;
        if (!datos) {
            const respuesta = await fetch("./datos/comercios_ampliado.json", { cache: "no-cache" });
            if (!respuesta.ok) throw new Error(`Error HTTP ${respuesta.status}`);
            datos = await respuesta.json();
        }
        const registros = Array.isArray(datos)
            ? datos
            : Array.isArray(datos?.comercios)
                ? datos.comercios
                : Array.isArray(datos?.features)
                    ? datos.features.map(f => ({ ...f.properties, ...(f.geometry?.coordinates
                        ? { lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }
                        : {}) }))
                    : null;

        if (!registros) {
            throw new Error("El JSON no contiene un array de comercios reconocible.");
        }

        comercios = registros
            .filter(registro => registro && typeof registro === "object")
            .map(normalizarComercio)
            .filter(comercio => comercio.nombre !== "Comercio sin nombre");

        if (!comercios.length) {
            throw new Error("El archivo se leyó, pero no contiene comercios con nombre.");
        }

        prepararDestacados();
        prepararIndice();
        cargarFiltros();
        cargarZonas();

        // Conexión con el buscador y las categorías de la portada (script.js)
        const buscadorPrincipal = $("buscador");
        if (buscadorPrincipal) buscador.value = buscadorPrincipal.value;
        window.directorioComercios = {
            // Lo que necesita script.js para decidir qué ofertas mostrar
            estado() {
                const cercano = ubicacionUsuario && comercios.reduce((mejor, comercio) => {
                    const c = obtenerCoordenadas(comercio);
                    const km = c ? distanciaKm(ubicacionUsuario, c) : Infinity;
                    return km < mejor.km ? { km, departamento: comercio.departamento } : mejor;
                }, { km: Infinity });
                const porOferta = new Map();
                resultadosActuales.forEach(comercio => ofertasActivas(comercio).forEach(({ id }) => {
                    if (!porOferta.has(id)) {
                        const c = ubicacionUsuario && obtenerCoordenadas(comercio);
                        porOferta.set(id, {
                            cantidad: 0,
                            comercio: comercio.nombre,
                            km: c ? distanciaKm(ubicacionUsuario, c) : null
                        });
                    }
                    porOferta.get(id).cantidad++;
                }));
                return {
                    departamento: filtroDepartamento.value || cercano?.departamento || "",
                    radio: Number(filtroRadio.value),
                    hayUbicacion: Boolean(ubicacionUsuario),
                    porOferta
                };
            },
            // Local más cercano de cada oferta, sin importar la distancia elegida
            masCercanoPorOferta() {
                const mapa = new Map();
                if (!ubicacionUsuario) return mapa;
                comercios.forEach(comercio => {
                    if (!comercio.ofertas.length) return;
                    const c = obtenerCoordenadas(comercio);
                    if (!c) return;
                    const km = distanciaKm(ubicacionUsuario, c);
                    comercio.ofertas.forEach(({ id }) => {
                        if (!(mapa.get(id)?.km <= km)) mapa.set(id, { comercio: comercio.nombre, km });
                    });
                });
                return mapa;
            },
            // Distancia a una oferta: por sus locales o, si no hay, por su localidad
            kmHasta(oferta) {
                if (!ubicacionUsuario) return null;
                if (oferta.puntos) {
                    return Math.min(...oferta.puntos.map(([lat, lon]) =>
                        distanciaKm(ubicacionUsuario, { lat, lon })));
                }
                const centros = (oferta.localidad || "").split(",").flatMap(lugar =>
                    (oferta.departamentos || []).map(d => zonasPorNombre.get(simplificar(`${d} ${lugar}`))))
                    .filter(Boolean);
                return centros.length
                    ? Math.min(...centros.map(c => distanciaKm(ubicacionUsuario, c))) : null;
            },
            coincide(texto, consulta) {
                const palabras = obtenerPalabras(simplificar(consulta));
                if (!palabras.length) return true;
                if (!textosSimples.has(texto)) textosSimples.set(texto, ` ${simplificar(texto)} `);
                const donde = textosSimples.get(texto);
                return palabras.every(p => contienePalabra(donde, p, palabras.length > 1));
            },
            // Distancia al local más cercano de una cadena
            masCercano(nombre) {
                if (!ubicacionUsuario) return null;
                if (!localesDeCadena.has(nombre)) {
                    const buscado = `${simplificar(nombre)} `;
                    // Primero, los locales que publica la propia marca
                    const publicados = window.REBAJAS?.locales?.[nombre];
                    localesDeCadena.set(nombre, publicados ? publicados.map(([lat, lon]) => ({ lat, lon })) : comercios.filter(comercio =>
                        ["Supermercado", "Farmacia", "Almacén", "Comida rápida", "Ferretería", "Calzado"].includes(comercio.tipo) &&
                        `${simplificar(comercio.nombre)} `.startsWith(buscado)
                    ).map(obtenerCoordenadas).filter(Boolean));
                }
                const locales = localesDeCadena.get(nombre);
                return locales.length
                    ? Math.min(...locales.map(c => distanciaKm(ubicacionUsuario, c))) : null;
            },
            hayResultados: () => resultadosActuales.length > 0,
            actualizar: () => mostrarComercios(),
            pedirUbicacion: buscarUbicacionUsuario,
            elegirZona(clave) {
                const zona = zonas.get(clave);
                if (zona && !filtroRadio.value) filtroRadio.value = "5";
                if (!zona) filtroRadio.value = "";
                fijarUbicacion(zona || null, zona
                    ? `Mostrando primero lo más cercano al centro de ${zona.nombre}.`
                    : TEXTO_SIN_UBICACION);
            },
            elegirRadio(valor) {
                filtroRadio.value = valor;
                cantidadVisible = POR_PAGINA;
                mostrarComercios();
            },
            verOferta(id, titulo) {
                if (![...filtroOferta.options].some(o => o.value === id)) {
                    crearOpcion(filtroOferta, id, titulo);
                }
                filtroOferta.value = id;
                cantidadVisible = POR_PAGINA;
                mostrarComercios();
                contenedor.scrollIntoView();
            },
            buscar(texto) {
                buscador.value = texto;
                cantidadVisible = POR_PAGINA;
                mostrarComercios();
            },
            elegirCategoria(clave) {
                filtroTipo.value = CATEGORIAS[clave] ? `categoria:${clave}` : "";
                cantidadVisible = POR_PAGINA;
                mostrarComercios();
                // Si una búsqueda anterior deja la categoría vacía, se descarta.
                if (!resultadosActuales.length && buscador.value) {
                    buscador.value = "";
                    if (buscadorPrincipal) buscadorPrincipal.value = "";
                    mostrarComercios();
                }
            },
            // Si una categoría elegida antes deja la búsqueda vacía, se descarta.
            soltarCategoriaSiVacio() {
                if (resultadosActuales.length || !filtroTipo.value) return;
                filtroTipo.value = "";
                mostrarComercios();
            },
            // Muestra cómo quedaría un comercio destacado, solo en esta visita
            verEjemplo(clave) {
                const comercio = comercios.find(c => simplificar(claveEjemplo(c)) === simplificar(clave));
                if (!comercio) return false;
                comercio.destacado = { oferta: "Acá va tu oferta", ejemplo: true };
                const zona = `${comercio.departamento}|${comercio.localidad}`;
                buscador.value = "";
                filtroDepartamento.value = "";
                filtroOferta.value = "";
                filtroRadio.value = "10";
                filtroTipo.value = comercio.tipo;
                if ($("zonaManual")) $("zonaManual").value = zonas.has(zona) ? zona : "";
                fijarUbicacion(zonas.get(zona) || obtenerCoordenadas(comercio), `Ejemplo: así se vería ${comercio.nombre} al buscar ` +
                    `${comercio.tipo.toLocaleLowerCase("es")} en ${comercio.localidad || comercio.departamento}. No está publicado.`);
                estadoUbicacion.classList.add("directorio-ejemplo");
                const ir = () => lista.firstElementChild.scrollIntoView({ block: "center" });
                ir();
                addEventListener("load", ir, { once: true });
                return true;
            },
            irAResultados() {
                contenedor.scrollIntoView();
            }
        };

        buscador.addEventListener("input", () => {
            cantidadVisible = POR_PAGINA;
            mostrarComercios();
        });
        [filtroDepartamento, filtroTipo, filtroRadio, filtroOferta].forEach(control => {
            control.addEventListener("change", () => {
                cantidadVisible = POR_PAGINA;
                mostrarComercios();
            });
        });

        botonCercanos.addEventListener("click", buscarUbicacionUsuario);
        botonMostrarMas.addEventListener("click", () => {
            cantidadVisible += POR_PAGINA;
            mostrarComercios();
        });
        botonLimpiar.addEventListener("click", () => {
            buscador.value = "";
            filtroDepartamento.value = "";
            filtroTipo.value = "";
            filtroRadio.value = "";
            filtroOferta.value = "";
            ubicacionUsuario = null;
            textoUbicacion = TEXTO_SIN_UBICACION;
            if ($("zonaManual")) $("zonaManual").value = "";
            if (buscadorPrincipal) buscadorPrincipal.value = "";
            // Restablece también las ofertas y vuelve a mostrar el listado.
            window.filtrarCategoria("todos", false);
        });

        const conCoordenadas = comercios.filter(obtenerCoordenadas).length;
        const sinDepartamento = comercios.filter(c => !c.departamento).length;
        mostrarComercios();

        console.info("OfertaCerca: directorio cargado.", {
            total: comercios.length,
            conCoordenadas,
            sinDepartamento
        });
    } catch (error) {
        console.error("Error en el directorio:", error);
        cantidad.textContent = "No se pudieron cargar los comercios.";
        lista.textContent =
            "Verificá que exista datos/comercios_ampliado.json y que su contenido sea un JSON válido.";
    }
}

cargarDirectorio();
