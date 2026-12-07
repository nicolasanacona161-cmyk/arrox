// Arranque de Arrox con un solo comando (lo usa "Iniciar Arrox.cmd").
// 1) prepara .env y la base de datos la primera vez  2) levanta Postgres, API y web
// 3) abre el navegador.  Ctrl+C (o cerrar la ventana) lo detiene todo.
import { execSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);

const URL_WEB = "http://localhost:3000";
const DATA_DIR = path.join(root, ".data", "postgres");
const SEEDED_MARK = path.join(root, ".data", ".seeded");
const PG_PORT = 5433;

const log = (msg) => console.log(`\x1b[32m[arrox]\x1b[0m ${msg}`);
const fail = (msg) => {
  console.error(`\x1b[31m[arrox] ${msg}\x1b[0m`);
  process.exit(1);
};
const run = (cmd) => execSync(cmd, { stdio: "inherit", env: process.env });

async function portBusy(port) {
  const net = await import("node:net");
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once("error", () => resolve(true));
    s.once("listening", () => s.close(() => resolve(false)));
    s.listen(port, "127.0.0.1");
  });
}

async function waitFor(url, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

async function main() {
  // ── 1. Configuración ──
  if (!fs.existsSync(path.join(root, "node_modules"))) {
    log("Instalando dependencias (solo la primera vez, tarda unos minutos)...");
    run("npm install");
  }
  if (!fs.existsSync(path.join(root, ".env"))) {
    fs.copyFileSync(path.join(root, ".env.example"), path.join(root, ".env"));
    log("Creé el archivo .env a partir de .env.example");
  }

  for (const port of [3000, 4000]) {
    if (await portBusy(port)) fail(`El puerto ${port} está ocupado. ¿Ya tienes Arrox abierto en otra ventana? Ciérrala y vuelve a intentar.`);
  }

  // ── 2. Base de datos (Postgres embebido, en .data/postgres) ──
  const { default: EmbeddedPostgres } = await import("embedded-postgres");
  const firstRun = !fs.existsSync(path.join(DATA_DIR, "PG_VERSION"));
  const pg = new EmbeddedPostgres({
    databaseDir: DATA_DIR,
    user: "arrox",
    password: "arrox_local",
    port: PG_PORT,
    persistent: true,
    onLog: () => {},
  });

  if (await portBusy(PG_PORT)) {
    log(`Postgres ya está corriendo en el puerto ${PG_PORT}; lo uso.`);
  } else {
    // Si la vez anterior se cerró a la fuerza queda un bloqueo viejo: se borra.
    const pid = path.join(DATA_DIR, "postmaster.pid");
    if (fs.existsSync(pid)) fs.rmSync(pid);
    if (firstRun) {
      log("Creando la base de datos local (solo la primera vez)...");
      await pg.initialise();
    }
    await pg.start();
    if (firstRun) await pg.createDatabase("arrox");
    log("Base de datos lista.");
  }

  run("npm run db:generate --silent");
  run("npm run db:deploy --silent");
  if (!fs.existsSync(SEEDED_MARK)) {
    log("Cargando usuarios y datos de ejemplo...");
    run("npm run db:seed --silent");
    fs.writeFileSync(SEEDED_MARK, new Date().toISOString());
  }

  // ── 3. API + web ──
  log("Arrancando la API y la página...");
  const children = ["dev:api", "dev:web"].map((script) =>
    spawn(`npm run ${script}`, { shell: true, stdio: "inherit", env: process.env }),
  );

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    log("Deteniendo Arrox...");
    for (const c of children) {
      try {
        // En Windows hay que matar el árbol de procesos de npm.
        if (process.platform === "win32") execSync(`taskkill /pid ${c.pid} /T /F`, { stdio: "ignore" });
        else c.kill("SIGINT");
      } catch {}
    }
    try {
      await pg.stop();
    } catch {}
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  process.on("SIGHUP", stop);

  if (await waitFor(`${URL_WEB}/api/v1/health`, 180_000)) {
    console.log(`
\x1b[32m  ✔ Arrox está corriendo en ${URL_WEB}\x1b[0m

    Administrador:  admin@arrox.local    / Admin12345
    Tendero prueba: tendero@arrox.local  / Tendero12345

    Para detener: cierra esta ventana o presiona Ctrl+C.
`);
    const opener = process.platform === "win32" ? `start "" ${URL_WEB}` : process.platform === "darwin" ? `open ${URL_WEB}` : `xdg-open ${URL_WEB}`;
    try {
      execSync(opener, { stdio: "ignore" });
    } catch {}
  } else {
    console.error("\x1b[31m[arrox] La página no respondió a tiempo. Revisa los mensajes de arriba.\x1b[0m");
  }
}

main().catch((err) => fail(err?.message ?? String(err)));
