/**
 * Démarre l'API FideliSalon (http://localhost:3000) et l'application web (http://localhost:5173)
 * dans le même terminal : `pnpm dev`.
 */
const { spawn } = require("node:child_process");

const isWindows = process.platform === "win32";

function start(label, args) {
  const child = spawn(isWindows ? "pnpm.cmd" : "pnpm", args, {
    stdio: "inherit",
    shell: isWindows,
    env: process.env,
  });
  child.on("error", (error) => {
    console.error(`[${label}] impossible de démarrer : ${error.message}`);
  });
  return child;
}

const children = [
  start("api", ["--filter", "@fideli/shared", "build"]),
];

// Une fois @fideli/shared construit, lancer l'API et le web en parallèle.
children[0].on("exit", (code) => {
  if (code !== 0) {
    process.exitCode = code ?? 1;
    return;
  }

  const api = start("api", ["--filter", "@fideli/api", "dev"]);
  const web = start("web", ["--filter", "@fideli/web", "dev"]);
  const running = [api, web];

  const shutdown = () => {
    for (const child of running) {
      try {
        child.kill();
      } catch {
        // Le processus est déjà arrêté.
      }
    }
  };

  process.on("SIGINT", () => {
    shutdown();
    process.exit(0);
  });
  process.on("SIGTERM", () => {
    shutdown();
    process.exit(0);
  });

  let alive = running.length;
  for (const child of running) {
    child.on("exit", () => {
      alive -= 1;
      if (alive === 0) process.exit(0);
    });
  }
});
