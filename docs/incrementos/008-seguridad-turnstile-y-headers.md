# Incremento 008: Cabeceras de seguridad HTTP y Cloudflare Turnstile en Auth

- **Estado:** En curso
- **Rama:** `feature/008-seguridad-turnstile-y-headers`
- **PR:** Pendiente
- **Fecha:** 2026-12-23

## Objetivo

Reforzar la protección de la PWA pública en Cloudflare Workers y del acceso en la nube con Supabase Auth mediante cabeceras de seguridad HTTP (`public/_headers` con CSP) e integración opcional y ligera de **Cloudflare Turnstile** (`VITE_TURNSTILE_SITE_KEY`).

## Alcance

### Incluido
- **Cabeceras de seguridad HTTP (`public/_headers`):** `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy` restrictiva y `Content-Security-Policy` permitiendo únicamente origen propio, Supabase y `challenges.cloudflare.com`.
- **Cloudflare Turnstile sin dependencias npm adicionales:**
  - `src/ui/components/TurnstileWidget.tsx`: carga perezosa en modo explícito (`?render=explicit`), tema (`light`/`dark`) e idioma (`es`/`en`) sincronizados, y reinicio automático tras cada intento (tokens de un solo uso).
  - `src/sync/supabaseClient.ts`: `getTurnstileSiteKey()` y envío opcional de `options.captchaToken` en `signInWithEmail` y `signUpWithEmail`.
  - `src/ui/views/SettingsView.tsx` y `src/App.tsx`: cuando `VITE_TURNSTILE_SITE_KEY` está configurada, muestra el widget y exige completar la verificación antes de enviar solicitudes de acceso o registro.
- **Variables y CI:** documentación de `VITE_TURNSTILE_SITE_KEY` en `.env.example` y propagación opcional en `.github/workflows/android-build.yml`.
- **Traducciones ES/EN:** nueva clave `sync.captchaRequired` con paridad exacta.

### Excluido
- Reglas WAF y *Rate Limiting* HTTP por IP (disponibles al conectar un dominio propio en Cloudflare).
- Formularios de suscripciones/reglas recurrentes y compras a cuotas (Incremento 009).

## Cómo probarlo

1. Ejecutar `npm run verify` (`typecheck`, `vitest run` y compilación Cloudflare) y comprobar que `_headers` aparece en `.cloudflare/output/v1/workers/default/assets/_headers`.
2. Ejecutar `CAPACITOR_BUILD=1 npm run build` y confirmar compilación limpia en `dist/`.
3. Configurar `VITE_TURNSTILE_SITE_KEY` en `.env.local`, Cloudflare Build Variables y GitHub Variables, y verificar la aparición del widget en **Ajustes → Sincronización en la nube**.

## Verificación local

- `npm run verify`: **`exit 0`** (`tsc --noEmit`, **13/13 suites, 120/120 pruebas**, Cloudflare `vite build` con `18` entradas precacheadas y `_headers` de `557` bytes emitido).
- `CAPACITOR_BUILD=1 npm run build`: **`exit 0`** (salida limpia en `dist/`).
- Escaneo de privacidad y términos internos: limpio (`0` coincidencias).
