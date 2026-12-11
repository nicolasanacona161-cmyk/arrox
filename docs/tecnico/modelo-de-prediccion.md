# Modelo de predicción de precios

Este documento describe, fórmula por fórmula, cómo el motor de `packages/prediction` calcula la predicción de cada producto. Todo lo que aparece aquí sale del código; cada sección indica el archivo donde vive.

Convención: en las fórmulas y bloques de código se usa punto decimal, igual que en el código. En el texto se usa coma decimal y punto de miles (por ejemplo, 0,05 o 160.000). Los montos están en pesos colombianos.

Archivos del motor (`packages/prediction/src`):

| Archivo | Qué hace |
| --- | --- |
| `engine.ts` | Orquesta todo: valida, arma la serie, corre backtest y modelos, elige pesos, aplica el paddy, calcula rango, tendencia, fechas y confianza. |
| `series.ts` | Limpieza de datos y conversión a serie semanal, con la marca de qué semanas tienen dato real. |
| `calendar.ts` | Numeración de semanas (lunes) y posición de cada semana dentro del año. |
| `models.ts` | Índices estacionales y los cinco modelos: Holt amortiguado, estacional, regresión lineal, "no cambia" e inercia. |
| `backtest.ts` | Pruebas con origen rodante, MAPE, búsqueda de pesos, escala del rango y aciertos de dirección. |
| `lead.ts` | Paddy como indicador adelantado: rezago, correlación y ajuste. |
| `planting.ts` | Área sembrada por semestre (ENAM del DANE o intención de siembra): efecto medido sobre el precio y ajuste. |
| `math.ts` | Utilidades: media, regresión lineal, correlación, `clamp`, redondeo a 2 decimales. |
| `explain.ts` | Frases en español para el tendero. |
| `types.ts` | Tipos de entrada y salida, y `InsufficientDataError`. |

## 1. Resumen

El motor toma el historial de precios de un producto, lo pasa a un precio por semana (las semanas sin dato se rellenan por interpolación, pero quedan marcadas) y calcula cinco proyecciones: "el precio no cambia" (repite el último precio), inercia (prolonga el último cambio y lo va apagando), Holt amortiguado, estacional y la línea recta de las últimas 12 semanas. Antes de predecir, se para en fechas pasadas con dato real, predice con lo que se sabía entonces y mide el error solo contra datos reales. Con esas pruebas busca la mezcla de modelos que menos se equivoca. "No cambia" e inercia siempre compiten; los otros tres solo entran si, cada uno por su cuenta, le ganan a "no cambia" al menos un 5 %, y la mezcla solo se usa si también le gana al menos un 5 %. Si no, la predicción es "el precio no cambia". El paddy verde corrige la predicción solo si baja el error de las pruebas al menos un 5 %, y lo mismo vale para el área sembrada del semestre (menos siembra, precio más alto unos meses después). Al final redondea los precios, arma un rango del 80 % con los errores reales de las pruebas, decide si el precio sube, baja o se mantiene (umbral del 2 %) y asigna como confianza la tasa con que el motor acertó esa dirección en las pruebas.

## 2. Entradas y salidas

Entrada (`types.ts`, `ForecastOptions`):

- Serie de observaciones `{ date: "YYYY-MM-DD", priceCop }`.
- `horizonWeeks` (H): semanas a predecir. El motor acepta enteros de 1 a 52 (`engine.ts`, lanza `RangeError` fuera de ese rango). La API restringe más: de 2 a 26, con 12 por defecto (`packages/shared/src/schemas.ts`).
- `thresholdPct`: umbral de tendencia. Por defecto `TREND_THRESHOLD_PCT = 2` (`packages/shared/src/constants.ts`); la API lo pasa explícitamente con ese mismo valor.
- `leadingIndicator`: serie del paddy verde. La API (`apps/api/src/modules/admin/forecast.service.ts`) usa el primer producto de categoría `PADDY` y no se la pasa al propio paddy.
- `planting`: área sembrada por semestre, con su fecha de publicación (ver 3.9). La API la arma con la tabla `PlantingReport`.
- `asOf`: fecha de corte opcional. Se ignoran datos posteriores. La API pasa la fecha de hoy: como el dato mensual del DANE llega con rezago, la proyección arranca hoy y no en la fecha del último dato, y el cambio se mide contra ese último precio oficial.

Salida principal (`ProductForecast`): `currentPrice`, `predictedPrice`, `peakPrice`, `peakDate`, `changePct`, `trend`, `expectedDate`, `confidence`, `lowerBound`, `upperBound`, la serie semanal con `price`, `lower`, `upper`, la etiqueta `method`, las frases `explanation` y `diagnostics`.

## 3. Paso a paso

### 3.1 Limpieza de observaciones (`series.ts`, `cleanObservations`)

1. Se descartan observaciones sin fecha de texto o con precio no numérico, infinito o menor o igual a 0.
2. Si hay `asOf`, se descartan las de fecha posterior.
3. Se ordenan por fecha; si dos tienen la misma fecha, se respeta el orden en que llegaron (la última que llegó queda de última).

`currentPrice` es el precio de la última observación limpia, sin redondear (`engine.ts`).

### 3.2 Serie semanal (`series.ts`, `toWeekly`; `calendar.ts`)

Semanas: cada fecha se asigna a una semana de lunes a domingo. La semana 0 es la que empieza el lunes 5 de enero de 1970:

```
semana(fecha) = floor((díasDesde1970(fecha) − 4) / 7)
```

Reglas:

- **Un precio por semana:** el último precio observado en esa semana.
- **Huecos cortos:** si faltan como máximo `MAX_GAP_FILL = 4` semanas seguidas entre dos semanas con dato, se rellenan por interpolación lineal:

  $$x_g = x_a + (x_b - x_a)\cdot\frac{g - a}{b - a}$$

  donde `a` y `b` son las semanas con dato a cada lado del hueco. Esto cubre la serie mensual del DANE-SIPSA, donde entre un dato y el siguiente faltan 3 o 4 semanas.
- **Huecos largos:** si faltan 5 o más semanas seguidas, se descarta todo lo anterior al hueco. Solo se conserva el tramo continuo más reciente.

