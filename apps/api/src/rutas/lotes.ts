/**
 * Lotes con contorno georreferenciado (GeoJSON). La superficie se calcula en la base
 * con PostGIS; si no hay contorno se usa la superficie cargada a mano.
 */
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { LoteInput, type PoligonoGeoJSON } from "@campolisto/shared";
import { autenticar, exigirRol, ROLES_GESTION } from "../auth.js";
import type { Sql } from "../db.js";
import { HttpError } from "../errores.js";
import { verificarPertenencia } from "../pertenencia.js";

const IdParam = z.object({ id: z.string().uuid() });

export function columnasLote(sql: Sql) {
  return sql`
    l.id, l.establecimiento_id, l.nombre, l.propietario, l.condicion, l.superficie_manual_ha, l.superficie_calc_ha,
    COALESCE(l.superficie_calc_ha, l.superficie_manual_ha) AS superficie_ha,
    ST_AsGeoJSON(l.geometria, 7)::json AS geometria,
    l.actualizado_en, l.eliminado_en`;
}

/** GeoJSON -> MultiPolygon válido en WGS84 (corrige contornos con autointersecciones). */
function geometriaSql(sql: Sql, g: PoligonoGeoJSON | null | undefined) {
  if (!g) return sql`NULL`;
  return sql`ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(g)}), 4326)), 3))`;
}

export async function rutasLotes(app: FastifyInstance, sql: Sql) {
  app.get("/lotes", { preHandler: autenticar }, async (req) => {
    const { establecimiento_id } = z.object({ establecimiento_id: z.string().uuid().optional() }).parse(req.query);
    return sql`
      SELECT ${columnasLote(sql)} FROM lotes l
      WHERE l.empresa_id = ${req.user.empresa_id} AND l.eliminado_en IS NULL
      ${establecimiento_id ? sql`AND l.establecimiento_id = ${establecimiento_id}` : sql``}
      ORDER BY l.nombre`;
  });

  /** Todos los lotes como FeatureCollection, listo para pintar en un mapa. */
  app.get("/lotes.geojson", { preHandler: autenticar }, async (req) => {
    const filas = await sql<{ id: string; nombre: string; superficie_ha: number | null; establecimiento_id: string; geometria: unknown }[]>`
      SELECT ${columnasLote(sql)} FROM lotes l
      WHERE l.empresa_id = ${req.user.empresa_id} AND l.eliminado_en IS NULL AND l.geometria IS NOT NULL`;
    return {
      type: "FeatureCollection",
      features: filas.map((f) => ({
        type: "Feature",
        id: f.id,
        geometry: f.geometria,
        properties: { nombre: f.nombre, superficie_ha: f.superficie_ha, establecimiento_id: f.establecimiento_id },
      })),
    };
  });

  app.get("/lotes/:id", { preHandler: autenticar }, async (req) => {
    const { id } = IdParam.parse(req.params);
    const [lote] = await sql`
      SELECT ${columnasLote(sql)} FROM lotes l
      WHERE l.id = ${id} AND l.empresa_id = ${req.user.empresa_id} AND l.eliminado_en IS NULL`;
    if (!lote) throw new HttpError(404, "Lote no encontrado");
    return lote;
  });

  app.post("/lotes", { preHandler: exigirRol(...ROLES_GESTION) }, async (req, rep) => {
    const d = LoteInput.parse(req.body);
    await verificarPertenencia(sql, "establecimientos", d.establecimiento_id, req.user.empresa_id, "establecimiento_id");
    const [lote] = await sql`
      WITH nuevo AS (
        INSERT INTO lotes (id, empresa_id, establecimiento_id, nombre, superficie_manual_ha, geometria, propietario, condicion)
        VALUES (${d.id ?? sql`gen_random_uuid()`}, ${req.user.empresa_id}, ${d.establecimiento_id}, ${d.nombre},
                ${d.superficie_manual_ha ?? null}, ${geometriaSql(sql, d.geometria)}, ${d.propietario ?? null},
                ${d.condicion ?? "propio"})
        RETURNING *
      )
      SELECT ${columnasLote(sql)} FROM nuevo l`;
    return rep.code(201).send(lote);
  });

  app.put("/lotes/:id", { preHandler: exigirRol(...ROLES_GESTION) }, async (req) => {
    const { id } = IdParam.parse(req.params);
    const d = LoteInput.parse(req.body);
    await verificarPertenencia(sql, "establecimientos", d.establecimiento_id, req.user.empresa_id, "establecimiento_id");
    const [lote] = await sql`
      WITH act AS (
        UPDATE lotes SET
          establecimiento_id = ${d.establecimiento_id},
          nombre = ${d.nombre},
          superficie_manual_ha = ${d.superficie_manual_ha ?? null},
          geometria = ${geometriaSql(sql, d.geometria)},
          propietario = ${d.propietario ?? null},
          condicion = ${d.condicion ?? sql`condicion`}
        WHERE id = ${id} AND empresa_id = ${req.user.empresa_id} AND eliminado_en IS NULL
        RETURNING *
      )
      SELECT ${columnasLote(sql)} FROM act l`;
    if (!lote) throw new HttpError(404, "Lote no encontrado");
    return lote;
  });

  app.delete("/lotes/:id", { preHandler: exigirRol(...ROLES_GESTION) }, async (req, rep) => {
    const { id } = IdParam.parse(req.params);
    const [b] = await sql`
      UPDATE lotes SET eliminado_en = now()
      WHERE id = ${id} AND empresa_id = ${req.user.empresa_id} AND eliminado_en IS NULL RETURNING id`;
    if (!b) throw new HttpError(404, "Lote no encontrado");
    return rep.code(204).send();
  });
}
