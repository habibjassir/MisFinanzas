# Incremento 004: Planificador de deudas, inversiones, patrimonio, accesibilidad y Capacitor Android

- **Estado:** Hecho (pendiente de PR)
- **Rama:** `feature/004-deudas-inversiones-capacitor`
- **PR:** Pendiente
- **Fecha:** 2026-12-19

## Objetivo

Completar la experiencia visual y analítica de **MisFinanzas** con el comparador de pago de deudas (**avalancha** vs. **bola de nieve**), métricas estimadas de cuentas de alto rendimiento e inversiones, evolución histórica de patrimonio neto, edición/eliminación completa de cuentas, metas y deudas, trampa y restauración de foco accesible en todos los modales, y la configuración de **Capacitor Android** con compilación exclusiva bajo demanda en GitHub Actions.

## Alcance

### Incluido
- **Capacitor Android y CI bajo demanda:** dependencias `@capacitor/core`, `@capacitor/cli` y `@capacitor/android`, `capacitor.config.ts`, `android/` ignorado en Git y workflow manual `.github/workflows/android-build.yml` (`workflow_dispatch`, `ubuntu-latest`) para generar `.apk` de pruebas o `.aab` de publicación sin compilar binarios locales.
- **CRUD completo de deudas en persistencia local:** métodos `upsertDebt` y `deleteDebt` en `FinanceRepository` (IndexedDB y memoria) con cola `syncOutbox` y segundo ejemplo realista en datos de muestra.
- **Núcleo analítico determinista (`src/domain/analytics*.ts`):**
  - `computeInvestmentSummary`: aportes netos, ganancia/pérdida estimada, rentabilidad porcentual y rendimiento anual proyectado para cuentas `high_yield` e `investment`.
  - `computeNetWorthHistory`: serie histórica mensual de activos, pasivos y patrimonio neto preservando marcas `actual`/`estimated`.
  - `compareDebtPayoffStrategies`: comparación **avalancha** vs. **bola de nieve**, ahorro de intereses/meses estimado y validación estricta ante monedas mixtas o IDs duplicados.
- **Interfaz Bubble móvil y accesibilidad:**
  - Hook reutilizable `useFocusTrap` conectado a todos los modales para mantener navegación por teclado y restaurar el foco al cerrar.
  - Edición y eliminación (con confirmación en dos pasos) de cuentas, metas y deudas.
  - Tarjeta **Inversiones y alto rendimiento** en `AccountsView` y ajuste de fila móvil (`390px`) para mantener la etiqueta de moneda alineada junto al nombre.
  - Sección **Planificador de deudas** (`DebtPlannerSection` + `AddDebtModal`) en `BudgetView` con selector de moneda, aporte extra mensual y comparativa **Avalancha** vs. **Bola de nieve** marcada como `~Estimado`.
  - Gráfico SVG **Evolución de patrimonio neto** en `ChartsView` (ventana de 6 meses).

### Excluido
- Formularios de creación/edición de reglas recurrentes y compras a cuotas (quedan registrados para el Incremento 005).
- Editor visual de reglas de auto-categorización de extractos (Incremento 005).
- Publicación automatizada en Google Play Console o compilaciones locales de binarios nativos.

## Diseño

- Todas las métricas calculadas o proyectadas (rentabilidad estimada, rendimiento anual proyectado, ahorro de intereses y meses restantes de deuda, patrimonio convertido entre monedas) usan `<EstimatedValue>` (`~`, subrayado punteado fino y explicación accesible en hover, foco y toque).
- Los módulos `src/domain/analyticsContracts.ts` y `src/domain/analytics.ts` permanecen puros y sin dependencias de navegador ni red, verificados mediante pruebas basadas en propiedades y casos borde.
- La carpeta nativa `android/` se genera únicamente dentro de GitHub Actions (`npx cap add android && npx cap sync android`).

## Implementación

### Módulos creados y actualizados
- **Capacitor Android y CI bajo demanda:** `capacitor.config.ts`, `.github/workflows/android-build.yml` (`workflow_dispatch`, `ubuntu-latest`, `debug-apk` y `release-aab` con firma opcional por secretos), `android/` en `.gitignore` y `"capacitor.config.ts"` en `tsconfig.json`.
- **Persistencia local (`src/storage/`):** `upsertDebt` y `deleteDebt` en `FinanceRepository` (IndexedDB y memoria) con cola `syncOutbox`, más una segunda deuda realista (`Tarjeta cuotas`) en `seed.ts`.
- **Núcleo analítico determinista (`src/domain/`):** `analyticsContracts.ts`, `analytics.ts` y `analytics.laws.test.ts` (reexportados desde `src/domain/index.ts`), verificados como `SEALED` mediante pruebas basadas en propiedades.
  - *Nota de verificación sobre las leyes:* tras la auditoría formal, `LAW-03` incorporó cobertura explícita de self-transfers (con y sin `destinationAmount`) y `LAW-08` incorporó una holgura acotada por el redondeo entero mensual (`Math.round`) de `computeDebtPayoffPlan` al detectar un contraejemplo real de `1` unidad mínima en `fast-check`.
