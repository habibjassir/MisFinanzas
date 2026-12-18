# Dominio financiero

Este documento define los conceptos, reglas contables e invariantes que rigen **MisFinanzas**. Toda regla aquí descrita se implementa como función pura dentro de `src/domain/`.

## 1. Multi-moneda y unidades mínimas

- Cada moneda se describe mediante su código (`CurrencyCode`), símbolo, nombre, número de decimales (`0` a `4`) y origen (catálogo ISO-4217 o personalizada por la persona).
- Ejemplos de referencia:
  - `COP`: `0` decimales (`minorUnits` = pesos enteros).
  - `USD`: `2` decimales (`minorUnits` = centavos).
- Se admite registrar cualquier moneda personalizada indicando código, símbolo, decimales entre `0` y `4` y tasa respecto a la moneda base.
- **Invariante monetario:** Ningún monto se almacena ni se opera en coma flotante. Todo importe `Money` es un entero seguro (`minorUnits`) acompañado de su `CurrencyCode`.
- **Conversión entre monedas:** Solo ocurre de forma explícita mediante una tabla de tasas (`ExchangeRateTable`). Al dividir o redondear una conversión se usa una regla determinista documentada.

## 2. Valores reales frente a valores estimados

Todo valor presentado para decisión se encapsula como `MeasuredValue`:

- `actual`: proviene exclusivamente de movimientos registrados en la misma moneda (sin conversión ni proyección).
- `estimated`: resulta de convertir una moneda distinta, proyectar movimientos futuros o calcular un rendimiento estimado.

**Regla estricta de mezcla:** Nunca se suman ni se ocultan valores `estimated` dentro de un saldo `actual` sin degradar explícitamente el resultado a `estimated`. En pantalla, todo valor `estimated` lleva el prefijo `~`, subrayado punteado y una explicación accesible de cómo se obtuvo.

## 3. Tipos de cuentas

| Tipo | Descripción | Impacto en patrimonio |
| --- | --- | --- |
| `cash` | Efectivo disponible | Activo líquido |
| `bank` | Cuentas corrientes o de ahorro | Activo líquido |
| `high_yield` | Cuentas de alto rendimiento | Activo líquido / ahorro |
| `investment` | Inversiones y brokers (aportes y valor estimado) | Activo no líquido o de inversión |
| `credit_card` | Tarjetas de crédito con fecha de corte y fecha límite de pago sin intereses | Pasivo de corto plazo |
| `debt` | Préstamos y deudas a plazo con tasa de interés | Pasivo |

Cada cuenta pertenece a una única persona (`owner_id` en sincronización remota) y opera en una moneda principal declarada.

## 4. Movimientos y categorías

- **Ingreso (`income`):** Entrada real de dinero que incrementa el saldo de la cuenta y suma a los ingresos del período.
- **Gasto (`expense`):** Salida real de dinero asignada a una categoría y opcionalmente a una subcategoría.
- **Transferencia interna (`transfer`):** Movimiento entre dos cuentas propias. Disminuye el saldo de origen e incrementa el saldo de destino **sin doble conteo** en totales de ingresos ni de gastos.
- **Ajuste de cuadre (`adjustment`):** Movimiento generado por el botón **Cuadrar saldo** cuando el saldo real observado difiere del saldo registrado. Queda etiquetado de forma visible para mantener trazabilidad.

## 5. Tarjetas de crédito y compras a cuotas

- Cada tarjeta registra su **día de corte** y su **día límite de pago sin intereses**.
- **Compras a cuotas sin pérdida de centavos:** Al dividir un monto entero `M` en `N` cuotas, se calcula el cociente entero `q = floor(M / N)` y el resto `r = M - q * N`. Las primeras `r` cuotas (o la primera, según política configurada y consistente) absorben `1` unidad mínima adicional para que la suma exacta de todas las cuotas sea siempre idéntica a `M`.
- El pago de la tarjeta se modela como transferencia interna desde la cuenta bancaria hacia la tarjeta, evitando duplicar el gasto que ya fue registrado al comprar.

## 6. Reglas recurrentes y suscripciones

Una regla recurrente (`RecurrenceRule`) modela movimientos periódicos previsibles: nómina, renta, suscripciones, facturas fijas y cuotas pendientes. Permite:

- Definir frecuencia (semanal, quincenal, mensual, anual o personalizada).
- Distinguir entre movimientos ya confirmados y ocurrencias proyectadas (marcadas siempre como `estimated`).
- Alimentar el calendario mensual y el cálculo del *Disponible real*.

## 7. Registro rápido e importación

- **Registro por tarjetas táctiles:** Selección de categoría pastel y monto mediante calculadora integrada (`20+15`).
- **Captura en una línea:** Intérprete determinista capaz de leer expresiones cotidianas como `48500 supermercado tarjeta` o `250 usd aporte broker`, mostrando siempre una vista previa editable antes de guardar.
- **Importación de extractos (`CSV`, `Excel`, `PDF`):** Proceso asistido con normalización de columnas, detección de duplicados por huella (fecha, monto, cuenta y referencia/descripción normalizada) y reglas de auto-categorización.

## 8. Deudas

Para las deudas con tasa de interés y cuota mínima se ofrecen dos estrategias deterministas de pago acelerado:

- **Avalancha:** Prioriza la deuda con mayor tasa de interés para minimizar el costo financiero total.
- **Bola de nieve:** Prioriza la deuda con menor saldo pendiente para liberar liquidez y reducir rápidamente el número de obligaciones.

Ambas proyecciones se presentan siempre como `estimated`.

## 9. Presupuestos, metas y métricas de decisión

- **Presupuesto por categoría:** Límite mensual opcional con estado visual de consumo (anillo de progreso) y alertas suaves sin depender únicamente del color.
- **Metas de ahorro:** Objetivos con monto meta, plazo opcional y aportes vinculados.
- **Disponible real:** Suma de activos líquidos menos obligaciones inmediatas pendientes del período (facturas, cuotas y saldos de tarjeta próximos a vencer). Si intervienen proyecciones o conversiones, se marca como `estimated`.
- **Tasa de ahorro:** `(ingresos - gastos) / ingresos` en el período evaluado (cuando los ingresos son mayores que cero).
- **Meses de fondo de emergencia:** `saldo de ahorro líquido / gasto mensual promedio`. Siempre se marca como `estimated` porque depende de un promedio histórico.

## 10. Privacidad del dominio

No existe entidad de "hogar compartido" con acceso cruzado. Cada conjunto de cuentas, categorías, presupuestos, reglas y movimientos está ligado de forma estricta a un solo propietario.
