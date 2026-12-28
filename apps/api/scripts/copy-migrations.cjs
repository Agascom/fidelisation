const fs = require("node:fs");
const path = require("node:path");

const sourceDir = path.resolve(__dirname, "../src/db/migrations");
const targetDir = path.resolve(__dirname, "../dist/db/migrations");

fs.rmSync(targetDir, { recursive: true, force: true });
fs.cpSync(sourceDir, targetDir, { recursive: true });

const entries = fs.readdirSync(targetDir).filter((name) => name.endsWith(".sql"));
if (entries.length === 0) {
  throw new Error(`Aucune migration SQL copiée depuis ${sourceDir}`);
}

console.log(`Migrations SQL copiées vers ${targetDir} (${entries.length} fichier(s)).`);
