# CajaClara: reglas del proyecto

App de caja para restaurantes (PWA sin servidor). Responder en español. Leer `README.md` para la estructura
y `SEGURIDAD.md` para cómo se resolvió cada punto de seguridad.

## Diseño (identidad "Letrero")

- Paleta: fondo #1e1613, marcos y tarjetas #2b201b, texto crema #fbefdc, verde #5fcf8a (pagado, cuadra), coral #ff7b63 (pendiente, falta). El color de marca de cada restaurante sale de config.js y se usa como acento con contraste de 4.5:1 o más.
- Letras: Bricolage Grotesque (títulos y montos) y Atkinson Hyperlegible (texto), en `app/fonts/` (woff2, OFL). Nada de Google Fonts.
- PROHIBIDO: hero centrado con foto de stock; "Bienvenidos a…" o frases que solo anuncian; tres tarjetas iguales en fila; Inter, Roboto, Poppins, Montserrat, Open Sans, Arial o Archivo como letra de marca; fotos de stock, ilustraciones genéricas, íconos de relleno, degradados morados, emojis como diseño.
- EN CAMBIO: escena que se mueve con el scroll solo en la portada del demo; en la caja, microinteracciones de ~100 ms en todo lo que se toca (scale .97); composición asimétrica, jerarquía clara, aire.
- Fotos: las genera Luis con Magnific. Nunca stock ni descargadas. Mientras llegan, marcadores con la proporción y el nombre exactos.
- Montos con números tabulares; nunca se parten ni se truncan. Letra mínima 15 px; barra inferior 13 px/600. Espacios 4/8/12/16/24/32.
- Móvil: inputs de 16 px o más, `:hover` solo en `(hover: hover) and (pointer: fine)`, nunca `user-scalable=no`, probar a 360×640 y con letra al 130 %.
- Movimiento: solo transform y opacity; `prefers-reduced-motion` = solo fundidos; `prefers-contrast: more` = bordes visibles.
- Si algo se ve "de plantilla" o "hecho con IA", rehacerlo.

## Seguridad (aplicar SOLO donde el sistema lo necesite; si no aplica, decir por qué y usar el equivalente)

1. Límite de intentos (aquí: esperas crecientes del PIN).
2. Secretos en `.env`, y `.env*` en `.gitignore`. Nada secreto en el repo ni en su historial.
3. Secretos en la bóveda del servicio (GitHub Secrets, Vercel, Supabase, Cloudflare). Lo que llega al navegador es público.
4. Bloqueo por IP (aquí no hay servidor).
5. Limpiar entradas: `esc()` o `textContent` para todo lo que venga de una persona, config.js o una copia.
6. Validar en el servidor (aquí: `DB.validar()` en cada escritura y al importar).
7. RLS (aquí: un origen por restaurante; construir.py lo exige).
8. Cifrado (aquí: copias con AES-GCM + PBKDF2 600.000; PIN con PBKDF2).
9. Sesiones que vencen (caja 15 min, dueño 5 min, 5 min en segundo plano).
10. CORS cerrado (aquí: CSP con `connect-src 'self'`).

Además: sin scripts en línea ni `style=""` (rompe la CSP), sin `eval` ni `new Function`, sin terceros ni analítica,
logs sin datos del negocio, Ley 1581 (lo mínimo y borrar a tiempo).

## Datos y versiones

- Ninguna migración borra datos; copia automática antes de migrar o importar.
- Cada versión: nota en `CAMBIOS.md` (palabras del dueño), `python construir.py demo`, prueba de `pruebas/RESTAURACION.md`, commit, `git tag vX.Y.Z`, push. Restaurantes uno o dos días después con `--real`, en la mañana.
- Commits con el correo noreply. Nada de marcas reales en este repositorio público; no tocar `clientes-privados/`.
- Decir siempre qué se verificó en código o en emulador y qué falta probar en un Android de gama baja.
