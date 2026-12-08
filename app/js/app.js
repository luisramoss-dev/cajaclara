/*
 * CAJACLARA — lógica de la app
 * Pantallas: Nuevo pedido · Pedidos · Cobrar/ver pedido (hoja) · Buscar pago · Cierre · Ajustes
 * Todo lo que es del restaurante sale de js/config.js.
 * Nada se borra: anular y deshacer quedan en el historial de cada pedido.
 */
{
  const C = window.CONFIG;
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const DIA = 86400000;
  const ENVIO = Number(C.envioDomicilio) || 0;
  const FORMATO = MIGRAR.FORMATO; // versión de los datos guardados (ver js/migraciones.js)
  // Doble seguro: el modo demo solo existe en el sitio "demo". Si a un restaurante le quedara
  // datosDemo: true por error, la app igual funciona como uso real (nunca marca pedidos como demo).
  const MODO_DEMO = C.datosDemo === true && C.sitio === "demo";
  if (C.datosDemo === true && !MODO_DEMO) console.warn("datosDemo: true se ignora: solo funciona en el sitio demo.");
  const ID = "cajaclara-" + (C.sitio || "sitio"); // nombres propios de este sitio (candados, sesión)
  const MAX_FALLOS_PIN = 5;
  // Cada vez que se llega a 5 fallos el teclado espera más: 30 s, luego 2 min, luego 10 min.
  const ESPERAS_PIN = [30000, 120000, 600000];
  const RESPALDOS_GUARDADOS = 5;
  const DIAS_RESPALDO = 7;          // las copias automáticas internas se borran a los 7 días
  const MIN = 60000;
  const INACTIVO_CAJA = 15 * MIN;   // sin tocar nada: la caja se bloquea
  const INACTIVO_DUENO = 5 * MIN;   // Ajustes y Cierre piden el PIN del dueño otra vez
  const FONDO_MAX = 5 * MIN;        // en segundo plano más de esto: la caja se bloquea
  const MAX_COPIA = 20 * 1024 * 1024;
  const ITER_COPIA = 600000;        // PBKDF2 para la clave de las copias
  const VISTAS_DUENO = ["ajustes", "cierre"];
  // Ajustes que nunca salen del celular ni se reemplazan al importar.
  // vistaCompacta y portadaVista: preferencias de cada celular.
  const AJUSTES_LOCALES = ["pines", "bloqueoPin", "vistaCompacta", "portadaVista"];

  // ---------- Formatos (Colombia) ----------
  const fmt = (n) => (n < 0 ? "-$" : "$") + String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const soloDigitos = (s) => String(s).replace(/\D/g, "").slice(0, 9);
  const hora = (ms) => new Date(ms).toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit" });
  const fecha = (ms) => new Date(ms).toLocaleDateString("es-CO", { day: "numeric", month: "long" });
  const numero = (n) => "#" + String(n).padStart(3, "0");
  const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;

  // ---------- Jornada (la noche cruza la medianoche) ----------
  const corte = (C.corteJornadaHora ?? 6) * 3600000;
  const claveFecha = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const jornadaDe = (ms) => claveFecha(new Date(ms - corte));
  const jornadaActual = () => jornadaDe(Date.now());
  const fechaDeClave = (clave) => { const [y, m, d] = clave.split("-").map(Number); return new Date(y, m - 1, d); };
  const etiquetaJornada = (clave) => "Noche del " + fechaDeClave(clave).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" });
  const jornadaCorta = (clave) => fechaDeClave(clave).toLocaleDateString("es-CO", { weekday: "short", day: "numeric", month: "short" });

  // ---------- Menú ----------
  // Cada cosa que se puede pedir es una "variante": un producto sin tamaños, o un producto en un
  // tamaño. Su clave es el id del producto o "id@tamaño" (ej. "p-hawaiana@M"). Esa clave es el id
  // que queda en el pedido, con el nombre completo ("Pizza hawaiana M") y su precio, como siempre.
  const sinTildes = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const ICONOS_POR_NOMBRE = [
    [/hamburg|burger/, "hamburguesa"], [/pizza/, "pizza"], [/perro|hot ?dog/, "perro"], [/salchi|papa/, "salchipapa"],
    [/desgran|mazorca/, "desgranado"], [/picada|asado|carne/, "picada"], [/jugo|limonada|batido|malteada/, "jugo"],
    [/gaseosa|bebida|refresco|agua/, "gaseosa"]
  ];
  const iconoDeCategoria = (cat) => cat.icono || (ICONOS_POR_NOMBRE.find(([re]) => re.test(sinTildes(cat.categoria))) || [, "plato"])[1];
  const productos = new Map();   // id → producto (con su categoría y sus variantes)
  const variantes = new Map();   // clave → { clave, prod, tamano, etiqueta, precio, categoria }
  C.menu.forEach((cat, ci) => cat.productos.forEach((p) => {
    const n = p.nombre;
    const etiqueta = cat.corto ? `${cat.corto} ${n.charAt(0).toLowerCase()}${n.slice(1)}` : n;
    const prod = { ...p, ci, categoria: cat.categoria, etiqueta, icono: p.icono || iconoDeCategoria(cat), variantes: [] };
    const tamanos = Array.isArray(p.tamanos) && p.tamanos.length ? p.tamanos : null;
    (tamanos || [null]).forEach((t) => {
      const v = t
        ? { clave: `${p.id}@${t.nombre}`, prod, tamano: t.nombre, etiqueta: `${etiqueta} ${t.nombre}`, precio: Number(t.precio) || 0 }
        : { clave: p.id, prod, tamano: null, etiqueta, precio: Number(p.precio) || 0 };
      v.categoria = cat.categoria;
      variantes.set(v.clave, v);
      prod.variantes.push(v);
    });
    prod.buscar = sinTildes([etiqueta, n, cat.categoria, ...(tamanos || []).map((t) => t.nombre)].join(" "));
    productos.set(p.id, prod);
  }));
  const productoPorId = (clave) => { const v = variantes.get(clave); return { nombre: v.etiqueta, categoria: v.categoria, precio: v.precio }; };

  // Dibujos de las fichas (trazo, toman el color del texto). Uno por tipo de producto.
  const DIBUJOS = {
    hamburguesa: '<path d="M7 19c0-6.5 5.8-10 13-10s13 3.5 13 10z"/><path d="M5.5 24h29"/><path d="M6.5 28.5c2.2-1.6 4.3-1.6 6.5 0s4.3 1.6 6.5 0 4.3-1.6 6.5 0 4.3 1.6 6.5 0"/><path d="M8 32.5h24a2.5 2.5 0 0 1 0 5H8a2.5 2.5 0 0 1 0-5z"/><path d="M15 14h.01M20 12.5h.01M25 14h.01"/>',
    pizza: '<path d="M20 36 5.5 9.5c9-4.6 20-4.6 29 0z"/><path d="M8.6 15.4c7-3.3 15.8-3.3 22.8 0"/><circle cx="16.5" cy="20" r="2.1"/><circle cx="23.6" cy="23.5" r="2.1"/><circle cx="19" cy="28.8" r="1.7"/>',
    perro: '<path d="M6 21.5c-2 0-3-2.2-1.6-3.6 1-1 2.5-1.2 3.8-.8l25 7.4c1.6.5 2.4 2.3 1.4 3.7-.6.9-1.8 1.3-2.9 1z"/><path d="M4.5 22.5c-.6 3 1.4 5.6 4.5 6.3l22 5c2.7.6 5.2-1.1 5.6-3.6"/><path d="M9 20.5c2.4.4 3.6 2.4 6 2.4s3.6-1.2 6-.6 3.4 2.2 6 2.4 3.6-.4 5-.2"/>',
    salchipapa: '<path d="M9 17h22l-3.5 20h-15z"/><path d="M12 17 10 6M16 17l-.5-12M20.5 17l1.5-12M25 17l3-10"/><path d="M13.5 24c3-1.8 6-1.8 9 0s5 1.6 6.5.6"/><circle cx="15.5" cy="30" r="1.6"/><circle cx="22.5" cy="30.5" r="1.6"/>',
    desgranado: '<path d="M8 17h24l-3 20H11z"/><path d="M6 17h28"/><path d="M14 17c0-5.5 2.7-9 6-9s6 3.5 6 9"/><path d="M17 12.5h6M16.5 15h7"/><path d="M14.5 23h.01M20 23h.01M25.5 23h.01M17 28.5h.01M23 28.5h.01M20 33h.01"/>',
    picada: '<path d="M4 25h32"/><path d="M6 25c0 6.5 6.3 10.5 14 10.5S34 31.5 34 25"/><path d="M8 21.5l8-9 3.2 2.8M24.5 12.5l7 8.5"/><circle cx="12.5" cy="20.5" r="2.4"/><circle cx="27" cy="19.5" r="2.4"/><path d="M18 22.5c1.4-1.8 3.4-1.8 4.8 0"/>',
    jugo: '<path d="M11 13h18l-2.4 24H13.4z"/><path d="M12 21h16"/><path d="M23 13 27 3.5"/><circle cx="29.5" cy="11" r="4.2"/><path d="M29.5 6.8v8.4M25.3 11h8.4"/>',
    gaseosa: '<path d="M16 4h8v4.5c0 1.5 3.5 3 3.5 7.5V35a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2V16c0-4.5 3.5-6 3.5-7.5z"/><path d="M12.5 20h15M12.5 29h15"/><path d="M16 4h8"/>',
    plato: '<circle cx="20" cy="22" r="13"/><circle cx="20" cy="22" r="7.5"/><path d="M4 8v8M6.5 8v8M5.2 16v17M35 8c-2 2.5-2.5 6-1 9v16"/>'
  };
  const dibujo = (k) => `<svg class="dibujo" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${DIBUJOS[k] || DIBUJOS.plato}</svg>`;
  const imagenProd = (p) => p.foto
    ? `<span class="img con-foto"><img src="${esc(p.foto)}" alt="" loading="lazy" decoding="async"></span>`
    : `<span class="img">${dibujo(p.icono)}</span>`;

  // ---------- Estado ----------
  const S = {
    vista: "nuevo",
    carrito: new Map(),
    destino: "llevar",
    mesa: null,
    lineasAbiertas: false,
    agregarA: null,        // id del pedido al que se le agregan productos
    todos: [],             // todos los pedidos guardados
    jornada: jornadaActual(),
    cierreJornada: null,   // noche que se ve en Cierre (null = esta noche)
    cierreGrupo: null,     // "real" | "demo": el cierre nunca mezcla pedidos de ejemplo con reales
    cajeros: [],
    pines: { dueno: null, cajeros: {} }, // PIN cifrados (hash con sal) guardados en el celular
    respaldos: [],
    cuentas: [],
    ultimoCajero: null,
    bancoPor: {},          // { jornada: { cuenta: monto } }
    pago: null,            // selección en la hoja de cobro
    accion: null,          // selección en anular / deshacer
    busqueda: "",          // texto del buscador de productos
    vistaCompacta: false,  // lista de una línea por producto (se guarda en este celular)
    diasFotos: 30,         // días que se guardan las fotos de comprobantes (Ajustes)
    ocupado: false,        // evita doble toque en "Guardar"
    persistente: false,
    ultimaExportacion: null,
    primerUso: null,
    urls: []
  };

  const cuenta = (id) => S.cuentas.find((m) => m.id === id) || { id, nombre: MIGRAR.NOMBRES_V1[id] || id, tipo: "otro" };
  const cajero = (id) => S.cajeros.find((c) => c.id === id) || (C.cajeros || []).find((c) => c.id === id) || { id, nombre: id === "caja" ? "Caja" : id || "—" };
  const destinoTxt = (d) => d.tipo === "mesa" ? `Mesa ${d.mesa}` : d.tipo === "domicilio" ? "Domicilio" : "Para llevar";
  const itemsTxt = (items) => items.map((i) => `${i.cant} ${i.nombre}`).join(" · ");
  const suma = (arr) => arr.reduce((s, p) => s + p.total, 0);
  const partesTxt = (pago) => pago.partes.length > 1
    ? pago.partes.map((x) => `${cuenta(x.cuenta).nombre} ${fmt(x.monto)}`).join(" + ")
    : cuenta(pago.partes[0].cuenta).nombre;

  const deJornada = (j) => S.todos.filter((p) => p.jornada === j);
  const pendientesTodos = () => S.todos.filter((p) => p.estado === "pendiente");
  const pendAnteriores = () => pendientesTodos().filter((p) => p.jornada < S.jornada).sort((a, b) => a.creado - b.creado);
  const pagosDe = (j) => S.todos.filter((p) => p.estado === "pagado" && p.pago.jornada === j);
  const porId = (id) => S.todos.find((p) => p.id === id);

  // ---------- Utilidades de interfaz ----------
  // Aviso abajo. acciones: { texto, fn } o una lista. Con "Deshacer" dura 5 segundos.
  let tToast;
  function toast(msg, acciones) {
    const t = $("#toast");
    const lista = acciones ? [].concat(acciones) : [];
    t.textContent = "";
    const span = document.createElement("span"); span.textContent = msg; t.append(span);
    lista.forEach((a) => {
      const b = document.createElement("button"); b.type = "button"; b.textContent = a.texto;
      b.onclick = () => { ocultarToast(); a.fn(); };
      t.append(b);
    });
    t.hidden = false;
    t.classList.remove("sale"); void t.offsetWidth; t.classList.add("entra");
    clearTimeout(tToast);
    tToast = setTimeout(ocultarToast, lista.length ? 5000 : 3000);
  }
  // Montos de 10 o más caracteres ($9.999.999): letra más chica para que nunca se partan.
  const largo = (txt) => String(txt).length >= 10 ? " data-largo" : "";
  function ocultarToast() { clearTimeout(tToast); $("#toast").hidden = true; }

  function preguntar({ titulo, texto, si, no }) {
    return new Promise((ok) => {
      $("#modal-titulo").textContent = titulo;
      $("#modal-texto").textContent = texto;
      $("#modal-si").textContent = si;
      $("#modal-no").textContent = no;
      $("#modal").hidden = false;
      $("#modal-no").focus();
      const fin = (v) => { $("#modal").hidden = true; ok(v); };
      $("#modal-si").onclick = () => fin(true);
      $("#modal-no").onclick = () => fin(false);
    });
  }

  // =====================================================
  // PIN: cifrado, bloqueo por intentos y teclado
  // =====================================================
  // Hash con sal: PBKDF2-SHA256 (crypto.subtle). En el celular solo queda { sal, hash }, nunca el PIN.
  const ITERACIONES = 150000;
  // Base64 por pedazos: sirve también para copias grandes (con fotos).
  const aB64 = (u8) => { let t = ""; for (let i = 0; i < u8.length; i += 0x8000) t += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(t); };
  const deB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const hayCifrado = () => !!(window.crypto && crypto.subtle);
  async function hashPin(pin, sal, it) {
    const clave = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: deB64(sal), iterations: it }, clave, 256);
    return aB64(new Uint8Array(bits));
  }
  async function crearCredencial(pin) {
    const sal = aB64(crypto.getRandomValues(new Uint8Array(16)));
    return { alg: "PBKDF2-SHA256", it: ITERACIONES, sal, hash: await hashPin(pin, sal, ITERACIONES) };
  }
  async function pinCoincide(pin, cred) {
    if (!cred || !hayCifrado()) return false;
    const h = await hashPin(pin, cred.sal, cred.it || ITERACIONES);
    let dif = h.length ^ cred.hash.length; // comparación sin atajos
    for (let i = 0; i < h.length; i++) dif |= h.charCodeAt(i) ^ cred.hash.charCodeAt(i % cred.hash.length);
    return dif === 0;
  }
  const guardarPines = () => DB.fijarAjuste("pines", S.pines);

  // Bloqueo: 5 intentos fallidos = teclado bloqueado 30 s; los siguientes 5, 2 min; después, 10 min.
  // Vale para TODOS los PIN (cajeros y dueño) y se guarda en la base: sigue aunque recarguen.
  // Un PIN correcto vuelve a empezar la cuenta.
  const leerBloqueo = () => DB.ajuste("bloqueoPin", { fallos: 0, hasta: 0, nivel: 0 });
  const esperaTxt = (ms) => ms >= MIN ? plural(Math.round(ms / MIN), "minuto", "minutos") : `${Math.round(ms / 1000)} segundos`;
  const vibrar = () => { try { if (navigator.vibrate) navigator.vibrate(15); } catch (e) { /* sin vibración */ } };
  const fijarBloqueo = (b) => DB.fijarAjuste("bloqueoPin", b);

  /*
   * Teclado de 4 dígitos. alCompletar(pin) decide qué pasa al llegar a 4:
   *   { fin: valor }            cierra y devuelve valor
   *   { error: "texto", fallo } vuelve a pedir (fallo: true cuenta para el bloqueo)
   *   { titulo, sub }           pide otro PIN (por ejemplo "Repite el PIN")
   * Devuelve false si cancelan.
   */
  function teclado({ titulo, sub, alCompletar, contarFallos }) {
    return new Promise((ok) => {
      let v = "", ocupado = false, reloj = null, bloqueadoHasta = 0;
      const caja = $("#pin");
      const puntos = [...document.querySelectorAll("#pin-puntos i")];
      const digitos = [...document.querySelectorAll("#teclado [data-tecla]")].filter((b) => /^\d$/.test(b.dataset.tecla) || b.dataset.tecla === "borrar");
      const ponerTitulo = (t, s) => { $("#pin-titulo").textContent = t; $("#pin-sub").textContent = s || ""; };
      ponerTitulo(titulo, sub);
      $("#pin-error").textContent = "";
      const pintar = () => puntos.forEach((d, i) => d.classList.toggle("lleno", i < v.length));
      const sacudir = () => { const p = $("#pin-puntos"); p.classList.remove("mal"); void p.offsetWidth; p.classList.add("mal"); };
      const fin = (r) => {
        clearInterval(reloj);
        digitos.forEach((b) => { b.disabled = false; });
        caja.hidden = true; $("#teclado").onclick = null;
        document.removeEventListener("keydown", teclaFisica, true);
        ok(r);
      };
      const mostrarBloqueo = () => {
        const falta = Math.ceil((bloqueadoHasta - Date.now()) / 1000);
        if (falta <= 0) {
          clearInterval(reloj); reloj = null; bloqueadoHasta = 0;
          digitos.forEach((b) => { b.disabled = false; });
          $("#pin-error").textContent = "Ya puedes intentar otra vez.";
          return;
        }
        digitos.forEach((b) => { b.disabled = true; });
        $("#pin-error").textContent = `Demasiados intentos fallidos. Espera ${Math.floor(falta / 60)}:${String(falta % 60).padStart(2, "0")} para volver a intentar.`;
      };
      const bloquear = (hasta) => { bloqueadoHasta = hasta; v = ""; pintar(); mostrarBloqueo(); clearInterval(reloj); reloj = setInterval(mostrarBloqueo, 500); };

      const pulsar = async (k) => {
        if (k === "cancelar") return fin(false);
        if (ocupado || bloqueadoHasta > Date.now()) return;
        if (k === "borrar") { v = v.slice(0, -1); return pintar(); }
        if (v.length >= 4) return;
        v += k; pintar();
        if (v.length < 4) return;
        ocupado = true;
        try {
          const r = await alCompletar(v);
          if ("fin" in r) {
            if (contarFallos) { const b = await leerBloqueo(); if (b.fallos || b.nivel) await fijarBloqueo({ fallos: 0, hasta: 0, nivel: 0 }); }
            return setTimeout(() => fin(r.fin), 120);
          }
          if (r.titulo) ponerTitulo(r.titulo, r.sub);
          $("#pin-error").textContent = r.error || "";
          if (r.error) sacudir();
          if (r.fallo) vibrar();
          if (r.fallo && contarFallos) {
            const b = await leerBloqueo();
            const fallos = (b.fallos || 0) + 1;
            const nivel = Math.min(b.nivel || 0, ESPERAS_PIN.length - 1);
            if (fallos >= MAX_FALLOS_PIN) { const hasta = Date.now() + ESPERAS_PIN[nivel]; await fijarBloqueo({ fallos: 0, hasta, nivel: nivel + 1 }); bloquear(hasta); }
            else { await fijarBloqueo({ fallos, hasta: 0, nivel: b.nivel || 0 }); $("#pin-error").textContent = `PIN incorrecto. Te ${MAX_FALLOS_PIN - fallos === 1 ? "queda 1 intento" : `quedan ${MAX_FALLOS_PIN - fallos} intentos`} antes de que el teclado espere ${esperaTxt(ESPERAS_PIN[nivel])}.`; }
          }
          await new Promise((res) => setTimeout(res, 250));
          v = ""; pintar();
        } finally { ocupado = false; }
      };
      const teclaFisica = (e) => {
        const k = /^\d$/.test(e.key) ? e.key : e.key === "Backspace" ? "borrar" : e.key === "Escape" ? "cancelar" : null;
        if (!k) return;
        e.preventDefault(); e.stopPropagation(); pulsar(k);
      };
      $("#teclado").onclick = (e) => { const b = e.target.closest("[data-tecla]"); if (b && !b.disabled) pulsar(b.dataset.tecla); };
      document.addEventListener("keydown", teclaFisica, true);
      pintar();
      caja.hidden = false;
      if (contarFallos) { ocupado = true; leerBloqueo().then((b) => { if (b.hasta > Date.now()) bloquear(b.hasta); ocupado = false; }); }
    });
  }

  // Pide un PIN y lo compara. verificar(pin) → true/false (puede ser asíncrona).
  const pedirPin = ({ titulo, sub, verificar }) => teclado({
    titulo, sub, contarFallos: true,
    alCompletar: async (v) => (await verificar(v)) ? { fin: true } : { error: "PIN incorrecto.", fallo: true }
  });

  // Crea un PIN nuevo: se escribe dos veces. Devuelve la credencial cifrada o false.
  function crearPin({ titulo, sub }) {
    if (!hayCifrado()) { toast("Este navegador no permite cifrar el PIN. Abre la app con https."); return Promise.resolve(false); }
    let primero = null;
    return teclado({
      titulo, sub: sub || "Escribe 4 dígitos.",
      alCompletar: async (v) => {
        if (!primero) { primero = v; return { titulo, sub: "Repite el PIN para confirmarlo." }; }
        if (v !== primero) { primero = null; return { titulo, sub: sub || "Escribe 4 dígitos.", error: "Los dos PIN no coinciden. Escríbelo otra vez." }; }
        return { fin: await crearCredencial(v) };
      }
    });
  }

  // En modo demo, el dueño y los cajeros de config.js usan los PIN de prueba de config.js.
  const esCajeroDeConfig = (id) => MODO_DEMO && (C.cajeros || []).some((c) => c.id === id);
  const tienePin = (id) => esCajeroDeConfig(id) || !!S.pines.cajeros[id];
  function pinCajero(id, accion) {
    const c = cajero(id);
    if (esCajeroDeConfig(id)) {
      const pin = String((C.cajeros.find((x) => x.id === id) || {}).pin);
      return pedirPin({ titulo: `PIN de ${c.nombre}`, sub: `${accion}. En el demo es ${pin}.`, verificar: (v) => v === pin });
    }
    const cred = S.pines.cajeros[id];
    if (!cred) { toast(`${c.nombre} no tiene PIN en este celular. El dueño lo crea en Ajustes.`); return Promise.resolve(false); }
    return pedirPin({ titulo: `PIN de ${c.nombre}`, sub: accion, verificar: (v) => pinCoincide(v, cred) });
  }
  function pinDueno(accion) {
    if (MODO_DEMO) return pedirPin({ titulo: "PIN del dueño", sub: `${accion}. En el demo es ${C.pinDueno}.`, verificar: (v) => v === String(C.pinDueno) });
    return pedirPin({ titulo: "PIN del dueño", sub: accion, verificar: (v) => pinCoincide(v, S.pines.dueno) });
  }

  // =====================================================
  // Sesiones que vencen (10.7)
  //  - Caja: 15 min sin tocar nada, o más de 5 min en segundo plano → se bloquea y pide
  //    el PIN de un cajero o del dueño.
  //  - Dueño (Ajustes y Cierre): 5 min sin uso o al ir a otra pantalla → pide su PIN otra vez.
  // =====================================================
  const SESION = { duenoHasta: 0, ultimoToque: Date.now(), ocultoDesde: 0, bloqueada: false, venciendo: false };
  const duenoVigente = () => SESION.duenoHasta > Date.now();
  function tocar() {
    SESION.ultimoToque = Date.now();
    if (VISTAS_DUENO.includes(S.vista) && duenoVigente()) SESION.duenoHasta = Date.now() + INACTIVO_DUENO;
  }
  function bloquearCaja(motivo) {
    if (SESION.bloqueada || S.vista === "inicio" || faltaConfigInicial()) return;
    SESION.bloqueada = true;
    SESION.duenoHasta = 0;
    if (!$("#hoja").hidden) cerrarHoja();
    $("#bloqueo-sub").textContent = motivo;
    const quien = S.cajeros.filter((c) => c.activo && tienePin(c.id));
    $("#bloqueo-quien").innerHTML = quien.map((c) => `<button type="button" class="opcion-btn" data-desbloquear="${esc(c.id)}">${esc(c.nombre)}</button>`).join("")
      + `<button type="button" class="opcion-btn" data-desbloquear="-dueno">Dueño</button>`;
    $("#bloqueo").hidden = false;
    document.body.classList.add("bloqueada");
  }
  async function desbloquear(id) {
    const ok = id === "-dueno" ? await pinDueno("Para abrir la caja") : await pinCajero(id, "Para abrir la caja");
    if (!ok) return;
    SESION.bloqueada = false;
    SESION.ultimoToque = Date.now();
    $("#bloqueo").hidden = true;
    document.body.classList.remove("bloqueada");
    if (VISTAS_DUENO.includes(S.vista)) {
      if (id === "-dueno") SESION.duenoHasta = Date.now() + INACTIVO_DUENO; else irA("nuevo");
    }
  }
  async function vencerDueno() {
    if (SESION.venciendo) return;
    SESION.venciendo = true;
    try {
      if (!$("#hoja").hidden) cerrarHoja();
      const ok = await pinDueno("Pasaron 5 minutos sin uso. Escribe el PIN para seguir aquí.");
      if (ok) SESION.duenoHasta = Date.now() + INACTIVO_DUENO; else irA("nuevo");
    } finally { SESION.venciendo = false; }
  }
  function revisarSesion() {
    if (SESION.bloqueada || !$("#pin").hidden) return;
    if (Date.now() - SESION.ultimoToque > INACTIVO_CAJA) return bloquearCaja("Pasaron 15 minutos sin usarla. Toca tu nombre y escribe tu PIN.");
    if (VISTAS_DUENO.includes(S.vista) && !duenoVigente()) vencerDueno();
  }

  function medir() {
    const r = document.documentElement.style;
    r.setProperty("--alto-top", $(".top").offsetHeight + "px");
    r.setProperty("--alto-carrito", S.vista === "nuevo" ? $("#carrito").offsetHeight + "px" : "0px");
  }

  // ---------- Marca desde la configuración ----------
  // Sirve cualquier color de marca:
  //  --marca        el color tal cual (botones principales, letrero del nombre).
  //  --marca-tinta  negro o blanco, el que más contraste tenga encima del color.
  //  --marca-viva   el color aclarado lo necesario para leerse sobre el fondo oscuro (líneas, textos).
  const FONDO = "#1e1613";
  const rgb = (hex) => { let h = String(hex).trim().replace("#", ""); if (h.length === 3) h = h.replace(/./g, "$&$&"); const n = parseInt(h, 16); return Number.isNaN(n) || h.length !== 6 ? null : [n >> 16, (n >> 8) & 255, n & 255]; };
  const luminancia = ([r, g, b]) => [r, g, b].map((c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  const contraste = (a, b) => { const [x, y] = [luminancia(a), luminancia(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const aHex = (c) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
  function aplicarMarca() {
    const r = document.documentElement.style;
    const marca = rgb((C.colores || {}).principal || "#ef5b25") || rgb("#ef5b25");
    const negro = [0, 0, 0], blanco = [255, 255, 255];
    r.setProperty("--marca", aHex(marca));
    r.setProperty("--marca-tinta", contraste(marca, negro) >= contraste(marca, blanco) ? "#000000" : "#ffffff");
    let viva = marca;
    for (let k = 0.1; contraste(viva, rgb(FONDO)) < 4.5 && k <= 1; k += 0.1) viva = marca.map((c) => c + (255 - c) * k);
    r.setProperty("--marca-viva", aHex(viva));
    document.querySelector('meta[name="theme-color"]').content = FONDO;
    const R0 = C.restaurante;
    $("#nombre-rest").textContent = R0.nombre;
    document.title = `Caja · ${R0.nombre}`;
    $("#logo").innerHTML = R0.logo ? `<img src="${esc(R0.logo)}" alt="">` : esc(R0.iniciales || R0.nombre.slice(0, 2));
  }

  // ---------- Navegación ----------
  // Uso real (datosDemo: false): sin PIN del dueño o sin un cajero con PIN, primero va la configuración inicial.
  const faltaConfigInicial = () => !MODO_DEMO && (!S.pines.dueno || !S.cajeros.some((c) => c.activo && tienePin(c.id)));

  async function irA(vista) {
    if (faltaConfigInicial()) vista = "inicio";
    document.body.classList.toggle("en-inicio", vista === "inicio");
    // Ajustes y Cierre son del dueño: piden su PIN. La sesión vence a los 5 min sin uso
    // o al ir a otra pantalla (pasar de Ajustes a Cierre no la cierra).
    if (VISTAS_DUENO.includes(vista) && !duenoVigente()) {
      if (!await pinDueno(vista === "cierre" ? "Para ver el cierre de caja" : "Para entrar a Ajustes")) return;
      SESION.duenoHasta = Date.now() + INACTIVO_DUENO;
    }
    if (!VISTAS_DUENO.includes(vista)) SESION.duenoHasta = 0;
    S.vista = vista;
    document.querySelectorAll(".vista").forEach((v) => { v.hidden = v.id !== "v-" + vista; });
    document.querySelectorAll(".tabs button").forEach((b) => {
      if (b.dataset.vista === vista) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    $("#carrito").hidden = vista !== "nuevo";
    document.body.classList.toggle("con-carrito", vista === "nuevo");
    render();
    window.scrollTo(0, 0);
    if (vista === "buscar") setTimeout(() => $("#monto").focus(), 50);
  }

  function render() {
    $("#jornada").textContent = "Noche del " + jornadaCorta(S.jornada);
    $("#franja-demo").hidden = !MODO_DEMO;
    const np = pendientesTodos().length;
    const b = $("#badge-pend");
    b.hidden = !np; b.textContent = np;
    renderAvisoCopia();
    if (S.vista === "nuevo") { renderMenu(); renderCarrito(); }
    if (S.vista === "pedidos") renderPedidos();
    if (S.vista === "buscar") renderBuscar();
    if (S.vista === "cierre") renderCierre();
    if (S.vista === "ajustes") renderAjustes();
    if (S.vista === "inicio") renderInicio();
    medir();
  }

  // Punto 9: aviso si pasan N días sin exportar una copia.
  // 13.2: pasados 7 días sin guardar una copia fuera del celular, aviso arriba que NO se puede
  // cerrar del todo: "Luego" solo lo encoge a una línea hasta la próxima vez que se abra la app.
  let avisoEncogido = false;
  function renderAvisoCopia() {
    const ref = S.ultimaExportacion || S.primerUso;
    const dias = ref ? Math.floor((Date.now() - ref) / DIA) : 0;
    const el = $("#aviso-copia");
    el.hidden = !(ref && dias >= (C.diasAvisoCopia ?? 7)) || S.vista === "inicio";
    if (el.hidden) return;
    el.classList.toggle("corto", avisoEncogido);
    $("#aviso-copia-txt").textContent = S.ultimaExportacion
      ? `Hace ${plural(dias, "día", "días")} no guardas una copia`
      : `Llevas ${plural(dias, "día", "días")} sin guardar una copia`;
    $("#aviso-copia-sub").textContent = "Si se pierde o se daña el celular, sin copia se pierden los pedidos y los cierres.";
  }

  // =====================================================
  // 1. NUEVO PEDIDO (y agregar productos a un pendiente)
  // =====================================================
  function fichaProducto(p) {
    const compacta = S.vistaCompacta;
    if (p.variantes.length === 1 && !p.variantes[0].tamano) {
      const v = p.variantes[0];
      return `<button type="button" class="prod" data-prod="${esc(v.clave)}" data-p="${esc(p.id)}">
        ${compacta ? "" : imagenProd(p)}<span class="n">${esc(p.nombre)}</span><span class="precio">${fmt(v.precio)}</span></button>`;
    }
    return `<div class="prod con-tamanos" data-p="${esc(p.id)}" role="group" aria-label="${esc(p.etiqueta)}">
      <div class="cab-prod">${compacta ? "" : imagenProd(p)}<span class="n">${esc(p.nombre)}</span></div>
      <div class="tams">${p.variantes.map((v) => `<button type="button" class="tam" data-prod="${esc(v.clave)}">
        <b>${esc(v.tamano)}</b><span class="precio">${fmt(v.precio)}</span></button>`).join("")}</div></div>`;
  }

  // "Lo más pedido hoy": se cuenta con los pedidos de esta noche (sin anulados). Nada nuevo se guarda.
  function masPedido() {
    const veces = new Map();
    deJornada(S.jornada).filter((p) => p.estado !== "anulado").forEach((p) => p.items.forEach((i) => {
      if (variantes.has(i.id)) veces.set(i.id, (veces.get(i.id) || 0) + i.cant);
    }));
    const top = [...veces].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k]) => k);
    if (top.length) return { titulo: "Lo más pedido hoy", claves: top };
    return { titulo: "Destacados", claves: (C.destacados || []).filter((k) => variantes.has(k)).slice(0, 6) };
  }

  function renderMenu() {
    const modo = S.vistaCompacta ? "compacta" : "normal";
    const menu = $("#menu");
    if (menu.dataset.modo !== modo) {
      $("#cats").innerHTML = C.menu.map((c, i) => `<button type="button" data-cat="${i}">${esc(c.categoria)}</button>`).join("");
      menu.classList.toggle("compacta", S.vistaCompacta);
      menu.innerHTML = C.menu.map((c, i) => `<section class="cat" data-ci="${i}" aria-labelledby="cat-${i}">
        <h2 class="cat-titulo" id="cat-${i}">${esc(c.categoria)}</h2>
        <div class="prods">${c.productos.map((p) => fichaProducto(productos.get(p.id))).join("")}</div></section>`).join("");
      menu.dataset.modo = modo;
    }
    if ($("#buscar-prod").value !== S.busqueda) $("#buscar-prod").value = S.busqueda;
    aplicarBusqueda();
    const mp = masPedido();
    const zonaMp = $("#mas-pedido");
    const firma = mp.titulo + mp.claves.join("|");
    if (zonaMp.dataset.firma !== firma) {
      zonaMp.dataset.firma = firma;
      zonaMp.hidden = !mp.claves.length;
      zonaMp.innerHTML = `<div class="fila-mp" role="group" aria-label="${mp.titulo}"><p class="etq-mp">${mp.titulo}</p>${mp.claves.map((k) => { const v = variantes.get(k);
        return `<button type="button" class="mp" data-prod="${esc(k)}">${dibujo(v.prod.icono)}<span class="n">${esc(v.etiqueta)}</span><span class="precio">${fmt(v.precio)}</span></button>`; }).join("")}</div>`;
    }
    document.querySelectorAll("#v-nuevo [data-prod]").forEach((el) => {
      const n = S.carrito.get(el.dataset.prod) || 0;
      el.classList.toggle("sel", n > 0);
      let badge = el.querySelector(".cant");
      if (n && !badge) { badge = document.createElement("span"); badge.className = "cant"; el.append(badge); }
      if (!n && badge) badge.remove();
      if (badge && badge.textContent !== String(n)) { badge.textContent = n; badge.style.animation = "none"; void badge.offsetWidth; badge.style.animation = ""; }
      const v = variantes.get(el.dataset.prod);
      el.setAttribute("aria-label", `${v.etiqueta}, ${fmt(v.precio)}${n ? `, ${n} en el pedido` : ""}`);
    });
    document.querySelectorAll("#menu .con-tamanos").forEach((el) => el.classList.toggle("sel", !!el.querySelector(".tam.sel")));
    espiarCategoria();
  }

  // Buscador: filtra mientras se escribe, sin importar tildes ni mayúsculas ("haw" → Hawaiana).
  function aplicarBusqueda() {
    const q = sinTildes(S.busqueda.trim());
    const palabras = q.split(/\s+/).filter(Boolean);
    let hay = 0;
    document.querySelectorAll("#menu .cat").forEach((sec) => {
      let visibles = 0;
      sec.querySelectorAll(".prod").forEach((el) => {
        const ok = !palabras.length || palabras.every((w) => productos.get(el.dataset.p).buscar.includes(w));
        el.hidden = !ok; if (ok) visibles++;
      });
      sec.hidden = !visibles; hay += visibles;
    });
    const buscando = !!palabras.length;
    $("#barra-menu").classList.toggle("con-texto", buscando);
    $("#mas-pedido").classList.toggle("oculto", buscando);
    $("#limpiar-busqueda").hidden = !S.busqueda;
    const sin = $("#sin-resultados");
    sin.hidden = !buscando || hay > 0;
    if (!sin.hidden) sin.innerHTML = `<b>Nada con “${esc(S.busqueda.trim())}”.</b> Revisa cómo está escrito o busca por categoría.<button type="button" class="btn" id="borrar-busqueda">Borrar la búsqueda</button>`;
  }

  // Categorías fijas arriba: marcan la categoría que se está viendo.
  let tEspia = 0;
  function espiarCategoria() {
    if (S.vista !== "nuevo" || S.busqueda.trim() || tEspia) return;
    tEspia = requestAnimationFrame(() => {
      tEspia = 0;
      const linea = $("#barra-menu").getBoundingClientRect().bottom + 12;
      let actual = 0;
      document.querySelectorAll("#menu .cat-titulo").forEach((h, i) => { if (h.getBoundingClientRect().top <= linea) actual = i; });
      const cats = $("#cats");
      const previo = cats.querySelector("[aria-current]");
      const nuevo = cats.querySelector(`[data-cat="${actual}"]`);
      if (previo === nuevo || !nuevo) return;
      if (previo) previo.removeAttribute("aria-current");
      nuevo.setAttribute("aria-current", "true");
      // Posición del botón dentro de la barra de categorías (no de la pantalla).
      const izq = nuevo.getBoundingClientRect().left - cats.getBoundingClientRect().left + cats.scrollLeft;
      if (izq < cats.scrollLeft || izq + nuevo.offsetWidth > cats.scrollLeft + cats.clientWidth * 0.85) cats.scrollTo({ left: Math.max(0, izq - 8), behavior: "smooth" });
    });
  }
  function irACategoria(i) {
    const h = document.getElementById("cat-" + i);
    if (!h) return;
    const arriba = $("#barra-menu").getBoundingClientRect().bottom;
    const reducir = matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: h.getBoundingClientRect().top + scrollY - arriba - 4, behavior: reducir ? "auto" : "smooth" });
  }

  const subtotalCarrito = () => [...S.carrito].reduce((s, [id, n]) => s + (variantes.get(id) ? variantes.get(id).precio * n : 0), 0);
  const envioCarrito = () => !S.agregarA && S.destino === "domicilio" ? ENVIO : 0;
  const siguienteNumero = () => deJornada(S.jornada).reduce((m, p) => Math.max(m, p.numero), 0) + 1;

  function renderCarrito() {
    const cant = [...S.carrito.values()].reduce((a, b) => a + b, 0);
    const agregando = S.agregarA ? porId(S.agregarA) : null;
    document.body.classList.toggle("agregando", !!agregando);
    $("#modo-agregar").hidden = !agregando;
    if (agregando) $("#modo-agregar-txt").textContent = `Agregando productos a ${numero(agregando.numero)}, ${destinoTxt(agregando.destino)}`;
    $(".destinos").hidden = !!agregando;

    document.querySelectorAll("[data-destino]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.destino === S.destino)));
    const mesas = $("#mesas");
    mesas.hidden = !!agregando || S.destino !== "mesa";
    if (!mesas.childElementCount) {
      mesas.innerHTML = Array.from({ length: C.mesas || 10 }, (_, i) => `<button type="button" role="radio" data-mesa="${i + 1}" aria-label="Mesa ${i + 1}">${i + 1}</button>`).join("");
    }
    mesas.querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", String(+b.dataset.mesa === S.mesa)));

    const envio = envioCarrito();
    const ver = $("#ver-lineas");
    const num = agregando ? numero(agregando.numero) : numero(siguienteNumero());
    ver.innerHTML = cant
      ? `<span class="tira"><span class="cuantos">${plural(cant, "producto", "productos")}${envio ? " + envío" : ""}</span><span class="total">${fmt(subtotalCarrito() + envio)}</span></span>
         <svg class="flecha" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>`
      : `<span class="tira vacia"><span class="cuantos">Toca un producto para empezar</span></span>`;
    ver.setAttribute("aria-expanded", String(S.lineasAbiertas && cant > 0));
    ver.setAttribute("aria-label", cant ? `Pedido ${num}: ${plural(cant, "producto", "productos")}, ${fmt(subtotalCarrito() + envio)}. ${S.lineasAbiertas ? "Ocultar" : "Ver o quitar"} productos` : `Pedido ${num}, vacío`);
    ver.classList.toggle("abierto", S.lineasAbiertas && cant > 0);
    ver.disabled = !cant;

    const lineas = $("#lineas");
    lineas.hidden = !(S.lineasAbiertas && cant);
    lineas.innerHTML = [...S.carrito].map(([id, n]) => {
      const v = variantes.get(id);
      if (!v) return "";
      return `<div class="linea">
        <div class="info">${esc(v.etiqueta)}<small>${fmt(v.precio)} c/u, ${fmt(v.precio * n)}</small></div>
        <div class="ctl">
          <button type="button" data-menos="${esc(id)}" aria-label="Quitar uno de ${esc(v.etiqueta)}">−</button>
          <span>${n}</span>
          <button type="button" data-mas="${esc(id)}" aria-label="Agregar uno de ${esc(v.etiqueta)}">+</button>
        </div></div>`;
    }).join("") + (envio ? `<div class="linea"><div class="info">Envío a domicilio</div><span class="precio">${fmt(envio)}</span></div>` : "");

    const g = $("#guardar");
    const faltaMesa = !agregando && S.destino === "mesa" && !S.mesa;
    g.disabled = S.ocupado || !cant || faltaMesa;
    g.textContent = agregando ? `Agregar a ${num}` : faltaMesa && cant ? "Elige la mesa" : `Guardar ${num}`;
    medir();
  }

  function cambiarCantidad(id, delta) {
    const n = (S.carrito.get(id) || 0) + delta;
    if (n > 0) S.carrito.set(id, n); else S.carrito.delete(id);
    renderMenu(); renderCarrito();
  }

  const itemsDelCarrito = () => [...S.carrito].map(([id, cant]) => ({ id, ...productoPorId(id), cant }));

  // Punto 1: el botón queda bloqueado mientras guarda, así dos toques no crean dos pedidos.
  async function guardarPedido() {
    if (S.ocupado || !S.carrito.size) return;
    if (!S.agregarA && S.destino === "mesa" && !S.mesa) return;
    S.ocupado = true;
    $("#guardar").disabled = true;
    try {
      if (S.agregarA) await agregarAlPedido(); else await crearPedido();
    } finally {
      S.ocupado = false;
      renderCarrito();
    }
  }

  async function crearPedido() {
    const ahora = Date.now();
    if (jornadaDe(ahora) !== S.jornada) await cambioDeJornada();
    const items = itemsDelCarrito();
    const envio = envioCarrito();
    const ped = {
      ...(MODO_DEMO ? { demo: true } : {}), // sitio demo: todo pedido es de ejemplo y se puede reiniciar
      jornada: S.jornada,
      numero: siguienteNumero(),
      creado: ahora,
      destino: { tipo: S.destino, mesa: S.destino === "mesa" ? S.mesa : null },
      items,
      envio,
      total: items.reduce((s, i) => s + i.precio * i.cant, 0) + envio,
      estado: "pendiente",
      pago: null,
      historial: [{ tipo: "creado", hora: ahora }]
    };
    ped.id = await DB.guardar("pedidos", ped);
    S.todos.push(ped);
    S.carrito.clear(); S.destino = "llevar"; S.mesa = null; S.lineasAbiertas = false; S.busqueda = "";
    vibrar();
    render();
    toast(`${numero(ped.numero)} guardado, ${fmt(ped.total)}`, [
      { texto: "Deshacer", fn: () => deshacerGuardado(ped.id, ahora) },
      { texto: "Cobrar", fn: () => abrirPedido(ped.id) }
    ]);
  }

  // "Deshacer" del aviso: el pedido no se borra, queda anulado con su motivo en el historial.
  async function deshacerGuardado(id, creado) {
    const p = porId(id);
    if (!p || p.estado !== "pendiente" || p.creado !== creado) return toast("Ese pedido ya cambió: ábrelo para anularlo.");
    const ahora = Date.now();
    p.estado = "anulado";
    p.anulacion = { motivo: "Se deshizo al guardarlo", cajero: "caja", hora: ahora };
    p.historial.push({ tipo: "anulado", hora: ahora, cajero: "caja", detalle: "Se deshizo al guardarlo" });
    await DB.guardar("pedidos", p);
    render();
    toast(`${numero(p.numero)} deshecho: queda anulado en el historial.`);
  }

  // Punto 6: agregar productos a un pedido pendiente (la mesa que pide otra gaseosa).
  async function agregarAlPedido() {
    const p = porId(S.agregarA);
    if (!p || p.estado !== "pendiente") { S.agregarA = null; toast("Ese pedido ya no está pendiente."); return render(); }
    const nuevos = itemsDelCarrito();
    for (const it of nuevos) {
      const ya = p.items.find((x) => x.id === it.id);
      if (ya) ya.cant += it.cant; else p.items.push(it);
    }
    p.total = p.items.reduce((s, i) => s + i.precio * i.cant, 0) + (p.envio || 0);
    p.historial.push({ tipo: "agregado", hora: Date.now(), detalle: itemsTxt(nuevos) });
    await DB.guardar("pedidos", p);
    S.agregarA = null; S.carrito.clear(); S.lineasAbiertas = false; S.busqueda = "";
    render();
    toast(`Agregado a ${numero(p.numero)} · nuevo total ${fmt(p.total)}`, { texto: "Cobrar", fn: () => abrirPedido(p.id) });
  }

  // =====================================================
  // 2. PEDIDOS DE LA NOCHE
  // =====================================================
  // El estado se ve en el número: contorno = por cobrar, relleno apagado = pagado, tachado = anulado.
  const claseEstado = (p) => p.estado === "pendiente" ? "pend" : p.estado === "pagado" ? "pag" : "anul";
  const nombreEstado = (p) => p.estado === "pendiente" ? "por cobrar" : p.estado === "pagado" ? "pagado" : "anulado";
  const chipNumero = (p, extra = "") => `<span class="no ${claseEstado(p)} ${extra}"><span class="sr">Pedido </span>${String(p.numero).padStart(3, "0")}<span class="sr">, ${nombreEstado(p)}</span></span>`;

  function filaPedido(p, soloLectura) {
    const otraNoche = p.jornada !== S.jornada ? `<span class="fecha-ped">${esc(jornadaCorta(p.jornada))}</span>, ` : "";
    const donde = p.estado === "pagado" ? esc(partesTxt(p.pago)) : p.estado === "anulado" ? `Motivo: ${esc(p.anulacion.motivo)}` : "";
    const tag = soloLectura ? "div" : "button";
    return `<${tag} ${soloLectura ? "" : 'type="button"'} class="pedido es-${claseEstado(p)}" ${soloLectura ? "" : `data-pedido="${p.id}"`}>
      ${chipNumero(p)}
      <span class="det">${otraNoche}${hora(p.creado)}, ${esc(destinoTxt(p.destino))}${donde ? `<small>${donde}</small>` : ""}</span>
      <span class="total">${fmt(p.total)}</span>
      <span class="items">${esc(itemsTxt(p.items))}${p.envio ? ", envío" : ""}</span>
    </${tag}>`;
  }

  function renderPedidos() {
    const hoy = deJornada(S.jornada);
    const pend = hoy.filter((p) => p.estado === "pendiente").sort((a, b) => a.creado - b.creado);
    const pag = hoy.filter((p) => p.estado === "pagado").sort((a, b) => b.creado - a.creado);
    const anul = hoy.filter((p) => p.estado === "anulado").sort((a, b) => b.creado - a.creado);
    const viejos = pendAnteriores();
    $("#lista-pedidos").innerHTML =
      (viejos.length ? `<div class="aviso-anteriores">
          <p>${viejos.length === 1 ? "Quedó 1 pedido sin cobrar" : `Quedaron ${viejos.length} pedidos sin cobrar`} de noches anteriores (${fmt(suma(viejos))}). ${viejos.length === 1 ? "Tócalo para cobrarlo o anularlo." : "Tócalos para cobrarlos o anularlos."}</p>
          ${viejos.map((p) => filaPedido(p)).join("")}</div>` : "") +
      (!hoy.length ? `<div class="vacio grande">${dibujo("plato")}<b>Todavía no hay pedidos esta noche.</b><span>Los pedidos que guardes aparecen aquí para cobrarlos.</span><button type="button" class="btn principal" data-vista="nuevo">Tomar un pedido</button></div>` :
        `<p class="leyenda" aria-hidden="true"><span><i class="no pend mini">07</i>Por cobrar</span><span><i class="no pag mini">07</i>Pagado</span><span><i class="no anul mini">07</i>Anulado</span></p>
         <h3>Por cobrar <span class="num">${pend.length ? `${pend.length} · ${fmt(suma(pend))}` : "0"}</span></h3>
         ${pend.length ? pend.map((p) => filaPedido(p)).join("") : `<p class="vacio">Todo está cobrado.</p>`}
         <h3>Pagados <span class="num">${pag.length} · ${fmt(suma(pag))}</span></h3>
         ${pag.map((p) => filaPedido(p)).join("") || `<p class="vacio">Aún no hay pagos esta noche.</p>`}
         ${anul.length ? `<h3>Anulados <span class="num">${anul.length}</span></h3>${anul.map((p) => filaPedido(p)).join("")}` : ""}`);
  }

  // =====================================================
  // 3. HOJA DEL PEDIDO: cobrar, ver, anular, deshacer
  // =====================================================
  // La hoja sube y baja por el mismo camino (solo transform y opacity). Mientras se cierra
  // no tapa nada: el velo deja pasar los toques.
  const sinMovimiento = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  let tHoja = 0;
  function abrirHoja(titulo, html) {
    const h = $("#hoja"), v = $("#velo");
    clearTimeout(tHoja);
    $("#hoja-titulo").textContent = titulo;
    $("#hoja-cuerpo").innerHTML = html;
    h.style.transform = ""; v.style.opacity = "";
    const yaAbierta = h.classList.contains("abierta");
    v.hidden = false; h.hidden = false;
    v.classList.remove("cerrando"); h.classList.remove("cerrando");
    if (!yaAbierta) { void h.offsetHeight; }
    h.classList.add("abierta"); v.classList.add("abierto");
    h.scrollTop = 0;
    $("#hoja-cerrar").focus({ preventScroll: true });
  }
  function cerrarHoja() {
    const h = $("#hoja"), v = $("#velo");
    S.pago = null; S.accion = null;
    if (h.hidden) return;
    h.classList.remove("abierta"); v.classList.remove("abierto");
    h.classList.add("cerrando"); v.classList.add("cerrando");
    h.style.transform = ""; v.style.opacity = "";
    const urls = S.urls; S.urls = [];
    clearTimeout(tHoja);
    tHoja = setTimeout(() => {
      if (h.classList.contains("abierta")) return;
      h.hidden = true; v.hidden = true;
      h.classList.remove("cerrando"); v.classList.remove("cerrando");
      $("#hoja-cuerpo").textContent = "";
      urls.forEach((u) => URL.revokeObjectURL(u));
    }, sinMovimiento() ? 0 : 300);
  }

  // Arrastrar la hoja hacia abajo por la manija o la cabecera: sigue el dedo 1:1.
  // Se cierra si baja más del 30 % de su alto o con un movimiento rápido; si no, vuelve.
  (function arrastreHoja() {
    let y0 = 0, dy = 0, t0 = 0, yPrev = 0, tPrev = 0, vel = 0, activo = false;
    const h = $("#hoja"), v = $("#velo");
    const empezar = (e) => {
      if (!h.classList.contains("abierta") || e.target.closest("button") || (e.pointerType === "mouse" && e.button !== 0)) return;
      activo = true; y0 = yPrev = e.clientY; t0 = tPrev = performance.now(); dy = 0; vel = 0;
      h.classList.add("arrastrando");
      e.currentTarget.setPointerCapture(e.pointerId);
    };
    const mover = (e) => {
      if (!activo) return;
      const ahora = performance.now();
      dy = Math.max(0, e.clientY - y0);
      vel = (e.clientY - yPrev) / Math.max(1, ahora - tPrev);
      yPrev = e.clientY; tPrev = ahora;
      h.style.transform = `translateY(${dy}px)`;
      v.style.opacity = String(Math.max(0, 1 - dy / h.offsetHeight));
    };
    const soltar = () => {
      if (!activo) return;
      activo = false;
      h.classList.remove("arrastrando");
      if (dy > h.offsetHeight * 0.3 || (vel > 0.5 && dy > 10)) cerrarHoja();
      else { h.style.transform = ""; v.style.opacity = ""; }
    };
    ["manija", "hoja-titulo"].forEach((id) => {
      const el = id === "manija" ? $("#manija") : $(".hoja-cab");
      el.addEventListener("pointerdown", empezar);
      el.addEventListener("pointermove", mover);
      el.addEventListener("pointerup", soltar);
      el.addEventListener("pointercancel", soltar);
    });
  })();
  const url = (blob) => { const u = URL.createObjectURL(blob); S.urls.push(u); return u; };
  const cuandoTxt = (ms) => jornadaDe(ms) === S.jornada ? hora(ms) : `${fecha(ms)}, ${hora(ms)}`;

  function resumenPedido(p) {
    const otra = p.jornada !== S.jornada ? `, ${esc(etiquetaJornada(p.jornada))}` : "";
    return `<p class="meta">${chipNumero(p, "mini")} ${esc(destinoTxt(p.destino))}${otra}, pedido a las ${hora(p.creado)}</p>
      <ul class="renglones">${p.items.map((i) => `<li><span class="q">${i.cant}</span><span>${esc(i.nombre)}</span><span class="precio">${fmt(i.precio * i.cant)}</span></li>`).join("")}
      ${p.envio ? `<li><span class="q"></span><span>Envío a domicilio</span><span class="precio">${fmt(p.envio)}</span></li>` : ""}</ul>
      <div class="total-hoja"><span>Total</span><span class="total">${fmt(p.total)}</span></div>`;
  }

  function historialHtml(p) {
    const txt = (h) => {
      if (h.tipo === "creado") return "Pedido creado";
      if (h.tipo === "agregado") return `Se agregó: ${esc(h.detalle)}`;
      if (h.tipo === "pago") return `Pagado a ${esc(h.detalle)} · confirmó ${esc(cajero(h.cajero).nombre)}${h.junto ? ` · una transferencia junto con ${esc(h.junto)}` : ""}`;
      if (h.tipo === "pago-deshecho") return `Pago deshecho por ${esc(cajero(h.cajero).nombre)} (era: ${esc(h.detalle)})`;
      if (h.tipo === "anulado") return `Anulado por ${esc(cajero(h.cajero).nombre)} · Motivo: ${esc(h.detalle)}`;
      return esc(h.tipo);
    };
    const lista = p.historial || [];
    return `<details class="plegable"><summary>Historial <span class="cuenta-h">${plural(lista.length, "movimiento", "movimientos")}</span></summary>
      <ul class="historial">${lista.map((h) => `<li class="h-${esc(h.tipo)}">${txt(h)}<small>${cuandoTxt(h.hora)}</small></li>`).join("")}</ul></details>`;
  }

  async function fotoHtml(fotoId) {
    if (fotoId == null) return `<p class="nota">Sin foto de comprobante.</p>`;
    const f = await DB.leer("fotos", fotoId);
    return f
      ? `<div class="foto"><img src="${url(f.blob)}" alt="Comprobante"><small>Esta foto se borra sola el ${fecha(f.creado + S.diasFotos * DIA)}.</small></div>`
      : `<p class="nota">La foto del comprobante ya se borró (se guardan ${S.diasFotos} días).</p>`;
  }

  async function abrirPedido(id) {
    const p = porId(id);
    if (!p) return;
    if (p.estado === "pendiente") return abrirPago([p]);
    if (p.estado === "anulado") {
      return abrirHoja(`${numero(p.numero)} · Anulado`, `${resumenPedido(p)}
        <dl class="datos"><dt>Anuló</dt><dd>${esc(cajero(p.anulacion.cajero).nombre)}</dd>
        <dt>Motivo</dt><dd>${esc(p.anulacion.motivo)}</dd><dt>Hora</dt><dd>${cuandoTxt(p.anulacion.hora)}</dd></dl>
        ${historialHtml(p)}`);
    }
    abrirHoja(`${numero(p.numero)} · Pagado`, `
      ${resumenPedido(p)}
      <dl class="datos">
        ${p.pago.partes.map((x) => `<dt>${esc(cuenta(x.cuenta).nombre)}</dt><dd class="num">${fmt(x.monto)}</dd>`).join("")}
        <dt>Confirmó</dt><dd>${esc(cajero(p.pago.cajero).nombre)}</dd>
        <dt>Hora del pago</dt><dd>${cuandoTxt(p.pago.hora)}</dd>
        ${p.pago.conjunto ? `<dt>Transferencia</dt><dd>Junto con ${esc(p.pago.conjunto.filter((n) => n !== p.numero).map(numero).join(", "))}</dd>` : ""}
      </dl>
      <p class="etq">Comprobante</p>${await fotoHtml(p.pago.fotoId)}
      ${historialHtml(p)}
      <button type="button" class="btn peligro ancho confirmar" data-deshacer="${p.id}">Deshacer pago</button>`);
  }

  // ----- Cobrar (uno o dos pedidos) -----
  function abrirPago(pedidos) {
    const activosCaj = S.cajeros.filter((c) => c.activo);
    const uno = pedidos.length === 1;
    S.accion = null;
    S.pago = {
      pedidos,
      total: suma(pedidos),
      cuenta: null,
      dividido: false,
      monto1: 0,
      cuenta2: null,
      cajero: activosCaj.some((c) => c.id === S.ultimoCajero) ? S.ultimoCajero : (activosCaj.length === 1 ? activosCaj[0].id : null),
      foto: null,
      enviando: false
    };
    const p0 = pedidos[0];
    const otra = uno && p0.jornada !== S.jornada ? `, ${esc(etiquetaJornada(p0.jornada))}` : "";
    const cabeza = `<div class="panel-cobro">
        <p>${uno ? `${esc(destinoTxt(p0.destino))}, pedido a las ${hora(p0.creado)}${otra}` : "Una sola transferencia para dos pedidos"}</p>
        <span class="monto-grande"${largo(fmt(S.pago.total))}>${fmt(S.pago.total)}</span></div>
      <ul class="renglones">${uno
        ? p0.items.map((i) => `<li><span class="q">${i.cant}</span><span>${esc(i.nombre)}</span><span class="precio">${fmt(i.precio * i.cant)}</span></li>`).join("") + (p0.envio ? `<li><span class="q"></span><span>Envío a domicilio</span><span class="precio">${fmt(p0.envio)}</span></li>` : "")
        : pedidos.map((p) => `<li><span class="q"></span><span>${numero(p.numero)}, ${esc(destinoTxt(p.destino))}, ${hora(p.creado)}</span><span class="precio">${fmt(p.total)}</span></li>`).join("")}</ul>`;
    abrirHoja(uno ? `Cobrar ${numero(pedidos[0].numero)}` : `Cobrar ${pedidos.map((p) => numero(p.numero)).join(" + ")}`, `
      ${uno ? `<div class="acciones-hoja">
        <button type="button" class="btn sec" data-agregar="${pedidos[0].id}">Agregar productos</button>
        <button type="button" class="btn sec peligro" data-anular="${pedidos[0].id}">Anular pedido</button>
      </div>` : ""}
      ${cabeza}
      <p class="etq" id="l-cuenta">¿A qué cuenta llegó la plata?</p>
      <div class="opciones dos" role="radiogroup" aria-labelledby="l-cuenta">
        ${S.cuentas.filter((m) => m.activo).map((m) => `<button type="button" role="radio" data-cuenta="${esc(m.id)}">${esc(m.nombre)}</button>`).join("")}
      </div>
      ${uno ? `<div id="zona-dividir"></div>` : ""}
      <p class="etq" id="l-cajero">¿Quién confirma?</p>
      <div class="opciones dos" role="radiogroup" aria-labelledby="l-cajero">
        ${activosCaj.map((c) => `<button type="button" role="radio" data-cajero="${esc(c.id)}">${esc(c.nombre)}</button>`).join("")}
      </div>
      <p class="etq">Foto del comprobante (opcional)</p>
      <div id="zona-foto"></div>
      ${uno ? historialHtml(pedidos[0]) : ""}
      <div class="fijo-abajo"><button type="button" class="btn principal ancho" id="confirmar" disabled>Elige la cuenta</button></div>`);
    pintarDividir();
    pintarPago();
  }

  // Punto 8: pago dividido entre dos cuentas.
  function pintarDividir() {
    const P = S.pago; const z = $("#zona-dividir");
    if (!P || !z) return;
    if (!P.dividido) { z.innerHTML = `<button type="button" class="link" id="btn-dividir">Pagó una parte en una cuenta y otra parte en otra</button>`; return; }
    const c1 = P.cuenta ? cuenta(P.cuenta).nombre : "la primera cuenta";
    z.innerHTML = `<div class="dividir">
      <label><span>Monto en ${esc(c1)}</span><input id="monto1" inputmode="numeric" placeholder="$0" value="${P.monto1 ? fmt(P.monto1) : ""}" aria-label="Monto en ${esc(c1)}"></label>
      <p class="etq" id="l-cuenta2">¿A qué cuenta llegó el resto?</p>
      <div class="opciones dos" role="radiogroup" aria-labelledby="l-cuenta2">
        ${S.cuentas.filter((m) => m.activo && m.id !== P.cuenta).map((m) => `<button type="button" role="radio" data-cuenta2="${esc(m.id)}">${esc(m.nombre)}</button>`).join("")}
      </div>
      <p class="resto" id="resto"></p>
      <button type="button" class="link" id="btn-no-dividir">No dividir</button>
    </div>`;
  }

  function partesPago(P) {
    return P.dividido
      ? [{ cuenta: P.cuenta, monto: P.monto1 }, { cuenta: P.cuenta2, monto: P.total - P.monto1 }]
      : [{ cuenta: P.cuenta, monto: P.total }];
  }
  const divisionValida = (P) => !P.dividido || (P.monto1 > 0 && P.monto1 < P.total && P.cuenta2 && P.cuenta2 !== P.cuenta);

  function pintarPago() {
    const P = S.pago; if (!P) return;
    document.querySelectorAll("[data-cuenta]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.cuenta === P.cuenta)));
    document.querySelectorAll("[data-cuenta2]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.cuenta2 === P.cuenta2)));
    document.querySelectorAll("[data-cajero]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.cajero === P.cajero)));
    const resto = $("#resto");
    if (resto) {
      const r = P.total - P.monto1;
      resto.textContent = !P.monto1 ? `Escribe cuánto llegó a la primera cuenta (total ${fmt(P.total)}).`
        : r <= 0 ? `El monto debe ser menor que el total (${fmt(P.total)}).`
        : `Resto: ${fmt(r)}${P.cuenta2 ? ` a ${cuenta(P.cuenta2).nombre}` : ""}`;
    }
    const zf = $("#zona-foto");
    const tieneImg = !!zf.querySelector("img");
    if (!!P.foto !== tieneImg || !zf.childElementCount) {
      zf.innerHTML = P.foto
        ? `<div class="foto"><img src="${url(P.foto)}" alt="Comprobante adjunto"><button type="button" class="btn" id="quitar-foto">Quitar</button>
           <small>Se borra sola a los ${S.diasFotos} días.</small></div>`
        : `<label class="foto-btn"><input type="file" accept="image/*" id="input-foto">Adjuntar foto</label>`;
    }
    const c = $("#confirmar");
    const valido = P.cuenta && P.cajero && divisionValida(P);
    c.disabled = !valido || P.enviando;
    c.textContent = P.enviando ? "Guardando…" : !P.cuenta ? "Elige la cuenta" : !divisionValida(P) ? "Completa la división del pago"
      : !P.cajero ? "Elige quién confirma"
      : P.dividido ? `Confirmar ${partesPago(P).map((x) => `${fmt(x.monto)} en ${cuenta(x.cuenta).nombre}`).join(" y ")}`
      : `Confirmar ${fmt(P.total)} en ${cuenta(P.cuenta).nombre}`;
  }

  // Reduce la foto para que ocupe poco espacio en el celular.
  async function comprimir(file) {
    try {
      const img = await createImageBitmap(file);
      const k = Math.min(1, 1280 / Math.max(img.width, img.height));
      const cv = document.createElement("canvas");
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
      const blob = await new Promise((ok) => cv.toBlob(ok, "image/jpeg", 0.72));
      return blob || file;
    } catch (e) { return file; }
  }

  // Punto 1: "Confirmar pago" se bloquea desde el primer toque hasta terminar.
  async function confirmarPago() {
    const P = S.pago;
    if (!P || P.enviando || !P.cuenta || !P.cajero || !divisionValida(P)) return;
    P.enviando = true;
    pintarPago();
    try {
      const partes = partesPago(P);
      const trans = partes.filter((x) => cuenta(x.cuenta).tipo === "transferencia");
      if (trans.length) {
        const ok = await preguntar({
          titulo: "¿Ya viste la notificación del banco?",
          texto: `No confirmes solo con la foto del cliente. Revisa en la app del banco que llegaron ${trans.map((x) => `${fmt(x.monto)} a ${cuenta(x.cuenta).nombre}`).join(" y ")}.`,
          si: "Sí, ya llegó la plata",
          no: "Todavía no"
        });
        if (!ok || S.pago !== P) return;
      }
      if (!await pinCajero(P.cajero, `Para confirmar el pago de ${fmt(P.total)}`) || S.pago !== P) return;

      const ahora = Date.now();
      const jornadaPago = jornadaDe(ahora);
      const fotoId = P.foto ? await DB.guardar("fotos", { pedidoId: P.pedidos[0].id, blob: P.foto, creado: ahora }) : null;
      const conjunto = P.pedidos.length > 1 ? P.pedidos.map((p) => p.numero) : null;
      for (const p of P.pedidos) {
        if (p.estado !== "pendiente") continue;
        const partesPed = conjunto ? [{ cuenta: P.cuenta, monto: p.total }] : partes;
        p.estado = "pagado";
        p.pago = { partes: partesPed, cajero: P.cajero, hora: ahora, jornada: jornadaPago, fotoId, conjunto };
        p.historial.push({
          tipo: "pago", hora: ahora, cajero: P.cajero, detalle: partesTxt(p.pago),
          junto: conjunto ? conjunto.filter((n) => n !== p.numero).map(numero).join(", ") : null
        });
        await DB.guardar("pedidos", p);
      }
      S.ultimoCajero = P.cajero;
      DB.fijarAjuste("ultimoCajero", P.cajero);
      vibrar();
      // La tarjeta pasa de coral a verde y después baja la hoja.
      const panel = document.querySelector(".panel-cobro");
      if (panel) panel.classList.add("pagado");
      if (!sinMovimiento()) await new Promise((ok) => setTimeout(ok, 420));
      cerrarHoja();
      if (S.vista === "buscar") $("#monto").value = "";
      render();
      const ids = P.pedidos.map((p) => p.id);
      toast(`${P.pedidos.map((p) => numero(p.numero)).join(" + ")} pagado en ${partesTxt({ partes })}`,
        { texto: "Deshacer", fn: () => deshacerPagoRapido(ids, ahora, P.cajero) });
    } finally {
      P.enviando = false;
      if (S.pago === P) pintarPago();
    }
  }

  // "Deshacer" del aviso de pago (5 s): el pedido vuelve a por cobrar y el pago queda en el historial.
  async function deshacerPagoRapido(ids, hora, quien) {
    let n = 0;
    for (const id of ids) {
      const p = porId(id);
      if (!p || p.estado !== "pagado" || p.pago.hora !== hora) continue;
      const ahora = Date.now();
      p.historial.push({ tipo: "pago-deshecho", hora: ahora, cajero: quien, detalle: partesTxt(p.pago) });
      p.pagosAnteriores = (p.pagosAnteriores || []).concat([{ ...p.pago, deshecho: { cajero: quien, hora: ahora } }]);
      p.pago = null; p.estado = "pendiente";
      await DB.guardar("pedidos", p); n++;
    }
    render();
    toast(n ? "Pago deshecho: el pedido vuelve a por cobrar." : "Ese pago ya cambió: ábrelo para deshacerlo.");
  }

  // ----- Punto 6: anular (con motivo y quién) -----
  const MOTIVOS = ["El cliente se fue", "Pedido repetido", "Error al tomar el pedido", "El cliente canceló"];
  function selectorCajero(titulo) {
    return `<p class="etq" id="l-cajero-acc">${titulo}</p>
      <div class="opciones dos" role="radiogroup" aria-labelledby="l-cajero-acc">
        ${S.cajeros.filter((c) => c.activo).map((c) => `<button type="button" role="radio" data-cajero-acc="${esc(c.id)}">${esc(c.nombre)}</button>`).join("")}
      </div>`;
  }
  const cajeroRecordado = () => S.cajeros.some((c) => c.activo && c.id === S.ultimoCajero) ? S.ultimoCajero : null;

  function abrirAnular(id) {
    const p = porId(id);
    S.pago = null;
    S.accion = { tipo: "anular", id, motivo: "", cajero: cajeroRecordado(), enviando: false };
    abrirHoja(`Anular ${numero(p.numero)}`, `
      ${resumenPedido(p)}
      <p class="etq">Motivo</p>
      <div class="motivos">${MOTIVOS.map((m) => `<button type="button" data-motivo="${esc(m)}">${esc(m)}</button>`).join("")}</div>
      <input class="campo" id="motivo" maxlength="120" placeholder="Escribe el motivo" autocomplete="off" aria-label="Motivo de la anulación">
      ${selectorCajero("¿Quién anula?")}
      <p class="nota">El pedido no se borra: queda como anulado en el historial y en el cierre.</p>
      <button type="button" class="btn peligro ancho confirmar" id="confirmar-accion" disabled>Anular pedido</button>`);
    pintarAccion();
  }

  // ----- Punto 6: deshacer un pago marcado por error -----
  function abrirDeshacer(id) {
    const p = porId(id);
    S.accion = { tipo: "deshacer", id, cajero: cajeroRecordado(), enviando: false };
    const otros = p.pago.conjunto ? p.pago.conjunto.filter((n) => n !== p.numero) : [];
    abrirHoja(`Deshacer pago de ${numero(p.numero)}`, `
      ${resumenPedido(p)}
      <dl class="datos"><dt>Pago registrado</dt><dd>${esc(partesTxt(p.pago))}</dd><dt>Confirmó</dt><dd>${esc(cajero(p.pago.cajero).nombre)}</dd></dl>
      <p class="nota">El pedido vuelve a "Pendiente de pago". El pago anterior queda en el historial.${otros.length ? ` Se pagó en la misma transferencia que ${otros.map(numero).join(", ")}: ese pedido no cambia.` : ""}</p>
      ${selectorCajero("¿Quién lo deshace?")}
      <button type="button" class="btn peligro ancho confirmar" id="confirmar-accion" disabled>Deshacer pago</button>`);
    pintarAccion();
  }

  function pintarAccion() {
    const A = S.accion; if (!A) return;
    document.querySelectorAll("[data-cajero-acc]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.cajeroAcc === A.cajero)));
    const b = $("#confirmar-accion");
    const listo = A.cajero && (A.tipo !== "anular" || A.motivo.trim());
    b.disabled = !listo || A.enviando;
    if (A.tipo === "anular") b.textContent = !A.motivo.trim() ? "Escribe o elige el motivo" : !A.cajero ? "Elige quién anula" : "Anular pedido";
    else b.textContent = !A.cajero ? "Elige quién lo deshace" : "Deshacer pago";
  }

  async function confirmarAccion() {
    const A = S.accion;
    if (!A || A.enviando || !A.cajero) return;
    if (A.tipo === "anular" && !A.motivo.trim()) return;
    A.enviando = true; pintarAccion();
    try {
      const p = porId(A.id);
      const verbo = A.tipo === "anular" ? `Para anular ${numero(p.numero)}` : `Para deshacer el pago de ${numero(p.numero)}`;
      if (!await pinCajero(A.cajero, verbo) || S.accion !== A) return;
      const ahora = Date.now();
      if (A.tipo === "anular") {
        if (p.estado !== "pendiente") return;
        p.estado = "anulado";
        p.anulacion = { motivo: A.motivo.trim(), cajero: A.cajero, hora: ahora };
        p.historial.push({ tipo: "anulado", hora: ahora, cajero: A.cajero, detalle: A.motivo.trim() });
      } else {
        if (p.estado !== "pagado") return;
        p.historial.push({ tipo: "pago-deshecho", hora: ahora, cajero: A.cajero, detalle: partesTxt(p.pago) });
        p.pagosAnteriores = (p.pagosAnteriores || []).concat([{ ...p.pago, deshecho: { cajero: A.cajero, hora: ahora } }]);
        p.pago = null;
        p.estado = "pendiente";
      }
      await DB.guardar("pedidos", p);
      cerrarHoja();
      render();
      toast(A.tipo === "anular" ? `${numero(p.numero)} anulado` : `Pago de ${numero(p.numero)} deshecho: vuelve a pendiente`);
    } finally {
      A.enviando = false;
      if (S.accion === A) pintarAccion();
    }
  }

  // =====================================================
  // 4. BUSCAR PAGO (uno o dos pedidos por transferencia)
  // =====================================================
  function renderBuscar() {
    const v = +soloDigitos($("#monto").value);
    const zona = $("#resultados");
    const pend = pendientesTodos();
    if (!v) {
      zona.innerHTML = pend.length
        ? `<p class="res-info">${plural(pend.length, "pedido espera", "pedidos esperan")} pago, por ${fmt(suma(pend))} en total.</p>`
        : `<div class="vacio grande">${dibujo("plato")}<b>No hay pedidos por cobrar.</b><span>Cuando guardes un pedido, aquí lo encuentras por su monto.</span><button type="button" class="btn principal" data-vista="nuevo">Tomar un pedido</button></div>`;
      return;
    }
    const exactos = pend.filter((p) => p.total === v).sort((a, b) => a.creado - b.creado);
    const pares = [];
    for (let i = 0; i < pend.length; i++) for (let j = i + 1; j < pend.length; j++) {
      if (pend[i].total + pend[j].total === v) pares.push([pend[i], pend[j]].sort((a, b) => a.creado - b.creado));
    }
    pares.sort((a, b) => Math.abs(a[0].creado - a[1].creado) - Math.abs(b[0].creado - b[1].creado));
    const filaPar = ([a, b]) => `<button type="button" class="par" data-par="${a.id},${b.id}">
      <b>${numero(a.numero)} + ${numero(b.numero)}</b><span class="total">${fmt(v)}</span>
      <small>${hora(a.creado)} ${esc(destinoTxt(a.destino))} ${fmt(a.total)} · ${hora(b.creado)} ${esc(destinoTxt(b.destino))} ${fmt(b.total)}</small></button>`;
    zona.innerHTML =
      (exactos.length
        ? `<p class="res-info">${exactos.length === 1 ? "1 pedido pendiente" : `${exactos.length} pedidos pendientes`} por ${fmt(v)}${exactos.length > 1 ? " · revisa la hora y el destino" : ""}</p>${exactos.map((p) => filaPedido(p)).join("")}`
        : `<p class="vacio">No hay un pedido pendiente por ${fmt(v)}.</p>`) +
      (pares.length ? `<h3>Dos pedidos que suman ${fmt(v)}</h3>
        <p class="nota">Para cuando una sola transferencia paga dos pedidos.</p>${pares.slice(0, 8).map(filaPar).join("")}` : "");
  }

  // =====================================================
  // 5. CIERRE DE CAJA (por cuenta) y noches anteriores
  // =====================================================
  // Punto 2: el cierre nunca suma pedidos de ejemplo (demo: true) junto con pedidos reales.
  const esDelGrupo = (g) => (p) => (p.demo === true) === (g === "demo");
  const bancoClave = (J, g) => (g === "demo" ? "banco-demo:" : "banco:") + J;
  const gruposDe = (J) => {
    const enNoche = S.todos.filter((p) => p.jornada === J || (p.pago && p.pago.jornada === J));
    return { real: enNoche.some(esDelGrupo("real")), demo: enNoche.some(esDelGrupo("demo")) };
  };
  function grupoCierre(J) {
    const h = gruposDe(J);
    if (S.cierreGrupo === "demo" && h.demo) return "demo";
    if (S.cierreGrupo === "real" && h.real) return "real";
    return h.real || !h.demo ? "real" : "demo";
  }

  function datosCierre(J, g) {
    const del = esDelGrupo(g);
    const pedidos = deJornada(J).filter(del);
    const pag = pagosDe(J).filter(del);
    const banco = S.bancoPor[bancoClave(J, g)] || {};
    const usadas = pag.flatMap((p) => p.pago.partes.map((x) => x.cuenta));
    const ids = [...new Set([...(J === S.jornada ? S.cuentas.filter((m) => m.activo).map((m) => m.id) : []), ...usadas])];
    const porCuenta = ids.map((id) => {
      const partes = pag.flatMap((p) => p.pago.partes.filter((x) => x.cuenta === id));
      const b = banco[id];
      return { m: cuenta(id), n: partes.length, total: partes.reduce((s, x) => s + x.monto, 0), banco: b === "" || b == null ? null : +b };
    });
    const idsCaj = [...new Set(pag.map((p) => p.pago.cajero))];
    const porCajero = idsCaj.map((id) => { const l = pag.filter((p) => p.pago.cajero === id); return { c: cajero(id), n: l.length, total: suma(l) }; });
    return {
      J, g, pedidos, pag,
      pend: pedidos.filter((p) => p.estado === "pendiente").sort((a, b) => a.numero - b.numero),
      anul: pedidos.filter((p) => p.estado === "anulado").sort((a, b) => a.numero - b.numero),
      porCuenta, porCajero
    };
  }

  const etiquetaBanco = (m) => m.tipo === "efectivo" ? "Conteo de caja" : m.tipo === "datafono" ? "Reporte del datáfono" : `Lo que dice la app ${m.app ? "de " + m.app : "del banco"}`;
  // Sello de cada cuenta: CUADRA (verde), FALTAN (coral), SOBRAN (amarillo) o Sin anotar.
  function difTxt(r) {
    if (r.banco == null) return { cls: "nada", txt: "Sin anotar", wa: "" };
    const d = r.banco - r.total;
    if (d === 0) return { cls: "cero", txt: "Cuadra", wa: "✅ Cuadra" };
    return d < 0 ? { cls: "falta", txt: `Faltan ${fmt(-d)}`, wa: `⚠️ Faltan ${fmt(-d)}` } : { cls: "sobra", txt: `Sobran ${fmt(d)}`, wa: `⚠️ Sobran ${fmt(d)}` };
  }
  // Tarjeta grande de arriba: cuadra, falta/sobra en una cuenta, o cuentas por revisar.
  const CHULO = `<svg class="chulo" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7"/></svg>`;
  function estadoCaja(D) {
    const conMov = D.porCuenta.filter((r) => r.total > 0 || r.banco != null);
    if (!conMov.length) return { cls: "vacia", titulo: "Aún no hay pagos para cuadrar", sub: "Cuando confirmes pagos, aquí ves si la caja cuadra con el banco." };
    const malas = conMov.filter((r) => r.banco != null && r.banco !== r.total);
    if (malas.length) {
      const r = malas[0], d = r.banco - r.total;
      return { cls: d < 0 ? "falta" : "sobra", titulo: `${d < 0 ? "Faltan" : "Sobran"} ${fmt(Math.abs(d))} en ${r.m.nombre}`,
        sub: malas.length > 1 ? `Y ${plural(malas.length - 1, "cuenta más no cuadra", "cuentas más no cuadran")}. Revisa los pagos de cada una.` : "Revisa los pagos de esa cuenta y lo que anotaste." };
    }
    const sin = conMov.filter((r) => r.banco == null);
    if (sin.length) return { cls: "revisar", titulo: `Faltan cuentas por revisar (${sin.length})`, sub: "Escribe abajo lo que dice cada app del banco, el datáfono y el conteo del efectivo." };
    return { cls: "cuadra", titulo: "La caja cuadra", sub: "Cada cuenta coincide con lo registrado en la app." };
  }
  const htmlEstado = (e) => `<p class="estado-tit">${esc(e.titulo)}${e.cls === "cuadra" ? CHULO : ""}</p><p class="estado-sub">${esc(e.sub)}</p>`;
  let estadoPrevio = null;
  function pintarEstadoCaja(D) {
    const el = $("#estado-caja"); if (!el) return;
    const e = estadoCaja(D);
    el.className = "estado-caja " + e.cls;
    el.innerHTML = htmlEstado(e);
    // El sello solo cae cuando la caja PASA a cuadrar (la única celebración de la app).
    if (e.cls === "cuadra" && estadoPrevio && estadoPrevio !== "cuadra") { el.classList.remove("cae"); void el.offsetWidth; el.classList.add("cae"); }
    estadoPrevio = e.cls;
  }

  const nochesConDatos = () => [...new Set([S.jornada, ...S.todos.map((p) => p.jornada), ...S.todos.filter((p) => p.pago).map((p) => p.pago.jornada)])].sort().reverse();

  function renderCierre() {
    const J = S.cierreJornada || S.jornada;
    const ro = J !== S.jornada;
    const g = grupoCierre(J);
    const hay = gruposDe(J);
    const D = datosCierre(J, g);
    const nPed = D.pedidos.filter((p) => p.estado !== "anulado").length;
    const maxCuenta = Math.max(1, ...D.porCuenta.map((r) => r.total));
    $("#cierre").innerHTML = `
      <label class="selector"><span class="sr">Noche del cierre</span>
        <select id="sel-noche" aria-label="Noche del cierre">
          ${nochesConDatos().map((j) => `<option value="${j}" ${j === J ? "selected" : ""}>${j === S.jornada ? `Esta noche (${esc(jornadaCorta(j))})` : `Noche del ${esc(jornadaCorta(j))}`}</option>`).join("")}
        </select></label>
      ${hay.real && hay.demo ? `<div class="grupos" role="radiogroup" aria-label="Qué pedidos cerrar">
          <button type="button" role="radio" data-grupo="real" aria-checked="${g === "real"}">Pedidos reales</button>
          <button type="button" role="radio" data-grupo="demo" aria-checked="${g === "demo"}">Datos de ejemplo</button>
        </div>
        <p class="aviso-grupo">Esta noche tiene pedidos reales y pedidos de ejemplo. Se cierran por separado: nunca se suman juntos.</p>` : ""}
      ${g === "demo" ? `<p class="solo-lectura">Cierre de los datos de ejemplo (no son ventas reales).</p>` : ""}
      ${ro ? `<p class="solo-lectura">Cierre de una noche anterior: solo lectura.</p>` : ""}

      <div id="estado-caja" class="estado-caja" role="status" aria-live="polite"></div>

      <div class="cartel">
        <h3 class="cartel-tit">${esc(C.restaurante.nombre)}<span>Cierre de caja, ${esc(etiquetaJornada(J).replace("Noche del ", "noche del "))}</span></h3>
        <p class="cobrado"><small>Cobrado</small><span class="num"${largo(fmt(suma(D.pag)))}>${fmt(suma(D.pag))}</span></p>
        <p class="conteo">${plural(nPed, "pedido", "pedidos")}, ${plural(D.pag.length, "pago", "pagos")}${D.anul.length ? `, ${plural(D.anul.length, "anulado", "anulados")}` : ""}</p>
        ${D.pend.length ? `<div class="por-cobrar">
            <p><span>${D.pend.length === 1 ? "1 pedido sin cobrar" : `${D.pend.length} pedidos sin cobrar`}</span><b class="num">${fmt(suma(D.pend))}</b></p>
            <div class="numeros">${D.pend.map((p) => ro ? chipNumero(p) : `<button type="button" class="btn-no" data-pedido="${p.id}" aria-label="Cobrar ${numero(p.numero)}, ${fmt(p.total)}">${chipNumero(p)}</button>`).join("")}</div>
          </div>` : `<p class="todo-cobrado">Todo está cobrado.</p>`}
      </div>

      <h3>Por cuenta</h3>
      <p class="nota">${ro ? "Valores anotados esa noche." : "Escribe lo que dice cada app del banco, el datáfono o el conteo del efectivo: el sello dice si cuadra."}</p>
      ${D.porCuenta.length ? "" : `<div class="vacio grande">${dibujo("plato")}<b>No hubo pagos esa noche.</b><span>Los pagos que confirmes en Pedidos aparecen aquí por cuenta.</span><button type="button" class="btn" data-vista="pedidos">Ver los pedidos</button></div>`}
      ${D.porCuenta.map((r) => { const d = difTxt(r); return `
        <div class="medio">
          <div class="fila"><b>${esc(r.m.nombre)}</b><span class="num">${fmt(r.total)}</span></div>
          <div class="riel" aria-hidden="true"><i data-ancho="${Math.round(r.total / maxCuenta * 100)}"></i></div>
          <div class="fila2"><span class="cuenta">${plural(r.n, "pago", "pagos")} en la app</span><span class="sello ${d.cls}" data-dif="${esc(r.m.id)}">${d.txt}</span></div>
          <label><span>${esc(etiquetaBanco(r.m))}</span>
            <input inputmode="numeric" data-banco="${esc(r.m.id)}" data-grupo-banco="${g}" value="${r.banco == null ? "" : fmt(r.banco)}" placeholder="$0" ${ro ? "disabled" : ""} aria-label="${esc(etiquetaBanco(r.m))}, ${esc(r.m.nombre)}"></label>
        </div>`; }).join("")}

      <h3>${ro ? "Siguen sin cobrar" : "Sin cobrar"} <span class="num">${D.pend.length ? `${D.pend.length} · ${fmt(suma(D.pend))}` : "0"}</span></h3>
      ${D.pend.length ? D.pend.map((p) => filaPedido(p, ro)).join("") : `<p class="vacio">No quedan pedidos por cobrar.</p>`}

      ${D.anul.length ? `<h3>Anulados <span class="num">${D.anul.length}</span></h3>
      <table class="tabla"><thead><tr><th>Pedido</th><th>Motivo</th><th>Anuló</th><th class="der">Valor</th></tr></thead><tbody>
        ${D.anul.map((p) => `<tr><td>${chipNumero(p, "mini")}</td><td>${esc(p.anulacion.motivo)}</td><td>${esc(cajero(p.anulacion.cajero).nombre)}</td><td class="der num">${fmt(p.total)}</td></tr>`).join("")}
      </tbody></table>` : ""}

      ${D.porCajero.length ? `<details class="plegable"><summary>Quién confirmó <span class="cuenta-h">${plural(D.porCajero.length, "cajero", "cajeros")}</span></summary>
        <table class="tabla"><thead><tr><th>Cajero</th><th class="der">Pagos</th><th class="der">Total</th></tr></thead><tbody>
        ${D.porCajero.map((r) => `<tr><td>${esc(r.c.nombre)}</td><td class="der num">${r.n}</td><td class="der num">${fmt(r.total)}</td></tr>`).join("")}
        </tbody></table></details>
      <details class="plegable"><summary>Detalle de cada pago <span class="cuenta-h">${plural(D.pag.length, "pago", "pagos")}</span></summary>
        <table class="tabla"><thead><tr><th>Pedido</th><th>Cuenta</th><th>Confirmó</th><th class="der">Total</th></tr></thead><tbody>
        ${D.pag.slice().sort((a, b) => a.pago.hora - b.pago.hora).map((p) => `<tr><td>${chipNumero(p, "mini")}${p.jornada !== J ? `<small class="nota">${esc(jornadaCorta(p.jornada))}</small>` : ""}</td><td>${esc(partesTxt(p.pago))}</td><td>${esc(cajero(p.pago.cajero).nombre)}</td><td class="der num">${fmt(p.total)}</td></tr>`).join("")}
        </tbody></table></details>` : ""}

      <div class="acciones">
        <a class="btn principal" id="whatsapp" target="_blank" rel="noopener">Enviar cierre por WhatsApp</a>
        <button type="button" class="btn" id="copiar">Copiar texto del cierre</button>
      </div>`;
    document.querySelectorAll("#cierre [data-ancho]").forEach((i) => { i.style.width = i.dataset.ancho + "%"; });
    estadoPrevio = null;
    pintarEstadoCaja(D);
    actualizarEnlaceWhatsApp();
  }

  function textoCierre() {
    const J = S.cierreJornada || S.jornada;
    const D = datosCierre(J, grupoCierre(J));
    const L = [];
    L.push(`*Cierre de caja · ${C.restaurante.nombre}*`);
    if (D.g === "demo") L.push("DATOS DE EJEMPLO (no son ventas reales)");
    L.push(etiquetaJornada(D.J));
    L.push(`Generado: ${new Date().toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`);
    L.push("");
    L.push(`Pedidos: ${D.pedidos.filter((p) => p.estado !== "anulado").length} · Pagos: ${D.pag.length} · Pendientes: ${D.pend.length} · Anulados: ${D.anul.length}`);
    L.push(`*Total cobrado: ${fmt(suma(D.pag))}*`);
    L.push("");
    L.push("*Por cuenta*");
    D.porCuenta.forEach((r) => {
      let s = `- ${r.m.nombre}: ${fmt(r.total)} (${r.n})`;
      if (r.banco != null) s += `. ${etiquetaBanco(r.m)}: ${fmt(r.banco)}. ${difTxt(r).wa}`;
      L.push(s);
    });
    L.push("");
    L.push(`*Pendientes: ${D.pend.length} por ${fmt(suma(D.pend))}*`);
    D.pend.forEach((p) => L.push(`- ${numero(p.numero)} ${hora(p.creado)} ${destinoTxt(p.destino)}: ${fmt(p.total)}`));
    if (D.anul.length) {
      L.push("");
      L.push(`*Anulados: ${D.anul.length}*`);
      D.anul.forEach((p) => L.push(`- ${numero(p.numero)} ${fmt(p.total)}: ${p.anulacion.motivo} (${cajero(p.anulacion.cajero).nombre})`));
    }
    L.push("");
    L.push("*Quién confirmó*");
    D.porCajero.forEach((r) => L.push(`- ${r.c.nombre}: ${r.n} pagos, ${fmt(r.total)}`));
    L.push("");
    L.push("Control interno. No es factura electrónica.");
    return L.join("\n");
  }
  function actualizarEnlaceWhatsApp() {
    const a = $("#whatsapp");
    if (a) a.href = "https://wa.me/?text=" + encodeURIComponent(textoCierre());
  }

  let tBanco;
  function guardarBanco(clave) {
    clearTimeout(tBanco);
    tBanco = setTimeout(() => DB.fijarAjuste(clave, S.bancoPor[clave]), 300);
  }

  // =====================================================
  // 6. CONFIGURACIÓN (protegida con el PIN del dueño)
  // =====================================================
  function filaCajero(c) {
    const deConfig = esCajeroDeConfig(c.id);
    const estadoPin = deConfig ? `<small class="nota">PIN de prueba (config.js)</small>`
      : tienePin(c.id) ? `<button type="button" class="mini" data-cambiar-pin="${esc(c.id)}">Cambiar PIN</button>`
      : `<span class="sin-pin">Sin PIN</span><button type="button" class="mini" data-cambiar-pin="${esc(c.id)}">Crear PIN</button>`;
    return `<div class="opcion"><span>${esc(c.nombre)}</span><span class="acc">${estadoPin}
      <button type="button" class="sw" role="switch" aria-checked="${c.activo}" data-sw-cajero="${esc(c.id)}" aria-label="${esc(c.nombre)} activo"></button></span></div>`;
  }

  function renderAjustes() {
    const ultima = S.ultimaExportacion ? `${fecha(S.ultimaExportacion)}, ${hora(S.ultimaExportacion)}` : "Nunca";
    const portada = MODO_DEMO && C.portada === true;
    $("#ajustes").innerHTML = `
      <h3>Pantalla de pedidos</h3>
      <div class="grupo">
        <div class="opcion"><span>Vista compacta<small class="nota">Una línea por producto, sin dibujos: solo nombre y precio.</small></span>
          <button type="button" class="sw" role="switch" aria-checked="${S.vistaCompacta}" id="sw-compacta" aria-label="Vista compacta"></button></div>
        ${portada ? `<div class="opcion"><span>Portada del demo<small class="nota">La presentación que sale la primera vez.</small></span>
          <button type="button" class="mini" id="ver-portada">Ver otra vez</button></div>` : ""}
      </div>
      <p class="nota">Se guarda solo en este celular.</p>

      <h3>Cajeros</h3>
      <div class="grupo">
        ${S.cajeros.map(filaCajero).join("")}
        <form class="agregar" id="form-cajero">
          <input id="nuevo-cajero" placeholder="Nombre del cajero" maxlength="30" autocomplete="off" enterkeyhint="done" aria-label="Nombre del nuevo cajero">
          <button type="submit" class="btn">Agregar</button>
        </form>
      </div>
      <p class="nota">Cada cajero confirma pagos con su PIN de 4 dígitos. Los PIN se guardan cifrados en este celular: no van en el código ni en las copias.</p>
      ${MODO_DEMO ? "" : `<div class="acciones"><button type="button" class="btn" id="cambiar-pin-dueno">Cambiar PIN del dueño</button></div>`}

      <h3>Cuentas activas</h3>
      <div class="grupo">
        ${S.cuentas.map((m) => `<div class="opcion"><span>${esc(m.nombre)}${m.tipo === "transferencia" ? `<small class="nota">Pide revisar el banco antes de confirmar.</small>` : ""}</span>
          <button type="button" class="sw" role="switch" aria-checked="${m.activo}" data-sw-cuenta="${esc(m.id)}" aria-label="${esc(m.nombre)} activa"></button></div>`).join("")}
      </div>

      <h3>Fotos de comprobantes</h3>
      <div class="segmentos" role="radiogroup" aria-label="Días que se guardan las fotos">
        ${[7, 15, 30].map((d) => `<button type="button" role="radio" data-dias-fotos="${d}" aria-checked="${S.diasFotos === d}">${d} días</button>`).join("")}
      </div>
      <p class="nota">Pasado ese tiempo las fotos se borran solas de este celular. Son datos personales de los clientes (Ley 1581 de 2012).</p>

      <h3>Copia de seguridad</h3>
      <div class="grupo">
        <div class="opcion"><span>Última copia exportada</span><b>${esc(ultima)}</b></div>
        <div class="opcion"><span>Datos protegidos en este celular${S.persistente ? "" : `<small class="nota">El navegador podría borrarlos si se llena la memoria. Instala la app en la pantalla de inicio (menú del navegador → Instalar app) y ábrela desde ahí.</small>`}</span><b class="${S.persistente ? "si" : "no"}">${S.persistente ? "Sí" : "No"}</b></div>
      </div>
      <div class="acciones">
        <button type="button" class="btn principal" id="exportar">Guardar copia cifrada</button>
        <label class="btn archivo">Importar copia<input type="file" accept=".json,application/json" id="input-importar"></label>
      </div>
      <p class="nota">La copia lleva pedidos, pagos y ajustes, cifrada con una clave que eliges al exportar. Puedes incluir las fotos o no. Guárdala fuera del celular, por ejemplo en Drive. Importar reemplaza los datos de este celular; lo de antes queda 7 días en una copia automática.</p>
      ${S.respaldos.length ? `<p class="etq">Copias automáticas (se borran a los 7 días)</p>
      <div class="grupo">${S.respaldos.map((r) => `<div class="opcion"><span>${esc(r.motivo)}<small class="nota">${fecha(r.creado)}, ${hora(r.creado)}, ${plural(r.pedidos.length, "pedido", "pedidos")}</small></span>
        <button type="button" class="mini" data-bajar-respaldo="${Number(r.id)}">Descargar</button></div>`).join("")}</div>` : ""}

      <h3>Seguridad</h3>
      <div class="grupo">
        <div class="opcion"><span>Bloqueo de la caja</span><b>15 min sin uso</b></div>
        <div class="opcion"><span>Ajustes y Cierre</span><b>Piden el PIN tras 5 min</b></div>
        <div class="opcion"><span>PIN equivocado 5 veces</span><b>Espera 30 s, 2 min, 10 min</b></div>
      </div>

      <h3>Datos y privacidad</h3>
      <div class="grupo">
        <div class="opcion"><span>Restaurante</span><b>${esc(C.restaurante.nombre)}</b></div>
        <div class="opcion"><span>Envío a domicilio</span><b>${ENVIO ? fmt(ENVIO) : "No se cobra"}</b></div>
        <div class="opcion"><span>Dónde se guardan los datos</span><b>${DB.persistente ? "En este celular" : "Solo mientras esté abierta"}</b></div>
      </div>
      <p class="nota">Nombre, logo, color, menú, cuentas y envío se cambian en el archivo de configuración (js/config.js).</p>

      <h3>Novedades${VERSION ? ` de la versión ${esc(VERSION.numero)}` : ""}</h3>
      ${VERSION && VERSION.novedades.length ? `<ul class="novedades">${VERSION.novedades.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : `<p class="nota">Sin novedades anotadas.</p>`}

      <h3>Ayuda</h3>
      <button type="button" class="btn ancho" id="reportar">Reportar un problema</button>
      <p class="nota">${C.soporteWhatsApp ? "Abre WhatsApp con un mensaje para soporte" : "Copia un mensaje para soporte"}: versión, celular y los últimos errores técnicos. No lleva ventas, nombres ni datos de clientes. Lo revisas antes de enviarlo.</p>

      ${MODO_DEMO ? `<h3>Demostración</h3>
      <button type="button" class="btn peligro ancho" id="reiniciar">Volver a los datos de ejemplo</button>
      <p class="nota">Quita todos los pedidos de ejemplo, también los hechos a mano, y carga otra vez los de ejemplo.</p>` : ""}`;
  }

  async function guardarListas() {
    const estado = {};
    S.cajeros.filter((c) => esCajeroDeConfig(c.id)).forEach((c) => { estado[c.id] = c.activo; });
    await DB.fijarAjuste("cajerosEstado", estado);
    await DB.fijarAjuste("cajeros", S.cajeros.filter((c) => !esCajeroDeConfig(c.id)).map(({ id, nombre, activo }) => ({ id, nombre, activo })));
    const cu = {};
    S.cuentas.forEach((m) => { cu[m.id] = m.activo; });
    await DB.fijarAjuste("cuentasActivas", cu);
  }

  async function agregarCajero(nombre) {
    let id = nombre.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w]+/g, "-");
    while (S.cajeros.some((c) => c.id === id) || (C.cajeros || []).some((c) => c.id === id)) id += "-2";
    const cred = await crearPin({ titulo: `Crea el PIN de ${nombre}`, sub: "4 dígitos. Solo esa persona debe saberlo." });
    if (!cred) return false;
    S.pines.cajeros[id] = cred;
    await guardarPines();
    S.cajeros.push({ id, nombre, activo: true });
    await guardarListas();
    return true;
  }

  async function cambiarPinCajero(id) {
    const c = cajero(id);
    const cred = await crearPin({ titulo: `Nuevo PIN de ${c.nombre}`, sub: "4 dígitos." });
    if (!cred) return;
    S.pines.cajeros[id] = cred;
    await guardarPines();
    toast(`PIN de ${c.nombre} guardado.`);
  }

  // =====================================================
  // Copias: exportar, importar y respaldos automáticos
  // =====================================================
  // Lo que va en una copia: pedidos y ajustes, nunca los PIN (ni en texto ni cifrados) ni el bloqueo.
  const ajustesParaCopia = (ajustes) => ajustes
    .filter((a) => a && a.clave && !AJUSTES_LOCALES.includes(a.clave) && a.clave !== "ultimaExportacion")
    .map((a) => a.clave === "cajerosExtra" && Array.isArray(a.valor) // formato 2: tenía el PIN en texto
      ? { clave: a.clave, valor: a.valor.map(({ pin, ...resto }) => resto) } : a);

  function descargar(datos, nombre) {
    const blob = new Blob([JSON.stringify(datos)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = nombre;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // ----- Cifrado de copias (10.6): AES-GCM con llave PBKDF2-SHA256 (600.000 vueltas, sal al azar) -----
  async function llaveCopia(clave, sal, it) {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(clave), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: it }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  async function cifrarCopia(datos, clave) {
    const sal = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const k = await llaveCopia(clave, sal, ITER_COPIA);
    const c = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(JSON.stringify(datos)));
    return { app: "CajaClara", formato: datos.formato, exportado: datos.exportado,
      cifrado: { alg: "AES-GCM-256", kdf: "PBKDF2-SHA256", it: ITER_COPIA, sal: aB64(sal), iv: aB64(iv) }, datos: aB64(new Uint8Array(c)) };
  }
  async function descifrarCopia(sobre, clave) {
    const z = sobre.cifrado;
    if (!z || z.alg !== "AES-GCM-256" || z.kdf !== "PBKDF2-SHA256" || !Number.isInteger(z.it) || z.it < 100000 || z.it > 5000000) throw new Error("formato");
    const k = await llaveCopia(clave, deB64(z.sal), z.it);
    const txt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: deB64(z.iv) }, k, deB64(sobre.datos));
    return JSON.parse(new TextDecoder().decode(txt));
  }

  /*
   * Ventana para escribir la clave de una copia.
   *  repetir: pide la clave dos veces (al exportar).  fotos: cuántas fotos hay (muestra la casilla).
   *  verificar(clave): async, devuelve un texto de error o nada (al abrir una copia).
   * Devuelve { clave, fotos } o null si cancelan.
   */
  function pedirClave({ titulo, texto, si, repetir = false, fotos = 0, verificar = null }) {
    return new Promise((ok) => {
      const m = $("#clave"), f = $("#form-clave"), c1 = $("#clave-1"), c2 = $("#clave-2"), err = $("#clave-error");
      $("#clave-titulo").textContent = titulo;
      $("#clave-texto").textContent = texto;
      $("#clave-si").textContent = si;
      $("#clave-2-et").hidden = !repetir;
      $("#clave-aviso").hidden = !repetir;
      $("#clave-fotos-et").hidden = !fotos;
      $("#clave-fotos").checked = false;
      $("#clave-fotos-txt").textContent = `Incluir las fotos de comprobantes (${fotos})`;
      c1.value = ""; c2.value = ""; err.textContent = "";
      c1.autocomplete = repetir ? "new-password" : "current-password";
      m.hidden = false;
      c1.focus();
      const fin = (v) => { m.hidden = true; f.onsubmit = null; $("#clave-no").onclick = null; c1.value = ""; c2.value = ""; ok(v); };
      $("#clave-no").onclick = () => fin(null);
      f.onsubmit = async (e) => {
        e.preventDefault();
        const clave = c1.value;
        if (repetir && clave.length < 10) { err.textContent = "La clave debe tener 10 caracteres o más."; return c1.focus(); }
        if (repetir && clave !== c2.value) { err.textContent = "Las dos claves no son iguales."; return c2.focus(); }
        if (!clave) return c1.focus();
        if (verificar) {
          $("#clave-si").disabled = true; err.textContent = "Abriendo la copia…";
          const malo = await verificar(clave);
          $("#clave-si").disabled = false;
          if (malo) { err.textContent = malo; c1.select(); return; }
        }
        fin({ clave, fotos: !!fotos && $("#clave-fotos").checked });
      };
    });
  }

  async function copiaActual(conFotos) {
    const datos = {
      app: "CajaClara",
      formato: FORMATO,
      exportado: new Date().toISOString(),
      restaurante: C.restaurante.nombre,
      pedidos: await DB.todos("pedidos"),
      ajustes: ajustesParaCopia(await DB.todos("ajustes"))
    };
    if (conFotos) {
      datos.fotos = [];
      for (const f of await DB.todos("fotos")) {
        datos.fotos.push({ id: f.id, pedidoId: f.pedidoId, creado: f.creado, tipo: f.blob.type, datos: aB64(new Uint8Array(await f.blob.arrayBuffer())) });
      }
    }
    return datos;
  }
  const sello = () => { const d = new Date(); return `${claveFecha(d)}-${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`; };

  async function exportarCopia() {
    if (!hayCifrado()) return toast("Este navegador no permite cifrar. Abre la app con https.");
    const nFotos = (await DB.todos("fotos")).length;
    const r = await pedirClave({
      titulo: "Exportar copia cifrada",
      texto: "La copia queda cifrada con una clave que eliges tú, de 10 caracteres o más. Sin la clave nadie la puede leer.",
      si: "Exportar copia", repetir: true, fotos: nFotos
    });
    if (!r) return;
    toast("Cifrando la copia…");
    const nombre = `cajaclara-copia-${sello()}.json`;
    const datos = await cifrarCopia(await copiaActual(r.fotos), r.clave);
    const marcar = async (como) => {
      S.ultimaExportacion = Date.now();
      await DB.fijarAjuste("ultimaExportacion", S.ultimaExportacion);
      avisoEncogido = false;
      render();
      toast(como + (r.fotos ? " Lleva las fotos." : ""));
    };
    const archivo = new File([JSON.stringify(datos)], nombre, { type: "application/json" });
    if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
      const compartir = async () => {
        try {
          await navigator.share({ files: [archivo], title: "Copia de CajaClara", text: "Copia cifrada de la caja. Se abre con la clave del dueño." });
          await marcar("Copia enviada.");
        } catch (e) {
          if (e && e.name === "AbortError") return toast("No se envió la copia.", [{ texto: "Descargarla", fn: () => { descargar(datos, nombre); marcar("Copia descargada. Pásala a Drive o al correo."); } }]);
          // El cifrado tardó y el navegador ya no deja compartir sin un toque nuevo.
          toast("Copia lista.", [{ texto: "Enviar", fn: compartir }, { texto: "Descargar", fn: () => { descargar(datos, nombre); marcar("Copia descargada. Pásala a Drive o al correo."); } }]);
        }
      };
      return compartir();
    }
    descargar(datos, nombre);
    await marcar("Copia descargada. Pásala a Drive o al correo del dueño.");
  }

  // ----- 15. Reportar un problema: texto técnico, sin datos del negocio -----
  const VERSION = window.VERSION && Array.isArray(window.VERSION.novedades) ? window.VERSION : null;
  function celular() {
    const ua = navigator.userAgent;
    const so = (ua.match(/Android [\d.]+/) || ua.match(/(iPhone|iPad); CPU OS [\d_]+/) || ua.match(/Windows NT [\d.]+|Mac OS X [\d_]+|Linux/) || ["?"])[0].replace(/_/g, ".");
    const modelo = (ua.match(/Android [\d.]+; ([^;)]+)/) || [])[1] || "";
    const nav = (ua.match(/(SamsungBrowser|Edg|OPR|Firefox|CriOS|Chrome|Version)\/[\d]+/) || ["?"])[0].replace("Version", "Safari");
    return `${so}${modelo && modelo !== "K" ? " · " + modelo : ""} · ${nav}`;
  }
  async function textoReporte() {
    let espacio = "?";
    try {
      const e = await navigator.storage.estimate();
      espacio = `${(e.usage / 1048576).toFixed(1)} MB de ${(e.quota / 1048576 / 1024).toFixed(1)} GB`;
    } catch (e) { /* sin estimate */ }
    const errores = window.ERRORES ? ERRORES.leer() : [];
    return [
      "Reporte de CajaClara",
      `Versión: ${VERSION ? VERSION.numero : "?"}`,
      `Sitio: ${C.sitio}`,
      `Celular: ${celular()}`,
      `Pantalla: ${screen.width}x${screen.height}, letra ${Math.round(parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 * 100)} %`,
      `Instalada: ${matchMedia("(display-mode: standalone)").matches ? "sí" : "no"}`,
      `Espacio usado: ${espacio}`,
      `Datos protegidos: ${S.persistente ? "sí" : "no"}`,
      `Sin internet ahora: ${navigator.onLine ? "no" : "sí"}`,
      "",
      errores.length ? `Últimos errores (${errores.length}):` : "Sin errores registrados.",
      ...errores.slice().reverse().map((x) => `- ${x.fecha} v${x.version} ${x.archivo}:${x.linea} ${x.msg}`),
      "",
      "Qué pasó (escríbelo aquí):"
    ].join("\n");
  }
  async function reportarProblema() {
    const texto = await textoReporte();
    const num = String(C.soporteWhatsApp || "").replace(/\D/g, "");
    if (num.length >= 10) {
      const a = document.createElement("a");
      a.href = `https://wa.me/${num}?text=${encodeURIComponent(texto)}`;
      a.target = "_blank"; a.rel = "noopener noreferrer";
      document.body.append(a); a.click(); a.remove();
      return;
    }
    copiarReporte(texto);
  }
  async function copiarReporte(texto) {
    texto = texto || await textoReporte();
    try { await navigator.clipboard.writeText(texto); toast("Reporte copiado. Pégalo en un mensaje a soporte."); }
    catch (e) { await preguntar({ titulo: "Reporte para soporte", texto, si: "Listo", no: "Cerrar" }); }
  }

  // Copia automática dentro del celular (almacén "respaldos"): las últimas 5, y ninguna de más de 7 días.
  async function guardarRespaldo(motivo, formato, pedidos, ajustes) {
    // El formato 2 guardaba PIN en texto (cajerosExtra): en el respaldo se quitan.
    ajustes = ajustes.map((a) => a.clave === "cajerosExtra" && Array.isArray(a.valor) ? { clave: a.clave, valor: a.valor.map(({ pin, ...r }) => r) } : a)
      .filter((a) => a.clave !== "pines");
    await DB.guardar("respaldos", { creado: Date.now(), motivo, formato, pedidos, ajustes });
    const todos = (await DB.todos("respaldos")).sort((a, b) => b.creado - a.creado);
    for (const r of todos.slice(RESPALDOS_GUARDADOS)) await DB.borrar("respaldos", r.id);
  }

  async function bajarRespaldo(id) {
    const r = await DB.leer("respaldos", id);
    if (!r || !hayCifrado()) return;
    const c = await pedirClave({ titulo: "Descargar copia automática", texto: "Se descarga cifrada con la clave que elijas, de 10 caracteres o más.", si: "Descargar", repetir: true });
    if (!c) return;
    const datos = { app: "CajaClara", formato: r.formato, exportado: new Date(r.creado).toISOString(), restaurante: C.restaurante.nombre,
      respaldoAutomatico: r.motivo, pedidos: r.pedidos, ajustes: ajustesParaCopia(r.ajustes) };
    descargar(await cifrarCopia(datos, c.clave), `cajaclara-respaldo-${claveFecha(new Date(r.creado))}-${r.id}.json`);
    toast("Copia descargada. Para recuperarla, usa Importar copia.");
  }

  const ctxMigrar = () => ({ config: C, jornadaDe, crearCredencial: hayCifrado() ? crearCredencial : null });

  // Importar: tamaño máximo, clave si viene cifrada, formato, y CADA registro pasa por DB.validar.
  // Si un solo dato no cuadra, se rechaza el archivo entero y no se toca nada.
  const avisar = (titulo, texto) => preguntar({ titulo, texto, si: "Entendido", no: "Cerrar" });
  async function importarCopia(file) {
    if (file.size > MAX_COPIA) return avisar("No se importó", "El archivo pesa más de 20 MB: no es una copia de CajaClara. Tus datos no se tocaron.");
    let datos;
    try { datos = JSON.parse(await file.text()); } catch (e) { return toast("Ese archivo no es una copia de CajaClara."); }
    if (!datos || typeof datos !== "object" || datos.app !== "CajaClara") return toast("Ese archivo no es una copia de CajaClara.");
    if (datos.cifrado) {
      if (!hayCifrado()) return toast("Este navegador no puede abrir copias cifradas. Abre la app con https.");
      const sobre = datos;
      const r = await pedirClave({
        titulo: "Abrir copia cifrada", texto: "Escribe la clave con la que se exportó esta copia.", si: "Abrir copia",
        verificar: async (clave) => { try { datos = await descifrarCopia(sobre, clave); return null; } catch (e) { return "Esa clave no abre la copia. Revisa mayúsculas y espacios."; } }
      });
      if (!r) return;
    }
    if (!datos || datos.app !== "CajaClara" || !Array.isArray(datos.pedidos) || !Array.isArray(datos.ajustes)) return toast("Ese archivo no es una copia de CajaClara.");
    const f = datos.formato;
    if (!Number.isInteger(f) || f < 1) return avisar("No se importó", "No se reconoce el formato de esta copia. Tus datos no se tocaron.");
    if (f > FORMATO) return avisar("Copia de una versión más nueva", `Esta copia tiene el formato ${f} y esta app lee hasta el ${FORMATO}. Actualiza la app (ábrela con internet) y vuelve a intentarlo. Tus datos no se tocaron.`);

    // Convertir al formato actual (si es vieja) y revisar todo ANTES de tocar nada.
    let conv, ajustes, fotos = null;
    try {
      const limpios = datos.ajustes.filter((a) => a && typeof a === "object" && typeof a.clave === "string" && !AJUSTES_LOCALES.includes(a.clave));
      conv = await MIGRAR.convertir({ pedidos: datos.pedidos, ajustes: limpios }, f, ctxMigrar());
      ajustes = conv.ajustes.filter((a) => !AJUSTES_LOCALES.includes(a.clave));
      ajustes.push({ clave: "ultimaExportacion", valor: Date.parse(datos.exportado) || Date.now() });
      conv.pedidos.forEach((p) => DB.validar("pedidos", p));
      if (new Set(conv.pedidos.map((p) => p.id)).size !== conv.pedidos.length) throw new Error("hay dos pedidos con el mismo id");
      ajustes.forEach((a) => DB.validar("ajustes", a));
      if (datos.fotos != null) {
        if (!Array.isArray(datos.fotos) || datos.fotos.length > 5000) throw new Error("fotos");
        fotos = datos.fotos.map((x) => ({ id: x.id, pedidoId: x.pedidoId, creado: x.creado, blob: new Blob([deB64(String(x.datos))], { type: String(x.tipo) }) }));
        fotos.forEach((x) => DB.validar("fotos", x));
      }
    } catch (e) {
      return avisar("No se importó", `La copia tiene un dato que no es válido (${e.name === "DatoInvalido" ? e.message : "formato dañado"}). No se importó nada y tus datos no se tocaron.`);
    }
    const pinesImportados = conv.ajustes.find((a) => a.clave === "pines"); // de cajerosExtra viejos (formato 2)

    const ok = await preguntar({
      titulo: "¿Importar esta copia?",
      texto: `Copia del ${fecha(Date.parse(datos.exportado) || Date.now())} con ${plural(conv.pedidos.length, "pedido", "pedidos")}${fotos ? ` y ${plural(fotos.length, "foto", "fotos")}` : ""}. Reemplaza los pedidos y ajustes de este celular. Lo de ahora queda en una copia automática por 7 días (Ajustes). Los PIN de este celular se conservan.`,
      si: "Sí, importar", no: "Cancelar"
    });
    if (!ok) return;
    await guardarRespaldo("Antes de importar una copia", FORMATO, await DB.todos("pedidos"), await DB.todos("ajustes"));
    await DB.lote({ vaciarPedidos: true, vaciarAjustesSalvo: AJUSTES_LOCALES, pedidos: conv.pedidos, ajustes, fotos });
    if (pinesImportados) { // solo agrega PIN de cajeros que este celular no tenga
      for (const [id, cred] of Object.entries(pinesImportados.valor.cajeros || {})) if (!S.pines.cajeros[id]) S.pines.cajeros[id] = cred;
      await guardarPines();
    }
    await cargarAjustes();
    await cargarTodo();
    render();
    toast(`Copia importada: ${plural(conv.pedidos.length, "pedido", "pedidos")}.`);
  }

  // =====================================================
  // Carga de datos
  // =====================================================
  async function cargarTodo() {
    S.jornada = jornadaActual();
    S.todos = await DB.todos("pedidos");
    S.bancoPor = {};
    for (const j of nochesConDatos()) for (const g of ["real", "demo"]) S.bancoPor[bancoClave(j, g)] = await DB.ajuste(bancoClave(j, g), {});
    S.ultimaExportacion = await DB.ajuste("ultimaExportacion", null);
    S.primerUso = await DB.ajuste("primerUso", null);
    S.respaldos = (await DB.todos("respaldos")).sort((a, b) => b.creado - a.creado);
  }

  // Modo demo: cajeros de config.js (PIN de prueba) + los agregados en la app.
  // Uso real: solo los cajeros creados en la app, con PIN cifrado.
  async function cargarAjustes() {
    const estado = await DB.ajuste("cajerosEstado", {});
    const propios = await DB.ajuste("cajeros", []);
    S.pines = await DB.ajuste("pines", { dueno: null, cajeros: {} });
    S.pines.cajeros = S.pines.cajeros || {};
    S.cajeros = [
      ...(MODO_DEMO ? (C.cajeros || []).map(({ id, nombre, activo }) => ({ id, nombre, activo: estado[id] ?? activo !== false })) : []),
      ...propios.filter((e) => !esCajeroDeConfig(e.id)).map(({ id, nombre, activo }) => ({ id, nombre, activo: activo !== false }))
    ];
    const cu = await DB.ajuste("cuentasActivas", {});
    S.cuentas = C.cuentas.map((m) => ({ ...m, activo: cu[m.id] ?? m.activo !== false }));
    S.ultimoCajero = await DB.ajuste("ultimoCajero", null);
    S.vistaCompacta = (await DB.ajuste("vistaCompacta", false)) === true;
    const dias = await DB.ajuste("diasFotos", null);
    const base = [7, 15, 30].includes(C.diasRetencionFotos) ? C.diasRetencionFotos : 30;
    S.diasFotos = [7, 15, 30].includes(dias) ? dias : base;
  }

  // Borra fotos de comprobantes más viejas que los días elegidos en Ajustes (Ley 1581)
  // y las copias automáticas internas de más de 7 días.
  async function purgarFotos() {
    const limite = Date.now() - S.diasFotos * DIA;
    for (const f of await DB.todos("fotos")) if (f.creado < limite) await DB.borrar("fotos", f.id);
    // Copias automáticas internas: se borran a los 7 días.
    const limiteR = Date.now() - DIAS_RESPALDO * DIA;
    for (const r of await DB.todos("respaldos")) if (r.creado < limiteR) await DB.borrar("respaldos", r.id);
  }

  // Quita solo pedidos marcados demo: true (DB.borrarPedidoDemo lo vuelve a revisar).
  async function quitarPedidosDemo(lista) {
    for (const p of lista) {
      if (p.demo !== true) continue;
      await DB.borrarPedidoDemo(p.id);
      if (p.pago && p.pago.fotoId != null) await DB.borrar("fotos", p.pago.fotoId);
    }
    for (const a of await DB.todos("ajustes")) if (a.clave.startsWith("banco-demo:")) await DB.borrar("ajustes", a.clave);
  }

  const conCandado = async (nombre, tarea) => {
    try { if (navigator.locks) return await navigator.locks.request(nombre, tarea); } catch (e) { /* sin candados */ }
    return tarea();
  };

  // Punto 2: el ejemplo solo se carga si en el celular NO hay ningún pedido real (sin demo: true).
  // Con datosDemo: false, los pedidos de ejemplo que hayan quedado se quitan.
  async function asegurarDemo() {
    await conCandado(ID + "-demo", async () => {
      const todos = await DB.todos("pedidos");
      const demo = todos.filter((p) => p.demo === true);
      if (!MODO_DEMO) { if (demo.length) await quitarPedidosDemo(demo); return; }
      if (todos.some((p) => p.demo !== true)) return; // hay pedidos reales: nunca se mezcla el ejemplo
      const j = jornadaActual();
      const versionVieja = (await DB.ajuste("demoVersion", 1)) !== DEMO.version;
      if (todos.some((p) => p.jornada === j) && !versionVieja) return;
      await quitarPedidosDemo(demo);
      await DEMO.cargar({ jornada: j, productoPorId, envio: ENVIO, textoPago: (partes) => partesTxt({ partes }) });
      await DB.fijarAjuste("demoVersion", DEMO.version);
    });
  }

  async function cambioDeJornada() {
    await asegurarDemo();
    await cargarTodo();
    S.cierreJornada = null; S.cierreGrupo = null;
  }

  // Punto 1: migración al abrir. Nunca se vacía la base: se guarda un respaldo en el celular
  // y los datos se convierten al formato nuevo en una sola transacción.
  async function migrarDatos() {
    await conCandado(ID + "-migrar", async () => {
      const pedidos = await DB.todos("pedidos");
      const ajustes = await DB.todos("ajustes");
      const desde = MIGRAR.formatoDe(pedidos, ajustes);
      if (desde === FORMATO) {
        if (!ajustes.some((a) => a.clave === "esquema")) await DB.fijarAjuste("esquema", FORMATO);
        return;
      }
      if (desde > FORMATO) { S.formatoNuevo = desde; return; } // datos de una versión más nueva: no se tocan
      await guardarRespaldo(`Antes de actualizar los datos (formato ${desde} → ${FORMATO})`, desde, pedidos, ajustes);
      const conv = await MIGRAR.convertir({ pedidos, ajustes }, desde, ctxMigrar());
      const quedan = new Set(conv.ajustes.map((a) => a.clave));
      try {
        // lote() valida cada registro: si uno no cuadra no se escribe nada y los datos quedan como estaban.
        await DB.lote({
          pedidos: conv.pedidos,
          ajustes: conv.ajustes,
          borrarAjustes: ajustes.map((a) => a.clave).filter((k) => !quedan.has(k))
        });
        S.migrado = { desde, pedidos: conv.pedidos.length };
      } catch (e) { S.migracionFallida = e.message; }
    });
  }

  // ----- Primera apertura en uso real: PIN del dueño y cajeros -----
  // Si el PIN del dueño ya existía (no se creó ahora), se pide antes de crear PIN de cajeros.
  async function autorizarInicio() {
    if (S.vista !== "inicio" || S.inicioAutorizado) return true;
    if (!await pinDueno("Para crear los PIN de los cajeros")) return false;
    S.inicioAutorizado = true;
    return true;
  }
  function renderInicio() {
    const duenoListo = !!S.pines.dueno;
    const conPin = S.cajeros.filter((c) => c.activo && tienePin(c.id));
    $("#inicio").innerHTML = `
      <h2 class="titulo">Bienvenido a CajaClara</h2>
      <p class="ayuda">Antes de empezar, crea los PIN. Se guardan cifrados en este celular: no van en el código de la app ni en las copias de seguridad.</p>
      <div class="inicio-paso ${duenoListo ? "hecho" : ""}">
        <h3>1. PIN del dueño</h3>
        <p class="nota">Con él se entra a Ajustes.</p>
        ${duenoListo ? `<p class="listo">PIN del dueño creado.</p>` : `<button type="button" class="btn principal ancho" id="crear-pin-dueno">Crear PIN del dueño</button>`}
      </div>
      <div class="inicio-paso ${conPin.length ? "hecho" : ""}">
        <h3>2. Cajeros</h3>
        <p class="nota">Cada cajero confirma pagos, anula y deshace con su propio PIN.</p>
        ${S.cajeros.length ? `<div class="grupo">${S.cajeros.map((c) => `<div class="opcion"><span>${esc(c.nombre)}</span><span class="acc">${tienePin(c.id)
          ? `<span class="listo">PIN listo</span>` : `<span class="sin-pin">Sin PIN</span><button type="button" class="mini" data-cambiar-pin="${esc(c.id)}" ${duenoListo ? "" : "disabled"}>Crear PIN</button>`}</span></div>`).join("")}</div>` : ""}
        <form class="agregar" id="form-cajero">
          <input id="nuevo-cajero" placeholder="Nombre del cajero" maxlength="30" autocomplete="off" aria-label="Nombre del nuevo cajero" ${duenoListo ? "" : "disabled"}>
          <button type="submit" class="btn" ${duenoListo ? "" : "disabled"}>Agregar</button>
        </form>
      </div>
      <button type="button" class="btn principal ancho" id="terminar-inicio" ${duenoListo && conPin.length ? "" : "disabled"}>Empezar a usar la app</button>`;
  }

  // =====================================================
  // Eventos
  // =====================================================
  document.addEventListener("click", async (e) => {
    const t = e.target.closest("button, a");
    if (!t || t.closest("#teclado")) return;
    const d = t.dataset;
    if (d.desbloquear) return desbloquear(d.desbloquear);
    if (SESION.bloqueada) return;
    if (t.id === "aviso-copia-luego") { avisoEncogido = true; return renderAvisoCopia(); }
    if (t.id === "aviso-copia-si") { if (!duenoVigente() && !await pinDueno("Para guardar una copia")) return; SESION.duenoHasta = Date.now() + INACTIVO_DUENO; return exportarCopia(); }
    if (t.id === "reportar") return reportarProblema();
    if (t.id === "copiar-reporte") return copiarReporte();
    if (d.vista) return irA(d.vista);
    if (d.cat != null) return irACategoria(+d.cat);
    if (t.id === "limpiar-busqueda" || t.id === "borrar-busqueda") { S.busqueda = ""; $("#buscar-prod").value = ""; aplicarBusqueda(); $("#buscar-prod").focus(); return; }
    if (d.prod) return cambiarCantidad(d.prod, 1);
    if (d.mas) return cambiarCantidad(d.mas, 1);
    if (d.menos) return cambiarCantidad(d.menos, -1);
    if (d.destino) { S.destino = d.destino; if (d.destino !== "mesa") S.mesa = null; return renderCarrito(); }
    if (d.mesa) { S.mesa = +d.mesa; return renderCarrito(); }
    if (t.id === "ver-lineas") { S.lineasAbiertas = !S.lineasAbiertas; return renderCarrito(); }
    if (t.id === "guardar") return guardarPedido();
    if (t.id === "cancelar-agregar") { S.agregarA = null; S.carrito.clear(); S.lineasAbiertas = false; return render(); }
    if (d.pedido) return abrirPedido(+d.pedido);
    if (d.par) { const ps = d.par.split(",").map((x) => porId(+x)); if (ps.every((p) => p && p.estado === "pendiente")) abrirPago(ps); return; }
    if (t.id === "hoja-cerrar") return cerrarHoja();

    // Hoja de cobro
    if (d.cuenta && S.pago) { S.pago.cuenta = d.cuenta; if (S.pago.cuenta2 === d.cuenta) S.pago.cuenta2 = null; pintarDividir(); return pintarPago(); }
    if (d.cuenta2 && S.pago) { S.pago.cuenta2 = d.cuenta2; return pintarPago(); }
    if (t.id === "btn-dividir" && S.pago) { S.pago.dividido = true; pintarDividir(); pintarPago(); return $("#monto1").focus(); }
    if (t.id === "btn-no-dividir" && S.pago) { S.pago.dividido = false; S.pago.monto1 = 0; S.pago.cuenta2 = null; pintarDividir(); return pintarPago(); }
    if (d.cajero && S.pago) { S.pago.cajero = d.cajero; return pintarPago(); }
    if (t.id === "quitar-foto" && S.pago) { S.pago.foto = null; return pintarPago(); }
    if (t.id === "confirmar") return confirmarPago();
    if (d.agregar) { S.agregarA = +d.agregar; S.carrito.clear(); S.lineasAbiertas = false; cerrarHoja(); return irA("nuevo"); }
    if (d.anular) return abrirAnular(+d.anular);
    if (d.deshacer) return abrirDeshacer(+d.deshacer);

    // Anular / deshacer
    if (d.motivo && S.accion) { S.accion.motivo = d.motivo; $("#motivo").value = d.motivo; return pintarAccion(); }
    if (d.cajeroAcc && S.accion) { S.accion.cajero = d.cajeroAcc; return pintarAccion(); }
    if (t.id === "confirmar-accion") return confirmarAccion();

    // Cierre
    if (d.grupo) { S.cierreGrupo = d.grupo; return renderCierre(); }
    if (t.id === "copiar") {
      try { await navigator.clipboard.writeText(textoCierre()); toast("Cierre copiado. Pégalo en WhatsApp."); }
      catch (err) { toast("No se pudo copiar. Usa el botón de WhatsApp."); }
      return;
    }

    // Ajustes
    if (d.swCajero) {
      const c = S.cajeros.find((x) => x.id === d.swCajero);
      if (c.activo && S.cajeros.filter((x) => x.activo).length === 1) return toast("Debe quedar al menos un cajero activo.");
      c.activo = !c.activo; await guardarListas(); return renderAjustes();
    }
    if (d.swCuenta) {
      const m = S.cuentas.find((x) => x.id === d.swCuenta);
      if (m.activo && S.cuentas.filter((x) => x.activo).length === 1) return toast("Debe quedar al menos una cuenta activa.");
      m.activo = !m.activo; await guardarListas(); return renderAjustes();
    }
    if (t.id === "sw-compacta") {
      S.vistaCompacta = !S.vistaCompacta;
      await DB.fijarAjuste("vistaCompacta", S.vistaCompacta);
      toast(S.vistaCompacta ? "Vista compacta activada en este celular." : "Vista con fichas activada en este celular.");
      return renderAjustes();
    }
    if (t.id === "exportar") return exportarCopia();
    if (d.diasFotos) {
      S.diasFotos = +d.diasFotos;
      await DB.fijarAjuste("diasFotos", S.diasFotos);
      await purgarFotos();
      toast(`Las fotos se guardan ${S.diasFotos} días.`);
      return renderAjustes();
    }
    if (t.id === "ver-portada") return window.PORTADA && PORTADA.mostrar();
    if (d.bajarRespaldo) return bajarRespaldo(+d.bajarRespaldo);
    if (d.cambiarPin) { if (!await autorizarInicio()) return; await cambiarPinCajero(d.cambiarPin); return render(); }
    if (t.id === "cambiar-pin-dueno") {
      const cred = await crearPin({ titulo: "Nuevo PIN del dueño", sub: "4 dígitos." });
      if (cred) { S.pines.dueno = cred; await guardarPines(); toast("PIN del dueño guardado."); }
      return;
    }
    if (t.id === "crear-pin-dueno") {
      const cred = await crearPin({ titulo: "Crea el PIN del dueño", sub: "4 dígitos. No lo compartas con los cajeros." });
      if (cred) { S.pines.dueno = cred; S.inicioAutorizado = true; await guardarPines(); }
      return renderInicio();
    }
    if (t.id === "terminar-inicio") { if (!faltaConfigInicial()) { toast("Listo. Ya puedes tomar pedidos."); return irA("nuevo"); } return; }
    if (t.id === "reiniciar") {
      if (!MODO_DEMO) return;
      if (!await pinDueno("Para volver a los datos de ejemplo")) return;
      const ok = await preguntar({ titulo: "¿Volver a los datos de ejemplo?", texto: "El demo queda como nuevo: se quitan todos los pedidos de ejemplo (también los hechos a mano), los cajeros agregados y los ajustes cambiados.", si: "Sí, reiniciar", no: "Cancelar" });
      if (!ok) return;
      await conCandado(ID + "-demo", async () => {
        await quitarPedidosDemo(await DB.todos("pedidos"));
        // Ajustes del demo a como venían. Se conservan el formato y, si los hubiera, valores de pedidos reales.
        for (const a of await DB.todos("ajustes")) if (a.clave !== "esquema" && !a.clave.startsWith("banco:")) await DB.borrar("ajustes", a.clave);
        for (const r of await DB.todos("respaldos")) await DB.borrar("respaldos", r.id);
        await DB.fijarAjuste("primerUso", Date.now());
        await DEMO.cargar({ jornada: jornadaActual(), productoPorId, envio: ENVIO, textoPago: (partes) => partesTxt({ partes }) });
        await DB.fijarAjuste("demoVersion", DEMO.version);
      });
      S.carrito.clear(); S.agregarA = null; S.cierreGrupo = null; S.cierreJornada = null; SESION.duenoHasta = 0;
      await cargarAjustes(); await cargarTodo();
      toast("Datos de ejemplo cargados.");
      return irA("pedidos");
    }
  });

  $("#velo").addEventListener("click", cerrarHoja);
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("#modal").hidden) $("#modal-no").click(); else if (!$("#hoja").hidden) cerrarHoja();
  });

  document.addEventListener("change", async (e) => {
    const el = e.target;
    if (el.id === "input-foto" && S.pago && el.files[0]) {
      const P = S.pago;
      const blob = await comprimir(el.files[0]);
      if (S.pago === P) { P.foto = blob; pintarPago(); }
    }
    if (el.id === "input-importar" && el.files[0]) { await importarCopia(el.files[0]); el.value = ""; }
    if (el.id === "sel-noche") { S.cierreJornada = el.value === S.jornada ? null : el.value; S.cierreGrupo = null; renderCierre(); }
  });

  document.addEventListener("input", (e) => {
    const el = e.target;
    if (el.id === "monto" || el.id === "monto1" || el.dataset.banco) {
      const dg = soloDigitos(el.value);
      el.value = dg ? fmt(+dg) : "";
    }
    if (el.id === "monto") renderBuscar();
    if (el.id === "buscar-prod") { S.busqueda = el.value; aplicarBusqueda(); window.scrollTo(0, 0); }
    if (el.id === "monto1" && S.pago) { S.pago.monto1 = +soloDigitos(el.value) || 0; pintarPago(); }
    if (el.id === "motivo" && S.accion) { S.accion.motivo = el.value; pintarAccion(); }
    if (el.dataset.banco) {
      const J = S.jornada;
      const g = el.dataset.grupoBanco;
      const clave = bancoClave(J, g);
      const dg = soloDigitos(el.value);
      S.bancoPor[clave] = S.bancoPor[clave] || {};
      S.bancoPor[clave][el.dataset.banco] = dg === "" ? "" : +dg;
      guardarBanco(clave);
      const r = datosCierre(J, g).porCuenta.find((x) => x.m.id === el.dataset.banco);
      const d = difTxt(r);
      const out = document.querySelector(`[data-dif="${el.dataset.banco}"]`);
      out.className = "sello " + d.cls; out.textContent = d.txt;
      pintarEstadoCaja(datosCierre(J, g));
      actualizarEnlaceWhatsApp();
    }
  });

  document.addEventListener("submit", async (e) => {
    if (e.target.id !== "form-cajero") return;
    e.preventDefault();
    const nombre = $("#nuevo-cajero").value.trim();
    if (!nombre) return toast("Escribe el nombre del cajero.");
    if (!await autorizarInicio()) return;
    if (await agregarCajero(nombre)) toast(`${nombre} agregado con su PIN.`);
    render();
  });

  // Si cambia la jornada (pasan las 6 a.m.) o se vuelve a la app, recargar.
  document.addEventListener("visibilitychange", async () => {
    if (document.hidden) { SESION.ocultoDesde = Date.now(); return; }
    if (SESION.ocultoDesde && Date.now() - SESION.ocultoDesde > FONDO_MAX) bloquearCaja("La app estuvo más de 5 minutos en segundo plano. Toca tu nombre y escribe tu PIN.");
    SESION.ocultoDesde = 0;
    if (jornadaActual() !== S.jornada) { await cambioDeJornada(); render(); }
    purgarFotos();
  });

  window.addEventListener("scroll", espiarCategoria, { passive: true });
  ["pointerdown", "keydown"].forEach((ev) => document.addEventListener(ev, tocar, { capture: true, passive: true }));
  setInterval(revisarSesion, 10000);
  // Buscador: al escribir y tocar "Ir" en el teclado, se cierra el teclado para ver los resultados.
  document.addEventListener("keydown", (e) => { if (e.target.id === "buscar-prod" && e.key === "Enter") e.target.blur(); });
  new ResizeObserver(medir).observe($(".top"));
  new ResizeObserver(medir).observe($("#carrito"));

  // =====================================================
  // Inicio
  // =====================================================
  (async function iniciar() {
    aplicarMarca();
    $("#franja-demo").hidden = !MODO_DEMO;
    const ok = await DB.iniciar(() => {
      $("#nombre-rest").textContent = "Cierra las otras pestañas de CajaClara para actualizar los datos.";
    });
    $("#nombre-rest").textContent = C.restaurante.nombre;
    $("#nombre-rest").title = C.restaurante.nombre;
    $("#aviso-memoria").hidden = ok;
    await migrarDatos();
    if (!await DB.ajuste("primerUso", null)) await DB.fijarAjuste("primerUso", Date.now());

    // Punto 9: pedir al navegador que no borre los datos por falta de espacio.
    try {
      if (navigator.storage && navigator.storage.persist) {
        S.persistente = await navigator.storage.persisted() || await navigator.storage.persist();
      }
    } catch (e) { S.persistente = false; }

    await purgarFotos();
    await cargarAjustes();
    await asegurarDemo();
    await cargarTodo();
    irA("nuevo");
    // Portada del demo: sale una vez (en Ajustes se puede ver otra vez).
    if (window.PORTADA && PORTADA.activa && !(await DB.ajuste("portadaVista", false))) {
      PORTADA.mostrar(() => DB.fijarAjuste("portadaVista", true));
    }
    if (S.migrado) toast(`Datos actualizados al formato nuevo sin borrar nada (${plural(S.migrado.pedidos, "pedido", "pedidos")}). Hay una copia automática en Ajustes.`);
    if (S.migracionFallida) avisar("No se pudieron actualizar los datos", `Hay un dato guardado que no cumple las reglas (${S.migracionFallida}). No se cambió nada. Exporta una copia y escríbele a quien te instaló la app.`);
    if (S.formatoNuevo) toast("Estos datos son de una versión más nueva de la app. Ábrela con internet para actualizarla.");
    setInterval(purgarFotos, 30 * 60000);

    // Punto 12: updateViaCache "none" hace que el celular revise sw.js siempre en la red.
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
      try { await navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }); } catch (e) { /* el visor no lo permite: la app funciona igual */ }
    }
  })();
}
