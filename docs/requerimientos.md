# Requerimientos funcionales y no funcionales

Cada requerimiento tiene un identificador estable (`RF-NNN` o `RNF-NNN`), un estado (`Pendiente`, `En curso` o `Hecho`) y el incremento que lo aborda o cierra.

## Requerimientos funcionales

| ID | Requerimiento | Estado | Incremento |
| --- | --- | --- | --- |
| RF-001 | Catálogo multi-moneda ISO-4217 (referencia `COP` con 0 decimales y `USD` con 2 decimales) y soporte para monedas personalizadas (código, símbolo, `0–4` decimales y tasa respecto a la moneda base). | En curso | 001 (núcleo determinista) / 002 (interfaz y persistencia) |
| RF-002 | Aritmética monetaria estricta en unidades mínimas enteras (`minorUnits`) y conversión explícita entre monedas mediante tabla de tasas. | Hecho | 001 |
| RF-003 | Distinción obligatoria entre valores medidos reales (`actual`) y valores estimados o proyectados (`estimated`) con marca visual (`~`, subrayado punteado y explicación accesible). | En curso | 001 (contrato y núcleo determinista) / 002 (interfaz) |
| RF-004 | Gestión de cuentas: efectivo, cuentas bancarias, tarjetas de crédito, deudas, cuentas de alto rendimiento e inversiones/brokers. | En curso | 001 (modelo y saldos) / 002 (interfaz y persistencia) |
| RF-005 | Registro manual de gastos e ingresos tocando tarjetas pastel por categoría y subcategoría, con calculadora integrada que evalúa expresiones simples (por ejemplo `20+15`). | En curso | 001 (núcleo calculadora) / 002 (interfaz y persistencia) |
| RF-006 | Captura rápida en una sola línea de texto (por ejemplo `48500 supermercado tarjeta` o `250 usd aporte broker`) con vista previa antes de confirmar. | En curso | 001 (parser determinista) / 002 (interfaz y persistencia) |
| RF-007 | Transferencias internas entre cuentas propias sin doble conteo en ingresos ni en gastos. | En curso | 001 (núcleo determinista) / 002 (interfaz y persistencia) |
| RF-008 | Gestión de tarjetas de crédito: fecha de corte, fecha límite de pago sin intereses y compras a cuotas con reparto exacto de remanentes sin pérdida de centavos. | En curso | 001 (núcleo determinista) / 002 (interfaz y persistencia) |
| RF-009 | Reglas recurrentes automáticas para nómina, renta, suscripciones, facturas y cuotas. | En curso | 001 (núcleo determinista) / 002 (interfaz y persistencia) |
| RF-010 | Botón rápido **Cuadrar saldo** que genera el ajuste contable necesario para alinear una cuenta con el saldo real observado. | En curso | 001 (núcleo determinista) / 002 (interfaz y persistencia) |
| RF-011 | Importación de extractos en formatos `CSV`, `Excel` y `PDF` con vista previa, detección de duplicados y auto-categorización configurable. | Pendiente | 003 |
| RF-012 | Presupuestos mensuales por categoría con seguimiento visual mediante anillo de progreso y metas de ahorro. | En curso | 001 (proyección de metas) / 002 (presupuestos, anillo e interfaz) |
| RF-013 | Métricas de decisión: *Disponible real*, tasa de ahorro mensual y meses de cobertura del fondo de emergencia. | En curso | 001 (núcleo determinista) / 002 (interfaz y persistencia) |
| RF-014 | Planificador de pago de deudas con comparación de estrategias **avalancha** (mayor tasa primero) y **bola de nieve** (menor saldo primero). | En curso | 001 (simulador determinista) / 004 (interfaz visual) |
| RF-015 | Calendario mensual de movimientos, vencimientos de tarjetas, suscripciones y cobros proyectados. | Pendiente | 002 |
| RF-016 | Gráficos limpios de evolución de patrimonio, distribución de gastos por categoría e ingresos frente a egresos. | Pendiente | 002 |
| RF-017 | Tour guiado inicial con datos de ejemplo realistas y opción de borrarlos en un solo clic. | Pendiente | 002 |
| RF-018 | Sincronización híbrida opcional con Supabase: uso 100% local sin registro previo o activación voluntaria de cuenta para respaldo y sincronización en segundo plano. | Pendiente | 003 |
| RF-019 | Espacios familiares 100% aislados por propietario (`owner_id`) con políticas RLS en Postgres para impedir acceso cruzado. | Pendiente | 003 |
| RF-020 | Exportación e importación de respaldo propio en formatos `JSON` y `CSV`. | Pendiente | 003 |
| RF-021 | Personalización visual: dos acabados (**Papel Cálido** por defecto y **Luminoso**), cada uno en modo Claro y Oscuro. | Pendiente | 002 |
| RF-022 | Interfaz bilingüe español/inglés (`ES`/`EN`) con paridad exacta de claves de traducción verificada automáticamente. | Pendiente | 002 |
| RF-023 | Métricas avanzadas de cuentas de alto rendimiento e inversiones/brokers (aportes, valor de mercado estimado y rendimiento). | Pendiente | 004 |

## Requerimientos no funcionales

| ID | Requerimiento | Estado | Incremento |
| --- | --- | --- | --- |
| RNF-001 | Operación 100% offline-first mediante Service Worker e IndexedDB en Android, iOS (instalada desde Safari) y navegador de escritorio. | Pendiente | 002 |
| RNF-002 | Accesibilidad WCAG AA: navegación completa por teclado, objetivos táctiles mínimos de `44px`, color nunca como única señal y ayudas contextuales en hover, foco y toque. | Pendiente | 002 |
| RNF-003 | Tipografía con `tabular-nums` en todas las cifras monetarias y cuadrícula espacial de `4px`. | Pendiente | 002 |
| RNF-004 | Núcleo financiero en funciones puras deterministas con pruebas automatizadas basadas en propiedades y casos borde. | Hecho | 001 |
| RNF-005 | Empaquetado Android (`.aab`/`.apk`) con Capacitor compilado exclusivamente en GitHub Actions bajo demanda, nunca en equipos locales. | Pendiente | 004 |
| RNF-006 | Cero secretos, rutas locales o datos personales en el repositorio. | En curso | 001 (continuo) |
