# Guide de déploiement Neon PostgreSQL — FideliSalon

Ce guide explique comment créer et configurer la base PostgreSQL **Neon** (région Europe) pour FideliSalon, séparer les environnements de développement et de production avec des **branches**, exécuter les **migrations Drizzle versionnées** et insérer les **données de démonstration** (seed).

> État de vérification : les migrations (`0000`, `0001`) et le seed ont été exécutés et testés sur un vrai serveur PostgreSQL 17 (`embedded-postgres`, migrations lancées **deux fois** pour prouver l'idempotence). La connexion à votre projet Neon réel nécessite vos propres identifiants Neon (`DATABASE_URL` et `DIRECT_URL`), qui ne sont jamais stockés dans Git.

---

## 1. Pourquoi Neon et quelles règles d'architecture ?

FideliSalon s'appuie sur Neon (PostgreSQL managé) pour deux raisons liées à l'hébergement cible :

- **API sur Hostinger mutualisé** : pas de serveur PostgreSQL local, connexions TCP sortantes vers Neon, pool volontairement réduit (`DB_POOL_MAX=5`, plafonné à 5 dans `buildPoolConfig`).
- **Worker WhatsApp (Baileys)** : hébergé séparément (VPS ou PC en développement, jamais sur Hostinger mutualisé), il se connecte à la même base Neon mais par l'intermédiaire des tables partagées (`outbox_messages`, etc.) et d'appels HMAC internes à l'API.

Règles respectées par le code (`apps/api/src/config/db.ts`, `apps/api/src/db/migrate.ts`) :

| Règle | Implémentation réelle |
|---|---|
| Deux chaînes de connexion | `DATABASE_URL` (**pooled**, hôte contenant `-pooler`) pour l'API ; `DIRECT_URL` (**directe**, sans `-pooler`) pour `migrate` et `seed` |
| TLS obligatoire chez Neon | `sslmode=require` dans les deux URL ; SSL activé sauf si `sslmode=disable` (uniquement en test local) |
| Pool `pg` limité | `pg` `8.23.1` (`Pool`), `max = Math.min(DB_POOL_MAX, 5)` (défaut 5), `keepAlive: true` |
| Réveil après inactivité (scale-to-zero) | `DB_CONNECTION_TIMEOUT_MS=20000` (20 s) + `pingDatabase` jusqu'à `DB_WAKE_MAX_ATTEMPTS=3` tentatives avec backoff (`800 ms × tentative`) |
| Pas de rejeu aveugle d'écriture | `queryReadWithRetry` ne réessaie que les erreurs transitoires de connexion sur des lectures ; aucune fonction de retry n'encapsule un `INSERT`/`UPDATE`/`DELETE` aveuglément |
| Migrations fiables | `DIRECT_URL` avec `Pool({ max: 1 })`, table de suivi `drizzle.__drizzle_migrations`, jusqu'à 3 tentatives (Drizzle n'applique que les migrations non encore enregistrées, dans une transaction) |

---

## 2. Créer le projet Neon en région Europe

