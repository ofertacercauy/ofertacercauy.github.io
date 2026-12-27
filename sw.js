// Guarda la app en el teléfono para que abra sin conexión.
// Al cambiar archivos, subir VERSION junto con el ?v= de index.html.
const VERSION = "20261227h";
const CACHE = "ofertacerca-" + VERSION;
const ARCHIVOS = [
    "./", "privacidad.html", "app.webmanifest", "iconos/icono-192.png?v=" + VERSION,
    "datos/ofertas_auto.js", "datos/rebajas.js",
    ...["iconos/logo.svg", "style.css", "directorio.css", "tienda.css", "datos/ofertas.js", "script.js",
        "datos/comercios_ampliado.js", "datos/destacados.js", "directorio.js", "app.js"].map(archivo => archivo + "?v=" + VERSION)
];

self.addEventListener("install", evento => evento.waitUntil(
    caches.open(CACHE).then(cache => cache.addAll(ARCHIVOS)).then(() => self.skipWaiting())));

self.addEventListener("activate", evento => evento.waitUntil(
    caches.keys()
        .then(nombres => Promise.all(nombres.filter(n => n.startsWith("ofertacerca-") && n !== CACHE).map(n => caches.delete(n))))
        .then(() => self.clients.claim())));

self.addEventListener("fetch", evento => {
    const { request } = evento;
    const url = new URL(request.url);
    if (request.method !== "GET" || url.origin !== location.origin) return;
    // La página y los precios: siempre lo último; sin conexión, lo guardado
    if (request.mode === "navigate" || /datos\/(ofertas_auto|rebajas)\.js$/.test(url.pathname)) {
        const clave = request.mode === "navigate" && !url.pathname.endsWith("privacidad.html") ? "./" : request;
        evento.respondWith(fetch(request, request.mode === "navigate" ? undefined : { cache: "no-cache" }).then(respuesta => {
            if (respuesta.ok) {
                const copia = respuesta.clone();
                evento.waitUntil(caches.open(CACHE).then(cache => cache.put(clave, copia)));
            }
            return respuesta;
        }).catch(() => caches.match(clave)));
        return;
    }
    evento.respondWith(caches.match(request).then(guardada => guardada || fetch(request)));
});
