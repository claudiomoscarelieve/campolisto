import { construirApp } from "./app.js";
import { cargarConfig } from "./config.js";
import { crearDb } from "./db.js";

const config = cargarConfig();
const sql = crearDb(config.databaseUrl);
const app = await construirApp(config, sql);

const cerrar = async () => {
  await app.close();
  await sql.end();
  process.exit(0);
};
process.on("SIGINT", cerrar);
process.on("SIGTERM", cerrar);

await app.listen({ port: config.port, host: "0.0.0.0" });
