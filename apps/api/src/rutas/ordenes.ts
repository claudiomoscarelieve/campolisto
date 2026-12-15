/**
 * Órdenes de trabajo: el asesor o encargado programa una labor (lotes, insumos y dosis,
 * contratista) y el operario la ejecuta desde la app. Cada labor cargada con `orden_id`
 * marca ese lote como realizado; así se compara lo programado con lo hecho.
 */
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { OrdenTrabajoInput, type EstadoOrden } from "@campolisto/shared";
import { autenticar, exigirRol, ROLES_GESTION } from "../auth.js";
import type { Sql, Tx } from "../db.js";
import { HttpError } from "../errores.js";
import { verificarPertenencia } from "../pertenencia.js";

const IdParam = z.object({ id: z.string().uuid() });

interface FilaOrden {
  id: string;
  numero: number;
  anulada: boolean;
  lotes: { lote_id: string; realizada: boolean; superficie_ha: number }[];
  insumos: { insumo_id: string; dosis_por_ha: number }[];
  [k: string]: unknown;
}

export function estadoOrden(o: { anulada: boolean; lotes: { realizada: boolean }[] }): EstadoOrden {
  if (o.anulada) return "anulada";
  const hechos = o.lotes.filter((l) => l.realizada).length;
  if (hechos === 0) return "pendiente";
  return hechos === o.lotes.length ? "completada" : "en_curso";
}

/** Órdenes con lotes (y si ya se hicieron), insumos con totales y avance. */
export async function consultarOrdenes(sql: Sql, empresaId: string, opciones: { id?: string; desde?: string; soloActivas?: boolean } = {}) {
  const filas = await sql<FilaOrden[]>`
    SELECT o.id, o.numero, o.tipo, o.fecha, o.campania_id, c.nombre AS campania, o.deposito_id, d.nombre AS deposito,
           o.contratista, o.costo_usd_ha, o.instrucciones, o.anulada, o.creado_en, o.actualizado_en, o.eliminado_en,
           u.nombre AS creado_por,
           COALESCE((
             SELECT json_agg(json_build_object(
                      'lote_id', ol.lote_id, 'lote', lo.nombre, 'superficie_ha', ol.superficie_ha,
                      'realizada', lab.id IS NOT NULL, 'labor_id', lab.id, 'fecha_realizada', lab.fecha,
                      'superficie_realizada_ha', COALESCE(lab.superficie_ha, ol.superficie_ha))
                    ORDER BY lo.nombre)
             FROM ot_lotes ol
             JOIN lotes lo ON lo.id = ol.lote_id
             LEFT JOIN LATERAL (
               SELECT lb.id, lb.fecha, lb.superficie_ha FROM labores lb
               WHERE lb.orden_id = o.id AND lb.lote_id = ol.lote_id AND lb.eliminado_en IS NULL
               ORDER BY lb.fecha DESC LIMIT 1
             ) lab ON true
             WHERE ol.orden_id = o.id), '[]'::json) AS lotes,
           COALESCE((
             SELECT json_agg(json_build_object(
                      'insumo_id', oi.insumo_id, 'insumo', i.nombre, 'unidad', i.unidad, 'dosis_por_ha', oi.dosis_por_ha,
                      'total', round(oi.dosis_por_ha * (SELECT SUM(superficie_ha) FROM ot_lotes WHERE orden_id = o.id), 3))
                    ORDER BY i.nombre)
             FROM ot_insumos oi JOIN insumos i ON i.id = oi.insumo_id
             WHERE oi.orden_id = o.id), '[]'::json) AS insumos
    FROM ordenes_trabajo o
    LEFT JOIN campanias c ON c.id = o.campania_id
    LEFT JOIN depositos d ON d.id = o.deposito_id
    LEFT JOIN usuarios u ON u.id = o.creado_por
    WHERE o.empresa_id = ${empresaId}
    ${opciones.id ? sql`AND o.id = ${opciones.id} AND o.eliminado_en IS NULL` : sql``}
    ${opciones.desde ? sql`AND (o.actualizado_en > ${opciones.desde} OR EXISTS (
        SELECT 1 FROM labores lb WHERE lb.orden_id = o.id AND lb.actualizado_en > ${opciones.desde}))` : sql``}
    ${!opciones.id && !opciones.desde ? sql`AND o.eliminado_en IS NULL` : sql``}
    ${opciones.soloActivas ? sql`AND NOT o.anulada` : sql``}
    ORDER BY o.numero DESC`;

  return filas.map((o) => {
    const superficie = o.lotes.reduce((a, l) => a + Number(l.superficie_ha), 0);
    const realizada = o.lotes.filter((l) => l.realizada).reduce((a, l) => a + Number(l.superficie_ha), 0);
    return {
      ...o,
      estado: estadoOrden(o),
      superficie_ha: Math.round(superficie * 100) / 100,
      avance_pct: superficie > 0 ? Math.round((realizada / superficie) * 100) : 0,
    };
  });
}

