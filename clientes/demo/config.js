/*
 * CONFIGURACIÓN DEL SITIO DEMO (el que se muestra a los restaurantes)
 * ------------------------------------------------------------
 * Este es el ÚNICO archivo que se cambia para usar la app en otro
 * restaurante: nombre, logo, colores, menú y cuentas.
 * Este archivo es público (queda en GitHub): aquí NO van PIN reales.
 * No hace falta tocar el código.
 *
 * Precios: en pesos colombianos, sin puntos (38000 = $38.000).
 * Si la app ya está instalada, los cambios llegan al celular la
 * próxima vez que la abra con internet.
 */
window.CONFIG = {
  // Nombre del sitio. Cada sitio guarda sus datos aparte en el celular.
  // "demo" es el ÚNICO sitio donde funciona el modo demo.
  sitio: "demo",

  restaurante: {
    nombre: "Burger Demo",
    ciudad: "Sahagún, Córdoba",
    // Ruta a una imagen (ej. "img/logo.png"). Vacío = se muestran las iniciales.
    logo: "",
    iniciales: "BD"
  },

  colores: {
    principal: "#4fc1b5", // turquesa: botones principales
    acento: "#ef7a45",    // naranja: pendientes y alertas
    exito: "#8fd16a",     // verde: pagado y cuadre correcto
    fondo: "#11151a",     // fondo de la app (pensada para la noche)
    tarjeta: "#1b2129"    // fondo de tarjetas y botones
  },

  // Mesas del local (aparecen como botones al elegir "Mesa").
  mesas: 12,

  // Valor del envío que se suma a cada pedido a domicilio. 0 = no se cobra.
  envioDomicilio: 3000,

  // Los pedidos antes de esta hora cuentan para la noche anterior.
  // Con 6, un pedido de la 1:30 a.m. del sábado entra en la noche del viernes.
  corteJornadaHora: 6,

  // Las fotos de comprobantes se borran solas pasado este número de días (Ley 1581).
  diasRetencionFotos: 30,

  // Días sin exportar una copia de seguridad antes de mostrar el aviso.
  diasAvisoCopia: 7,

  // CUENTAS DONDE LLEGA LA PLATA DEL NEGOCIO.
  // El cierre se cuadra por cuenta, contra lo que dice cada app del banco.
  // Si el cliente paga desde Daviplata o por Bre-B a la cuenta Nequi del negocio,
  // se marca "Nequi del negocio": lo que importa es a dónde llegó la plata.
  // tipo: "efectivo" | "transferencia" | "datafono"
  // Las de tipo "transferencia" muestran el aviso de revisar la notificación del banco.
  cuentas: [
    { id: "efectivo",    nombre: "Efectivo",                tipo: "efectivo",      activo: true },
    { id: "nequi",       nombre: "Nequi del negocio",       tipo: "transferencia", activo: true, app: "Nequi" },
    { id: "bancolombia", nombre: "Bancolombia del negocio", tipo: "transferencia", activo: true, app: "Bancolombia" },
    { id: "datafono",    nombre: "Datáfono",                tipo: "datafono",      activo: true }
  ],

  // SOLO PARA EL DEMO (datosDemo: true): cajeros y PIN de prueba.
  // Con datosDemo: false se ignoran: en la primera apertura el dueño crea su PIN
  // y los de los cajeros desde la app, y se guardan cifrados en el celular.
  cajeros: [
    { id: "andrea", nombre: "Andrea", pin: "1111", activo: true },
    { id: "carlos", nombre: "Carlos", pin: "2222", activo: true }
  ],

  // PIN de prueba del dueño (solo demo): protege Ajustes y "Volver a los datos de ejemplo".
  pinDueno: "1234",

  // MENÚ DE EJEMPLO con precios de referencia de Sahagún. Reemplazar por el real.
  // "corto" se antepone al nombre en pedidos y cierre: "Perro" + "Suizo" = "Perro suizo".
  // Déjelo vacío si los nombres de la categoría ya son completos (ej. Jugos).
  menu: [
    { categoria: "Hamburguesas", corto: "Hamburguesa", productos: [
      { id: "h-sencilla", nombre: "Sencilla",           precio: 15000 },
      { id: "h-especial", nombre: "Especial",           precio: 22000 },
      { id: "h-doble",    nombre: "Doble carne",        precio: 28000 },
      { id: "h-casa",     nombre: "De la casa",         precio: 32000 },
      { id: "h-pollo",    nombre: "De pollo",           precio: 20000 }
    ]},
    { categoria: "Pizzas", corto: "Pizza", productos: [
      { id: "p-personal", nombre: "Personal",           precio: 16000 },
      { id: "p-mediana",  nombre: "Mediana",            precio: 32000 },
      { id: "p-gourmet",  nombre: "Gourmet mediana",    precio: 38000 },
      { id: "p-familiar", nombre: "Familiar",           precio: 48000 }
    ]},
    { categoria: "Hot Dogs", corto: "Perro", productos: [
      { id: "d-sencillo", nombre: "Sencillo",           precio: 10000 },
      { id: "d-especial", nombre: "Especial",           precio: 14000 },
      { id: "d-suizo",    nombre: "Suizo",              precio: 16000 },
      { id: "d-ranchero", nombre: "Ranchero",           precio: 18000 }
    ]},
    { categoria: "Desgranados", corto: "Desgranado", productos: [
      { id: "g-sencillo", nombre: "Sencillo",           precio: 18000 },
      { id: "g-mixto",    nombre: "Mixto",              precio: 25000 },
      { id: "g-especial", nombre: "Especial",           precio: 30000 }
    ]},
    { categoria: "Jugos", corto: "", productos: [
      { id: "j-agua",     nombre: "Jugo en agua",       precio: 5000 },
      { id: "j-leche",    nombre: "Jugo en leche",      precio: 7000 },
      { id: "j-limonada", nombre: "Limonada natural",   precio: 5000 },
      { id: "j-coco",     nombre: "Limonada de coco",   precio: 9000 }
    ]}
  ],

  // MODO DEMO (solo en el sitio "demo"): franja "MODO DEMO", 15 pedidos de ejemplo y todo pedido
  // hecho a mano se marca de ejemplo. "Volver a los datos de ejemplo" deja el demo como nuevo.
  datosDemo: true
};
