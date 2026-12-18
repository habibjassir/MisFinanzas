# ADR 004: Sistema de diseño Bubble con acabados Papel Cálido y Luminoso

- **Estado:** Aceptado
- **Fecha:** 2026-12-18

## Contexto

Muchas aplicaciones de finanzas se sienten como hojas de cálculo densas, intimidantes o frías para quien no tiene formación financiera. Nuestro objetivo es que cualquier familiar abra **MisFinanzas**, entienda su panorama en segundos y registre gastos diarios sin fricción visual.

## Opciones consideradas

### Opción A: Estilo corporativo de alta densidad (tablas y paneles múltiples)
- **Pros:** Permite concentrar muchos indicadores en una sola pantalla de escritorio.
- **Contras:** Abruma en móvil, genera fatiga visual y dificulta el registro rápido con el pulgar.

### Opción B: Tema único minimalista monocromático
- **Pros:** Rápido de mantener y apariencia sobria.
- **Contras:** Reduce la diferenciación instantánea entre categorías y no ofrece personalización para distintos gustos visuales ni condiciones de luz.

### Opción C: Estética Bubble con dos acabados (Papel Cálido por defecto + Luminoso) en Claro y Oscuro
- **Pros:**
  - Radios amplios, tarjetas acolchadas, círculos de íconos con halo suave y controles en cápsula generan una sensación serena y táctil.
  - Tipografía redondeada con `tabular-nums` combina cercanía con lectura numérica precisa.
  - **Papel Cálido** ofrece calidez inmediata por defecto y **Luminoso** brinda una alternativa más neutra y nítida desde Ajustes, ambos en Claro y Oscuro.
  - Cuadrícula estricta de `4px`, objetivos táctiles de `44px` y contraste WCAG AA integrados mediante variables CSS semánticas.
- **Contras:**
  - Exige verificar contraste y legibilidad en cuatro combinaciones de acabado y modo (`Papel Cálido Claro`, `Papel Cálido Oscuro`, `Luminoso Claro`, `Luminoso Oscuro`).
  - Requiere evitar excesos decorativos que compitan con las cifras o resten espacio en pantallas estrechas.

## Decisión

Decidimos adoptar el sistema visual **Bubble** con **Papel Cálido** como acabado por defecto y **Luminoso** como alternativa en Ajustes, ambos con variantes Claro y Oscuro, estructurando la app en 5 vistas principales (Inicio, Calendario, Cuentas e inversiones, Presupuesto y Gráficos) y cumpliendo accesibilidad WCAG AA y bilingüismo `ES`/`EN`.

## Consecuencias

- La interfaz prioriza la claridad y el registro en un toque mediante tarjetas pastel y calculadora integrada.
- Los valores estimados se distinguen de forma accesible (`~`, subrayado punteado y explicación en hover, foco y toque) en los cuatro temas.
- Cada cambio visual deberá validarse en los cuatro temas, en ambos idiomas y con teclado.
