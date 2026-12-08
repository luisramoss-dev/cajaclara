/*
 * HUELLA DE LOS DATOS (prueba de restauración, CAMBIOS de cada versión).
 * Pegar en la consola del navegador (F12 → Consola) con la app abierta y escribir:  await huella()
 * Devuelve un resumen y un código (SHA-256) de TODOS los pedidos, pagos, cierres (lo anotado
 * del banco), ajustes del negocio y fotos. Dos celulares con los mismos datos dan el mismo código.
 * No envía nada a ningún lado. Ver pruebas/RESTAURACION.md.
 */
async function huella() {
  const orden = (v) => Array.isArray(v) ? v.map(orden)
    : v && typeof v === "object" && !(v instanceof Blob) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, orden(v[k])])) : v;
  const sha = async (buf) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf))].map((b) => b.toString(16).padStart(2, "0")).join("");
  // Ajustes que son de ESTE celular y no viajan en la copia (PIN, bloqueo, vista, portada, fecha de la copia).
  const locales = ["pines", "bloqueoPin", "vistaCompacta", "portadaVista", "ultimaExportacion", "primerUso", "esquema", "demoVersion"];
  const pedidos = (await DB.todos("pedidos")).sort((a, b) => a.id - b.id);
  const ajustes = (await DB.todos("ajustes")).filter((a) => !locales.includes(a.clave)).sort((a, b) => a.clave < b.clave ? -1 : 1);
  const fotos = await Promise.all((await DB.todos("fotos")).sort((a, b) => a.pedidoId - b.pedidoId || a.creado - b.creado)
    .map(async (f) => ({ pedidoId: f.pedidoId, creado: f.creado, tipo: f.blob.type, bytes: f.blob.size, sha: await sha(await f.blob.arrayBuffer()) })));
  const cierres = ajustes.filter((a) => /^banco/.test(a.clave));
  const texto = JSON.stringify(orden({ pedidos, ajustes, fotos }));
  return {
    pedidos: pedidos.length,
    pagados: pedidos.filter((p) => p.estado === "pagado").length,
    cobrado: pedidos.filter((p) => p.estado === "pagado").reduce((s, p) => s + p.total, 0),
    cierres: cierres.length,
    fotos: fotos.length,
    codigo: (await sha(new TextEncoder().encode(texto))).slice(0, 16)
  };
}
