# La cuenta con una suscripción de $20.000 al mes

Fecha: 10 de diciembre de 2026.

Es la misma cuenta de `docs/negocio/costos-y-punto-de-equilibrio.md`, con los mismos costos fijos, la misma tarifa de Wompi y los mismos impuestos. Solo cambia el precio, de **$12.000 a $20.000**. Con $12.000, este cálculo da exactamente los números de ese documento.

---

## 1. Resumen

| | $12.000 | **$20.000** |
| --- | --- | --- |
| Lo que te queda por cada tendero (persona natural en el RST) | $10.597 | **$18.216** (+72 %) |
| Lo que se lleva Wompi | 10,1 % del precio | **7,3 %** |
| Punto de equilibrio, escenario recomendado (B) | 42 tenderos | **25 tenderos** |
| Tenderos para ganar 1 salario mínimo, escenario B | 207 | **121** |
| Tenderos para ganar 3 salarios mínimos, escenario B | 538 | **313** |

**En una frase:** con $20.000 se necesitan **cerca de 40 % menos tenderos** para cada meta. Puedes perder hasta **4 de cada 10 tenderos** por el precio más alto y aun así ganar lo mismo que con $12.000.

---

## 2. Cuánto queda de cada suscripción

| Concepto | $12.000 | $20.000 |
| --- | --- | --- |
| Precio | 12.000,00 | 20.000,00 |
| Comisión de Wompi, 2,65 % | −318,00 | −530,00 |
| Valor fijo de Wompi | −700,00 | −700,00 |
| IVA del 19 % sobre la comisión | −193,42 | −233,70 |
| **Total Wompi** | **−1.211,42 (10,1 %)** | **−1.463,70 (7,3 %)** |
| Neto después de Wompi | 10.788,58 | 18.536,30 |
| Impuesto RST del 1,6 % ("demás actividades") | −192,00 | −320,00 |
| **Neto por tendero, persona natural (escenarios A y B)** | **10.596,58** | **18.216,30** |
| GMF 4×1000, solo para la SAS | −43,15 | −74,15 |
| **Neto por tendero, SAS (escenario C)** | **10.553,43** | **18.142,15** |
| Si el RST resulta del 5,9 % (grupo profesional), persona natural | 10.080,58 | 17.356,30 |

El valor fijo de $700 de Wompi pesa menos en un precio más alto. Por eso Wompi baja del 10,1 % al 7,3 % del precio.

---

## 3. Punto de equilibrio

Los costos fijos no cambian con el precio:

| Escenario | Costos fijos al mes |
| --- | --- |
| A. Mínimo | $188.437 |
| B. Recomendado | $438.641 |
| C. Con AWS WAF y servicios gestionados | $927.037 |

```
Tenderos que pagan = (costos fijos + meta de ganancia) / neto por tendero   (redondeado hacia arriba)
```

### 3.1 Para no perder plata

| Escenario | Con $12.000 | **Con $20.000** | Con $20.000 y RST del 5,9 % | Solo para pagar la tecnología con $20.000 |
| --- | --- | --- | --- | --- |
| A. Mínimo | 18 | **11** | 11 | 2 |
| B. Recomendado | 42 | **25** | 26 | 5 |
| C. Con WAF | 88 | **52** | 54 | 11 |

### 3.2 Para que el dueño gane además una meta

Salario mínimo de 2026: $1.750.905.

| Escenario | 1 salario mínimo con $12.000 | **1 salario mínimo con $20.000** | 3 salarios mínimos con $12.000 | **3 salarios mínimos con $20.000** |
| --- | --- | --- | --- | --- |
| A. Mínimo | 184 | **107** | 514 | **299** |
| B. Recomendado | 207 | **121** | 538 | **313** |
| C. Con WAF | 254 | **148** | 586 | **341** |

### 3.3 Ganancia al mes según cuántos tenderos paguen (escenario B)

| Tenderos que pagan | Con $12.000 | **Con $20.000** |
| --- | --- | --- |
| 50 | $91.188 | **$472.174** |
| 100 | $621.017 | **$1.382.989** |
| 300 | $2.740.333 | **$5.026.249** |
| 500 | $4.859.649 | **$8.669.509** |

Es ganancia antes del impuesto de renta personal y de la seguridad social del dueño.

---

## 4. Lo que cambia además del número

- **IVA, si la DIAN lo considerara gravado.** Lo más probable es que la suscripción esté excluida de IVA (ver la sección 7.5 del documento de costos). Si no lo estuviera:
  - Una persona natural pasaría a ser responsable de IVA desde 3.500 UVT al año ($183.309.000). Con $20.000 eso son **unos 764 tenderos pagando todo el año**, frente a 1.273 con $12.000. Se llega antes al tope.
  - El precio tendría que incluir el IVA (base de $16.807) o subir a $23.800.
- **Plan anual.** Con $20.000 al mes, un plan anual de **$200.000** (dos meses gratis) deja a Wompi solo el 3,6 % ($7.140) y reduce las cancelaciones.
- **WhatsApp.** Las alertas cuestan unos $24 por tendero al mes. Es el 0,1 % de $20.000, no cambia la cuenta.

---

## 5. El riesgo: ¿el tendero lo va a pagar?

La cuenta sale mejor, pero solo si los tenderos se quedan. Hay que tener en cuenta:

- **$20.000 es la octava parte de un bulto de arroz** ($160.100 en noviembre de 2026). Para que le salga a cuenta, el tendero tiene que ahorrar o ganar al menos eso cada mes. Por ejemplo: si compra 5 bultos antes de una subida del 2,5 %, se ahorra unos $20.000.
- **La predicción casi no le gana a "el precio no cambia"** (ver `informe-arrox.md`, sección 6). El valor que se vende es el precio oficial al día, el rango, las alarmas y la calculadora de la libra, no un pronóstico exacto. Con $20.000 el tendero va a exigir más.
- **Cuánto puedes perder sin salir peor:** con $20.000, unos 58 tenderos dejan la misma ganancia que 100 con $12.000. Si el precio más alto ahuyenta a menos de 4 de cada 10 tenderos, sale mejor subir.
- **Cómo probarlo sin arriesgar:** cobrar $20.000 a los nuevos y dejar $12.000 a los que ya están, o lanzar con $20.000 y un plan anual con descuento. Medir durante 2 o 3 meses cuántos pasan de la prueba gratis a pagar y cuántos cancelan.

---

## 6. Qué habría que cambiar en la página si se decide subir

Hoy la página cobra $12.000. Para cobrar $20.000 hay que cambiar:

- El precio del plan en `packages/shared/src/constants.ts` (`priceCop`). Con eso cambian los cobros de Wompi y lo que muestra la página de suscripción.
- Los textos que dicen "$12.000": la descripción de la página (`apps/web/app/layout.tsx`) y el aviso de fin de prueba (`apps/api/src/jobs/billing.ts`).
- Las pruebas automáticas que esperan 12.000.
- Los documentos: el informe general y el de costos.

A los tenderos que ya pagan conviene avisarles con anticipación y darles la opción de cancelar sin costo (Estatuto del Consumidor, Ley 1480 de 2011). Confirmar el plazo con el contador o un abogado.
