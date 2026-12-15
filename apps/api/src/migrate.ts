/**
 * Aplica en orden las migraciones SQL de /migrations que todavía no se corrieron.
 */
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { crearDb, type Sql } from "./db.js";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../migrations");

export async function migrar(sql: Sql, log: (m: string) => void = console.log) {
  await sql`CREATE TABLE IF NOT EXISTS _migraciones (nombre text PRIMARY KEY, aplicada_en timestamptz NOT NULL DEFAULT now())`;
  const aplicadas = new Set((await sql<{ nombre: string }[]>`SELECT nombre FROM _migraciones`).map((r) => r.nombre));
  const archivos = (await readdir(DIR)).filter((f) => f.endsWith(".sql")).sort();
  for (const archivo of archivos) {
    if (aplicadas.has(archivo)) continue;
    const contenido = await readFile(path.join(DIR, archivo), "utf8");
    await sql.begin(async (tx) => {
      await tx.unsafe(contenido);
      await tx`INSERT INTO _migraciones (nombre) VALUES (${archivo})`;
    });
    log(`Migración aplicada: ${archivo}`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Falta DATABASE_URL");
  const sql = crearDb(url);
  migrar(sql)
    .then(() => console.log("Base de datos al día."))
    .finally(() => sql.end());
}
