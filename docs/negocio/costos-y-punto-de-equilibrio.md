# Arrox: costos mensuales reales y punto de equilibrio

> Investigación hecha el **7 de diciembre de 2026**, con fuentes oficiales de cada proveedor cuando fue posible.
> Los valores marcados como **(estimado)** no se pudieron confirmar en una fuente oficial o dependen del uso real.
> La misma cuenta con una suscripción de $20.000 está en `informacion/informes/cuenta-suscripcion-20000.md`.
> Esto no es asesoría tributaria ni legal. Lo de impuestos hay que confirmarlo con un contador antes de inscribirse en un régimen.

---

## 0. Supuestos base

| Supuesto | Valor |
|---|---|
| Precio de la suscripción | $12.000 COP/mes, un solo plan, 7 días gratis |
| **TRM usada en todo el documento** | **$3.523,12 COP por USD**, vigente del 5 al 7 de dic. de 2026 (Superfinanciera, publicada en datos.gov.co) |
| SMMLV 2026 | $1.750.905 (Decreto 1469 de 2025; el Decreto 0159 de 2026 lo ratificó transitoriamente) |
| UVT 2026 | $52.374 (Resolución DIAN 000238 de 2025) |
| Región AWS | us-east-1 (N. Virginia), la más barata. La latencia desde Colombia sirve para una app liviana |
| Forma jurídica (escenarios Mínimo y Recomendado) | Persona natural comerciante en el Régimen Simple (RST) |
| Forma jurídica (escenario con WAF) | SAS pequeña en RST |
| Activos para calcular la Cámara de Comercio | $10.000.000 COP (ejemplo) |

Nota: el SMMLV de 2027 todavía no estaba decretado a esta fecha. Y el proyecto de UVT 2027 de la DIAN propone $55.673, pero tampoco está en firme.

---

## 1. Tasa de cambio

- **TRM: $3.523,12 COP/USD**, vigente del 5 al 7 de diciembre de 2026. Fuente: dataset oficial de la TRM de la Superintendencia Financiera en datos.gov.co.
- Días anteriores, para referencia: 4-dic $3.517,43; 3-dic $3.468,37; 2-dic $3.490,60.
- Todos los costos en USD se pasan a COP con esta TRM. Si el dólar sube un 5 %, la parte en USD sube un 5 %. Es una parte pequeña del costo total (ver sección 9).

---

## 2. Wompi (pasarela de pagos)

### 2.1 Tarifa

| Concepto | Valor | Fuente / estado |
|---|---|---|
| Comisión por transacción aprobada (pagos en línea: links de pago, checkout, API) | **2,65 % + $700 COP** | Bancolombia (dueño de Wompi): "2,65% + $700 + impuestos por cada transacción aprobada". Enter.co (oct. 2026) la confirma como tarifa general vigente |
| IVA | 19 % **sobre la comisión** (no sobre la venta) | Documento de Wompi para comercios |
| Cuota mensual / suscripción | **$0** ("Gratis") | Bancolombia |
| Costo extra por cobros recurrentes / tokenización | No se publica ningún cargo extra. La API de "fuentes de pago" no menciona costo | docs.wompi.co. **No confirmado oficialmente que sea $0**: confirmarlo con Wompi |
| QR (Bancolombia/Nequi) | 1 % + IVA (solo personas naturales, presencial) | Cambio / Enter, sept.–oct. 2026. **No aplica** a la suscripción |
| Datáfono / tarjeta presencial | 1,98 % + IVA | No aplica |

**Sobre tarjeta, PSE y Nequi:** wompi.com bloquea la lectura automática (403), así que no se pudo leer la tabla oficial por medio de pago. Todas las fuentes coinciden en que el plan general para pagos en línea es 2,65 % + $700 + IVA. Un documento viejo de Wompi menciona un "1,44 %" que "se suma" con débito, crédito o PSE, pero la frase es ambigua y no está fechada. **Confirmar la tarifa por medio de pago en el panel de Wompi antes de lanzar.**

**Qué medios sirven para cobro recurrente automático** (docs.wompi.co, "Fuentes de pago"): **tarjetas, Nequi, DaviPlata y Botón Bancolombia** se pueden tokenizar. **PSE no se puede tokenizar.** El tendero que pague con PSE tiene que pagar a mano cada mes (con un link de pago), y eso sube la cancelación.

### 2.2 Cuánto queda por cada $12.000

| Concepto | COP |
|---|---|
| Precio cobrado | 12.000,00 |
| Comisión 2,65 % | −318,00 |
| Valor fijo | −700,00 |
| IVA 19 % sobre la comisión (1.018 × 19 %) | −193,42 |
| **Total Wompi** | **−1.211,42 (10,10 % del precio)** |
| **Neto después de Wompi** | **10.788,58** |

El valor fijo de $700 pesa mucho en un ticket de $12.000: es el 5,8 % del precio por sí solo. Un **plan anual** (por ejemplo $120.000/año) bajaría la comisión efectiva a cerca del 3,8 % con IVA. Es buena idea para más adelante.

### 2.3 Retenciones que Wompi puede practicar

Las retenciones **no son un costo adicional**: son anticipos de impuestos que luego se descuentan en la declaración. Pero sí reducen el dinero que llega a la cuenta cada mes.

