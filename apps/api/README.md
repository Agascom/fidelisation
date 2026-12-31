# FideliSalon — API REST

API REST de la plateforme SaaS **FideliSalon** (fidélité, forfaits, rendez-vous et relances pour salons de coiffure, barbiers et instituts de beauté à Libreville, Gabon).

- **Runtime** : Node.js ≥ 22 (CommonJS)
- **Framework** : Express 5
- **Base de données** : PostgreSQL (Neon) via **Drizzle ORM**
- **Validation** : Zod (schémas stricts partagés via `@fideli/shared`)
- **Authentification** : JWT courts + refresh tokens rotatifs (hash SHA-256), mots de passe Argon2id
- **Tests** : Vitest + Supertest sur un **vrai PostgreSQL 17 éphémère** (`embedded-postgres`, aucun mock DB)

> Le nom commercial est configurable via la variable d'environnement `BRAND_NAME` (défaut `FideliSalon`), défini dans `packages/shared/src/constants/index.ts`.

---

## Installation

Depuis la **racine du monorepo** (npm workspaces géré par pnpm) :

```bash
pnpm install
```

Puis configurer l'environnement de l'API :

```bash
# Windows PowerShell
Copy-Item apps/api/.env.example apps/api/.env
# macOS / Linux
# cp apps/api/.env.example apps/api/.env
```

Renseignez dans `apps/api/.env` :

- `DATABASE_URL` (pooled, hôte avec `-pooler`) et `DIRECT_URL` (directe, sans `-pooler`), toutes deux avec `sslmode=require` pour Neon.
- Des secrets aléatoires distincts d'au moins 32 caractères :

```bash
node -e "const c=require('crypto'); for (const k of ['JWT_ACCESS_SECRET','JWT_REFRESH_SECRET','CRON_SECRET','INTERNAL_HMAC_SECRET']) console.log(k+'='+c.randomBytes(48).toString('hex'))"
```

- `SEED_SUPER_ADMIN_PASSWORD` et `SEED_STAFF_PASSWORD` (≥ 10 caractères ; aucun mot de passe en dur dans le code).

---

## Dépendances principales

| Bibliothèque | Version | Rôle |
|---|---|---|
| `express` | 5.3.0 | API HTTP REST |
| `zod` | 4.6.7 | Validation stricte des entrées (`.strict()`) |
| `drizzle-orm` / `drizzle-kit` | 0.45.4 / 0.31.11 | ORM PostgreSQL et migrations SQL versionnées |
| `pg` | 8.23.1 | Pool PostgreSQL (max 5 connexions, SSL) |
| `argon2` | 0.45.3 | Hachage des mots de passe (Argon2id) |
| `jsonwebtoken` | 9.0.3 | Jetons d'accès JWT courts (HS256) |
| `cors` | 2.8.6 | Politique CORS restreinte par liste d'origines |
| `dotenv` | 18.0.10 | Chargement `.env` sans écraser `process.env` |
| `qrcode` | 1.5.4 | Génération des QR codes de cartes |
| `@fideli/shared` | workspace | Constantes, `AppError`, téléphones E.164, schémas Zod, DTO |

Dépendances de développement : `typescript` 5.9.3, `tsx` 4.23.16, `vitest` 5.1.2, `supertest` 7.3.2, `embedded-postgres` 17.12.0-beta.19, `drizzle-kit`.

---

## Variables d'environnement

Voir [`apps/api/.env.example`](.env.example) pour la liste complète et commentée. Variables essentielles :

