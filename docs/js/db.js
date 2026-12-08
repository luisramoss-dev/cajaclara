/*
 * ALMACENAMIENTO LOCAL (IndexedDB)
 * Todo se guarda en el celular; no hay servidor.
 * Si el navegador no permite IndexedDB, se usa la memoria
 * (los datos se pierden al cerrar) y la app lo avisa.
 *
 * Almacenes:
 *  - pedidos:   { id, demo?, jornada, numero, creado, destino, items, envio, total,
 *                 estado: "pendiente" | "pagado" | "anulado",
 *                 pago: { partes: [{ cuenta, monto }], cajero, hora, jornada, fotoId, conjunto },
 *                 pagosAnteriores, anulacion, historial: [{ tipo, hora, ... }] }
 *  - fotos:     { id, pedidoId, blob, creado }
 *  - ajustes:   { clave, valor }  (esquema, cuentas activas, PIN cifrados, cierre del banco, etc.)
 *  - respaldos: { id, creado, motivo, formato, pedidos, ajustes }  copias automáticas en el celular
 *               (se borran solas a los 7 días)
 *
 * Toda escritura pasa por validar() (más abajo): tipos, montos enteros de 0 a 50.000.000,
 * textos con límite (nombre 60, nota 200), estados permitidos e ids con formato válido.
 *
 * IMPORTANTE: aquí no existe ninguna función que vacíe toda la base.
 * Los cambios de estructura se hacen en onupgradeneeded sin tocar los datos.
 */
