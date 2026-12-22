// OFERTAS REALES DE OFERTACERCA
// Cada una sale de la página oficial indicada en "fuente". Al vencer se ocultan solas.
//
// Para agregar una oferta, copiá un bloque { ... }, y cambiá los datos:
//   dias: 0 domingo, 1 lunes, 2 martes, 3 miércoles, 4 jueves, 5 viernes, 6 sábado.
//         null = todos los días.
//   desde / hasta: AAAA-MM-DD ("desde" es opcional).
//   departamentos: null = todo el país, o por ejemplo ["Maldonado"].
//   comercios: en qué comercios del directorio vale (null = no hay listado para unirlos).
//         tipos: rubros;  nombres / excluir: texto en minúscula y sin tildes.
window.OFERTAS_VERIFICADAS = "2026-12-22";

window.OFERTAS = [
    {
        id: "brou-supermercados", categoria: "supermercado", icono: "🛒",
        titulo: "Supermercados adheridos", beneficio: "10%", descuento: 10,
        detalle: "Ta-Ta, El Dorado, Macro Mercado, Micro Macro, Tienda Inglesa y Red Expres",
        dias: [2, 4], hasta: "2027-04-30", departamentos: null,
        pago: "Crédito BROU Recompensa", tope: "$2.000 por mes",
        condiciones: "No aplica con Mercado Pago ni tarjetas corporativas.",
        fuente: "https://recompensa.brou.com.uy/ahorra/supermercados",
        comercios: {
            tipos: ["Supermercado", "Mayorista", "Almacén"],
            nombres: ["ta ta", "tata", "el dorado", "macromercado", "macro mercado",
                "micro macro", "tienda inglesa", "red expres"]
        }
    },
    {
        id: "brou-farmacias", categoria: "farmacia", icono: "💊",
        titulo: "Farmacias de todo el país", beneficio: "10%", descuento: 10,
        detalle: "Todas las farmacias, menos las de mutualistas",
        dias: [0, 3, 6], hasta: "2027-04-30", departamentos: null,
        pago: "Crédito BROU Recompensa", tope: "$1.000 por mes",
        condiciones: "No aplica con Mercado Pago ni tarjetas corporativas.",
        fuente: "https://recompensa.brou.com.uy//farmacias",
        comercios: {
            tipos: ["Farmacia"],
            excluir: ["hospital", "asociacion espanola", "mutualista", "universal"]
        }
    },
    {
        id: "brou-ancap", categoria: "automotor", icono: "⛽",
        titulo: "Combustible en estaciones ANCAP", beneficio: "5%", descuento: 5,
        detalle: "Hay 15 estaciones en la lista oficial del departamento de Maldonado",
        dias: [1, 5], hasta: "2027-04-30", departamentos: null,
        pago: "Crédito BROU Recompensa", tope: "$500 por mes",
        condiciones: "No aplica con Mercado Pago, Handy ni tarjetas corporativas.",
        fuente: "https://recompensa.brou.com.uy/combustibles-ancap",
        comercios: { tipos: ["Estación de servicio"], nombres: ["ancap"] }
    },
    {
        id: "brou-gastronomia", categoria: "restaurante", icono: "🍽️",
        titulo: "Restaurantes adheridos", beneficio: "Hasta 30%", descuento: 30,
        detalle: "30% con Black y Platinum; 20% con Internacional y Oro",
        dias: null, hasta: "2027-02-28", departamentos: null,
        pago: "Crédito BROU Recompensa", tope: "$3.000 o $2.000 según la tarjeta",
        condiciones: "Confirmá antes que el local esté adherido.",
        fuente: "https://recompensa.brou.com.uy//gastronomia", comercios: null
    },
    {
        id: "brou-heladerias", categoria: "restaurante", icono: "🍦",
        titulo: "Heladerías adheridas", beneficio: "50%", descuento: 50,
        detalle: "La mitad de precio en helados",
        dias: null, hasta: "2026-12-31", departamentos: null,
        pago: "Crédito BROU Recompensa", tope: "$1.000",
        condiciones: "Confirmá antes que el local esté adherido.",
        fuente: "https://recompensa.brou.com.uy//heladerias", comercios: null
    },
    {
        id: "brou-cines", categoria: "turismo", icono: "🎬",
        titulo: "2x1 en cines", beneficio: "2x1", descuento: 50,
        detalle: "Life Cinemas, Grupocine, Cines del Interior y Cinemateca",
        dias: null, desde: "2026-11-01", hasta: "2026-12-31", departamentos: null,
        pago: "Crédito o débito BROU Recompensa", tope: "",
        condiciones: "", fuente: "https://recompensa.brou.com.uy//cines", comercios: null
    },
    {
        id: "brou-acuamania", categoria: "turismo", icono: "🌊",
        titulo: "Acuamanía", beneficio: "Hasta 25%", descuento: 25,
        detalle: "Entradas: 25% con Black y Platinum; 15% con las demás y con débito",
        dias: null, desde: "2026-09-28", hasta: "2027-03-28", departamentos: ["Salto"],
        pago: "Crédito o débito BROU", tope: "$2.000 por mes",
        condiciones: "No se acumula con otras promociones.",
        fuente: "https://recompensa.brou.com.uy//acuamania", comercios: null
    },
    {
        id: "brou-frontera-almacenes", categoria: "supermercado", icono: "🥩",
        titulo: "Almacenes, súper y carnicerías de frontera", beneficio: "30%", descuento: 30,
        detalle: "Comercios adheridos de Artigas, Cerro Largo, Rivera y Rocha",
        dias: [1, 3], hasta: "2026-12-31",
        departamentos: ["Artigas", "Cerro Largo", "Rivera", "Rocha"],
        pago: "Crédito BROU Recompensa", tope: "$3.000 por toda la campaña",
        condiciones: "Confirmá antes que el local esté adherido.",
        fuente: "https://recompensa.brou.com.uy//AlmacenySupermercados", comercios: null
    },
    {
        id: "brou-litoral-almacenes", categoria: "supermercado", icono: "🥩",
        titulo: "Almacenes, súper y carnicerías del litoral", beneficio: "15%", descuento: 15,
        detalle: "Comercios adheridos de Salto, Paysandú, Río Negro y Soriano",
        dias: [1, 3], hasta: "2026-12-31",
        departamentos: ["Salto", "Paysandú", "Río Negro", "Soriano"],
        pago: "Crédito BROU Recompensa, por BROU A MANO", tope: "$12.000 por toda la campaña",
        condiciones: "Confirmá antes que el local esté adherido.",
        fuente: "https://recompensa.brou.com.uy//AlmacenySupermercados", comercios: null
    },
    {
        id: "brou-frontera-farmacias", categoria: "farmacia", icono: "💊",
        titulo: "Farmacias de frontera", beneficio: "30%", descuento: 30,
        detalle: "Farmacias adheridas de Artigas, Cerro Largo, Rivera y Rocha",
        dias: [2, 4], hasta: "2026-12-31",
        departamentos: ["Artigas", "Cerro Largo", "Rivera", "Rocha"],
        pago: "Crédito BROU Recompensa", tope: "$3.000 por toda la campaña",
        condiciones: "Confirmá antes que el local esté adherido.",
        fuente: "https://recompensa.brou.com.uy//farmacialitoral", comercios: null
    },
    {
        id: "brou-litoral-farmacias", categoria: "farmacia", icono: "💊",
        titulo: "Farmacias del litoral", beneficio: "15%", descuento: 15,
        detalle: "Farmacias adheridas de Salto, Paysandú, Río Negro y Soriano",
        dias: [2, 4], hasta: "2026-12-31",
        departamentos: ["Salto", "Paysandú", "Río Negro", "Soriano"],
        pago: "Crédito BROU Recompensa, por BROU A MANO", tope: "$12.000 por toda la campaña",
        condiciones: "Confirmá antes que el local esté adherido.",
        fuente: "https://recompensa.brou.com.uy//farmacialitoral", comercios: null
    },
    {
        id: "brou-litoral-ropa", categoria: "ropa", icono: "👟",
        titulo: "Ópticas, ropa y calzado del litoral", beneficio: "15%", descuento: 15,
        detalle: "Comercios adheridos de Salto, Paysandú, Río Negro y Soriano",
        dias: [5], hasta: "2026-12-31",
        departamentos: ["Salto", "Paysandú", "Río Negro", "Soriano"],
        pago: "Crédito BROU Recompensa, por BROU A MANO", tope: "$12.000 por toda la campaña",
        condiciones: "Confirmá antes que el local esté adherido.",
        fuente: "https://recompensa.brou.com.uy//optica-calzado-vestimenta", comercios: null
    },
    {
        id: "brou-frontera-ropa", categoria: "ropa", icono: "👟",
        titulo: "Ópticas, ropa y calzado de frontera", beneficio: "10%", descuento: 10,
        detalle: "Comercios adheridos de Artigas, Cerro Largo, Rivera y Rocha",
        dias: [5], hasta: "2026-12-31",
        departamentos: ["Artigas", "Cerro Largo", "Rivera", "Rocha"],
        pago: "Crédito BROU Recompensa", tope: "$2.000 por toda la campaña",
        condiciones: "Confirmá antes que el local esté adherido.",
        fuente: "https://recompensa.brou.com.uy//optica-calzado-vestimenta", comercios: null
    },
    {
        id: "brou-guapa", categoria: "ropa", icono: "👗",
        titulo: "Guapa, Pappolino y Paprika", beneficio: "Hasta 20%", descuento: 20,
        detalle: "20% crédito Black y Platinum; 10% débito Internacional y Oro",
        dias: null, hasta: "2026-12-31", departamentos: null,
        pago: "BROU Recompensa", tope: "",
        condiciones: "Solo en artículos seleccionados.",
        fuente: "https://recompensa.brou.com.uy/beneficios/paprika-pappolino-guapa", comercios: null
    },
    {
        id: "brou-camomila", categoria: "ropa", icono: "👗",
        titulo: "Camomila", beneficio: "Hasta 25%", descuento: 25,
        detalle: "25% con Black y Platinum; 15% con las demás y con débito",
        dias: null, hasta: "2027-05-31", departamentos: null,
        pago: "Crédito o débito BROU Recompensa", tope: "",
        condiciones: "No aplica a tarjetas corporativas.",
        fuente: "https://recompensa.brou.com.uy//camomila", comercios: null
    },
    {
        id: "brou-ladolfina", categoria: "ropa", icono: "👕",
        titulo: "La Dolfina", beneficio: "Hasta 25%", descuento: 25,
        detalle: "25% con Black y Platinum; 15% con Internacional, Oro y débito",
        dias: null, hasta: "2027-02-28", departamentos: null,
        pago: "Crédito o débito BROU Recompensa", tope: "",
        condiciones: "No aplica a tarjetas corporativas.",
        fuente: "https://recompensa.brou.com.uy//ladolfina", comercios: null
    },
    {
        id: "brou-casajardin", categoria: "hogar", icono: "🏡",
        titulo: "Casa Jardín", beneficio: "Hasta 25%", descuento: 25,
        detalle: "25% con Black y Platinum; 15% con Internacional, Oro y débito",
        dias: null, desde: "2026-12-18", hasta: "2026-12-31", departamentos: null,
        pago: "Crédito o débito BROU Recompensa", tope: "$2.000",
        condiciones: "No se acumula con otras promociones.",
        fuente: "https://recompensa.brou.com.uy//casajardin", comercios: null
    },
    {
        id: "brou-cifer", categoria: "ferreteria", icono: "🔧",
        titulo: "CIFER", beneficio: "20%", descuento: 20,
        detalle: "En los locales físicos",
        dias: null, hasta: "2026-12-31", departamentos: null,
        pago: "Crédito BROU Recompensa", tope: "$2.000 por mes",
        condiciones: "No aplica a artículos de barraca, ventas web ni Handy.",
        fuente: "https://recompensa.brou.com.uy//cifer", comercios: { tipos: ["Ferretería"], nombres: ["cifer", "ferreteria cifer"] }
    },
    {
        id: "brou-seranimal", categoria: "servicios", icono: "🐾",
        titulo: "Ser Animal", beneficio: "Hasta 25%", descuento: 25,
        detalle: "25% con Black y Platinum; 15% con Internacional, Oro y débito",
        dias: null, hasta: "2027-03-31", departamentos: null,
        pago: "Crédito o débito BROU Recompensa", tope: "$2.000 por mes",
        condiciones: "", fuente: "https://recompensa.brou.com.uy//seranimal", comercios: null
    },
    {
        id: "brou-cosmeshop", categoria: "servicios", icono: "💄",
        titulo: "Cosmeshop", beneficio: "Hasta 25%", descuento: 25,
        detalle: "25% con Black y Platinum; 15% con Internacional, Oro y débito",
        dias: null, hasta: "2027-04-30", departamentos: null,
        pago: "Crédito o débito BROU Recompensa", tope: "$2.000 por mes",
        condiciones: "No aplica a ventas web.",
        fuente: "https://recompensa.brou.com.uy/cosmeshop", comercios: null
    },
    {
        id: "brou-hoteldellago", categoria: "turismo", icono: "🏨",
        titulo: "Hotel del Lago", beneficio: "Hasta 25%", descuento: 25,
        detalle: "25% con Black y Platinum; 15% con las demás",
        dias: null, hasta: "2027-07-31", departamentos: null,
        pago: "Crédito BROU Recompensa", tope: "$8.000 por mes",
        condiciones: "No aplica con PayPal ni Mercado Pago.",
        fuente: "https://recompensa.brou.com.uy//hoteldellago", comercios: null
    },
    {
        id: "brou-carrera", categoria: "restaurante", icono: "🥐",
        titulo: "Confitería Carrera", beneficio: "15%", descuento: 15,
        detalle: "Todos los días pagando con crédito",
        dias: null, hasta: "2027-05-31", departamentos: null,
        pago: "Crédito BROU Recompensa", tope: "$2.000 por mes",
        condiciones: "", fuente: "https://recompensa.brou.com.uy/confiteriacarrera", comercios: null
    },
    {
        id: "brou-lorenza", categoria: "restaurante", icono: "🍽️",
        titulo: "Lorenza", beneficio: "15%", descuento: 15,
        detalle: "Eduardo Acevedo 1438, Cordón, Montevideo",
        dias: null, hasta: "2027-07-31", departamentos: ["Montevideo"],
        pago: "Crédito o débito BROU Recompensa", tope: "",
        condiciones: "", fuente: "https://recompensa.brou.com.uy//lorenza", comercios: null
    },
    {
        id: "brou-lasacristia", categoria: "restaurante", icono: "🍷",
        titulo: "La Sacristía", beneficio: "Hasta 25%", descuento: 25,
        detalle: "Vinos, gourmet y regalos: 25% con Black y Platinum; 15% con las demás",
        dias: null, hasta: "2027-09-30", departamentos: null,
        pago: "Crédito BROU Recompensa", tope: "",
        condiciones: "No aplica a whiskies.",
        fuente: "https://recompensa.brou.com.uy//lasacristia", comercios: null
    },
    {
        id: "brou-sodre", categoria: "turismo", icono: "🎭",
        titulo: "Espectáculos del SODRE", beneficio: "Hasta 50%", descuento: 50,
        detalle: "50% con Black y Platinum; 20% con Internacional y Oro",
        dias: null, hasta: "2027-02-28", departamentos: ["Montevideo"],
        pago: "Crédito BROU Recompensa", tope: "",
        condiciones: "", fuente: "https://recompensa.brou.com.uy//sodre", comercios: null
    },
    {"id": "prex-iva-restaurantes", "banco": "Prex", "categoria": "restaurante", "icono": "🍽️", "titulo": "Todos los restaurantes del país", "beneficio": "-9 de IVA", "descuento": 7, "detalle": "Prex te devuelve 9 puntos de IVA en la cuenta (cerca del 7% del total)", "dias": null, "hasta": null, "departamentos": null, "pago": "Tarjeta Prex", "tope": "", "condiciones": "La devolución aparece en tu estado de cuenta.", "fuente": "https://www.prexcard.com/beneficiosprex?beneficio=5", "comercios": {"tipos": ["Restaurante", "Comida rápida"]}},
    {"id": "prex-ritual", "banco": "Prex", "categoria": "restaurante", "icono": "🥖", "titulo": "Ritual José Ignacio", "beneficio": "15%", "descuento": 15, "detalle": "Panadería y restaurante frente al faro, pagando en el local", "dias": null, "desde": "2026-12-17", "hasta": "2027-03-31", "departamentos": ["Maldonado"], "localidad": "José Ignacio", "pago": "Tarjeta Prex", "tope": "$1.000 por compra", "condiciones": "Hasta agotar el presupuesto de la campaña.", "fuente": "https://www.prexcard.com/beneficiosprex?beneficio=767", "comercios": null},
    {"id": "prex-crufi", "banco": "Prex", "categoria": "supermercado", "icono": "🍦", "titulo": "Helados Crufi, Milka y Oreo", "beneficio": "Hasta 30%", "descuento": 30, "detalle": "30% pagando con Google Pay o Apple Pay; 20% con la tarjeta", "dias": null, "desde": "2026-12-10", "hasta": "2027-01-31", "departamentos": null, "pago": "Tarjeta Prex", "tope": "$1.000 por compra", "condiciones": "Solo en comercios adheridos de la red Scanntech.", "fuente": "https://www.prexcard.com/beneficiosprex?beneficio=765", "comercios": null},
    {"id": "prex-cabify", "banco": "Prex", "categoria": "automotor", "icono": "🚕", "titulo": "Un viaje en Cabify", "beneficio": "30%", "descuento": 30, "detalle": "Código PREXDIC30 en la app de Cabify, un viaje por mes", "dias": null, "desde": "2026-12-01", "hasta": "2026-12-31", "departamentos": ["Maldonado", "Montevideo"], "pago": "Tarjeta Prex", "tope": "$150", "condiciones": "No se combina con otras promociones.", "fuente": "https://www.prexcard.com/beneficiosprex?beneficio=637", "comercios": null},
    {"id": "passcard-experta-super", "banco": "PassCard", "categoria": "supermercado", "icono": "🛒", "titulo": "Supermercados participantes", "beneficio": "10%", "descuento": 10, "detalle": "Ta-Ta, El Dorado, Devoto, Géant, Macro Mercado y Tienda Inglesa, entre otros", "dias": null, "diasTexto": "Del 28 al 30 de cada mes", "hasta": null, "departamentos": null, "pago": "PassCard Experta y Black", "tope": "$400", "condiciones": "Se ve en el estado de cuenta.", "fuente": "https://www.passcard.com.uy/uploads/images/ckeditor/Bases%20y%20condiciones%20descuentos%20diarios%202026.pdf", "comercios": {"tipos": ["Supermercado"], "nombres": ["ta ta", "el dorado", "devoto", "geant", "macro", "tienda inglesa"]}},
    {"id": "passcard-experta-farmacias", "banco": "PassCard", "categoria": "farmacia", "icono": "💊", "titulo": "Farmacias adheridas a PassCard", "beneficio": "10%", "descuento": 10, "detalle": "Con PassCard Experta y Black", "dias": null, "diasTexto": "Del 28 al 30 de cada mes", "hasta": null, "departamentos": null, "pago": "PassCard Experta y Black", "tope": "$400", "condiciones": "Confirmá antes que la farmacia esté adherida.", "fuente": "https://www.passcard.com.uy/uploads/images/ckeditor/Bases%20y%20condiciones%20descuentos%20diarios%202026.pdf", "comercios": null},
    {"id": "passcard-telepeaje", "banco": "PassCard", "categoria": "automotor", "icono": "🛣️", "titulo": "Telepeaje", "beneficio": "50%", "descuento": 50, "detalle": "Todas las tarjetas PassCard de la promoción", "dias": [0], "hasta": null, "departamentos": null, "pago": "Tarjetas PassCard", "tope": "$200 por cierre", "condiciones": "No participa la tarjeta GAF Pacta.", "fuente": "https://www.passcard.com.uy/uploads/images/ckeditor/Bases%20y%20condiciones%20descuentos%20diarios%202026.pdf", "comercios": null},
    {"id": "passcard-pasajes", "banco": "PassCard", "categoria": "turismo", "icono": "🚌", "titulo": "Pasajes de ómnibus", "beneficio": "Hasta 30%", "descuento": 30, "detalle": "25% con Clásica y Like; 30% con Experta y Black", "dias": [4], "hasta": null, "departamentos": null, "pago": "Tarjetas PassCard", "tope": "$400 por cierre", "condiciones": "No participa la tarjeta GAF Pacta.", "fuente": "https://www.passcard.com.uy/uploads/images/ckeditor/Bases%20y%20condiciones%20descuentos%20diarios%202026.pdf", "comercios": null},
    {"id": "passcard-cine", "banco": "PassCard", "categoria": "turismo", "icono": "🎬", "titulo": "Cine, teatro y Red Ticket", "beneficio": "Hasta 30%", "descuento": 30, "detalle": "25% con Clásica y Like; 30% con Experta y Black", "dias": [5], "hasta": null, "departamentos": null, "pago": "Tarjetas PassCard", "tope": "$400 por cierre", "condiciones": "No incluye eventos deportivos.", "fuente": "https://www.passcard.com.uy/uploads/images/ckeditor/Bases%20y%20condiciones%20descuentos%20diarios%202026.pdf", "comercios": null}
];