El resultado es una serie $x_1, \dots, x_n$ con un valor por semana, más un vector `observed` que vale `true` en las semanas con dato real y `false` en las interpoladas. `n` incluye las semanas interpoladas. La primera y la última semana siempre tienen dato real.

Las semanas interpoladas se usan para la estacionalidad, Holt, la regresión, el paddy y las frases. No se usan como dato en el backtest (ni como origen ni como punto de comparación) ni en el modelo de inercia.

### 3.3 Datos mínimos y `InsufficientDataError` (`series.ts`, `types.ts`, `engine.ts`)

- `MIN_WEEKS = 8`. Si la serie semanal continua tiene menos de 8 semanas, se lanza `InsufficientDataError` con el número de semanas encontradas. La API omite ese producto y lo informa como "historial insuficiente (N semanas, mínimo 8)".
- Un hueco de 5 o más semanas puede provocar este error aunque haya muchos datos viejos, porque solo cuenta el tramo continuo más reciente.
- Otros umbrales de datos, que no generan error pero cambian el comportamiento:
  - Estacionalidad: requiere al menos `SEASONAL_MIN_WEEKS = 52` semanas y, en la práctica, entre 60 y 64 (ver 3.4).
  - Inercia: requiere al menos `MOMENTUM_MIN_OBS = 6` semanas con dato real; con menos, repite el último precio (ver 3.5).
  - Paddy: requiere al menos 8 semanas de paddy y 16 parejas de cambios semanales por rezago (ver 3.8).
  - Rango: requiere al menos 8 errores en el backtest para calibrarse (ver 3.10).
  - Confianza: se mide por aciertos de dirección solo con al menos 6 pruebas, y se castiga si hay menos de 52 semanas (ver 3.12).

### 3.4 Índices estacionales mensuales (`models.ts`, `seasonalFactors` y `factorAt`)

Solo se calculan si $n \ge 52$.

1. **Media móvil centrada 2×52.** Para cada semana `t` con 26 semanas de datos a cada lado:

   $$MA_t = \frac{1}{52}\left(\tfrac12 x_{t-26} + \sum_{i=t-25}^{t+25} x_i + \tfrac12 x_{t+26}\right)$$

2. **Cociente** $x_t / MA_t$, que se agrupa por el mes del jueves de esa semana.
3. **Índice crudo por mes:** promedio de los cocientes del mes si hay al menos 2; si hay menos, el índice es 1. Cada índice se limita al rango [0,7; 1,3].
4. Si menos de 3 meses tienen al menos 2 cocientes, no hay estacionalidad (`factors = null`).
5. **Normalización:** cada índice se divide por el promedio de los 12, para que promedien 1.

Como la media móvil necesita 26 semanas a cada lado, con 52 semanas exactas todavía no hay ningún cociente. Según cómo caigan los meses, la estacionalidad se activa con 60 a 64 semanas continuas.

**Factor de una semana concreta.** Para que el factor no salte de un mes a otro, se interpola entre los centros de mes. Con `pos = mes + (día − 1)/díasDelMes` calculado sobre el jueves de la semana (`calendar.ts`, `monthPosition`):

$$p = pos - 0.5,\quad m = \lfloor p \rfloor,\quad f = p - m$$
$$s(\text{semana}) = F_{m \bmod 12} + (F_{(m+1) \bmod 12} - F_{m \bmod 12})\cdot f$$

Sin estacionalidad, $s = 1$ siempre.

**Serie desestacionalizada:** $d_t = x_t / s_t$. Holt, el modelo estacional y la regresión trabajan sobre $d_t$ y luego multiplican su proyección por el factor de la semana futura $s_{T+h}$. "No cambia" e inercia trabajan sobre los precios sin desestacionalizar.

### 3.5 Los cinco modelos (`models.ts`, `runModels`)

Cada modelo produce un camino de $H' = H + gap$ semanas (ver 3.6 para `gap`).

#### Holt con tendencia amortiguada (`fitHolt`, `holtForecast`)

Arranque: nivel $\ell_1 = d_1$; tendencia $b_1 = (d_4 - d_1)/3$ (si hay al menos 4 datos).

Para cada semana $t = 2, \dots, n$:

$$\hat d_t = \ell_{t-1} + \phi\, b_{t-1}, \qquad e_t = d_t - \hat d_t$$
$$\ell_t = \alpha\, d_t + (1-\alpha)(\ell_{t-1} + \phi\, b_{t-1})$$
$$b_t = \beta(\ell_t - \ell_{t-1}) + (1-\beta)\,\phi\, b_{t-1}$$

Parámetros: se prueban todas las combinaciones (9 × 5 × 5 = 225) de

```
alpha ∈ {0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9}
beta  ∈ {0.01, 0.05, 0.1, 0.2, 0.3}
phi   ∈ {0.8, 0.85, 0.9, 0.95, 0.98}
```

y se queda la que minimiza la suma de errores al cuadrado a 1 paso, $SSE = \sum e_t^2$. En caso de empate se conserva la primera combinación del recorrido.

Proyección a $h$ semanas:

$$\hat x^{Holt}_{T+h} = \left(\ell_n + b_n \sum_{i=1}^{h}\phi^i\right)\cdot s_{T+h}$$

Como φ < 1, la tendencia se va frenando: con φ = 0,9, aunque el horizonte sea infinito la tendencia acumulada nunca pasa de 9 veces la pendiente semanal.

Este ajuste también produce el **error relativo a 1 paso**, que solo se usa como respaldo del rango (3.10):

$$\sigma_{rel} = \sqrt{\frac{1}{n-1}\sum_{t=2}^{n}\left(\frac{e_t}{\hat d_t}\right)^2}$$

#### Modelo estacional

Nivel = promedio de las últimas 4 semanas desestacionalizadas:

$$\hat x^{est}_{T+h} = \frac{d_{n-3} + d_{n-2} + d_{n-1} + d_n}{4}\cdot s_{T+h}$$

Sin índices estacionales este modelo repetiría el último precio, igual que "no cambia". Por eso `engine.ts` lo saca de la competencia cuando no hay estacionalidad.

