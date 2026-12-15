# CampoListo

App de gestión agropecuaria. Este repositorio arranca con el **MVP agrícola**: campos y lotes, campañas, labores y lluvias cargadas desde el celular **sin señal**, y margen bruto por lote.

## Qué incluye

| Parte | Carpeta | Tecnología |
|---|---|---|
| API | `apps/api` | Node.js + TypeScript, Fastify, PostgreSQL + PostGIS |
| Panel web de administración | `apps/web` | React + Vite, MapLibre + Terra Draw |
| App celular | `apps/mobile` | React Native + Expo (Expo Router) |
| Código compartido | `packages/shared` | Validaciones y tipos (zod), usados por la API y la app |

### Funciones del MVP
- **Usuarios y roles** por empresa: dueño, encargado, operario y asesor.
- **Establecimientos y lotes** con contorno en GeoJSON. La superficie se calcula sola con PostGIS (o se carga a mano).
- **Panel web**: dibujar lotes sobre imagen satelital, corregir contornos arrastrando vértices, importar KML/KMZ/GeoJSON, y ABM de campañas, insumos y usuarios.
- **Tenencia y doble cultivo**: cada lote con propietario y condición (propio, arrendado, aparcería); cultivos de 1ra, 2da o tardío con variedad.
- **Stock de insumos por depósito**: ingresos por remito, transferencias, ajustes y consumo automático al cargar cada labor. Costo promedio ponderado de compras, que alimenta el margen bruto.
- **Monitoreo de cultivos** desde la app: estado fenológico, malezas, plagas y enfermedades con intensidad, ubicación GPS y **fotos** (se achican en el teléfono y se suben solas al volver la señal).
- **Ficha del lote** por campaña: historia cronológica (siembras, labores, monitoreos con fotos, órdenes), lluvias y costo por hectárea separado en insumos, contratistas y labores propias. Imprimible.
- **Margen bruto** en el panel: por lote, en USD y en quintales, con rinde de indiferencia, filtros por cultivo y 1ra/2da, y exportación a CSV.
- **Adjuntos**: fotos y PDF (recetas, remitos) en monitoreos y órdenes de trabajo.
- **Órdenes de trabajo**: se programan en el panel (lotes, insumos y dosis, contratista, instrucciones), se imprimen o guardan en PDF, y el operario las ejecuta desde la app. El panel muestra el avance y la dosis real contra la programada.
- **Campañas, cultivos por lote e insumos** con precio en USD.
- **Labores** (siembra, pulverización, fertilización, cosecha, etc.) con insumos y dosis, costo, contratista y ubicación GPS.
- **Lluvias** por establecimiento, con acumulado por mes.
- **Carga sin conexión**: lo cargado queda en el teléfono y se sube solo cuando vuelve la señal.
- **Margen bruto estimado** por lote y campaña (ingreso esperado − labores − insumos).

## Cómo levantarlo en tu compu

Requisitos: Node.js 20 o más nuevo y Docker (para la base de datos).

```bash
npm install                      # instala todo el monorepo
npm run db:up                    # levanta PostgreSQL + PostGIS en Docker
cp apps/api/.env.example apps/api/.env
npm run db:migrate               # crea las tablas
npm run dev:api                  # API en http://localhost:3000
```

En otra terminal, el panel web (para cargar campos, lotes, campañas e insumos):

```bash
cp apps/web/.env.example apps/web/.env
npm run dev:web                  # http://localhost:5173 → "Crear cuenta" la primera vez
```

Y la app del celular:

```bash
cp apps/mobile/.env.example apps/mobile/.env   # poné la IP de tu compu si usás el celular
npm run dev:mobile                             # abre Expo: "w" para web, o escaneá el QR con Expo Go
```

### Primeros datos
Lo más simple es el panel web: crear la cuenta, el campo, y dibujar o importar los lotes. También se puede por la API, por ejemplo:

```bash
# 1. Crear la empresa y el usuario dueño (devuelve un token)
curl -X POST localhost:3000/auth/registro -H 'content-type: application/json' \
  -d '{"empresa":"Mi Campo SA","nombre":"Juan","email":"juan@micampo.com","password":"cambiar123"}'

TOKEN=...   # el token que devolvió

# 2. Un campo, un lote (contorno GeoJSON) y la campaña
curl -X POST localhost:3000/establecimientos -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"nombre":"La Aurora","localidad":"San Francisco","provincia":"Córdoba"}'
curl -X POST localhost:3000/lotes -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"establecimiento_id":"<id>","nombre":"Lote 1","superficie_manual_ha":120}'
curl -X POST localhost:3000/campanias -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"nombre":"2026/27","fecha_inicio":"2026-07-01","fecha_fin":"2027-06-30"}'
```