| Retención | Qué dice la norma | Para Arrox |
|---|---|---|
| **ReteFuente (renta)** | 1,5 % sobre pagos con tarjeta débito/crédito (art. 1.3.2.1.8, Decreto 1625 de 2016), practicada por el adquirente o agregador | **No aplica si estás en el RST.** El art. 911 del ET y el Oficio DIAN 903790 de 2020 dicen que los del SIMPLE no son sujetos de esta retención. Hay que enviarle a Wompi el RUT con la responsabilidad del RST para que no la practique |
| Proyecto de ReteFuente del 1,5 % para PSE, QR y otros pagos electrónicos | Borrador de decreto de MinHacienda (oct. 2025). El Gobierno anunció 0 % para billeteras (Nequi, DaviPlata) y Bre-B | **Estado final no confirmado.** Verificar con el contador |
| **ReteICA** | Depende del municipio. Wompi expide certificados de ICA cada bimestre, así que sí la practica | Es un anticipo del ICA. En el RST el ICA va dentro del impuesto unificado. Pedir el certificado y descontarlo |
| **ReteIVA** | Solo aplica si la venta tiene IVA | Si la suscripción no lleva IVA (ver 7.5), no aplica |

---

## 3. Hosting: comparación de arquitecturas

Precios mensuales en USD, solo infraestructura.

### a) Todo en AWS "clásico" (EC2 + RDS)

| Recurso | Precio | USD/mes |
|---|---|---|
| EC2 t4g.small (2 vCPU, 2 GB), Linux, on-demand | $0,0168/h × 730 h | 12,26 |
| EBS gp3 20 GiB | $0,08/GiB-mes | 1,60 |
| IPv4 pública | $0,005/h × 730 h | 3,65 |
| RDS PostgreSQL db.t4g.micro, Single-AZ | $0,016/h × 730 h (fuentes de terceros; la tabla oficial no se pudo leer) | 11,68 |
| Almacenamiento RDS 20 GB | ≈ $0,115/GB-mes **(estimado)** | 2,30 |
| Respaldos automáticos de RDS (hasta el tamaño de la base) | Incluidos | 0,00 |
| Route 53: zona alojada + consultas | $0,50 + ≈$0,40/millón | 0,90 |
| **Total aproximado** | | **≈ 32,40** |

Una t4g.micro ($0,0084/h ≈ $6,13) ahorraría unos $6, pero con 1 GB de RAM Next.js queda justo.

### b) Vercel + API aparte + Postgres gestionado

| Recurso | Precio | USD/mes |
|---|---|---|
| Vercel **Pro** (el plan Hobby es para uso personal y no comercial según los términos de Vercel; un SaaS que cobra necesita Pro) | $20 por desarrollador, incluye $20 de crédito de uso | 20,00 |
| API Express en Render (instancia < 1 CPU, 512 MB) | $7 (workspace Hobby $0) | 7,00 |
| Postgres: **Neon** Launch, ejemplo de carga intermitente de Neon | ≈ $15 (pago por uso: $0,106/CU-h + $0,35/GB-mes) | ≈ 15,00 |
| Alternativas de Postgres | Render Postgres desde $6 (256 MB) · Supabase Pro $25 (su plan Free pausa el proyecto tras 1 semana inactivo y no trae respaldos) | 6 – 25 |
| Alternativa para la API | Railway Hobby $5/mes con $5 de uso incluido (≈$10/GB RAM-mes, ≈$20/vCPU-mes) | 5 – 10 **(estimado)** |
| **Total aproximado** | | **≈ 33 – 52** |

Fly.io no publicó precios legibles en su página, así que no se incluye.

### c) Lo más barato razonable: un solo VPS de AWS Lightsail

| Plan Lightsail (Linux, con IPv4) | RAM | vCPU | SSD | Transferencia | USD/mes |
|---|---|---|---|---|---|
| $5 | 0,5 GB | 2 | 20 GB | 1 TB | 5 |
| **$7** | 1 GB | 2 | 40 GB | 2 TB | **7** |
| **$12** | 2 GB | 2 | 60 GB | 3 TB | **12** |
| $24 | 4 GB | 2 | 80 GB | 4 TB | 24 |

- Next.js, Express y PostgreSQL caben en la misma instancia. **El precio ya incluye la IPv4 y la transferencia** (no hay los $3,65 de EC2).
- Snapshots: $0,05/GB-mes.
- Si se quiere base de datos gestionada en Lightsail: desde $15/mes (1 GB) o $30 (2 GB, cifrada).
- Con 1 GB de RAM, compilar Next.js en el servidor puede quedarse sin memoria. Conviene compilar en GitHub Actions y subir el resultado, o agregar swap.

### Free Tier de AWS (cómo funciona desde julio de 2025)

- Las cuentas nuevas reciben **$100 en créditos, más hasta $100 adicionales** por usar ciertos servicios: **hasta $200**.
- **Plan Free:** dura **6 meses o hasta que se acaben los créditos**, lo que pase primero. Después la cuenta se cierra si no pasas al plan pagado. **Plan Paid:** también recibe los créditos.
- Hay más de 30 servicios "siempre gratis" dentro de ciertos límites (por ejemplo, CloudWatch: métricas básicas y 10 alarmas).
- **EC2 t4g.small:** prueba gratuita de 750 h/mes **solo hasta el 31 de diciembre de 2026**. Ya casi termina, así que no cuenta.
- **Lightsail:** 3 meses gratis (750 h/mes) en algunos planes ($5, $7 o $12 con IPv4), **un solo plan por cuenta**.
- Conclusión: el free tier da unos meses de colchón, pero **no hay que meterlo en el costo mensual permanente**.

### Recomendación

**Lightsail de $12 (2 GB), con Next.js + Express + PostgreSQL en la misma máquina, detrás de Cloudflare Free.**
Cuesta entre la mitad y la cuarta parte de las otras opciones, aguanta de sobra unos miles de tenderos que consultan precios y se administra en un solo lugar. Cuando crezca, el siguiente paso natural es sacar la base de datos a Lightsail Managed DB ($15) o a RDS.

---

## 4. Seguridad