#### Regresión lineal reciente (`math.ts`, `linearFit`)

Mínimos cuadrados sobre las últimas `LINEAR_WINDOW = 12` semanas desestacionalizadas (todas, si hay menos de 12), con $x = 0, 1, \dots, m-1$:

$$b = \frac{\sum (i - \bar i)(d_i - \bar d)}{\sum (i - \bar i)^2}, \qquad a = \bar d - b\,\bar i$$
$$\hat x^{lin}_{T+h} = \big(a + b\,(m - 1 + h)\big)\cdot s_{T+h}, \qquad m = \min(12, n)$$

Con la serie mensual del DANE, esas 12 semanas contienen unos 3 datos reales; el resto son semanas interpoladas.

#### "El precio no cambia" (`naive`)

Repite el último precio semanal en todo el horizonte: $\hat x^{naive}_{T+h} = x_n$. Es la referencia contra la que se mide todo lo demás.

#### Inercia (`momentum`, `momentumForecast`)

Prolonga el último cambio entre datos reales y lo va apagando. Sean $i_1 < i_2 < \dots < i_m$ las semanas con dato real. Si $m <$ `MOMENTUM_MIN_OBS` $= 6$, el camino es plano en $x_n$. Si no:

1. **Cambios logarítmicos** entre datos reales consecutivos, para $j = 2, \dots, m$:

   $$r_j = \ln\frac{x_{i_j}}{x_{i_{j-1}}}$$

2. **Apagado** $\phi$: autocorrelación a un paso de esos cambios (regresión por el origen, sin restar la media), acotada a [0; 0,9]:

   $$\phi = \operatorname{clamp}\left(\frac{\sum_j r_{j-1}\, r_j}{\sum_j r_{j-1}^2},\ 0,\ 0.9\right)$$

3. **Espaciado** $g$: mediana de los huecos $i_j - i_{j-1}$ en semanas (si hay un número par de huecos, el mayor de los dos centrales). Con datos mensuales suele ser 4.
4. **Cambio acumulado** a $h$ semanas, con $q = h/g$ (número de datos futuros, puede ser fraccionario) y $r = r_m$ el último cambio:

   $$C_h = \frac{r\,\phi\,(1 - \phi^{q})}{1 - \phi} \quad (C_h = 0 \text{ si } \phi = 0)$$
   $$\hat x^{mom}_{T+h} = x_n\, e^{C_h}$$

Es la suma $r\phi + r\phi^2 + \dots$ hasta $q$ términos: el siguiente cambio es $\phi$ veces el último, el que sigue $\phi^2$, y así. A horizonte infinito el cambio total tiende a $r\,\phi/(1-\phi)$; con $\phi = 0,55$ eso es 1,22 veces el último cambio, y con el tope 0,9 sería 9 veces.

#### Piso

Holt, estacional y regresión no pueden proyectar menos del 5 % del último precio semanal:

$$\hat x_{T+h} \leftarrow \max(0.05\,x_n,\ \hat x_{T+h})$$

"No cambia" e inercia no lo necesitan: siempre dan un precio positivo.

### 3.6 Backtest y MAPE (`backtest.ts`, `backtest`)

El backtest se para en semanas pasadas, predice solo con los datos hasta ahí y compara con lo que realmente pasó.

Constantes: `MIN_TRAIN = 6`, `LOOKBACK_WEEKS = 156`, `MAX_WINDOWS = 36`.

Sea $H' = H + gap$, donde `gap` son las semanas entre el último dato y `asOf` (con la API, las semanas que lleva de rezago el último dato del DANE). Con índices de semana $o = 0, \dots, n-1$:

1. **Orígenes candidatos:** toda semana $o$ que cumpla las tres condiciones:
   - $\max(5,\ n - 1 - 156) \le o \le n - 2$: al menos 6 semanas de entrenamiento y dentro de las últimas ~156 semanas (unos 3 años; más atrás el mercado era otro);
   - la semana $o$ tiene dato real;
   - hay al menos una semana con dato real entre $o + 1$ y $o + H'$.
2. **Reparto:** si hay más de 36 candidatos, se toman 36 repartidos de forma pareja entre el primero y el último (el candidato número $\operatorname{round}(i\,(N-1)/35)$, para $i = 0, \dots, 35$). Si no, se usan todos.
3. **Cada prueba:** se corre `runModels` completo (estacionalidad incluida) solo con los datos hasta $o$ y se pronostican $H'$ semanas. Solo se comparan los pasos $j$ en que la semana $o + j$ tiene dato real; las semanas interpoladas no cuentan.

Con la serie mensual del DANE, cada prueba arranca en un mes con dato y se compara con los datos mensuales que caen dentro del horizonte (unos 3 con 12 semanas). Salen unas 35 pruebas, una por mes de los últimos 3 años. Las pruebas más recientes solo tienen los pasos que ya se conocen.

**MAPE** (error porcentual absoluto medio), sobre todos los pasos con dato real de todas las pruebas:

$$MAPE = \frac{1}{N}\sum \frac{|real - pronóstico|}{real}$$

Se calcula por modelo, para "no cambia" (`naiveMape`) y para la combinación final (`backtestMape`).

### 3.7 Elección de pesos (`backtest.ts`, `fitWeights` y `combine`; `engine.ts`)

Compiten los cinco modelos, salvo el estacional cuando no hay índices (3.5).

1. Se calcula $MAPE_{naive}$. Si no se puede calcular, no hay backtest (ver al final).
2. **Entrada:** "no cambia" e inercia siempre compiten. Holt, estacional y regresión solo entran si, cada uno por su cuenta, cumplen

   $$MAPE_m \le (1 - 0.05)\cdot MAPE_{naive}$$

   (`MIN_GAIN_TO_ENTER = 0.05`).
3. **Búsqueda:** se prueban todas las combinaciones de pesos múltiplos de 0,1 que suman 1 entre los modelos que entraron (`WEIGHT_STEP = 0.1`): 11 combinaciones con 2 modelos, 1.001 con 5. Para cada una se calcula el MAPE del camino combinado

   $$\hat x_{T+h} = \sum_m w_m\, \hat x^{m}_{T+h}$$

   y se queda la de menor MAPE. Se arranca con "no cambia" solo (peso 1) y una combinación solo reemplaza a la mejor si la mejora estrictamente.
