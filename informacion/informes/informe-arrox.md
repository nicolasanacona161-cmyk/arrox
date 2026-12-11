# Informe de Arrox

**Cómo está hecha la página, de dónde salen los datos, cómo se predice el precio, qué tanto se puede confiar y cada cuánto hay que cargar información.**

Fecha: 10 de diciembre de 2026. Describe la versión de la rama `nicolas` del repositorio.

---

## 1. Resumen en una página

- **Qué es.** Arrox es una suscripción para tenderos de Colombia. Muestra el precio nacional del arroz, su historia, una predicción de las próximas semanas y alarmas cuando el precio se mueve. Cuesta **$12.000 al mes** y tiene **7 días gratis**.
- **De dónde salen los datos.** Todos los precios son **oficiales del DANE**: el SIPSA publica cada mes el precio del arroz en molinos. Hay 167 meses cargados, de enero de 2013 a noviembre de 2026. El área sembrada de arroz sale de la Encuesta Nacional de Arroz Mecanizado del DANE y Fedearroz: 53 semestres, de 2000 a 2026. No hay datos inventados.
- **Cómo se predice.** Un motor propio prueba varios métodos sobre el pasado y se queda con la mezcla que menos se equivocó. Si ninguno le gana a "el precio no cambia", usa esa. Además, una persona revisa cada predicción antes de que la vean los tenderos.
- **Qué tanto confiar.** En un examen con 3 años de datos reales:
  - A **1 mes**, el motor se equivoca en promedio **1,4 %**: unos $2.200 en un bulto de $160.000.
  - A **3 meses**, se equivoca **3,3 %**: unos $5.300 en un bulto de $160.000.
  - El **rango** que muestra la página acertó entre el 79 % y el 91 % de las veces en los dos arroces blancos.
  - **Pero el motor casi no le gana a "el precio no cambia".** Su valor está en el rango, en las alarmas y en el contexto, no en adivinar el precio exacto. La confianza que muestra hoy va de 29 % a 42 %, y la página lo dice con honestidad.
- **Cada cuánto cargar información.**
  - **Cada mes:** los precios del DANE y luego la predicción.
  - **Cada seis meses**, en febrero y agosto: la siembra.
  - **Cuando haya anuncios:** la intención de siembra.
  - Los cobros y las renovaciones corren solos cada hora.

---

## 2. Qué es Arrox y para quién

El tendero compra arroz por bulto o por arroba y lo vende por libra. Cuando el arroz sube sin aviso, pierde margen. Arrox le dice cuánto vale hoy el arroz a nivel nacional, hacia dónde parece ir y cuándo conviene comprar. También le calcula a cuánto vender la libra.

| Concepto | Valor |
| --- | --- |
| Plan | Plan Tendero, mensual |
| Precio | $12.000 COP al mes |
| Prueba gratis | 7 días |
| Formas de pago | Automático con tarjeta o Nequi cada 30 días; mes a mes con PSE, Nequi, Bancolombia o tarjeta (Wompi); o pago por fuera que el administrador activa a mano |
| Si falla un cobro | Se reintenta a las 24 y 48 horas, con 3 días de gracia antes de cortar el acceso |

---

## 3. Cómo está diseñada la página

### 3.1 Lo que ve el público (sin cuenta)

La página de inicio explica el servicio y muestra gratis el precio del producto de referencia, el bulto de arroz blanco. Desde ahí se crea la cuenta y empieza la prueba gratis. También están los términos y la política de privacidad.

### 3.2 Lo que ve el tendero (panel)

| Sección | Qué tiene |
| --- | --- |
| **Inicio** | La predicción publicada con su recomendación ("Conviene comprar ahora", "Puedes esperar" o "Compra lo normal"). El último precio nacional de cada producto (bulto, arroba empacada, paddy verde) con su cambio a 30 días. Una gráfica de los últimos 6 meses con el pronóstico. La tarjeta **"Cuánto arroz se sembró en el país"**. La **calculadora** de a cuánto vender la libra. |
| **Predicciones** | La predicción vigente y las anteriores, producto por producto: precio esperado, rango, confianza y frases sencillas que explican por qué. |
| **Historial** | Los precios de cada producto desde 2013. |
| **Alarmas de precio** | El tendero elige en qué productos quiere aviso y desde qué tamaño de cambio (2, 3, 5 o 10 %). Las subidas siempre avisan; las bajadas, solo si las pide. Cada cuenta nueva arranca con una alarma del 3 % en el bulto. |
| **Avisos** | Las notificaciones: predicción nueva, alarmas, pagos. |
| **Suscripción** | Estado del plan, medio de pago, pagos hechos, cancelar o reanudar. |
| **Perfil** | Nombre, tienda, celular, ciudad y permiso para avisos por WhatsApp. |

