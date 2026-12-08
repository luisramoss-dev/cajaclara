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

  // COLOR DE LA MARCA: botones principales, letrero del nombre y detalles.
  // Sirve cualquier color: la app elige sola el texto (negro o blanco) que se lee
  // encima y aclara el color donde va sobre el fondo oscuro.
  // (Los colores "acento", "exito", "fondo" y "tarjeta" de versiones anteriores ya no se usan:
  // el fondo y los colores de pagado/pendiente son fijos para que siempre se lean de noche.)
  colores: {
    principal: "#ef5b25" // naranja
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

  // WhatsApp de soporte para "Reportar un problema" (Ajustes), con indicativo: "573001234567".
  // En el demo va vacío: el botón solo copia el texto del reporte.
  soporteWhatsApp: "",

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

  // MENÚ DE EJEMPLO: carta grande de comidas rápidas con precios de referencia de Sahagún.
  // Reemplazar por el real.
  //
  // Categoría:
  //   categoria: nombre en la barra de categorías.
  //   corto: se antepone al nombre en pedidos y cierre ("Perro" + "Suizo" = "Perro suizo").
  //          Vacío si los nombres ya son completos (ej. Bebidas).
  //   icono: dibujo de la ficha cuando el producto no tiene foto:
  //          "hamburguesa" | "pizza" | "perro" | "salchipapa" | "desgranado" | "picada" |
  //          "jugo" | "gaseosa" | "plato". Si falta, se adivina por el nombre de la categoría.
  // Producto:
  //   id: único y que no cambie (los pedidos guardados lo usan).
  //   nombre, precio.
  //   tamanos (opcional): [{ nombre: "Mediana", precio: 32000 }, ...]. La ficha muestra un botón por
  //          tamaño y un toque lo agrega. En el pedido queda "Pizza hawaiana M" con su precio.
  //          Con tamaños, "precio" no se usa.
  //   foto (opcional): ruta de una imagen, ej. "img/hawaiana.jpg". Sin foto se ve el dibujo.
  //   icono (opcional): cambia el dibujo solo para ese producto.
  menu: [
    { categoria: "Hamburguesas", corto: "Hamburguesa", icono: "hamburguesa", productos: [
      { id: "h-sencilla",  nombre: "Sencilla",     precio: 14000 },
      { id: "h-pollo",     nombre: "De pollo",     precio: 19000 },
      { id: "h-especial",  nombre: "Especial",     precio: 20000 },
      { id: "h-hawaiana",  nombre: "Hawaiana",     precio: 22000 },
      { id: "h-mexicana",  nombre: "Mexicana",     precio: 23000 },
      { id: "h-ranchera",  nombre: "Ranchera",     precio: 24000 },
      { id: "h-doble",     nombre: "Doble carne",  precio: 26000 },
      { id: "h-lomo",      nombre: "De lomo",      precio: 28000 },
      { id: "h-casa",      nombre: "De la casa",   precio: 30000 }
    ]},
    { categoria: "Pizzas", corto: "Pizza", icono: "pizza", productos: [
      { id: "p-margarita", nombre: "Margarita",    tamanos: [{ nombre: "Personal", precio: 16000 }, { nombre: "Mediana", precio: 29000 }, { nombre: "Familiar", precio: 42000 }] },
      { id: "p-hawaiana",  nombre: "Hawaiana",     tamanos: [{ nombre: "Personal", precio: 18000 }, { nombre: "Mediana", precio: 32000 }, { nombre: "Familiar", precio: 46000 }] },
      { id: "p-pepperoni", nombre: "Pepperoni",    tamanos: [{ nombre: "Personal", precio: 19000 }, { nombre: "Mediana", precio: 34000 }, { nombre: "Familiar", precio: 48000 }] },
      { id: "p-pollo",     nombre: "Pollo con champiñones", tamanos: [{ nombre: "Personal", precio: 20000 }, { nombre: "Mediana", precio: 35000 }, { nombre: "Familiar", precio: 50000 }] },
      { id: "p-mexicana",  nombre: "Mexicana",     tamanos: [{ nombre: "Personal", precio: 20000 }, { nombre: "Mediana", precio: 35000 }, { nombre: "Familiar", precio: 50000 }] },
      { id: "p-carnes",    nombre: "Carnes",       tamanos: [{ nombre: "Personal", precio: 22000 }, { nombre: "Mediana", precio: 38000 }, { nombre: "Familiar", precio: 54000 }] }
    ]},
    { categoria: "Perros", corto: "Perro", icono: "perro", productos: [
      { id: "d-sencillo",  nombre: "Sencillo",     precio: 9000 },
      { id: "d-especial",  nombre: "Especial",     precio: 13000 },
      { id: "d-costeno",   nombre: "Costeño",      precio: 14000 },
      { id: "d-hawaiano",  nombre: "Hawaiano",     precio: 14000 },
      { id: "d-suizo",     nombre: "Suizo",        precio: 15000 },
      { id: "d-mexicano",  nombre: "Mexicano",     precio: 15000 },
      { id: "d-ranchero",  nombre: "Ranchero",     precio: 17000 }
    ]},
    { categoria: "Salchipapas", corto: "Salchipapa", icono: "salchipapa", productos: [
      { id: "s-sencilla",  nombre: "Sencilla",     tamanos: [{ nombre: "Pequeña", precio: 12000 }, { nombre: "Mediana", precio: 18000 }, { nombre: "Grande", precio: 28000 }] },
      { id: "s-ranchera",  nombre: "Ranchera",     tamanos: [{ nombre: "Pequeña", precio: 15000 }, { nombre: "Mediana", precio: 22000 }, { nombre: "Grande", precio: 33000 }] },
      { id: "s-especial",  nombre: "Especial",     tamanos: [{ nombre: "Pequeña", precio: 16000 }, { nombre: "Mediana", precio: 24000 }, { nombre: "Grande", precio: 36000 }] }
    ]},
    { categoria: "Desgranados", corto: "Desgranado", icono: "desgranado", productos: [
      { id: "g-sencillo",  nombre: "Sencillo",     precio: 16000 },
      { id: "g-mixto",     nombre: "Mixto",        precio: 23000 },
      { id: "g-especial",  nombre: "Especial",     precio: 28000 },
      { id: "g-casa",      nombre: "De la casa",   precio: 32000 }
    ]},
    { categoria: "Picadas", corto: "Picada", icono: "picada", productos: [
      { id: "c-costena",   nombre: "Costeña",      tamanos: [{ nombre: "Personal", precio: 25000 }, { nombre: "Para 2", precio: 45000 }, { nombre: "Para 4", precio: 80000 }] },
      { id: "c-casa",      nombre: "De la casa",   tamanos: [{ nombre: "Personal", precio: 30000 }, { nombre: "Para 2", precio: 55000 }, { nombre: "Para 4", precio: 95000 }] }
    ]},
    { categoria: "Jugos", corto: "", icono: "jugo", productos: [
      { id: "j-mango",     nombre: "Jugo de mango",     tamanos: [{ nombre: "en agua", precio: 5000 }, { nombre: "en leche", precio: 7000 }] },
      { id: "j-maracuya",  nombre: "Jugo de maracuyá",  tamanos: [{ nombre: "en agua", precio: 5000 }, { nombre: "en leche", precio: 7000 }] },
      { id: "j-corozo",    nombre: "Jugo de corozo",    tamanos: [{ nombre: "en agua", precio: 5000 }, { nombre: "en leche", precio: 7000 }] },
      { id: "j-guanabana", nombre: "Jugo de guanábana", tamanos: [{ nombre: "en agua", precio: 5000 }, { nombre: "en leche", precio: 7000 }] },
      { id: "j-limonada",  nombre: "Limonada natural",  precio: 5000 },
      { id: "j-cerezada",  nombre: "Limonada cerezada", precio: 8000 },
      { id: "j-coco",      nombre: "Limonada de coco",  precio: 9000 }
    ]},
    { categoria: "Gaseosas y más", corto: "", icono: "gaseosa", productos: [
      { id: "b-gaseosa",   nombre: "Gaseosa",           tamanos: [{ nombre: "Personal", precio: 3500 }, { nombre: "1,5 L", precio: 7000 }, { nombre: "3 L", precio: 10000 }] },
      { id: "b-agua",      nombre: "Agua",              precio: 2500 },
      { id: "b-te",        nombre: "Té frío",           precio: 3500 },
      { id: "b-malta",     nombre: "Malta",             precio: 3500 }
    ]}
  ],

  // "Lo más pedido hoy" se calcula solo con los pedidos de la noche. Mientras no haya
  // pedidos se muestran estos (id del producto, o "id@tamaño" para uno con tamaños).
  destacados: ["h-sencilla", "h-doble", "p-hawaiana@Mediana", "d-suizo", "s-especial@Mediana", "j-limonada"],

  // MODO DEMO (solo en el sitio "demo"): franja "MODO DEMO", 15 pedidos de ejemplo y todo pedido
  // hecho a mano se marca de ejemplo. "Volver a los datos de ejemplo" deja el demo como nuevo.
  datosDemo: true,

  // Portada con la escena de scroll: SOLO en el demo. construir.py se niega a construir
  // un restaurante real con portada: true.
  portada: true
};
