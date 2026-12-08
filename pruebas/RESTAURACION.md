# Prueba de restauración (repetirla en CADA versión)

Una copia que nunca se ha restaurado no cuenta. Esta prueba comprueba que una copia cifrada
devuelve **exactamente** los mismos pedidos, pagos, fotos y cierres en otro celular.
Tarda unos 10 minutos.

## Lo que se necesita

- Celular A: el que tiene los datos (puede ser el demo).
- Celular B: otro celular, o el mismo con un perfil limpio (Chrome → ventana de incógnito,
  o Ajustes del sitio → Borrar datos). En el computador sirve Chrome con F12.
- El archivo `pruebas/huella.js` (calcula un código de todos los datos; no envía nada).

## Pasos

1. **Celular A: crear datos.** Tomar 3 pedidos, cobrar 2 (uno con foto del comprobante y uno
   repartido en dos cuentas), anular 1. En Cierre, escribir lo que dice el banco en dos cuentas.
2. **Celular A: anotar la huella.** F12 → Consola → pegar el contenido de `pruebas/huella.js` →
   escribir `await huella()`. Anotar el resultado (pedidos, pagados, cobrado, cierres, fotos, código).
3. **Celular A: exportar.** Ajustes → Guardar copia cifrada → clave de 10 caracteres o más →
   marcar "Incluir las fotos" → enviarla (WhatsApp/correo) o descargarla.
4. **Borrar todo.** En el celular B (o tras borrar los datos del sitio en A): abrir la app limpia.
   Comprobar que no tiene esos pedidos.
5. **Celular B: importar.** Ajustes → Importar copia → elegir el archivo → escribir la clave → Importar.
6. **Celular B: comparar.** Pegar `pruebas/huella.js` en la consola y `await huella()`.
   **El código debe ser idéntico** al del paso 2, y también los números.
7. **Revisar a ojo:** el pedido con foto muestra la foto; el pago repartido muestra sus dos cuentas;
   el anulado sigue anulado con su motivo; el cierre muestra lo que se escribió del banco.
8. **Copia vieja:** importar también una copia sin cifrar de una versión anterior
   (`pruebas/copia-formato-1.json` si existe, o una guardada antes) y ver que entra sin errores.

Si el código no coincide: NO publicar la versión. Comparar campo por campo qué cambió.

## Qué NO viaja en la copia (es de cada celular, y está bien)

PIN de los cajeros y del dueño, el bloqueo por intentos, la vista compacta, si ya se vio la portada
y la fecha de la última copia. `huella.js` los deja por fuera de la comparación.

## Registro

| Versión | Fecha | Celular A → B | Código | Resultado |
| --- | --- | --- | --- | --- |
| 1.1.0 | 2026-12-08 | Chrome escritorio → mismo origen tras borrar base, caché y service worker | 8bce8e70be4b06bb | Idéntico: 15 pedidos, 10 pagados, $408.000, 1 cierre, 1 foto enlazada a su pago |