| Opción | Precio | Notas |
|---|---|---|
| **AWS Shield Standard** | **Gratis**, automático | Protección básica contra DDoS en capas 3 y 4 |
| **AWS WAF (precio vigente hasta el 31-ene-2027)** | Web ACL **$5/mes** + **$1/regla/mes** + **$1/grupo de reglas gestionado/mes** + **$0,60 por millón de requests** | Bot Control desde $10/mes. CAPTCHA $0,40 por 1.000 intentos |
| AWS WAF (nuevo precio desde el 1-feb-2027) | **$0,01/h por recurso protegido (≈ $7,30/mes)** + $0,60/millón. Web ACL, reglas y grupos sin cargo | Para Arrox quedaría en ≈ **$7,90/mes** |
| **CloudFront, planes de tarifa plana** | **Free: $0** (1 M requests, 100 GB, **WAF con 5 reglas**, DDoS, DNS de Route 53) · **Pro: $15/mes** (10 M requests, 25 reglas WAF, logs) | Es la forma **más barata de tener AWS WAF**. Sirve con origen en EC2 o Lightsail |
| **Cloudflare Free** | **$0** | DDoS sin límite, WAF con el "Free Managed Ruleset", protección contra bots simples, SSL universal y CDN |
| Cloudflare Pro | $20/mes (pago anual) o $25/mes (pago mensual), por dominio | Reglas WAF gestionadas completas |
| Certificado SSL | **$0** | Let's Encrypt (Certbot), AWS ACM (gratis en CloudFront o ALB) o SSL universal de Cloudflare |

**Costo de AWS WAF "clásico" para Arrox** (escenario con WAF): web ACL $5 + 4 grupos gestionados de AWS (Core rule set, Known bad inputs, SQL database, IP reputation) $4 + 1 regla de límite de tasa $1 + ~1 M requests $0,60 = **$10,60/mes**.
Ojo: **AWS WAF no se puede poner directo sobre una EC2 ni una Lightsail.** Necesita CloudFront, un ALB (≈ $16+/mes más) o API Gateway. Por eso, si se quiere AWS WAF, lo lógico es ponerlo en CloudFront.

### ¿Vale la pena AWS WAF al inicio? Respuesta honesta: **no todavía.**

1. Arrox es una app de consulta, con pocos formularios (login, registro, pago) y sin subida de archivos. Los pagos con tarjeta pasan por Wompi, así que **los datos de tarjeta nunca tocan el servidor de Arrox**.
2. **Cloudflare Free cubre gratis lo que más se necesita al principio**: DDoS, reglas gestionadas básicas, bloqueo de bots simples y SSL.
3. Al inicio, el riesgo real está en el código, no en el perímetro. Lo que más protege, y no cuesta nada:
   - Límite de intentos en login y en recuperar contraseña (por ejemplo, `express-rate-limit`).
   - Contraseñas con argon2 o bcrypt, y consultas SQL parametrizadas.
   - `helmet` y CORS restringido.
   - **Verificar la firma de los eventos (webhooks) de Wompi**.
   - 2FA para el panel del administrador y para la cuenta de AWS (root con MFA).
   - Actualizaciones automáticas del sistema operativo y un firewall que solo acepte tráfico de Cloudflare.
   - Respaldos **probados** (restaurarlos de verdad al menos una vez).
4. **Cuándo sí activarlo:** con ataques de fuerza bruta o scraping que Cloudflare Free no frene, o cuando haya más de 1.000 suscriptores. Para entonces, lo más barato es la **tarifa plana de CloudFront (Free $0 o Pro $15)** o **Cloudflare Pro ($20)**, no el WAF suelto.

---

## 5. Correo

| Servicio | Precio | Uso |
|---|---|---|
| **Amazon SES** (transaccional: recuperar contraseña, avisos) | **$0,10 por 1.000 correos** (adjuntos: $0,12/GB) | 1.000 correos al mes ≈ $0,10. Las cuentas nuevas empiezan en "sandbox" y hay que pedir acceso a producción |
| Zoho Mail **Forever Free** (correo corporativo) | **$0**, hasta 5 usuarios con dominio propio y 5 GB por usuario | Opción mínima para tener contacto@arrox… |
| Zoho Mail Lite / Premium | Solo con pago anual. El precio no se pudo leer en la página **(no confirmado)** | |
| **Google Workspace Business Starter** (precio oficial de Google para Colombia) | **COP 29.200/usuario/mes** con plan anual · COP 35.000 con plan flexible | Opcional. Incluido solo en el escenario con WAF |

---

## 6. Respaldos y monitoreo

| Servicio | Precio | Notas |
|---|---|---|
| S3 Standard (copias diarias de `pg_dump`, cifradas) | $0,023/GB-mes | Unos 2 GB de copias ≈ $0,05. Lo pongo en $0,10 con las solicitudes |
| Snapshots automáticos de Lightsail | $0,05/GB-mes | ≈ $1/mes **(estimado)** según el tamaño real |
| Respaldos automáticos de RDS | Gratis hasta el tamaño de la base | Incluyen restauración a un punto en el tiempo |
| CloudWatch | Siempre gratis: métricas básicas y **10 alarmas** | Las alarmas extra cuestan $0,10 cada una. Los logs se cobran por GB, ≈ $1/mes **(estimado)** |
| **UptimeRobot** | El plan Free es **solo para uso personal y no comercial** desde el 1-dic-2024. **Solo: desde $7/mes** (pago anual) o $8 (mensual) | Un SaaS que cobra no debería usar el plan Free |

---

## 7. Costos legales y contables en Colombia

### 7.1 Renovación de la matrícula mercantil (Cámara de Comercio)

Tarifas 2026 (Confecámaras, Decreto 1074 de 2015 modificado por el Decreto 045 de 2024). **La fórmula es la misma para persona natural y para sociedad:**