## Tests

```bash
# Necesita una base PostGIS vacía (¡los tests la borran!)
TEST_DATABASE_URL=postgres://campolisto:campolisto@localhost:5432/campolisto_test npm test
npm run typecheck
```

GitHub Actions corre typecheck, tests y build en cada pull request (`.github/workflows/ci.yml`).

## API

Todas las rutas (menos registro y login) necesitan `Authorization: Bearer <token>` y solo ven datos de la empresa del usuario.

| Método | Ruta | Qué hace |
|---|---|---|
| POST | `/auth/registro` | Crea empresa + usuario dueño |
| POST | `/auth/login` | Devuelve token (30 días) |
| GET | `/auth/yo` | Datos del usuario |
| GET/POST | `/usuarios` | Usuarios de la empresa (solo dueño) |
| GET/POST/PUT/DELETE | `/establecimientos`, `/campanias`, `/insumos`, `/cultivos-lote` | ABM de datos maestros |
| GET/POST/PUT/DELETE | `/lotes` | Lotes con contorno GeoJSON y superficie calculada |
| GET | `/lotes.geojson` | Todos los lotes como FeatureCollection para mapas |
| GET | `/labores`, `/lluvias` | Consultas |
| GET/POST/DELETE | `/depositos` | Depósitos (no se borra uno con stock) |
| GET | `/stock`, `/stock/movimientos` | Existencias por insumo y depósito, y movimientos |
| POST | `/stock/ingresos`, `/stock/transferencias`, `/stock/ajustes` | Movimientos de stock |
| DELETE | `/stock/grupos/:id` | Anula un remito, transferencia o ajuste completo |
| GET/POST/PUT | `/ordenes`, `/ordenes/:id` | Órdenes de trabajo con avance y labores realizadas |
| POST | `/ordenes/:id/anular` | Anula una orden |
| GET | `/monitoreos` | Monitoreos (filtros por lote, campaña y tipo de hallazgo); se cargan por `/sync` |
| PUT | `/archivos/:id?entidad=&entidad_id=&nombre=` | Sube una foto o PDF (cuerpo = el archivo; reintentable) |
| GET | `/archivos?entidad=&entidad_id=`, `/archivos/:id` | Lista y descarga adjuntos |
| GET | `/lotes/:id/ficha?campania_id=` | Ficha histórica del lote con costos |
| GET | `/reportes/margen-bruto?campania_id=&cultivo=&siembra=` | Margen por lote en USD y qq/ha, con rinde de indiferencia |
| POST | `/sync` | Sube labores y lluvias hechas offline |
| GET | `/sync?desde=` | Baja cambios desde la última sincronización |
| GET | `/reportes/margen-bruto?campania_id=` | Margen bruto por lote (USD) |
| GET | `/reportes/lluvias?establecimiento_id=&desde=&hasta=` | Lluvia acumulada por mes |

Modificar datos maestros: dueño y encargado. Cargar labores y lluvias: dueño, encargado y operario. El asesor solo consulta.

## Cómo funciona la sincronización

Ver [`docs/arquitectura.md`](docs/arquitectura.md). En corto: cada registro cargado en el campo nace con un UUID generado en el teléfono, se guarda localmente y se reenvía hasta que el servidor lo confirma. Si el mismo registro se editó en dos lugares, gana el cambio más reciente.

### Mapas base
El panel usa imágenes satelitales de Esri World Imagery y calles de OpenStreetMap, sin clave. Sirven para desarrollo; para producción conviene un proveedor con cuenta y clave (Esri, MapTiler o similar), según sus condiciones de uso.

## Próximos pasos
- Cotización del dólar y precios de granos automáticos para el margen (falta elegir la fuente de datos).
- Fotos también en labores desde la app (la API ya las acepta).
- Aviso de superposición entre lotes.
- Pantalla de labores y reporte de margen bruto en el panel web.
- Stock de insumos (entradas por remito y consumo por labor).
- Fotos en labores y recorridas.
- Imágenes satelitales (NDVI, Sentinel-2) y pronóstico por lote.