1. Créez un compte sur [https://neon.tech](https://neon.tech) puis ouvrez la [console Neon](https://console.neon.tech/).
2. Cliquez sur **Create project** (ou **New project**).
3. Renseignez :
   - **Project name** : `fideli-salon`
   - **Postgres version** : **17** (ou version proposée par défaut >= 17 ; le schéma est compatible PostgreSQL 16+).
   - **Region** : choisissez une région **Europe** proche du Gabon (par exemple `eu-central-1` — Francfort, ou une autre région Europe proposée par Neon dans votre plan, comme Paris `eu-west-3` si disponible). Évitez les régions US/Asie (latence réseau supplémentaire depuis Libreville et Hostinger).
   - **Branch name** (branche initiale) : `production` (ou conservez `main` comme branche primaire et créez ensuite une branche dédiée ; ce guide utilise **`production`** comme nom explicite — adaptez si vous gardez `main`).
4. Validez la création. Neon affiche immédiatement une boîte de dialogue **Connection string** : c'est le seul moment où le mot de passe en clair est affiché directement — **copiez-le et conservez-le dans un gestionnaire de mots de passe** (vous pouvez aussi le réinitialiser plus tard dans **Roles / Reset password**).

### Conseil sur le mot de passe dans l'URL

Les chaînes de connexion sont des URL : si votre mot de passe contient `@`, `:`, `/`, `#`, `?` ou `%`, il doit être **encodé en URL** (`encodeURIComponent`) dans `DATABASE_URL` / `DIRECT_URL`. Pour éviter toute erreur, utilisez un mot de passe aléatoire long **alphanumérique** (ex. 32 caractères `[A-Za-z0-9]`).

---

## 3. Séparer développement et production avec les branches Neon

Le principe imposé par la spécification est de **ne jamais développer/tester sur la base de production**.

Dans la console Neon -> projet `fideli-salon` -> **Branches** :

1. La branche primaire (`production` ou `main`) sert à la **production Hostinger**.
2. Cliquez sur **Create branch** :
   - **Name** : `development`
   - **Parent branch** : `production` (copie la structure et les données existantes ; au tout premier jour, elle est vide)
   - **Include data** : laissez activé si vous branchez plus tard, sans importance à la création initiale.
3. Validez. Vous obtenez ainsi deux bases isolées logiquement et physiquement par Neon, chacune avec son propre couple hôte pooled / direct.

Optionnel mais recommandé avant un déploiement risqué : une branche `staging` (ou `preview`) pour tester une migration `drizzle-kit` avant de la passer sur `production`.

> **Protection de production** : dans Neon, vous pouvez marquer la branche `production` comme **Protected branch** (selon votre forfait) afin d'empêcher sa suppression accidentelle et de mieux contrôler les resets.

---

## 4. Récupérer `DATABASE_URL` (pooled) et `DIRECT_URL` (directe)

Pour **chaque branche** (`development` et `production`) :

1. Dans la console Neon, sélectionnez la branche dans le sélecteur de branche en haut (ou **Branches -> [nom] -> Connection string**).
2. Choisissez :
   - **Role** : le rôle créé par Neon (souvent `neondb_owner`, ou un rôle applicatif dédié que vous avez créé — recommandé pour la production à terme).
   - **Database** : `neondb` (nom par défaut de la base).
3. Récupérez les deux formats via l'interrupteur / menu **Connection pooling** (ou l'onglet « Pooled connection ») :

| Variable | Hôte | À quoi elle sert |
|---|---|---|
| `DATABASE_URL` | contient **`-pooler`**, ex. `ep-xxxx-12345678-pooler.eu-central-1.aws.neon.tech` | Application en exécution (`server.ts`), requêtes Drizzle via PgBouncer (transaction pooling) de Neon. Évite d'épuiser les connexions PostgreSQL derrière Hostinger. |
| `DIRECT_URL` | **sans `-pooler`**, ex. `ep-xxxx-12345678.eu-central-1.aws.neon.tech` | `npm run migrate` / `pnpm db:migrate`, `npm run seed` / `pnpm db:seed`, et `drizzle-kit generate` (le DDL et les migrations de session ne passent pas bien par PgBouncer en mode transaction). |

4. Vérifiez que **les deux** se terminent par (ou contiennent) le paramètre **`sslmode=require`** :

```dotenv
# Exemple pour la branche development
DATABASE_URL=postgresql://neondb_owner:MOT_DE_PASSE@ep-xxxx-12345678-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require
DIRECT_URL=postgresql://neondb_owner:MOT_DE_PASSE@ep-xxxx-12345678.eu-central-1.aws.neon.tech/neondb?sslmode=require
```

> **Important — `DIRECT_URL` côté API Hostinger** : l'API au runtime (`dist/server.js`) ne lit que `DATABASE_URL`. `DIRECT_URL` est utilisée par les commandes CLI `migrate` et `seed` (que vous lancerez en SSH sur Hostinger) et par `drizzle-kit` en local. Sur Hostinger en production, vous pouvez renseigner `DIRECT_URL` dans l'environnement du serveur pour simplifier les commandes SSH.

### SSL et certificats (`DB_SSL_REJECT_UNAUTHORIZED`)

