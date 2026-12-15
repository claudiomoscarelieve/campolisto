/**
 * Ficha histórica de un lote en una campaña: cultivos, labores con su costo, monitoreos,
 * órdenes y lluvias, más el resumen de costos por hectárea separado por origen.
 */
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { autenticar } from "../auth.js";
import type { Sql } from "../db.js";
import { HttpError } from "../errores.js";
import { columnasLote } from "./lotes.js";
import { columnasMonitoreo } from "./monitoreos.js";

const r2 = (n: number) => Math.round(n * 100) / 100;

export async function rutasFicha(app: FastifyInstance, sql: Sql) {
  app.get("/lotes/:id/ficha", { preHandler: autenticar }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const { campania_id } = z.object({ campania_id: z.string().uuid() }).parse(req.query);
    const e = req.user.empresa_id;

    const [lote] = await sql<{ id: string; establecimiento_id: string; superficie_ha: number | null }[]>`
      SELECT ${columnasLote(sql)}, est.nombre AS establecimiento
      FROM lotes l JOIN establecimientos est ON est.id = l.establecimiento_id
      WHERE l.id = ${id} AND l.empresa_id = ${e} AND l.eliminado_en IS NULL`;
    if (!lote) throw new HttpError(404, "Lote no encontrado");
    const [campania] = await sql<{ id: string; nombre: string; fecha_inicio: string; fecha_fin: string }[]>`
      SELECT id, nombre, fecha_inicio, fecha_fin FROM campanias WHERE id = ${campania_id} AND empresa_id = ${e}`;
    if (!campania) throw new HttpError(404, "Campaña no encontrada");

    const [cultivos, labores, monitoreos, ordenes, lluvias] = await Promise.all([
      sql`SELECT * FROM cultivos_lote WHERE lote_id = ${id} AND campania_id = ${campania_id} AND eliminado_en IS NULL
          ORDER BY siembra, fecha_siembra NULLS LAST`,
      sql<{ superficie_trabajada_ha: number; costo_labor_usd: number; costo_insumos_usd: number; contratista: string | null }[]>`
        SELECT l.id, l.tipo, l.fecha, l.contratista, l.costo_usd_ha, l.observaciones, l.orden_id, o.numero AS orden_numero,
               u.nombre AS cargado_por,
               COALESCE(l.superficie_ha, ${lote.superficie_ha ?? 0}) AS superficie_trabajada_ha,
               round(COALESCE(l.costo_usd_ha, 0) * COALESCE(l.superficie_ha, ${lote.superficie_ha ?? 0}), 2) AS costo_labor_usd,
               COALESCE((SELECT round(SUM(li.dosis_por_ha * COALESCE(i.costo_promedio_usd, i.precio_usd, 0)), 4)
                         FROM labor_insumos li JOIN insumos i ON i.id = li.insumo_id WHERE li.labor_id = l.id), 0)
                 * COALESCE(l.superficie_ha, ${lote.superficie_ha ?? 0}) AS costo_insumos_usd,
               COALESCE((SELECT json_agg(json_build_object('insumo', i.nombre, 'unidad', i.unidad, 'dosis_por_ha', li.dosis_por_ha,
                                                           'costo_usd_ha', round(li.dosis_por_ha * COALESCE(i.costo_promedio_usd, i.precio_usd, 0), 2))
                                          ORDER BY i.nombre)
                         FROM labor_insumos li JOIN insumos i ON i.id = li.insumo_id WHERE li.labor_id = l.id), '[]'::json) AS insumos
        FROM labores l
        LEFT JOIN ordenes_trabajo o ON o.id = l.orden_id
        LEFT JOIN usuarios u ON u.id = l.creado_por
        WHERE l.lote_id = ${id} AND l.empresa_id = ${e} AND l.eliminado_en IS NULL
          AND (l.campania_id = ${campania_id} OR (l.campania_id IS NULL AND l.fecha BETWEEN ${campania.fecha_inicio} AND ${campania.fecha_fin}))
        ORDER BY l.fecha, l.modificado_en`,
      sql`SELECT ${columnasMonitoreo(sql)}, u.nombre AS cargado_por
          FROM monitoreos m LEFT JOIN usuarios u ON u.id = m.creado_por
          WHERE m.lote_id = ${id} AND m.empresa_id = ${e} AND m.eliminado_en IS NULL
            AND (m.campania_id = ${campania_id} OR (m.campania_id IS NULL AND m.fecha BETWEEN ${campania.fecha_inicio} AND ${campania.fecha_fin}))
          ORDER BY m.fecha`,
      sql`SELECT o.id, o.numero, o.tipo, o.fecha, o.anulada,
                 EXISTS (SELECT 1 FROM labores lb WHERE lb.orden_id = o.id AND lb.lote_id = ${id} AND lb.eliminado_en IS NULL) AS realizada
          FROM ordenes_trabajo o JOIN ot_lotes ol ON ol.orden_id = o.id AND ol.lote_id = ${id}
          WHERE o.empresa_id = ${e} AND o.eliminado_en IS NULL
            AND (o.campania_id = ${campania_id} OR (o.campania_id IS NULL AND o.fecha BETWEEN ${campania.fecha_inicio} AND ${campania.fecha_fin}))
          ORDER BY o.fecha`,
      sql<{ mes: string; mm: number }[]>`
        SELECT to_char(date_trunc('month', fecha), 'YYYY-MM') AS mes, SUM(mm)::numeric(8,1) AS mm
        FROM lluvias WHERE establecimiento_id = ${lote.establecimiento_id} AND empresa_id = ${e} AND eliminado_en IS NULL
          AND fecha BETWEEN ${campania.fecha_inicio} AND ${campania.fecha_fin}
        GROUP BY 1 ORDER BY 1`,
    ]);

    const insumos = labores.reduce((a, l) => a + Number(l.costo_insumos_usd), 0);
    const contratistas = labores.filter((l) => l.contratista).reduce((a, l) => a + Number(l.costo_labor_usd), 0);
    const propias = labores.filter((l) => !l.contratista).reduce((a, l) => a + Number(l.costo_labor_usd), 0);
    const total = insumos + contratistas + propias;
    const ha = lote.superficie_ha ?? 0;
    const porHa = (n: number) => (ha > 0 ? r2(n / ha) : null);

    return {
      lote,
      campania,
      cultivos,
      labores: labores.map((l) => ({ ...l, costo_insumos_usd: r2(Number(l.costo_insumos_usd)) })),
      monitoreos,
      ordenes,
      lluvias: { meses: lluvias, total_mm: r2(lluvias.reduce((a, m) => a + Number(m.mm), 0)) },
      costos: {
        insumos_usd: r2(insumos),
        labores_contratistas_usd: r2(contratistas),
        labores_propias_usd: r2(propias),
        total_usd: r2(total),
        insumos_usd_ha: porHa(insumos),
        labores_contratistas_usd_ha: porHa(contratistas),
        labores_propias_usd_ha: porHa(propias),
        total_usd_ha: porHa(total),
      },
    };
  });
}
