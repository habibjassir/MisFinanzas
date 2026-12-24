# Incremento 001: Docs fundacionales, base del repositorio y núcleo financiero

- **Estado:** Hecho (pendiente de PR)
- **Rama:** `feature/001-docs-y-nucleo-financiero`
- **PR:** Pendiente
- **Fecha:** 2026-12-18

## Objetivo

Establecer la documentación fundacional de **MisFinanzas**, registrar las cuatro decisiones arquitectónicas iniciales (ADR `001`–`004`), preparar la base del proyecto (TypeScript y pruebas automatizadas) e implementar el núcleo financiero determinista en funciones puras dentro de `src/domain/`.

## Alcance

### Incluido
- Documentación base en `docs/`: visión, requerimientos, dominio, diseño, arquitectura y roadmap.
- Cuatro ADR en `docs/decisiones/`.
- Contratos del dominio en `src/domain/contracts.ts`.
- Módulos puros en `src/domain/`: `money.ts`, `ledger.ts`, `planning.ts` y barril público `index.ts`.
- Suite de pruebas deterministas por casos borde y propiedades invariantes (`vitest` + `fast-check`).
- Comandos de verificación local: `npm run typecheck`, `npm test` y `npm run verify`.

### Excluido
- Interfaz gráfica Bubble, las 5 vistas y los 4 temas (Incremento 002).
- Persistencia en IndexedDB, Service Worker PWA y tour guiado (Incremento 002).
- Autenticación, esquema Postgres con RLS y sincronización con Supabase (Incremento 003).
- Importador de extractos (`CSV`/`Excel`/`PDF`) y exportación `JSON`/`CSV` (Incremento 003).
- Planificador visual de deudas y empaquetado Android con Capacitor (Incremento 004).

## Diseño y contratos del núcleo (`src/domain/contracts.ts`)

El núcleo financiero se divide en un archivo de contratos compartidos y tres módulos puros sin efectos secundarios:

### Tipos y contratos en `src/domain/contracts.ts`
- `CurrencyCode`: identificador textual de moneda (códigos ISO-4217 como `COP` o `USD`, o códigos personalizados).
- `CurrencyDef`: definición completa de moneda con `code`, `symbol`, `name`, `decimals` (`0` a `4`) y marca de catálogo o personalizada.
- `Money`: valor monetario exacto en unidades mínimas enteras (`minorUnits`) junto con su `currency: CurrencyCode`.
- `ExchangeRateTable`: mapa de tasas de conversión respecto a la moneda base para convertir explícitamente entre monedas.
- `MeasuredValue`: envoltorio que diferencia de forma obligatoria valores reales registrados (`actual`) de valores convertidos, promediados o proyectados (`estimated`), conservando trazabilidad de origen.
- `Account`: cuenta financiera con tipo (`cash`, `bank`, `high_yield`, `investment`, `credit_card`, `debt`), moneda principal, metadatos de tarjeta cuando aplica (día de corte, día límite de pago sin intereses) y parámetros opcionales de deuda/tasa.
- `Transaction`: movimiento contable (`income`, `expense`, `transfer`, `adjustment`), fecha, cuenta(s), categoría/subcategoría, monto `Money`, descripción y vínculo opcional a regla recurrente o plan de cuotas.
- `RecurrenceRule`: definición periódica (frecuencia, fecha de inicio/fin opcional, plantilla de movimiento) para nómina, renta, suscripciones, facturas y cuotas.

### Módulos puros y exportaciones públicas (`src/domain/index.ts`)
1. `src/domain/money.ts`:
   - `DEFAULT_CURRENCIES` (catálogo inicial con `COP`, `USD`, `EUR` y `MXN`), `registerCustomCurrency`.
   - `createMoney`, `toMinorUnits`, `fromMinorUnits`, `addMoney`, `subtractMoney`, `formatMoney`.
   - `convertMoney` (degrada a `basis: 'estimated'` al convertir entre monedas distintas) y `splitInstallments` (reparto exacto de cuotas sin pérdida de unidades mínimas).
   - `evaluateCalculatorExpression` (evaluador aritmético seguro por descenso recursivo) y `parseQuickEntry` (parser bilingüe ES/EN con moneda, tipo, `@cuenta` y `#categoría`).
