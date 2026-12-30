# y2jb-pkg

**Web: https://cacharrearconjuan.github.io/y2jb-pkg/**

Web para descargar la app oficial de YouTube de PS5 en un solo `.pkg`, también desde el móvil. Eliges firmware y región, y pulsas un botón.

## Cómo funciona

- `docs/index.html`: la página.
- `enlaces.json`: el enlace `_sc.pkg` de cada versión y región.
- `scripts/piezas.py`: al construir, pide a Sony la lista de piezas, comprueba tamaños y huellas, y prepara `salida/` y `src/piezas.json` (no se suben al repositorio).
- `src/puente.js`: puente de Cloudflare Workers. Entrega las piezas seguidas, como un solo archivo.

Este repositorio no contiene ningún `.pkg`.

En Cloudflare basta con el comando de despliegue, `npx wrangler deploy`: la construcción está en `wrangler.jsonc`.

## Añadir una versión

1. En prosperopatches.com, abre la app, pulsa la versión y copia el enlace **SC** de cada región.
2. Añádelos a `enlaces.json`.
3. Añade el firmware a la lista de `docs/index.html`.

## Versiones

| Firmware | App |
|---|---|
| 4.03 a 12.40 | 01.000.003 |
| 12.60 a 13.20 | 01.000.030 |
| 13.40 a 13.60 | 01.009.253 |
| 14.00 a 14.42 | 01.009.371 |

Según los README de [Y2JB](https://github.com/Gezine/Y2JB) y [Y2JB Autoloader](https://github.com/itsPLK/ps5-y2jb-autoloader).

Proyecto independiente, sin relación con Sony ni con Google.
