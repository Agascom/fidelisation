import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { shouldUseSsl, type AppDatabase } from "../config/db";
import { upsertSuperAdmin } from "../services/superadmin.service";

interface CliArgs {
  email?: string;
  password?: string;
  name?: string;
  help?: boolean;
}

const USAGE = [
  "Usage : pnpm superadmin [-- --email <email> --password <motdepasse> [--name <nom>]]",
  "",
  "Crée un compte super administrateur, ou réinitialise celui qui a cet email",
  "(mot de passe mis à jour, rôle super admin rétabli, sessions révoquées).",
  "",
  "Sans options dans un terminal, la commande pose les questions (mot de passe masqué).",
  "La connexion utilise DIRECT_URL (ou DATABASE_URL) définie dans apps/api/.env.",
].join("\n");

/** Analyse les options de la ligne de commande (`--email`, `--password`, `--name`). */
export function parseSuperAdminArgs(argv: string[]): CliArgs {
  const result: CliArgs = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === undefined || arg === "--") continue;
    const next = argv[i + 1];

    if (arg === "--help" || arg === "-h") {
      result.help = true;
      continue;
    }
    if (arg === "--email" || arg === "-e") {
      if (!next) throw new Error("Option --email : une valeur est attendue.");
      result.email = next;
      i += 1;
      continue;
    }
    if (arg === "--password" || arg === "-p") {
      if (!next) throw new Error("Option --password : une valeur est attendue.");
      result.password = next;
      i += 1;
      continue;
    }
    if (arg === "--name" || arg === "-n") {
      if (!next) throw new Error("Option --name : une valeur est attendue.");
      result.name = next;
      i += 1;
      continue;
    }
    if (arg.startsWith("--email=")) {
      result.email = arg.slice("--email=".length);
      continue;
    }
    if (arg.startsWith("--password=")) {
      result.password = arg.slice("--password=".length);
      continue;
    }
    if (arg.startsWith("--name=")) {
      result.name = arg.slice("--name=".length);
      continue;
    }
    throw new Error(`Option inconnue : ${arg}\n\n${USAGE}`);
  }
  return result;
}

/** Saisie d'un mot de passe sans l'afficher (terminal interactif uniquement). */
function askHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(new Error("Saisie masquée indisponible : utilisez l'option --password."));
      return;
    }
    const stdin = process.stdin;
    process.stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";

    const cleanup = (): void => {
      stdin.removeListener("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
    };

    const onData = (chunk: string): void => {
      for (const ch of chunk) {
        if (ch === "\u0003") {
          cleanup();
          process.stdout.write("\n");
          reject(new Error("Commande annulée."));
          return;
        }
        if (ch === "\r" || ch === "\n") {
          cleanup();
          process.stdout.write("\n");
          resolve(value);
          return;
        }
        if (ch === "\u007f" || ch === "\b") {
          value = value.slice(0, -1);
          continue;
        }
        if (ch >= " ") value += ch;
      }
    };

    stdin.on("data", onData);
  });
}

async function runCli(): Promise<void> {
  const args = parseSuperAdminArgs(process.argv.slice(2));
  if (args.help) {
    console.log(USAGE);
    return;
  }

  let email = args.email?.trim() ?? "";
  let password = args.password ?? "";
  let fullName = args.name?.trim() ?? "";
  const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY);

  if ((!email || !password) && !interactive) {
    throw new Error(`Options --email et --password requises hors terminal interactif.\n\n${USAGE}`);
  }

  if (interactive) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      if (!email) {
        const answer = await rl.question("Email du super administrateur : ");
        email = answer.trim();
      }
      if (!fullName) {
        const answer = await rl.question("Nom complet [Super Admin] : ");
        fullName = answer.trim() || "Super Admin";
      }
    } finally {
      rl.close();
    }
    if (!password) {
      password = await askHidden("Mot de passe (10 caractères minimum, masqué) : ");
      const confirmation = await askHidden("Confirmez le mot de passe : ");
      if (password !== confirmation) {
        throw new Error("Les deux mots de passe ne correspondent pas.");
      }
    }
  }

  const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DIRECT_URL ou DATABASE_URL est requise (renseignez apps/api/.env).");
  }

  const pool = new Pool({
    connectionString,
    max: 2,
    connectionTimeoutMillis: 30_000,
    ssl: shouldUseSsl(connectionString) ? { rejectUnauthorized: false } : false,
  });

  try {
    const db = drizzle(pool) as unknown as AppDatabase;
    const result = await upsertSuperAdmin(db, {
      email,
      password,
      ...(fullName ? { fullName } : {}),
    });

    console.log(
      result.created
        ? "Compte super administrateur créé avec succès."
        : "Compte super administrateur mis à jour (mot de passe réinitialisé, sessions révoquées)."
    );
    console.log(`  Email : ${result.email}`);
    console.log(`  Nom   : ${result.fullName}`);
    const webUrl = (process.env.PUBLIC_WEB_URL ?? "http://localhost:5173").replace(/\/+$/, "");
    console.log(`  Console : ${webUrl}/#admin`);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  runCli().catch((error: unknown) => {
    console.error("Échec :", error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