La página está pensada para celular: letra grande, botones grandes, colores que distinguen subida (rojo) de bajada (verde) y textos sin palabras técnicas. Está hecha pensando en accesibilidad: se puede usar con teclado y con lector de pantalla.

### 3.3 Lo que ve el administrador

| Sección | Para qué sirve |
| --- | --- |
| **Resumen** | Tenderos, ingreso mensual recurrente, ingresos de los últimos 30 días, predicciones pendientes y estado de los datos. |
| **Precios** | Tabla para escribir los precios por fecha, o importar un CSV. Resalta los cambios de más de 5 % para detectar errores de digitación. |
| **Predicciones** | Generar una predicción, revisarla, ajustarla a mano, aprobarla y publicarla, o rechazarla. |
| **Siembra** | La serie del DANE por semestre y el formulario para cargar la intención de siembra. |
| **Usuarios** | Buscar tenderos y activar a mano a quien pagó por fuera de Wompi. |
| **Pagos** | Todos los cobros y su estado. |
| **Productos** | Catálogo: nombre, presentación y cuál es el de referencia. |
| **Auditoría** | Registro de todo lo que hace un administrador. |

### 3.4 Cómo funciona por dentro

```
Celular del tendero / PC del administrador
        │  una sola dirección web con HTTPS
        ▼
Página web (Next.js) ──► API (Node.js + Express) ──► Base de datos (PostgreSQL)
                               ├─► Wompi: cobros y medios de pago
                               ├─► Correo: recuperar contraseña
                               └─► WhatsApp: preparado, todavía apagado
```

- **Página web** (`apps/web`): lo que se ve en el navegador.
- **API** (`apps/api`): la única que habla con la base de datos. Maneja cuentas, precios, predicciones, alarmas, pagos y tareas automáticas.
- **Motor de predicción** (`packages/prediction`): cálculo propio, sin servicios externos ni inteligencia artificial de terceros.
- **Importadores** (`packages/database/scripts`): leen los archivos oficiales del DANE y los cargan.
- **Pruebas automáticas.** Cada cambio que se sube a GitHub pasa por 17 pruebas del motor, 30 de la API, revisión de tipos y de formato.
- **Despliegue.** La guía para publicar en AWS está en `infra/aws`.

### 3.5 Seguridad

- La tarjeta **nunca pasa por nuestros servidores**: el navegador la entrega directamente a Wompi y nosotros solo guardamos una referencia para cobrar.
- Las contraseñas se guardan cifradas (bcrypt) y las sesiones se pueden cerrar en todos los dispositivos.
- Hay protección contra ataques comunes: HTTPS, cookies seguras, anti-CSRF, límite de intentos y validación de todo lo que entra.
- Hay dos roles separados, tendero y administrador. Cada acción del administrador queda registrada.
- Wompi avisa cada pago con un mensaje firmado. Si llega dos veces, no se cobra doble.
- La base de datos se respalda cada día, cifrada, en AWS (programado en el servidor según `infra/aws`).

---

## 4. De dónde sale la información

