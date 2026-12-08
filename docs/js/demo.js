/*
 * DATOS DE EJEMPLO
 * 15 pedidos de una noche: 10 pagados y 5 pendientes.
 *  - #009 y #013 están pendientes y valen lo mismo ($36.000): "Buscar pago" muestra los dos.
 *  - #011 ($29.000, domicilio con envío) + #015 ($19.000) = $48.000: una sola transferencia por dos pedidos.
 *  - #005 se pagó dividido: parte en efectivo y parte a Nequi.
 *  - Hay productos con tamaño ("p-hawaiana@Mediana" = Pizza hawaiana M).
 * Solo se usan si CONFIG.datosDemo es true. Se marcan con demo: true.
 */
window.DEMO = {
  // Subir este número cuando cambien los datos de ejemplo o el menú del demo:
  // los celulares que ya abrieron el demo lo recargan solos (solo pedidos de ejemplo).
  version: 4,

  pedidos: [
    // [destino, mesa, [[productoId o "id@tamaño", cantidad]...], pago, cajero]
    // pago: null (pendiente) | "cuenta" | [["cuenta", monto], ["cuenta", "resto"]]
    ["mesa", 3,      [["h-especial", 2], ["j-mango@en leche", 2]],                     "efectivo",    "andrea"],
    ["llevar", 0,    [["h-doble", 1], ["j-coco", 1]],                                  "nequi",       "andrea"],
    ["domicilio", 0, [["p-hawaiana@Mediana", 1], ["b-gaseosa@1,5 L", 1]],                    "bancolombia", "carlos"],
    ["mesa", 5,      [["d-suizo", 2], ["j-maracuya@en agua", 2]],                      "datafono",    "carlos"],
    ["llevar", 0,    [["g-mixto", 1]],                                                 [["efectivo", 10000], ["nequi", "resto"]], "andrea"],
    ["mesa", 1,      [["h-casa", 1], ["j-corozo@en leche", 1]],                        "efectivo",    "carlos"],
    ["domicilio", 0, [["h-sencilla", 3], ["j-limonada", 3]],                           "nequi",       "andrea"],
    ["mesa", 7,      [["p-carnes@Familiar", 1]],                                              "nequi",       "carlos"],
    ["llevar", 0,    [["h-doble", 1], ["j-mango@en agua", 1], ["j-limonada", 1]],      null,          null],
    ["mesa", 2,      [["g-especial", 1], ["j-guanabana@en leche", 1]],                 "efectivo",    "andrea"],
    ["domicilio", 0, [["d-especial", 2]],                                              null,          null],
    ["mesa", 9,      [["h-pollo", 1], ["j-coco", 1]],                                  "bancolombia", "carlos"],
    ["llevar", 0,    [["s-especial@Mediana", 1], ["b-gaseosa@1,5 L", 1], ["j-maracuya@en agua", 1]], null, null],
    ["mesa", 4,      [["c-costena@Para 2", 1], ["j-limonada", 2]],                     null,          null],
    ["llevar", 0,    [["h-sencilla", 1], ["j-mango@en agua", 1]],                      null,          null]
  ],

  /*
   * Horas de noche (7 p. m. a 1 a. m.):
   *  - Si ya es de noche, entre las 7 p. m. y ahora.
   *  - Si es de día, con las horas de la noche anterior (para no inventar horas futuras),
   *    pero dentro de la jornada actual para que el demo nunca salga vacío.
   */
  horario(jornada, ahora) {
    const [y, m, d] = jornada.split("-").map(Number);
    const a19 = (dia) => new Date(y, m - 1, dia, 19, 0).getTime();
    const esta = a19(d);
    if (ahora >= esta + 20 * 60000) {
      return { desde: esta, hasta: Math.min(ahora - 3 * 60000, esta + 6 * 3600000) };
    }
    const anterior = a19(d - 1);
    return { desde: anterior, hasta: anterior + 6 * 3600000 };
  },

  async cargar({ jornada, productoPorId, envio, textoPago }) {
    const ahora = Date.now();
    const { desde, hasta } = this.horario(jornada, ahora);
    const n = this.pedidos.length;

    for (let i = 0; i < n; i++) {
      const [tipo, mesa, lineas, pago, cajero] = this.pedidos[i];
      const creado = Math.round(desde + ((hasta - desde) * i) / (n - 1));
      const items = lineas.map(([id, cant]) => {
        const p = productoPorId(id);
        return { id, nombre: p.nombre, categoria: p.categoria, precio: p.precio, cant };
      });
      const costoEnvio = tipo === "domicilio" ? envio : 0;
      const total = items.reduce((s, it) => s + it.precio * it.cant, 0) + costoEnvio;
      const historial = [{ tipo: "creado", hora: creado }];
      let datosPago = null;
      if (pago) {
        const partes = typeof pago === "string"
          ? [{ cuenta: pago, monto: total }]
          : pago.map(([cuenta, monto]) => ({ cuenta, monto: monto === "resto" ? total - pago[0][1] : monto }));
        const hora = Math.min(creado + (6 + (i % 4) * 3) * 60000, Math.max(ahora - 60000, creado + 60000));
        datosPago = { partes, cajero, hora, jornada, fotoId: null };
        historial.push({ tipo: "pago", hora, cajero, detalle: textoPago(partes) });
      }
      await DB.guardar("pedidos", {
        demo: true,
        jornada,
        numero: i + 1,
        creado,
        destino: { tipo, mesa: tipo === "mesa" ? mesa : null },
        items,
        envio: costoEnvio,
        total,
        estado: pago ? "pagado" : "pendiente",
        pago: datosPago,
        historial
      });
    }
  }
};
