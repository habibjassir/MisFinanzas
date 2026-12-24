# Roadmap

Este documento ordena la evolución de **MisFinanzas** en incrementos pequeños, verificables y documentados.

## Plan de incrementos

### Incremento 001 — Docs fundacionales, base del repositorio y núcleo financiero
- **Estado:** `Hecho`
- **Alcance:** Documentación fundacional, 4 ADR iniciales, configuración de TypeScript y pruebas, y núcleo financiero determinista (`src/domain/contracts.ts`, `money.ts`, `ledger.ts`, `planning.ts`, `index.ts`) con 25 pruebas en verde basadas en propiedades y casos borde.
- **Requerimientos abordados:** `RF-001`..`RF-010`, `RF-012`..`RF-014` (núcleo determinista), `RNF-004`, `RNF-006`.
- **Seguimientos menores para próximos incrementos:** redondeo decimal de `1.005` en `toMinorUnits`, utilidades compartidas de fechas ISO entre `ledger.ts` y `planning.ts`, resguardo ante `debt.id` duplicados en `computeDebtPayoffPlan` y soporte para notación abreviada `,50` en `parseQuickEntry`.

### Incremento 002 — Interfaz Bubble, 5 vistas y persistencia offline-first
- **Estado:** `Hecho`
- **Alcance:**
  - Sistema visual Bubble con acabados **Papel Cálido** (por defecto) y **Luminoso**, en Claro y Oscuro.
  - Internacionalización bilingüe `ES`/`EN` con prueba de paridad exacta de claves.
  - 5 vistas: Inicio (tarjetas pastel + calculadora modal + captura en una línea), Calendario mensual, Cuentas e inversiones (con botón **Cuadrar saldo**), Presupuesto (anillo y metas) y Gráficos, más Ajustes.
  - Tour guiado inicial con datos de ejemplo borrables en 1 clic.
  - Persistencia offline-first en IndexedDB (Dexie) y Service Worker PWA instalable en Android, iOS (Safari) y escritorio.
- **Requerimientos abordados:** `RF-001`..`RF-010`, `RF-012`, `RF-013`, `RF-015`..`RF-017`, `RF-021`, `RF-022`, `RNF-001`..`RNF-003`.
- **Seguimientos menores para próximos incrementos:** alinear claves `categories.*` de `src/storage/seed.ts` hacia `cat.*` (actualmente normalizadas al mostrar en `src/App.tsx`), formularios de alta de compras a cuotas y reglas recurrentes, y gráfico histórico de patrimonio neto.

### Incremento 003 — Sincronización híbrida opcional con Supabase, importación y exportación
- **Estado:** `Hecho`
- **Alcance:**
  - Autenticación opcional y esquema Postgres con políticas RLS por `owner_id` (`supabase/migrations/0001_initial_schema.sql`, validado en vivo con `anon` bloqueado en las 9 tablas y prueba entre 2 cuentas).
  - Cola de sincronización offline y resolución determinista de conflictos LWW con lápidas (`src/sync/`).
  - Importador de extractos `CSV`, `Excel` (`read-excel-file`) y `PDF` (`pdfjs-dist`) con carga perezosa, vista previa, detección de duplicados y auto-categorización ES/EN (`src/importExport/`).
  - Exportación e importación de respaldo abierto en `JSON` y `CSV` con confirmación previa.
  - Modales base para agregar cuentas, registrar transferencias internas (incluyendo multi-moneda) y crear metas de ahorro.
- **Requerimientos abordados:** `RF-004`, `RF-007`, `RF-011`, `RF-012`, `RF-018`..`RF-020`.
- **Seguimientos menores para próximos incrementos:** ambigüedad de coma simple (`"48,500"`) cuando `decimals === 0`, verificación remota RLS con dos cuentas independientes en Supabase, edición/eliminación de cuentas y metas en interfaz y editor visual de reglas de auto-categorización.

### Incremento 004 — Planificador de deudas, inversiones avanzadas y Capacitor Android
- **Estado:** `Hecho`
- **Alcance:**
  - Comparador de pago de deudas (**avalancha** vs. **bola de nieve**) con gestión completa de deudas y proyecciones marcadas como `~Estimado`.
  - Métricas avanzadas para cuentas de alto rendimiento e inversiones/brokers (`src/domain/analytics.ts`).
  - Gráfico SVG de evolución histórica de patrimonio neto (ventana de 6 meses).
  - Edición y eliminación con confirmación en dos pasos de cuentas, metas y deudas, más trampa/restauración de foco accesible en todos los modales.
  - Integración de Capacitor y workflow manual bajo demanda en GitHub Actions (`.github/workflows/android-build.yml`, `ubuntu-latest`) para generar `.apk`/`.aab`.
- **Requerimientos abordados:** `RF-004`, `RF-012`, `RF-014`, `RF-016`, `RF-023`, `RNF-002`, `RNF-005`.

