# Incremento 002: Interfaz Bubble, persistencia offline en IndexedDB y PWA

- **Estado:** Hecho (pendiente de PR)
- **Rama:** `feature/002-ui-bubble-offline-pwa`
- **PR:** Pendiente
- **Fecha:** 2026-12-18

## Objetivo

Construir la interfaz gráfica completa de **MisFinanzas** sobre el núcleo determinista del Incremento 001, con lenguaje visual Bubble en 4 temas, persistencia local offline-first mediante IndexedDB (Dexie), capacidades de aplicación web progresiva (PWA) instalable, internacionalización ES/EN con paridad de claves y flujo de verificación continua en GitHub Actions.

## Alcance

### Incluido
- Configuración de compilación y desarrollo con Vite, React, TypeScript estricto, Tailwind CSS v4 y `vite-plugin-pwa`.
- Manifiesto PWA, Service Worker con actualización automática e ícono geométrico en `public/icon.svg`.
- Metadatos de viewport (`viewport-fit=cover`) y soporte para instalación en pantalla de inicio en `index.html`.
- Pipeline CI en `.github/workflows/ci.yml` ejecutado en `pull_request` y `push` hacia `main` (sin re-ejecutar en merges a `develop`).
- Sistema de tokens visuales Bubble con 4 temas (`Papel Cálido` Claro/Oscuro y `Luminoso` Claro/Oscuro), tipografía legible y áreas táctiles mínimas de 44 px.
- Persistencia local en IndexedDB con Dexie para cuentas, movimientos, recurrencias, presupuestos, metas, monedas y preferencias.
- 5 vistas principales de navegación adaptativa (móvil y escritorio), captura rápida con parser ES/EN, calculadora integrada y tour guiado inicial.
- Internacionalización bilingüe ES/EN con pruebas automáticas de paridad de claves.
- Distinción visual obligatoria entre cifras reales registradas (`actual`) y estimadas (`estimated`).

### Excluido
- Autenticación remota, esquema Postgres con RLS y sincronización con Supabase (Incremento 003).
- Importador de extractos (`CSV`/`Excel`/`PDF`) y exportación de respaldos completos (Incremento 003).
- Planificador visual avanzado de deudas y empaquetado nativo Android con Capacitor (Incremento 004).

## Diseño visual y arquitectura offline-first

### Interfaz Bubble y accesibilidad
- Fondo cálido base `#F7F3EA`, acento ocre `#DFB04A` y tinta principal `#1F1A14` con contraste verificado en los 4 temas.
- El color nunca actúa como única señal de estado: se acompaña de íconos Lucide y etiquetas textuales.
- Cifras calculadas, convertidas o proyectadas (`basis: 'estimated'`) llevan un indicador explícito que impide mezclarlas con registros confirmados (`basis: 'actual'`).
- Operación completa mediante teclado, foco visible y objetivos táctiles de al menos 44 px.

### Persistencia IndexedDB y PWA
- **Capa de datos local:** Dexie gestiona una base local versionada en IndexedDB con transacciones atómicas para cuentas, movimientos, reglas recurrentes y ajustes.
- **Carga offline-first:** la interfaz hidrata el estado desde IndexedDB sin requerir conexión ni servidor remoto; los cálculos derivan siempre del núcleo puro en `src/domain/`.
- **Service Worker (`vite-plugin-pwa`):** estrategia `autoUpdate` con precaché de activos estáticos (`js`, `css`, `html`, `svg`, `png`, `ico`, `woff2`) y modo `standalone`.
- **Instalación móvil:** etiquetas `apple-mobile-web-app-*` y `icon.svg` con `purpose: 'any maskable'`.

## Plan de pruebas

- **Verificación de tipos:** `npm run typecheck` (`tsc --noEmit`) con todas las banderas estrictas activas.
- **Pruebas unitarias y de propiedades:** `npm test` (`vitest run`) abarcando `src/**/*.test.{ts,tsx}` (núcleo financiero, paridad de traducciones, repositorio local y componentes críticos).
- **Compilación de producción:** `npm run build` (`vite build`) generando bundle y artefactos PWA válidos.
- **Revisión manual en navegador:** verificación visual en viewport estrecho y escritorio, alternancia entre los 4 temas, operación por teclado, captura offline y comportamiento tras recarga sin red.

