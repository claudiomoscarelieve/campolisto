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

## Decisiones
- **API propia en Node.js** (Fastify) en lugar de un backend como servicio: control total del modelo y del hosting.
- **PostGIS** para superficies exactas (cálculo geodésico) y para consultas espaciales futuras (NDVI por lote, lote en el que está el GPS).
- **SQL directo** con la librería `postgres` y migraciones en archivos `.sql`: el modelo es chico y PostGIS se maneja mejor sin ORM.
- **Un solo código para celular y web** con Expo. Los datos locales hoy van en AsyncStorage; si el volumen crece (miles de labores por teléfono) conviene pasar a SQLite (`expo-sqlite`) sin cambiar el protocolo de sincronización.
