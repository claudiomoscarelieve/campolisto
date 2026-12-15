/**
 * Sincronización para la app offline.
 *
 * - POST /sync  sube labores y lluvias creadas/editadas sin conexión. Idempotente: se puede
 *   reenviar el mismo lote de cambios. Ante un conflicto gana el cambio con `modificado_en`
 *   más nuevo (last-write-wins).
 * - GET /sync?desde=ISO  baja todo lo que cambió en el servidor desde esa fecha, incluidos
 *   los borrados (eliminado_en con valor) para que el dispositivo los quite.
 */
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { LaborInput, LluviaInput, MonitoreoInput, type SyncPull, type SyncPushResult } from "@campolisto/shared";
import { autenticar, exigirRol, ROLES_CARGA } from "../auth.js";
import type { Sql } from "../db.js";
import { verificarPertenencia } from "../pertenencia.js";
import { columnasLote } from "./lotes.js";
import { regenerarConsumosLabor, saldosStock } from "./stock.js";
import { consultarOrdenes } from "./ordenes.js";
import { columnasMonitoreo } from "./monitoreos.js";

/** Margen para no perder filas de transacciones que confirmaron justo durante la consulta. */
const SOLAPAMIENTO_MS = 60_000;

const CuerpoPush = z.object({
  labores: z.array(z.unknown()).max(1000).default([]),
  lluvias: z.array(z.unknown()).max(1000).default([]),
  monitoreos: z.array(z.unknown()).max(1000).default([]),
});

function primerError(e: z.ZodError) {
  const i = e.issues[0];
  return i ? `${i.path.join(".") || "dato"}: ${i.message}` : "Datos inválidos";
}