| Dato | Fuente oficial | Frecuencia | Qué tenemos cargado |
| --- | --- | --- | --- |
| Precio del arroz en molinos: bulto, empacado y paddy verde | **DANE-SIPSA**, serie de precios de arroz y subproductos en molinos ([dane.gov.co](https://www.dane.gov.co/index.php/estadisticas-por-tema/agropecuario/sistema-de-informacion-de-precios-sipsa)) | Mensual, publicada días después de cerrar el mes | 167 meses por producto, de enero de 2013 a noviembre de 2026 |
| Área sembrada y producción de arroz mecanizado | **DANE y Fedearroz**, Encuesta Nacional de Arroz Mecanizado, ENAM ([dane.gov.co](https://www.dane.gov.co/index.php/estadisticas-por-tema/agropecuario/encuesta-de-arroz-mecanizado)) | Semestral, publicada en agosto y febrero | 53 semestres, de 2000-I a 2026-I |
| Intención de siembra | Anuncios de Fedearroz o del Ministerio de Agricultura, cargados a mano | Cuando se anuncia | Ninguna todavía |

### 4.1 Cómo se calcula el precio nacional

El DANE reporta el precio por tonelada en cada municipio con molinos. Arrox saca el **promedio simple** de los municipios de ese mes, le pone fecha del día 15 (la mitad del mes) y lo convierte a la presentación de cada producto:

| Producto en Arrox | Producto del DANE | Conversión |
| --- | --- | --- |
| Arroz blanco, bulto de 50 kg | Arroz blanco en bulto | precio por tonelada × 0,05 |
| Arroz blanco empacado, arroba de 12,5 kg | Arroz blanco empacado | precio por tonelada × 0,0125 |
| Arroz paddy verde, tonelada | Arroz paddy verde | igual |

Últimos precios (noviembre de 2026): bulto **$160.100**, arroba empacada **$46.000**, paddy verde **$1.566.000** por tonelada.

### 4.2 Lo que no tenemos

- **Precios por marca** (Diana, Roa, Florhuila…) **o por calidad** (excelso, premium). El DANE no los publica, así que esos productos están ocultos hasta tener una fuente propia.
- **Precios al detal en tiendas.** El dato es en molino, el primer eslabón. El tendero paga algo más por transporte e intermediarios; lo que sirve es hacia dónde se mueve el precio.
- **Precios semanales o diarios.** El DANE publica uno por mes. Cuando el tendero mira la página, el último precio puede tener hasta 5 o 6 semanas.

---

## 5. Cómo se sacan las predicciones

El motor está en `packages/prediction`. Las fórmulas exactas están en `docs/tecnico/modelo-de-prediccion.md`. Aquí va en palabras sencillas.

### 5.1 Paso a paso

1. **Ordena los datos.** Pasa el precio mensual a un precio por semana. Las semanas sin dato se rellenan con una línea recta entre un mes y el siguiente, pero quedan marcadas para no tomarlas nunca como datos reales.
2. **Calcula cinco pronósticos distintos:**
   - **"No cambia"**: el precio se queda como está.
   - **Inercia**: si el último mes subió, sigue subiendo un poco y se va frenando. Con los datos del DANE, cuando el precio sube un mes, el siguiente tiende a subir también.
   - **Tendencia amortiguada (Holt)**: sigue la tendencia reciente, frenándola.
   - **Temporada**: lo que suele pasar en cada mes del año, por ejemplo en épocas de cosecha.
   - **Línea recta** de las últimas 12 semanas.
3. **Se examina con el pasado.** Se para en hasta 36 fechas de los últimos 3 años, predice como si no supiera lo que vino después y compara con lo que de verdad pasó, solo contra datos reales.
4. **Elige la mezcla que menos se equivocó.** "No cambia" e inercia siempre compiten. Los otros tres solo entran si, cada uno por su lado, le ganan a "no cambia" por al menos 5 %. La mezcla final también tiene que ganarle por 5 %; si no, la predicción es "el precio no cambia".
5. **Mira el paddy verde.** El arroz blanco se hace con paddy; si el paddy sube, el blanco suele subir semanas después. El motor mide ese retraso y lo usa **solo si baja el error del examen** al menos 5 %.
6. **Mira la siembra.** Menos siembra hoy es menos cosecha en unos meses. El motor mide ese efecto y también lo usa **solo si baja el error**.
7. **Arma el rango del 80 %.** Lo calcula con los errores reales del examen: el precio debería caer dentro del rango 8 de cada 10 veces.
8. **Decide la tendencia.** Si al final del plazo el cambio es de 2 % o más, dice "sube" o "baja"; si no, "estable".
9. **Calcula la confianza.** Es el porcentaje de veces que el motor acertó, en el examen, si el precio subía, bajaba o se quedaba quieto.
10. **Escribe la explicación.** Arma de 2 a 5 frases para el tendero. Por ejemplo: "El precio viene subiendo 0,4 % por semana en el último mes."

### 5.2 Siempre lo revisa una persona

El motor nunca publica solo. Cada predicción nace como **borrador** y pasa por tres pasos:

1. El administrador la revisa: gráfica, rango, confianza y frases.
2. Si sabe algo que el modelo no sabe (paro arrocero, importaciones, clima, decisiones del Gobierno), puede **ajustar el precio esperado** y dejar una nota. El valor original del modelo queda guardado para comparar después quién acertó más.
3. La aprueba y la publica.

Al publicar pasan tres cosas:

- Todos los suscriptores reciben el aviso en la página.
- Quienes tienen alarma en un producto que la predicción ve subir reciben un aviso para comprar antes de la subida.
- La predicción anterior pasa al historial.

### 5.3 La predicción de hoy (borrador, sin publicar)

| Producto | Precio actual | Esperado en 12 semanas | Rango del 80 % | Tendencia | Confianza | Método |
| --- | --- | --- | --- | --- | --- | --- |
| Arroz blanco (bulto) | $160.100 | $162.650 | $154.550 – $170.750 | Estable (+1,6 %) | 29 % | 80 % inercia, 20 % "no cambia" |
| Arroz blanco empacado (arroba) | $46.000 | $46.000 | $43.950 – $48.050 | Estable | 42 % | "No cambia" |
| Paddy verde (tonelada) | $1.566.000 | $1.566.000 | $1.424.000 – $1.708.000 | Estable | 39 % | "No cambia" |

---

## 6. Qué tan seguro es confiar en la página

### 6.1 Los datos: muy confiables

Los precios y la siembra son los **oficiales del DANE**, cargados sin modificar, salvo el promedio nacional y la conversión de tonelada a bulto o arroba. Cualquiera puede verificarlos en dane.gov.co. Cada precio guarda su fuente y cuántos municipios lo componen.

### 6.2 La predicción: útil, pero sin magia

Para saber qué tan bien predice, se hizo un **examen honesto**:

- Se paró en cada mes de los últimos 3 años, predijo solo con lo que se sabía entonces y lo comparó con lo que pasó después.
- Lo compara contra la opción más simple: decir que "el precio no cambia".
- Se puede repetir en cualquier momento con `npm run forecast:evaluate`.

| Producto | Plazo | Error del motor | Error de "no cambia" | El precio cayó dentro del rango |
| --- | --- | --- | --- | --- |
| Arroz blanco (bulto) | 1 mes | 1,4 % | 1,4 % | 91 % |
| | 2 meses | 2,5 % | 2,6 % | 85 % |
| | 3 meses | **3,3 %** | 3,6 % | 82 % |
| Arroz blanco empacado | 1 mes | 1,4 % | 1,4 % | 91 % |
| | 2 meses | 2,4 % | 2,3 % | 85 % |
| | 3 meses | 2,8 % | 2,8 % | 79 % |
| Paddy verde | 1 mes | 2,2 % | 2,1 % | 86 % |
| | 2 meses | 3,9 % | 3,7 % | 82 % |
| | 3 meses | 5,2 % | 4,9 % | 73 % |

**Cómo leerlo:**

- **El error es bajo:** en el bulto, de 1,4 % a 3,3 %. Pero el precio del arroz cambia despacio, así que "no cambia" también acierta casi igual.
- **El motor mejora un poco a "no cambia" en el bulto a 2 y 3 meses.** En el empacado lo iguala. En el paddy queda un poco peor.
- **Lo más valioso es el rango.** Si la página dice "entre $154.550 y $170.750", el precio real cayó dentro 8 o 9 de cada 10 veces en el arroz blanco. En el paddy a 3 meses, solo 7 de cada 10.
- **Acertar la dirección es difícil.** La confianza de hoy (29 % a 42 %) es la tasa real de aciertos de si sube, baja o se mantiene. No es la probabilidad de que el precio llegue al número exacto.

### 6.3 La siembra: buena señal a mediano plazo

Desde 2013, cuando la siembra cae, el precio tiende a subir después. Las 4 veces que cayó más de 10 %, el bulto cambió así en los 6 meses siguientes:

| Semestre | Cambio de la siembra | Cambio del bulto en 6 meses |
| --- | --- | --- |
| 2014-I | −18 % | +33 % |
| 2018-I | −19 % | 0 % |
| 2021-II | −25 % | +27 % |
| 2025-II | −18 % | +4 % |

**La situación actual:**

- En el primer semestre de 2026 se sembraron **324.554 hectáreas**, **22,3 % menos** que un año antes.
- Es la tercera caída seguida: −7,8 %, −17,8 % y −22,3 %.
- Desde que salió ese dato (11 de agosto), el bulto va **+8,7 %**.

Aun así, **no mejora la predicción a 1-3 meses**: forzando su uso en el examen, el bulto empeoró un poco. Por eso el motor no la usa para el número y la página la muestra como contexto aparte.

### 6.4 Lo que la página no puede anticipar

- **Hechos nuevos:** paros, importaciones, cambios de aranceles, decisiones del Gobierno, El Niño o inundaciones que todavía no se reflejen en los datos. Para eso está la revisión humana.
- **El rezago del DANE:** el dato del mes llega días después de cerrar el mes.
- **Diferencias locales:** el precio en molino es nacional; en cada pueblo puede ser distinto.

### 6.5 Cómo comunicarlo al tendero

- Presentar la página como **una ayuda para decidir**, no como una garantía. La página ya lo dice en cada predicción.
- Destacar el **rango** y las **alarmas** más que el número exacto.
- No publicar predicciones de "sube" o "baja" con confianza baja sin revisarlas. El motor ya marca con "Tómelo con cuidado" cuando la confianza es menor de 50 %.

---

## 7. Cada cuánto es necesario cargar la información

### 7.1 Calendario

| Cuándo | Qué hacer | Dónde |
| --- | --- | --- |
| **Cada mes**, apenas el DANE publique el SIPSA del mes anterior (normalmente en la primera o segunda semana) | Cargar el precio del mes de los tres productos, con fecha del día 15 | `/admin/precios`. Para sacar el promedio: `npm run db:import-sipsa -- <archivo del año>` |
| **Cada mes**, justo después | Generar la predicción a 12 semanas, revisarla, ajustarla si hace falta, aprobarla y publicarla | `/admin/predicciones` |
| **Cada seis meses**: agosto (primer semestre) y febrero (segundo semestre) | Cargar la siembra del DANE | `npm run db:import-enam` |
| **Cuando Fedearroz o el Ministerio anuncien** cuánto se va a sembrar | Cargar la intención de siembra con fecha y fuente | `/admin/siembra` |
| **Cada tres meses** (recomendado) | Repetir el examen del motor para ver si sigue acertando | `npm run forecast:evaluate` |
| **Cuando alguien pague por fuera de Wompi** | Activar su suscripción a mano | `/admin/usuarios` |

Los archivos que vayas a cargar se guardan en `informacion/cargar-a-la-pagina`.

### 7.2 Lo que corre solo

| Tarea | Frecuencia |
| --- | --- |
| Fin de la prueba gratis, cobro automático, renovaciones y reintentos de cobros fallidos | Cada hora |
| Confirmar con Wompi los pagos pendientes | Cada hora |
| Alarmas de precio a los tenderos | Al guardar un precio nuevo y al publicar una predicción |
| Respaldo de la base de datos | Diario, a las 3 a. m., una vez el servidor esté montado según `infra/aws` |
| Pruebas automáticas del código | En cada cambio que se sube a GitHub |

### 7.3 Si no se carga a tiempo

- **Si pasa un mes sin cargar precios**, el tendero ve un precio cada vez más viejo y las alarmas no suenan. Las alarmas solo avisan con precios de menos de 45 días.
- **Si pasa un mes sin publicar predicción**, la anterior sigue visible, pero su plazo se va acabando.

Por eso lo más importante es la rutina mensual: **precios y luego predicción**.

---

## 8. Pendientes y riesgos

| Tema | Estado | Qué hacer |
| --- | --- | --- |
| Predicción de diciembre | En borrador, sin publicar | Revisarla y publicarla en `/admin/predicciones` |
| Avisos por WhatsApp | Programados, pero apagados | Activar la cuenta de WhatsApp Business y las plantillas cuando se decida |
| Precios por marca y calidad | Sin fuente oficial | Conseguir una fuente propia (molinos, mayoristas) si se quieren mostrar |
| Precisión del motor | Apenas le gana a "no cambia" | Repetir el examen cada tres meses; agregar fuentes nuevas solo si lo mejoran |
| Rezago del DANE | El dato mensual llega con semanas de retraso | Complementar con precios propios cuando haya, vía CSV |
| Corrección automática de la integración continua (Auto-fix) | Sin activar | El dueño del repositorio la activa desde la aplicación |
| Tarifa de Wompi por medio de pago | Sin confirmar oficialmente | Confirmarla en el panel de Wompi antes de lanzar (ver `docs/negocio`) |

---

## 9. Dónde encontrar más detalle

| Documento | Contenido |
| --- | --- |
| `docs/tecnico/modelo-de-prediccion.md` | Todas las fórmulas del motor, constantes y resultados |
| `docs/tecnico/arquitectura.md` | Estructura del sistema, suscripción y seguridad |
| `docs/tecnico/api.md` | Todas las rutas de la API |
| `docs/operacion/manual-admin.md` | Manual del administrador paso a paso |
| `docs/negocio/costos-y-punto-de-equilibrio.md` | Costos mensuales y punto de equilibrio |
| `informacion/cargar-a-la-pagina/LEEME.md` | Qué archivos cargar y cómo |
| `informacion/bol-ENAM-Isem2026.pdf` | Boletín del DANE sobre la siembra del primer semestre de 2026 |
