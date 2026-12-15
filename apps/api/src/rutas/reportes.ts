import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { autenticar } from "../auth.js";
import type { Sql } from "../db.js";
import { verificarPertenencia } from "../pertenencia.js";

export async function rutasReportes(app: FastifyInstance, sql: Sql) {
  /**
   * Margen bruto estimado por lote para una campaña (USD).
   * Costos = labores (costo/ha × ha) + insumos (dosis/ha × precio × ha).
   * Ingreso = ha × rendimiento (real, o estimado si no hay real) × precio esperado.
   */
  app.get("/reportes/margen-bruto", { preHandler: autenticar }, async (req) => {
    const { campania_id, cultivo, siembra } = z
      .object({
        campania_id: z.string().uuid(),
        cultivo: z.string().max(60).optional(),
        siembra: z.enum(["primera", "segunda", "tardio"]).optional(),
      })
      .parse(req.query);
    const e = req.user.empresa_id;
    await verificarPertenencia(sql, "campanias", campania_id, e, "campania_id");

    const filas = await sql<
      {
        lote_id: string;
        lote: string;
        establecimiento: string;
        condicion: string;
        superficie_ha: number;
        cultivos: string | null;
        precio_ref_usd_t: number | null;
        rinde_t_ha: number | null;
        costo_labores_usd: number;
        costo_insumos_usd: number;
        ingreso_usd: number;
      }[]
    >`
      WITH lote_sup AS (
        SELECT lo.id, lo.nombre, lo.condicion, est.nombre AS establecimiento,
               COALESCE(lo.superficie_calc_ha, lo.superficie_manual_ha, 0) AS sup
        FROM lotes lo JOIN establecimientos est ON est.id = lo.establecimiento_id
        WHERE lo.empresa_id = ${e} AND lo.eliminado_en IS NULL
      ),
      cultivos AS (
        SELECT cl.lote_id,
               string_agg(cl.cultivo || CASE cl.siembra WHEN 'segunda' THEN ' 2da' WHEN 'tardio' THEN ' tardío' ELSE '' END, ' / '
                          ORDER BY cl.siembra, cl.fecha_siembra NULLS LAST) AS cultivos,
               MAX(COALESCE(cl.superficie_ha, ls.sup)) AS sup,
               MAX(cl.precio_esperado_usd_t) AS precio_ref,
               SUM(COALESCE(cl.rendimiento_real_t_ha, cl.rendimiento_estimado_t_ha, 0)) AS rinde,
               SUM(COALESCE(cl.superficie_ha, ls.sup)
                   * COALESCE(cl.rendimiento_real_t_ha, cl.rendimiento_estimado_t_ha, 0)
                   * COALESCE(cl.precio_esperado_usd_t, 0)) AS ingreso
        FROM cultivos_lote cl JOIN lote_sup ls ON ls.id = cl.lote_id
        WHERE cl.campania_id = ${campania_id} AND cl.eliminado_en IS NULL
        GROUP BY cl.lote_id
      ),
      lotes_filtrados AS (
        SELECT DISTINCT lote_id FROM cultivos_lote
        WHERE campania_id = ${campania_id} AND eliminado_en IS NULL
        ${cultivo ? sql`AND lower(cultivo) = lower(${cultivo})` : sql``}
        ${siembra ? sql`AND siembra = ${siembra}` : sql``}
      ),
      labs AS (
        SELECT lb.id, lb.lote_id, COALESCE(lb.superficie_ha, ls.sup) AS ha, COALESCE(lb.costo_usd_ha, 0) AS costo_ha
        FROM labores lb JOIN lote_sup ls ON ls.id = lb.lote_id
        WHERE lb.campania_id = ${campania_id} AND lb.eliminado_en IS NULL
      ),
      costos AS (
        SELECT labs.lote_id,
               SUM(labs.ha * labs.costo_ha) AS costo_labores,
               SUM(COALESCE((SELECT SUM(li.dosis_por_ha * COALESCE(i.costo_promedio_usd, i.precio_usd, 0))
                             FROM labor_insumos li JOIN insumos i ON i.id = li.insumo_id
                             WHERE li.labor_id = labs.id), 0) * labs.ha) AS costo_insumos
        FROM labs GROUP BY labs.lote_id
      )
      SELECT ls.id AS lote_id, ls.nombre AS lote, ls.establecimiento, ls.condicion,
             c.precio_ref::numeric(10,2) AS precio_ref_usd_t, c.rinde::numeric(8,2) AS rinde_t_ha,
             COALESCE(c.sup, ls.sup)::numeric(12,2) AS superficie_ha,
             c.cultivos,
             COALESCE(k.costo_labores, 0)::numeric(14,2) AS costo_labores_usd,
             COALESCE(k.costo_insumos, 0)::numeric(14,2) AS costo_insumos_usd,
             COALESCE(c.ingreso, 0)::numeric(14,2) AS ingreso_usd
      FROM lote_sup ls
      LEFT JOIN cultivos c ON c.lote_id = ls.id
      LEFT JOIN costos k ON k.lote_id = ls.id
      WHERE (c.lote_id IS NOT NULL OR k.lote_id IS NOT NULL)
      ${cultivo || siembra ? sql`AND ls.id IN (SELECT lote_id FROM lotes_filtrados)` : sql``}
      ORDER BY ls.establecimiento, ls.nombre`;

    const lotes = filas.map((f) => {
      const costo_total_usd = round2(f.costo_labores_usd + f.costo_insumos_usd);
      const margen_usd = round2(f.ingreso_usd - costo_total_usd);
      const margen_usd_ha = f.superficie_ha > 0 ? round2(margen_usd / f.superficie_ha) : null;
      return {
        ...f,
        costo_total_usd,
        costo_usd_ha: f.superficie_ha > 0 ? round2(costo_total_usd / f.superficie_ha) : null,
        margen_usd,
        margen_usd_ha,
        // Margen expresado en quintales por hectárea del cultivo de referencia (1 t = 10 qq)
        margen_qq_ha: margen_usd_ha != null && f.precio_ref_usd_t ? round2((margen_usd_ha / f.precio_ref_usd_t) * 10) : null,
        // Rinde que hace falta para cubrir los costos (rinde de indiferencia)
        rinde_indiferencia_qq_ha:
          f.superficie_ha > 0 && f.precio_ref_usd_t ? round2((costo_total_usd / f.superficie_ha / f.precio_ref_usd_t) * 10) : null,
      };
    });
    const tot = lotes.reduce(
      (a, l) => ({
        superficie_ha: a.superficie_ha + l.superficie_ha,
        costo_total_usd: a.costo_total_usd + l.costo_total_usd,
        ingreso_usd: a.ingreso_usd + l.ingreso_usd,
      }),
      { superficie_ha: 0, costo_total_usd: 0, ingreso_usd: 0 },
    );
    const margen = round2(tot.ingreso_usd - tot.costo_total_usd);
    return {
      campania_id,
      lotes,
      totales: {
        superficie_ha: round2(tot.superficie_ha),
        costo_total_usd: round2(tot.costo_total_usd),
        ingreso_usd: round2(tot.ingreso_usd),
        margen_usd: margen,
        margen_usd_ha: tot.superficie_ha > 0 ? round2(margen / tot.superficie_ha) : null,
      },
    };
  });

  /** Lluvias acumuladas por mes para un establecimiento. */
  app.get("/reportes/lluvias", { preHandler: autenticar }, async (req) => {
    const q = z
      .object({
        establecimiento_id: z.string().uuid(),
        desde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        hasta: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
      .parse(req.query);
    await verificarPertenencia(sql, "establecimientos", q.establecimiento_id, req.user.empresa_id, "establecimiento_id");
    const meses = await sql<{ mes: string; mm: number; eventos: number }[]>`
      SELECT to_char(date_trunc('month', fecha), 'YYYY-MM') AS mes, SUM(mm)::numeric(8,1) AS mm, COUNT(*)::int AS eventos
      FROM lluvias
      WHERE empresa_id = ${req.user.empresa_id} AND establecimiento_id = ${q.establecimiento_id}
        AND eliminado_en IS NULL AND fecha BETWEEN ${q.desde} AND ${q.hasta}
      GROUP BY 1 ORDER BY 1`;
    return { meses, total_mm: round2(meses.reduce((a, m) => a + m.mm, 0)) };
  });
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}
