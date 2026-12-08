/*
 * PORTADA DEL DEMO — una escena en 5 momentos que avanza con el scroll.
 * Solo existe si config.js dice portada: true Y el sitio es "demo" (construir.py se niega
 * a construir un restaurante real con portada). Sale una vez; en Ajustes: "Ver otra vez".
 *
 * Técnica: animaciones CSS ligadas al scroll (animation-timeline: view()) dentro de @supports;
 * si el navegador no las tiene, un IntersectionObserver pone la clase .visto y las escenas
 * pasan a su estado final con una transición. Solo transform y opacity.
 * Con prefers-reduced-motion: los momentos quedan quietos y solo hay fundidos.
 * Las fotos (fotos/*.avif|webp) las prepara construir.py desde clientes/demo/fotos/.
 */
window.PORTADA = (() => {
  const C = window.CONFIG || {};
  const activa = C.portada === true && C.sitio === "demo" && C.datosDemo === true;
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // <picture> con AVIF y WebP en 480/800/1200. La primera foto carga ya (fetchpriority alta).
  function foto(nombre, ancho, alto, { primera = false, clase = "", ancha = null } = {}) {
    const set = (n, ext) => [480, 800, 1200].map((w) => `fotos/${n}-${w}.${ext} ${w}w`).join(", ");
    const fuenteAncha = ancha ? `<source media="(min-width: 760px)" type="image/avif" srcset="${set(ancha, "avif")}" sizes="100vw">
      <source media="(min-width: 760px)" type="image/webp" srcset="${set(ancha, "webp")}" sizes="100vw">` : "";
    return `<picture class="${clase}">${fuenteAncha}
      <source type="image/avif" srcset="${set(nombre, "avif")}" sizes="(min-width: 760px) 50vw, 100vw">
      <source type="image/webp" srcset="${set(nombre, "webp")}" sizes="(min-width: 760px) 50vw, 100vw">
      <img src="fotos/${nombre}-800.webp" width="${ancho}" height="${alto}" alt="" decoding="async" ${primera ? 'fetchpriority="high"' : 'loading="lazy"'}></picture>`;
  }

  const comprobantes = [
    ["Nequi", "$38.000", "#009", "hamburguesa", "Hamburguesa doble carne"],
    ["Bancolombia", "$29.000", "#011", "perro", "2 perros especiales"],
    ["Nequi", "$24.000", "#013", "salchipapa", "Salchipapa especial"],
    ["Nequi", "$19.000", "#015", "hamburguesa", "Hamburguesa sencilla"]
  ];

  function html() {
    const nombre = esc((C.restaurante || {}).nombre || "Tu restaurante");
    return `
    <button type="button" class="p-saltar" data-portada-cerrar>Saltar</button>

    <section class="momento m1" aria-label="De noche en el mostrador">
      <div class="escena">
        ${foto("mostrador-noche", 1200, 1500, { primera: true, clase: "p-fondo", ancha: "mostrador-noche-ancho" })}
        <div class="p-velo"></div>
        <div class="p-texto">
          <p class="p-firma">${nombre}, demo de CajaClara</p>
          <h1 class="p-titular"><span>Son las 11 de la noche.</span> <span>Hay 9 pedidos y 4 transferencias sin revisar.</span></h1>
          <p class="p-baja" aria-hidden="true">Baja</p>
        </div>
      </div>
    </section>

    <section class="momento m2" aria-label="Llega una transferencia">
      <div class="escena">
        ${foto("celular-mano", 1200, 1500, { clase: "p-fondo" })}
        <div class="p-velo"></div>
        <div class="p-celu" aria-hidden="true">
          <div class="p-noti"><b>Nequi</b><span>Recibiste $38.000</span></div>
          <div class="p-pedido"><span class="p-no">009</span><span class="p-det">Para llevar, 10:25 p. m.<small>Hamburguesa doble carne y 2 jugos</small></span><span class="p-monto">$38.000</span></div>
        </div>
        <div class="p-texto abajo">
          <h2>Llega la plata y el pedido #009 queda pagado.</h2>
          <p>El cajero lo confirma con su PIN después de ver la notificación del banco, no la foto del cliente.</p>
        </div>
      </div>
    </section>

    <section class="momento m3" aria-label="Comprobantes ordenados">
      <div class="escena plana">
        <div class="p-pila" aria-hidden="true">
          ${comprobantes.map(([banco, monto, no, img, prod], i) => `<div class="p-comp c${i}">
            ${foto(img, 1200, 1200, { clase: "p-mini" })}
            <span class="p-comp-txt"><b>${banco} ${monto}</b><small>${prod}</small></span><span class="p-comp-no">${no}</span></div>`).join("")}
        </div>
        <div class="p-texto">
          <h2>Cada pago, con su pedido. Sin buscar fotos en el chat.</h2>
        </div>
      </div>
    </section>

    <section class="momento m4" aria-label="Cierre de caja">
      <div class="escena">
        ${foto("caja-cierre", 1200, 1500, { clase: "p-fondo" })}
        <div class="p-velo"></div>
        <div class="p-cierre">
          <p class="p-etq">Cierre de la noche</p>
          <ul>
            <li><span>Efectivo</span><b data-contar="136000">$0</b></li>
            <li><span>Nequi del negocio</span><b data-contar="163000">$0</b></li>
            <li><span>Bancolombia</span><b data-contar="70000">$0</b></li>
            <li><span>Datáfono</span><b data-contar="42000">$0</b></li>
          </ul>
          <p class="p-cobrado"><span>Cobrado</span><b data-contar="411000">$0</b></p>
          <p class="p-sello">La caja cuadra<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7"/></svg></p>
        </div>
      </div>
    </section>

    <section class="momento m5" aria-label="Abrir la caja de prueba">
      <div class="escena plana">
        <div class="p-final">
          <h2>Pruébala con una noche de ejemplo: 15 pedidos, 4 cuentas y 2 cajeros.</h2>
          <button type="button" class="p-abrir" data-portada-cerrar>Abrir la caja de prueba</button>
          <p class="p-letra">Funciona sin internet · Los datos se quedan en el celular del negocio · No es factura electrónica</p>
        </div>
      </div>
    </section>`;
  }

  const fmt = (n) => "$" + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const quieto = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Los totales suben contando (solo cambia el texto; el ancho no salta: números tabulares).
  function contar(caja) {
    const els = [...caja.querySelectorAll("[data-contar]")];
    if (quieto()) { els.forEach((e) => { e.textContent = fmt(+e.dataset.contar); }); return; }
    const t0 = performance.now(), dur = 900;
    const paso = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - (1 - k) ** 3;
      els.forEach((el) => { el.textContent = fmt(+el.dataset.contar * e); });
      if (k < 1) requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  }

  let alCerrar = null, io = null;
  function mostrar(fin) {
    if (!activa) return false;
    alCerrar = fin || alCerrar;
    const raiz = document.getElementById("portada");
    raiz.innerHTML = html();
    raiz.hidden = false;
    raiz.scrollTop = 0;
    document.body.classList.add("con-portada");
    // Respaldo sin animaciones ligadas al scroll: clase .visto al entrar cada momento.
    io = new IntersectionObserver((ents) => ents.forEach((en) => {
      if (!en.isIntersecting) return;
      en.target.classList.add("visto");
      if (en.target.classList.contains("m4") && !en.target.dataset.contado) { en.target.dataset.contado = "1"; contar(en.target); }
    }), { root: raiz, threshold: 0.45 });
    raiz.querySelectorAll(".momento").forEach((m) => io.observe(m));
    raiz.tabIndex = -1;
    raiz.focus({ preventScroll: true }); // el teclado y los lectores de pantalla empiezan aquí
    return true;
  }
  function cerrar() {
    const raiz = document.getElementById("portada");
    if (raiz.hidden) return;
    if (io) io.disconnect();
    raiz.classList.add("saliendo");
    setTimeout(() => {
      raiz.hidden = true; raiz.classList.remove("saliendo"); raiz.innerHTML = "";
      document.body.classList.remove("con-portada");
      if (alCerrar) alCerrar();
    }, quieto() ? 0 : 220);
  }
  document.addEventListener("click", (e) => { if (e.target.closest("[data-portada-cerrar]")) cerrar(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !document.getElementById("portada").hidden) cerrar(); });

  return { activa, mostrar, cerrar };
})();
