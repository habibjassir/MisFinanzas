# Incremento 006: Logos/fotos de cuentas y catálogo curado de íconos y emojis

- **Estado:** Hecho (pendiente de PR)
- **Rama:** `feature/006-logos-cuentas-iconos-categorias`
- **PR:** Pendiente
- **Fecha:** 2026-12-23

## Objetivo

Permitir subir fotos o logos propios (o elegir íconos rápidos predefinidos) para cada cuenta bancaria, tarjeta de crédito, efectivo, deuda o broker con compresión automática offline (`96×96` px WebP/JPEG), y ofrecer un catálogo ligero precargado de **80 íconos vectoriales** y **88 emojis nativos** organizados en 8 categorías para personalizar libremente las cajitas de gastos e ingresos.

## Alcance

### Incluido
- **Logos y fotos de cuentas (`Account.logo`):**
  - Subida de imagen `.png`, `.jpg` o `.webp` desde el dispositivo (máximo `5 MB`, rechazando `SVG` por seguridad).
  - Recorte circular automático con ajuste inteligente (`cover` centrado para fotos cuadradas o casi cuadradas con relación `<= 1.35`, y `contain` proporcional al `78%` interior para logos bancarios anchos o altos, sobre fondo blanco dentro del círculo para conservar legibilidad en modo oscuro) y compresión automática en navegador a **`96×96` px** WebP (con respaldo JPEG) buscando `<= 24 KB` para operar sin internet, entrar en respaldos `JSON` y sincronizar sin Storage adicional.
  - 10 íconos rápidos predefinidos (`preset:bank`, `preset:card`, `preset:cash`, `preset:wallet`, `preset:savings`, `preset:broker`, `preset:coins`, `preset:shield`, `preset:briefcase`, `preset:home`).
  - Componente `AccountLogo` integrado en `AccountsView` y vista previa en `AddAccountModal` con botón **Quitar**.
- **Catálogo curado de íconos y emojis (`CategoryDef.iconKey`):**
  - 8 grupos (`food`, `transport`, `home`, `shopping`, `health`, `fun`, `family`, `finance`), cada uno con **10 íconos vectoriales** (`lucide-react`, *tree-shaking* de apenas unos KB gzip) y **11 emojis nativos** (~80 íconos + ~88 emojis).
  - Separación de **Color pastel** (11 tonos Bubble) e **Ícono o emoji** (pestañas **Íconos** / **Emojis** + selector por grupo) en `CategoryModal`.
  - Soporte de `iconKey` en `CategoryIcon` propagado en todas las vistas y modales que renderizan categorías.
- **Sincronización y migración aditiva (`0002_account_logos_and_category_icons.sql`):**
  - Columnas opcionales `public.accounts.logo_url` (`<= 32768` chars) y `public.categories.icon_key` (`<= 40` chars), heredando las políticas RLS existentes.
  - Compatibilidad hacia atrás en `syncEngine.ts`: solo incluye `logo_url`/`icon_key` en el payload cuando están definidos, de modo que entornos sin aplicar la migración `0002` siguen sincronizando sin error.

### Excluido
- Almacenamiento externo de imágenes (Supabase Storage) — innecesario para logos comprimidos de `~4–10 KB`.
- Aceptar archivos `SVG` subidos (descartados para prevenir vectores XSS).
- Descarga de paquetes externos de íconos pesados en tiempo de ejecución.

## Implementación

