# Incremento 004: Planificador de deudas, inversiones, patrimonio, accesibilidad y Capacitor Android

- **Estado:** En curso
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

*(Se completará al cerrar las Waves 0–3.)*

## Cómo probarlo

1. Ejecutar `npm run verify` (`typecheck`, `vitest run` y `vite build`).
2. Revisar en navegador móvil (`390×844`):
   - **Cuentas:** tarjeta de inversiones y alto rendimiento con cifras `~`, fila de cuenta ordenada sin salto incómodo de moneda, y edición/eliminación de cuentas.
   - **Presupuesto:** edición/eliminación de metas, creación de deudas y comparativa **Avalancha** vs. **Bola de nieve** variando el aporte extra mensual.
   - **Gráficos:** evolución histórica de patrimonio neto en modo claro y oscuro.
   - **Modales:** comprobar navegación con `Tab`/`Shift+Tab`, cierre con `Escape` y restauración de foco.
3. En GitHub Actions, ejecutar manualmente el workflow **Android Build (Capacitor)** (`debug-apk` o `release-aab`).