- Activos hasta $78.715.000: **$24.220 + 8.477 × (activos / 1.000.000)**
- Formulario RUES: $8.500. Certificado de matrícula: $6.100. Certificado de existencia y representación (SAS): $12.100.
- Si se registra además un establecimiento de comercio (no hace falta para una operación 100 % en línea): +$48.400.

| Activos | Renovación + formulario | Al mes (/12) |
|---|---|---|
| $5.000.000 | $75.105 | $6.259 |
| **$10.000.000 (usado aquí)** | **$117.490** | **$9.791** |
| $20.000.000 | $202.260 | $16.855 |

Plazo: hasta el 31 de marzo de cada año. Las tarifas de 2027 pueden cambiar: hay un proyecto de decreto de MinCIT (oct. 2026) para redistribuir los rangos.

### 7.2 Contador

No hay tarifa regulada. Rangos publicados: **$300.000 – $900.000/mes** para contabilidad mensual de una persona natural o empresa pequeña (Alegra), y $800.000 – $1.500.000 para una pyme con IVA y retenciones (cuantomecuesta.com, sin verificar). Valores usados en este documento **(estimados)**:

- Mínimo: **$150.000/mes**. Es un contador por horas que solo hace los anticipos bimestrales del RST, la declaración anual y revisa los certificados de Wompi. Está por debajo del rango publicado y depende de conseguirlo.
- Recomendado: **$350.000/mes**.
- SAS con WAF: **$600.000/mes**.

### 7.3 Facturación electrónica DIAN

- **"Facturación Gratuita DIAN": $0.** La puede usar cualquier persona natural o jurídica, e incluye la firma digital gratis (vigencia de 1 año).
- Limitación: se factura a mano. Con suscripción mensual sale **una factura por cada cobro**. Con 40 tenderos se puede a mano; con varios cientos hace falta un proveedor tecnológico con API, que se pueda conectar a los webhooks de Wompi. Valor usado: **$100.000/mes (estimado)**, solo en el escenario con WAF. Cotizar.
- Los inscritos en el RST están obligados a facturar electrónicamente.

### 7.4 Régimen Simple de Tributación (RST)

- Pueden entrar personas naturales y sociedades con ingresos brutos del año anterior por debajo de **100.000 UVT** (≈ $5.237 millones en 2026).
- Es un impuesto sobre **ingresos brutos** e incluye el ICA. Se paga con anticipos bimestrales y una declaración anual.
- La tarifa depende del grupo de actividad, y la DIAN dice que manda la actividad real, no solo la que aparece en el RUT:
  - **"Demás actividades" (art. 908 num. 2, que es donde probablemente cae un SaaS de información):** **1,6 %** para ingresos de 0 a 6.000 UVT/año. Luego 2,0 %, 3,5 % y 4,5 %.
  - **Servicios profesionales, de consultoría y científicos (predomina el factor intelectual):** **5,9 %** para 0 a 1.000 UVT por bimestre. Luego 7,3 %, 12 % y 14,5 % (Ley 2155 de 2021, revivida por la Sentencia C-540 de 2023).
  - **Definir el grupo con el contador.** Aquí se usa el 1,6 % y se muestra la sensibilidad con el 5,9 %.
- Hay un proyecto de ley de 2026 (477/2026 Cámara – 328/2026 Senado) que modificaría el art. 908. **No se sabe si se aprobó.**
- **Alternativa:** en el régimen ordinario, una persona natural paga 0 % de renta sobre las primeras 1.090 UVT de renta líquida gravable. Con pocos suscriptores podría salir más barato que el RST, pero ahí sí aplican la ReteFuente del 1,5 % de Wompi y el ICA municipal. Es una decisión para tomar con el contador.

### 7.5 IVA sobre la suscripción

- **Es probable que la suscripción esté EXCLUIDA de IVA.** El art. 476, numeral 21, del Estatuto Tributario excluye el "suministro de páginas web, servidores (hosting), computación en la nube (cloud computing)". La DIAN aplica esta exclusión a SaaS cuando el servicio cumple las características esenciales del cloud computing: Concepto 17056 de 2017, reafirmado en 2024, y Oficio 13566 de 2026, que dice que **hay que analizar cada caso**.
  → Si está excluida, **no se cobra IVA, sin importar los ingresos**.
- Si la DIAN la considerara gravada (por ejemplo, como venta de información o contenido):
  - **Persona natural:** pasa a ser responsable de IVA si en el año anterior sus ingresos brutos de actividades gravadas fueron **≥ 3.500 UVT = $183.309.000 en 2026** (UVT $52.374). Hay otros topes: consignaciones, contratos y no tener más de un establecimiento. A $12.000 por suscriptor, eso son unos **1.273 suscriptores pagando todo el año**.
  - **Sociedad (SAS):** siempre es responsable si el servicio está gravado.
  - En ese caso los $12.000 tendrían que **incluir** el IVA (base de $10.084) o el precio subiría a $14.280.
- **Recomendación:** pedir al contador un concepto escrito sobre la exclusión antes de facturar.

### 7.6 Protección de datos (Ley 1581 de 2012)

- **Obligatorio y sin costo:** política de tratamiento de datos, aviso de privacidad y autorización expresa (casilla) al registrarse. Arrox guarda nombre, correo, teléfono y pagos de los tenderos.
- **RNBD (Registro Nacional de Bases de Datos, SIC):** según el Decreto 090 de 2018, **NO están obligadas las personas naturales** ni las sociedades con **activos totales ≤ 100.000 UVT**. Arrox **no tiene que inscribirse** por ahora.

---

## 8. Dominios (sin revendedores)

### Quién es quién

