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
    assert.deepEqual(r1.body.aceptados, { labores: [laborId], lluvias: [lluviaId] });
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
