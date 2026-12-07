# Modelo de predicción de precios

Este documento describe, fórmula por fórmula, cómo el motor de `packages/prediction` calcula la predicción de cada producto. Todo lo que aparece aquí sale del código; cada sección indica el archivo donde vive.

Convención: en las fórmulas y bloques de código se usa punto decimal, igual que en el código. En el texto se usa coma decimal y punto de miles (por ejemplo, 0,05 o 160.000). Los montos están en pesos colombianos.

Archivos del motor (`packages/prediction/src`):

| Archivo | Qué hace |
| --- | --- |
| `engine.ts` | Orquesta todo: valida, arma la serie, corre backtest y modelos, combina, aplica el paddy, calcula intervalo, tendencia, fechas y confianza. |
| `series.ts` | Limpieza de datos y conversión a serie semanal. |
| `calendar.ts` | Numeración de semanas (lunes) y posición de cada semana dentro del año. |
| `models.ts` | Índices estacionales, Holt amortiguado, modelo estacional/ingenuo y regresión lineal. |
| `backtest.ts` | Backtest con origen rodante, MAPE y combinación ponderada. |
| `lead.ts` | Paddy como indicador adelantado: rezago, correlación y ajuste. |
| `math.ts` | Utilidades: media, regresión lineal, correlación, `clamp`, redondeo a 2 decimales. |
| `explain.ts` | Frases en español para el tendero. |
| `types.ts` | Tipos de entrada y salida, y `InsufficientDataError`. |

## 1. Resumen

El motor toma el historial de precios de un producto, lo pasa a un precio por semana y prueba tres formas sencillas de proyectarlo: seguir la tendencia reciente pero frenándola poco a poco (Holt amortiguado), repetir el nivel actual ajustado por la época del año (estacional, o el último precio si todavía no hay un año de datos) y prolongar la línea recta de las últimas 12 semanas. Antes de predecir, simula qué tan bien le habría ido a cada método en las semanas pasadas y le da más peso al que menos se equivocó. Si el precio del paddy verde suele anticipar el precio del producto, y si usarlo mejora esa simulación, corrige la predicción con los movimientos recientes del paddy. Al final redondea los precios, calcula un rango probable, decide si el precio sube, baja o se mantiene (umbral del 2 %) y asigna una confianza según el error de la simulación.

## 2. Entradas y salidas

Entrada (`types.ts`, `ForecastOptions`):

- Serie de observaciones `{ date: "YYYY-MM-DD", priceCop }`.
- `horizonWeeks` (H): semanas a predecir. El motor acepta enteros de 1 a 52 (`engine.ts`, lanza `RangeError` fuera de ese rango). La API restringe más: de 2 a 26, con 12 por defecto (`packages/shared/src/schemas.ts`).
- `thresholdPct`: umbral de tendencia. Por defecto `TREND_THRESHOLD_PCT = 2` (`packages/shared/src/constants.ts`); la API lo pasa explícitamente con ese mismo valor.
- `leadingIndicator`: serie del paddy verde. La API (`apps/api/src/modules/admin/forecast.service.ts`) usa el primer producto de categoría `PADDY` y no se la pasa al propio paddy.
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

  donde `a` y `b` son las semanas con dato a cada lado del hueco.
- **Huecos largos:** si faltan 5 o más semanas seguidas, se descarta todo lo anterior al hueco. Solo se conserva el tramo continuo más reciente.

El resultado es una serie $x_1, \dots, x_n$ con un valor por semana. `n` incluye las semanas interpoladas.

### 3.3 Datos mínimos y `InsufficientDataError` (`series.ts`, `types.ts`, `engine.ts`)