## Módulos creados

- **Estilos y tokens Bubble:** `src/styles/tokens.css`, `src/styles/app.css`.
- **Internacionalización (`ES`/`EN`):** `src/i18n/types.ts`, `src/i18n/es.ts`, `src/i18n/en.ts`, `src/i18n/index.ts`, `src/i18n/__tests__/parity.test.ts`.
- **Persistencia local offline-first (Dexie):** `src/storage/types.ts`, `src/storage/db.ts`, `src/storage/seed.ts`, `src/storage/repository.ts`, `src/storage/__tests__/repository.test.ts`.
- **Componentes reutilizables y modales:** `src/ui/components/CategoryIcon.tsx`, `src/ui/components/EstimatedValue.tsx`, `src/ui/components/CalculatorModal.tsx`, `src/ui/components/QuickEntryModal.tsx`, `src/ui/components/ReconcileModal.tsx`, `src/ui/components/AddCurrencyModal.tsx`, `src/ui/components/OnboardingTour.tsx`.
- **Vistas:** `src/ui/views/HomeView.tsx`, `src/ui/views/CalendarView.tsx`, `src/ui/views/AccountsView.tsx`, `src/ui/views/BudgetView.tsx`, `src/ui/views/ChartsView.tsx`, `src/ui/views/SettingsView.tsx`.
- **Shell, aplicación e integración:** `src/ui/AppShell.tsx`, `src/App.tsx`, `src/main.tsx`, `src/ui/__tests__/app.test.tsx`.

## Evidencia de verificación

Ejecución de `npm run verify` (`typecheck` + `test` + `build`), código de salida `0`:

- **TypeScript (`tsc --noEmit`):** sin errores.
- **Pruebas (`vitest run`):** 7 archivos aprobados (7), 53 pruebas aprobadas (53):
  - `src/domain/__tests__/domain.edge-cases.test.ts` (4)
  - `src/domain/__tests__/ledger.laws.test.ts` (7)
  - `src/domain/__tests__/planning.laws.test.ts` (6)
  - `src/domain/__tests__/money.laws.test.ts` (12)
  - `src/i18n/__tests__/parity.test.ts` (6)
  - `src/storage/__tests__/repository.test.ts` (8)
  - `src/ui/__tests__/app.test.tsx` (10)
- **Compilación y artefactos PWA (`vite build`):**
  - `dist/index.html` (0.91 kB)
  - `dist/assets/index-YZkJUeUD.css` (31.09 kB)
  - `dist/assets/index-XU6LQa-E.js` (489.51 kB)
  - `dist/manifest.webmanifest` (0.31 kB)
  - `dist/registerSW.js` (0.13 kB)
  - `dist/sw.js` y `dist/workbox-9c191d2f.js` (precaché de 7 entradas, 509.87 KiB).

## Notas y seguimientos

- **Remediaciones y pulidos aplicados:** validación de desajuste de moneda en movimientos, tokens de contraste WCAG AA (`--app-hero-ink` y tonos semánticos oscurecidos en modo claro), consistencia en conversiones FX, deduplicación de recurrencias en *Disponible real*, alineación de claves `cat.*` directamente en `src/storage/seed.ts`, limpieza de `initPromise` ante errores transitorios de apertura en `src/storage/repository.ts`, eliminación del botón `+ Registro rápido` duplicado en Inicio, subrayado punteado fino en `.est-trigger`, compactación móvil del modal Calculadora (`Limpiar` y `Guardar movimiento` visibles encima del fold en `390×844`), ocultamiento del botón flotante fuera de Inicio/Calendario y `overflow-x-clip` en `<main>`.
- Verificación en navegador completada en escritorio y móvil (`390×844`) con `0` errores de consola, persistencia confirmada tras recargar desde IndexedDB, tour de 4 pasos, 4 temas y cambio ES/EN. Queda pendiente la trampa/restauración de foco en modales y pruebas directas de Dexie (`fake-indexeddb`) para incrementos futuros.
