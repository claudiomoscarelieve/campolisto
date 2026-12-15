function requerida(nombre: string): string {
  const valor = process.env[nombre];
  if (!valor) throw new Error(`Falta la variable de entorno ${nombre} (ver apps/api/.env.example)`);
  return valor;
}

export function cargarConfig() {
  return {
    databaseUrl: requerida("DATABASE_URL"),
    jwtSecret: requerida("JWT_SECRET"),
    port: Number(process.env.PORT ?? 3000),
    corsOrigins: (process.env.CORS_ORIGINS ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  };
}

export type Config = ReturnType<typeof cargarConfig>;