2. `src/domain/ledger.ts`:
   - `computeAccountBalances` (saldos por cuenta a partir del saldo inicial y movimientos ordenados).
   - `computeMonthlyFlow` (ingresos, gastos, neto y volumen de transferencias sin doble conteo).
   - `computeReconciliationAdjustment` (ajuste determinista para cuadrar saldo observado).
   - `computeCreditCardStatement` (corte, fecha límite de pago sin intereses, cargos, pagos y cupo disponible).
   - `computeNetWorth` (consolidación multimoneda de activos, pasivos y patrimonio neto con degradación a `estimated` ante cualquier conversión).
3. `src/domain/planning.ts`:
   - `generateDueOccurrences` (expansión determinista de recurrencias diarias, semanales, mensuales y anuales con ajuste a fin de mes y años bisiestos).
   - `computeSafeToSpend` (cálculo exacto de *Disponible real* marcado como `estimated`).
   - `computeFinancialMetrics` (tasa de ahorro `actual` y meses de fondo de emergencia `estimated` con resguardo ante división por cero).
   - `projectGoalCompletion` (progreso y meses estimados para metas de ahorro).
   - `computeDebtPayoffPlan` (simulación mensual `avalanche` vs. `snowball` con reinversión de cuotas liberadas).

## Estrategia de pruebas

Las pruebas del núcleo son 100% deterministas (sin red, sin reloj real implícito ni estado mutable global) y combinan:

- **Ejemplos concretos del dominio:** operaciones en `COP` (`0` decimales) y `USD` (`2` decimales), monedas personalizadas (`0–4` decimales), transferencias internas, cuadres de saldo y compras a cuotas.
- **Propiedades invariantes:**
  - La suma de un reparto en cuotas coincide siempre de forma exacta con el monto original (`sum(cuotas) === total`).
  - Una transferencia interna nunca altera la suma neta de ingresos ni de gastos, ni el patrimonio consolidado en la misma moneda.
  - Cualquier conversión de moneda o cálculo basado en promedios/proyecciones degrada explícitamente el resultado a `estimated`.
  - Ninguna operación produce valores `NaN`, infinitos ni decimales en `minorUnits`.
- **Casos borde:** montos en cero, montos negativos permitidos solo donde corresponde, división entre una sola cuota, tasas faltantes o inválidas, ingresos en cero al calcular tasa de ahorro y gasto promedio en cero al calcular meses de fondo de emergencia.

## Evidencia de verificación

- `npm run typecheck` -> código de salida `0` (TypeScript estricto sin errores).
- `npm test` -> código de salida `0` (`4` suites / `29` pruebas en verde con `vitest` + `fast-check`, incluyendo pruebas de regresión para casos borde y smoke test del barril `src/domain/index.ts`).
- Verificación formal del núcleo determinista: 12 leyes en verde, estado `SEALED`, sin hallazgos bloqueantes.
- Ajustes de revisión atendidos: comparación numérica de fechas en recurrencias `daily` y `weekly` (soporta límite `'9999-12-31'`), límite de profundidad de paréntesis (`64`) y manejo iterativo de operadores unarios en `evaluateCalculatorExpression`.

### Mejoras menores para incrementos futuros
- Revisar el redondeo decimal en `toMinorUnits` para casos límite de punto flotante binario (por ejemplo `1.005`).
- Extraer utilidades compartidas de fechas ISO entre `src/domain/ledger.ts` y `src/domain/planning.ts` para evitar duplicación.
- Agregar validación explícita contra `debt.id` duplicados en `computeDebtPayoffPlan`.
- Soportar la notación abreviada `,50` en el parser de montos de `parseQuickEntry`.

## Cómo verificarlo

Ejecutar desde la raíz del repositorio:

```bash
npm run typecheck
npm test
npm run verify
```

Los tres comandos deben finalizar con código de salida `0`.
