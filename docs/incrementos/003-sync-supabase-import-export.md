# Incremento 003: Sincronización híbrida con Supabase, importación/exportación y CRUD base

- **Estado:** En curso
- **Rama:** `feature/003-sync-supabase-import-export`
- **PR:** Pendiente
- **Fecha:** 2026-12-18

## Objetivo

Incorporar respaldo y sincronización opcionales en la nube mediante Supabase con aislamiento estricto por propietario (`owner_id` + RLS), importación de extractos (`CSV`, `Excel` y `PDF`) con vista previa y detección de duplicados, exportación e importación de respaldos completos (`JSON` y `CSV`), y los modales CRUD base necesarios para operar cuentas, transferencias internas y metas de ahorro sin salir de la aplicación.

## Alcance

### Incluido
- Esquema inicial Postgres en `supabase/migrations/0001_initial_schema.sql` con 9 tablas aisladas mediante Row-Level Security (RLS) y borrado lógico (`deleted_at`).
- Plantilla de variables opcionales en `.env.example` (`VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`), manteniendo operación 100% offline-first cuando no están configuradas.
- Cliente opcional de Supabase y cola de sincronización local con resolución determinista de conflictos **Last-Write-Wins (LWW)** usando `updated_at` y lápidas (`deleted_at`).
- Exportación de respaldos completos en `JSON` e historial de movimientos en `CSV`, además de restauración validada desde `JSON`.
- Importación de extractos en `CSV`, `Excel` (`read-excel-file`) y `PDF` (`pdfjs-dist`) con vista previa, detección de duplicados y auto-categorización configurable.
- Modales CRUD base para cuentas (creación, edición y eliminación), transferencias internas con cuenta destino y metas de ahorro.
- Pruebas unitarias directas sobre IndexedDB (`fake-indexeddb`) y pruebas de sincronización, resolución de conflictos, parseo de extractos y accesibilidad en modales.

### Excluido
- Planificador visual avanzado de deudas (avalancha vs. bola de nieve), evolución histórica de patrimonio y métricas de inversión (Incremento 004).
- Empaquetado nativo Android con Capacitor compilado en GitHub Actions (Incremento 004).
- Compartición familiar multi-propietario o permisos compartidos entre distintas cuentas (fuera de alcance; cada espacio permanece aislado por `owner_id`).

## Diseño técnico

### Esquema Postgres y políticas RLS (`0001_initial_schema.sql`)
- **Tablas:** `currencies`, `accounts`, `categories`, `transactions`, `goals`, `recurrences`, `debts`, `preferences` y `rate_tables`.
- **Unidades monetarias exactas:** todas las columnas en unidades mínimas usan `bigint` para soportar monedas sin decimales de alta magnitud (como `COP`) sin riesgo de desbordamiento `int4`.
- **Integridad y validación:** claves primarias compuestas por `owner_id` (`(owner_id, id)`, `(owner_id, code)` en `currencies` y `(owner_id)` en `preferences` y `rate_tables`), restricciones `check` en enumeraciones (`kind`), decimales (`0..4`) y días de corte/pago (`1..31`), e índices B-tree en `(owner_id, updated_at)` además de `(owner_id, date)` y `(owner_id, account_id)` en `transactions`.
- **Privilegios mínimos:** se revoca todo acceso al rol `anon` y se otorgan únicamente `select, insert, update, delete` al rol `authenticated`.
- **Aislamiento RLS:** RLS habilitado en las 9 tablas con políticas explícitas por operación (`select`, `insert`, `update`, `delete`) acotadas `to authenticated` y evaluando `(select auth.uid()) = owner_id` (en `using` y/o `with check`), evitando funciones inseguras o políticas abiertas.

### Sincronización offline-first y resolución determinista LWW
- Cada registro sincronizable mantiene `updated_at` (ISO-8601 UTC) y `deleted_at` opcional (lápida de borrado lógico).
- Las escrituras locales persisten primero en IndexedDB y registran la operación en `syncOutbox` de forma atómica.
- Al sincronizar, las entidades locales pendientes se envían por lotes y se descargan los cambios remotos con `updated_at` posterior al último marcador sincronizado.
- **Regla LWW determinista:** ante una colisión sobre la misma clave primaria, prevalece la versión con `updated_at` más reciente. En caso de empate exacto de marca temporal, se resuelve de forma determinista priorizando la lápida (`deleted_at` presente) y, si ambas coinciden, conservando un orden estable por contenido serializado para garantizar convergencia idéntica en todos los dispositivos.
- Sin variables de entorno de Supabase o sin conexión, el flujo permanece 100% operativo en modo local sin errores bloqueantes.

### Importación de extractos y exportación de respaldos
- **Exportación:** generación en el navegador de respaldo integral `JSON` (versionado con esquema y metadatos) y exportación tabular `CSV` compatible con hojas de cálculo.
- **Importación de extractos:**
  - `CSV`: lectura directa con detección de separador, encabezados y signo de monto.
  - `Excel`: lectura de archivos `.xlsx` mediante `read-excel-file`.
  - `PDF`: extracción local de texto mediante `pdfjs-dist` (sin envío de archivos a servidores externos) y normalización heurística de filas con vista previa editable antes de confirmar.
  - **Protección contra duplicados:** cálculo de huella determinista por fecha, cuenta, monto en unidades mínimas y descripción normalizada para marcar registros ya existentes y evitar importaciones repetidas.
  - **Auto-categorización:** reglas locales configurables por coincidencia de texto para sugerir categoría antes del guardado definitivo.

### Modales CRUD base
- Alta, edición y eliminación de cuentas (incluyendo parámetros de tarjeta de crédito y tasa nominal opcional).
- Registro de transferencias internas con selector de cuenta origen y cuenta destino (y soporte multi-moneda con monto destino explícito).
- Gestión de metas de ahorro con validación de montos enteros en unidades mínimas y accesibilidad por teclado (trampa y restauración de foco).

## Plan de pruebas
- Pruebas unitarias de persistencia y cola de sincronización sobre IndexedDB real simulado (`fake-indexeddb`).
- Pruebas deterministas y de casos borde para la resolución LWW (relojes empatados, borrado lógico vs. edición, resurrección controlada y sincronización incremental).
- Pruebas de importación `CSV`/`Excel`/`PDF`, detección de duplicados y respaldo/restauración `JSON`/`CSV`.
- Pruebas de interfaz y accesibilidad en los nuevos modales CRUD.
- Verificación continua con `npm run typecheck`, `npm test` y `npm run build`.
- Validación manual del aislamiento RLS en una instancia de Supabase con dos cuentas independientes antes del cierre del incremento.

## Implementación
- Pendiente de completar en las siguientes unidades de trabajo del Incremento 003.

## Cómo probarlo
1. Copiar `.env.example` a `.env.local` solo si se desea probar sincronización con un proyecto propio de Supabase; sin ese archivo la app inicia en modo 100% local.
2. Aplicar `supabase/migrations/0001_initial_schema.sql` en la instancia de Supabase de pruebas y verificar que dos cuentas independientes no pueden leer ni modificar registros ajenos.
3. Ejecutar `npm run typecheck && npm test && npm run build`.
