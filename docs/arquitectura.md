# Arquitectura

## 1. Stack técnico

- **Interfaz y compilación:** React + TypeScript + Vite + Tailwind CSS.
- **Núcleo financiero:** Módulos TypeScript puros en `src/domain/` sin dependencias de navegador, red ni frameworks de interfaz.
- **Persistencia local offline-first:** IndexedDB para datos estructurados y cola de sincronización pendiente, más Service Worker para caché de recursos y arranque sin conexión (PWA).
- **Empaquetado móvil:**
  - **iOS:** Instalación directa como PWA desde Safari a la pantalla de inicio (costo `$0`, sin suscripción al programa de desarrolladores de Apple).
  - **Android:** PWA y empaquetado con **Capacitor** para publicación/instalación en Google Play Store.
- **Alojamiento web:** Cloudflare Workers Static Assets (`cloudflare.config.ts`) en plan gratuito con `cf deploy` y observabilidad activada.
- **Sincronización remota opcional:** Supabase (Auth + Postgres con Row-Level Security) activable de forma voluntaria.

## 2. Capas del sistema

```text
src/
├── domain/        # Contratos y lógica pura determinista (money, ledger, planning, analytics)
├── storage/       # Adaptadores IndexedDB y cola de sincronización (Incremento 002/003/004)
├── importExport/  # Parseo CSV/XLSX/PDF, duplicados y respaldo JSON/CSV (Incremento 003)
├── sync/          # Sincronización híbrida opcional con Supabase (Incremento 003)
├── i18n/          # Archivos de traducción ES/EN con paridad verificada (Incremento 002)
└── ui/            # Vistas Bubble, modales con trampa de foco y tour guiado (Incremento 002/004)
```

La regla de dependencia es estricta: `ui` y `storage` pueden importar de `domain`, pero `domain` nunca importa de `ui`, `storage` ni `sync`.

## 3. Operación offline-first e híbrida

1. **Modo solo local (por defecto):** La aplicación es 100% funcional desde el primer segundo sin crear cuenta ni tener internet. Toda escritura se confirma inmediatamente en IndexedDB.
2. **Modo sincronizado (opcional):** Quien decida activar respaldo en la nube se autentica en Supabase. Cada cambio local se agrega a una cola persistente y se sincroniza en segundo plano al recuperar conexión.
3. **Aislamiento por propietario:** Todas las tablas remotas en Postgres incluyen la columna `owner_id` vinculada a la identidad autenticada y protegida con políticas RLS (`auth.uid() = owner_id`) para lectura, inserción, actualización y borrado. Ningún perfil familiar puede leer ni modificar registros ajenos.
4. **Respaldo abierto:** La exportación `JSON`/`CSV` genera archivos portables directamente en el cliente sin depender del servidor.

## 4. Integración continua (GitHub Actions) y control de costos

Para conservar la cuota del repositorio privado (donde `1` minuto de ejecutor Windows equivale a `2×` respecto a Linux):

| Flujo | Cuándo corre | Runner | Qué ejecuta | Costo estimado |
| --- | --- | --- | --- | --- |
| Verificación base (`CI`) | En cada PR y en pushes a `main` (no se re-ejecuta al hacer merge a `develop`) | Linux (`ubuntu-latest`) | `npm run typecheck`, `npm test`, `npm run verify` y build de la PWA | Bajo (1× por minuto) |
| Compilación Android (`.aab`/`.apk`) | **Exclusivamente bajo demanda** (`workflow_dispatch` en `.github/workflows/android-build.yml`) | Linux (`ubuntu-latest`) | `npm run typecheck && npm test`, `npm run build` (inyectando `vars.VITE_SUPABASE_*` opcionales), `npx cap add android`, `npx cap sync android`, inyección de `versionCode`/`versionName` e íconos/splash de `assets/android/res/`, y Gradle (`assembleDebug` o `bundleRelease` firmado con secretos obligatorios) | Bajo, solo al solicitar compilación |

**Regla estricta de binarios:** Ningún instalador o binario móvil (`.aab`/`.apk`) se compila localmente; todos nacen exclusivamente en GitHub Actions.

## 5. Seguridad y privacidad

- Cero secretos en código o en el repositorio; las claves públicas de cliente se inyectan mediante variables de entorno en compilación y los secretos de firma viven únicamente en secretos de GitHub Actions.
- Sin rutas locales, correos personales ni telemetría invasiva.
- Cualquier cambio en la capa remota requiere revisión previa de políticas RLS y pruebas de aislamiento entre dos cuentas distintas.
- La PWA pública aplica cabeceras defensivas (`public/_headers` con CSP estricta) y soporta protección anti-bots opcional mediante **Cloudflare Turnstile** (`VITE_TURNSTILE_SITE_KEY`) validada directamente por Supabase Auth.