export async function rutasSync(app: FastifyInstance, sql: Sql) {
  app.post("/sync", { preHandler: exigirRol(...ROLES_CARGA), bodyLimit: 5 * 1024 * 1024 }, async (req) => {
    const cuerpo = CuerpoPush.parse(req.body ?? {});
    const { empresa_id, sub: usuario_id } = req.user;
    const res: SyncPushResult = {
      aceptados: { labores: [], lluvias: [], monitoreos: [] },
      descartados: { labores: [], lluvias: [], monitoreos: [] },
      rechazados: [],
    };

    for (const crudo of cuerpo.labores) {
      const p = LaborInput.safeParse(crudo);
      const idCrudo = (crudo as { id?: unknown })?.id;
      if (!p.success) {
        res.rechazados.push({ id: String(idCrudo ?? ""), tipo: "labor", motivo: primerError(p.error) });
        continue;
      }
      const l = p.data;
      try {
        await verificarPertenencia(sql, "lotes", l.lote_id, empresa_id, "lote_id");
        if (l.campania_id) await verificarPertenencia(sql, "campanias", l.campania_id, empresa_id, "campania_id");
        for (const i of l.insumos) await verificarPertenencia(sql, "insumos", i.insumo_id, empresa_id, "insumo_id");
        if (l.deposito_id) await verificarPertenencia(sql, "depositos", l.deposito_id, empresa_id, "deposito_id");
        if (l.orden_id) await verificarPertenencia(sql, "ordenes_trabajo", l.orden_id, empresa_id, "orden_id");
      } catch (e) {
        res.rechazados.push({ id: l.id, tipo: "labor", motivo: (e as Error).message });
        continue;
      }
      const aceptada = await sql.begin(async (tx) => {
        const ubicacion = l.ubicacion
          ? tx`ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(l.ubicacion)}), 4326)`
          : tx`NULL`;
        const filas = await tx`
          INSERT INTO labores (id, empresa_id, lote_id, campania_id, tipo, fecha, superficie_ha, contratista,
                               costo_usd_ha, observaciones, ubicacion, creado_por, modificado_en, eliminado_en,
                               deposito_id, orden_id)
          VALUES (${l.id}, ${empresa_id}, ${l.lote_id}, ${l.campania_id ?? null}, ${l.tipo}, ${l.fecha},
                  ${l.superficie_ha ?? null}, ${l.contratista ?? null}, ${l.costo_usd_ha ?? null},
                  ${l.observaciones ?? null}, ${ubicacion}, ${usuario_id}, ${l.modificado_en},
                  ${l.eliminado ? tx`now()` : tx`NULL`}, ${l.deposito_id ?? null}, ${l.orden_id ?? null})
          ON CONFLICT (id) DO UPDATE SET
            lote_id = EXCLUDED.lote_id, campania_id = EXCLUDED.campania_id, tipo = EXCLUDED.tipo,
            fecha = EXCLUDED.fecha, superficie_ha = EXCLUDED.superficie_ha, contratista = EXCLUDED.contratista,
            costo_usd_ha = EXCLUDED.costo_usd_ha, observaciones = EXCLUDED.observaciones,
            ubicacion = EXCLUDED.ubicacion, modificado_en = EXCLUDED.modificado_en,
            deposito_id = EXCLUDED.deposito_id, orden_id = EXCLUDED.orden_id,
            eliminado_en = CASE WHEN ${!!l.eliminado}::boolean THEN COALESCE(labores.eliminado_en, now()) ELSE NULL END
          WHERE labores.empresa_id = EXCLUDED.empresa_id AND labores.modificado_en <= EXCLUDED.modificado_en
          RETURNING id`;
        if (filas.length === 0) return false;
        await tx`DELETE FROM labor_insumos WHERE labor_id = ${l.id}`;
        if (l.insumos.length) {
          await tx`INSERT INTO labor_insumos ${tx(l.insumos.map((i) => ({ labor_id: l.id, insumo_id: i.insumo_id, dosis_por_ha: i.dosis_por_ha })))}`;
        }
        // Descontar del stock lo aplicado (o devolverlo si la labor se borró)
        await regenerarConsumosLabor(tx, l.id);
        return true;
      });
      (aceptada ? res.aceptados : res.descartados).labores.push(l.id);
    }

    for (const crudo of cuerpo.lluvias) {
      const p = LluviaInput.safeParse(crudo);
      const idCrudo = (crudo as { id?: unknown })?.id;
      if (!p.success) {
        res.rechazados.push({ id: String(idCrudo ?? ""), tipo: "lluvia", motivo: primerError(p.error) });
        continue;
      }
      const r = p.data;
      try {
        await verificarPertenencia(sql, "establecimientos", r.establecimiento_id, empresa_id, "establecimiento_id");
      } catch (e) {
        res.rechazados.push({ id: r.id, tipo: "lluvia", motivo: (e as Error).message });
        continue;
      }
      const filas = await sql`
        INSERT INTO lluvias (id, empresa_id, establecimiento_id, fecha, mm, observaciones, creado_por, modificado_en, eliminado_en)
        VALUES (${r.id}, ${empresa_id}, ${r.establecimiento_id}, ${r.fecha}, ${r.mm}, ${r.observaciones ?? null},
                ${usuario_id}, ${r.modificado_en}, ${r.eliminado ? sql`now()` : sql`NULL`})
        ON CONFLICT (id) DO UPDATE SET
          establecimiento_id = EXCLUDED.establecimiento_id, fecha = EXCLUDED.fecha, mm = EXCLUDED.mm,
          observaciones = EXCLUDED.observaciones, modificado_en = EXCLUDED.modificado_en,
          eliminado_en = CASE WHEN ${!!r.eliminado}::boolean THEN COALESCE(lluvias.eliminado_en, now()) ELSE NULL END
        WHERE lluvias.empresa_id = EXCLUDED.empresa_id AND lluvias.modificado_en <= EXCLUDED.modificado_en
        RETURNING id`;
      (filas.length ? res.aceptados : res.descartados).lluvias.push(r.id);
    }

    for (const crudo of cuerpo.monitoreos) {
      const p = MonitoreoInput.safeParse(crudo);
      const idCrudo = (crudo as { id?: unknown })?.id;
      if (!p.success) {
        res.rechazados.push({ id: String(idCrudo ?? ""), tipo: "monitoreo", motivo: primerError(p.error) });
        continue;
      }
      const m = p.data;
      try {
        await verificarPertenencia(sql, "lotes", m.lote_id, empresa_id, "lote_id");
        if (m.campania_id) await verificarPertenencia(sql, "campanias", m.campania_id, empresa_id, "campania_id");
      } catch (e) {
        res.rechazados.push({ id: m.id, tipo: "monitoreo", motivo: (e as Error).message });
        continue;
      }
      const ubicacion = m.ubicacion ? sql`ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(m.ubicacion)}), 4326)` : sql`NULL`;
      const filas = await sql`
        INSERT INTO monitoreos (id, empresa_id, lote_id, campania_id, fecha, estado_fenologico, hallazgos, observaciones,
                                ubicacion, creado_por, modificado_en, eliminado_en)
        VALUES (${m.id}, ${empresa_id}, ${m.lote_id}, ${m.campania_id ?? null}, ${m.fecha}, ${m.estado_fenologico ?? null},
                ${sql.json(m.hallazgos)}, ${m.observaciones ?? null}, ${ubicacion}, ${usuario_id}, ${m.modificado_en},
                ${m.eliminado ? sql`now()` : sql`NULL`})
        ON CONFLICT (id) DO UPDATE SET
          lote_id = EXCLUDED.lote_id, campania_id = EXCLUDED.campania_id, fecha = EXCLUDED.fecha,
          estado_fenologico = EXCLUDED.estado_fenologico, hallazgos = EXCLUDED.hallazgos,
          observaciones = EXCLUDED.observaciones, ubicacion = EXCLUDED.ubicacion, modificado_en = EXCLUDED.modificado_en,
          eliminado_en = CASE WHEN ${!!m.eliminado}::boolean THEN COALESCE(monitoreos.eliminado_en, now()) ELSE NULL END
        WHERE monitoreos.empresa_id = EXCLUDED.empresa_id AND monitoreos.modificado_en <= EXCLUDED.modificado_en
        RETURNING id`;
      (filas.length ? res.aceptados : res.descartados).monitoreos.push(m.id);
    }

    return res;
  });

  app.get("/sync", { preHandler: autenticar }, async (req): Promise<SyncPull> => {
    const { desde } = z.object({ desde: z.string().datetime({ offset: true }).optional() }).parse(req.query);
    const e = req.user.empresa_id;
    const [{ ahora }] = await sql<{ ahora: Date }[]>`SELECT clock_timestamp() AS ahora`;
    // Primera sincronización: no hace falta bajar lo que ya estaba borrado.
    const cambios = desde ? sql`AND actualizado_en > ${desde}` : sql`AND eliminado_en IS NULL`;
    const cambiosL = desde ? sql`AND l.actualizado_en > ${desde}` : sql`AND l.eliminado_en IS NULL`;

    const [establecimientos, lotes, campanias, cultivos_lote, insumos, depositos, ordenes, stock, labores, lluvias, monitoreos] = await Promise.all([
      sql`SELECT * FROM establecimientos WHERE empresa_id = ${e} ${cambios}`,
      sql`SELECT ${columnasLote(sql)} FROM lotes l WHERE l.empresa_id = ${e} ${cambiosL}`,
      sql`SELECT * FROM campanias WHERE empresa_id = ${e} ${cambios}`,
      sql`SELECT * FROM cultivos_lote WHERE empresa_id = ${e} ${cambios}`,
      sql`SELECT * FROM insumos WHERE empresa_id = ${e} ${cambios}`,
      sql`SELECT * FROM depositos WHERE empresa_id = ${e} ${cambios}`,
      consultarOrdenes(sql, e, desde ? { desde } : {}),
      saldosStock(sql, e),
      sql`
        SELECT l.id, l.lote_id, l.campania_id, l.tipo, to_char(l.fecha, 'YYYY-MM-DD') AS fecha, l.superficie_ha,
               l.contratista, l.costo_usd_ha, l.observaciones, ST_AsGeoJSON(l.ubicacion)::json AS ubicacion,
               l.creado_por, l.modificado_en, l.actualizado_en, l.eliminado_en, l.deposito_id, l.orden_id,
               COALESCE((SELECT json_agg(json_build_object('insumo_id', li.insumo_id, 'dosis_por_ha', li.dosis_por_ha))
                         FROM labor_insumos li WHERE li.labor_id = l.id), '[]'::json) AS insumos
        FROM labores l WHERE l.empresa_id = ${e} ${cambiosL}`,
      sql`SELECT id, establecimiento_id, to_char(fecha, 'YYYY-MM-DD') AS fecha, mm, observaciones, creado_por,
                 modificado_en, actualizado_en, eliminado_en
          FROM lluvias WHERE empresa_id = ${e} ${cambios}`,
      sql`SELECT ${columnasMonitoreo(sql)} FROM monitoreos m WHERE m.empresa_id = ${e}
          ${desde ? sql`AND m.actualizado_en > ${desde}` : sql`AND m.eliminado_en IS NULL`}`,
    ]);

    return {
      servidor_ahora: new Date(ahora.getTime() - SOLAPAMIENTO_MS).toISOString(),
      establecimientos,
      lotes,
      campanias,
      cultivos_lote,
      insumos,
      depositos,
      ordenes,
      labores,
      lluvias,
      monitoreos,
      stock,
    };
  });
}
