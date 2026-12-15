/**
 * Stock de insumos por depósito.
 *
 * El saldo no se guarda: es la suma de los movimientos (ingresos +, consumos −,
 * transferencias −/+, ajustes ±). Los consumos los genera cada labor que informa
 * depósito e insumos, y se regeneran si la labor cambia o se borra.
 */
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AjusteStockInput, IngresoStockInput, TransferenciaStockInput, type SaldoStock } from "@campolisto/shared";
import { autenticar, exigirRol, ROLES_GESTION } from "../auth.js";
import type { Sql, SqlOTx } from "../db.js";
import { HttpError } from "../errores.js";
import { verificarPertenencia } from "../pertenencia.js";


/** Costo promedio ponderado de todas las compras con precio. */
export async function recalcularCostoPromedio(tx: SqlOTx, empresaId: string, insumoIds: string[]) {
  if (!insumoIds.length) return;
  await tx`
    UPDATE insumos i SET costo_promedio_usd = c.promedio
    FROM (
      SELECT ids.id,
             (SELECT SUM(m.cantidad * m.precio_usd) / NULLIF(SUM(m.cantidad), 0)
              FROM movimientos_stock m
              WHERE m.insumo_id = ids.id AND m.tipo = 'ingreso' AND m.precio_usd IS NOT NULL) AS promedio
      FROM unnest(${insumoIds}::uuid[]) AS ids(id)
    ) c
    WHERE i.id = c.id AND i.empresa_id = ${empresaId}`;
}

/**
 * Rehace los consumos de stock de una labor: dosis/ha × superficie trabajada
 * (la de la labor o, si no se informó, la del lote). Sin depósito no descuenta stock.
 */
export async function regenerarConsumosLabor(tx: SqlOTx, laborId: string) {
  await tx`DELETE FROM movimientos_stock WHERE labor_id = ${laborId}`;
  await tx`
    INSERT INTO movimientos_stock (empresa_id, grupo_id, tipo, fecha, deposito_id, insumo_id, cantidad, labor_id, creado_por, observaciones)
    SELECT l.empresa_id, l.id, 'consumo', l.fecha, l.deposito_id, li.insumo_id,
           -round(li.dosis_por_ha * COALESCE(l.superficie_ha, lo.superficie_calc_ha, lo.superficie_manual_ha, 0), 3),
           l.id, l.creado_por, 'Labor ' || l.tipo || ' en ' || lo.nombre
    FROM labores l
    JOIN lotes lo ON lo.id = l.lote_id
    JOIN labor_insumos li ON li.labor_id = l.id
    WHERE l.id = ${laborId} AND l.eliminado_en IS NULL AND l.deposito_id IS NOT NULL
      AND round(li.dosis_por_ha * COALESCE(l.superficie_ha, lo.superficie_calc_ha, lo.superficie_manual_ha, 0), 3) <> 0`;
}

/** Saldos por insumo y depósito (solo los que no dan cero). */
export async function saldosStock(sql: Sql, empresaId: string, filtros: { deposito_id?: string; insumo_id?: string } = {}) {
  return sql<SaldoStock[]>`
    SELECT m.insumo_id, i.nombre AS insumo, i.unidad, m.deposito_id, d.nombre AS deposito,
           SUM(m.cantidad)::numeric(14,3) AS cantidad,
           COALESCE(i.costo_promedio_usd, i.precio_usd)::numeric(12,4) AS costo_unitario_usd,
           (SUM(m.cantidad) * COALESCE(i.costo_promedio_usd, i.precio_usd))::numeric(14,2) AS valor_usd
    FROM movimientos_stock m
    JOIN insumos i ON i.id = m.insumo_id
    JOIN depositos d ON d.id = m.deposito_id
    WHERE m.empresa_id = ${empresaId}
    ${filtros.deposito_id ? sql`AND m.deposito_id = ${filtros.deposito_id}` : sql``}
    ${filtros.insumo_id ? sql`AND m.insumo_id = ${filtros.insumo_id}` : sql``}
    GROUP BY m.insumo_id, i.nombre, i.unidad, i.costo_promedio_usd, i.precio_usd, m.deposito_id, d.nombre
    HAVING SUM(m.cantidad) <> 0
    ORDER BY i.nombre, d.nombre`;
}

async function verificarItems(sql: Sql, empresaId: string, items: { insumo_id: string }[]) {
  for (const it of items) await verificarPertenencia(sql, "insumos", it.insumo_id, empresaId, "insumo_id");
}

