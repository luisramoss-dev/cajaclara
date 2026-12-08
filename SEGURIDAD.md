# Seguridad de CajaClara

CajaClara es una app web **sin servidor**: todo pasa en el celular del negocio (IndexedDB).
No hay API, ni base de datos en la nube, ni cuentas en internet. Por eso varios puntos clásicos
"no aplican" tal cual y se resuelven con su equivalente. Cada punto dice: **aplica / no aplica / cómo se resolvió**.

Última revisión: 8 de diciembre de 2026, versión 1.1.0 (auditoría R1 y verificación R2: 0 críticos, 0 altos, 0 medios).

## Los 10 puntos

| # | Punto | ¿Aplica? | Cómo se resolvió |
|---|---|---|---|
| 1 | Límite de intentos / rate limiting | **Sí, en el PIN.** No hay API que tumbar. | Tras 5 PIN equivocados el teclado espera 30 s, luego 2 min, luego 10 min. Vale para TODOS los PIN (cajeros y dueño), sobrevive a recargar la página y se reinicia al acertar. `app/js/app.js` (`ESPERAS_PIN`). |
| 2 | `.env` para secretos, fuera de git | No hay secretos hoy. | `.gitignore` ya ignora `.env`, `.env.*`, `*.pem`, `*.key`. Se revisó TODO el historial de git: no hay llaves, contraseñas ni tokens. Los únicos "PIN" en el repositorio son los de prueba del demo, públicos a propósito. |
| 3 | Secretos en la bóveda del servicio | No hay secretos hoy. | **Regla para el futuro:** cualquier llave (Supabase, un correo, una API) va en la bóveda del servicio: GitHub Secrets, Vercel → Environment Variables, Supabase → Vault, Cloudflare → Variables and Secrets. **Nunca en el código ni en config.js**: todo lo que llega al navegador es público. |
| 4 | Bloqueo por IP | No aplica: no hay servidor que reciba intentos. | El equivalente es el punto 1 (esperas del PIN en el propio celular). Si un día hay API: Cloudflare → Security → WAF / Rate limiting. |
| 5 | Limpiar entradas (XSS) | **Sí.** | Todo texto que viene de una persona, de config.js o de una copia importada pasa por `esc()` antes de ir a HTML; donde se puede se usa `textContent`. Se revisaron los 22 `innerHTML`. Probado con `<img src=x onerror=…>` y `"><script>…` en productos, cajeros, motivos de anulación y una copia importada: se ven como texto, no se ejecutan. Además la CSP bloquea scripts en línea. |
| 6 | Validar en el servidor | No hay servidor. | Equivalente: **validar en la capa de datos y al importar.** `DB.validar()` (`app/js/db.js`) revisa CADA escritura: tipos, montos enteros de 0 a $50.000.000, nombre hasta 60 caracteres, nota hasta 200, estados permitidos, formato de los id. Importar valida registro por registro y **rechaza el archivo entero** si algo falla (y no cambia nada); tope de 20 MB. |
| 7 | RLS: cada quien ve lo suyo | No hay base compartida. | Equivalente: **un origen por cliente.** El navegador aísla los datos por origen (dominio). `construir.py` exige a cada restaurante su propio `dominio` (no github.io) y le escribe su `CNAME`. El demo sigue en GitHub Pages. Pasos abajo. |
| 8 | Cifrado | **Sí, en las copias.** | Las copias que salen del celular van cifradas con AES-GCM de 256 bits; la llave sale de una clave del dueño (10 caracteres o más) con PBKDF2-SHA256 de 600.000 vueltas y sal al azar (solo `crypto.subtle`). Aviso: "Si olvidas esta clave, la copia no se puede abrir". Las copias viejas sin cifrar se siguen pudiendo importar. Las copias automáticas internas se borran a los 7 días y al descargarlas salen cifradas. Los PIN se guardan como PBKDF2 con sal, nunca en texto. Dentro del celular los pedidos no van cifrados (ver "Riesgos aceptados"). |
| 9 | Sesiones que vencen | **Sí.** | Caja: se bloquea tras 15 min sin un toque. Dueño (Ajustes, Cierre, Guardar copia): pide el PIN otra vez tras 5 min sin uso o al salir de esas pantallas. Si la app pasa más de 5 min en segundo plano, se bloquea. |
| 10 | CORS cerrado | No hay API. | Equivalente en sitio estático: **Content-Security-Policy** con `connect-src 'self'`. Ver abajo. |

## Lo demás