### Módulos creados y actualizados
- **Contratos y migración aditiva:** `Account.logo?: string` (`src/domain/contracts.ts`), `CategoryDef.iconKey?: string` (`src/storage/types.ts`), `supabase/migrations/0002_account_logos_and_category_icons.sql` (`logo_url`, `icon_key` heredando RLS existente) y soporte compatible hacia atrás en `src/sync/syncEngine.ts`.
- **Compresión offline y validación (`src/ui/utils/imageCompress.ts`):** validación estricta `isSafeAccountLogo`/`isRasterAccountLogo` (rechaza `SVG`, URLs externas y payloads excesivos), cálculo puro `computeCircularFitDrawRect` (`cover` centrado para `aspect <= 1.35` y `contain` al `78%` para logos rectangulares) y recorte circular con fondo blanco interior + compresión `96×96` px WebP/JPEG (`<= 24 KB` objetivo, `<= 5 MB` entrada).
- **Catálogo ligero (`src/ui/data/iconCatalog.ts`):** 8 grupos (`food`, `transport`, `home`, `shopping`, `health`, `fun`, `family`, `finance`), **80 íconos vectoriales** (`lucide-react` estáticos con *tree-shaking*) y **88 emojis nativos** sin duplicados, más **10 íconos rápidos** de cuenta (`ACCOUNT_LOGO_PRESETS`).
- **Componentes visuales (`src/ui/components/`):**
  - `AccountLogo.tsx`: avatar circular para imagen raster comprimida, ícono rápido o ícono por tipo de cuenta.
  - `CategoryIcon.tsx`: soporte de `iconKey` (`emoji:*` y `lucide:*`) propagado a `HomeView`, `BudgetView`, `CalendarView`, `CalculatorModal` y `QuickEntryModal`.
  - `CategoryModal.tsx`: **Color pastel** (11 puntos) separado de **Ícono o emoji** (pestañas **Íconos** / **Emojis** + 8 píldoras de categoría).
  - `AddAccountModal.tsx` y `AccountsView.tsx`: subida/eliminación de logo, 10 íconos rápidos y avatares circulares en todas las filas de cuenta.
- **Traducciones bilingües:** 20 claves ES/EN con paridad exacta (`acc.logo*`, `catModal.colorLabel`, `catModal.iconLabel`, `catModal.tab*`, `iconGroup.*`).

### Verificación local
- `npm run verify` (`typecheck` + `test` + `build`): `exit 0` (**13 suites, 117 pruebas aprobadas**).
  - Nuevas pruebas: `mediaCatalog.test.ts` (6, incluyendo casos `cover`/`contain` de `computeCircularFitDrawRect`), round-trip de `logo`/`iconKey` en `syncEngine.test.ts` (+1) y flujos de emojis y logos de cuenta en `app.test.tsx` (+2).
- **Impacto en peso del bundle:** `index-*.js` pasó de `235.66 kB` gzip a `247.16 kB` gzip (**`+11.50 kB` gzip** total incluyendo los 80 íconos, 88 emojis, 10 presets y el compresor circular de imágenes).
- Privacidad y reglas: `PRIVACY_CLEAN` (sin términos prohibidos en prosa ni docs; solo `cursor-pointer` de Tailwind y el ícono `Users` de `lucide-react`).
- Verificación móvil en navegador (`390×844`):
  - **Inicio → `+ Agregar`:** modal con **Color pastel** (11) y **Ícono o emoji** (**Íconos** / **Emojis** + 8 grupos); creada cajita **`Mascotas`** con **`🐶`** (`$0`).
  - **Cuentas:** avatares circulares en las 6 cuentas, `Cuenta nómina` y `COP` alineados en la misma línea, modal **Editar cuenta** con **Subir imagen** y 10 íconos rápidos, avatar cambiado a **`shield`** y guardado; `0` errores de consola y sin desbordamiento horizontal.

## Cómo probarlo

1. Ejecutar `npm run verify` (`typecheck`, `vitest run` y `vite build`).
2. Revisar en móvil (`390×844`):
   - **Inicio → `+ Agregar`:** probar las 2 pestañas (**Íconos** / **Emojis**), cambiar entre los 8 grupos, elegir color pastel y emoji, guardar y verificar la nueva cajita.
   - **Cuentas → `Editar`:** verificar subida de imagen, elección de ícono rápido predefinido y botón **Quitar**, comprobando el avatar circular en la fila de cuenta sin desbordar en `390px`.
3. En Supabase → **SQL Editor**, ejecutar `supabase/migrations/0002_account_logos_and_category_icons.sql` para sincronizar logos e íconos personalizados entre dispositivos.