### Incremento 005 — Cajitas de categorías personalizables y variables Supabase en Android
- **Estado:** `Hecho`
- **Alcance:**
  - Botón discreto `Editar` / `Listo` en **Inicio** y cajita punteada `+ Agregar` en **Gastos** e **Ingresos**.
  - Modal `CategoryModal` para crear, editar (nombre, tipo, 11 colores/íconos pastel y presupuesto mensual opcional) y eliminar cajitas con confirmación en dos pasos conservando el historial de movimientos.
  - Método `deleteCategory` en `FinanceRepository` (IndexedDB y memoria) con cola `syncOutbox`.
  - Soporte opcional de `vars.VITE_SUPABASE_URL` y `vars.VITE_SUPABASE_PUBLISHABLE_KEY` en `.github/workflows/android-build.yml` (manteniendo pruebas unitarias aisladas sin variables de nube).
- **Requerimientos abordados:** `RF-005`, `RF-012`, `RF-018`, `RNF-005`.

### Incremento 006 — Logos/fotos de cuentas y catálogo curado de íconos y emojis
- **Estado:** `Hecho`
- **Alcance:**
  - Subida de imagen/foto para cuentas bancarias, tarjetas y brokers con recorte circular automático con ajuste inteligente (`cover`/`contain`) y compresión automática `96×96` px WebP/JPEG offline (rechazando `SVG`), más 10 íconos rápidos predefinidos y componente `AccountLogo`.
  - Catálogo ligero precargado con **80 íconos vectoriales** (`lucide-react`, *tree-shaking*) y **88 emojis nativos** organizados en 8 categorías, con pestañas separadas de color pastel e ícono/emoji en `CategoryModal`.
  - Migración aditiva `supabase/migrations/0002_account_logos_and_category_icons.sql` (`logo_url`, `icon_key`) y soporte compatible hacia atrás en `syncEngine.ts`.
- **Requerimientos abordados:** `RF-004`, `RF-005`, `RF-018`, `RF-021`.
- **Seguimientos para próximos incrementos (Incremento 008):** formularios de reglas recurrentes y compras a cuotas, editor visual de reglas de auto-categorización de extractos y prefijo `~` en `Cambio 6 meses` de `ChartsView`.

### Incremento 007 — Despliegue PWA en Cloudflare Workers y preparación para Google Play
- **Estado:** `En curso`
- **Alcance:**
  - Configuración de despliegue web con **Cloudflare Workers Static Assets** (`cloudflare.config.ts` con `cf` y `@cloudflare/vite-plugin`, enrutamiento SPA y observabilidad).
  - Íconos PNG reales para iOS (`apple-touch-icon.png` `180×180`), PWA (`192`, `512`, `maskable`), recursos nativos adaptativos y *splash* de Android (`assets/android/res/`), e imágenes de ficha para Google Play (`assets/play-store/`).
  - Política de privacidad pública bilingüe (`public/privacy.html`) y eliminación de cuenta en la nube desde **Ajustes** con confirmación en dos pasos (`supabase/migrations/0003_delete_account_rpc.sql`).
  - Actualización de `.github/workflows/android-build.yml` (`setup-java@v5`, `versionCode`/`versionName`, recursos nativos de marca y validación estricta de firma en `release-aab`) y guía `docs/lanzamiento-android.md`.
- **Requerimientos abordados:** `RF-018`, `RF-019`, `RNF-001`, `RNF-005`, `RNF-006`.

### Incremento 008 — Cabeceras de seguridad HTTP y Cloudflare Turnstile
- **Estado:** `En curso`
- **Alcance:**
  - Archivo `public/_headers` con `CSP`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` y `Permissions-Policy`.
  - Componente opcional `TurnstileWidget` sin dependencias npm adicionales y envío de `captchaToken` en Supabase Auth (`signInWithPassword` / `signUp`) con reinicio automático por token de un solo uso.
  - Propagación opcional de `VITE_TURNSTILE_SITE_KEY` en `.env.example` y `.github/workflows/android-build.yml`.
- **Requerimientos abordados:** `RF-018`, `RNF-006`.

## Fuera de alcance actual

| Elemento | Motivo de exclusión |
| --- | --- |
| Conexión bancaria automática (open banking) | Implica costos de agregadores, mantenimiento por país y riesgos de seguridad incompatibles con una herramienta familiar sin fines comerciales. |
| Espacios o cuentas compartidas entre familiares | Se prioriza la privacidad absoluta: cada persona mantiene un espacio 100% independiente protegido por RLS. |
| App nativa iOS en App Store | Exige cuota anual del programa de desarrolladores de Apple; la PWA instalada desde Safari cubre iOS a costo `$0` y con soporte offline completo. |
| Asesoría financiera o fiscal automatizada | Fuera del propósito de organización y visibilidad personal de **MisFinanzas**. |
| Facturación, planes de pago o monetización | Proyecto estrictamente personal y familiar sin plan comercial. |