| Variable | Description |
|---|---|
| `NODE_ENV` | `development` \| `test` \| `production` |
| `PORT` | Port d'écoute HTTP (Hostinger injecte `PORT` automatiquement) |
| `BRAND_NAME` | Nom commercial affiché (défaut `FideliSalon`) |
| `DATABASE_URL` | Chaîne **pooled** Neon (runtime API) |
| `DIRECT_URL` | Chaîne **directe** Neon (migrations et seed) |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | Secrets JWT (≥ 32 car., distincts en production) |
| `ACCESS_TOKEN_TTL_SECONDS` | Durée de vie du jeton d'accès (défaut 900) |
| `REFRESH_TOKEN_TTL_DAYS` | Durée de vie du refresh token (défaut 30) |
| `CORS_ORIGINS` | Origines autorisées séparées par des virgules (pas `*` en production) |
| `CRON_SECRET` | Secret des routes internes `/internal/cron/*` |
| `INTERNAL_HMAC_SECRET` | Secret HMAC pour la communication avec le worker WhatsApp |
| `SEED_SUPER_ADMIN_EMAIL` / `SEED_SUPER_ADMIN_PASSWORD` / `SEED_STAFF_PASSWORD` | Comptes de démonstration du seed |
| `PUBLIC_API_URL` / `PUBLIC_WEB_URL` | URL publiques (liens de carte) |
| `DB_SSL_REJECT_UNAUTHORIZED` | `false` = TLS requis, certificat non vérifié (Neon) |

> **Aucun secret n'est codé en dur.** Le `.gitignore` bloque `.env` et `.env.*` (sauf `.env.example`).

---

## Commandes

Exécutées depuis la racine du monorepo (via `pnpm --filter @fideli/api …`) ou depuis `apps/api`.

| Commande | Effet |
|---|---|
| `pnpm dev:api` | Build de `shared` puis API en rechargement à chaud (`tsx watch src/server.ts`) |
| `pnpm start:api` | Démarre l'API compilée (`node dist/server.js`, exige `pnpm build`) |
| `pnpm build` | Compile `shared`, l'API (CommonJS dans `dist/`) et copie les migrations |
| `pnpm typecheck` | Vérification TypeScript stricte (incluant les tests) |
| `pnpm test` | Tous les tests (shared + API sur PostgreSQL 17 réel) |
| `pnpm db:generate` | Génère une migration SQL Drizzle depuis `src/db/schema` |
| `pnpm db:migrate` | Applique les migrations sur `DIRECT_URL` |
| `pnpm db:seed` | Seed idempotent (migrations d'abord, puis données de démo) |
| `pnpm superadmin` | Crée ou réinitialise un super administrateur |
| `pnpm bundle:hostinger` | Génère le bundle autonome de production `release/hostinger-api` |

Scripts équivalents dans `apps/api` : `dev`, `build`, `start`, `typecheck`, `test`, `test:watch`, `db:generate`, `db:migrate`, `db:seed`, `superadmin`, `migrate:run`, `seed:run`, `superadmin:run`.

---

## Migrations

Les migrations SQL versionnées vivent dans `src/db/migrations` et sont appliquées via `DIRECT_URL`.

```bash
# Après avoir modifié src/db/schema :
pnpm db:generate          # génère le fichier SQL + met à jour le journal

# Appliquer les migrations (développement / production) :
pnpm db:migrate
```

En production (SSH Hostinger), après `pnpm build` :

```bash
node dist/db/migrate.js
```

Migrations existantes :

| Fichier | Contenu |
|---|---|
| `0000_last_hedge_knight` | Création initiale (22 tables) |
| `0001_swift_spencer_smythe` | `family_id` sur `auth_refresh_tokens` (révocation de famille) |
| `0002_nasty_khan` | Colonnes fidélité sur `visits` |
| `0003_magical_wild_child` | Forfaits (`client_passes`, `pass_plans`, `pass_transactions`), IA |
| `0004_appointment_employee_assignment` | `assigned_membership_id` sur `appointments` (affectation employé) |
| `0005_service_details` | `description`, `category`, `relance_delay_days` sur `services` |

---

## Lancement local

```bash
pnpm dev:api
```

L'API écoute sur `PORT` (défaut 3000). Points de vérification :

- Page d'accueil JSON : <http://localhost:3000/>
- Liveness : <http://localhost:3000/health>
- Readiness PostgreSQL (réveille Neon) : <http://localhost:3000/health/db>
- Document OpenAPI 3.1 : <http://localhost:3000/openapi.json>
- Interface ReDoc : <http://localhost:3000/docs>

> Sans Neon sous la main, les tests utilisent leur propre PostgreSQL jetable (`embedded-postgres`) : aucune installation locale requise pour `pnpm test`.

---

## Tests

```bash
pnpm test
```

Les tests **ne simulent jamais la base de données** : les suites d'intégration démarrent un vrai PostgreSQL 17, appliquent les migrations **deux fois** (preuve d'idempotence), lancent le seed **deux fois**, puis exécutent des requêtes HTTP réelles via Supertest.