- **.com:** el registro (registry) es **Verisign**. **No vende al público**: solo vende a registradores acreditados por ICANN. El precio mayorista subió de **$10,26 a $10,97** el **1 de noviembre de 2026**, y ICANN cobra **$0,20** más. **Costo mínimo posible: $11,17/año.**
- **.co / .com.co:** el registro es **.CO Internet S.A.S.**, que opera el ccTLD de Colombia por contrato con **MinTIC**. Fue de Neustar desde 2014 y desde 2020 es parte de **GoDaddy Registry**, que se maneja separado del GoDaddy que vende al público. **Tampoco vende directo al público**: hay que ir por un registrador acreditado. Dicho de forma honesta: cualquier .co paga su tarifa a ese registro, se compre donde se compre. Lo que sí se puede evitar es el **sobreprecio del revendedor**.

### Registrador recomendado: Cloudflare Registrar (precio de costo)

Cloudflare cobra lo que le cobran el registro e ICANN, **sin margen**, y el precio de renovación es el mismo que el de registro. Requisito: el dominio tiene que usar el DNS de Cloudflare, que en todo caso es gratis y ya está en la arquitectura recomendada.
Según su página de políticas por TLD, Cloudflare **sí vende .co y .com.co** (y también net.co y nom.co).

| Dominio | Cloudflare (al costo) | Otro registrador, como referencia | Comentario |
|---|---|---|---|
| **.com** | **$11,17/año** (desde el 1-nov-2026). La lista de terceros cfdomainpricing.com todavía muestra $10,46, que es el precio anterior | — | El más barato y sin sorpresas |
| **.com.co** | **$15,00/año** (registro y renovación) | Dynadot $17,70 | Buena señal local y barato |
| **.co** | **$30,00/año** (registro y renovación) | Dynadot $15,50 el primer año, pero **$31,20 al renovar** | Las "ofertas" del primer año se recuperan en la renovación |

Los precios de .co y .com.co en Cloudflare vienen de un listado de terceros (cfdomainpricing.com). **Confirmarlos en el buscador del panel de Cloudflare antes de comprar.**

**Recomendación:** **arrox.com ($11,17) + arrox.com.co ($15)** en Cloudflare: $26,17/año ≈ $2,18/mes. El .co solo vale la pena si el nombre corto es clave para la marca.

---

## 9. Costos fijos mensuales por escenario

TRM $3.523,12. Lo anual está dividido entre 12.

### Escenario A: MÍNIMO (lo más barato viable)

Persona natural en RST · Lightsail $7 con todo dentro · Cloudflare Free · Zoho Free · factura DIAN gratis.

| Concepto | USD/mes | COP/mes |
|---|---|---|
| Lightsail 1 GB (app + API + PostgreSQL) | 7,00 | 24.662 |
| S3, copias diarias de `pg_dump` | 0,10 | 352 |
| Amazon SES (≈1.000 correos) | 0,10 | 352 |
| Dominio arrox.com ($11,17/año ÷ 12) | 0,93 | 3.279 |
| Cloudflare Free (DNS, CDN, WAF básico, SSL) | 0,00 | 0 |
| Correo Zoho Mail Free · monitoreo con alarmas gratis de CloudWatch/Lightsail | 0,00 | 0 |
| **Subtotal tecnología** | **8,13** | **28.646** |
| Cámara de Comercio ($117.490/año ÷ 12) | 2,78 | 9.791 |
| Contador por horas **(estimado)** | 42,58 | 150.000 |
| Facturación electrónica DIAN gratuita | 0,00 | 0 |
| **TOTAL FIJO MENSUAL** | **53,49** | **188.437** |
| Total anual | 641,84 | 2.261.244 |

### Escenario B: RECOMENDADO

Persona natural en RST · Lightsail $12 · snapshots + copias en S3 · monitoreo pagado · dos dominios.

| Concepto | USD/mes | COP/mes |
|---|---|---|
| Lightsail 2 GB (app + API + PostgreSQL) | 12,00 | 42.277 |
| Snapshots automáticos de Lightsail **(estimado)** | 1,00 | 3.523 |
| S3, copias diarias de `pg_dump` (otra región) | 0,10 | 352 |
| Amazon SES | 0,10 | 352 |
| UptimeRobot Solo (pago anual) | 7,00 | 24.662 |
| Dominios arrox.com + arrox.com.co ($26,17/año ÷ 12) | 2,18 | 7.683 |
| Cloudflare Free · Zoho Mail Free · SSL | 0,00 | 0 |
| **Subtotal tecnología** | **22,38** | **78.850** |
| Cámara de Comercio | 2,78 | 9.791 |
| Contador **(estimado)** | 99,34 | 350.000 |
| Facturación electrónica DIAN gratuita | 0,00 | 0 |
| **TOTAL FIJO MENSUAL** | **124,50** | **438.641** |
| Total anual | 1.494,05 | 5.263.692 |

### Escenario C: CON AWS WAF Y SERVICIOS GESTIONADOS

SAS en RST · EC2 + RDS + CloudFront + AWS WAF · Google Workspace · facturador con API.

