/**
 * Construit un bundle de déploiement autonome pour Hostinger mutualisé dans release/hostinger-api.
 *
 * Pourquoi : Hostinger exécute "npm install" (et non pnpm). La dépendance workspace
 * "@fideli/shared": "workspace:*" n'est pas résoluble par npm. Ce script pack @fideli/shared
 * en archive .tgz et écrit un package.json de production autonome pointant vers
 * "file:./vendor/<archive>.tgz". Aucun devDependency ni outil TS n'est installé en production.
 */
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const rootDir = path.resolve(__dirname, "..");
const apiDir = path.join(rootDir, "apps", "api");
const sharedDir = path.join(rootDir, "packages", "shared");
const releaseDir = path.join(rootDir, "release", "hostinger-api");
const vendorDir = path.join(releaseDir, "vendor");

fs.rmSync(releaseDir, { recursive: true, force: true });
fs.mkdirSync(vendorDir, { recursive: true });

// 1. Build à jour de shared et de l'API (inclut la copie des migrations SQL dans dist)
function runPnpm(args, cwd) {
  if (process.platform === "win32") {
    const quoted = args.map((a) => (/[\s&()]/.test(a) ? `"${a}"` : a)).join(" ");
    execFileSync(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", `pnpm ${quoted}`], {
      cwd,
      stdio: "inherit",
    });
  } else {
    execFileSync("pnpm", args, { cwd, stdio: "inherit" });
  }
}

runPnpm(["--filter", "@fideli/shared", "build"], rootDir);
runPnpm(["--filter", "@fideli/api", "build"], rootDir);

// 2. Pack de @fideli/shared en .tgz (contient uniquement dist/ grâce au champ "files")
runPnpm(["pack", "--pack-destination", vendorDir], sharedDir);

const tgzFiles = fs.readdirSync(vendorDir).filter((name) => name.endsWith(".tgz"));
if (tgzFiles.length !== 1) {
  throw new Error(`Archive .tgz inattendue dans ${vendorDir} : ${tgzFiles.join(", ")}`);
}
const sharedTarballName = tgzFiles[0];

// 3. Copie des artefacts compilés de l'API (dist + migrations SQL)
fs.cpSync(path.join(apiDir, "dist"), path.join(releaseDir, "dist"), { recursive: true });
fs.copyFileSync(path.join(apiDir, ".env.example"), path.join(releaseDir, ".env.example"));
fs.copyFileSync(
  path.join(rootDir, "scripts", "check-db-connection.cjs"),
  path.join(releaseDir, "check-db-connection.cjs")
);

// 4. package.json de production autonome (consommable par "npm install --omit=dev")
const apiPkg = JSON.parse(fs.readFileSync(path.join(apiDir, "package.json"), "utf8"));
const deps = { ...apiPkg.dependencies, "@fideli/shared": `file:./vendor/${sharedTarballName}` };

const prodPkg = {
  name: "fideli-salon-api",
  version: apiPkg.version,
  private: true,
  type: "commonjs",
  main: "dist/server.js",
  engines: apiPkg.engines,
  scripts: {
    start: "node dist/server.js",
    migrate: "node dist/db/migrate.js",
    seed: "node dist/db/seed/seed.js",
    superadmin: "node dist/scripts/superadmin.js",
  },
  dependencies: deps,
};

fs.writeFileSync(
  path.join(releaseDir, "package.json"),
  `${JSON.stringify(prodPkg, null, 2)}\n`,
  "utf8"
);

fs.writeFileSync(
  path.join(releaseDir, "LISEZ-MOI.txt"),
  [
    "FideliSalon API - Bundle de production Hostinger",
    "",
    "1. Televersez le contenu de ce dossier dans le repertoire de l'application Node.js.",
    "2. Dans hPanel > Node.js, selectionnez le fichier de demarrage : dist/server.js",
    "3. Configurez les variables d'environnement (ou copiez .env.example en .env et remplissez-le).",
    "4. Verifiez l'acces a Neon (port 5432 + TLS + SQL) via SSH :",
    "     node check-db-connection.cjs",
    "5. Lancez npm install (production) puis les migrations et le seed via SSH :",
    "     npm install --omit=dev",
    "     npm rebuild argon2   (si le module natif n'est pas charge automatiquement)",
    "     node check-db-connection.cjs",
    "     npm run migrate",
    "     npm run superadmin   (cree le super admin : email, nom, mot de passe masque)",
    "     npm run seed   (optionnel : donnees de demonstration + super admin via SEED_*)",
    "6. Le super admin peut aussi etre cree depuis le navigateur sur /#admin (Premiere installation).",
    "7. Guide complet : docs/deployment-hostinger-api.md du depot.",
    "",
  ].join("\n"),
  "utf8"
);

console.log(`\nBundle Hostinger prêt : ${releaseDir}`);
console.log(`  - Fichier de démarrage : dist/server.js`);
console.log(`  - Dépendance shared packagée : vendor/${sharedTarballName}`);
