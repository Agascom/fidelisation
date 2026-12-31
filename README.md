# FideliSalon

Plateforme **SaaS multi-salons de fidélité, parrainage et relance WhatsApp** destinée aux salons de coiffure, instituts de beauté et services à visites fréquentes de **Libreville (Gabon)**.

Le nom commercial de la plateforme est configurable via la variable d'environnement **`BRAND_NAME`** (valeur par défaut `FideliSalon`).

---

## État d'avancement du projet

Le développement suit le découpage en **phases A → G** : une phase est livrée, testée et documentée, puis on attend la validation avant de commencer la suivante. Chaque phase est vérifiée par `pnpm test` (backend sur vrai PostgreSQL) et `pnpm --filter @fideli/web build` (frontend TypeScript strict).

| Phase | Contenu | Statut |
|---|---|---|
| **A — Architecture et authentification** | Monorepo, schéma Neon Drizzle et migrations versionnées, authentification sécurisée (Argon2id, JWT courts, refresh tokens rotatifs avec révocation de famille), RBAC (Super Admin / Gérant / Employé), isolation multi-salons, OpenAPI 3.1. Frontend : socle React + Vite + Tailwind + TanStack Query + React Router, client API centralisé, contexte d'authentification, layouts et routes protégées par rôle, carte client PWA conservée | Livrée |
| **B — Administration SaaS** | Dashboard super admin connecté aux statistiques réelles, gestion des salons (création/modification/activation/suspension), gestion des abonnements (formule, statut, montant XAF, dates), comptes administrateurs, journaux | Livrée |
| **C — Gestion du salon** | Salon actif (sélecteur + persistance), dashboard gérant, clients (liste/recherche/création/modification), caisse, employés, paramètres du salon | Livrée |
| **D — Fidélité et caisse** | Cartes de fidélité (programme, couleurs, QR), page publique client `/c/:token` (progression, tampons, récompenses, forfait, RDV, consentements), caisse complète (scan, tampon, récompense, déduction forfait, prestation réalisée) | Livrée |
| **E — Prestations et forfaits** | Catalogue de prestations (catégorie, délai de relance, coupe), formules de forfaits (activation/désactivation), forfaits clients (activation manuelle, séance, geste, prolongation, annulation), historique des ventes (filtrage période/employé, payées/offertes/forfait) | Livrée |
| **F — Agenda** | Vue journalière (grille horaire, statuts colorés, actions rapides), vue hebdomadaire, créneaux disponibles réels (`/available-slots`), création de rendez-vous avec affectation employé, **prévention des chevauchements**, agenda employé | Livrée |
| **G — Finalisation** | Tests d'intégration des rendez-vous (chevauchements, statuts, créneaux, isolation), corrections des désalignements frontend/backend (formats de liste `{ data, pagination }`, champs prestations et forfaits), documentation (README API et Web), build de production et bundle Hostinger | Livrée |

Le nom commercial `FideliSalon` est défini dans une **constante centrale** (`packages/shared/src/constants/index.ts`, `DEFAULT_BRAND_NAME`), surchargeable via la variable d'environnement `BRAND_NAME`.

Documentation dédiée : [API](apps/api/README.md) · [Web](apps/web/README.md) · [Déploiement Neon](docs/deployment-neon.md) · [Déploiement Hostinger](docs/deployment-hostinger-api.md).

---

## Architecture du monorepo

```text
fideli-salon/
├── apps/
│   ├── api/                  # API REST Express 5 + Zod 4 + Drizzle ORM (Hostinger mutualisé, CommonJS)
│   ├── wa-worker/            # (Prévu Phase 4) Worker Baileys séparé, déployé sur VPS / PC dev uniquement
│   ├── mobile/               # (Prévu Phase 2) Application Expo React Native (gérant / employé)
│   └── web/                  # (Prévu Phases 2 & 6) Carte client PWA + interface super admin (React + Vite)
├── packages/
│   └── shared/               # @fideli/shared : constantes, AppError, téléphones E.164, schémas Zod, DTO (CommonJS)
├── scripts/
│   ├── build-hostinger-bundle.cjs   # Produit release/hostinger-api autonome (npm-compatible)
│   └── check-db-connection.cjs      # Diagnostic DNS + TCP 5432 + TLS + SQL (sans afficher le mot de passe)
├── docs/
│   ├── deployment-neon.md           # Guide pas à pas Neon (Europe, branches, migrations, seed, réveil)
│   └── deployment-hostinger-api.md  # Guide pas à pas Hostinger (bundle, Node 22, 5432, cron, fallback)
├── package.json
├── pnpm-workspace.yaml
└── tsconfig.base.json
```

### Versions exactes verrouillées (installées après vérification npm)