| Concepto | USD/mes | COP/mes |
|---|---|---|
| EC2 t4g.small | 12,26 | 43.208 |
| EBS gp3 20 GiB | 1,60 | 5.637 |
| IPv4 pública | 3,65 | 12.859 |
| RDS PostgreSQL db.t4g.micro | 11,68 | 41.150 |
| Almacenamiento RDS 20 GB **(estimado)** | 2,30 | 8.103 |
| **AWS WAF** (web ACL + 4 grupos gestionados + 1 regla + 1 M requests) | 10,60 | 37.345 |
| CloudFront, pago por uso (lo cubre el nivel gratuito a este volumen) **(estimado)** | 0,00 | 0 |
| Route 53 (zona + consultas) | 0,90 | 3.171 |
| CloudWatch, logs y alarmas **(estimado)** | 1,00 | 3.523 |
| S3 respaldos + SES | 0,20 | 705 |
| UptimeRobot Solo | 7,00 | 24.662 |
| Dominios .com + .com.co | 2,18 | 7.683 |
| **Subtotal tecnología** | **53,37** | **188.046** |
| Google Workspace Business Starter, 1 usuario (precio oficial anual) | 8,29 | 29.200 |
| Cámara de Comercio | 2,78 | 9.791 |
| Contador para la SAS **(estimado)** | 170,30 | 600.000 |
| Facturador electrónico con API **(estimado)** | 28,38 | 100.000 |
| **TOTAL FIJO MENSUAL** | **263,13** | **927.037** |
| Total anual | 3.157,58 | 11.124.444 |

Variantes del escenario C:
- Con el precio nuevo de WAF (desde feb. 2027): el WAF baja a ≈ $7,90 y el total queda en ≈ $260,4.
- Con **CloudFront tarifa plana Pro ($15, ya incluye WAF, DNS y logs)** en lugar de WAF suelto + Route 53: el total queda casi igual (≈ $266) pero con más protección incluida.
- Con **CloudFront tarifa plana Free ($0)**: se tiene WAF básico y el total baja a ≈ $251.

**Lectura clave:** en los tres escenarios **la tecnología es la parte pequeña**: de $8 a $53 al mes. **El costo grande es el contador.** Si se consigue un contador más barato, o si el dueño lleva parte de la contabilidad, el punto de equilibrio cae mucho.

---

## 10. Costos variables por suscriptor

| Concepto por cada $12.000 | A y B (persona natural en RST) | C (SAS en RST) |
|---|---|---|
| Precio | 12.000,00 | 12.000,00 |
| Wompi (2,65 % + $700 + IVA) | −1.211,42 | −1.211,42 |
| Impuesto RST sobre ingresos brutos (1,6 %, "demás actividades") | −192,00 | −192,00 |
| GMF 4×1000 al sacar la plata (la persona natural puede marcar una cuenta exenta hasta 350 UVT/mes) | 0,00 | −43,15 |
| IVA sobre la suscripción (probablemente excluida, ver 7.5) | 0,00 | 0,00 |
| **Ingreso neto por suscriptor** | **10.596,58** | **10.553,43** |
| Sensibilidad: si el RST es del 5,9 % (grupo profesional) | 10.080,58 | 10.037,43 |

El costo de servidor por cada suscriptor adicional es prácticamente cero hasta unos miles, porque está dentro del costo fijo. Las retenciones (ReteICA, o ReteFuente si no se está en el RST) **no se restan**: son anticipos que se recuperan.

---

## 11. Punto de equilibrio

**Fórmula:**

```
Suscriptores necesarios = (Costos fijos mensuales + Meta de ingreso neto) / Ingreso neto por suscriptor
(redondeado hacia arriba)
```

| Escenario | Costos fijos (COP/mes) | Neto por suscriptor | **Punto de equilibrio** | Con RST al 5,9 % | Solo para pagar la tecnología |
|---|---|---|---|---|---|
| A. Mínimo | 188.437 | 10.596,58 | **18 tenderos** | 19 | 3 |
| B. Recomendado | 438.641 | 10.596,58 | **42 tenderos** | 44 | 8 |
| C. Con AWS WAF + gestionados | 927.037 | 10.553,43 | **88 tenderos** | 93 | 18 |

**Para que el dueño gane además una meta neta** (SMMLV 2026 = $1.750.905):

| Escenario | Meta 1 SMMLV ($1.750.905/mes) | Meta 3 SMMLV ($5.252.715/mes) |
|---|---|---|
| A. Mínimo | (188.437 + 1.750.905) / 10.596,58 = **184 tenderos** | (188.437 + 5.252.715) / 10.596,58 = **514 tenderos** |
| B. Recomendado | (438.641 + 1.750.905) / 10.596,58 = **207 tenderos** | **538 tenderos** |
| C. Con WAF | (927.037 + 1.750.905) / 10.553,43 = **254 tenderos** | **586 tenderos** |

Advertencias sobre estos números:
- Los tenderos en los 7 días de prueba no generan ingreso. Hay que contar **suscriptores que pagan**.
- No incluye la cancelación mensual (churn) ni los cobros rechazados, que con PSE manual pueden ser altos.
- La "meta" es antes del impuesto de renta personal y de la seguridad social del dueño. Como independiente con ingresos, tendría que cotizar salud y pensión sobre el 40 % de lo que gane.

---

## 12. Futuro: WhatsApp Business Platform (Meta), fuera del costo base

- Meta cobra **por mensaje de plantilla entregado**. Lo más barato y "sin revendedor" es la **Cloud API directa de Meta**, sin pasar por un BSP como Twilio, que suma su propio margen.
- Tarifas para Colombia vigentes desde el **1-oct-2026** (tarifario de Meta replicado por useinvent.com; la página oficial solo entrega el tarifario en archivos descargables):

| Tipo | COP por mensaje | ≈ USD (TRM 3.523,12) |
|---|---|---|
| **Utilidad** (por ejemplo "el arroz subió", "tu pago fue aprobado") | **2,9455** (hasta 25 % de descuento por volumen desde 100.000 mensajes) | ≈ 0,00084 |
| Autenticación (códigos) | 2,9455 | ≈ 0,00084 |
| **Marketing** | **46,0227** | ≈ 0,0131 |
| Servicio (respuestas) | **1.000 gratis al mes** por número; después 2,9455 | — |