- `MIN_WEEKS = 8`. Si la serie semanal continua tiene menos de 8 semanas, se lanza `InsufficientDataError` con el número de semanas encontradas. La API omite ese producto y lo informa como "historial insuficiente (N semanas, mínimo 8)".
- Un hueco de 5 o más semanas puede provocar este error aunque haya muchos datos viejos, porque solo cuenta el tramo continuo más reciente.
- Otros umbrales de datos, que no generan error pero cambian el comportamiento:
  - Estacionalidad: requiere al menos `SEASONAL_MIN_WEEKS = 52` semanas y, en la práctica, entre 60 y 64 (ver 3.4).
  - Paddy: requiere al menos 8 semanas de paddy y 16 parejas de cambios semanales por rezago (ver 3.8).
  - Confianza: se castiga si hay menos de 52 semanas (ver 3.11).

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

**Serie desestacionalizada:** $d_t = x_t / s_t$. Los tres modelos trabajan sobre $d_t$ y luego multiplican su proyección por el factor de la semana futura $s_{T+h}$.

### 3.5 Los tres modelos (`models.ts`, `runModels`)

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

Este ajuste también produce el **error relativo a 1 paso** que se usa en el intervalo (3.9):

$$\sigma_{rel} = \sqrt{\frac{1}{n-1}\sum_{t=2}^{n}\left(\frac{e_t}{\hat d_t}\right)^2}$$

#### Modelo estacional, o ingenuo si no hay estacionalidad

- Con índices estacionales: nivel = promedio de las últimas 4 semanas desestacionalizadas.

  $$\hat x^{est}_{T+h} = \frac{d_{n-3} + d_{n-2} + d_{n-1} + d_n}{4}\cdot s_{T+h}$$

- Sin índices: es el modelo ingenuo, que repite el último precio semanal: $\hat x_{T+h} = x_n$. En la etiqueta `method` aparece como `naive`.

#### Regresión lineal reciente (`math.ts`, `linearFit`)

Mínimos cuadrados sobre las últimas `LINEAR_WINDOW = 12` semanas desestacionalizadas (todas, si hay menos de 12), con $x = 0, 1, \dots, m-1$:

$$b = \frac{\sum (i - \bar i)(d_i - \bar d)}{\sum (i - \bar i)^2}, \qquad a = \bar d - b\,\bar i$$
$$\hat x^{lin}_{T+h} = \big(a + b\,(m - 1 + h)\big)\cdot s_{T+h}, \qquad m = \min(12, n)$$

#### Piso

Ningún modelo puede proyectar menos del 5 % del último precio semanal:

$$\hat x_{T+h} \leftarrow \max(0.05\,x_n,\ \hat x_{T+h})$$

### 3.6 Backtest y MAPE (`backtest.ts`)

El backtest simula predicciones hechas en el pasado y las compara con lo que realmente pasó.

Constantes: `MIN_TRAIN = 6`, `TARGET_WINDOWS = 10`, `MAX_WINDOWS = 12`.

Sea $H' = H + gap$, donde `gap` son las semanas entre el último dato y `asOf` (normalmente 0). Entonces:

