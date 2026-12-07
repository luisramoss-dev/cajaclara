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

  async function guardar(almacen, obj) {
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
  async function lote({ pedidos = [], ajustes = [], borrarAjustes = [], vaciarPedidos = false, vaciarAjustesSalvo = null }) {
    if (memoria) {
      if (vaciarPedidos) memoria.pedidos.clear();
      if (vaciarAjustesSalvo) for (const k of [...memoria.ajustes.keys()]) if (!vaciarAjustesSalvo.includes(k)) memoria.ajustes.delete(k);
      borrarAjustes.forEach((k) => memoria.ajustes.delete(k));
      pedidos.forEach((p) => { if (p.id == null) p.id = memoria.sig.pedidos++; memoria.sig.pedidos = Math.max(memoria.sig.pedidos, p.id + 1); memoria.pedidos.set(p.id, structuredClone(p)); });
      ajustes.forEach((a) => memoria.ajustes.set(a.clave, structuredClone(a)));
      return;
    }
    return new Promise((ok, mal) => {
      const t = idb.transaction(["pedidos", "ajustes"], "readwrite");
      const sp = t.objectStore("pedidos"), sa = t.objectStore("ajustes");
      if (vaciarPedidos) sp.clear();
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
    iniciar, guardar, leer, borrar, borrarPedidoDemo, lote, todos, pedidosDeJornada, ajuste, fijarAjuste,
    get persistente() { return !!idb; }
  };
})();
