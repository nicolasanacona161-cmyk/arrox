// PM2: mantiene vivos la API, la web y los jobs en el servidor.
//   npm i -g pm2 && pm2 start infra/aws/ecosystem.config.cjs && pm2 save && pm2 startup
module.exports = {
  apps: [
    {
      name: "arrox-api",
      cwd: "/opt/arrox/apps/api",
      script: "dist/server.js",
      node_args: "--env-file=/opt/arrox/.env",
      env: { NODE_ENV: "production", JOBS_ENABLED: "true" },
      max_memory_restart: "300M",
    },
    {
      name: "arrox-web",
      cwd: "/opt/arrox/apps/web",
      // npm workspaces sube next a la raíz del monorepo
      script: "../../node_modules/next/dist/bin/next",
      args: "start --port 3000",
      env: { NODE_ENV: "production", API_INTERNAL_URL: "http://127.0.0.1:4000" },
      max_memory_restart: "400M",
    },
  ],
};
