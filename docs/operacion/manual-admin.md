# Manual del administrador de Arrox

## Rutina semanal (recomendada: lunes en la mañana)

1. **Cargar precios** — `/admin/precios`
   - Agrega la columna de la fecha (normalmente hoy) y escribe el precio de cada producto.
   - Las celdas que cambian más de 5 % contra la semana anterior se resaltan: revisa que no sea un error de digitación.
   - Si tienes los datos en Excel, usa **Importar CSV** con columnas `fecha,slug,precio` (ej. `2026-12-07,blanco-corriente-bulto,161500`).
   - Anota la fuente (molino, mayorista, Fedearroz, SIPSA) cuando la tengas: sirve para auditar después.
   - Carga también el **paddy verde**: el motor lo usa como señal adelantada del precio al consumidor.
   - Al guardar, las **alarmas de precio** de los tenderos suenan solas si el último precio se movió más que el umbral de cada uno; el mensaje de confirmación dice a cuántos se avisó. Corregir el mismo precio no vuelve a avisar, así que revisa antes de guardar.

2. **Generar la predicción** — `/admin/predicciones` → *Generar predicción* (horizonte sugerido: 12 semanas).

3. **Revisar** — abre el borrador:
   - Mira la gráfica de cada producto, la confianza y las frases que verá el tendero.
   - Si sabes algo que el modelo no (paro arrocero, importaciones, clima, decisión del Gobierno), **ajusta** el precio esperado o la fecha y deja una nota. El valor original del modelo queda guardado.
   - Escribe un **titular** claro y un **resumen** corto (2–4 frases).

4. **Aprobar** y luego **Publicar**. Al publicar:
   - Todos los tenderos con acceso reciben la notificación dentro de la página.
   - Quienes tienen alarma en un producto que la predicción ve subir más que su umbral reciben además una alarma anticipada ("compra antes de la subida").
   - La predicción anterior queda archivada en el historial.

> Nunca publiques sin revisar. Las predicciones son estimaciones y la página lo dice; aun así, la confianza de los tenderos depende de que lo publicado sea sensato.

## Pagos por fuera de Wompi (Nequi, transferencia, efectivo)

`/admin/usuarios` → busca al tendero → **Activar manual** (30 días) y escribe en la nota el comprobante. Queda en la auditoría.

## Cobros fallidos

El sistema reintenta automáticamente a las 24 h y 48 h. El tendero conserva acceso 3 días (PAST_DUE). Después pasa a EXPIRED y ve el muro de pago. En `/admin/pagos` puedes ver cada transacción y su motivo de rechazo.

## Productos

`/admin/productos`: crea presentaciones o marcas nuevas (slug en minúsculas con guiones). Desactivar un producto lo oculta a los tenderos pero conserva su historial. Solo un producto debe ser el **de referencia** (el que se muestra gratis en la página pública).

## WhatsApp (futuro)

Las alertas por WhatsApp ya se registran en la cola de salida como *SKIPPED*. Para activarlas ver `packages/notifications/README.md`.