| Bibliothèque | Version exacte | Rôle |
|---|---|---|
| Node.js (cible) | `>= 22.12.0` (`.nvmrc` = `22`) | Runtime cible (Hostinger 22.x / VPS) |
| `pnpm` | `12.31.0` (`packageManager`) | Gestionnaire de workspace |
| `typescript` | `5.9.3` | Compilation stricte (`strict: true`), module **CommonJS** pour `shared` et `api` |
| `express` (`@types/express`) | `5.3.0` (`5.0.6`) | API HTTP REST |
| `zod` | `4.6.7` | Validation stricte des entrées (`.strict()`) |
| `drizzle-orm` / `drizzle-kit` | `0.45.4` / `0.31.11` | ORM PostgreSQL et migrations SQL versionnées |
| `pg` | `8.23.1` | Pool PostgreSQL (max 5 connexions, SSL) |
| `argon2` | `0.45.3` | Hachage des mots de passe (Argon2id) |
| `jsonwebtoken` | `9.0.3` | Jetons d'accès JWT courts (HS256) |
| `cors` | `2.8.6` | Politique CORS restreinte par liste d'origines |
| `dotenv` | `18.0.10` | Chargement `.env` sans écraser `process.env` existant |
| `libphonenumber-js` | `1.13.19` | Normalisation téléphonique E.164 (règle Gabon validée ITU) |
| `tsx` | `4.23.16` | Exécution TS en développement (`dev`, `migrate`, `seed`) |
| `vitest` | `5.1.2` | Tests unitaires et d'intégration |
| `supertest` | `7.3.2` | Tests HTTP contre l'application Express |
| `embedded-postgres` | `17.12.0-beta.19` (devDep uniquement) | Vrai PostgreSQL 17 éphémère pour les tests (aucun mock DB) |

---

## Démarrage rapide en local

### 1. Prérequis

- **Node.js >= 22.12.0** (Node 22 LTS recommandé ; `corepack` inclus pour `pnpm`).
- **`pnpm@12.31.0`** :

  ```bash
  corepack enable
  npm install -g pnpm@12.31.0
  ```

- Aucune installation locale de PostgreSQL n'est nécessaire pour lancer les **tests** : les tests d'intégration téléchargent/démarrent automatiquement un **PostgreSQL 17 jetable** (`embedded-postgres`) dans un dossier temporaire du système, y exécutent les vraies migrations deux fois, puis le suppriment.

### 2. Installer les dépendances

Depuis la racine `fideli-salon` :

```bash
pnpm install
```

### 3. Configurer l'environnement de l'API

```bash
# Windows PowerShell :
Copy-Item apps/api/.env.example apps/api/.env
# macOS / Linux :
# cp apps/api/.env.example apps/api/.env
```

Pour un démarrage **local avec une base Neon de développement**, remplissez dans `apps/api/.env` :

- `DATABASE_URL` (pooled, hôte avec `-pooler`, `sslmode=require`) et `DIRECT_URL` (directe, sans `-pooler`, `sslmode=require`) de la branche **`development`** (voir [`docs/deployment-neon.md`](docs/deployment-neon.md)).
- Des secrets aléatoires distincts d'au moins 32 caractères :

  ```bash
  node -e "const c=require('crypto'); for (const k of ['JWT_ACCESS_SECRET','JWT_REFRESH_SECRET','CRON_SECRET','INTERNAL_HMAC_SECRET']) console.log(k+'='+c.randomBytes(48).toString('hex'))"
  ```

