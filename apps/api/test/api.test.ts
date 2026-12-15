/**
 * Tests de punta a punta contra una base PostgreSQL + PostGIS real.
 * Usa TEST_DATABASE_URL (o DATABASE_URL). ¡Borra todos los datos de esa base!
 */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { construirApp } from "../src/app.js";
import { crearDb, type Sql } from "../src/db.js";
import { migrar } from "../src/migrate.js";

const url = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
if (!url) throw new Error("Definí TEST_DATABASE_URL para correr los tests");

let sql: Sql;
let app: FastifyInstance;

// Lote de ~100 ha cerca de San Francisco (Córdoba): 1000 m x 1000 m aprox.
const LOTE_100HA = {
  type: "Polygon" as const,
  coordinates: [
    [
      [-62.1, -31.4],
      [-62.08946, -31.4],
      [-62.08946, -31.40902],
      [-62.1, -31.40902],
      [-62.1, -31.4],
    ],
  ],
};

async function pedir(metodo: "GET" | "POST" | "PUT" | "DELETE", ruta: string, token?: string, body?: unknown) {
  const r = await app.inject({
    method: metodo,
    url: ruta,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    payload: body as object | undefined,
  });
  return { status: r.statusCode, body: r.body ? r.json() : undefined };
}

async function registrar(empresa: string) {
  const r = await pedir("POST", "/auth/registro", undefined, {
    empresa,
    nombre: "Juan Pérez",
    email: `${randomUUID()}@ejemplo.com`,
    password: "secreto123",
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.token as string;
}

before(async () => {
  sql = crearDb(url);
  await sql`DROP SCHEMA public CASCADE`;
  await sql`CREATE SCHEMA public`;
  await migrar(sql, () => {});
  app = await construirApp({ databaseUrl: url, jwtSecret: "test", port: 0, corsOrigins: [] }, sql, { logger: false });
});

after(async () => {
  await app?.close();
  await sql?.end();
});

describe("CampoListo API", () => {
  let token: string;
  let estId: string;
  let loteId: string;
  let campId: string;
  let insumoId: string;

  it("registra una empresa y hace login", async () => {
    const email = `${randomUUID()}@ejemplo.com`;
    const reg = await pedir("POST", "/auth/registro", undefined, {
      empresa: "La Esperanza SA", nombre: "Ana", email, password: "secreto123",
    });
    assert.equal(reg.status, 201);
    const mal = await pedir("POST", "/auth/login", undefined, { email, password: "otra-cosa" });
    assert.equal(mal.status, 401);
    const ok = await pedir("POST", "/auth/login", undefined, { email: email.toUpperCase(), password: "secreto123" });
    assert.equal(ok.status, 200);
    token = ok.body.token;
    const yo = await pedir("GET", "/auth/yo", token);
    assert.equal(yo.body.empresa, "La Esperanza SA");
    assert.equal(yo.body.rol, "dueno");
  });

  it("rechaza pedidos sin token", async () => {
    assert.equal((await pedir("GET", "/lotes")).status, 401);
  });

  it("crea establecimiento, lote con contorno y calcula la superficie", async () => {
    const est = await pedir("POST", "/establecimientos", token, { nombre: "El Ombú", localidad: "San Francisco", provincia: "Córdoba" });
    assert.equal(est.status, 201);
    estId = est.body.id;

    const lote = await pedir("POST", "/lotes", token, { establecimiento_id: estId, nombre: "Lote 1", geometria: LOTE_100HA });
    assert.equal(lote.status, 201, JSON.stringify(lote.body));
    loteId = lote.body.id;
    assert.ok(Math.abs(lote.body.superficie_ha - 100) < 1, `superficie ${lote.body.superficie_ha}`);
    assert.equal(lote.body.geometria.type, "MultiPolygon");

    const manual = await pedir("POST", "/lotes", token, { establecimiento_id: estId, nombre: "Lote 2", superficie_manual_ha: 45.5 });
    assert.equal(manual.body.superficie_ha, 45.5);

    const geo = await pedir("GET", "/lotes.geojson", token);
    assert.equal(geo.body.features.length, 1);
  });

  it("aísla los datos entre empresas", async () => {
    const otro = await registrar("Otra empresa");
    assert.equal((await pedir("GET", `/lotes/${loteId}`, otro)).status, 404);
    assert.equal((await pedir("GET", "/lotes", otro)).body.length, 0);
    const r = await pedir("POST", "/lotes", otro, { establecimiento_id: estId, nombre: "Intruso", superficie_manual_ha: 1 });
    assert.equal(r.status, 422);
  });

  it("crea campaña, insumo y cultivo", async () => {
    const c = await pedir("POST", "/campanias", token, { nombre: "2026/27", fecha_inicio: "2026-07-01", fecha_fin: "2027-06-30" });
    assert.equal(c.status, 201);
    assert.equal(c.body.fecha_inicio, "2026-07-01");
    campId = c.body.id;
    const i = await pedir("POST", "/insumos", token, { nombre: "Glifosato 66%", tipo: "fitosanitario", unidad: "l", precio_usd: 5 });
    insumoId = i.body.id;
    const cl = await pedir("POST", "/cultivos-lote", token, {
      campania_id: campId, lote_id: loteId, cultivo: "soja", rendimiento_estimado_t_ha: 3.5, precio_esperado_usd_t: 300,
    });
    assert.equal(cl.status, 201, JSON.stringify(cl.body));
  });

  it("sincroniza labores y lluvias cargadas offline (idempotente y last-write-wins)", async () => {
    const laborId = randomUUID();
    const lluviaId = randomUUID();
    const labor = {
      id: laborId, lote_id: loteId, campania_id: campId, tipo: "pulverizacion", fecha: "2026-11-20",
      costo_usd_ha: 10, insumos: [{ insumo_id: insumoId, dosis_por_ha: 2 }],
      ubicacion: { type: "Point", coordinates: [-62.095, -31.405] },
      modificado_en: "2026-11-20T10:00:00-03:00",
    };
    const push = {
      labores: [labor, { id: randomUUID(), lote_id: randomUUID(), tipo: "siembra", fecha: "2026-11-01", modificado_en: "2026-11-01T10:00:00Z" }, { basura: true }],
      lluvias: [{ id: lluviaId, establecimiento_id: estId, fecha: "2026-11-21", mm: 35, modificado_en: "2026-11-21T08:00:00-03:00" }],
    };
    const r1 = await pedir("POST", "/sync", token, push);
    assert.equal(r1.status, 200, JSON.stringify(r1.body));
    assert.deepEqual(r1.body.aceptados, { labores: [laborId], lluvias: [lluviaId], monitoreos: [] });
    assert.equal(r1.body.rechazados.length, 2);

    // Reenvío idéntico: se acepta sin duplicar
    const r2 = await pedir("POST", "/sync", token, { labores: [labor] });
    assert.deepEqual(r2.body.aceptados.labores, [laborId]);

    // Un cambio más viejo se descarta
    const viejo = { ...labor, costo_usd_ha: 999, modificado_en: "2026-11-19T10:00:00-03:00" };
    const r3 = await pedir("POST", "/sync", token, { labores: [viejo] });
    assert.deepEqual(r3.body.descartados.labores, [laborId]);

    const lista = await pedir("GET", `/labores?lote_id=${loteId}`, token);
    assert.equal(lista.body.length, 1);
    assert.equal(lista.body[0].costo_usd_ha, 10);
    assert.equal(lista.body[0].insumos[0].dosis_por_ha, 2);
    assert.equal(lista.body[0].fecha, "2026-11-20");
  });

  it("baja cambios incrementales, incluidos los borrados", async () => {
    const inicial = await pedir("GET", "/sync", token);
    assert.equal(inicial.status, 200);
    assert.equal(inicial.body.lotes.length, 2);
    assert.equal(inicial.body.labores.length, 1);
    assert.equal(inicial.body.lluvias.length, 1);
    const desde = inicial.body.servidor_ahora;

    const lluvia = inicial.body.lluvias[0];
    await pedir("POST", "/sync", token, {
      lluvias: [{ ...lluvia, observaciones: "Borrada", eliminado: true, modificado_en: new Date().toISOString() }],
    });
    const inc = await pedir("GET", `/sync?desde=${encodeURIComponent(desde)}`, token);
    const borrada = inc.body.lluvias.find((l: { id: string }) => l.id === lluvia.id);
    assert.ok(borrada?.eliminado_en, "la lluvia borrada debe venir con eliminado_en");
  });

  it("calcula el margen bruto por lote", async () => {
    const r = await pedir("GET", `/reportes/margen-bruto?campania_id=${campId}`, token);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const l = r.body.lotes.find((x: { lote_id: string }) => x.lote_id === loteId);
    const ha = l.superficie_ha;
    // labores: 10 USD/ha; insumos: 2 l/ha × 5 USD = 10 USD/ha; ingreso: 3.5 t × 300 = 1050 USD/ha
    assert.ok(Math.abs(l.costo_labores_usd - 10 * ha) < 0.05);
    assert.ok(Math.abs(l.costo_insumos_usd - 10 * ha) < 0.05);
    assert.ok(Math.abs(l.ingreso_usd - 1050 * ha) < 0.5);
    assert.ok(Math.abs(l.margen_usd_ha - 1030) < 0.05, `margen/ha ${l.margen_usd_ha}`);
  });

  it("los operarios cargan labores pero no editan lotes", async () => {
    const email = `${randomUUID()}@ejemplo.com`;
    const alta = await pedir("POST", "/usuarios", token, { nombre: "Pedro", email, password: "operario123", rol: "operario" });
    assert.equal(alta.status, 201);
    const op = (await pedir("POST", "/auth/login", undefined, { email, password: "operario123" })).body.token;
    assert.equal((await pedir("POST", "/lotes", op, { establecimiento_id: estId, nombre: "X", superficie_manual_ha: 1 })).status, 403);
    const s = await pedir("POST", "/sync", op, {
      labores: [{ id: randomUUID(), lote_id: loteId, tipo: "monitoreo", fecha: "2026-12-01", modificado_en: new Date().toISOString() }],
    });
    assert.equal(s.body.aceptados.labores.length, 1);
  });
});

describe("Tenencia, stock e órdenes de trabajo", () => {
  let token: string;
  let estId: string;
  let lote1: string;
  let lote2: string;
  let campId: string;
  let glifo: string;
  let urea: string;
  let galpon: string;
  let campo: string;

  const saldo = async (insumo: string, deposito: string) => {
    const r = await pedir("GET", `/stock?insumo_id=${insumo}&deposito_id=${deposito}`, token);
    return r.body[0]?.cantidad ?? 0;
  };

  before(async () => {
    token = await registrar("Stock SA");
    estId = (await pedir("POST", "/establecimientos", token, { nombre: "Don Pedro" })).body.id;
    lote1 = (await pedir("POST", "/lotes", token, { establecimiento_id: estId, nombre: "L1", superficie_manual_ha: 50 })).body.id;
    lote2 = (await pedir("POST", "/lotes", token, { establecimiento_id: estId, nombre: "L2", superficie_manual_ha: 30 })).body.id;
    campId = (await pedir("POST", "/campanias", token, { nombre: "2026/27", fecha_inicio: "2026-07-01", fecha_fin: "2027-06-30" })).body.id;
    glifo = (await pedir("POST", "/insumos", token, { nombre: "Glifosato", tipo: "fitosanitario", unidad: "l", precio_usd: 4 })).body.id;
    urea = (await pedir("POST", "/insumos", token, { nombre: "Urea", tipo: "fertilizante", unidad: "kg", precio_usd: 0.6 })).body.id;
    galpon = (await pedir("POST", "/depositos", token, { nombre: "Galpón central", establecimiento_id: estId })).body.id;
    campo = (await pedir("POST", "/depositos", token, { nombre: "Tanque lote" })).body.id;
  });

  it("guarda propietario y condición del lote, y cultivo de 2da", async () => {
    const r = await pedir("PUT", `/lotes/${lote2}`, token, {
      establecimiento_id: estId, nombre: "L2", superficie_manual_ha: 30, propietario: "Familia Gómez", condicion: "arrendado",
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.condicion, "arrendado");
    assert.equal(r.body.propietario, "Familia Gómez");
    const c = await pedir("POST", "/cultivos-lote", token, { campania_id: campId, lote_id: lote2, cultivo: "soja", siembra: "segunda" });
    assert.equal(c.body.siembra, "segunda");
  });

  it("ingresa por remito y calcula el costo promedio ponderado", async () => {
    const r1 = await pedir("POST", "/stock/ingresos", token, {
      fecha: "2026-11-01", deposito_id: galpon, proveedor: "Agro SRL", comprobante: "R-0001-123",
      items: [{ insumo_id: glifo, cantidad: 100, precio_usd: 4 }, { insumo_id: urea, cantidad: 1000, precio_usd: 0.5 }],
    });
    assert.equal(r1.status, 201, JSON.stringify(r1.body));
    await pedir("POST", "/stock/ingresos", token, { fecha: "2026-11-10", deposito_id: galpon, items: [{ insumo_id: glifo, cantidad: 100, precio_usd: 5 }] });
    assert.equal(await saldo(glifo, galpon), 200);
    const ins = (await pedir("GET", `/insumos/${glifo}`, token)).body;
    assert.equal(ins.costo_promedio_usd, 4.5);
  });

  it("transfiere entre depósitos y ajusta inventario", async () => {
    const t = await pedir("POST", "/stock/transferencias", token, {
      fecha: "2026-11-12", origen_id: galpon, destino_id: campo, items: [{ insumo_id: glifo, cantidad: 40 }],
    });
    assert.equal(t.status, 201);
    assert.equal(await saldo(glifo, galpon), 160);
    assert.equal(await saldo(glifo, campo), 40);
    const mal = await pedir("POST", "/stock/transferencias", token, { fecha: "2026-11-12", origen_id: galpon, destino_id: galpon, items: [{ insumo_id: glifo, cantidad: 1 }] });
    assert.equal(mal.status, 400);
    await pedir("POST", "/stock/ajustes", token, { fecha: "2026-11-13", deposito_id: galpon, insumo_id: glifo, cantidad: -2, observaciones: "Bidón roto" });
    assert.equal(await saldo(glifo, galpon), 158);
  });

  it("descuenta stock al cargar una labor, y lo corrige al editarla o borrarla", async () => {
    const labor = {
      id: randomUUID(), lote_id: lote1, campania_id: campId, tipo: "pulverizacion", fecha: "2026-11-20",
      deposito_id: campo, insumos: [{ insumo_id: glifo, dosis_por_ha: 0.5 }], modificado_en: "2026-11-20T10:00:00Z",
    };
    await pedir("POST", "/sync", token, { labores: [labor] });
    assert.equal(await saldo(glifo, campo), 15); // 40 − 0,5 × 50 ha
    await pedir("POST", "/sync", token, { labores: [{ ...labor, superficie_ha: 20, modificado_en: "2026-11-20T11:00:00Z" }] });
    assert.equal(await saldo(glifo, campo), 30); // 40 − 0,5 × 20 ha
    await pedir("POST", "/sync", token, { labores: [{ ...labor, eliminado: true, modificado_en: "2026-11-20T12:00:00Z" }] });
    assert.equal(await saldo(glifo, campo), 40);
    const movs = (await pedir("GET", `/stock/movimientos?insumo_id=${glifo}`, token)).body;
    assert.ok(movs.every((m: { tipo: string }) => m.tipo !== "consumo"));
  });

  it("no deja anular consumos como si fueran remitos", async () => {
    const id = randomUUID();
    await pedir("POST", "/sync", token, {
      labores: [{ id, lote_id: lote1, tipo: "fertilizacion", fecha: "2026-11-21", deposito_id: galpon, insumos: [{ insumo_id: urea, dosis_por_ha: 100 }], modificado_en: new Date().toISOString() }],
    });
    const r = await pedir("DELETE", `/stock/grupos/${id}`, token);
    assert.equal(r.status, 409);
  });

  let ordenId: string;
  it("crea una orden de trabajo con totales de insumos", async () => {
    const r = await pedir("POST", "/ordenes", token, {
      tipo: "pulverizacion", fecha: "2026-12-01", campania_id: campId, deposito_id: galpon, contratista: "Servicios Pérez",
      costo_usd_ha: 8, instrucciones: "Viento menor a 15 km/h",
      lotes: [{ lote_id: lote1 }, { lote_id: lote2 }],
      insumos: [{ insumo_id: glifo, dosis_por_ha: 2 }],
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    ordenId = r.body.id;
    assert.equal(r.body.numero, 1);
    assert.equal(r.body.estado, "pendiente");
    assert.equal(r.body.superficie_ha, 80);
    assert.equal(r.body.insumos[0].total, 160); // 2 l × 80 ha
    const otra = await pedir("POST", "/ordenes", token, { tipo: "siembra", fecha: "2026-12-02", lotes: [{ lote_id: lote1 }] });
    assert.equal(otra.body.numero, 2);
  });

  it("marca avance con las labores realizadas y compara con lo programado", async () => {
    await pedir("POST", "/sync", token, {
      labores: [{
        id: randomUUID(), lote_id: lote1, tipo: "pulverizacion", fecha: "2026-12-02", orden_id: ordenId, deposito_id: galpon,
        insumos: [{ insumo_id: glifo, dosis_por_ha: 2.2 }], modificado_en: new Date().toISOString(),
      }],
    });
    const d = await pedir("GET", `/ordenes/${ordenId}`, token);
    assert.equal(d.body.estado, "en_curso");
    assert.equal(d.body.avance_pct, 63); // 50 de 80 ha
    assert.equal(d.body.labores.length, 1);
    assert.equal(d.body.labores[0].insumos[0].dosis_por_ha, 2.2);
    const abiertas = await pedir("GET", "/ordenes?estado=abiertas", token);
    assert.equal(abiertas.body.length, 2);
    const anulada = await pedir("POST", `/ordenes/${ordenId}/anular`, token);
    assert.equal(anulada.body.estado, "anulada");
  });

  it("la sincronización baja depósitos, órdenes y stock", async () => {
    const r = await pedir("GET", "/sync", token);
    assert.equal(r.body.depositos.length, 2);
    assert.equal(r.body.ordenes.length, 2);
    assert.ok(r.body.stock.length >= 2);
    assert.ok(r.body.labores.some((l: { orden_id: string | null }) => l.orden_id === ordenId));
  });

  it("aísla stock y órdenes entre empresas", async () => {
    const otro = await registrar("Ajena SA");
    assert.equal((await pedir("GET", "/stock", otro)).body.length, 0);
    assert.equal((await pedir("GET", `/ordenes/${ordenId}`, otro)).status, 404);
    const r = await pedir("POST", "/stock/ingresos", otro, { fecha: "2026-11-01", deposito_id: galpon, items: [{ insumo_id: glifo, cantidad: 1 }] });
    assert.equal(r.status, 422);
  });
});

describe("Monitoreo, adjuntos, ficha del lote y margen", () => {
  let token: string;
  let est: string;
  let lote: string;
  let camp: string;
  let insumo: string;
  const monId = randomUUID();

  before(async () => {
    token = await registrar("Monitoreo SA");
    est = (await pedir("POST", "/establecimientos", token, { nombre: "La Paz" })).body.id;
    lote = (await pedir("POST", "/lotes", token, { establecimiento_id: est, nombre: "Lote 7", superficie_manual_ha: 100 })).body.id;
    camp = (await pedir("POST", "/campanias", token, { nombre: "2026/27", fecha_inicio: "2026-07-01", fecha_fin: "2027-06-30" })).body.id;
    insumo = (await pedir("POST", "/insumos", token, { nombre: "Atrazina", tipo: "fitosanitario", unidad: "kg", precio_usd: 6 })).body.id;
    await pedir("POST", "/cultivos-lote", token, { campania_id: camp, lote_id: lote, cultivo: "Maíz", siembra: "primera", rendimiento_estimado_t_ha: 9, precio_esperado_usd_t: 180 });
  });

  it("sincroniza monitoreos con hallazgos", async () => {
    const r = await pedir("POST", "/sync", token, {
      monitoreos: [
        {
          id: monId, lote_id: lote, campania_id: camp, fecha: "2026-12-10", estado_fenologico: "V6",
          hallazgos: [
            { tipo: "maleza", nombre: "Rama negra", intensidad: "alta" },
            { tipo: "plaga", nombre: "Cogollero", intensidad: "media", notas: "15% plantas con daño" },
          ],
          ubicacion: { type: "Point", coordinates: [-62.09, -31.40] },
          modificado_en: "2026-12-10T10:00:00Z",
        },
        { id: randomUUID(), lote_id: lote, fecha: "2026-12-10", hallazgos: [{ tipo: "hongo", nombre: "x", intensidad: "alta" }], modificado_en: "2026-12-10T10:00:00Z" },
      ],
    });
    assert.deepEqual(r.body.aceptados.monitoreos, [monId]);
    assert.equal(r.body.rechazados.length, 1);
    const lista = await pedir("GET", `/monitoreos?lote_id=${lote}&tipo=plaga`, token);
    assert.equal(lista.body.length, 1);
    assert.equal(lista.body[0].hallazgos[1].nombre, "Cogollero");
    const pull = await pedir("GET", "/sync", token);
    assert.equal(pull.body.monitoreos.length, 1);
  });

  it("sube fotos sin duplicar, las lista, las devuelve y las borra", async () => {
    const fotoId = randomUUID();
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9]);
    const subir = (id: string, tipo = "image/jpeg", entidad_id = monId) =>
      app.inject({
        method: "PUT",
        url: `/archivos/${id}?entidad=monitoreo&entidad_id=${entidad_id}&nombre=foto.jpg`,
        headers: { authorization: `Bearer ${token}`, "content-type": tipo },
        payload: jpg,
      });
    assert.equal((await subir(fotoId)).statusCode, 201);
    assert.equal((await subir(fotoId)).statusCode, 200); // reintento
    assert.equal((await subir(randomUUID(), "text/plain")).statusCode, 415);
    assert.equal((await subir(randomUUID(), "image/jpeg", randomUUID())).statusCode, 422);
    const lista = await pedir("GET", `/archivos?entidad=monitoreo&entidad_id=${monId}`, token);
    assert.equal(lista.body.length, 1);
    const bajada = await app.inject({ method: "GET", url: `/archivos/${fotoId}`, headers: { authorization: `Bearer ${token}` } });
    assert.equal(bajada.headers["content-type"], "image/jpeg");
    assert.deepEqual(bajada.rawPayload, jpg);
    const otro = await registrar("Curiosa SA");
    assert.equal((await app.inject({ method: "GET", url: `/archivos/${fotoId}`, headers: { authorization: `Bearer ${otro}` } })).statusCode, 404);
    assert.equal((await pedir("GET", "/monitoreos", token)).body[0].cantidad_fotos, 1);
    assert.equal((await pedir("DELETE", `/archivos/${fotoId}`, token)).status, 204);
  });

  it("arma la ficha del lote con costos separados por origen", async () => {
    await pedir("POST", "/sync", token, {
      labores: [
        { id: randomUUID(), lote_id: lote, campania_id: camp, tipo: "pulverizacion", fecha: "2026-11-01", contratista: "Pérez", costo_usd_ha: 10,
          insumos: [{ insumo_id: insumo, dosis_por_ha: 2 }], modificado_en: new Date().toISOString() },
        { id: randomUUID(), lote_id: lote, campania_id: camp, tipo: "siembra", fecha: "2026-10-01", costo_usd_ha: 30, superficie_ha: 50,
          modificado_en: new Date().toISOString() },
      ],
      lluvias: [{ id: randomUUID(), establecimiento_id: est, fecha: "2026-11-15", mm: 42, modificado_en: new Date().toISOString() }],
    });
    const f = await pedir("GET", `/lotes/${lote}/ficha?campania_id=${camp}`, token);
    assert.equal(f.status, 200, JSON.stringify(f.body));
    assert.equal(f.body.labores.length, 2);
    assert.equal(f.body.labores[0].tipo, "siembra"); // orden cronológico
    assert.equal(f.body.monitoreos.length, 1);
    assert.equal(f.body.costos.insumos_usd, 1200); // 2 kg × 6 USD × 100 ha
    assert.equal(f.body.costos.labores_contratistas_usd, 1000);
    assert.equal(f.body.costos.labores_propias_usd, 1500); // 30 USD × 50 ha
    assert.equal(f.body.costos.total_usd_ha, 37);
    assert.equal(f.body.lluvias.total_mm, 42);
  });

  it("expresa el margen en quintales y filtra por cultivo", async () => {
    const r = await pedir("GET", `/reportes/margen-bruto?campania_id=${camp}&cultivo=maíz`, token);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const l = r.body.lotes[0];
    // ingreso 9 t × 180 USD = 1620 USD/ha; costo 37 USD/ha → margen 1583 USD/ha = 87,94 qq/ha
    assert.equal(l.margen_usd_ha, 1583);
    assert.equal(l.margen_qq_ha, 87.94);
    assert.equal(l.rinde_indiferencia_qq_ha, 2.06);
    const nada = await pedir("GET", `/reportes/margen-bruto?campania_id=${camp}&cultivo=soja`, token);
    assert.equal(nada.body.lotes.length, 0);
  });
});
