# OfertaCerca

Precios rebajados y descuentos con tarjeta de comercios de Uruguay, ordenados por cercanía. Versión de prueba.

- La página es `index.html`: funciona sin instalar nada.
- `actualizar_ofertas.py` lee las ofertas de las webs de bancos y tiendas. Se ejecuta solo todos los días (`.github/workflows/publicar.yml`).
- Las tiendas que se leen están en `datos/tiendas.json`.

## Datos

- Comercios y límites: © OpenStreetMap contributors, bajo licencia [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- Parte de los comercios: Guiadeo / supermercados.com.uy, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Precios y descuentos: publicados por cada tienda o banco, con enlace a la fuente. Pueden cambiar: vale lo que informe el comercio.
