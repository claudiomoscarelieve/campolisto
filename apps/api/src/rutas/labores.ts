/**
 * Consulta de labores y lluvias (la carga y edición se hace por /sync, también desde la web).
 */
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { autenticar } from "../auth.js";
import type { Sql } from "../db.js";

export async function rutasLabores(app: FastifyInstance, sql: Sql) {
  app.get("/labores", { preHandler: autenticar }, async (req) => {
    const q = z
      .object({ lote_id: z.string().uuid().optional(), campania_id: z.string().uuid().optional() })
      .parse(req.query);
    return sql`
      SELECT l.id, l.lote_id, lo.nombre AS lote, l.campania_id, l.tipo, l.fecha, l.superficie_ha, l.contratista,
             l.costo_usd_ha, l.observaciones, ST_AsGeoJSON(l.ubicacion)::json AS ubicacion, l.modificado_en,
             l.deposito_id, l.orden_id,
             u.nombre AS cargado_por,
             COALESCE((SELECT json_agg(json_build_object('insumo_id', li.insumo_id, 'insumo', i.nombre,
                                                         'dosis_por_ha', li.dosis_por_ha, 'unidad', i.unidad))
                       FROM labor_insumos li JOIN insumos i ON i.id = li.insumo_id
                       WHERE li.labor_id = l.id), '[]'::json) AS insumos
      FROM labores l
      JOIN lotes lo ON lo.id = l.lote_id
      LEFT JOIN usuarios u ON u.id = l.creado_por
      WHERE l.empresa_id = ${req.user.empresa_id} AND l.eliminado_en IS NULL
      ${q.lote_id ? sql`AND l.lote_id = ${q.lote_id}` : sql``}
      ${q.campania_id ? sql`AND l.campania_id = ${q.campania_id}` : sql``}
      ORDER BY l.fecha DESC, l.modificado_en DESC`;
  });

  app.get("/lluvias", { preHandler: autenticar }, async (req) => {
    const q = z.object({ establecimiento_id: z.string().uuid().optional() }).parse(req.query);
    return sql`
      SELECT id, establecimiento_id, fecha, mm, observaciones, modificado_en
      FROM lluvias
      WHERE empresa_id = ${req.user.empresa_id} AND eliminado_en IS NULL
      ${q.establecimiento_id ? sql`AND establecimiento_id = ${q.establecimiento_id}` : sql``}
      ORDER BY fecha DESC`;
  });
}
