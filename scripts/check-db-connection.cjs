#!/usr/bin/env node
/**
 * Diagnostic de connexion Hostinger -> Neon PostgreSQL.
 *
 * Usage (sur Hostinger en SSH, depuis le dossier de l'application Node.js) :
 *   node check-db-connection.cjs
 *   node check-db-connection.cjs "postgresql://user:pass@host-pooler.../db?sslmode=require"
 *
 * Étapes :
 *   1. Lecture de DATABASE_URL (argument CLI, variable d'environnement ou fichier .env local).
 *   2. Résolution DNS de l'hôte Neon.
 *   3. Connexion TCP sortante vers le port (5432 par défaut) — détecte un blocage du port 5432.
 *   4. Poignée de main TLS (si sslmode != disable).
 *   5. Si le paquet "pg" est installé : SELECT version() et SELECT 1 (lecture seule) avec mesure de latence.
 *
 * N'affiche jamais le mot de passe ni la chaîne de connexion complète.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const net = require("node:net");
const tls = require("node:tls");
const dns = require("node:dns").promises;
const { createRequire } = require("node:module");

function loadDotEnvIfPresent(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`Délai dépassé (${ms} ms) pour : ${label}`);
      err.code = "ETIMEDOUT";
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function testTcp(host, port, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const socket = net.createConnection({ host, port });
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => {
      const latencyMs = Date.now() - started;
      socket.destroy();
      resolve(latencyMs);
    });
    socket.once("timeout", () => {
      socket.destroy();
      const err = new Error(`Connexion TCP vers ${host}:${port} bloquée ou trop lente (timeout ${timeoutMs} ms).`);
      err.code = "ETIMEDOUT";
      reject(err);
    });
    socket.once("error", (err) => {
      socket.destroy();
      reject(err);
    });
  });
}

function testTls(host, port, servername, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const socket = tls.connect({
      host,
      port,
      servername: servername || host,
      rejectUnauthorized: false, // on vérifie que TLS s'établit, pas ici la chaîne CA système
      ALPNProtocols: ["postgresql"],
    });
    socket.setTimeout(timeoutMs);
    socket.once("secureConnect", () => {
      const latencyMs = Date.now() - started;
      const protocol = socket.getProtocol();
      socket.destroy();
      resolve({ latencyMs, protocol });
    });
    socket.once("timeout", () => {
      socket.destroy();
      const err = new Error(`Poignée de main TLS bloquée avec ${host}:${port} (timeout ${timeoutMs} ms).`);
      err.code = "ETIMEDOUT";
      reject(err);
    });
    socket.once("error", (err) => {
      socket.destroy();
      reject(err);
    });
  });
}

async function main() {
  loadDotEnvIfPresent(path.resolve(process.cwd(), ".env"));
  loadDotEnvIfPresent(path.resolve(__dirname, ".env"));

  const connectionString = process.argv[2] || process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("ERREUR : DATABASE_URL absente. Passez-la en argument ou définissez-la dans .env / l'environnement.");
    process.exit(1);
  }

  let parsed;
  try {
    parsed = new URL(connectionString);
  } catch {
    console.error("ERREUR : DATABASE_URL n'est pas une URL valide (format postgresql://USER:PASSWORD@HOST:PORT/DB?sslmode=require).");
    process.exit(1);
  }

  const host = parsed.hostname;
  const port = Number(parsed.port || 5432);
  const sslmode = parsed.searchParams.get("sslmode") || "require";
  const useSsl = sslmode !== "disable";

  console.log(`Cible : ${parsed.protocol}//***:***@${host}:${port}/${parsed.pathname.replace(/^\//, "")} (sslmode=${sslmode})`);

  // 1. DNS
  try {
    const t0 = Date.now();
    const { address } = await dns.lookup(host);
    console.log(`[OK] DNS : ${host} -> ${address} (${Date.now() - t0} ms)`);
  } catch (err) {
    console.error(`[ÉCHEC] Résolution DNS impossible pour ${host} : ${err.message}`);
    process.exit(1);
  }

  // 2. TCP
  try {
    const tcpMs = await testTcp(host, port, 10000);
    console.log(`[OK] TCP sortant vers le port ${port} ouvert (${tcpMs} ms).`);
  } catch (err) {
    console.error(`[ÉCHEC] Port ${port} injoignable depuis cet hébergement : ${err.message} (code=${err.code || "?"})`);
    if (err.code === "ETIMEDOUT" || err.code === "ECONNREFUSED" || err.code === "EHOSTUNREACH") {
      console.error(
        "DIAGNOSTIC : le port 5432 semble bloqué en sortie sur cet hébergement. " +
          "Appliquez la bascule vers @neondatabase/serverless décrite dans docs/deployment-hostinger-api.md (section 9)."
      );
    }
    process.exit(1);
  }

  // 3. TLS
  if (useSsl) {
    try {
      const { latencyMs, protocol } = await testTls(host, port, host, 10000);
      console.log(`[OK] TLS établi (${protocol || "TLS"}, ${latencyMs} ms).`);
    } catch (err) {
      console.error(`[ÉCHEC] TLS impossible : ${err.message}`);
      process.exit(1);
    }
  }

  // 4. Requête SQL réelle via pg (si installé)
  const requireFromCwd = createRequire(path.join(process.cwd(), "package.json"));
  let pg;
  try {
    pg = requireFromCwd("pg");
  } catch {
    try {
      pg = require("pg");
    } catch {
      pg = null;
    }
  }

  if (!pg) {
    console.log("[INFO] Paquet 'pg' non installé dans ce dossier : test SQL ignoré (relancez après 'npm install --omit=dev').");
    console.log("RÉSULTAT : réseau OK (DNS + TCP" + (useSsl ? " + TLS" : "") + ").");
    return;
  }

  const rejectUnauthorized = String(process.env.DB_SSL_REJECT_UNAUTHORIZED || "false").toLowerCase() === "true";
  const client = new pg.Client({
    connectionString,
    connectionTimeoutMillis: 20000,
    query_timeout: 15000,
    ssl: useSsl ? { rejectUnauthorized } : false,
  });

  try {
    const t0 = Date.now();
    await withTimeout(client.connect(), 22000, "client.connect (réveil Neon inclus)");
    const connectMs = Date.now() - t0;
    const t1 = Date.now();
    const result = await client.query("SELECT version() AS version, current_database() AS db, now() AS now_utc");
    const queryMs = Date.now() - t1;
    console.log(`[OK] Connexion PostgreSQL établie en ${connectMs} ms, SELECT 1/version() en ${queryMs} ms.`);
    console.log(`     Base : ${result.rows[0].db} | Heure serveur UTC : ${result.rows[0].now_utc}`);
    console.log(`     Version : ${String(result.rows[0].version).slice(0, 80)}`);
    console.log("RÉSULTAT : connexion Neon complète OK depuis cet hébergement.");
  } catch (err) {
    console.error(`[ÉCHEC] Connexion/requête PostgreSQL : ${err.message} (code=${err.code || "?"})`);
    process.exitCode = 1;
  } finally {
    await client.end().catch(() => {});
  }
}

main().catch((err) => {
  console.error("Erreur inattendue :", err && err.message ? err.message : err);
  process.exit(1);
});
