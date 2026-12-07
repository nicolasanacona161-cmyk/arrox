import { defineConfig } from "tsup";

/**
 * Empaqueta la API en ESM (dist/server.js y dist/jobs.js).
 * Los paquetes del monorepo (@arrox/*) se incluyen en el bundle porque se publican como TypeScript;
 * Prisma (runtime + driver) y pg quedan externos y se resuelven desde node_modules.
 */
export default defineConfig({
  entry: {
    server: "src/server.ts",
    jobs: "src/jobs/run-once.ts",
  },
  format: ["esm"],
  platform: "node",
  target: "node22",
  outDir: "dist",
  clean: true,
  sourcemap: true,
  splitting: false,
  bundle: true,
  noExternal: [/^@arrox\//],
  external: [/^@prisma\//, "pg", /^pg-/],
});
