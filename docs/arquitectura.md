# Arquitectura

## Modelo de datos

```
empresas ─┬─ usuarios (rol: dueno | encargado | operario | asesor)
          ├─ establecimientos ─┬─ lotes (geometria MultiPolygon 4326, superficie calculada)
          │                    └─ lluvias
          ├─ campanias ── cultivos_lote (campaña × lote: cultivo, rinde, precio)
          ├─ insumos (tipo, unidad, precio USD)
          └─ labores (lote, campaña, tipo, fecha, costo, contratista, ubicación)
                  └─ labor_insumos (insumo, dosis/ha)
```

Además: `depositos`, `movimientos_stock` (cada fila suma o resta en un depósito; un remito o una transferencia agrupa filas con `grupo_id`), `ordenes_trabajo` con `ot_lotes` y `ot_insumos`, y en `labores` los campos `deposito_id` y `orden_id`.

Todas las tablas tienen `empresa_id`: cada consulta filtra por la empresa del usuario del token, y toda referencia (lote, campaña, insumo) se verifica contra esa empresa antes de grabar.

Superficies y montos en **hectáreas** y **USD**. Fechas de negocio como `date` (`AAAA-MM-DD`), sin zona horaria.

## Sincronización offline

1. El teléfono genera el `id` (UUID) de cada labor o lluvia y lo guarda en una cola local de **pendientes**, con `modificado_en` = hora del teléfono.
2. Al haber conexión (al guardar, al volver la red, al abrir la app y cada minuto mientras haya pendientes) envía la cola a `POST /sync`.
3. El servidor hace *upsert* por `id`:
   - si no existía, lo crea;
   - si existía y el cambio que llega es igual o más nuevo, lo actualiza;
   - si el servidor ya tiene una versión más nueva, lo **descarta** y el teléfono toma la del servidor;
   - si es inválido (por ejemplo, un lote que ya no existe) lo **rechaza** con un motivo.
   Reenviar lo mismo no duplica nada.
4. Después el teléfono pide `GET /sync?desde=<servidor_ahora anterior>` y recibe todo lo que cambió, incluidos los borrados (`eliminado_en`). Los borrados son lógicos justamente para poder avisarle a los dispositivos.

`servidor_ahora` se devuelve con un minuto de margen hacia atrás, para no perder filas de transacciones que confirmaron mientras se armaba la respuesta (se pueden recibir repetidas; se reemplazan por `id`).

## Stock
El saldo no se guarda: es la suma de `movimientos_stock` por insumo y depósito. Cada labor que informa depósito e insumos genera sus consumos (dosis/ha × superficie trabajada, o la del lote si no se informó). Si la labor se edita o se borra, sus consumos se rehacen, así el stock siempre coincide con lo cargado. El costo de cada insumo es el **promedio ponderado** de los ingresos con precio, y es el que usa el margen bruto (si no hay compras, se usa el precio de lista del insumo). Se permite stock negativo: se marca en rojo para revisar, pero no se bloquea una carga hecha a campo.

## Órdenes de trabajo
Una orden tiene número correlativo por empresa, lotes con la superficie a trabajar e insumos con su dosis. El estado se calcula: **pendiente** (ningún lote hecho), **en curso**, **completada** (todos los lotes tienen una labor con ese `orden_id`) o **anulada**. La app recibe las órdenes por la sincronización y, al ejecutar un lote, abre la carga de labor con lo programado ya completado.

## Monitoreos y fotos
Los monitoreos se sincronizan como las labores (UUID del teléfono, gana el cambio más reciente) y guardan los hallazgos como lista en `jsonb`. Las fotos se achican a 1600 px en JPEG y se guardan en el teléfono. Se suben **después** de que su monitoreo llegó al servidor, de a una, con `PUT /archivos/:id`: el id lo genera el teléfono, así que un reintento no duplica nada. Si el monitoreo fue rechazado, sus fotos se descartan. Hoy los archivos se guardan en la base (`bytea`, máximo 8 MB); si el volumen crece se mueven a un almacenamiento de objetos sin cambiar la API.

## Decisiones
- **API propia en Node.js** (Fastify) en lugar de un backend como servicio: control total del modelo y del hosting.
- **PostGIS** para superficies exactas (cálculo geodésico) y para consultas espaciales futuras (NDVI por lote, lote en el que está el GPS).
- **SQL directo** con la librería `postgres` y migraciones en archivos `.sql`: el modelo es chico y PostGIS se maneja mejor sin ORM.
- **Un solo código para celular y web** con Expo. Los datos locales hoy van en AsyncStorage; si el volumen crece (miles de labores por teléfono) conviene pasar a SQLite (`expo-sqlite`) sin cambiar el protocolo de sincronización.