- **Ojo:** desde el 1-oct-2026, los mensajes de utilidad enviados dentro de la ventana de atención **ya no son gratis**. Además, Meta anunció **"tarifas más altas de utilidad, autenticación y servicio" para Colombia desde el 1-ene-2027**: el costo real puede subir.
- **Ejemplo:** 1.000 tenderos × 8 alertas de utilidad al mes = 8.000 mensajes × $2,9455 = **≈ $23.564 COP/mes (≈ USD 6,70)**. Sumando 4 mensajes de marketing al mes a cada uno: +$184.091 COP/mes.
- **Conclusión:** las alertas de precio por WhatsApp son baratas (unos $24 por tendero al mes con 8 alertas). El marketing por WhatsApp es 15 veces más caro por mensaje.

---

## 13. Cosas que se suelen olvidar

1. **El valor fijo de $700 de Wompi + IVA**: es el 10 % del precio. Un plan anual lo baja mucho.
2. **PSE no sirve para cobro automático**: el tendero que paga por PSE tiene que pagar a mano cada mes. Conviene empujar tarjeta o Nequi, que sí se tokenizan.
3. **Pedirle a Wompi que no practique ReteFuente** enviándole el RUT con el RST. Si no, retiene el 1,5 % y hay que recuperarlo.
4. **Certificados de ReteICA de Wompi** (bimestrales): pedirlos para descontarlos.
5. **Una factura electrónica por cada cobro mensual.** La herramienta gratuita de la DIAN es manual y no escala.
6. **Concepto escrito sobre la exclusión de IVA** (art. 476-21) antes de facturar.
7. **GMF 4×1000**: marcar una cuenta de ahorros como exenta (persona natural, hasta 350 UVT/mes).
8. **Pagos en USD con tarjeta colombiana**: el banco cobra diferencial cambiario y, a veces, comisión por compra internacional (≈ 1 – 3 % **estimado**). También confirmar en la consola de facturación de AWS, Cloudflare y Vercel si cobran IVA del 19 % a clientes en Colombia. Para servicios de nube podría aplicar la misma exclusión del art. 476-21. **No confirmado.**
9. **Renovar la Cámara de Comercio antes del 31 de marzo** (hay multas) y actualizar el RUT.
10. **Renovación automática de los dominios**. Perder arrox.com es un desastre.
11. **Alertas de presupuesto en AWS (AWS Budgets)** para que una mala configuración no genere una factura sorpresa.
12. **Respaldos probados**: restaurar de verdad un `pg_dump` cada mes. Un respaldo que nunca se probó no es un respaldo.
13. **MFA en la cuenta root de AWS, en Cloudflare, en Wompi y en el panel de administración.**
14. **El plan gratuito de UptimeRobot no permite uso comercial.** Tampoco el plan Hobby de Vercel.
15. **El free tier de AWS se acaba** (6 meses o $200). La prueba de EC2 t4g.small termina el 31-dic-2026.
16. **Política de datos (Ley 1581)**, términos y condiciones, y **derecho de retracto y cancelación fácil** (Estatuto del Consumidor, Ley 1480 de 2011).
17. **Aviso de que la predicción del precio del arroz es una estimación**, no una garantía, para limitar responsabilidad si falla.
18. **Registro de la marca "Arrox" en la SIC**: es un pago único. Consultar la tarifa vigente de la SIC (no se costeó aquí).
19. **Seguridad social del dueño** como independiente, y la **declaración de renta personal**.
20. **SES empieza en modo sandbox**: hay que pedir acceso a producción antes de lanzar, o los correos de recuperación no saldrán.

---

## 14. Recomendación final

1. **Arrancar con el Escenario B (Recomendado)**: Lightsail $12 + Cloudflare Free + SES + S3 + UptimeRobot Solo + arrox.com y arrox.com.co en Cloudflare Registrar. La tecnología cuesta unos **$22 USD (≈ $79.000 COP) al mes**, y el negocio entero queda en equilibrio con **42 tenderos pagando**.
2. **No pagar AWS WAF al inicio.** Cloudflare Free + buenas prácticas en el código dan más seguridad por peso invertido. Si se necesita más adelante: **CloudFront tarifa plana (Free $0 / Pro $15)** o **Cloudflare Pro ($20)**.
3. **Definir con un contador**: régimen (RST vs. ordinario), grupo del RST (1,6 % vs. 5,9 %) y exclusión de IVA. De esas tres decisiones depende más plata que de toda la infraestructura.
4. Cuando haya más de 300 suscriptores: sacar PostgreSQL a una base gestionada (Lightsail DB $15 o RDS) y contratar un facturador electrónico con API.

---

## 15. Fuentes (consultadas el 7-dic-2026)

**Tasa de cambio, salario, UVT**
- TRM (dataset oficial de Superfinanciera en datos.gov.co): https://www.datos.gov.co/resource/32sa-8pi3.json
- SMMLV 2026, Decreto 0159 de 2026: https://normograma.mintic.gov.co/mintic/compilacion/docs/decreto_0159_2026.htm · Decreto 1469 de 2025: https://cancilleria.gov.co/normograma/compilacion/docs/decreto_1469_2025.htm
- UVT 2026, Resolución DIAN 000238 de 2025: https://normograma.dian.gov.co/dian/compilacion/docs/resolucion_dian_0238_2025.htm
- Proyecto UVT 2027: https://www.dian.gov.co/Prensa/Paginas/NN-Proyecto-de-Resolucion-25-11-2026.aspx