- **Encabezados / CSP.** En `index.html` va por `<meta>`:
  `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; manifest-src 'self'; worker-src 'self'`, más `referrer: no-referrer`.
  No hay ningún script ni estilo en línea (se movió el `document.write` a archivos). Probado: la CSP bloquea scripts en línea, atributos `onerror`, `style=""` e imágenes de otros dominios, sin errores de CSP en la consola de la app.
  **`frame-ancestors` y los encabezados de seguridad (X-Frame-Options, nosniff, HSTS, Permissions-Policy) necesitan un servidor que permita encabezados.** GitHub Pages no lo permite (el demo queda sin ellos, ver riesgos). Cloudflare Pages sí: `construir.py` le escribe a cada restaurante su archivo `_headers`.
- **Dependencias y terceros.** Cero librerías y cero scripts de terceros. Letras servidas desde la app (licencia OFL incluida en `app/fonts/`). Nada de Google Fonts, analítica, píxeles ni rastreo.
- **Service worker.** Solo atiende y guarda respuestas del mismo origen con estado 200.
- **Nada de `eval`.** Ni `eval`, ni `new Function`, ni `setTimeout` con texto (se quitó el `new Function` que recargaba config.js).
- **Logs.** La consola no muestra ventas. El registro de errores para "Reportar un problema" guarda solo los últimos 20 errores técnicos y limpia el mensaje: quita textos entre comillas, números de 4 o más cifras, montos y correos.
- **Datos personales (Ley 1581 de 2012).** Se guarda lo mínimo: no se piden nombres ni teléfonos de clientes. Las fotos de comprobantes (que sí traen datos personales) se borran solas a los 7, 15 o 30 días (Ajustes). Al exportar, el dueño elige si incluye las fotos. Nada sale del celular sin que el dueño lo mande.
- **Marcas reales.** El repositorio público solo tiene el demo inventado. Las configuraciones de restaurantes reales viven en un repositorio privado aparte (`clientes-privados/`, ignorado por git).

## Separar cada restaurante en su propio origen (pasos para Luis)

Recomendado: **Cloudflare Pages, un proyecto por restaurante** (gratis, permite encabezados).

1. En `clientes-privados/<cliente>/config.js` poner `dominio: "caja.<dominio-del-cliente>.com"` (o un subdominio tuyo, por ejemplo `cliente1.cajaclara.co`). **Nunca** un `*.github.io`: construir.py lo rechaza.
2. `python construir.py demo`, probar el demo uno o dos días, y luego `python construir.py <cliente> --real` → queda `sitios/<cliente>/` con `_headers` y `CNAME`.
3. Cloudflare → Workers & Pages → Create → Pages → **Upload assets** → nombre `cajaclara-<cliente>` → subir la carpeta `sitios/<cliente>/`.
4. En el proyecto: Custom domains → Set up a custom domain → el mismo `dominio` del config.js → seguir los pasos del DNS (si el dominio está en Cloudflare, se hace solo).
5. Abrir `https://<dominio>/` y revisar en F12 → Network → index.html que lleguen `Content-Security-Policy` y `X-Frame-Options: DENY`.
6. Actualizar: repetir el paso 2 y subir de nuevo (Deployments → Create deployment), **en la mañana**, nunca en horario del restaurante. Volver atrás: Deployments → el anterior → Rollback.

Alternativa sin Cloudflare: un repositorio por restaurante en GitHub Pages **con dominio propio** (Settings → Pages → Custom domain). Separa los datos igual, pero sin encabezados de seguridad.

## Riesgos aceptados (bajos; decidir con el dueño)

- **SEC-001 · Datos en claro dentro del celular.** Cifrarlos con un PIN de 4 dígitos no protegería nada (10.000 combinaciones). Protección real: bloqueo de pantalla del celular, bloqueo de la caja, fotos que se borran solas.
- **SEC-002 · Un PIN de 4 dígitos se puede adivinar si alguien copia la base del celular** con herramientas de desarrollador. Mismo remedio: el celular con bloqueo de pantalla.
- **SEC-003 · El demo en GitHub Pages no tiene encabezados** (`frame-ancestors`). Solo tiene datos de ejemplo. Los restaurantes sí los tienen.
- **SEC-004 (info) · La espera por intentos vive en el mismo celular**; saltarla exige herramientas de desarrollador.
- **SEC-005 (info) · PIN de prueba del demo públicos**, a propósito. construir.py se niega a armar un restaurante con PIN en config.js.

El registro completo de la auditoría está en `.security-audit/` (solo en el computador de Luis; no se sube al repositorio público porque es un mapa de debilidades).