window.DB = (() => {
  // Una base por sitio: todos los sitios de luisramoss-dev.github.io comparten el mismo origen,
  // así que el demo y cada restaurante usan bases con nombre distinto y nunca se mezclan.
  const NOMBRE = window.CONFIG && CONFIG.sitio ? "cajaclara-" + CONFIG.sitio : "cajaclara";
  const VERSION = 2; // 1: pedidos, fotos, ajustes · 2: + respaldos
  let idb = null;
  let memoria = null; // respaldo si IndexedDB no está disponible

  function abrir(alBloquear) {
    return new Promise((ok) => {
      let req;
      try { req = indexedDB.open(NOMBRE, VERSION); } catch (e) { return ok(null); }
      req.onupgradeneeded = (e) => {
        const db = req.result;
        if (e.oldVersion < 1) {
          const p = db.createObjectStore("pedidos", { keyPath: "id", autoIncrement: true });
          p.createIndex("jornada", "jornada");
          const f = db.createObjectStore("fotos", { keyPath: "id", autoIncrement: true });
          f.createIndex("creado", "creado");
          db.createObjectStore("ajustes", { keyPath: "clave" });
        }
        if (e.oldVersion < 2) db.createObjectStore("respaldos", { keyPath: "id", autoIncrement: true });
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => db.close(); // deja actualizar a otra pestaña con una versión nueva
        ok(db);
      };
      req.onerror = () => ok(null);
      // Otra pestaña con la versión vieja está abierta: se espera (no se pasa a memoria para no perder datos).
      req.onblocked = () => { if (alBloquear) alBloquear(); };
    });
  }

  async function iniciar(alBloquear) {
    idb = await abrir(alBloquear);
    if (!idb) memoria = { pedidos: new Map(), fotos: new Map(), ajustes: new Map(), respaldos: new Map(), sig: { pedidos: 1, fotos: 1, respaldos: 1 } };
    return !!idb;
  }

  function tx(almacen, modo, fn) {
    return new Promise((ok, mal) => {
      const t = idb.transaction(almacen, modo);
      const s = t.objectStore(almacen);
      let res;
      const r = fn(s);
      if (r) r.onsuccess = () => { res = r.result; };
      t.oncomplete = () => ok(res);
      t.onerror = () => mal(t.error);
      t.onabort = () => mal(t.error);
    });
  }

  const llave = { pedidos: "id", fotos: "id", ajustes: "clave", respaldos: "id" };

  // =====================================================
  // VALIDAR: toda escritura pasa por aquí (guardar y lote). Si algo no cuadra, se lanza
  // un error y NO se guarda nada. Lo usa también "Importar copia" para revisar cada registro
  // antes de tocar los datos. Es la última barrera: la pantalla ya revisa, pero aquí se
  // revisa otra vez porque los datos pueden venir de una copia o de otra versión.
  // =====================================================
  const MAX_MONTO = 50000000;
  const LARGO = { nombre: 60, nota: 200, detalle: 2000 };
  const ESTADOS = ["pendiente", "pagado", "anulado"];
  const DESTINOS = ["llevar", "mesa", "domicilio"];
  const HISTORIAL = ["creado", "agregado", "pago", "pago-deshecho", "anulado"];
  const RE_ID = /^[a-z0-9][a-z0-9_-]{0,39}$/i;                 // cuenta, cajero, producto
  const RE_ITEM = /^[a-z0-9][a-z0-9_-]{0,39}(@[^<>"'`&]{1,24})?$/i; // producto o "producto@tamaño"
  const RE_JORNADA = /^\d{4}-\d{2}-\d{2}$/;
  const RE_CLAVE = /^[a-z0-9][a-z0-9_:.-]{0,79}$/i;

  class Invalido extends Error { constructor(msg) { super(msg); this.name = "DatoInvalido"; } }
  const mal = (donde, que) => { throw new Invalido(`${donde}: ${que}`); };
  const esObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const entero = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
  const monto = (v, d) => entero(v, 0, MAX_MONTO) || mal(d, "monto no válido (entero de 0 a 50.000.000)");
  const texto = (v, max, d, vacio = false) => (typeof v === "string" && v.length <= max && (vacio || v.trim().length > 0)) || mal(d, `texto no válido (máximo ${max} caracteres)`);
  const hora = (v, d) => entero(v, 0, 8.64e15) || mal(d, "hora no válida");
  const id = (v, d) => (typeof v === "string" && RE_ID.test(v)) || mal(d, "identificador no válido");
  const idNum = (v, d) => entero(v, 1, Number.MAX_SAFE_INTEGER) || mal(d, "id no válido");
  const opcional = (v, fn) => v == null || fn(v);

  function validarPago(g, d) {
    esObj(g) || mal(d, "pago no válido");
    Array.isArray(g.partes) && g.partes.length >= 1 && g.partes.length <= 2 || mal(d, "partes del pago");
    g.partes.forEach((x, i) => { esObj(x) || mal(d, "parte"); id(x.cuenta, `${d}.partes[${i}].cuenta`); monto(x.monto, `${d}.partes[${i}].monto`); });
    id(g.cajero, d + ".cajero"); hora(g.hora, d + ".hora");
    opcional(g.jornada, (v) => RE_JORNADA.test(v) || mal(d, "jornada"));
    opcional(g.fotoId, (v) => idNum(v, d + ".fotoId"));
    opcional(g.conjunto, (v) => (Array.isArray(v) && v.length <= 10 && v.every((n) => entero(n, 1, 99999))) || mal(d, "conjunto"));
  }

  function validarPedido(p) {
    const d = "pedido" + (p && p.numero != null ? " #" + p.numero : "");
    esObj(p) || mal("pedido", "no es un registro");
    opcional(p.id, (v) => idNum(v, d + ".id"));
    opcional(p.demo, (v) => v === true || mal(d, "demo"));
    (typeof p.jornada === "string" && RE_JORNADA.test(p.jornada)) || mal(d, "jornada");
    entero(p.numero, 1, 99999) || mal(d, "número");
    hora(p.creado, d + ".creado");
    esObj(p.destino) && DESTINOS.includes(p.destino.tipo) || mal(d, "destino");
    p.destino.tipo === "mesa" ? entero(p.destino.mesa, 1, 999) || mal(d, "mesa") : opcional(p.destino.mesa, () => mal(d, "mesa"));
    Array.isArray(p.items) && p.items.length >= 1 && p.items.length <= 200 || mal(d, "productos");
    p.items.forEach((i, k) => {
      const di = `${d}.items[${k}]`;
      esObj(i) || mal(di, "no es un producto");
      (typeof i.id === "string" && RE_ITEM.test(i.id)) || mal(di, "id");
      texto(i.nombre, LARGO.nombre, di + ".nombre");
      entero(i.cant, 1, 999) || mal(di, "cantidad");
      monto(i.precio, di + ".precio");
      opcional(i.categoria, (v) => texto(v, LARGO.nombre, di + ".categoria", true));
    });
    monto(p.envio || 0, d + ".envio");
    monto(p.total, d + ".total");
    ESTADOS.includes(p.estado) || mal(d, "estado");
    if (p.estado === "pagado") validarPago(p.pago, d + ".pago"); else opcional(p.pago, () => mal(d, "un pedido sin pagar no lleva pago"));
    if (p.estado === "anulado") {
      esObj(p.anulacion) || mal(d, "anulación");
      texto(p.anulacion.motivo, LARGO.nota, d + ".motivo"); id(p.anulacion.cajero, d + ".anuló"); hora(p.anulacion.hora, d + ".anulación");
    }
    opcional(p.pagosAnteriores, (v) => (Array.isArray(v) && v.length <= 50) || mal(d, "pagos anteriores"));
    (p.pagosAnteriores || []).forEach((g, k) => validarPago(g, `${d}.pagosAnteriores[${k}]`));
    Array.isArray(p.historial) && p.historial.length <= 500 || mal(d, "historial");
    p.historial.forEach((h, k) => {
      const dh = `${d}.historial[${k}]`;
      esObj(h) && HISTORIAL.includes(h.tipo) || mal(dh, "tipo");
      hora(h.hora, dh + ".hora");
      opcional(h.cajero, (v) => id(v, dh + ".cajero"));
      opcional(h.detalle, (v) => texto(v, LARGO.detalle, dh + ".detalle", true));
      opcional(h.junto, (v) => texto(v, LARGO.nota, dh + ".junto", true));
    });
  }

  function validarFoto(f) {
    esObj(f) || mal("foto", "no es un registro");
    opcional(f.id, (v) => idNum(v, "foto.id"));
    idNum(f.pedidoId, "foto.pedidoId");
    hora(f.creado, "foto.creado");
    (f.blob instanceof Blob && /^image\/(jpeg|png|webp)$/.test(f.blob.type) && f.blob.size <= 5 * 1024 * 1024) || mal("foto", "imagen no válida (JPG, PNG o WebP de hasta 5 MB)");
  }

  // Ajustes conocidos: forma exacta. Los demás: clave válida y tamaño limitado.
  const AJUSTE = {
    esquema: (v) => entero(v, 1, 1000),
    demoVersion: (v) => entero(v, 1, 1000),
    primerUso: (v) => entero(v, 0, 8.64e15),
    ultimaExportacion: (v) => v === null || entero(v, 0, 8.64e15),
    ultimoCajero: (v) => v === null || (typeof v === "string" && RE_ID.test(v)),
    vistaCompacta: (v) => typeof v === "boolean",
    diasFotos: (v) => [7, 15, 30].includes(v),
    portadaVista: (v) => typeof v === "boolean",
    cajeros: (v) => Array.isArray(v) && v.length <= 50 && v.every((c) => esObj(c) && RE_ID.test(c.id) && typeof c.nombre === "string" && c.nombre.trim() && c.nombre.length <= LARGO.nombre && typeof c.activo === "boolean"),
    cajerosEstado: (v) => esObj(v) && Object.entries(v).every(([k, x]) => RE_ID.test(k) && typeof x === "boolean"),
    cuentasActivas: (v) => esObj(v) && Object.entries(v).every(([k, x]) => RE_ID.test(k) && typeof x === "boolean"),
    bloqueoPin: (v) => esObj(v) && entero(v.fallos, 0, 100) && entero(v.hasta, 0, 8.64e15) && opcional(v.nivel, (n) => entero(n, 0, 10)),
    pines: (v) => esObj(v) && (v.dueno === null || credencial(v.dueno)) && esObj(v.cajeros || {}) && Object.entries(v.cajeros || {}).every(([k, c]) => RE_ID.test(k) && credencial(c))
  };
  function credencial(c) {
    return esObj(c) && typeof c.sal === "string" && c.sal.length <= 64 && typeof c.hash === "string" && c.hash.length <= 128 && opcional(c.it, (n) => entero(n, 1000, 10000000));
  }
  const esBanco = (v) => esObj(v) && Object.keys(v).length <= 30 && Object.entries(v).every(([k, x]) => RE_ID.test(k) && (x === "" || entero(x, 0, MAX_MONTO)));

  function validarAjuste(a) {
    esObj(a) && typeof a.clave === "string" && RE_CLAVE.test(a.clave) || mal("ajuste", "clave no válida");
    const d = "ajuste " + a.clave;
    if (AJUSTE[a.clave]) return AJUSTE[a.clave](a.valor) || mal(d, "valor no válido");
    if (/^banco(-demo)?:\d{4}-\d{2}-\d{2}$/.test(a.clave)) return esBanco(a.valor) || mal(d, "valores del banco no válidos");
    // Ajuste de otra versión: se acepta si es un valor simple y pequeño.
    let largo = 0;
    try { largo = JSON.stringify(a.valor ?? null).length; } catch (e) { mal(d, "valor no válido"); }
    largo <= 20000 || mal(d, "valor demasiado grande");
  }

  function validarRespaldo(r) {
    esObj(r) || mal("respaldo", "no es un registro");
    opcional(r.id, (v) => idNum(v, "respaldo.id"));
    hora(r.creado, "respaldo.creado");
    texto(r.motivo, LARGO.nota, "respaldo.motivo");
    entero(r.formato, 1, 1000) || mal("respaldo", "formato");
    Array.isArray(r.pedidos) && Array.isArray(r.ajustes) || mal("respaldo", "contenido");
  }

  const VALIDAR = { pedidos: validarPedido, fotos: validarFoto, ajustes: validarAjuste, respaldos: validarRespaldo };
  function validar(almacen, obj) {
    if (!VALIDAR[almacen]) mal(almacen, "almacén desconocido");
    VALIDAR[almacen](obj);
    return true;
  }

  async function guardar(almacen, obj) {
    validar(almacen, obj);
    if (memoria) {
      const k = llave[almacen];
      if (obj[k] == null) obj[k] = memoria.sig[almacen]++;
      memoria[almacen].set(obj[k], structuredClone(obj));
      return obj[k];
    }
    const id = await tx(almacen, "readwrite", (s) => s.put(obj));
    if (obj[llave[almacen]] == null) obj[llave[almacen]] = id;
    return id;
  }

  async function leer(almacen, id) {
    if (memoria) { const v = memoria[almacen].get(id); return v ? structuredClone(v) : undefined; }
    return tx(almacen, "readonly", (s) => s.get(id));
  }

  // Los pedidos NO se borran con esta función: solo fotos, ajustes y respaldos.
  async function borrar(almacen, id) {
    if (almacen === "pedidos") throw new Error("Los pedidos no se borran. Use borrarPedidoDemo.");
    if (memoria) { memoria[almacen].delete(id); return; }
    return tx(almacen, "readwrite", (s) => s.delete(id));
  }

  // Única forma de borrar un pedido: solo si está marcado demo: true (se revisa aquí mismo).
  async function borrarPedidoDemo(id) {
    if (memoria) { const p = memoria.pedidos.get(id); if (p && p.demo === true) memoria.pedidos.delete(id); return; }
    return new Promise((ok, mal) => {
      const t = idb.transaction("pedidos", "readwrite");
      const s = t.objectStore("pedidos");
      const r = s.get(id);
      r.onsuccess = () => { if (r.result && r.result.demo === true) s.delete(id); };
      t.oncomplete = () => ok();
      t.onerror = () => mal(t.error);
    });
  }

  // Varias escrituras en UNA transacción: o se guardan todas o ninguna.
  //  pedidos: se guardan (put) · ajustes: se guardan · borrarAjustes: claves a quitar
  //  vaciarPedidos / vaciarAjustesSalvo: solo para "Importar copia" (después de respaldar).
  async function lote({ pedidos = [], ajustes = [], fotos = null, borrarAjustes = [], vaciarPedidos = false, vaciarAjustesSalvo = null }) {
    pedidos.forEach((p) => validar("pedidos", p));
    ajustes.forEach((a) => validar("ajustes", a));
    if (fotos) fotos.forEach((f) => validar("fotos", f));
    if (memoria) {
      if (fotos) { memoria.fotos.clear(); fotos.forEach((f) => { memoria.fotos.set(f.id, structuredClone(f)); memoria.sig.fotos = Math.max(memoria.sig.fotos, f.id + 1); }); }
      if (vaciarPedidos) memoria.pedidos.clear();
      if (vaciarAjustesSalvo) for (const k of [...memoria.ajustes.keys()]) if (!vaciarAjustesSalvo.includes(k)) memoria.ajustes.delete(k);
      borrarAjustes.forEach((k) => memoria.ajustes.delete(k));
      pedidos.forEach((p) => { if (p.id == null) p.id = memoria.sig.pedidos++; memoria.sig.pedidos = Math.max(memoria.sig.pedidos, p.id + 1); memoria.pedidos.set(p.id, structuredClone(p)); });
      ajustes.forEach((a) => memoria.ajustes.set(a.clave, structuredClone(a)));
      return;
    }
    return new Promise((ok, mal) => {
      const t = idb.transaction(["pedidos", "ajustes", "fotos"], "readwrite");
      const sp = t.objectStore("pedidos"), sa = t.objectStore("ajustes"), sf = t.objectStore("fotos");
      if (vaciarPedidos) sp.clear();
      if (fotos) { sf.clear(); fotos.forEach((f) => sf.put(f)); } // copia con fotos: reemplaza las del celular
      const seguir = () => {
        borrarAjustes.forEach((k) => sa.delete(k));
        pedidos.forEach((p) => sp.put(p));
        ajustes.forEach((a) => sa.put(a));
      };
      if (vaciarAjustesSalvo) {
        const r = sa.getAllKeys();
        r.onsuccess = () => { r.result.filter((k) => !vaciarAjustesSalvo.includes(k)).forEach((k) => sa.delete(k)); seguir(); };
      } else seguir();
      t.oncomplete = () => ok();
      t.onerror = () => mal(t.error);
      t.onabort = () => mal(t.error);
    });
  }

  async function todos(almacen) {
    if (memoria) return [...memoria[almacen].values()].map((v) => structuredClone(v));
    return tx(almacen, "readonly", (s) => s.getAll());
  }

  async function pedidosDeJornada(jornada) {
    if (memoria) return (await todos("pedidos")).filter((p) => p.jornada === jornada);
    return tx("pedidos", "readonly", (s) => s.index("jornada").getAll(jornada));
  }

  async function ajuste(clave, porDefecto) {
    const r = await leer("ajustes", clave);
    return r ? r.valor : porDefecto;
  }
  function fijarAjuste(clave, valor) { return guardar("ajustes", { clave, valor }); }

  return {
    iniciar, guardar, leer, borrar, borrarPedidoDemo, lote, todos, pedidosDeJornada, ajuste, fijarAjuste, validar, MAX_MONTO, LARGO,
    get persistente() { return !!idb; }
  };
})();