$$h_b = \operatorname{clamp}(n - 15,\ 1,\ H')$$
$$k = \min(12,\ n - h_b - 5)$$

- $h_b$ es el horizonte de cada prueba: el pedido, salvo que la serie sea corta, en cuyo caso se acorta para dejar unas 10 ventanas.
- Se hacen $k$ pruebas con origen rodante: los orígenes son las últimas $k$ semanas que todavía dejan $h_b$ semanas reales por delante, y nunca antes de la semana 6.
- En cada prueba se corre el proceso completo (estacionalidad incluida) solo con los datos hasta el origen y se pronostican $h_b$ semanas.

Ejemplos: con $n = 40$ y $H = 12$, son 12 ventanas de 12 semanas; con $n = 20$ y $H = 8$, son 10 ventanas de 5 semanas; con $n = 8$, son 2 ventanas de 1 semana.

**MAPE** (error porcentual absoluto medio), sobre todos los puntos de todas las ventanas:

$$MAPE = \frac{1}{N}\sum \frac{|real - pronóstico|}{real}$$

Se calcula por modelo y también para la combinación final.

### 3.7 Ponderación de los modelos (`engine.ts`, `backtest.ts` `combine`)

Cada modelo pesa en proporción inversa a su MAPE en el backtest:

$$w_m = \frac{1/\max(MAPE_m,\ 0.0001)}{\sum_j 1/\max(MAPE_j,\ 0.0001)}$$

Si no hay backtest válido, los tres pesan 1/3. La predicción combinada de cada semana es:

$$\hat x_{T+h} = w_{Holt}\,\hat x^{Holt}_{T+h} + w_{est}\,\hat x^{est}_{T+h} + w_{lin}\,\hat x^{lin}_{T+h}$$

Con estos mismos pesos se recalcula el MAPE de la combinación sobre las ventanas del backtest. Ese es el `backtestMape` que se reporta, salvo que el paddy lo mejore.

### 3.8 Paddy verde como indicador adelantado (`lead.ts`, `engine.ts`)

**Cambios semanales.** Para el producto y para el paddy, cada uno ya convertido a serie semanal con las mismas reglas de 3.1 y 3.2:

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

**Filtro final.** El ajuste se aplica al mismo backtest, usando en cada ventana solo los cambios del paddy conocidos hasta el origen. Si el MAPE ajustado es menor o igual al MAPE de la combinación, el paddy se usa y ese MAPE pasa a ser el `backtestMape`. Si no, se ignora. El rezago aceptado queda en `diagnostics.paddyLagWeeks` y en la etiqueta `+paddy-lagL`.

### 3.9 Intervalo de confianza (`engine.ts`)

Intervalo nominal del 80 %, con `Z80 = 1.28`:

$$\text{semiancho}_k = 1.28 \cdot \sigma_{rel} \cdot \tilde x_{T+k} \cdot \sqrt{k}$$
$$lower_k = \min\big(price_k,\ \text{redondeo}(\max(0,\ \tilde x_{T+k} - \text{semiancho}_k))\big)$$
$$upper_k = \max\big(price_k,\ \text{redondeo}(\tilde x_{T+k} + \text{semiancho}_k)\big)$$

$\sigma_{rel}$ es el error relativo a 1 paso de Holt (3.5) y $k$ cuenta desde el último dato, incluido el `gap` si hay `asOf`. El factor $\sqrt{k}$ supone que la incertidumbre crece con la raíz del número de semanas. `lowerBound` y `upperBound` son los de la última semana del horizonte.

### 3.10 Redondeo comercial (`engine.ts`, `roundPrice`)

Todos los precios publicados se redondean al múltiplo más cercano de 50 pesos si el valor es menor que 500.000, o de 1.000 pesos si es igual o mayor.

### 3.11 Resultados finales (`engine.ts`)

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
- **`confidence`:**

  $$c_0 = \begin{cases}\operatorname{clamp}(1 - 4\cdot MAPE,\ 0.2,\ 0.95) & \text{si hay backtest}\\ 0.3 & \text{si no}\end{cases}$$
  $$c = c_0 \cdot \left(0.7 + 0.3\,\frac{n}{52}\right)\ \text{ solo si } n < 52$$
  $$confidence = \operatorname{redondeo}_{2}\big(\operatorname{clamp}(c,\ 0.2,\ 0.95)\big)$$

  Ejemplos: un MAPE del 2 % da 0,92; uno del 5 % da 0,80; uno del 20 % o más da el mínimo, 0,2. Con 26 semanas, la confianza se multiplica por 0,85; con 8 semanas, por 0,746.
- **`method`:** por ejemplo `ensemble(holt-damped 0.43, naive 0.35, linear 0.22)+estacional-mensual+paddy-lag4`. Muestra los pesos y qué componentes se activaron.
- **`diagnostics`:** número de observaciones, semanas de historial `n`, `backtestMape` redondeado a 4 decimales y rezago del paddy.

### 3.12 Frases para el tendero (`explain.ts`)

Son de 2 a 5 frases, armadas con los mismos números:

1. **Ritmo del último mes:** cambio semanal compuesto de las últimas 4 semanas, $\left((x_n / x_{n-4})^{1/4} - 1\right)\times 100$. Si es menor que 0,25 % en valor absoluto, dice que el precio "se ha mantenido casi quieto".
2. **Efecto de la época del año** (solo con estacionalidad): busca el factor más extremo entre hoy y el final del horizonte y lo menciona si cambia al menos 1 %.
3. **Paddy** (solo si se usó): cambio del paddy en las últimas $L$ semanas. Lo menciona como subida o bajada si es de al menos 1 %; si no, dice que está estable.
4. **Conclusión:** tendencia y `changePct`. Agrega la `expectedDate` si es anterior al final del horizonte.
5. **Pico:** se menciona si la tendencia no es `UP` pero el pico supera el umbral.
6. **Advertencia:** aparece si la confianza es menor que 0,5. Atribuye la baja confianza a poco historial si $n < 52$, o a un precio muy cambiante en otro caso.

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
| Piso de cualquier pronóstico | 5 % del último precio | `models.ts` |
| Backtest (`MIN_TRAIN`, `TARGET_WINDOWS`, `MAX_WINDOWS`) | 6, 10, 12 | `backtest.ts` |
| Piso del MAPE para pesos | 0,0001 | `engine.ts` |
| Rezago máximo del paddy (`MAX_LAG`) | 10 semanas | `lead.ts` |
| Correlación mínima (`MIN_LAG_CORR`) | máx(0,3; 2,5/√parejas) | `lead.ts` |
| Parejas mínimas por rezago (`MIN_LAG_PAIRS`) | 16 | `lead.ts` |
| Rango de β del paddy | [0, 1] | `lead.ts` |
| Peso máximo del ajuste del paddy | 0,8 | `lead.ts` |
| Piso del ajuste del paddy | 50 % del pronóstico base | `lead.ts` |
| z del intervalo (`Z80`) | 1,28 (80 %) | `engine.ts` |
| Horizonte | 1 a 52 en el motor; 2 a 26 (12 por defecto) en la API | `engine.ts`, `packages/shared/src/schemas.ts` |
| Umbral de tendencia (`TREND_THRESHOLD_PCT`) | 2 % | `packages/shared/src/constants.ts` |
| Redondeo | 50 pesos si es menor que 500.000; 1.000 pesos si no | `engine.ts` |
| Confianza | 1 − 4·MAPE, entre 0,2 y 0,95; 0,3 sin backtest; factor 0,7 + 0,3·n/52 si n < 52 | `engine.ts` |

## 5. Ejemplo numérico (ilustrativo)

Los números de entrada son inventados para mostrar el cálculo. Los resultados se calcularon con las fórmulas de arriba.

Todos los montos están en pesos colombianos.

**Situación:** un producto con 40 semanas continuas de historial. No hay estacionalidad porque tiene menos de 52 semanas, así que el segundo modelo es el ingenuo. El último precio es 160.000 y se pide un horizonte de 8 semanas.

**1. Pronóstico de cada modelo a 8 semanas.**

- Holt eligió φ = 0,9 y terminó con nivel 160.400 y tendencia de 1.400 por semana. La suma 0,9 + 0,9² + … + 0,9⁸ da 5,1258, así que el pronóstico es 160.400 + 1.400 × 5,1258 = 167.576.
- El ingenuo repite el último precio: 160.000.
- La regresión de las últimas 12 semanas tiene pendiente de 900 por semana y valor ajustado actual de 160.600, así que da 160.600 + 8 × 900 = 167.800.

**2. Pesos.** Los MAPE del backtest fueron 2,0 % para Holt, 2,5 % para el ingenuo y 4,0 % para la regresión. Los inversos son 50, 40 y 25, que suman 115. Los pesos quedan en 0,435, 0,348 y 0,217.

**3. Combinación:** 0,435 × 167.576 + 0,348 × 160.000 + 0,217 × 167.800 ≈ 164.990.

**4. Redondeo:** al múltiplo de 50 más cercano, `predictedPrice` queda en 165.000.

**5. Cambio y tendencia:** (165.000 − 160.000) / 160.000 = 3,13 %. Como supera el 2 %, la tendencia es `UP`. Si la senda combinada pasa de 163.200 (2 % sobre 160.000) en la semana 4, esa semana es la `expectedDate`.

**6. Intervalo:** con σ_rel = 1,5 %, el semiancho es 1,28 × 0,015 × 164.990 × √8 ≈ 8.960. El rango de la semana 8 va de 156.050 a 173.950.

**7. Confianza:** el MAPE de la combinación en el backtest fue 1,8 %. Entonces 1 − 4 × 0,018 = 0,928. Por tener menos de 52 semanas se multiplica por 0,7 + 0,3 × 40/52 = 0,931, lo que da 0,86.

**8. Si además se acepta el paddy:** suponga rezago L = 4, correlación 0,55 y β del paddy 0,40, y que el paddy subió 3 % hace 3 semanas, que es la semana que corresponde a k = 1. El precio implícito queda en 160.000 × (1 + 0,40 × 0,03) = 161.920. Si la combinación para la semana 1 era 160.700, el desvío es 0,55 × (161.920 − 160.700) = 671 y el pronóstico de esa semana pasa a 161.371 antes de redondear. Este paso solo se aplica si mejora el MAPE del backtest.

## 6. Limitaciones

- **Pocas variables.** El modelo solo ve el historial del propio producto y, si sirve, el del paddy. No recibe clima, importaciones, tasa de cambio, costos de transporte, decisiones de política ni noticias. Un choque que no se haya visto antes en la serie no se anticipa.
- **La estacionalidad necesita mucho historial.** Hace falta más de un año continuo, y en la práctica entre 60 y 64 semanas, para que se active. Con dos años, cada índice mensual sale de pocos datos. Además, los índices son fijos: si la cosecha se adelanta o se atrasa un año, el modelo no lo nota. Cada índice está limitado a ±30 %.
- **Un hueco de 5 semanas borra el pasado.** Todo lo anterior a ese hueco se descarta. Las semanas interpoladas cuentan como datos reales.
- **El MAPE reportado es optimista.** Los pesos y la decisión de usar el paddy se eligen con el mismo backtest que luego se reporta. El rezago, la correlación y la β del paddy se estiman con toda la historia, incluidas las semanas del backtest. Con series cortas (menos de $H + 15$ semanas), el backtest mide un horizonte más corto que el pedido. Hay a lo sumo 12 ventanas, todas recientes. El script `apps/api/src/scripts/evaluate-forecasts.ts` da una medida más honesta: corta los datos H semanas antes y compara a ciegas.
- **El intervalo es aproximado.** Usa solo el error a 1 paso de Holt, supone errores normales que crecen con $\sqrt{k}$ y no incluye la incertidumbre de los otros modelos ni la del paddy. No está calibrado contra el backtest, así que el 80 % es nominal.
- **La confianza es una regla práctica.** Es una transformación lineal del MAPE con topes, no una probabilidad.
- **La tendencia se frena.** Holt amortiguado y la ventana de 12 semanas tienden a suavizar. Sin estacionalidad ni paddy, el modelo no anticipa cambios de dirección; solo prolonga, frenándolo, lo que viene pasando.
- **El paddy tiene un uso limitado.** Solo se usa una relación positiva, con rezago de 1 a 10 semanas y β ≤ 1. Solo aprovecha cambios del paddy que ya ocurrieron, y después del rezago el ajuste queda fijo. Se usa una sola serie de paddy: el primer producto de categoría `PADDY`.
- **La tendencia mira solo el final.** `trend` y `changePct` comparan el precio actual con el de la última semana. Un precio que sube y vuelve a bajar dentro del horizonte puede salir `STABLE`; para eso existe la frase del pico. El redondeo a 50 o 1.000 pesos puede mover `changePct` unas centésimas cerca del umbral del 2 %.
- **El administrador tiene la última palabra.** Puede editar el precio esperado antes de publicar. El valor original del modelo se guarda aparte (ver `docs/tecnico/arquitectura.md`).
