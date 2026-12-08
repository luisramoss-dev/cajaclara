/*
 * REGISTRO DE ERRORES TÉCNICOS (para "Reportar un problema" en Ajustes).
 * Guarda en ESTE celular los últimos 20 errores: mensaje, archivo, línea, versión y fecha.
 * NUNCA montos, nombres, productos ni datos de clientes: el mensaje se limpia (se quitan
 * números largos, textos entre comillas y correos) y se corta a 160 caracteres.
 * No se envía a ningún lado: solo sale si el dueño toca "Reportar un problema".
 * Va antes que los demás scripts para atrapar también sus errores.
 */
window.ERRORES = (() => {
  const MAX = 20;
  const clave = () => "cajaclara-errores:" + ((window.CONFIG && window.CONFIG.sitio) || "sitio");
  const version = () => (window.VERSION && window.VERSION.numero) || "sin versión";

  // Quita lo que podría ser un dato del negocio: textos entre comillas, números de 4+ cifras
  // (montos, teléfonos), montos con puntos, correos.
  function limpiar(txt) {
    return String(txt || "")
      .replace(/"[^"]*"|'[^']*'|`[^`]*`|«[^»]*»/g, "«…»")
      .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "«correo»")
      .replace(/\$?\d{1,3}(\.\d{3})+/g, "#")
      .replace(/\d{4,}/g, "#")
      .slice(0, 160);
  }
  // Solo la ruta del archivo dentro de la app (sin dominio ni "?v=").
  const archivo = (url) => String(url || "").replace(/^[a-z]+:\/\/[^/]+/i, "").replace(/[?#].*$/, "").slice(-60);

  function leer() {
    try { const v = JSON.parse(localStorage.getItem(clave()) || "[]"); return Array.isArray(v) ? v.slice(-MAX) : []; }
    catch (e) { return []; }
  }
  function anotar(msg, url, linea) {
    try {
      const lista = leer();
      lista.push({ fecha: ((d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`)(new Date()), version: version(), msg: limpiar(msg), archivo: archivo(url), linea: Number(linea) || 0 });
      localStorage.setItem(clave(), JSON.stringify(lista.slice(-MAX)));
    } catch (e) { /* sin espacio o sin localStorage: no se anota */ }
  }

  window.addEventListener("error", (e) => {
    if (e.target && e.target !== window) return anotar("No cargó un archivo", e.target.src || e.target.href, 0); // <script>/<link> que falló
    const nombre = e.error && e.error.name ? e.error.name : "";
    const msg = String(e.message || "Error").replace(/^Uncaught\s+/, "");
    anotar(nombre && !msg.startsWith(nombre) ? nombre + ": " + msg : msg, e.filename, e.lineno);
  }, true);
  window.addEventListener("unhandledrejection", (e) => {
    const r = e.reason;
    const pila = r && r.stack ? String(r.stack).match(/(https?:\/\/[^\s)]+):(\d+):\d+/) : null;
    anotar((r && r.name ? r.name + ": " : "Promesa: ") + (r && r.message ? r.message : String(r)), pila ? pila[1] : "", pila ? pila[2] : 0);
  });

  return { leer, limpiar, borrar: () => { try { localStorage.removeItem(clave()); } catch (e) { /* nada */ } } };
})();
