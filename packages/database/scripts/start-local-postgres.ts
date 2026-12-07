import fs from "node:fs";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";

const root = path.resolve(import.meta.dirname, "../../..");
const dataDir = path.join(root, ".data", "postgres");
const PORT = Number(process.env.LOCAL_PG_PORT ?? 5433);
const USER = "arrox";
const PASSWORD = "arrox_local";
const DB = "arrox";

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: USER,
  password: PASSWORD,
  port: PORT,
  persistent: true,
  onLog: () => {},
});

async function main() {
  const firstRun = !fs.existsSync(path.join(dataDir, "PG_VERSION"));
  if (firstRun) {
    console.log("Inicializando cluster de Postgres en", dataDir);
    await pg.initialise();
  }
  await pg.start();
  if (firstRun) {
    await pg.createDatabase(DB);
  }
  console.log(`\nPostgres listo en postgresql://${USER}:${PASSWORD}@localhost:${PORT}/${DB}`);
  console.log("Ctrl+C para detenerlo.\n");

  const stop = async () => {
    console.log("\nDeteniendo Postgres...");
    await pg.stop();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch(async (err) => {
  console.error(err);
  try {
    await pg.stop();
  } catch {}
  process.exit(1);
});
