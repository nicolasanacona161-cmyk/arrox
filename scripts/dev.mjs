// Arranca API (4000) y web (3000) juntos con salida prefijada.
// Requiere Postgres corriendo: en otra terminal `npm run db:start`.
import { spawn } from "node:child_process";

const procs = [
  { name: "api", color: "\x1b[33m", args: ["run", "dev:api"] },
  { name: "web", color: "\x1b[32m", args: ["run", "dev:web"] },
];

const children = procs.map(({ name, color, args }) => {
  const child = spawn("npm", args, { shell: true, env: process.env });
  const prefix = `${color}[${name}]\x1b[0m `;
  const pipe = (stream, out) =>
    stream.on("data", (buf) => {
      for (const line of buf.toString().split(/\r?\n/)) if (line) out.write(prefix + line + "\n");
    });
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on("exit", (code) => console.log(`${prefix}terminó con código ${code}`));
  return child;
});

const stop = () => {
  for (const c of children) c.kill();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
