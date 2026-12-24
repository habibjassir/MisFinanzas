# Incremento 005: Cajitas de categorías personalizables y variables opcionales de Supabase en Android

- **Estado:** Hecho (pendiente de PR)
- **Rama:** `feature/005-categorias-personalizables-android-env`
- **PR:** Pendiente
- **Fecha:** 2026-12-23

## Objetivo

Permitir crear, editar (nombre, tipo, color/ícono y presupuesto mensual opcional) y eliminar las cajitas de gastos e ingresos directamente desde **Inicio** (conservando intacto el historial de movimientos y manteniendo sincronización offline-first/RLS compatible con el esquema existente), y habilitar variables opcionales `VITE_SUPABASE_*` en la compilación Android de GitHub Actions.

## Alcance

### Incluido
- **Persistencia local (`src/storage/`):** método `deleteCategory(id)` en `FinanceRepository` (IndexedDB y memoria) con cola `syncOutbox` (`op: 'delete'`).
- **Modo `Editar` y cajita `+ Agregar` en Inicio (`HomeView`):**
  - Botón discreto `Editar` / `Listo` en la cabecera de gastos del mes que activa indicadores visuales de edición y abre `CategoryModal` al tocar cualquier cajita.
  - Cajita punteada `+ Agregar` al final de **Gastos** y de **Ingresos**.
- **Modal `CategoryModal` (`src/ui/components/`):**
  - Creación y edición de nombre, tipo (`gasto`/`ingreso`), selector visual de los 11 colores/íconos pastel (`CategoryIcon`) y presupuesto mensual opcional para gastos.
  - Confirmación de eliminación en dos pasos dentro del modal (conservando los movimientos previos en Calendario y Gráficos).
  - Accesible por teclado (`useFocusTrap`, cierre con `Escape`, objetivos táctiles `44px`, sin `autoFocus`).
  - Al editar una categoría base sin cambiar su etiqueta traducida, se conserva `nameKey` para mantener la traducción automática al cambiar entre ES y EN; si se renombra, se guarda `customName`.
- **Consistencia de etiquetas (`ChartsView`):** `resolveCategoryLabel` prioriza `customName` sobre `nameKey` igual que `HomeView` y `BudgetView`.
- **Variables opcionales en `.github/workflows/android-build.yml`:** separa `typecheck + test` (sin variables de nube) del paso `npm run build` (que lee `vars.VITE_SUPABASE_URL` y `vars.VITE_SUPABASE_PUBLISHABLE_KEY` si están definidas en el repositorio de GitHub).

### Excluido
- Nuevas tablas o migraciones SQL en Supabase (la tabla `public.categories` ya soporta `custom_name`, `kind`, `color_key`, `budget_minor` y `deleted_at`).
- Reordenamiento manual por arrastrar y soltar de cajitas.
- Formularios de reglas recurrentes y compras a cuotas (siguen planificados para un incremento posterior).

## Diseño

- En modo diario normal, **Inicio** mantiene la misma limpieza visual Bubble; solo suma el botón discreto `Editar` junto a `Gastos del mes` y las cajitas punteadas `+ Agregar`.
- Al eliminar una categoría, los movimientos históricos conservan su `categoryId` y siguen apareciendo correctamente en Calendario y Gráficos (mostrando etiqueta de respaldo cuando la categoría ya no existe).
- En `.github/workflows/android-build.yml`, si las variables `vars.VITE_SUPABASE_URL` y `vars.VITE_SUPABASE_PUBLISHABLE_KEY` no están configuradas en GitHub, el `.apk`/`.aab` sigue operando en modo 100% local sin errores.

## Implementación

### Módulos creados y actualizados
- **Persistencia local (`src/storage/`):** `deleteCategory(id)` añadido a `FinanceRepository` (IndexedDB y memoria) con cola `syncOutbox` (`op: 'delete'`), más pruebas en `repository.test.ts` y `dexie.test.ts`.
- **Traducciones bilingües (`src/i18n/`):** 19 claves nuevas con paridad exacta ES/EN (`home.editCategories`, `home.doneEditing`, `home.addCategoryTile`, `catModal.*`).
- **Modal `CategoryModal` (`src/ui/components/CategoryModal.tsx`):** creación y edición de nombre, tipo (`gasto`/`ingreso`), selector visual de los 11 colores/íconos pastel (`CategoryIcon`), presupuesto mensual opcional para gastos y eliminación con confirmación en dos pasos (`useFocusTrap`, `Escape`, sin `autoFocus`, objetivos táctiles de `44px`). Conserva `nameKey` cuando una categoría base mantiene su etiqueta traducida sin cambios.
- **Vistas y raíz (`src/ui/views/`, `src/App.tsx`):**
  - `HomeView.tsx`: botón discreto **Editar** / **Listo** en la cabecera de gastos, indicadores de lápiz y borde punteado en modo edición, y cajita punteada **+ Agregar** al final de Gastos e Ingresos.
  - `ChartsView.tsx`: `resolveCategoryLabel` prioriza `customName` sobre `nameKey`.
  - `src/App.tsx`: cableado de `CategoryModal`, `handleSaveCategory` y `handleDeleteCategory`.
- **Android CI (`.github/workflows/android-build.yml`):** paso `typecheck + test` separado de `npm run build`, que ahora acepta `vars.VITE_SUPABASE_URL` y `vars.VITE_SUPABASE_PUBLISHABLE_KEY` opcionales del repositorio.

### Verificación local
- `npm run verify` (`typecheck` + `test` + `build`): `exit 0` (**12 suites, 108 pruebas aprobadas**).
  - Suites: `money.laws` (12), `ledger.laws` (7), `planning.laws` (6), `domain.edge-cases` (4), `analytics.laws` (8), `parity` (6), `repository` (10), `dexie` (9), `conflict.laws` (8), `syncEngine` (7), `codec.laws` (9) y `app` (22).
- Build PWA generado en `dist/` (`dist/sw.js`, precache de 9 entradas, `index-CRt_eUtp.js` `871.91 kB`, `pdf-DnloWjiT.js` `451.89 kB`, `browser-BANqPgpY.js` `67.56 kB`).
- Escaneos de privacidad y términos prohibidos: `PRIVACY_CLEAN`, `META_CLEAN`.
- Verificación móvil en navegador (`390×844`): creación de `Mascotas` (`$0`) con estilo `Salud`, activación de **Editar → Listo** (lápiz y borde punteado), eliminación con confirmación en dos pasos conservando historial, `0` errores de consola y `0` desbordamiento horizontal (`overflowingCount = 0`).

## Cómo probarlo

1. Ejecutar `npm run verify` (`typecheck`, `vitest run` y `vite build`).
2. En móvil (`390×844`):
   - En **Inicio**, tocar **`+ Agregar`** en Gastos, crear una categoría nueva eligiendo color/ícono y verificar que aparece en la cuadrícula.
   - Tocar **`Editar`**, abrir la categoría recién creada, renombrarla o eliminarla con confirmación en dos pasos y volver a **`Listo`**.
   - Comprobar en **Calendario** y **Gráficos** que los movimientos previos se conservan sin errores.
3. En GitHub → *Settings → Secrets and variables → Actions → Variables*, definir opcionalmente `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` (clave `sb_publishable_...`) y lanzar `Android Build (Capacitor)` con `debug-apk`.
