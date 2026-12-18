# ADR 003: Privacidad híbrida offline-first con Supabase y RLS opcional

- **Estado:** Aceptado
- **Fecha:** 2026-12-18

## Contexto

**MisFinanzas** está pensada para uso personal y familiar, pero cada familiar exige privacidad absoluta: nadie debe poder ver los movimientos, saldos ni metas de otra persona. Al mismo tiempo, se necesita respaldo opcional entre dispositivos y funcionamiento total sin conexión.

## Opciones consideradas

### Opción A: Solo almacenamiento local en el dispositivo
- **Pros:** Privacidad máxima, cero servidores y cero costos.
- **Contras:** Si se pierde o cambia el teléfono se pierde la información si no hubo exportación manual previa; no permite mantener sincronizados teléfono y computadora.

### Opción B: Solo nube obligatoria (requiere cuenta e internet para usarla)
- **Pros:** Respaldo automático y estado unificado desde el primer momento.
- **Contras:** Fricción innecesaria para probar la app, dependencia total de internet y riesgo de bloquear registros cotidianos offline.

### Opción C: Modelo híbrido offline-first con Supabase opcional y RLS por `owner_id`
- **Pros:**
  - Funciona al 100% en local (IndexedDB) sin registrarse ni tener internet.
  - Quien lo desee puede activar una cuenta en Supabase para sincronizar en segundo plano al recuperar conexión.
  - Cada tabla remota aplica Row-Level Security (RLS) por `owner_id`, garantizando aislamiento total entre familiares incluso a nivel de base de datos.
  - Exportación abierta `JSON`/`CSV` disponible en ambos modos.
- **Contras:**
  - Introduce una cola de sincronización local y reglas claras para resolver conflictos de edición entre dispositivos.
  - Exige probar políticas RLS entre múltiples cuentas para asegurar cero fugas de datos.

## Decisión

Decidimos adoptar una arquitectura **híbrida offline-first**: almacenamiento local en IndexedDB por defecto y sincronización opcional con Supabase (Auth + Postgres) protegida estrictamente mediante políticas RLS por `owner_id`. Adicionalmente, siempre estará disponible la exportación local en `JSON` y `CSV`.

## Consecuencias

- Ninguna persona está obligada a crear cuenta o subir datos financieros a la nube para aprovechar **MisFinanzas**.
- Los espacios familiares permanecen 100% aislados tanto en el cliente como en Postgres (`auth.uid() = owner_id`).
- El Incremento 003 deberá implementar la cola de sincronización, la resolución determinista de conflictos y las pruebas de aislamiento RLS.
