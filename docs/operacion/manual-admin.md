# Manual del administrador de Arrox

## De dónde salen los precios

La fuente oficial es el **DANE-SIPSA**, con su serie de precios del arroz y subproductos en molinos. El DANE la publica **cada mes**, unos días después de cerrar el mes, en [dane.gov.co](https://www.dane.gov.co/index.php/estadisticas-por-tema/agropecuario/sistema-de-informacion-de-precios-sipsa). Arrox usa tres de sus productos:

| Producto en Arrox | Producto del DANE | Conversión |
| --- | --- | --- |
| Arroz blanco (bulto 50 kg) | Arroz blanco en bulto | precio por tonelada × 0,05 |
| Arroz blanco empacado (arroba 12,5 kg) | Arroz blanco empacado | precio por tonelada × 0,0125 |
| Arroz paddy verde (tonelada) | Arroz paddy verde | igual |

El precio nacional es el promedio simple de los municipios que reporta el DANE ese mes. Se fecha el día 15, la mitad del mes que resume. El DANE no publica precios por marca (Diana, Roa, Florhuila) ni por calidad (excelso, premium). Por eso esos productos están ocultos hasta que tengas una fuente propia para ellos.

- **Historial completo:** `npm run db:import-sipsa` descarga del DANE la serie desde 2013 y reemplaza la serie oficial ya cargada. Con archivos propios (`npm run db:import-sipsa -- archivo.xlsx`) solo reemplaza los meses que trae el archivo. Guarda los archivos en `informacion/cargar-a-la-pagina`. No toca los precios que hayas escrito a mano. Las alarmas no suenan con el importador.
- **El mes nuevo:** cuando el DANE publique, escribe el precio del mes en `/admin/precios`, con fecha del día 15. Así suenan las alarmas de los tenderos. Para calcularlo puedes volver a correr el importador y copiar el último valor.

## Siembra de arroz (dos veces al año)

Lo que se siembra hoy es la cosecha de dentro de unos meses. Arrox guarda el **área sembrada** de cada semestre, total nacional, de la Encuesta Nacional de Arroz Mecanizado (ENAM) del DANE y Fedearroz, desde el año 2000. Se ve en `/admin/siembra`, y el tendero la ve en su panel en la tarjeta "Cuánto arroz se sembró en el país".

- **Cuando el DANE publique** (primer semestre: agosto; segundo semestre: febrero del año siguiente): corre `npm run db:import-enam`. Descarga el anexo más reciente de [dane.gov.co](https://www.dane.gov.co/index.php/estadisticas-por-tema/agropecuario/encuesta-de-arroz-mecanizado) y actualiza la serie. Si ya lo descargaste: `npm run db:import-enam -- anex-ENAM-Isem2026.xlsx`.
- **Intención de siembra:** cuando Fedearroz o el Ministerio anuncien cuánto se piensa sembrar en un semestre, cárgalo en `/admin/siembra` → *Cargar intención de siembra*, con la fecha del anuncio y la fuente. El tendero lo ve hasta que el DANE publique la medición de ese semestre.
- **Qué hace con la predicción:** el motor prueba la siembra con datos reales y solo la usa si baja el error. Hoy no lo baja a 1–3 meses (su efecto se nota más a 6–12 meses), así que se muestra como contexto y no mueve el número. Si sabes que una caída fuerte de la siembra va a pesar, puedes ajustar a mano el precio esperado del borrador.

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
