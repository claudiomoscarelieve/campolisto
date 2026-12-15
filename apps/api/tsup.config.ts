import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/server.ts", "src/migrate.ts"],
  format: ["esm"],
  target: "node20",
  clean: true,
  // El paquete compartido se publica como TypeScript: se incluye en el bundle.
  noExternal: ["@campolisto/shared"],
});
