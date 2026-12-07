# Manual del administrador de Arrox

## De dónde salen los precios

La fuente oficial es el **DANE-SIPSA**, con su serie de precios del arroz y subproductos en molinos. El DANE la publica **cada mes**, unos días después de cerrar el mes, en [dane.gov.co](https://www.dane.gov.co/index.php/estadisticas-por-tema/agropecuario/sistema-de-informacion-de-precios-sipsa). Arrox usa tres de sus productos:

| Producto en Arrox | Producto del DANE | Conversión |
| --- | --- | --- |
| Arroz blanco (bulto 50 kg) | Arroz blanco en bulto | precio por tonelada × 0,05 |
| Arroz blanco empacado (arroba 12,5 kg) | Arroz blanco empacado | precio por tonelada × 0,0125 |
| Arroz paddy verde (tonelada) | Arroz paddy verde | igual |

El precio nacional es el promedio simple de los municipios que reporta el DANE ese mes. Se fecha el día 15, la mitad del mes que resume. El DANE no publica precios por marca (Diana, Roa, Florhuila) ni por calidad (excelso, premium). Por eso esos productos están ocultos hasta que tengas una fuente propia para ellos.

- **Historial completo:** `npm run db:import-sipsa` descarga del DANE la serie desde 2023 y reemplaza la serie oficial ya cargada. No toca los precios que hayas escrito a mano. Las alarmas no suenan con el importador.
- **El mes nuevo:** cuando el DANE publique, escribe el precio del mes en `/admin/precios`, con fecha del día 15. Así suenan las alarmas de los tenderos. Para calcularlo puedes volver a correr el importador y copiar el último valor.

## Rutina mensual (cuando el DANE publique el mes)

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
