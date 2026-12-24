# Requerimientos funcionales y no funcionales

Cada requerimiento tiene un identificador estable (`RF-NNN` o `RNF-NNN`), un estado (`Pendiente`, `En curso` o `Hecho`) y el incremento que lo aborda o cierra.

## Requerimientos funcionales

| ID | Requerimiento | Estado | Incremento |
| --- | --- | --- | --- |
| RF-001 | Catálogo multi-moneda ISO-4217 (referencia `COP` con 0 decimales y `USD` con 2 decimales) y soporte para monedas personalizadas (código, símbolo, `0–4` decimales y tasa respecto a la moneda base). | Hecho | 001 / 002 |
| RF-002 | Aritmética monetaria estricta en unidades mínimas enteras (`minorUnits`) y conversión explícita entre monedas mediante tabla de tasas. | Hecho | 001 |
| RF-003 | Distinción obligatoria entre valores medidos reales (`actual`) y valores estimados o proyectados (`estimated`) con marca visual (`~`, subrayado punteado y explicación accesible). | Hecho | 001 / 002 |
| RF-004 | Gestión de cuentas: efectivo, cuentas bancarias, tarjetas de crédito, deudas, cuentas de alto rendimiento e inversiones/brokers. | Hecho | 001 / 002 / 003 / 004 / 006 |
| RF-005 | Registro manual de gastos e ingresos tocando tarjetas pastel por categoría y subcategoría, con calculadora integrada que evalúa expresiones simples (por ejemplo `20+15`). | Hecho | 001 / 002 / 005 / 006 |
| RF-006 | Captura rápida en una sola línea de texto (por ejemplo `48500 supermercado tarjeta` o `250 usd aporte broker`) con vista previa antes de confirmar. | Hecho | 001 / 002 |
| RF-007 | Transferencias internas entre cuentas propias sin doble conteo en ingresos ni en gastos. | Hecho | 001 / 003 |
| RF-008 | Gestión de tarjetas de crédito: fecha de corte, fecha límite de pago sin intereses y compras a cuotas con reparto exacto de remanentes sin pérdida de centavos. | En curso | 001 (núcleo de cuotas y corte) / 002 (resumen de tarjeta y cupo) |
| RF-009 | Reglas recurrentes automáticas para nómina, renta, suscripciones, facturas y cuotas. | En curso | 001 (núcleo determinista) / 002 (visualización de vencimientos) |
| RF-010 | Botón rápido **Cuadrar saldo** que genera el ajuste contable necesario para alinear una cuenta con el saldo real observado. | Hecho | 001 / 002 |
| RF-011 | Importación de extractos en formatos `CSV`, `Excel` y `PDF` con vista previa, detección de duplicados y auto-categorización configurable. | En curso | 003 (lectura CSV/XLSX/PDF, vista previa, duplicados y reglas ES/EN; pendiente editor visual de reglas) |
| RF-012 | Presupuestos mensuales por categoría con seguimiento visual mediante anillo de progreso y metas de ahorro. | Hecho | 001 / 002 / 003 / 004 |
| RF-013 | Métricas de decisión: *Disponible real*, tasa de ahorro mensual y meses de cobertura del fondo de emergencia. | Hecho | 001 / 002 |
| RF-014 | Planificador de pago de deudas con comparación de estrategias **avalancha** (mayor tasa primero) y **bola de nieve** (menor saldo primero). | Hecho | 001 / 004 |
| RF-015 | Calendario mensual de movimientos, vencimientos de tarjetas, suscripciones y cobros proyectados. | Hecho | 002 |
| RF-016 | Gráficos limpios de evolución de patrimonio, distribución de gastos por categoría e ingresos frente a egresos. | Hecho | 002 / 004 |
| RF-017 | Tour guiado inicial con datos de ejemplo realistas y opción de borrarlos en un solo clic. | Hecho | 002 |
| RF-018 | Sincronización híbrida opcional con Supabase: uso 100% local sin registro previo o activación voluntaria de cuenta para respaldo y sincronización en segundo plano. | Hecho | 003 / 005 / 006 (verificada en vivo contra Supabase) |
| RF-019 | Espacios familiares 100% aislados por propietario (`owner_id`) con políticas RLS en Postgres para impedir acceso cruzado. | Hecho | 003 (`anon` bloqueado 9/9 y aislamiento de 2 cuentas validado en vivo) |
| RF-020 | Exportación e importación de respaldo propio en formatos `JSON` y `CSV`. | Hecho | 003 |
| RF-021 | Personalización visual: dos acabados (**Papel Cálido** por defecto y **Luminoso**), cada uno en modo Claro y Oscuro. | Hecho | 002 / 006 |
| RF-022 | Interfaz bilingüe español/inglés (`ES`/`EN`) con paridad exacta de claves de traducción verificada automáticamente. | Hecho | 002 |
| RF-023 | Métricas avanzadas de cuentas de alto rendimiento e inversiones/brokers (aportes, valor de mercado estimado y rendimiento). | Hecho | 004 |

## Requerimientos no funcionales

| ID | Requerimiento | Estado | Incremento |
| --- | --- | --- | --- |
| RNF-001 | Operación 100% offline-first mediante Service Worker e IndexedDB en Android, iOS (instalada desde Safari) y navegador de escritorio. | Hecho | 002 |
| RNF-002 | Accesibilidad WCAG AA: navegación completa por teclado, objetivos táctiles mínimos de `44px`, color nunca como única señal y ayudas contextuales en hover, foco y toque. | Hecho | 002 / 004 (trampa y restauración de foco en modales) |
| RNF-003 | Tipografía con `tabular-nums` en todas las cifras monetarias y cuadrícula espacial de `4px`. | Hecho | 002 |
| RNF-004 | Núcleo financiero en funciones puras deterministas con pruebas automatizadas basadas en propiedades y casos borde. | Hecho | 001 |
| RNF-005 | Empaquetado Android (`.aab`/`.apk`) con Capacitor compilado exclusivamente en GitHub Actions bajo demanda, nunca en equipos locales. | Hecho | 004 |
| RNF-006 | Cero secretos, rutas locales o datos personales en el repositorio. | En curso | 001 (continuo) |