export async function rutasStock(app: FastifyInstance, sql: Sql) {
  app.get("/stock", { preHandler: autenticar }, async (req) => {
    const q = z.object({ deposito_id: z.string().uuid().optional(), insumo_id: z.string().uuid().optional() }).parse(req.query);
    return saldosStock(sql, req.user.empresa_id, q);
  });

  app.get("/stock/movimientos", { preHandler: autenticar }, async (req) => {
    const q = z
      .object({
        deposito_id: z.string().uuid().optional(),
        insumo_id: z.string().uuid().optional(),
        limite: z.coerce.number().int().min(1).max(1000).default(200),
      })
      .parse(req.query);
    return sql`
      SELECT m.id, m.grupo_id, m.tipo, m.fecha, m.cantidad, m.precio_usd, m.proveedor, m.comprobante, m.observaciones,
             m.labor_id, m.insumo_id, i.nombre AS insumo, i.unidad, m.deposito_id, d.nombre AS deposito,
             u.nombre AS cargado_por, m.creado_en
      FROM movimientos_stock m
      JOIN insumos i ON i.id = m.insumo_id
      JOIN depositos d ON d.id = m.deposito_id
      LEFT JOIN usuarios u ON u.id = m.creado_por
      WHERE m.empresa_id = ${req.user.empresa_id}
      ${q.deposito_id ? sql`AND m.deposito_id = ${q.deposito_id}` : sql``}
      ${q.insumo_id ? sql`AND m.insumo_id = ${q.insumo_id}` : sql``}
      ORDER BY m.fecha DESC, m.creado_en DESC
      LIMIT ${q.limite}`;
  });

  app.post("/stock/ingresos", { preHandler: exigirRol(...ROLES_GESTION) }, async (req, rep) => {
    const d = IngresoStockInput.parse(req.body);
    const e = req.user.empresa_id;
    await verificarPertenencia(sql, "depositos", d.deposito_id, e, "deposito_id");
    await verificarItems(sql, e, d.items);
    const grupo = randomUUID();
    await sql.begin(async (tx) => {
      await tx`INSERT INTO movimientos_stock ${tx(
        d.items.map((it) => ({
          empresa_id: e,
          grupo_id: grupo,
          tipo: "ingreso",
          fecha: d.fecha,
          deposito_id: d.deposito_id,
          insumo_id: it.insumo_id,
          cantidad: it.cantidad,
          precio_usd: it.precio_usd ?? null,
          proveedor: d.proveedor ?? null,
          comprobante: d.comprobante ?? null,
          observaciones: d.observaciones ?? null,
          creado_por: req.user.sub,
        })),
      )}`;
      await recalcularCostoPromedio(tx, e, d.items.map((i) => i.insumo_id));
    });
    return rep.code(201).send({ grupo_id: grupo });
  });

  app.post("/stock/transferencias", { preHandler: exigirRol(...ROLES_GESTION) }, async (req, rep) => {
    const d = TransferenciaStockInput.parse(req.body);
    const e = req.user.empresa_id;
    await verificarPertenencia(sql, "depositos", d.origen_id, e, "origen_id");
    await verificarPertenencia(sql, "depositos", d.destino_id, e, "destino_id");
    await verificarItems(sql, e, d.items);
    const grupo = randomUUID();
    const base = { empresa_id: e, grupo_id: grupo, tipo: "transferencia", fecha: d.fecha, observaciones: d.observaciones ?? null, creado_por: req.user.sub };
    await sql`INSERT INTO movimientos_stock ${sql(
      d.items.flatMap((it) => [
        { ...base, deposito_id: d.origen_id, insumo_id: it.insumo_id, cantidad: -it.cantidad },
        { ...base, deposito_id: d.destino_id, insumo_id: it.insumo_id, cantidad: it.cantidad },
      ]),
    )}`;
    return rep.code(201).send({ grupo_id: grupo });
  });

  app.post("/stock/ajustes", { preHandler: exigirRol(...ROLES_GESTION) }, async (req, rep) => {
    const d = AjusteStockInput.parse(req.body);
    const e = req.user.empresa_id;
    await verificarPertenencia(sql, "depositos", d.deposito_id, e, "deposito_id");
    await verificarPertenencia(sql, "insumos", d.insumo_id, e, "insumo_id");
    const grupo = randomUUID();
    await sql`
      INSERT INTO movimientos_stock (empresa_id, grupo_id, tipo, fecha, deposito_id, insumo_id, cantidad, observaciones, creado_por)
      VALUES (${e}, ${grupo}, 'ajuste', ${d.fecha}, ${d.deposito_id}, ${d.insumo_id}, ${d.cantidad}, ${d.observaciones ?? null}, ${req.user.sub})`;
    return rep.code(201).send({ grupo_id: grupo });
  });

  /** Anula un remito, transferencia o ajuste completo. Los consumos se corrigen editando la labor. */
  app.delete("/stock/grupos/:grupo_id", { preHandler: exigirRol(...ROLES_GESTION) }, async (req, rep) => {
    const { grupo_id } = z.object({ grupo_id: z.string().uuid() }).parse(req.params);
    const e = req.user.empresa_id;
    await sql.begin(async (tx) => {
      const filas = await tx<{ tipo: string; insumo_id: string }[]>`
        SELECT tipo, insumo_id FROM movimientos_stock WHERE grupo_id = ${grupo_id} AND empresa_id = ${e}`;
      if (!filas.length) throw new HttpError(404, "Movimiento no encontrado");
      if (filas.some((f) => f.tipo === "consumo")) {
        throw new HttpError(409, "Los consumos se corrigen editando o borrando la labor que los generó");
      }
      await tx`DELETE FROM movimientos_stock WHERE grupo_id = ${grupo_id} AND empresa_id = ${e}`;
      await recalcularCostoPromedio(tx, e, [...new Set(filas.map((f) => f.insumo_id))]);
    });
    return rep.code(204).send();
  });
}
