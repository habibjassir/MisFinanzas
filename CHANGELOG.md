# Changelog

Todos los cambios notables de **MisFinanzas** se documentan en este archivo siguiendo el formato [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).

## Sin publicar

### Agregado

- Documentación fundacional del proyecto: visión, arquitectura, hoja de ruta y decisiones técnicas clave.
- Configuración inicial del repositorio con TypeScript estricto, Vitest y fast-check para pruebas unitarias y basadas en propiedades.
- Guía inicial en `README.md` y reglas de exclusión en `.gitignore`.
- Núcleo financiero determinista (`src/domain/`):
  - Soporte multi-moneda con `COP`, `USD`, `EUR`, `MXN` y monedas personalizadas, aritmética exacta en unidades mínimas enteras y reparto de cuotas sin pérdida de centavos.
  - Calculadora aritmética segura y lectura de captura rápida en español e inglés.
  - Cálculo de saldos por cuenta, transferencias internas sin doble conteo, ajuste para cuadre de saldo, estados de cuenta de tarjetas (fecha de corte, pago sin intereses y cupo disponible) y patrimonio consolidado marcando valores estimados.
  - Generación de movimientos recurrentes, *Disponible real*, tasa de ahorro, meses de fondo de emergencia, proyección de metas de ahorro y simulación de pago de deudas (**avalancha** y **bola de nieve**).