4. **Filtro final:** si la mejor combinación no cumple $MAPE \le (1 - 0.05)\cdot MAPE_{naive}$ (`MIN_GAIN_OVER_NAIVE = 0.05`), se descarta y se usa "no cambia" con peso 1.

Así, en el backtest el resultado nunca queda peor que "no cambia", y solo se aparta de él si gana con margen. El MAPE de la combinación elegida es el `backtestMape` que se reporta, salvo que el paddy lo mejore.

**Sin backtest** (no hay pruebas o ningún paso con dato real): los modelos que compiten pesan lo mismo (1/4 sin estacionalidad, 1/5 con ella), `backtestMape` y `naiveMape` quedan en `null` y el paddy no se aplica.

### 3.8 Paddy verde como indicador adelantado (`lead.ts`, `engine.ts`)

**Cambios semanales.** Para el producto y para el paddy, cada uno ya convertido a serie semanal con las mismas reglas de 3.1 y 3.2 (con semanas interpoladas incluidas):

$$r_t = \frac{x_t}{x_{t-1}} - 1$$

**Correlación cruzada y elección del rezago.** Para cada rezago $L = 1, \dots, 10$ (`MAX_LAG = 10`) se forman parejas (cambio del paddy en la semana $t - L$, cambio del producto en la semana $t$) con todas las semanas donde existen ambos datos. Si hay menos de 16 parejas (`MIN_LAG_PAIRS`), ese rezago se descarta. Se calcula la correlación de Pearson:

$$\rho_L = \frac{\sum (x - \bar x)(y - \bar y)}{\sqrt{\sum (x-\bar x)^2 \sum (y - \bar y)^2}}$$

Se elige el rezago con la correlación más alta (si hay empate, el más corto).

**Condiciones para aceptar la señal.** Se rechaza si:

- el paddy tiene menos de 8 semanas continuas;
- $\rho \le \max\left(0.3,\ 2.5/\sqrt{N}\right)$, donde $N$ es el número de parejas. Con 16 parejas el mínimo es 0,625; desde unas 70 parejas el mínimo es 0,3. Se exige más con pocos datos porque se prueban 10 rezagos y alguno puede salir alto por azar;
- la sensibilidad $\beta$ resulta 0.

**Sensibilidad** (qué fracción del cambio del paddy llega al producto), por regresión simple sobre las parejas del rezago elegido, limitada a [0, 1]:

$$\beta_{paddy} = \operatorname{clamp}\left(\frac{\sum (x - \bar x)(y - \bar y)}{\sum (x - \bar x)^2},\ 0,\ 1\right)$$

**Ajuste de la predicción** (`applyLead`). Con peso $w = \operatorname{clamp}(\rho, 0, 0.8)$, precio implícito inicial $I_0 = x_n$ y desvío inicial $\delta = 0$, para cada semana futura $k = 1, 2, \dots$:

- Semana de origen en el paddy: $t_k = T + k - L$.
- Si el cambio del paddy en $t_k$ ya se conoce:

  $$I_k = I_{k-1}\,(1 + \beta_{paddy}\, r^{paddy}_{t_k}), \qquad \delta = w\,(I_k - \hat x_{T+k})$$

- Si todavía no se conoce, $\delta$ conserva el último valor calculado.
- Resultado: $\tilde x_{T+k} = \max(0.5\,\hat x_{T+k},\ \hat x_{T+k} + \delta)$.

En la práctica, el paddy solo aporta información nueva durante las primeras $L$ semanas, más las semanas en que los datos del paddy vayan por delante de los del producto. Después, el desvío se arrastra fijo.

**Filtro final.** El ajuste se aplica a las mismas pruebas del backtest, usando en cada una solo los cambios del paddy conocidos hasta su origen. El paddy se usa solo si baja el error al menos un 5 % (`MIN_LEAD_GAIN = 0.05`):

$$MAPE_{paddy} < (1 - 0.05)\cdot MAPE_{combinación}$$

En ese caso, $MAPE_{paddy}$ pasa a ser el `backtestMape` y el camino ajustado es el que se usa para el rango y la confianza. Si no, se ignora. El rezago aceptado queda en `diagnostics.paddyLagWeeks` y en la etiqueta `+paddy-lagL`.

### 3.9 Área sembrada (`planting.ts`, `engine.ts`)

**Entrada.** `options.planting` es una lista de datos por semestre: `{ period, publishedAt, changePct, official }`, donde `changePct` es el cambio % del área sembrada de arroz mecanizado frente al mismo semestre del año anterior. La API arma la lista con la tabla `PlantingReport`: las mediciones del DANE (ENAM, desde 2000) y las intenciones de siembra que cargue el administrador. Las dos se comparan siempre contra el dato **oficial** del año anterior.

**Qué se sabía en cada fecha.** Para una fecha de corte $t$, de cada semestre se toma el último dato con `publishedAt` ≤ $t$ (la intención primero; la medición del DANE cuando sale) y como fecha de publicación $P$ la del primer dato conocido. Con $g = \ln(1 + \text{changePct}/100)$.

**Efecto medido.** Con los semestres cuyo $P + 26$ semanas ya pasó antes del corte, y con la serie semanal del producto:

$y_j = \ln\frac{x_{P_j + 26}}{x_{P_j}}, \qquad \beta = \frac{\sum (g_j - \bar g)(y_j - \bar y)}{\sum (g_j - \bar g)^2}$

Se exigen al menos 8 semestres (`MIN_PLANTING_PAIRS`) y una correlación negativa clara, $\rho < -\max(0{,}3;\ 2/\sqrt{n})$. $\beta$ se limita a $[-1, 0]$: menos siembra solo puede subir el precio, y nunca más que proporcionalmente.

