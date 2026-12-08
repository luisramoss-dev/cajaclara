/*
 * SERVICE WORKER: guarda la app en el celular para que abra sin internet.
 *
 * Cómo se actualiza (no hay que tocar este archivo al cambiar precios):
 *  - Los archivos de la app (index.html, js/*.js como config.js, css, manifest) se piden
 *    PRIMERO A INTERNET, revisando con el servidor si cambiaron (cache "no-cache").
 *    Si llegan, se usan y se guarda la copia nueva. Así un precio nuevo en config.js
 *    entra la próxima vez que se abra la app con internet.
 *  - Si no hay internet, o la red tarda más de 3 segundos, se usa la copia guardada.
 *    Si la respuesta llega después, igual actualiza la copia para la próxima vez.
 *  - Íconos, letras (fonts/) y fotos de la portada (fotos/) no cambian: se sirven desde lo guardado.
 *  - SEGURIDAD: solo se atiende y se guarda lo del MISMO origen, y solo respuestas 200.
 *    Nada de terceros pasa por aquí (la CSP tampoco lo deja cargar).
 *  - La app registra este archivo con updateViaCache "none": el navegador revisa sw.js
 *    en la red cada vez, sin usar copias viejas.
 */
// Una caja de archivos por sitio (el demo y cada restaurante comparten el origen github.io).
const CACHE = "cajaclara:" + new URL(self.registration.scope).pathname;
const ESPERA_RED_MS = 3000;
const ARCHIVOS = [
  "./", "index.html", "manifest.webmanifest", "css/app.css",
  "css/portada.css", "js/errores.js", "js/config.js", "js/version.js", "js/db.js", "js/migraciones.js", "js/demo.js", "js/portada.js", "js/app.js",
  "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png",
  "fonts/bricolage-grotesque.woff2", "fonts/atkinson-hyperlegible-400.woff2", "fonts/atkinson-hyperlegible-700.woff2"
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(ARCHIVOS.map((u) => new Request(u, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    // Solo se borra la caja vieja sin nombre de sitio ("cajaclara"); nunca las de otros sitios.
    caches.delete("cajaclara")
      .then(() => self.clients.claim())
  );
});

const mismoOrigen = (url) => url.origin === self.location.origin;
const esDeLaApp = (url) => !/\/(icons|fonts|fotos)\//.test(url.pathname);

// Cada archivo de la app se guarda UNA sola vez, con su dirección sin "?…": nunca hay dos copias
// del mismo archivo.
const clave = (req) => {
  const u = new URL(req.url);
  if (u.origin === self.location.origin) u.search = "";
  u.hash = "";
  return u.href;
};

function guardar(req, res) {
  // Solo respuestas completas (200) y del mismo origen ("basic"): nunca opacas ni de otros sitios.
  if (res && res.status === 200 && res.type === "basic") {
    const copia = res.clone();
    caches.open(CACHE).then((c) => c.put(clave(req), copia));
  }
  return res;
}

// Red primero, con límite de espera; si falla, lo guardado.
function redPrimero(req) {
  const desdeRed = fetch(req, { cache: "no-cache" }).then((res) => guardar(req, res));
  const guardado = () => caches.open(CACHE).then((c) => c.match(clave(req))
    .then((hit) => hit || (req.mode === "navigate" ? c.match(new URL("index.html", self.registration.scope).href) : undefined)));
  const limite = new Promise((ok) => setTimeout(ok, ESPERA_RED_MS)).then(guardado);
  return Promise.race([desdeRed.catch(guardado), limite.then((r) => r || desdeRed)])
    .then((r) => r || desdeRed)
    .catch(() => guardado());
}

// Lo guardado primero (íconos y letras).
function guardadoPrimero(req) {
  return caches.open(CACHE).then((c) => c.match(clave(req))).then((hit) => hit || fetch(req).then((res) => guardar(req, res)));
}

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (!mismoOrigen(url)) return; // otros sitios: el navegador decide (la CSP los bloquea)
  e.respondWith(esDeLaApp(url) ? redPrimero(e.request) : guardadoPrimero(e.request));
});
