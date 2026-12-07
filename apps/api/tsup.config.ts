import { defineConfig } from "tsup";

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
