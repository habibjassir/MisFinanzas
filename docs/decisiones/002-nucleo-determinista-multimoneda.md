# ADR 002: Núcleo financiero determinista multi-moneda en unidades mínimas

- **Estado:** Aceptado
- **Fecha:** 2026-12-18

## Contexto

Los cálculos monetarios en JavaScript con números de coma flotante (`number` decimal) producen errores de redondeo acumulados (por ejemplo `0.1 + 0.2 !== 0.3`), especialmente al dividir compras a cuotas o convertir entre monedas con distinta cantidad de decimales como `COP` (`0`) y `USD` (`2`). Además, mezclar silenciosamente saldos reales con valores convertidos o proyectados induce decisiones equivocadas.

## Opciones consideradas

### Opción A: Números decimales estándar de JavaScript con formato al mostrar
- **Pros:** Implementación rápida y sin estructuras auxiliares.
- **Contras:** Errores de precisión difíciles de depurar, pérdida de centavos en cuotas y riesgo de mezclar monedas distintas sin advertencia.

### Opción B: Librería externa de precisión decimal arbitraria dentro de los componentes de interfaz
- **Pros:** Evita errores binarios de punto flotante en operaciones individuales.
- **Contras:** Añade dependencias y acopla reglas contables a la interfaz; no impone por tipos la separación entre dinero real y valores estimados ni entre distintas monedas.

### Opción C: Núcleo puro en TypeScript con enteros `minorUnits`, multi-moneda explícita y `MeasuredValue`
- **Pros:**
  - Cero errores de punto flotante: todo monto se guarda y suma en enteros seguros (`minorUnits`).
  - Catálogo ISO-4217 y monedas personalizadas (`0–4` decimales) integrados en el tipo `CurrencyDef`.
  - Conversión siempre explícita mediante `ExchangeRateTable`, devolviendo un resultado tipado como `estimated`.
  - Reparto exacto de cuotas sin pérdida de centavos (`sum(cuotas) === total`).
  - Fácil de probar con funciones puras y pruebas basadas en propiedades sin navegador ni base de datos.
- **Contras:**
  - Exige formateadores y parsers dedicados para convertir entre la entrada legible por personas y `minorUnits`.
  - Requiere disciplina de tipos al operar con tasas y monedas personalizadas.

## Decisión

Decidimos implementar un núcleo financiero determinista y puro en `src/domain/` basado en unidades mínimas enteras (`minorUnits`), soporte multi-moneda completo (ISO-4217 más monedas personalizadas con `0–4` decimales) y encapsulación obligatoria `MeasuredValue` (`actual` frente a `estimated`).

## Consecuencias

- Ninguna suma, transferencia o cuota pierde o inventa centavos.
- El compilador de TypeScript y las pruebas unitarias previenen mezclar monedas o presentar estimaciones como dinero real.
- La interfaz puede marcar de forma consistente cada valor estimado con `~`, subrayado punteado y explicación accesible.
