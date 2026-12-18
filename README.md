# MisFinanzas

Herramienta de finanzas personales y del hogar pensada para ofrecer claridad sin estrés. Combina una estética visual tranquila en burbujas personalizables con un núcleo financiero determinista y auditable.

## Qué ofrece

- **Multimoneda flexible:** soporte nativo para monedas habituales como `COP` y `USD`, además de cualquier moneda personalizada.
- **Funcionamiento local primero (offline-first):** aplicación web progresiva (PWA) para iOS, Android y escritorio web, con empaquetado Android mediante Capacitor.
- **Sincronización híbrida opcional:** posibilidad de operar en local o sincronizar datos con Supabase cuando se desee compartir o respaldar en múltiples dispositivos.
- **Núcleo financiero determinista:** lógica de negocio pura, verificada con pruebas automatizadas y basada en propiedades para garantizar consistencia en saldos, conversiones y cálculos.
- **Estética serena y configurable:** jerarquía visual clara mediante burbujas adaptables a cada preferencia.

## Verificación local

Requisitos: Node.js 22+ y npm.

```bash
npm install
npm run typecheck
npm test
npm run verify
```

## Documentación

- [Visión del producto](docs/vision.md)
- [Arquitectura](docs/arquitectura.md)
- [Roadmap](docs/roadmap.md)
