/*
 * MIGRACIONES DE DATOS
 * ------------------------------------------------------------
 * Cuando cambia la forma de guardar los datos, NO se borra nada:
 * se convierten los datos viejos al formato nuevo, paso por paso
 * (1 → 2 → 3 …). Lo usan el arranque de la app y "Importar copia".
 *
 * Formatos:
 *  1: primera versión. pago = { medio, cajero, hora, fotoId }. Sin historial ni envío.
 *     Ajustes "cajeros" (lista sin PIN) y "medios".
 *  2: pago = { partes: [{ cuenta, monto }], cajero, hora, jornada, fotoId, conjunto }.
 *     historial por pedido. Ajustes "cajerosEstado", "cajerosExtra" (con PIN en texto) y "cuentasActivas".
 *  3: igual que 2 en los pedidos. Los cajeros creados en la app van en "cajeros" (sin PIN)
 *     y sus PIN cifrados en "pines" (hash con sal). Ya no hay PIN en texto.
 *
 * Para agregar un formato 4: subir FORMATO a 4 y escribir PASOS[4] (convierte de 3 a 4).
 */
window.MIGRAR = (() => {
  const FORMATO = 3;

  // Nombres de los medios de la versión 1 que ya no son cuentas en config.js.
  const NOMBRES_V1 = { daviplata: "Daviplata", breb: "Bre-B", nequi: "Nequi", bancolombia: "Bancolombia", efectivo: "Efectivo", datafono: "Datáfono" };

  // Qué formato tienen los datos guardados.
  function formatoDe(pedidos, ajustes) {
    const e = ajustes.find((a) => a.clave === "esquema");
    if (e && Number.isInteger(e.valor)) return e.valor;
    // La versión 1 no anotaba el formato.
    if (pedidos.length || ajustes.length) return 1;
    return FORMATO; // celular nuevo: no hay nada que convertir
  }

  const PASOS = {
    // 1 → 2
    2: async (d, ctx) => {
      for (const p of d.pedidos) {
        if (p.historial) continue; // ya convertido
        p.envio = p.envio || 0;
        p.historial = [{ tipo: "creado", hora: p.creado }];
        if (p.pago && p.pago.medio) {
          const { medio, cajero, hora, fotoId } = p.pago;
          p.pago = { partes: [{ cuenta: medio, monto: p.total }], cajero, hora, jornada: ctx.jornadaDe(hora), fotoId: fotoId ?? null, conjunto: null };
          p.historial.push({ tipo: "pago", hora, cajero, detalle: NOMBRES_V1[medio] || medio });
        }
      }
      const cajerosV1 = valor(d, "cajeros");
      if (Array.isArray(cajerosV1)) {
        const estado = {};
        cajerosV1.forEach((c) => { estado[c.id] = c.activo !== false; });
        poner(d, "cajerosEstado", estado);
        const deConfig = new Set((ctx.config.cajeros || []).map((c) => c.id));
        poner(d, "cajerosExtra", cajerosV1.filter((c) => !deConfig.has(c.id)).map((c) => ({ id: c.id, nombre: c.nombre, activo: c.activo !== false, extra: true })));
        quitar(d, "cajeros");
      }
      const medios = valor(d, "medios");
      if (Array.isArray(medios)) {
        const cu = {};
        medios.forEach((m) => { cu[m.id] = m.activo !== false; });
        poner(d, "cuentasActivas", cu);
        quitar(d, "medios");
      }
      quitar(d, "demoCargado");
    },

    // 2 → 3: los PIN de los cajeros agregados en la app pasan de texto a hash con sal.
    3: async (d, ctx) => {
      const extra = valor(d, "cajerosExtra");
      if (Array.isArray(extra)) {
        const pines = valor(d, "pines") || { dueno: null, cajeros: {} };
        const lista = valor(d, "cajeros") || [];
        for (const c of extra) {
          if (!lista.some((x) => x.id === c.id)) lista.push({ id: c.id, nombre: c.nombre, activo: c.activo !== false });
          if (c.pin && ctx.crearCredencial) pines.cajeros[c.id] = await ctx.crearCredencial(String(c.pin));
        }
        poner(d, "cajeros", lista);
        poner(d, "pines", pines);
        quitar(d, "cajerosExtra");
      }
    }
  };

  const valor = (d, clave) => { const a = d.ajustes.find((x) => x.clave === clave); return a ? a.valor : undefined; };
  const poner = (d, clave, v) => { quitar(d, clave); d.ajustes.push({ clave, valor: v }); };
  const quitar = (d, clave) => { d.ajustes = d.ajustes.filter((x) => x.clave !== clave); };

  // Convierte { pedidos, ajustes } desde "desde" hasta FORMATO. Trabaja sobre copias.
  async function convertir(datos, desde, ctx) {
    const d = { pedidos: structuredClone(datos.pedidos), ajustes: structuredClone(datos.ajustes) };
    for (let v = desde + 1; v <= FORMATO; v++) await PASOS[v](d, ctx);
    poner(d, "esquema", FORMATO);
    return d;
  }

  return { FORMATO, NOMBRES_V1, formatoDe, convertir };
})();
