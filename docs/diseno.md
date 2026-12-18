# Diseño visual y experiencia

**MisFinanzas** adopta el sistema visual **Bubble**, concebido para que revisar las finanzas se sienta calmado, táctil y comprensible desde el primer vistazo.

## 1. Lenguaje visual Bubble

- **Formas:** Radios amplios y consistentes en tarjetas, modales y hojas inferiores; controles principales en forma de cápsula (`pill`).
- **Superficies:** Tarjetas acolchadas con elevación sutil y contraste suave que separa bloques sin ruido de bordes duros.
- **Iconografía:** Íconos dentro de círculos con halo suave pastel que facilitan identificar categorías en milisegundos.
- **Tipografía:** Familia redondeada y legible para títulos y etiquetas, con `tabular-nums` obligatorio en toda cifra monetaria, porcentaje y fecha numérica para evitar saltos visuales.
- **Cuadrícula espacial:** Múltiplos estrictos de `4px` (`4`, `8`, `12`, `16`, `24`, `32`, `48`) para espaciados, paddings y separación entre tarjetas.

## 2. Acabados y temas personalizables

Desde **Ajustes**, cada persona puede alternar entre dos acabados, ambos disponibles en modo **Claro** y modo **Oscuro**:

1. **Papel Cálido (por defecto):** Tonos marfil/arena en claro y carbón cálido en oscuro, con acentos pastel apagados que evocan una libreta cuidada.
2. **Luminoso:** Superficies más frescas y neutras en claro y grafito limpio en oscuro, con contraste ligeramente mayor para quienes prefieren un aspecto más nítido.

El cambio de acabado y tema se aplica inmediatamente mediante variables CSS semánticas sin recargar la página y se guarda de forma local.

## 3. Estructura de las 5 vistas principales

La navegación principal se organiza en cinco vistas accesibles desde una barra inferior compacta en móvil y un riel lateral discreto en pantallas amplias:

1. **Inicio:** Cuadrícula de tarjetas pastel por categoría para registrar gastos o ingresos con un toque, abriendo una **calculadora modal integrada** (con soporte de sumas/restas simples como `20+15`). Incluye acceso rápido a la captura en una línea y al saldo *Disponible real*.
2. **Calendario:** Vista mensual que reúne movimientos registrados, vencimientos de tarjetas (corte y pago límite), suscripciones y cobros proyectados.
3. **Cuentas e inversiones:** Tarjeta cabecera destacada de patrimonio neto (marcando claramente si es `Estimado`), seguida de grupos ordenados para efectivo, bancos, alto rendimiento, inversiones/brokers, tarjetas de crédito y deudas. Incluye el botón rápido **Cuadrar saldo**.
4. **Presupuesto:** Anillo central de progreso del presupuesto mensual, barras por categoría y tarjetas de metas de ahorro con avance visual.
5. **Gráficos:** Visualizaciones limpias y sin sobrecarga (evolución del patrimonio, distribución por categoría e ingresos frente a gastos) con filtros por período.

## 4. Señalización de valores estimados

Todo valor convertido, promedio o proyectado se presenta con tres señales simultáneas (nunca solo color):

1. Prefijo tipográfico `~`.
2. Subrayado punteado discreto.
3. Explicación accesible al situar el puntero (hover), enfocar con teclado (focus) o tocar (tap).

## 5. Accesibilidad (WCAG AA)

- Contraste mínimo `4.5:1` en texto normal y `3:1` en elementos gráficos o texto grande en los cuatro temas (Papel Cálido Claro/Oscuro y Luminoso Claro/Oscuro).
- Objetivos táctiles mínimos de `44px × 44px` en botones, tarjetas interactivas y controles de la calculadora.
- Navegación completa por teclado con indicadores de foco visibles y trampas de foco correctas en modales.
- El color nunca es la única señal para distinguir ingreso/gasto, exceso de presupuesto o valor estimado: se acompaña de signos, íconos y texto.

## 6. Bilingüismo y primeros pasos

- **Idiomas:** Español (`ES`) e inglés (`EN`). Todo texto visible proviene de archivos de traducción con paridad exacta de claves verificada automáticamente.
- **Tour guiado inicial:** En el primer acceso, un recorrido breve y opcional presenta las 5 vistas con datos de ejemplo realistas. Un botón único permite **borrar todos los datos de ejemplo en 1 clic** para comenzar en limpio.