- **Accesibilidad (`src/ui/hooks/`):** `useFocusTrap.ts` conectado a los 10 modales de la aplicación (retirando `autoFocus` en entradas de formulario para preservar el elemento disparador y restaurar el foco al cerrar con `Escape`).
- **Interfaz Bubble y traducciones (`src/ui/`, `src/i18n/`):**
  - `AddAccountModal.tsx` y `AddGoalModal.tsx`: modo de edición, confirmación de eliminación en dos pasos y campo opcional de tasa anual (`annualRateBps`) para cuentas de rendimiento, inversión y deuda.
  - `AddDebtModal.tsx` y `DebtPlannerSection.tsx`: gestión de deudas y comparativa **Avalancha** vs. **Bola de nieve** con selector de moneda, aporte extra mensual y marcas `~` en todas las proyecciones.
  - `AccountsView.tsx`: tarjeta **Inversiones y alto rendimiento** y fila móvil optimizada (`390px`) que mantiene la etiqueta de moneda en línea junto al nombre.
  - `BudgetView.tsx`: botón **Editar** en metas y sección **Planificador de deudas**.
  - `ChartsView.tsx`: gráfico SVG **Evolución de patrimonio neto** (6 meses) con cambio acumulado y soporte `~` cuando hay conversión de divisas.
  - `src/App.tsx`: cableado de edición/eliminación de cuentas, metas y deudas.

### Verificación local
- `npm run verify` (`typecheck` + `test` + `build`): `exit 0` (**12 suites, 104 pruebas aprobadas**).
  - Suites: `money.laws` (12), `ledger.laws` (7), `planning.laws` (6), `domain.edge-cases` (4), `analytics.laws` (8), `parity` (6), `repository` (9), `dexie` (8), `conflict.laws` (8), `syncEngine` (7), `codec.laws` (9) y `app` (20).
- Build PWA generado en `dist/` (`dist/sw.js`, precache de 9 entradas, `index-BsjZGBkF.js` `859.10 kB`, `pdf-DnloWjiT.js` `451.89 kB` y `browser-BANqPgpY.js` `67.56 kB`).
- Verificación móvil en navegador (`390×844`):
  - **Cuentas:** tarjeta **Inversiones y alto rendimiento** (`~$34.255.000`, `Aportes netos: ~$34.255.000`, `Ganancia / pérdida: ~$0 (+0.0%)`, `Rendimiento anual: ~$2.364.000`), `Cuenta nómina` y badge `COP` alineados en la misma línea, y modal **Editar cuenta** con botón **Eliminar**.
  - **Presupuesto:** metas con botón **Editar**, **Planificador de deudas** pasando de `~29 meses` / `~$3.670.446` a `~19 meses` / `~$2.368.467` al ingresar `300000` en aporte extra mensual, y modal **Nueva deuda**.
  - **Gráficos:** **Evolución de patrimonio neto** (`jul`–`dic`, `Actual: ~$29.149.100`, `Cambio 6 meses: +$6.594.100`) legible en modo claro y oscuro.
  - `0` errores de consola y sin desbordamiento horizontal.

## Cómo probarlo

1. Ejecutar `npm run verify` (`typecheck`, `vitest run` y `vite build`).
2. Revisar en navegador móvil (`390×844`):
   - **Cuentas:** tarjeta de inversiones y alto rendimiento con cifras `~`, fila de cuenta ordenada sin salto incómodo de moneda, y edición/eliminación de cuentas.
   - **Presupuesto:** edición/eliminación de metas, creación de deudas y comparativa **Avalancha** vs. **Bola de nieve** variando el aporte extra mensual.
   - **Gráficos:** evolución histórica de patrimonio neto en modo claro y oscuro.
   - **Modales:** comprobar navegación con `Tab`/`Shift+Tab`, cierre con `Escape` y restauración de foco.
3. En GitHub Actions, ejecutar manualmente el workflow **Android Build (Capacitor)** (`debug-apk` o `release-aab`).
