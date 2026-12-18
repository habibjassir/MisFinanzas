# ADR 001: PWA Offline-First con Capacitor para Android

- **Estado:** Aceptado
- **Fecha:** 2026-12-18

## Contexto

**MisFinanzas** debe funcionar de forma fluida en teléfonos Android, iPhone (iOS) y computadoras de escritorio, incluso sin conexión a internet. Además, al tratarse de una herramienta personal y familiar sin fines comerciales, buscamos mantener los costos recurrentes en `$0` (evitando cuotas anuales innecesarias) y generar cualquier binario móvil únicamente en integración continua.

## Opciones consideradas

### Opción A: Aplicaciones nativas separadas (Kotlin/Android + Swift/iOS)
- **Pros:** Integración máxima con cada sistema operativo y rendimiento nativo.
- **Contras:** Duplica el código y el esfuerzo de mantenimiento; publicar en iOS exige pagar anualmente el programa de desarrolladores de Apple; no cubre la web de escritorio sin un tercer proyecto.

### Opción B: Solo aplicación web tradicional con conexión obligatoria
- **Pros:** Base de código única y despliegue inmediato.
- **Contras:** Inusable sin internet (supermercados, viajes, transporte) y no permite instalación en Google Play Store.

### Opción C: PWA Offline-First (React + TypeScript + Vite + Tailwind) + Capacitor para Android
- **Pros:**
  - Una sola base de código para Web, Android e iOS.
  - Service Worker + IndexedDB garantizan operación 100% sin conexión.
  - En iOS se instala desde Safari a la pantalla de inicio con costo `$0`.
  - Alojamiento web gratuito en Cloudflare Pages/Workers.
  - Capacitor empaqueta la misma PWA como `.aab`/`.apk` para Google Play Store, compilado exclusivamente en GitHub Actions.
- **Contras:**
  - Algunas capacidades específicas de iOS (como notificaciones push avanzadas o widgets nativos) quedan limitadas frente a una app nativa.
  - Requiere cuidar el versionado del Service Worker y la estrategia de caché para evitar recursos obsoletos.

## Decisión

Decidimos construir **MisFinanzas** como una **PWA Offline-First** con React, TypeScript, Vite y Tailwind CSS, respaldada por Service Worker e IndexedDB y alojada en Cloudflare Pages/Workers. En iOS se distribuye como PWA instalada desde Safari (`$0`), y en Android se complementa con **Capacitor** para generar binarios `.aab`/`.apk` destinados a Google Play Store exclusivamente desde GitHub Actions.

## Consecuencias

- La experiencia funciona sin internet en todas las plataformas desde el primer arranque.
- No se incurre en gastos de licencia de Apple ni en mantenimiento de múltiples clientes.
- Se añade un flujo manual en GitHub Actions para empaquetado Android bajo demanda, evitando compilaciones en equipos locales y cuidando la cuota del repositorio.