**Ajuste.** El efecto de cada semestre llega en línea recta durante 26 semanas (`PLANTING_RAMP_WEEKS`, una cosecha) desde su publicación. Al camino de la combinación (ya con el paddy, si se usa) que arranca en la semana $t$ se le suma lo que falta por llegar:

$\hat x'_{t+k} = \hat x_{t+k}\cdot \exp\Big(\beta \sum_j g_j\,[\,\text{rampa}(t + k - P_j) - \text{rampa}(t - P_j)\,]\Big), \qquad \text{rampa}(w) = \min(1, \max(0, w/26))$

**Filtro.** En cada prueba del backtest el efecto se vuelve a medir solo con lo sabido en su origen. La siembra se usa solo si baja el error al menos un 5 % (`MIN_LEAD_GAIN`). Si pasa, la etiqueta termina en `+siembra`, `diagnostics.plantingBeta` guarda $\beta$ y la explicación añade una frase con el último semestre conocido.

**Con los datos reales hoy no pasa el filtro** (ver sección 6). Por eso el panel del tendero muestra la siembra como contexto aparte, sin mover la predicción.

### 3.10 Rango del 80 % (`backtest.ts`, `errorsOf` e `intervalScale`; `engine.ts`)

El rango se calibra con los errores reales del backtest, medidos sobre el camino final (con paddy, si se aceptó).

1. Para cada prueba y cada paso $j$ con dato real, el error relativo al pronóstico:

   $$e = \frac{real - pronóstico}{pronóstico}$$

2. Se normaliza cada error por la raíz de su paso, $|e|/\sqrt{j}$, se ordenan de menor a mayor y la **escala** $S$ es el cuantil 80 %: el valor en la posición $\lceil 0.8\,N \rceil$ (contando desde 1).
3. Semiancho de la semana $k$:

   $$\text{semiancho}_k = S \cdot \tilde x_{T+k} \cdot \sqrt{k}$$
   $$lower_k = \min\big(price_k,\ \text{redondeo}(\max(0,\ \tilde x_{T+k} - \text{semiancho}_k))\big)$$
   $$upper_k = \max\big(price_k,\ \text{redondeo}(\tilde x_{T+k} + \text{semiancho}_k)\big)$$

**Respaldo:** si hay menos de 8 errores o no hay backtest, se usa $S = 1.28 \cdot \sigma_{rel}$ (`Z80 = 1.28` y el error a 1 paso de Holt, 3.5), que supone errores normales.

$k$ cuenta desde el último dato, incluido el `gap` si hay `asOf`. El factor $\sqrt{k}$ supone que la incertidumbre crece con la raíz del número de semanas. `lowerBound` y `upperBound` son los de la última semana del horizonte.

### 3.11 Redondeo comercial (`engine.ts`, `roundPrice`)

Todos los precios publicados se redondean al múltiplo más cercano de 50 pesos si el valor es menor que 500.000, o de 1.000 pesos si es igual o mayor.

### 3.12 Resultados finales (`engine.ts`)

- **`predictedPrice`:** precio redondeado de la última semana del horizonte.
- **`changePct`:** con `currentPrice` sin redondear y resultado redondeado a 2 decimales:

  $$changePct = \frac{predictedPrice - currentPrice}{currentPrice}\times 100$$

- **`trend`**, con umbral $u$ = 2 por defecto:
  - `UP` si $changePct \ge u$;
  - `DOWN` si $changePct \le -u$;
  - `STABLE` en otro caso.

  Solo cuenta el valor al final del horizonte, no el camino intermedio.
- **`expectedDate`:** vacía si la tendencia es `STABLE`. Si no, es la primera semana del horizonte cuyo precio redondeado ya alcanza o supera el umbral en la dirección de la tendencia frente a `currentPrice`. Si ninguna lo cumple, se usa la última semana.
- **`peakPrice` / `peakDate`:** semana con el precio redondeado más alto dentro del horizonte; si hay empate, la primera. No compara contra el precio actual, así que en una tendencia a la baja el pico suele ser la primera semana.
- **`confidence`:** qué tan seguido acertó el motor la dirección (sube, baja o se mantiene) en las pruebas del backtest (`directionHits`). En cada prueba con al menos un paso con dato real se toma el **último** de esos pasos, $j^*$, y se compara, con el mismo umbral $u$:

  $$\text{cambio real} = \frac{real_{o+j^*} - x_o}{x_o}\times 100, \qquad \text{cambio pronosticado} = \frac{\tilde x_{o+j^*} - x_o}{x_o}\times 100$$

  La prueba es un acierto si los dos caen en la misma clase (`UP`, `DOWN` o `STABLE`). Con $A$ aciertos en $P$ pruebas:

  $$c_0 = \begin{cases}\dfrac{A + 1}{P + 2} & \text{si } P \ge 6 \ (\texttt{MIN\_DIRECTION\_TESTS})\\[1ex] \operatorname{clamp}(1 - 4\cdot MAPE,\ 0.2,\ 0.5) & \text{si } P < 6 \text{ y hay backtest}\\[1ex] 0.3 & \text{si no hay backtest}\end{cases}$$
  $$c = c_0 \cdot \left(0.7 + 0.3\,\frac{n}{52}\right)\ \text{ solo si } n < 52$$
  $$confidence = \operatorname{redondeo}_{2}\big(\operatorname{clamp}(c,\ 0.2,\ 0.95)\big)$$

  El +1 y +2 (suavizado de Laplace) evitan que pocas pruebas den 0 % o 100 %. Con la API (12 semanas más el rezago del dato) y la serie mensual, el último paso con dato real suele estar a unos 3 meses del origen, así que la confianza dice qué tan seguido acierta la dirección a unos 3 meses. Ejemplo: 13 aciertos en 35 pruebas dan 14/37 = 0,38. Sin pruebas suficientes la confianza nunca pasa de 0,5.
- **`method`:** por ejemplo `ensemble(naive 0.60, momentum 0.40)+estacional-mensual+paddy-lag4`. Lista solo los modelos con peso mayor que 0. `+estacional-mensual` indica que se calcularon índices estacionales (Holt y la regresión los usan), aunque el modelo estacional quede con peso 0.
- **`diagnostics`:** número de observaciones, semanas de historial `n`, `backtestMape` y `naiveMape` redondeados a 4 decimales, `directionTests` (las pruebas $P$ usadas para la confianza) y rezago del paddy.