export async function rutasOrdenes(app: FastifyInstance, sql: Sql) {
  app.get("/ordenes", { preHandler: autenticar }, async (req) => {
    const q = z.object({ estado: z.enum(["pendiente", "en_curso", "completada", "anulada", "abiertas"]).optional() }).parse(req.query);
    const ordenes = await consultarOrdenes(sql, req.user.empresa_id);
    if (!q.estado) return ordenes;
    if (q.estado === "abiertas") return ordenes.filter((o) => o.estado === "pendiente" || o.estado === "en_curso");
    return ordenes.filter((o) => o.estado === q.estado);
  });

  /** Detalle con lo programado y lo realmente hecho (labores vinculadas, con sus insumos). */
  app.get("/ordenes/:id", { preHandler: autenticar }, async (req) => {
    const { id } = IdParam.parse(req.params);
    const [orden] = await consultarOrdenes(sql, req.user.empresa_id, { id });
    if (!orden) throw new HttpError(404, "Orden no encontrada");
    const labores = await sql`
      SELECT l.id, l.lote_id, lo.nombre AS lote, l.fecha, l.superficie_ha, l.costo_usd_ha, l.contratista, l.observaciones,
             u.nombre AS cargado_por,
             COALESCE((SELECT json_agg(json_build_object('insumo_id', li.insumo_id, 'insumo', i.nombre,
                                                         'dosis_por_ha', li.dosis_por_ha, 'unidad', i.unidad))
                       FROM labor_insumos li JOIN insumos i ON i.id = li.insumo_id WHERE li.labor_id = l.id), '[]'::json) AS insumos
      FROM labores l JOIN lotes lo ON lo.id = l.lote_id LEFT JOIN usuarios u ON u.id = l.creado_por
      WHERE l.orden_id = ${id} AND l.empresa_id = ${req.user.empresa_id} AND l.eliminado_en IS NULL
      ORDER BY l.fecha, lo.nombre`;
    return { ...orden, labores };
  });

  async function validar(d: z.infer<typeof OrdenTrabajoInput>, empresaId: string) {
    if (d.campania_id) await verificarPertenencia(sql, "campanias", d.campania_id, empresaId, "campania_id");
    if (d.deposito_id) await verificarPertenencia(sql, "depositos", d.deposito_id, empresaId, "deposito_id");
    for (const i of d.insumos) await verificarPertenencia(sql, "insumos", i.insumo_id, empresaId, "insumo_id");
    const ids = d.lotes.map((l) => l.lote_id);
    if (new Set(ids).size !== ids.length) throw new HttpError(422, "Hay lotes repetidos en la orden");
    const lotes = await sql<{ id: string; nombre: string; sup: number | null }[]>`
      SELECT id, nombre, COALESCE(superficie_calc_ha, superficie_manual_ha) AS sup
      FROM lotes WHERE id = ANY(${ids}::uuid[]) AND empresa_id = ${empresaId} AND eliminado_en IS NULL`;
    if (lotes.length !== ids.length) throw new HttpError(422, "Referencia inválida: algún lote no existe en tu empresa");
    const sup = new Map(lotes.map((l) => [l.id, l]));
    return d.lotes.map((l) => {
      const ha = l.superficie_ha ?? sup.get(l.lote_id)!.sup;
      if (!ha) throw new HttpError(422, `El lote ${sup.get(l.lote_id)!.nombre} no tiene superficie: indicá las hectáreas a trabajar`);
      return { lote_id: l.lote_id, superficie_ha: ha };
    });
  }

  async function guardarDetalle(tx: Tx, ordenId: string, lotes: { lote_id: string; superficie_ha: number }[], insumos: { insumo_id: string; dosis_por_ha: number }[]) {
    await tx`DELETE FROM ot_lotes WHERE orden_id = ${ordenId}`;
    await tx`DELETE FROM ot_insumos WHERE orden_id = ${ordenId}`;
    await tx`INSERT INTO ot_lotes ${tx(lotes.map((l) => ({ orden_id: ordenId, ...l })))}`;
    if (insumos.length) await tx`INSERT INTO ot_insumos ${tx(insumos.map((i) => ({ orden_id: ordenId, ...i })))}`;
  }

  app.post("/ordenes", { preHandler: exigirRol(...ROLES_GESTION) }, async (req, rep) => {
    const d = OrdenTrabajoInput.parse(req.body);
    const e = req.user.empresa_id;
    const lotes = await validar(d, e);
    const id = await sql.begin(async (tx) => {
      // Numeración correlativa por empresa
      await tx`SELECT pg_advisory_xact_lock(hashtext(${"ordenes:" + e}))`;
      const [{ siguiente }] = await tx<{ siguiente: number }[]>`
        SELECT COALESCE(MAX(numero), 0) + 1 AS siguiente FROM ordenes_trabajo WHERE empresa_id = ${e}`;
      const [o] = await tx<{ id: string }[]>`
        INSERT INTO ordenes_trabajo (id, empresa_id, numero, tipo, fecha, campania_id, deposito_id, contratista, costo_usd_ha, instrucciones, creado_por)
        VALUES (${d.id ?? tx`gen_random_uuid()`}, ${e}, ${siguiente}, ${d.tipo}, ${d.fecha}, ${d.campania_id ?? null}, ${d.deposito_id ?? null},
                ${d.contratista ?? null}, ${d.costo_usd_ha ?? null}, ${d.instrucciones ?? null}, ${req.user.sub})
        RETURNING id`;
      await guardarDetalle(tx, o.id, lotes, d.insumos);
      return o.id;
    });
    const [orden] = await consultarOrdenes(sql, e, { id });
    return rep.code(201).send(orden);
  });

  app.put("/ordenes/:id", { preHandler: exigirRol(...ROLES_GESTION) }, async (req) => {
    const { id } = IdParam.parse(req.params);
    const d = OrdenTrabajoInput.parse(req.body);
    const e = req.user.empresa_id;
    const lotes = await validar(d, e);
    await sql.begin(async (tx) => {
      const [o] = await tx<{ anulada: boolean }[]>`
        SELECT anulada FROM ordenes_trabajo WHERE id = ${id} AND empresa_id = ${e} AND eliminado_en IS NULL FOR UPDATE`;
      if (!o) throw new HttpError(404, "Orden no encontrada");
      if (o.anulada) throw new HttpError(409, "La orden está anulada");
      await tx`
        UPDATE ordenes_trabajo SET tipo = ${d.tipo}, fecha = ${d.fecha}, campania_id = ${d.campania_id ?? null},
          deposito_id = ${d.deposito_id ?? null}, contratista = ${d.contratista ?? null}, costo_usd_ha = ${d.costo_usd_ha ?? null},
          instrucciones = ${d.instrucciones ?? null}
        WHERE id = ${id}`;
      await guardarDetalle(tx, id, lotes, d.insumos);
    });
    const [orden] = await consultarOrdenes(sql, e, { id });
    return orden;
  });

  app.post("/ordenes/:id/anular", { preHandler: exigirRol(...ROLES_GESTION) }, async (req) => {
    const { id } = IdParam.parse(req.params);
    const [o] = await sql`
      UPDATE ordenes_trabajo SET anulada = true
      WHERE id = ${id} AND empresa_id = ${req.user.empresa_id} AND eliminado_en IS NULL RETURNING id`;
    if (!o) throw new HttpError(404, "Orden no encontrada");
    const [orden] = await consultarOrdenes(sql, req.user.empresa_id, { id });
    return orden;
  });
}
