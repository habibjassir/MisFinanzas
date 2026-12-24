# Incremento 007: Despliegue PWA en Cloudflare Workers y preparación para Google Play

- **Estado:** En curso
- **Rama:** `feature/007-pwa-cloudflare-y-play-store`
- **PR:** Pendiente
- **Fecha:** 2026-12-23

## Objetivo

Preparar **MisFinanzas** para su despliegue público como PWA en **Cloudflare Workers Static Assets** (`*.workers.dev`) y cubrir los requisitos técnicos, gráficos y de privacidad exigidos por **iOS Safari** y **Google Play Store** (`app.misfinanzas.personal`).

## Alcance

### Incluido
- **Cloudflare Workers Static Assets:** `cloudflare.config.ts` (`notFoundHandling: 'single-page-application'`, `observability.enabled` y `traces.enabled`), `@cloudflare/vite-plugin` y `cf` como `devDependencies`, script `deploy: cf deploy` y entradas en `.gitignore`.
- **Activos gráficos de marca (sin dependencias npm adicionales):**
  - `public/`: `apple-touch-icon.png` (`180×180`), `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`.
  - `assets/android/res/`: ícono adaptativo (`#F7F3EA`), *mipmaps* `mdpi`–`xxxhdpi` (normal, redondo y *foreground* en zona segura) y pantallas de inicio vertical/horizontal (`splash.png`).
  - `assets/play-store/`: `icon-512.png` y `feature-graphic-1024x500.png`.
- **Privacidad y eliminación de cuenta (requisitos de Google Play):**
  - `public/privacy.html` bilingüe (`ES`/`EN`), sin rastreadores ni recursos externos, accesible desde **Ajustes**.
  - Migración aditiva `supabase/migrations/0003_delete_account_rpc.sql` (`public.delete_my_account()` con `security definer`, `search_path = ''`, validación explícita de `auth.uid()`, acceso revocado para `public`/`anon` y otorgado únicamente a `authenticated`).
  - Botón **Eliminar cuenta en la nube** con confirmación en dos pasos en `SettingsView` (`deleteCloudAccount` en `src/sync/supabaseClient.ts`), conservando los datos locales del dispositivo.
- **CI Android y guía de publicación:**
  - `.github/workflows/android-build.yml` actualizado a `actions/setup-java@v5`, entrada opcional `version_code`, inyección de `versionCode`/`versionName` en `android/app/build.gradle`, copia de `assets/android/res/` y validación estricta de los 4 secretos de firma para `release-aab`.
  - Guía paso a paso en `docs/lanzamiento-android.md`.

### Excluido
- Generación de `upload-keystore.jks` y carga de secretos de firma (se realizan fuera del repositorio).
- Formularios de reglas recurrentes y compras a cuotas (pospuestos al Incremento 008).

## Cómo probarlo

1. Ejecutar `npm run verify` (`typecheck`, `vitest run` y `vite build`) y comprobar que la salida contiene `privacy.html` y los PNG de íconos.
2. Ejecutar `CAPACITOR_BUILD=1 npm run build` y comprobar que `dist/` contiene los mismos recursos listos para Capacitor (`webDir: 'dist'`).
3. En **Ajustes**, verificar el enlace **Política de privacidad** (`/privacy.html`) y la confirmación en dos pasos de **Eliminar cuenta en la nube** cuando hay una cuenta conectada.
4. En Supabase → **SQL Editor**, ejecutar `supabase/migrations/0003_delete_account_rpc.sql`.
5. Para desplegar en Cloudflare Workers: autenticarse con `npx cf auth login` (si aún no hay perfil local) y ejecutar `npm run deploy`.
6. Para generar `.aab` de tienda: seguir `docs/lanzamiento-android.md` y lanzar `android-build.yml` con `build_type = release-aab`.

## Verificación local

- `npm run verify`: **`exit 0`** (`tsc --noEmit`, **13/13 suites, 119/119 pruebas** y compilación Cloudflare `vite build` con `18` entradas en caché PWA emitidas en `.cloudflare/output/v1/workers/default/assets/`).
- `CAPACITOR_BUILD=1 npm run build`: **`exit 0`** (salida fresca en `dist/` con `index.html`, `privacy.html`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `manifest.webmanifest` y `sw.js`).
- Revisión de privacidad y términos internos: limpia (cero rutas locales, correos personales, secretos ni términos internos).
