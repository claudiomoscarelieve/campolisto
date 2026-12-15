/**
 * Archivos adjuntos: fotos de monitoreos y labores, recetas o remitos de órdenes de trabajo.
 *
 * Se suben con PUT /archivos/:id y el archivo crudo como cuerpo (sin base64 ni multipart),
 * para que el teléfono pueda reintentar el mismo id sin duplicar.
 */
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ENTIDADES_ARCHIVO, MAX_ARCHIVO_BYTES, TIPOS_ARCHIVO, type ArchivoInfo } from "@campolisto/shared";
import { autenticar, exigirRol, ROLES_CARGA, ROLES_GESTION } from "../auth.js";
import type { Sql } from "../db.js";
import { HttpError } from "../errores.js";

const TABLA_ENTIDAD = { monitoreo: "monitoreos", labor: "labores", orden: "ordenes_trabajo" } as const;

const MetaArchivo = z.object({
  entidad: z.enum(ENTIDADES_ARCHIVO),
  entidad_id: z.string().uuid(),
  nombre: z.string().min(1).max(200),
});

export async function rutasArchivos(app: FastifyInstance, sql: Sql) {
  // El cuerpo llega como bytes para estos tipos
  app.addContentTypeParser([...TIPOS_ARCHIVO], { parseAs: "buffer", bodyLimit: MAX_ARCHIVO_BYTES }, (_req, cuerpo, listo) => listo(null, cuerpo));

  app.put("/archivos/:id", { preHandler: exigirRol(...ROLES_CARGA), bodyLimit: MAX_ARCHIVO_BYTES }, async (req, rep) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const meta = MetaArchivo.parse(req.query);
    const tipo = String(req.headers["content-type"] ?? "").split(";")[0].trim();
    if (!(TIPOS_ARCHIVO as readonly string[]).includes(tipo)) throw new HttpError(415, "Solo se aceptan fotos (JPG, PNG, WebP) o PDF");
    const contenido = req.body as Buffer;
    if (!Buffer.isBuffer(contenido) || contenido.length === 0) throw new HttpError(400, "El archivo está vacío");

    const e = req.user.empresa_id;
    const [duenio] = await sql`
      SELECT 1 FROM ${sql(TABLA_ENTIDAD[meta.entidad])}
      WHERE id = ${meta.entidad_id} AND empresa_id = ${e} AND eliminado_en IS NULL`;
    if (!duenio) throw new HttpError(422, `Referencia inválida: ${meta.entidad} ${meta.entidad_id} no existe en tu empresa`);

    const filas = await sql`
      INSERT INTO archivos (id, empresa_id, entidad, entidad_id, nombre, tipo_mime, tamano, contenido, creado_por)
      VALUES (${id}, ${e}, ${meta.entidad}, ${meta.entidad_id}, ${meta.nombre}, ${tipo}, ${contenido.length}, ${contenido}, ${req.user.sub})
      ON CONFLICT (id) DO NOTHING RETURNING id`;
    if (!filas.length) {
      // Reintento del mismo archivo: está bien si es de la misma empresa
      const [existe] = await sql`SELECT 1 FROM archivos WHERE id = ${id} AND empresa_id = ${e}`;
      if (!existe) throw new HttpError(409, "El identificador ya está en uso");
      return rep.code(200).send({ id, repetido: true });
    }
    return rep.code(201).send({ id });
  });

  app.get("/archivos", { preHandler: autenticar }, async (req) => {
    const q = MetaArchivo.omit({ nombre: true }).parse(req.query);
    return sql<ArchivoInfo[]>`
      SELECT a.id, a.entidad, a.entidad_id, a.nombre, a.tipo_mime, a.tamano, a.creado_en, u.nombre AS creado_por
      FROM archivos a LEFT JOIN usuarios u ON u.id = a.creado_por
      WHERE a.empresa_id = ${req.user.empresa_id} AND a.entidad = ${q.entidad} AND a.entidad_id = ${q.entidad_id}
      ORDER BY a.creado_en`;
  });

  app.get("/archivos/:id", { preHandler: autenticar }, async (req, rep) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const [a] = await sql<{ nombre: string; tipo_mime: string; contenido: Buffer }[]>`
      SELECT nombre, tipo_mime, contenido FROM archivos WHERE id = ${id} AND empresa_id = ${req.user.empresa_id}`;
    if (!a) throw new HttpError(404, "Archivo no encontrado");
    return rep
      .header("content-type", a.tipo_mime)
      .header("content-disposition", `inline; filename="${encodeURIComponent(a.nombre)}"`)
      .header("cache-control", "private, max-age=86400")
      .send(a.contenido);
  });

  app.delete("/archivos/:id", { preHandler: autenticar }, async (req, rep) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const gestion = ROLES_GESTION.includes(req.user.rol);
    const [b] = await sql`
      DELETE FROM archivos WHERE id = ${id} AND empresa_id = ${req.user.empresa_id}
      ${gestion ? sql`` : sql`AND creado_por = ${req.user.sub}`}
      RETURNING id`;
    if (!b) throw new HttpError(404, "Archivo no encontrado o sin permiso para borrarlo");
    return rep.code(204).send();
  });
}
