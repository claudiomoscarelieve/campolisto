/**
 * Monitoreos (recorridas): se cargan desde la app por /sync; acá se consultan.
 */
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { autenticar } from "../auth.js";
import type { Sql } from "../db.js";

export function columnasMonitoreo(sql: Sql) {
  return sql`
    m.id, m.lote_id, m.campania_id, to_char(m.fecha, 'YYYY-MM-DD') AS fecha, m.estado_fenologico, m.hallazgos,
    m.observaciones, ST_AsGeoJSON(m.ubicacion)::json AS ubicacion, m.creado_por, m.modificado_en,
    m.actualizado_en, m.eliminado_en,
    (SELECT COUNT(*)::int FROM archivos a WHERE a.entidad = 'monitoreo' AND a.entidad_id = m.id) AS cantidad_fotos`;
}

export async function rutasMonitoreos(app: FastifyInstance, sql: Sql) {
  app.get("/monitoreos", { preHandler: autenticar }, async (req) => {
    const q = z
      .object({ lote_id: z.string().uuid().optional(), campania_id: z.string().uuid().optional(), tipo: z.string().optional() })
      .parse(req.query);
    return sql`
      SELECT ${columnasMonitoreo(sql)}, lo.nombre AS lote, u.nombre AS cargado_por
      FROM monitoreos m JOIN lotes lo ON lo.id = m.lote_id LEFT JOIN usuarios u ON u.id = m.creado_por
      WHERE m.empresa_id = ${req.user.empresa_id} AND m.eliminado_en IS NULL
      ${q.lote_id ? sql`AND m.lote_id = ${q.lote_id}` : sql``}
      ${q.campania_id ? sql`AND m.campania_id = ${q.campania_id}` : sql``}
      ${q.tipo ? sql`AND m.hallazgos @> ${sql.json([{ tipo: q.tipo }])}` : sql``}
      ORDER BY m.fecha DESC, m.modificado_en DESC`;
  });
}