### 3.13 Frases para el tendero (`explain.ts`)

Son de 2 a 5 frases, armadas con los mismos números:

1. **Ritmo del último mes:** cambio semanal compuesto de las últimas 4 semanas, $\left((x_n / x_{n-4})^{1/4} - 1\right)\times 100$. Si es menor que 0,25 % en valor absoluto, dice que el precio "se ha mantenido casi quieto".
2. **Efecto de la época del año** (solo con estacionalidad): busca el factor más extremo entre hoy y el final del horizonte y lo menciona si cambia al menos 1 %.
3. **Paddy** (solo si se usó): cambio del paddy en las últimas $L$ semanas. Lo menciona como subida o bajada si es de al menos 1 %; si no, dice que está estable.
4. **Conclusión:** tendencia y `changePct`. Agrega la `expectedDate` si es anterior al final del horizonte.
5. **Pico:** se menciona si la tendencia no es `UP` pero el pico supera el umbral.
6. **Advertencia:** aparece si la confianza es menor que 0,5 y todavía hay espacio (menos de 5 frases). Atribuye la baja confianza a poco historial si $n < 52$, o a un precio muy cambiante en otro caso. Con la confianza basada en aciertos de dirección, los productos del DANE hoy quedan por debajo de 0,5, así que esta frase sale casi siempre.

## 4. Tabla de constantes

| Constante | Valor | Archivo |
| --- | --- | --- |
| Mínimo de semanas (`MIN_WEEKS`) | 8 | `series.ts` |
| Hueco máximo que se interpola (`MAX_GAP_FILL`) | 4 semanas | `series.ts` |
| Mínimo para estacionalidad (`SEASONAL_MIN_WEEKS`) | 52 semanas (en la práctica, 60 a 64) | `models.ts` |
| Media móvil estacional | centrada 2×52 (26 a cada lado) | `models.ts` |
| Rango de índices estacionales | [0,7; 1,3], al menos 2 cocientes por mes y 3 meses válidos | `models.ts` |
| Rejilla `alpha` | 0,1 a 0,9 en pasos de 0,1 | `models.ts` |
| Rejilla `beta` | 0,01; 0,05; 0,1; 0,2; 0,3 | `models.ts` |
| Rejilla `phi` | 0,8; 0,85; 0,9; 0,95; 0,98 | `models.ts` |
| Ventana de regresión (`LINEAR_WINDOW`) | 12 semanas | `models.ts` |
| Nivel del modelo estacional | promedio de las últimas 4 semanas | `models.ts` |
| Datos reales mínimos para inercia (`MOMENTUM_MIN_OBS`) | 6 | `models.ts` |
| Apagado de la inercia (φ) | autocorrelación de los cambios, entre 0 y 0,9 | `models.ts` |
| Piso de Holt, estacional y regresión | 5 % del último precio | `models.ts` |
| Backtest (`MIN_TRAIN`, `LOOKBACK_WEEKS`, `MAX_WINDOWS`) | 6, 156 semanas, 36 pruebas | `backtest.ts` |
| Paso de los pesos (`WEIGHT_STEP`) | 0,1 | `backtest.ts` |
| Modelos que siempre compiten (`BASE_MODELS`) | "no cambia" e inercia | `backtest.ts` |
| Mejora para entrar (`MIN_GAIN_TO_ENTER`) | 5 % frente a "no cambia" | `backtest.ts` |
| Mejora de la combinación (`MIN_GAIN_OVER_NAIVE`) | 5 % frente a "no cambia" | `backtest.ts` |
| Mejora exigida al paddy y a la siembra (`MIN_LEAD_GAIN`) | 5 % frente a la combinación | `engine.ts` |
| Semanas en que llega el efecto de la siembra (`PLANTING_RAMP_WEEKS`) | 26 | `planting.ts` |
| Semestres mínimos para medir la siembra (`MIN_PLANTING_PAIRS`) | 8 | `planting.ts` |
| Correlación mínima de la siembra (`MIN_PLANTING_CORR`) | −máx(0,3; 2/√semestres) | `planting.ts` |
| Rango de β de la siembra | [−1, 0] | `planting.ts` |
| Rezago máximo del paddy (`MAX_LAG`) | 10 semanas | `lead.ts` |
| Correlación mínima (`MIN_LAG_CORR`) | máx(0,3; 2,5/√parejas) | `lead.ts` |
| Parejas mínimas por rezago (`MIN_LAG_PAIRS`) | 16 | `lead.ts` |
| Rango de β del paddy | [0, 1] | `lead.ts` |
| Peso máximo del ajuste del paddy | 0,8 | `lead.ts` |
| Piso del ajuste del paddy | 50 % del pronóstico base | `lead.ts` |
| Escala del rango | cuantil 80 % de \|error\|/√paso, con al menos 8 errores | `backtest.ts` |
| Respaldo del rango (`Z80`) | 1,28 · σ de Holt | `engine.ts` |
| Pruebas mínimas para la confianza (`MIN_DIRECTION_TESTS`) | 6 | `engine.ts` |
| Horizonte | 1 a 52 en el motor; 2 a 26 (12 por defecto) en la API | `engine.ts`, `packages/shared/src/schemas.ts` |
| Umbral de tendencia (`TREND_THRESHOLD_PCT`) | 2 % | `packages/shared/src/constants.ts` |
| Redondeo | 50 pesos si es menor que 500.000; 1.000 pesos si no | `engine.ts` |
| Confianza | (aciertos + 1)/(pruebas + 2) con 6 pruebas o más; si no, 1 − 4·MAPE entre 0,2 y 0,5, o 0,3 sin backtest; factor 0,7 + 0,3·n/52 si n < 52; tope final entre 0,2 y 0,95 | `engine.ts` |

## 5. Ejemplo numérico (ilustrativo)

Los números de entrada son inventados para mostrar el cálculo. Los resultados se calcularon con las fórmulas de arriba.

Todos los montos están en pesos colombianos.

