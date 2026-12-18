# Visión de MisFinanzas

## Propósito

**MisFinanzas** es una herramienta de finanzas personales y del hogar pensada exclusivamente para uso personal y de familiares cercanos, sin plan comercial ni fines de monetización.

Nuestro objetivo es que cualquier persona —incluso sin conocimientos financieros previos— comprenda su situación económica desde el primer vistazo, registre movimientos en segundos y tome decisiones con calma y claridad.

## Principios rectores

1. **Claridad inmediata:** La pantalla principal muestra lo esencial sin jerga contable ni tableros saturados. Cada cifra derivada o proyectada se explica por sí misma.
2. **Serenidad visual y personalización:** La interfaz adopta una estética amable y táctil que reduce la fricción de revisar el dinero a diario. Cada persona puede elegir su acabado visual y tema claro u oscuro.
3. **Privacidad total por persona:** Aunque la herramienta se comparte entre familiares, cada espacio es **100% independiente**. No existen cuentas compartidas ni visibilidad cruzada entre perfiles familiares. El aislamiento se refuerza tanto en el almacenamiento local como mediante políticas Row-Level Security (RLS) en la base de datos.
4. **Funcionamiento garantizado sin conexión:** Las finanzas se consultan y registran en cualquier lugar (supermercado, viaje, metro) aunque no haya internet. La aplicación opera como PWA offline-first y la sincronización en la nube es completamente opcional.
5. **Integridad numérica sin concesiones:** Todos los cálculos monetarios usan aritmética entera en unidades mínimas (`minorUnits`). Nunca se mezclan saldos reales registrados con estimaciones o conversiones de moneda.
6. **Portabilidad y propiedad de los datos:** Cada persona conserva control absoluto sobre su información y puede exportarla en formatos abiertos (`JSON` y `CSV`) en cualquier momento.

## Qué problema resuelve

- Evita perder el rastro de gastos diarios pequeños por culpa de formularios lentos o complejos.
- Unifica efectivo, cuentas bancarias, tarjetas de crédito, deudas, suscripciones, cuentas de alto rendimiento e inversiones en una sola vista comprensible.
- Soporta la realidad multi-moneda (por ejemplo `COP` y `USD`, más cualquier moneda ISO-4217 o personalizada) sin confundir el dinero disponible con el estimado tras conversión.
- Responde preguntas cotidianas concretas: *¿cuánto puedo gastar realmente hoy?*, *¿qué pagos vienen este mes?*, *¿cuánto estoy ahorrando?* y *¿cuántos meses cubre mi fondo de emergencia?*

## Qué no es MisFinanzas

- No es un producto comercial, SaaS ni red social financiera.
- No realiza conexiones automáticas con credenciales bancarias (open banking) ni almacena claves de bancos.
- No ofrece asesoría financiera, tributaria ni recomendaciones de inversión.
- No expone datos entre miembros de la familia: cada cuenta gestiona únicamente sus propios registros.