`apps/api/.env.example` règle par défaut `DB_SSL_REJECT_UNAUTHORIZED=false` : la connexion est **chiffrée en TLS** (`sslmode=require`) sans exiger la vérification de la chaîne de certification système (utile sur certains hébergements mutualisés dont le magasin de certificats CA est incomplet). Si votre serveur dispose des CA racine à jour, vous pouvez passer `DB_SSL_REJECT_UNAUTHORIZED=true`. Ne mettez **jamais** `sslmode=disable` en production.

---

## 5. Préparer l'environnement local et tester la connexion

### Prérequis

- Node.js **22 LTS** (`>= 22.12.0`, voir `.nvmrc` à la racine ; n'importe quelle version 22.x >= 22.12 convient)
- `pnpm` version **12.31.0** (`corepack enable` puis `corepack use pnpm@12.31.0`, ou `npm install -g pnpm@12.31.0`)

### Installer les dépendances du monorepo

Depuis la racine `fideli-salon` :

```bash
pnpm install
```

### Configurer `apps/api/.env` pour la branche `development`

Copiez le modèle (ne modifiez jamais `.env.example` avec de vrais secrets) :

```powershell
# Sous Windows PowerShell
Copy-Item apps/api/.env.example apps/api/.env
```

```bash
# Sous macOS / Linux / Git Bash
cp apps/api/.env.example apps/api/.env
```

Éditez `apps/api/.env` :

- `DATABASE_URL` = URL **pooled** de la branche **`development`** (`...-pooler...?sslmode=require`)
- `DIRECT_URL` = URL **directe** de la branche **`development`** (`...?sslmode=require`, sans `-pooler`)
- Générez **trois secrets différents** d'au moins 32 caractères pour `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CRON_SECRET` et `INTERNAL_HMAC_SECRET` :

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

- Pour lancer le seed, choisissez deux mots de passe de démonstration (**au moins 10 caractères**) :
  - `SEED_SUPER_ADMIN_PASSWORD`
  - `SEED_STAFF_PASSWORD`
  - `SEED_SUPER_ADMIN_EMAIL` (par défaut `admin@fidelisalon.local` ; pour un compte admin personnel de test, mettez votre propre email).

> `dotenv/config` est chargé par `migrate.ts`, `seed.ts`, `drizzle.config.ts` et `server.ts` : lancés depuis la racine du monorepo via les scripts `pnpm db:migrate` / `pnpm db:seed` (`pnpm --filter @fideli/api ...`), le répertoire courant est `apps/api` et `apps/api/.env` est bien lu automatiquement.

### Tester la connexion TCP / TLS / SQL avant de migrer

Un script de diagnostic autonome (sans dépendance pour DNS + TCP + TLS, utilisant `pg` s'il est installé) est fourni :

```bash
node scripts/check-db-connection.cjs
```

Il affiche l'état de la résolution DNS, l'ouverture TCP vers le port 5432, la poignée de main TLS et l'exécution de `SELECT version()` **sans jamais afficher votre mot de passe**. Code retour `0` si tout est OK, `1` sinon.

---

## 6. Exécuter les migrations Drizzle versionnées

Les migrations SQL sont versionnées et committées dans `apps/api/src/db/migrations/` :

- `0000_last_hedge_knight.sql` : crée les 22 tables (dont les 21 tables minimales de la spécification + `auth_refresh_tokens` pour la rotation des jetons de rafraîchissement), les types `ENUM`, index uniques/composites, clés étrangères (`salon_id`) et contraintes `CHECK`.
- `0001_swift_spencer_smythe.sql` : ajoute `family_id` à `auth_refresh_tokens` (détection de rejeu de jeton par famille d'appareil/session) et son index.

### Commande de migration (développement TypeScript, via `tsx`)

```bash
pnpm db:migrate
```

Cette commande exécute `apps/api/src/db/migrate.ts` (`tsx src/db/migrate.ts`), qui lit **`DIRECT_URL`**, se connecte avec `max: 1` et un délai de connexion de 30 s, et applique uniquement les migrations non enregistrées dans `drizzle.__drizzle_migrations`.

### Commande de migration (artefacts compilés de production)

```bash
pnpm build
pnpm --filter @fideli/api migrate:run
# équivalent direct depuis apps/api : node dist/db/migrate.js
```

`pnpm build` compile TypeScript en CommonJS (`dist/`) **et** copie les fichiers `.sql` + `meta/_journal.json` dans `apps/api/dist/db/migrations` grâce à `apps/api/scripts/copy-migrations.cjs`. Sur Hostinger, c'est cette version compilée (`npm run migrate`) qui est utilisée.

### Règles d'évolution du schéma (phases suivantes)

1. Modifiez les tables dans `apps/api/src/db/schema/*.ts`.
2. Générez une **nouvelle** migration versionnée (jamais modifier une migration déjà appliquée en production) :

   ```bash
   pnpm db:generate
   ```

   (`drizzle-kit` lit `DIRECT_URL` dans `apps/api/.env` via `drizzle.config.ts` — avec une URL factice locale si vous ne faites que générer le SQL sans toucher à la base.)
3. Relisez le SQL généré dans `apps/api/src/db/migrations/000X_*.sql`.
4. Appliquez sur `development` (`pnpm db:migrate`), lancez `pnpm test` et `pnpm typecheck`.
5. Appliquez sur `production` uniquement lors du déploiement correspondant (en SSH sur Hostinger via `npm run migrate` ou en local en pointant temporairement `DIRECT_URL` vers la branche `production` — préférez **SSH sur Hostinger** pour que la chaîne de production ne quitte pas le serveur).
6. N'utilisez **jamais** `drizzle-kit push` en production : uniquement des migrations SQL versionnées revues.

---

## 7. Charger les données de démonstration (seed idempotent)

Le seed (`apps/api/src/db/seed/seed.ts`) est **idempotent** : il vérifie l'existence de chaque enregistrement (par email pour les utilisateurs, par `slug` pour les salons, par `(salon_id, phone_e164)` pour les clients, etc.) et **ne réinitialise jamais les mots de passe des comptes déjà créés**.

```bash
# En développement (lit apps/api/.env via tsx, exécute aussi les migrations avant)
pnpm db:seed

# Ou depuis les artefacts compilés (production / bundle Hostinger)
pnpm build
pnpm --filter @fideli/api seed:run
# Sur Hostinger : npm run migrate && npm run seed
```

Conditions obligatoires : `SEED_SUPER_ADMIN_PASSWORD` et `SEED_STAFF_PASSWORD` doivent contenir **au moins 10 caractères** (sinon le seed échoue immédiatement avec une erreur explicite, aucun mot de passe n'est codé en dur dans le code).

### Ce que crée le seed

- **1 super administrateur** : email = `SEED_SUPER_ADMIN_EMAIL`, téléphone `+24166000001`, `isSuperAdmin = true`, mot de passe = `SEED_SUPER_ADMIN_PASSWORD`.
- **2 salons actifs** (chacun avec abonnement d'essai `TRIAL` de 14 jours, paliers de parrainage par défaut 1 -> -10 %, 3 -> -25 %, 5 -> -50 %, 10 -> -75 % sur les coupes, 1 programme de fidélité à tampons « Carte fidélité 10 passages », 3 prestations, 4 modèles de messages WhatsApp, 1 session `wa_sessions` en statut `DISCONNECTED`) :
  1. `Salon Élégance Libreville` (slug `elegance-libreville`) :
     - Gérant : `gerant.elegance@example.com` (`+24166100002`), rôle `MANAGER`
     - Employée : `employe.elegance@example.com` (`+24166100003`), rôle `EMPLOYEE`
     - Clientes : Aminata Diallo (`+24166110001`, code `ELEGANCE1A`), Brenda Moussavou (`+24166110002`, code `ELEGANCE2B`, filleule d'Aminata -> ligne `referrals` `PENDING`), Chantal Bikie (`+24166110003`, code `ELEGANCE3C`)
  2. `Studio Beauté Akanda` (slug `beaute-akanda`) :
     - Gérant : `gerant.akanda@example.com` (`+24177100002`), rôle `MANAGER`
     - Employée : `employe.akanda@example.com` (`+24177100003`), rôle `EMPLOYEE`
     - Clientes : Doris Meyo (`+24177110001`, code `AKANDA1A`), Estelle Ntoutoume (`+24166110001`, code `AKANDA2B` — **même numéro de téléphone qu'Aminata du salon 1, volontairement** : cela démontre que l'unicité est `(salon_id, phone_e164)` par salon et non globale), Fabiola Obame (`+24177110003`, code `AKANDA3C`, filleule de Doris -> ligne `referrals` `PENDING`)
- Mot de passe de tous les comptes staff (`MANAGER` et `EMPLOYEE`) : **`SEED_STAFF_PASSWORD`**.

> **Sécurité après l'essai** : en production réelle, changez les mots de passe des comptes de démonstration (ou supprimez les comptes staff de test) et retirez `SEED_SUPER_ADMIN_PASSWORD` / `SEED_STAFF_PASSWORD` de l'environnement une fois le premier administrateur réel créé. Comme le seed ne modifie pas les mots de passe existants, le relancer ne cassera pas les mots de passe changés via `/api/v1/auth/password/change`.

---

## 8. Comportement face au réveil (scale-to-zero) de Neon

Sur les offres Neon où la base se met en veille après inactivité :

- La première requête après une période creuse réveille le compute Neon (quelques secondes, parfois davantage sur un plan gratuit très sollicité).
- Côté API (`server.ts`), un `pingDatabase` de préchauffage est lancé dès le démarrage **sans bloquer** l'ouverture du port HTTP (`/health` répond immédiatement 200 même pendant le réveil — séparé de `/health/db` qui teste la base).
- `/health/db` et `pingDatabase` réessaient jusqu'à `DB_WAKE_MAX_ATTEMPTS` (défaut 3) uniquement sur erreurs de connexion transitoires (`ECONNRESET`, `ETIMEDOUT`, `57P03` « cannot_connect_now », etc.).
- Si la base reste injoignable, l'API renvoie `503` avec le code métier `DATABASE_UNAVAILABLE` et un message en français (« La base de données est momentanément indisponible (réveil en cours ou réseau). »), sans fuite de détail technique ni de chaîne de connexion.
- Pour un salon en production active, réglez dans Neon **Settings -> Compute -> Scale to zero** sur un délai plus long (ex. 15 minutes ou désactivé selon votre forfait) afin de limiter les latences de première requête, tout en sachant que le cron worker n'interroge la base de rattrapage que toutes les 15 minutes.

---

## 9. Sauvegardes, branches de restauration et sécurité

- **Historique et point-in-time restore (PITR)** : Neon conserve un historique WAL (durée selon le forfait, réglable dans **Settings -> Storage**). Vous pouvez créer une branche restaurée à un instant T (**Branches -> Create branch -> point in time**) pour vérifier une récupération sans toucher à la production, puis basculer.
- **Migrations et sauvegarde logique** : les schémas de sauvegarde sont gérés par Neon ; pour une copie externe manuelle avant une migration majeure, utilisez une **branche Neon de sauvegarde** (instantané logique copié en quelques secondes via copy-on-write) plutôt qu'un `pg_dump` lourd.
- **Rotation des secrets et mots de passe DB** :
  - Changer le mot de passe d'un rôle dans **Roles -> Reset password**, puis mettre à jour `DATABASE_URL` et `DIRECT_URL` dans l'environnement de l'API et redémarrer l'application sur Hostinger.
  - Changer `JWT_ACCESS_SECRET` invalide immédiatement tous les access tokens existants (les utilisateurs se reconnectent avec leur refresh token encore valide). Changer les deux secrets déconnecte tous les appareils lors du prochain refresh.
- **Filtrage IP (IP Allowlist)** : Hostinger mutualisé ne garantit généralement **pas** une IP sortante unique et fixe pour votre compte. N'activez l'IP Allowlist de Neon que si vous avez confirmé une IP sortante fixe par un test réel (`curl ifconfig.me` depuis SSH sur Hostinger), sinon vous bloquerez l'API après un changement d'IP du serveur mutualisé. L'authentification par mot de passe fort + `sslmode=require` reste obligatoire dans tous les cas.
