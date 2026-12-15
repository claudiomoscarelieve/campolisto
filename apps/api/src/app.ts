import Fastify from "fastify";
import cors from "@fastify/cors";
import jwt from "@fastify/jwt";
import { ZodError } from "zod";
import type { Config } from "./config.js";
import type { Sql } from "./db.js";
import { HttpError } from "./errores.js";
import { rutasAuth } from "./auth.js";
import { rutasCatalogos } from "./rutas/catalogos.js";
import { rutasLotes } from "./rutas/lotes.js";
import { rutasLabores } from "./rutas/labores.js";
import { rutasSync } from "./rutas/sync.js";
import { rutasReportes } from "./rutas/reportes.js";
import { rutasStock } from "./rutas/stock.js";
import { rutasOrdenes } from "./rutas/ordenes.js";
import { rutasMonitoreos } from "./rutas/monitoreos.js";
import { rutasArchivos } from "./rutas/archivos.js";
import { rutasFicha } from "./rutas/ficha.js";

export async function construirApp(config: Config, sql: Sql, opciones: { logger?: boolean } = {}) {
  const app = Fastify({ logger: opciones.logger ?? true });

  await app.register(cors, { origin: config.corsOrigins.length ? config.corsOrigins : true });
  await app.register(jwt, { secret: config.jwtSecret });

  app.setErrorHandler((err, req, rep) => {
    if (err instanceof ZodError) {
      return rep.code(400).send({ error: "Datos inválidos", detalles: err.issues });
    }
    if (err instanceof HttpError) {
      return rep.code(err.status).send({ error: err.message });
    }
    const codigoPg = (err as { code?: string }).code;
    if (codigoPg === "23505") return rep.code(409).send({ error: "El registro ya existe" });
    if (codigoPg === "23503") return rep.code(409).send({ error: "El registro está referenciado o referencia a otro inexistente" });
    if (codigoPg === "23514" || codigoPg === "22P02" || codigoPg === "XX000") {
      return rep.code(400).send({ error: "Datos inválidos" });
    }
    const e = err as { statusCode?: number; message?: string };
    if (typeof e.statusCode === "number" && e.statusCode < 500) {
      return rep.code(e.statusCode).send({ error: e.message });
    }
    req.log.error(err);
    return rep.code(500).send({ error: "Error interno" });
  });

  app.get("/salud", async () => {
    await sql`SELECT 1`;
    return { ok: true };
  });

  await rutasAuth(app, sql);
  await rutasCatalogos(app, sql);
  await rutasLotes(app, sql);
  await rutasLabores(app, sql);
  await rutasSync(app, sql);
  await rutasReportes(app, sql);
  await rutasStock(app, sql);
  await rutasOrdenes(app, sql);
  await rutasMonitoreos(app, sql);
  await rutasArchivos(app, sql);
  await rutasFicha(app, sql);

  return app;
}
