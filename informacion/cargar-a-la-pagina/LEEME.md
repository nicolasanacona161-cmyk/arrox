# Archivos para cargar a la página

Deja aquí los archivos que vayas a subir a Arrox: los anexos del DANE y las tablas de precios en CSV. Antes de cargar un archivo, revisa que sea el más reciente y que venga de la fuente oficial.

| Qué | De dónde sale | Cada cuánto | Cómo se carga |
| --- | --- | --- | --- |
| Precios del arroz en molinos (bulto, arroba empacada, paddy verde) | DANE-SIPSA, [serie de arroz y subproductos en molinos](https://www.dane.gov.co/index.php/estadisticas-por-tema/agropecuario/sistema-de-informacion-de-precios-sipsa) | Cada mes, unos días después de cerrar el mes | Escribe el precio del mes en `/admin/precios` con fecha del día 15. Así suenan las alarmas de los tenderos. Para calcular el promedio nacional: `npm run db:import-sipsa -- informacion/cargar-a-la-pagina/anex-SIPSArroz-SerieHistoricaPrecio-2026.xlsx` |
| Área sembrada de arroz por semestre | DANE y Fedearroz, [Encuesta Nacional de Arroz Mecanizado (ENAM)](https://www.dane.gov.co/index.php/estadisticas-por-tema/agropecuario/encuesta-de-arroz-mecanizado) | Dos veces al año: agosto (primer semestre) y febrero (segundo semestre) | `npm run db:import-enam -- informacion/cargar-a-la-pagina/anex-ENAM-Isem2026.xlsx` (sin archivo, lo descarga solo) |
| Intención de siembra | Anuncios de Fedearroz o del Ministerio de Agricultura | Cuando se anuncie | A mano en `/admin/siembra` → *Cargar intención de siembra*, con la fecha del anuncio y la fuente |
| Precios propios (molinos, mayoristas) | Tus contactos | Cuando los tengas | En `/admin/precios` → *Importar CSV*, con columnas `fecha,slug,precio` (ej. `2026-12-15,blanco-corriente-bulto,161500`) |

Los comandos se corren desde la carpeta principal del proyecto. Después de cargar los precios del mes, genera la predicción en `/admin/predicciones`, revísala y publícala.

El calendario completo está en `informacion/informes/informe-arrox.md`, sección 7.
