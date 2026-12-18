# Incremento 001: Docs fundacionales, base del repositorio y núcleo financiero

- **Estado:** En curso (Wave 1 completada)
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
- Módulos puros en `src/domain/`: `money.ts`, `ledger.ts` y `planning.ts`.
- Suite de pruebas deterministas por casos borde y propiedades invariantes.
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

### Módulos puros
1. `src/domain/money.ts`: creación validada y aritmética segura en `minorUnits`, comparación, conversión explícita con `ExchangeRateTable` (produciendo `MeasuredValue` marcado como `estimated`), reparto exacto de cuotas sin pérdida de centavos y utilidades de monedas ISO-4217/personalizadas.
2. `src/domain/ledger.ts`: cálculo de saldos por cuenta, totalización de ingresos/gastos evitando doble conteo en transferencias internas, cálculo de ajuste de cuadre (**Cuadrar saldo**) y proyección de patrimonio respetando la regla de no mezclar `actual` con `estimated`.
3. `src/domain/planning.ts`: expansión determinista de `RecurrenceRule` en un rango de fechas y cálculo de métricas de decisión (*Disponible real*, tasa de ahorro y meses de fondo de emergencia).

## Estrategia de pruebas

Las pruebas del núcleo son 100% deterministas (sin red, sin reloj real implícito ni estado mutable global) y combinan:

- **Ejemplos concretos del dominio:** operaciones en `COP` (`0` decimales) y `USD` (`2` decimales), monedas personalizadas (`0–4` decimales), transferencias internas, cuadres de saldo y compras a cuotas.
- **Propiedades invariantes:**
  - La suma de un reparto en cuotas coincide siempre de forma exacta con el monto original (`sum(cuotas) === total`).
  - Una transferencia interna nunca altera la suma neta de ingresos ni de gastos, ni el patrimonio consolidado en la misma moneda.
  - Cualquier conversión de moneda o cálculo basado en promedios/proyecciones degrada explícitamente el resultado a `estimated`.
  - Ninguna operación produce valores `NaN`, infinitos ni decimales en `minorUnits`.
- **Casos borde:** montos en cero, montos negativos permitidos solo donde corresponde, división entre una sola cuota, tasas faltantes o inválidas, ingresos en cero al calcular tasa de ahorro y gasto promedio en cero al calcular meses de fondo de emergencia.

## Cómo verificarlo

Ejecutar desde la raíz del repositorio:

```bash
npm run typecheck
npm test
npm run verify
```

Los tres comandos deben finalizar con código de salida `0`.
