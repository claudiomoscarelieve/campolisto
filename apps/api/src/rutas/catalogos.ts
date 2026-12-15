/**
 * ABM de datos maestros: establecimientos, campañas, insumos y cultivos por lote.
 * Todos se filtran por la empresa del usuario y se borran de forma lógica
 * (eliminado_en) para que la sincronización pueda avisar a los dispositivos.
 */
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { CampaniaInput, CultivoLoteInput, DepositoInput, EstablecimientoInput, InsumoInput } from "@campolisto/shared";
import { autenticar, exigirRol, ROLES_GESTION } from "../auth.js";
import type { Sql } from "../db.js";
import { HttpError } from "../errores.js";
import { verificarPertenencia } from "../pertenencia.js";

interface Recurso {
  ruta: string;
  tabla: "establecimientos" | "campanias" | "insumos" | "cultivos_lote" | "depositos";
  schema: z.ZodObject<z.ZodRawShape>;
  orden: string;
  /** campo -> tabla referenciada, para validar que pertenezca a la empresa */
  referencias?: Record<string, "establecimientos" | "lotes" | "campanias">;
  filtros?: string[];
}

const RECURSOS: Recurso[] = [
  { ruta: "establecimientos", tabla: "establecimientos", schema: EstablecimientoInput, orden: "nombre" },
  { ruta: "campanias", tabla: "campanias", schema: CampaniaInput, orden: "fecha_inicio" },
  { ruta: "insumos", tabla: "insumos", schema: InsumoInput, orden: "nombre" },
  {
    ruta: "depositos",
    tabla: "depositos",
    schema: DepositoInput,
    orden: "nombre",
    referencias: { establecimiento_id: "establecimientos" },
  },
  {
    ruta: "cultivos-lote",
    tabla: "cultivos_lote",
    schema: CultivoLoteInput,
    orden: "cultivo",
    referencias: { campania_id: "campanias", lote_id: "lotes" },
    filtros: ["campania_id", "lote_id"],
  },
];

const IdParam = z.object({ id: z.string().uuid() });

export async function rutasCatalogos(app: FastifyInstance, sql: Sql) {
  for (const r of RECURSOS) {
    const columnas = Object.keys(r.schema.shape).filter((c) => c !== "id");

    app.get(`/${r.ruta}`, { preHandler: autenticar }, async (req) => {
      const q = req.query as Record<string, string | undefined>;
      const filtros = (r.filtros ?? []).filter((f) => q[f]);
      for (const f of filtros) z.string().uuid().parse(q[f]);
      return sql`
        SELECT * FROM ${sql(r.tabla)}
        WHERE empresa_id = ${req.user.empresa_id} AND eliminado_en IS NULL
        ${filtros.reduce((acc, f) => sql`${acc} AND ${sql(f)} = ${q[f]!}`, sql``)}
        ORDER BY ${sql(r.orden)}`;
    });

    app.get(`/${r.ruta}/:id`, { preHandler: autenticar }, async (req) => {
      const { id } = IdParam.parse(req.params);
      const [fila] = await sql`
        SELECT * FROM ${sql(r.tabla)} WHERE id = ${id} AND empresa_id = ${req.user.empresa_id} AND eliminado_en IS NULL`;
      if (!fila) throw new HttpError(404, "No encontrado");
      return fila;
    });

    app.post(`/${r.ruta}`, { preHandler: exigirRol(...ROLES_GESTION) }, async (req, rep) => {
      const datos = r.schema.parse(req.body) as Record<string, unknown>;
      await validarReferencias(r, datos, req.user.empresa_id);
      const fila: Record<string, unknown> = { ...soloColumnas(datos, columnas), empresa_id: req.user.empresa_id };
      if (typeof datos.id === "string") fila.id = datos.id;
      const [creado] = await sql`INSERT INTO ${sql(r.tabla)} ${sql(fila)} RETURNING *`;
      return rep.code(201).send(creado);
    });

    app.put(`/${r.ruta}/:id`, { preHandler: exigirRol(...ROLES_GESTION) }, async (req) => {
      const { id } = IdParam.parse(req.params);
      const datos = r.schema.parse(req.body) as Record<string, unknown>;
      await validarReferencias(r, datos, req.user.empresa_id);
      const cambios = soloColumnas(datos, columnas);
      const [actualizado] = await sql`
        UPDATE ${sql(r.tabla)} SET ${sql(cambios)}
        WHERE id = ${id} AND empresa_id = ${req.user.empresa_id} AND eliminado_en IS NULL RETURNING *`;
      if (!actualizado) throw new HttpError(404, "No encontrado");
      return actualizado;
    });

    app.delete(`/${r.ruta}/:id`, { preHandler: exigirRol(...ROLES_GESTION) }, async (req, rep) => {
      const { id } = IdParam.parse(req.params);
      if (r.tabla === "depositos") {
        const [conStock] = await sql`
          SELECT 1 FROM movimientos_stock WHERE deposito_id = ${id} AND empresa_id = ${req.user.empresa_id}
          GROUP BY insumo_id HAVING SUM(cantidad) <> 0 LIMIT 1`;
        if (conStock) throw new HttpError(409, "El depósito tiene stock: transferilo o ajustalo a cero antes de eliminarlo");
      }
      const [borrado] = await sql`
        UPDATE ${sql(r.tabla)} SET eliminado_en = now()
        WHERE id = ${id} AND empresa_id = ${req.user.empresa_id} AND eliminado_en IS NULL RETURNING id`;
      if (!borrado) throw new HttpError(404, "No encontrado");
      return rep.code(204).send();
    });
  }

  async function validarReferencias(r: Recurso, datos: Record<string, unknown>, empresaId: string) {
    for (const [campo, tabla] of Object.entries(r.referencias ?? {})) {
      const valor = datos[campo];
      if (typeof valor === "string") await verificarPertenencia(sql, tabla, valor, empresaId, campo);
    }
  }
}

function soloColumnas(datos: Record<string, unknown>, columnas: string[]) {
  const out: Record<string, unknown> = {};
  for (const c of columnas) if (datos[c] !== undefined) out[c] = datos[c];
  return out;
}