- `SEED_SUPER_ADMIN_PASSWORD` et `SEED_STAFF_PASSWORD` (au moins 10 caractères chacun ; aucun mot de passe n'est codé en dur dans le seed).

> **Astuce sans Neon sous la main** : vous pouvez aussi lancer les tests directement (ils utilisent leur propre PostgreSQL jetable), ou créer un fichier `.env` local pointant vers un PostgreSQL local de votre choix.

### 4. Commandes principales (depuis la racine du monorepo)

| Commande | Effet |
|---|---|
| `pnpm install` | Installe les dépendances exactes du workspace |
| `pnpm typecheck` | Build de `@fideli/shared` + vérification TypeScript stricte de `shared` et d'`api` (incluant `tests/**/*.test.ts` via `tsconfig.test.json`) |
| `pnpm build` | Compile `packages/shared`, `apps/api` (CommonJS dans `dist/`, migrations copiées) et le frontend `apps/web` (dossier `apps/web/dist`) |
| `pnpm test` | Lance tous les tests (**44 tests** : 9 unitaires dans `@fideli/shared` + 35 unitaires/intégration dans `@fideli/api` sur PostgreSQL 17 réel) |
| `pnpm dev` | Démarre en un seul terminal l'API (`http://localhost:3000`) et le frontend (`http://localhost:5173`) |
| `pnpm db:migrate` | Applique les migrations Drizzle versionnées sur **`DIRECT_URL`** (via `tsx`, lit `apps/api/.env`) |
| `pnpm db:seed` | Lance le seed idempotent sur **`DIRECT_URL`** (exécute les migrations d'abord, puis crée les données de démo) |
| `pnpm superadmin` | Crée un super administrateur ou réinitialise son mot de passe (demande email, nom et mot de passe ; options `--email`, `--password`, `--name`) |
| `pnpm db:generate` | Génère une nouvelle migration SQL Drizzle depuis les changements de `src/db/schema` |
| `pnpm dev:api` | Build de `shared` puis démarre l'API en mode rechargement à chaud (`tsx watch src/server.ts`) sur `PORT` (défaut 3000) |
| `pnpm start:api` | Démarre l'API compilée (`node dist/server.js` — exige `pnpm build` au préalable) |
| `pnpm bundle:hostinger` | Génère le bundle autonome de production `release/hostinger-api` prêt à être envoyé sur Hostinger (via `npm`, sans `workspace:*`) |
| `pnpm dev:web` | Démarre la carte client PWA et la console Super Admin en développement (Vite, `http://localhost:5173`) |
| `pnpm build:web` | Vérifie les types puis construit uniquement le frontend (dossier `apps/web/dist`) |

Commandes équivalentes directement dans `apps/api` (scripts de `apps/api/package.json`) :

- `pnpm --filter @fideli/api dev` — développement (`tsx watch src/server.ts`)
- `pnpm --filter @fideli/api build` — compilation `tsc` + copie des migrations
- `pnpm --filter @fideli/api start` — production locale (`node dist/server.js`)
- `pnpm --filter @fideli/api migrate:run` — migrations depuis `dist/db/migrate.js` (après `build`)
- `pnpm --filter @fideli/api seed:run` — seed depuis `dist/db/seed/seed.js` (après `build`)
- `pnpm --filter @fideli/api superadmin` — équivalent de `pnpm superadmin` (via `tsx`)
- `pnpm --filter @fideli/api superadmin:run` — commande super admin depuis `dist/scripts/superadmin.js` (après `build`)
- `pnpm --filter @fideli/api test:watch` — Vitest en mode watch

> `pnpm superadmin` lit `DIRECT_URL` (ou `DATABASE_URL`) dans `apps/api/.env` et s'exécute sans redémarrer l'API. En production, lancez-le depuis le dossier de l'application (SSH Hostinger) ou en ligne de commande avec les variables d'environnement chargées.

### 5. Vérifier que l'API tourne

Une fois `pnpm dev:api` ou `pnpm start:api` lancé :

- Page d'accueil JSON : <http://localhost:3000/>
- Santé processus (liveness) : <http://localhost:3000/health>
- Santé base de données (readiness, réveille Neon si besoin) : <http://localhost:3000/health/db>
- Document OpenAPI 3.1 : <http://localhost:3000/openapi.json>
- Interface de documentation ReDoc : <http://localhost:3000/docs>

### 6. Application web : carte client PWA et console Super Admin

L'application React de `apps/web` regroupe les deux interfaces, routées par le hash de l'URL (aucune configuration serveur supplémentaire) :

- **Carte client PWA** (route par défaut) : `http://localhost:5173/` ou `http://localhost:5173/?token=<jeton>`.
- **Console Super Admin** : `http://localhost:5173/#admin`.

#### Créer le compte super administrateur (simple)

1. **Depuis le navigateur (première installation)** : ouvrez `/#admin`. Tant qu'aucun super administrateur n'existe en base, la console affiche directement le formulaire **« Première installation »** (nom, email, mot de passe). Le compte est créé et vous êtes connecté immédiatement. Dès qu'un super administrateur existe, ce formulaire disparaît et laisse place à la connexion classique (`GET /api/v1/auth/setup-status`, `POST /api/v1/auth/setup`).
2. **En ligne de commande (création ou mot de passe oublié)** : `pnpm superadmin` (dans `apps/api` en SSH : `node dist/scripts/superadmin.js` ou `pnpm --filter @fideli/api superadmin:run`). La commande demande l'email, le nom et le mot de passe (masqué), crée le compte ou réinitialise celui qui a cet email et révoque ses anciennes sessions. Version non interactive : `pnpm superadmin -- --email admin@exemple.ga --password "MotDePasseLong" --name "Nom"`.
3. Le seed (`pnpm db:seed`) continue de créer un super administrateur de démonstration avec `SEED_SUPER_ADMIN_EMAIL` / `SEED_SUPER_ADMIN_PASSWORD` — ce n'est plus obligatoire pour démarrer.

La console Super Admin permet de gérer toute la plateforme :

| Vue | Hash | Contenu |
|---|---|---|
| Vue d'ensemble | `#admin` | L'essentiel de l'activité en chiffres, guide « Pour démarrer » si aucun salon, accès direct aux espaces salons |
| Salons | `#admin/salons` | Liste paginée, recherche, création de salon avec gérant, édition, suspension/réactivation (`/api/v1/admin/salons*`) |
| Espace salon | `#admin/salons/<salonId>/<onglet>` | Onglets regroupés en 3 familles : **Pilotage** (Vue d'ensemble, Clients avec export RGPD/anonymisation, Visites, Rendez-vous, Cartes, Récompenses), **Croissance** (Programmes, Catalogue, Parrainage, Campagnes, Relances, Confirmation IA), **Salon** (Équipe, Abonnement, Statistiques) |
| Mon compte | `#admin/account` | Profil (`GET /auth/me`), changement de mot de passe, déconnexion simple ou de toutes les sessions |
| Système & API | `#admin/system` | État de `/health` et `/health/db`, liens vers `/docs` et `/openapi.json`, accès à l'explorateur d'API (`#admin/api`) |

- URL de l'API côté frontend (sans reconstruire le site, par ordre de priorité) :
  1. adresse enregistrée depuis l'écran de connexion super admin (bouton « Configurer l'adresse de l'API », stockée dans le navigateur) ;
  2. `apiUrl` dans `apps/web/dist/config.js` (fichier copié depuis `apps/web/public/config.js`, modifiable directement sur l'hébergement) ;
  3. variable de build `VITE_PUBLIC_API_URL` (`apps/web/.env.production` ou variables d'environnement du build) ;
  4. `http://localhost:3000` par défaut.
- En développement local (`pnpm dev`), l'API accepte automatiquement les origines `http://localhost:*` lorsque la requête arrive elle-même sur `localhost` ; en production, seules les origines de `CORS_ORIGINS` sont autorisées.
- Authentification : `POST /api/v1/auth/login` (jeton d'accès court + refresh token rotatif stocké dans `localStorage`, rafraîchissement automatique sur `401`, déconnexion propre si la session est révoquée). Première installation : `GET /api/v1/auth/setup-status` + `POST /api/v1/auth/setup`.
- Les comptes non super admin connectés sur `#admin` voient un écran « Accès refusé » ; les routes `/api/v1/admin/*` restent de toute façon protégées côté serveur.
- Explorateur d'API (`#admin/api`) : tous les endpoints publiés par `/openapi.json`, filtres par groupe, paramètres de chemin, query string, corps JSON généré depuis les schémas et exécution réelle authentifiée.

---

## Comptes de démonstration (créés par le seed)

Tous les comptes créés par le seed utilisent les mots de passe que **vous** définissez dans `.env` (`SEED_SUPER_ADMIN_PASSWORD` et `SEED_STAFF_PASSWORD`, min. 10 caractères). Le seed est **idempotent** et n'écrase jamais le mot de passe d'un compte existant.

| Rôle | Email (ou téléphone) | Salon | Mot de passe |
|---|---|---|---|
| Super administrateur | `SEED_SUPER_ADMIN_EMAIL` (défaut `admin@fidelisalon.local`) | Tous (`isSuperAdmin = true`) | `SEED_SUPER_ADMIN_PASSWORD` |
| Gérant (`MANAGER`) | `gerant.elegance@example.com` ou `066 10 00 02` | Salon Élégance Libreville (`elegance-libreville`) | `SEED_STAFF_PASSWORD` |
| Employée (`EMPLOYEE`) | `employe.elegance@example.com` ou `066 10 00 03` | Salon Élégance Libreville | `SEED_STAFF_PASSWORD` |
| Gérant (`MANAGER`) | `gerant.akanda@example.com` ou `077 10 00 02` | Studio Beauté Akanda (`beaute-akanda`) | `SEED_STAFF_PASSWORD` |
| Employée (`EMPLOYEE`) | `employe.akanda@example.com` ou `077 10 00 03` | Studio Beauté Akanda | `SEED_STAFF_PASSWORD` |

Le seed crée aussi, par salon : un abonnement `TRIAL` de 14 jours, les 4 paliers de parrainage par défaut (1 -> -10 %, 3 -> -25 %, 5 -> -50 %, 10 -> -75 % sur les coupes), un programme de fidélité à tampons (10 passages), 3 prestations tarifées en FCFA entiers, 4 modèles de messages WhatsApp, une ligne `wa_sessions` (`DISCONNECTED`), et **3 clientes** (dont un parrainage `PENDING`). Un même numéro (`+24166110001`) est volontairement client des **deux** salons pour illustrer que l'unicité du téléphone est **par salon** (`(salon_id, phone_e164)`).

### Exemples `curl` rapides en local

```bash
# 1. Connexion du gérant du salon Élégance (remplacez le mot de passe par SEED_STAFF_PASSWORD)
curl -s -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"identifier":"gerant.elegance@example.com","password":"VOTRE_SEED_STAFF_PASSWORD"}'

# 2. Avec l'accessToken et le salonId retournés :
curl -s http://localhost:3000/api/v1/auth/me -H "Authorization: Bearer VOTRE_ACCESS_TOKEN"
curl -s http://localhost:3000/api/v1/salons/VOTRE_SALON_ID/clients -H "Authorization: Bearer VOTRE_ACCESS_TOKEN"

# 3. Créer un client (numéro normalisé automatiquement en E.164)
curl -s -X POST http://localhost:3000/api/v1/salons/VOTRE_SALON_ID/clients \
  -H "Authorization: Bearer VOTRE_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"firstName":"Grâce","lastName":"Obiang","phone":"066 55 44 33","consentMarketing":true,"referralCodeUsed":"ELEGANCE1A"}'
```

---

## Base de données, règles d'isolation et conventions

### Schéma Drizzle (22 tables versionnées)

Les 21 tables minimales exigées par la spécification sont toutes présentes, plus `auth_refresh_tokens` pour gérer proprement la rotation et la révocation des sessions :

- **Tenants, utilisateurs et accès** : `salons`, `users`, `memberships` (rôles `MANAGER` / `EMPLOYEE`, statuts `ACTIVE` / `SUSPENDED` / `REVOKED`), `auth_refresh_tokens` (`token_hash` SHA-256, `family_id`, `expires_at`, `revoked_at`, `replaced_by_token_id`, `device_label`), `subscriptions` (plan, statut, dates de période, `amount_xaf`, `payment_method_manual`, `notes`), `audit_logs` (sévérité `INFO` / `WARN` / `SECURITY`).
- **Clients et consentements** : `clients` (`client_number` séquentiel par salon, `phone_e164`, `referral_code` unique par salon, `referred_by_client_id`, `status` `ACTIVE` / `ARCHIVED` / `ANONYMIZED`, `anonymized_at`), `consents` (séparés `service_opt_in` et `marketing_opt_in`, dates d'opt-in et `opted_out_at`, `source`).
- **Fidélité et visites** : `loyalty_programs` (`STAMPS` ou `POINTS`), `loyalty_cards` (jeton de carte long et révocable, points/tampons, `rewards_earned`, `token_revoked_at`), `services` (`price_xaf` entier, `is_haircut`), `visits` (idempotence, anti-doublon, annulation tracée, `card_id`, `stamps_awarded`, `points_awarded`, `reward_earned` via migration `0002`), `appointments`.
- **Parrainage et récompenses** : `referral_tiers` (`PERCENT` / `AMOUNT` / `FREE_SERVICE`, `max_uses_per_reward`, `validity_days`), `referrals` (statut `PENDING` / qualifié, `qualified_visit_id`), `rewards`, `redemptions`.
- **WhatsApp et relances (tables prêtes pour les phases 4–5)** : `wa_sessions` (une ligne par salon), `wa_auth_keys` (clés Baileys chiffrées en base), `message_templates` (codes `WELCOME`, `VISIT_THANKS`, `REFERRAL_INVITE`, `REACTIVATION`, variables `{{prenom}}`, `{{salon}}`, `{{lien_carte}}`, etc.), `campaigns`, `outbox_messages` (file d'envoi pour `FOR UPDATE SKIP LOCKED` par le futur worker).

Migrations actuelles :

- `0000_last_hedge_knight.sql` (création initiale complète)
- `0001_swift_spencer_smythe.sql` (`family_id` sur `auth_refresh_tokens` pour révoquer uniquement la famille compromise lors d'un rejeu de refresh token)

### Conventions imposées

- **Clés primaires** : `uuid` avec `defaultRandom()` (`gen_random_uuid()`).
- **Multi-tenant** : toute table de données d'un salon porte `salon_id` (`NOT NULL`, clé étrangère vers `salons.id`). Seules `users` et les tables de comptes globaux (`auth_refresh_tokens`, `salons` elle-même) ne portent pas de `salon_id` propre.
- **Montants** : entiers en **FCFA / XAF** (`integer`), jamais de flottants. (`benefit_type` `PERCENT` stocke le pourcentage entier : `10` = 10 %, `75` = 75 %).
- **Dates** : `timestamp with time zone` (`timestamptz`) en UTC côté base ; fuseau métier `Africa/Libreville` (UTC+1 fixe) pour la logique métier (8 h – 19 h).
- **Téléphones E.164 (règle gabonaise vérifiée)** : stockés au format canonique sans le `0` trunk après `+241`. `normalizePhoneE164` (`packages/shared/src/domain/phone.ts`, basé sur `libphonenumber-js`) accepte indifféremment l'ancien format 7 chiffres et le format post-2019 à 8 chiffres NSN, ainsi que le `0` optionnel après `+241`, et rejette les lettres/extensions/numéros invalides :
  - `"06 61 23 45"`, `"06612345"`, `"+2416612345"`, `"+24106612345"` -> tous **`"+2416612345"`**
  - `"066 11 11 11"` et `"+241 66 11 11 11"` -> **`"+24166111111"`**
  - `"011 44 12 34"` -> **`"+24111441234"`**
  - Un numéro international valide hors Gabon (`+33...`) est conservé en E.164 strict.
- **Unicité client** : `UNIQUE (salon_id, phone_e164)` (un client d'un salon peut être aussi client d'un autre salon ; deux clientes d'un même salon ne peuvent pas partager un numéro).
- **Numérotation par salon** : `client_number` attribué séquentiellement par salon sous verrou `SELECT ... FOR UPDATE` de la ligne du salon dans une transaction.

### Sécurité et RBAC

1. **Authentification** :
   - Login par **email ou téléphone** (normalisé) + mot de passe vérifié en **Argon2id** (`passwordHash` vérifié par un hachage factice si l'utilisateur n'existe pas, pour lutter contre l'énumération).
   - `accessToken` : JWT HS256 signé avec `JWT_ACCESS_SECRET`, durée de vie par défaut **900 s (15 min)**.
   - `refreshToken` : jeton opaque aléatoire de 48 octets (`base64url`), dont **seul le hash SHA-256** est stocké en base (`auth_refresh_tokens`), durée par défaut **30 jours**. Chaque appel à `/refresh` **révoque l'ancien jeton et émet un nouveau** (rotation, même `family_id`).
   - **Détection de rejeu** : si un ancien `refreshToken` déjà consommé est présenté à nouveau, le serveur considère que le jeton a pu être volé et **révoque toute la famille de ce jeton** (`family_id`), journalise une alerte d'audit `AUTH_REFRESH_TOKEN_REUSE` (`SECURITY`) et renvoie `401 REFRESH_TOKEN_REUSED`. **Les autres appareils/sessions de la même personne (autre `family_id`) ne sont pas déconnectés.**
   - Changement de mot de passe (`/password/change`) ou `/logout-all` : révoque toutes les sessions actives de l'utilisateur.
2. **RBAC et portée serveur (`salonContext`)** :
   - `createRequireAuth` vérifie le Bearer JWT et recharge l'utilisateur en base (refuse tout compte non `ACTIVE`).
   - `createRequireSalonScope(db, rolesAutorisés?)` vérifie sur une requête SQL jointe `memberships` + `salons` que l'utilisateur possède une adhésion **`ACTIVE`** pour le `salonId` de l'URL, que le salon est **`ACTIVE`** (`403 SALON_SUSPENDED` sinon), et que son rôle fait partie des rôles autorisés (`403 INSUFFICIENT_ROLE` sinon). Il place ensuite `salonId` dans `res.locals.salonContext.salonId` : **tous les services et repositories filtrent avec ce `salonId` serveur**, jamais une valeur du corps de la requête.
   - Les schémas Zod sont **`.strict()`** : envoyer un `salonId` dans le corps est rejeté en `400 VALIDATION_ERROR` (protection contre l'injection de tenant). Un membre non autorisé sur l'URL d'un autre salon reçoit **403 `TENANT_ACCESS_DENIED`** ; un identifiant d'objet (`clientId`, `membershipId`) appartenant à un autre salon mais demandé via l'URL de son propre salon reçoit **404** (double filtre `id` + `salon_id`), sans révéler son existence.
   - Le **super admin** (`isSuperAdmin = true` et vérifié en base à chaque requête) a accès à `/api/v1/admin/*` et peut aussi lire un salon donné (son `salonContext` porte alors `role: "SUPER_ADMIN"`).
   - La suspension d'un salon (`status = SUSPENDED` via `PATCH /api/v1/admin/salons/:salonId`) bloque immédiatement toutes les routes scopées du salon pour son personnel (`403 SALON_SUSPENDED`). En Phase 1, `PUT .../subscription` enregistre l'historique de l'abonnement (statut `TRIAL` / `ACTIVE` / `PAST_DUE` / `SUSPENDED` / `CANCELLED`) ; l'application automatique des suspensions sur impayé d'abonnement est prévue en Phase 6.

### Liste complète des routes implémentées en Phase 1 (18 chemins OpenAPI + pages système)

| Méthode | Chemin | Rôle requis | Description |
|---|---|---|---|
| `GET` | `/` | Public | Infos de base (nom configurable, version, lien doc) |
| `GET` | `/health` | Public | Liveness processus (sans dépendre de la DB) |
| `GET` | `/health/db` | Public | Readiness PostgreSQL (`SELECT 1` avec réveil Neon) |
| `GET` | `/openapi.json` | Public | Spécification OpenAPI 3.1.0 complète |
| `GET` | `/docs` | Public | Interface ReDoc pointant sur `/openapi.json` |
| `GET` | `/api/v1/auth/setup-status` | Public | Indique si le premier super administrateur doit encore être créé (`{ needsSetup }`) |
| `POST` | `/api/v1/auth/setup` | Public (rate limit 10 / 15 min / IP) | Crée le premier compte super administrateur uniquement si aucun n'existe ; renvoie `user` + `tokens` (`409 SETUP_ALREADY_COMPLETED` sinon) |
| `POST` | `/api/v1/auth/login` | Public (rate limit 20 / 15 min / IP) | Connexion email ou téléphone, renvoie `user` + `tokens` |
| `POST` | `/api/v1/auth/refresh` | Public (rate limit 60 / 15 min / IP) | Rotation du refresh token, détection de rejeu par famille |
| `POST` | `/api/v1/auth/logout` | Public (avec `refreshToken`) | Révocation du refresh token fourni (déconnexion de l'appareil) |
| `POST` | `/api/v1/auth/logout-all` | Authentifié | Révocation de toutes les sessions de l'utilisateur |
| `GET` | `/api/v1/auth/me` | Authentifié | Profil de l'utilisateur + ses adhésions (`memberships`) |
| `POST` | `/api/v1/auth/password/change` | Authentifié | Change le mot de passe (min. 10 car.) et révoque les anciennes sessions ; renvoie une nouvelle paire de jetons |
| `GET` | `/api/v1/admin/salons` | Super admin | Liste paginée/recherchable des salons (`status` optionnel) |
| `POST` | `/api/v1/admin/salons` | Super admin | Crée un salon (+ gérant initial optionnel, essai, paliers par défaut) |
| `GET` | `/api/v1/admin/salons/{salonId}` | Super admin | Détail d'un salon (abonnement, statistiques de base) |
| `PATCH` | `/api/v1/admin/salons/{salonId}` | Super admin | Modifie infos / paramètres / suspend ou réactive le salon |
| `PUT` | `/api/v1/admin/salons/{salonId}/subscription` | Super admin | Enregistre une période/statut d'abonnement (suivi manuel) |
| `GET` | `/api/v1/salons/{salonId}` | Staff du salon (ou super admin) | Infos et paramètres du salon courant |
| `PATCH` | `/api/v1/salons/{salonId}` | `MANAGER` du salon | Modifie infos et paramètres du salon (pas son statut de suspension) |
| `GET` | `/api/v1/salons/{salonId}/dashboard/summary` | Staff du salon | Compteurs de base du salon (clients actifs, personnel actif) |
| `GET` | `/api/v1/salons/{salonId}/memberships` | `MANAGER` du salon | Liste des membres du personnel du salon |
| `POST` | `/api/v1/salons/{salonId}/memberships` | `MANAGER` du salon | Ajoute un employé ou co-gérant (crée le compte utilisateur si nouveau) |
| `PATCH` | `/api/v1/salons/{salonId}/memberships/{membershipId}` | `MANAGER` du salon | Modifie rôle/statut d'une adhésion (protège contre la perte du dernier gérant actif : `409 LAST_MANAGER_PROTECTED`) |
| `GET` | `/api/v1/salons/{salonId}/clients` | Staff du salon | Liste paginée et recherche des clients **du salon** |
| `POST` | `/api/v1/salons/{salonId}/clients` | Staff du salon | Inscrit une cliente (E.164, code parrainage, parrain optionnel valide du même salon, auto-parrainage/téléphone dupliqué refusés, consentements enregistrés) |
| `GET` | `/api/v1/salons/{salonId}/clients/{clientId}` | Staff du salon | Fiche d'une cliente du salon |
| `GET` | `/api/v1/salons/{salonId}/clients/{clientId}/export` | **`MANAGER` uniquement** | Export JSON des données et consentements de la cliente + audit `CLIENT_DATA_EXPORTED` |
| `DELETE` | `/api/v1/salons/{salonId}/clients/{clientId}` | **`MANAGER` uniquement** | Anonymisation irréversible (droit à l'effacement) + retrait des consentements + audit `CLIENT_ANONYMIZED` |
| `POST` (et autres méthodes) | `/internal/cron/*` | En-tête `x-cron-secret` | Protection active et testée ; **aucun job métier simulé en Phase 1** (401 sans secret, 404 authentifié) |
| `*` | `/internal/worker/*` | HMAC `x-internal-timestamp` + `x-internal-signature` (skew max 300 s) | Protection HMAC active et testée pour le futur worker ; aucune route métier en Phase 1 |
| `GET` | `/api/v1/salons/{salonId}/programs` | Staff du salon | Lister les programmes de fidélité du salon |
| `POST` | `/api/v1/salons/{salonId}/programs` | `MANAGER` du salon | Créer un programme (tampons ou points) |
| `PATCH` | `/api/v1/salons/{salonId}/programs/{programId}` | `MANAGER` du salon | Modifier un programme de fidélité |
| `GET` | `/api/v1/salons/{salonId}/catalog/services` | Staff du salon | Lister les prestations (services) du salon |
| `POST` | `/api/v1/salons/{salonId}/catalog/services` | `MANAGER` du salon | Créer une prestation (prix XAF entier) |
| `PATCH` | `/api/v1/salons/{salonId}/catalog/services/{serviceId}` | `MANAGER` du salon | Modifier une prestation |
| `GET` | `/api/v1/salons/{salonId}/clients/{clientId}/cards` | Staff du salon | Lister les cartes de fidélité d'un client |
| `POST` | `/api/v1/salons/{salonId}/clients/{clientId}/cards` | Staff du salon | Émettre une carte (jeton long, QR code, URL de carte) |
| `POST` | `/api/v1/salons/{salonId}/clients/{clientId}/cards/{cardId}/rotate-token` | `MANAGER` du salon | Renouveler le jeton de la carte (l'ancien est révoqué) |
| `POST` | `/api/v1/salons/{salonId}/clients/{clientId}/cards/{cardId}/revoke` | `MANAGER` du salon | Révoquer une carte de fidélité |
| `POST` | `/api/v1/salons/{salonId}/clients/{clientId}/cards/lookup` | Staff du salon | Résoudre un jeton de carte scanné par le personnel |
| `GET` | `/api/v1/cards/{publicToken}` | Public (jeton long) | Consulter une carte publique sans mot de passe |
| `PATCH` | `/api/v1/cards/{publicToken}/consents` | Public (jeton long) | Mettre à jour les consentements service/marketing |
| `GET` | `/api/v1/cards/{publicToken}/qr` | Public (jeton long) | QR code PNG de la carte publique |
| `GET` | `/api/v1/salons/{salonId}/visits` | Staff du salon | Lister les visites du salon (filtre client/status, pagination) |
| `POST` | `/api/v1/salons/{salonId}/visits` | Staff du salon | Valider une visite (idempotente, anti-doublon, crédits fidélité) |
| `POST` | `/api/v1/salons/{salonId}/visits/{visitId}/cancel` | Staff du salon | Annuler une visite tracée (inversion des crédits) |

Format uniforme des erreurs JSON :

```json
{
  "error": {
    "code": "INSUFFICIENT_ROLE",
    "message": "Votre rôle ne permet pas d'effectuer cette action.",
    "requestId": "..."
  }
}
```

(`code` technique en anglais stable pour les clients, `message` toujours en français ; `details` présent à l'intérieur de `error` en cas d'erreur de validation Zod ; l'en-tête de réponse `x-request-id` porte la même valeur que `error.requestId`.)

---

## Tests et qualité

Les tests ne simulent **jamais** la base de données : les suites d'intégration démarrent un vrai PostgreSQL 17 (`embedded-postgres`), appliquent les vraies migrations `0000` et `0001` **deux fois** (preuve d'idempotence et de non-destruction), lancent le seed **deux fois**, puis exécutent des requêtes HTTP réelles via `supertest`.

| Suite | Couverture |
|---|---|
| `packages/shared` (`src/shared.test.ts`) | Normalisation E.164 gabonaise (toutes les variantes, doublons canoniques, numéros internationaux, entrées invalides), emails, schémas Zod, codes d'erreur `AppError` |
| `apps/api/tests/unit/config-and-utils.test.ts` | Parsing de l'environnement (refus `CORS_ORIGINS=*` en prod, secrets identiques en prod, secrets courts), utilitaires cryptographiques (`safeEqual`, HMAC, génération jetons/codes) |
| `apps/api/tests/integration/auth.test.ts` | Login email/téléphone, mauvais mot de passe, `/me`, rotation refresh token, **rejeu -> révocation de la famille compromise uniquement (autre appareil non déconnecté)**, logout, logout-all, changement de mot de passe révoquant l'ancienne session, ajout d'un membre par le gérant |
| `apps/api/tests/integration/isolation.test.ts` | **14 scénarios** : idempotence du seed et unicité du téléphone par salon ; un salon ne peut ni lire ni créer ni modifier ni exporter ni anonymiser chez un autre salon (403 sur URL adverse, 404 sur identifiant croisé) ; refus de `salonId` injecté dans le corps (400) ; RBAC employé vs gérant (membres, réglages, export, anonymisation) ; refus d'un code de parrainage d'un autre salon (`INVALID_REFERRAL_CODE`) ; protection du dernier gérant (`LAST_MANAGER_PROTECTED`) ; cycle super admin complet (création salon + gérant, suspension -> `SALON_SUSPENDED` pour les membres mais accès conservé au super admin, mise à jour d'abonnement `PUT .../subscription` en FCFA entier, réactivation -> accès membres rétabli) ; résumé de tableau de bord réel et isolé ; anonymisation complète (PII effacées, téléphone libéré et réinscriptible, consentements retirés, audit, double anonymisation 409) ; contrat complet du document OpenAPI (18 chemins et méthodes vérifiés un à un) et page `/docs` |
| `apps/api/tests/integration/internal-auth.test.ts` | Teste les middlewares `createCronSecretMiddleware` et `createHmacAuthMiddleware` montés sur des applications Express dédiées au test : `/internal/cron` (401 sans secret, 401 mauvais secret, 404 authentifié quand aucun job n'est enregistré) et HMAC worker (200 avec signature valide sur une route de test locale au test, 401 si le corps est modifié après signature, 401 si le timestamp est expiré de plus de 5 min) |

Pour utiliser une base PostgreSQL externe dédiée aux tests à la place d'`embedded-postgres`, définissez `TEST_DATABASE_URL` **et** `ALLOW_DESTRUCTIVE_TEST_DB=true` (ce dernier garde-fou est obligatoire car la suite supprime les schémas `public` et `drizzle`).

---

## Déploiement

- **Base de données Neon** : [`docs/deployment-neon.md`](docs/deployment-neon.md) — création en région Europe, branches `production` / `development`, `DATABASE_URL` pooled vs `DIRECT_URL` directe, migrations, seed, réveil scale-to-zero, sauvegardes et rotation des secrets.
- **API sur Hostinger mutualisé** : [`docs/deployment-hostinger-api.md`](docs/deployment-hostinger-api.md) — bundle autonome (`pnpm bundle:hostinger`), application Node 22 Passenger (`dist/server.js`), `process.env.PORT`, test précoce du port 5432 avec `check-db-connection.cjs`, dépendances `npm` et module natif `argon2`, migrations/seed en SSH, vérifications `curl`, configuration future des crons hPanel `/internal/cron/*`, bascule de secours `@neondatabase/serverless` (port 443 WebSocket) si 5432 est bloqué, dépannage complet.

Le bundle Hostinger a été validé par une **simulation de déploiement isolée** (copié dans un dossier temporaire hors du monorepo : `npm install --omit=dev`, `.env`, `npm run migrate`, `npm run seed`, `node dist/server.js` sur le `PORT` injecté, puis tests HTTP `/health`, `/health/db`, login, RBAC 403, liste des clients 200, protection cron 401 et OpenAPI 18 chemins).

---

## Règles de contribution du dépôt

- **TypeScript strict partout** (`strict: true`), tests inclus dans le typecheck (`apps/api/tsconfig.test.json`).
- Code et noms techniques (identifiants, types, tables, routes, `error.code`) en **anglais** ; interface, messages d'erreur destinés à l'utilisateur (`error.message`) et documentation en **français**.
- Aucun secret en dur, aucun `.env` commité (`.gitignore` bloque `.env` et `.env.*` sauf `.env.example`). Vérifiez toujours `.env.example` à jour lorsque vous ajoutez une variable dans `apps/api/src/config/env.ts`.
- Encodage des fichiers en **UTF-8** (voir `.editorconfig`), fins de ligne LF.
- Pas de fonctionnalité simulée, pas de faux endpoint, pas de mock de base de données dans les tests d'intégration.
