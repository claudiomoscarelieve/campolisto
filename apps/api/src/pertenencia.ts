import type { Sql } from "./db.js";
import { HttpError } from "./errores.js";

const TABLAS = ["establecimientos", "lotes", "campanias", "insumos", "cultivos_lote", "depositos", "ordenes_trabajo"] as const;
type Tabla = (typeof TABLAS)[number];

/** Verifica que un registro referenciado exista, no esté eliminado y sea de la misma empresa. */
export async function verificarPertenencia(sql: Sql, tabla: Tabla, id: string, empresaId: string, campo: string = tabla) {
  if (!TABLAS.includes(tabla)) throw new Error(`Tabla no permitida: ${tabla}`);
  const [fila] = await sql`
    SELECT 1 FROM ${sql(tabla)} WHERE id = ${id} AND empresa_id = ${empresaId} AND eliminado_en IS NULL`;
  if (!fila) throw new HttpError(422, `Referencia inválida: ${campo} ${id} no existe en tu empresa`);
}
