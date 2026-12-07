# CajaClara

Control de pedidos, pagos por transferencia y cierre de caja para restaurantes.
App web instalable (PWA) que funciona sin internet. Los datos quedan en el celular: no hay servidor.
Es control interno, **no es factura electrónica**.

Demo: https://luisramoss-dev.github.io/cajaclara/ (restaurante inventado, datos de ejemplo).

## Cómo está organizado

```
app/                    código compartido por todos los sitios (no lleva config.js)
clientes/demo/          configuración del sitio DEMO (datosDemo: true)
clientes-privados/      configuraciones de restaurantes reales: copia local de un
                        repositorio PRIVADO. Git la ignora aquí: nunca se publica.
construir.py            arma un sitio: app/ + la configuración del cliente
docs/                   sitio DEMO ya armado: lo publica GitHub Pages
sitios/<cliente>/       sitio de un restaurante ya armado (no se guarda en git)
```

- **Demo**: todo pedido, también los hechos a mano, es de ejemplo. "Volver a los datos de ejemplo" (PIN del dueño) lo deja como nuevo.
- **Restaurante**: sin datos de ejemplo. Un pedido real nunca se borra. El dueño crea su PIN y los de los cajeros al abrirla la primera vez.
  Se publica en un repositorio aparte por cliente, por ejemplo `cajaclara-mi-restaurante`.

Cada sitio usa su propio nombre (`sitio` en config.js) para guardar sus datos y su copia sin internet,
así el demo y los restaurantes nunca se mezclan aunque compartan el mismo dominio github.io.

## Cambiar el código o el demo

1. Cambiar archivos en `app/` (código) o en `clientes/demo/config.js` (menú, colores del demo).
2. `python construir.py demo`
3. `git add -A`, `git commit -m "..."` y `git push`. GitHub Pages publica `docs/` en uno o dos minutos.

## Crear el sitio de un restaurante (ejemplo: `mi-restaurante`)

1. Tener la carpeta privada: `git clone <repositorio-privado-de-clientes> clientes-privados`
2. Crear `clientes-privados/mi-restaurante/config.js` copiando el de otro cliente o el del demo.
   Poner `sitio: "mi-restaurante"`, nombre, colores, cuentas, envío y el menú real.
   Dejar `datosDemo: false` y no poner PIN. Logo opcional en la misma carpeta (`logo: "logo.png"`).
3. Guardarlo en el repositorio privado: `git add`, `git commit` y `git push` dentro de `clientes-privados/`.
4. `python construir.py mi-restaurante` → queda en `sitios/mi-restaurante/`.
   Si algo está mal (datosDemo en true, PIN en el archivo, sitio distinto a la carpeta) no arma nada y dice por qué.
5. Crear el repositorio `cajaclara-mi-restaurante`, subir el contenido de `sitios/mi-restaurante/`
   y activar Pages (Settings → Pages → rama main, carpeta / root).