**Situación:** un producto con serie mensual de varios años, convertida a semanas, así que hay estacionalidad y el backtest tiene 35 pruebas. El último precio es 160.000 y el anterior dato mensual fue 157.000. Se pide un horizonte de 8 semanas desde el último dato (`gap` = 0, para simplificar).

**1. MAPE de cada modelo en el backtest:** "no cambia" 2,6 %, inercia 2,5 %, Holt 3,4 %, estacional 3,3 %, regresión 4,1 %.

**2. Quién entra.** El umbral de entrada es 0,95 × 2,6 % = 2,47 %. Holt, estacional y regresión no lo cumplen y quedan fuera. La inercia tampoco lo cumple sola, pero siempre compite.

**3. Pesos.** Entre "no cambia" e inercia hay 11 combinaciones. Suponga que la mejor es 0,6 y 0,4, con MAPE de 2,4 %. Como 2,4 % ≤ 2,47 %, se acepta (mejora de 7,7 % sobre "no cambia"). Si la mejor hubiera dado 2,5 %, se usaría "no cambia" solo.

**4. Inercia a 8 semanas.** Último cambio $r = \ln(160.000/157.000) = 0,0189$. Suponga φ = 0,55 y espaciado de 4 semanas, así que $q = 8/4 = 2$:

$C_8 = 0,0189 × 0,55 × (1 − 0,55^2)/(1 − 0,55) = 0,0189 × 0,8525 = 0,0161$, y el pronóstico es 160.000 × e^0,0161 ≈ 162.603.

**5. Combinación:** 0,6 × 160.000 + 0,4 × 162.603 ≈ 161.041. Redondeado al múltiplo de 50 más cercano, `predictedPrice` queda en 161.050.

**6. Cambio y tendencia:** (161.050 − 160.000) / 160.000 = 0,66 %. Como no llega al 2 %, la tendencia es `STABLE` y no hay `expectedDate`.

**7. Rango:** con escala del backtest S = 0,028, el semiancho de la semana 8 es 0,028 × 161.041 × √8 ≈ 12.754. El rango va de 148.300 a 173.800.

**8. Confianza:** en 13 de las 35 pruebas acertó la dirección. Entonces (13 + 1)/(35 + 2) = 0,38. Como hay más de 52 semanas, no hay castigo.

**9. Si además se acepta el paddy:** suponga rezago L = 4, correlación 0,55 y β del paddy 0,40, y que el paddy subió 3 % hace 3 semanas, que es la semana que corresponde a k = 1. El precio implícito queda en 160.000 × (1 + 0,40 × 0,03) = 161.920. La combinación para la semana 1 es 0,6 × 160.000 + 0,4 × 160.515 ≈ 160.206, así que el desvío es 0,55 × (161.920 − 160.206) ≈ 943 y el pronóstico de esa semana pasa a 161.149 antes de redondear. Este paso solo se aplica si el MAPE del backtest baja de 2,4 % a menos de 0,95 × 2,4 % = 2,28 %.

## 6. Resultados con datos reales (DANE-SIPSA, 2013–2026)

**Cómo se mide** (`npm run forecast:evaluate`, `apps/api/src/scripts/evaluate-forecasts.ts`). El script hace un examen mes a mes con los precios cargados en la base:

1. Se para en cada dato de los últimos 3 años (menos el último), con `asOf` igual a la fecha de ese dato y el paddy cortado en esa misma fecha.
2. Corre el motor completo con un horizonte de 14 semanas, usando solo lo que se sabía entonces. La elección de pesos, el filtro del paddy y la escala del rango también salen solo de ese pasado.
3. Compara contra los 3 datos siguientes (+1, +2 y +3; con la serie del DANE, +1, +2 y +3 meses), tomando la semana pronosticada más cercana a la fecha del dato (a no más de 7 días).
4. Reporta, por plazo: el error medio $|pronóstico - real|/real$, el mismo error para "no cambia" (el precio del origen), los aciertos de dirección con umbral del 2 % (y, para comparar, cuántas veces "no cambia" acierta, que es cuántas veces el precio real quedó estable) y cuántas veces el precio real cayó dentro del rango de 80 %.

También imprime la predicción de hoy de cada producto, con su método y su confianza. El argumento opcional (`npm run forecast:evaluate -- 8`) cambia solo el horizonte de esa predicción de hoy; el examen usa siempre 14 semanas.

**Resultados** sobre la serie mensual del DANE (35, 34 y 33 pruebas a +1, +2 y +3 meses):

| Producto | Plazo | Error del motor | Error de "no cambia" | Rango de 80 % acertó |
| --- | --- | --- | --- | --- |
| Arroz blanco (bulto) | +1 mes | 1,4 % | 1,4 % | 91 % |
| | +2 meses | 2,5 % | 2,6 % | 85 % |
| | +3 meses | 3,3 % | 3,6 % | 82 % |
| Arroz blanco empacado | +1 mes | 1,4 % | 1,4 % | 91 % |
| | +2 meses | 2,4 % | 2,3 % | 85 % |
| | +3 meses | 2,8 % | 2,8 % | 79 % |
| Paddy verde | +1 mes | 2,2 % | 2,1 % | 86 % |
| | +2 meses | 3,9 % | 3,7 % | 82 % |
| | +3 meses | 5,2 % | 4,9 % | 73 % |

Lectura: en arroz blanco el motor mejora un poco a "no cambia" a 2 y 3 meses; en el empacado lo iguala; en el paddy queda levemente peor. Que en el backtest interno el motor nunca quede peor que "no cambia" no garantiza lo mismo fuera de él: la elección de pesos se hace con datos pasados y el mercado siguiente puede comportarse distinto. El rango de 80 % cubre entre 79 % y 91 % en los dos arroces blancos; en el paddy a 3 meses se queda corto (73 %).

**Qué mostraron estos datos y por qué el motor está armado así:**

