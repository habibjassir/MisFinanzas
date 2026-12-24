# Changelog

Todos los cambios notables de **MisFinanzas** se documentan en este archivo siguiendo el formato [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).

## Sin publicar

### Agregado

- Cabeceras de seguridad HTTP (`public/_headers`) con `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` y `Permissions-Policy` restrictiva.
- Integración opcional de **Cloudflare Turnstile** sin dependencias adicionales (`VITE_TURNSTILE_SITE_KEY`) en el inicio de acceso y registro con Supabase Auth, con reinicio automático de tokens de un solo uso.
- Preparación de despliegue web en **Cloudflare Workers Static Assets** (`cloudflare.config.ts`, `cf` y `@cloudflare/vite-plugin`) con enrutamiento SPA y observabilidad habilitada.
- Íconos y pantallas de inicio reales de la marca para iOS (`apple-touch-icon.png` `180×180`), PWA (`192×192`, `512×512` y `maskable`), Android (ícono adaptativo y *splash* vertical/horizontal) y ficha de Google Play (`icon-512.png` y `feature-graphic-1024x500.png`).
- Política de privacidad pública bilingüe (`ES`/`EN`) en `/privacy.html` enlazada desde **Ajustes**, con sección explícita de eliminación de cuenta y datos.
- Acción **Eliminar cuenta en la nube** con confirmación en dos pasos en **Ajustes**, respaldada por la migración aditiva `supabase/migrations/0003_delete_account_rpc.sql` (conservando los datos locales del dispositivo).
- Flujo Android (`android-build.yml`) actualizado a `setup-java@v5`, inyección automática de `versionCode`/`versionName`, aplicación de recursos nativos de marca, validación obligatoria de secretos para `release-aab` y guía de lanzamiento (`docs/lanzamiento-android.md`).

## [0.1.0] - 2026-12-23

### Agregado

- Documentación fundacional del proyecto: visión, arquitectura, hoja de ruta y decisiones técnicas clave.
- Configuración inicial del repositorio con TypeScript estricto, Vitest y fast-check para pruebas unitarias y basadas en propiedades.
- Guía inicial en `README.md` y reglas de exclusión en `.gitignore`.
- Núcleo financiero determinista (`src/domain/`):
  - Soporte multi-moneda con `COP`, `USD`, `EUR`, `MXN` y monedas personalizadas, aritmética exacta en unidades mínimas enteras y reparto de cuotas sin pérdida de centavos.
  - Calculadora aritmética segura y lectura de captura rápida en español e inglés.
  - Cálculo de saldos por cuenta, transferencias internas sin doble conteo, ajuste para cuadre de saldo, estados de cuenta de tarjetas (fecha de corte, pago sin intereses y cupo disponible) y patrimonio consolidado marcando valores estimados.
  - Generación de movimientos recurrentes, *Disponible real*, tasa de ahorro, meses de fondo de emergencia, proyección de metas de ahorro y simulación de pago de deudas (**avalancha** y **bola de nieve**).
- Interfaz Bubble offline-first y PWA instalable:
  - 5 vistas principales (Inicio, Calendario, Cuentas, Presupuesto y Gráficos) más Ajustes, con navegación adaptable en escritorio y móvil.
  - Dos acabados visuales (**Papel cálido** y **Luminoso**), cada uno en modo claro y oscuro, con idioma bilingüe español/inglés (`ES`/`EN`).
  - Registro por tarjetas de categoría con calculadora integrada y captura rápida en una sola línea con vista previa antes de confirmar.
  - Soporte para `COP`, `USD`, `EUR`, `MXN` y monedas personalizadas, conciliación de saldos y distinción visual de cifras estimadas (`~`).
  - Tour guiado inicial con datos de ejemplo borrables en un solo clic.
  - Persistencia local en IndexedDB y funcionamiento sin conexión mediante Service Worker y manifiesto PWA.
- Respaldo, importación de extractos, sincronización opcional y formularios base:
  - Formularios para crear cuentas nuevas (incluyendo tarjetas de crédito y monedas disponibles), registrar transferencias internas entre cuentas (con soporte multi-moneda) y agregar metas de ahorro desde Presupuesto.
  - Importador de extractos bancarios en `CSV`, `Excel` (`.xlsx`) y `PDF` (o texto `CSV` pegado) con vista previa, detección de duplicados y sugerencia automática de categoría.
  - Exportación de respaldos completos en `JSON` y de movimientos en `CSV` (compatible con hojas de cálculo), además de restauración validada desde `JSON` con confirmación previa.
  - Panel opcional de sincronización en la nube con Supabase (modo 100% local cuando no está configurado) y esquema SQL con aislamiento por propietario mediante RLS.
- Planificador de deudas, inversiones, evolución de patrimonio y empaquetado Android:
  - Comparador de pago de deudas (**avalancha** vs. **bola de nieve**) en Presupuesto con aporte extra mensual, orden de salida, intereses ahorrados estimados y alta/edición/eliminación de deudas.
  - Tarjeta de **Inversiones y alto rendimiento** en Cuentas con aportes netos, ganancia/pérdida estimada, rentabilidad porcentual y proyección anual.
  - Gráfico de **Evolución de patrimonio neto** (6 meses) en Gráficos.
  - Edición y eliminación con confirmación en dos pasos de cuentas existentes (incluyendo tasa anual opcional) y metas de ahorro.
  - Trampa y restauración de foco por teclado en todos los modales.
  - Configuración de Capacitor para Android con compilación exclusivamente bajo demanda en GitHub Actions (`.apk` de prueba y `.aab` de publicación).
- Cajitas de categorías personalizables y variables opcionales de nube en Android:
  - Modo **Editar** / **Listo** en **Inicio** y cajita **+ Agregar** en **Gastos** e **Ingresos**.
  - Modal para crear, editar (nombre, tipo, color/ícono pastel entre 11 estilos y presupuesto mensual opcional) y eliminar cajitas con confirmación en dos pasos sin perder los movimientos previos.
  - Soporte opcional de variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` en el workflow Android de GitHub Actions.
- Logos/fotos de cuentas y catálogo curado de íconos y emojis:
  - Subida de logos o fotos propias para cuentas bancarias, tarjetas y brokers con recorte circular automático, ajuste inteligente (`cover`/`contain`) y compresión offline a `96×96` px WebP/JPEG (o elección entre 10 íconos rápidos predefinidos).
  - Selector separado de color pastel y **80 íconos vectoriales + 88 emojis nativos** organizados en 8 categorías para personalizar las cajitas de gastos e ingresos.
  - Migración SQL aditiva opcional (`0002_account_logos_and_category_icons.sql`) para sincronizar logos e íconos entre dispositivos manteniendo compatibilidad hacia atrás.