**Wompi y retenciones**
- Tarifa de Wompi en Bancolombia: https://www.bancolombia.com/negocios/productos/recaudos/datafono
- Enter.co (oct. 2026): https://www.enter.co/fintech/wompi-baja-la-tarifa-del-qr-al-1-y-amplia-los-pagos-desde-el-celular/
- Cambio (sept. 2026): https://cambiocolombia.com/peso-a-peso-paso-a-paso/articulo/2026/9/wompi-amplia-los-pagos-sin-contacto-y-baja-al-uno-por-ciento-la-tarifa-de-los-pagos-con-qr
- Fuentes de pago / cobro recurrente: https://docs.wompi.co/docs/colombia/fuentes-de-pago/
- Certificados tributarios de Wompi: https://soporte.wompi.co/hc/es-419/articles/360042472814
- Reglamento para comercios: https://wompi.co/assets/downloadble/reglamento-Comercios-Colombia.pdf
- Oficio DIAN 903790 de 2020 (RST no sujeto a retención con tarjeta): https://normograma.dian.gov.co/dian/compilacion/docs/oficio_dian_903790_2020.htm
- Art. 911 ET: https://estatuto.co/911
- Proyecto de retención en pagos electrónicos: https://siemprealdia.co/colombia/impuestos/retencion-en-los-pagos-electronicos/

**AWS**
- Lightsail: https://aws.amazon.com/lightsail/pricing/
- Free Tier: https://aws.amazon.com/free/
- WAF: https://aws.amazon.com/waf/pricing/
- CloudFront (tarifa plana): https://aws.amazon.com/cloudfront/pricing/
- Route 53: https://aws.amazon.com/route53/pricing/
- SES: https://aws.amazon.com/ses/pricing/
- S3: https://aws.amazon.com/s3/pricing/
- CloudWatch: https://aws.amazon.com/cloudwatch/pricing/
- Cobro de IPv4 pública: https://aws.amazon.com/blogs/aws/new-aws-public-ipv4-address-charge-public-ip-insights/
- EBS: https://aws.amazon.com/ebs/pricing
- EC2 T4g (prueba hasta el 31-dic-2026): https://aws.amazon.com/ec2/instance-types/t4/
- EC2 t4g.small (tercero): https://calculator.holori.com/aws/ec2/t4g.small/us-east-1
- RDS db.t4g.micro (tercero): https://www.bytebase.com/dbcost/rds/instance/db.t4g.micro/
- RDS PostgreSQL (oficial): https://aws.amazon.com/rds/postgresql/pricing/
- Prueba de Lightsail: https://aws.amazon.com/free/containers/

**Otras plataformas**
- Vercel: https://vercel.com/pricing · https://vercel.com/docs/limits/fair-use-guidelines
- Render: https://render.com/pricing
- Railway: https://railway.com/pricing
- Neon: https://neon.com/pricing
- Supabase: https://supabase.com/pricing
- Cloudflare, planes: https://www.cloudflare.com/plans/network-cdn.md
- UptimeRobot: https://uptimerobot.com/pricing.md · https://dev.to/r0tten0x/uptimerobot-free-plan-in-2026-the-limits-thatll-actually-bite-you-445g
- Zoho Mail: https://www.zoho.com/mail/zohomail-pricing.html
- Google Workspace Colombia: https://knowledge.workspace.google.com/admin/billing/compare-flexible-and-annual-fixed-term-payment-plans?hl=es-419

**Dominios**
- Cloudflare Registrar: https://www.cloudflare.com/products/registrar/
- Políticas por TLD (.co, .com.co): https://www.cloudflare.com/tld-policies/
- Precios de Cloudflare (tercero): https://cfdomainpricing.com/
- Aumento de .com de Verisign: https://domainnamewire.com/2026/04/23/breaking-verisign-raising-wholesale-com-prices/ · https://tldes.com/pages/com-price-increase-2026
- Registro .co: https://www.iana.org/domains/root/db/.co.html · https://en.wikipedia.com/wiki/.co
- GoDaddy compra el negocio de registro de Neustar (2020): https://www.techradar.com/news/godaddy-snaps-up-neustar-registry-business
- Dynadot .co / .com.co: https://www.dynadot.com/es/dominio/co · https://www.dynadot.com/pt/dominio/com.co

**Legal y tributario en Colombia**
- Tarifas 2026 del registro mercantil (Confecámaras): https://www.camaramedellin.com.co/Portals/0/Documentos/2026/Tarifas_2026_CCMA.pdf
- Proyecto de decreto de tarifas registrales (MinCIT, oct. 2026): https://www.mincit.gov.co/normatividad/proyectos-de-normatividad/proyectos-de-decreto-2026/19-10-2026-pd-tarifas-derechos-registro-y-renovaci.aspx
- Honorarios de contador: https://blog.alegra.com/colombia/calcular-los-honorarios-de-un-contador/ · https://cuantomecuesta.com/co/contador/
- Facturación Gratuita DIAN: https://micrositios.dian.gov.co/sistema-de-facturacion-electronica/facturacion-gratuita-dian/
- Tarifas del RST: https://www.contadia.com/estatuto-tributario/articulo-908-tarifa · https://normograma.dian.gov.co/dian/compilacion/docs/oficio_dian_0978_2024.htm
- Exclusión de IVA para cloud computing: https://normograma.dian.gov.co/dian/compilacion/docs/oficio_dian_13566_2026.htm · https://incp.org.co/publicaciones/infoincp-publicaciones/impuestos/nacionales/2024/04/dian-reafirmo-que-los-proveedores-de-servicios-en-la-nube-estan-excluidos-del-iva/
- Tope de responsable de IVA 2026: https://actualicese.com/montos-para-ser-no-responsables-de-iva-en-2026/ · https://normograma.dian.gov.co/dian/compilacion/docs/oficio_dian_13873_2026.htm
- RNBD, Decreto 090 de 2018: https://www.funcionpublica.gov.co/eva/gestornormativo/norma_pdf.php?i=85039

**WhatsApp**
- Meta (oficial): https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing
- Tarifas de Colombia (replicadas del tarifario de Meta): https://www.useinvent.com/whatsapp-pricing/colombia