| Suite | Couverture |
|---|---|
| `packages/shared` | Normalisation E.164 gabonaise, schémas Zod, `AppError` |
| `tests/unit/config-and-utils.test.ts` | Parsing environnement, utilitaires cryptographiques |
| `tests/integration/auth.test.ts` | Login, `/me`, rotation refresh, rejeu, logout, changement de mot de passe |
| `tests/integration/setup.test.ts` | Première installation super administrateur |
| `tests/integration/isolation.test.ts` | **14 scénarios** d'isolation multi-salons et RBAC |
| `tests/integration/passes.test.ts` | Forfaits : catalogue, décompte, gestes, relances |
| `tests/integration/appointments.test.ts` | Rendez-vous : création, chevauchements, statuts, créneaux, isolation |
| `tests/integration/internal-auth.test.ts` | Middlewares cron (secret) et worker (HMAC) |

Pour utiliser une base externe à la place d'`embedded-postgres` : définissez `TEST_DATABASE_URL` **et** `ALLOW_DESTRUCTIVE_TEST_DB=true`.

---

## Build de production

```bash
pnpm build                 # compile shared + api (dist/) + copie les migrations
node dist/server.js        # démarre l'API compilée (respecte process.env.PORT)
```

---

## Déploiement Hostinger (mutualisé, Node.js)

Hostinger exécute `npm install` (et non pnpm) : la dépendance workspace `@fideli/shared` n'est pas résoluble par npm. Le script `scripts/build-hostinger-bundle.cjs` packe `@fideli/shared` en archive `.tgz` et écrit un `package.json` de production autonome.

```bash
pnpm bundle:hostinger      # génère release/hostinger-api
```

Ensuite, sur Hostinger (voir [`docs/deployment-hostinger-api.md`](../../docs/deployment-hostinger-api.md) pour le pas-à-pas complet) :

1. Téléversez le contenu de `release/hostinger-api` dans le répertoire de l'application Node.js.
2. Dans hPanel > Node.js, sélectionnez le fichier de démarrage : `dist/server.js`.
3. Configurez les variables d'environnement (ou copiez `.env.example` en `.env`).
4. Vérifiez l'accès à Neon via SSH : `node check-db-connection.cjs`.
5. Installez, migrez et créez le super admin :
   ```bash
   npm install --omit=dev
   npm rebuild argon2        # si le module natif n'est pas chargé automatiquement
   node check-db-connection.cjs
   npm run migrate
   npm run superadmin        # email, nom, mot de passe masqué
   ```

L'API ne dépend **ni d'un processus permanent, ni de WebSocket entrant** : elle est compatible avec l'exécution Passenger de Hostinger. Les crons Hostinger appellent les routes protégées `/internal/cron/*` (en-tête `x-cron-secret`).

---

## Conventions

- **TypeScript strict** partout (`strict: true`, `noUncheckedIndexedAccess`).
- Code et identifiants techniques en **anglais** ; messages d'erreur utilisateur (`error.message`) et documentation en **français**.
- Clés primaires `uuid` ; montants en **FCFA/XAF entiers** ; dates en `timestamptz` (UTC), fuseau métier `Africa/Libreville`.
- Format d'erreur uniforme :
  ```json
  { "error": { "code": "INSUFFICIENT_ROLE", "message": "Votre rôle ne permet pas d'effectuer cette action.", "requestId": "…" } }
  ```