- Los cambios mensuales tienen inercia: la autocorrelación a 1 mes de los cambios está cerca de 0,55–0,60. De ahí el modelo de inercia.
- El cambio del paddy del mes anterior se correlaciona 0,60 con el del arroz blanco. De ahí el ajuste por paddy, que aun así solo se usa si baja el error.
- La estacionalidad promedio de 2013–2022 empeoró las predicciones de 2023–2026: el patrón por mes no fue estable.
- Holt, estacional y regresión, cada uno solo, quedaron peor que "no cambia". Por ejemplo, en arroz blanco a 3 meses: Holt 5,0 %, estacional 4,9 % y regresión 6,2 %, contra 3,6 % de "no cambia". Por eso el motor los deja fuera salvo que demuestren una mejora del 5 % en las pruebas.

### Área sembrada (ENAM, 2000–2026)

Se cruzó el cambio del área sembrada de cada semestre (frente al mismo semestre del año anterior, fechado cuando el DANE lo publica: agosto para el primer semestre y febrero del año siguiente para el segundo) con el cambio del precio después:

- La relación existe y tiene el signo esperado. Con 27 semestres desde 2013, la correlación con el cambio del bulto va de −0,4 a 1 mes a −0,66 a 12 meses. Es más fuerte cuanto más largo el plazo.
- Las 4 veces que la siembra cayó más de 10 % (2014-I, 2018-I, 2021-II, 2025-II), el bulto cambió +33 %, 0 %, +27 % y +4 % en los 6 meses siguientes. Nunca bajó.
- Pero **no mejora la predicción a 1–3 meses**. Forzando su uso en el mismo examen (`npm run forecast:evaluate`), el error del bulto fue 1,6 / 2,5 / 3,5 % contra 1,4 / 2,5 / 3,3 % sin ella; el empacado mejoró a 2–3 meses (2,2 y 2,5 % contra 2,4 y 2,8 %) y el paddy empeoró (2,4 / 4,3 / 5,8 % contra 2,2 / 3,9 / 5,2 %). El filtro del motor la descarta, y con razón.

Por eso la siembra se muestra al tendero como señal de mediano plazo, con los casos parecidos, y no cambia el número de la predicción. Si en el futuro el examen muestra que mejora, el motor la usará solo.

## 7. Limitaciones

- **Poca ventaja sobre "no cambia".** Con los datos del DANE, el motor hoy apenas iguala o mejora levemente a "el precio no cambia" (sección 6). Su valor principal está en el rango calibrado con errores reales y en la señal de inercia, no en acertar el precio exacto.
- **Pocas variables.** El modelo solo ve el historial del propio producto y, si sirve, el del paddy. No recibe clima, importaciones, tasa de cambio, costos de transporte, decisiones de política ni noticias. Un choque que no se haya visto antes en la serie no se anticipa.
- **La estacionalidad necesita mucho historial y no fue estable.** Hace falta más de un año continuo, y en la práctica entre 60 y 64 semanas, para que se active. Los índices son fijos y salen de toda la historia: si la cosecha se adelanta o se atrasa, el modelo no lo nota. Con los datos del DANE, el patrón de 2013–2022 no sirvió para 2023–2026; por eso el modelo estacional solo entra si mejora a "no cambia". Holt y la regresión sí usan la serie desestacionalizada siempre que haya índices. Cada índice está limitado a ±30 %.
- **Un hueco de 5 semanas borra el pasado.** Todo lo anterior a ese hueco se descarta. Las semanas interpoladas no cuentan en el backtest ni en la inercia, pero sí en la estacionalidad, Holt, la regresión y el paddy; con datos mensuales, la regresión de 12 semanas se apoya en unos 3 datos reales.
- **El MAPE reportado es optimista.** Qué modelos entran, sus pesos y la decisión de usar el paddy se eligen con el mismo backtest que luego se reporta. El rezago, la correlación y la β del paddy se estiman con toda la historia, incluidas las semanas del backtest. Hay a lo sumo 36 pruebas, todas de los últimos ~3 años. El examen de `npm run forecast:evaluate` (sección 6) da una medida más honesta, aunque supone que cada dato se conocía en su propia fecha; en la práctica el DANE publica con rezago.
- **El rango es empírico, pero no exacto.** Se calibra con el cuantil 80 % de los errores del backtest, todos los plazos mezclados bajo el supuesto de que el error crece con $\sqrt{k}$, y con las mismas pruebas que eligieron los pesos. En el examen mes a mes cubrió entre 73 % y 91 %. Con menos de 8 errores se usa el respaldo de Holt, que supone errores normales y es solo nominal.
- **Qué significa la confianza.** Es la tasa con que el motor acertó si el precio subía, bajaba o se mantenía, medida en el último dato real de cada prueba; con la API eso es a unos 3 meses. Hoy da entre 29 % y 42 % para los productos del DANE. No es la probabilidad de que el precio llegue al valor mostrado. Con unas 35 pruebas, esa tasa tiene un margen de unos ±8 puntos.
- **La tendencia se frena.** "No cambia" e inercia, los modelos que más pesan con los datos reales, no anticipan cambios de dirección: la inercia prolonga el último cambio y lo apaga en pocos meses. Holt amortiguado y la regresión, cuando entran, también suavizan.
- **La siembra es una señal lenta.** El DANE publica cada semestre y con meses de rezago, y con 27 semestres medibles el efecto es incierto. Su relación con el precio es más clara a 6–12 meses que en el horizonte de la predicción (12–14 semanas).
- **El paddy tiene un uso limitado.** Solo se usa una relación positiva, con rezago de 1 a 10 semanas y β ≤ 1, y solo si baja el error al menos un 5 %. Solo aprovecha cambios del paddy que ya ocurrieron, y después del rezago el ajuste queda fijo. Se usa una sola serie de paddy: el primer producto de categoría `PADDY`.
- **La tendencia mira solo el final.** `trend` y `changePct` comparan el precio actual con el de la última semana. Un precio que sube y vuelve a bajar dentro del horizonte puede salir `STABLE`; para eso existe la frase del pico. El redondeo a 50 o 1.000 pesos puede mover `changePct` unas centésimas cerca del umbral del 2 %.
- **El administrador tiene la última palabra.** Puede editar el precio esperado antes de publicar. El valor original del modelo se guarda aparte (ver `docs/tecnico/arquitectura.md`).
