# Guide de déploiement de l'API sur Hostinger mutualisé — FideliSalon

Ce guide décrit le déploiement de `apps/api` (Express 5 + Drizzle + PostgreSQL Neon) sur un hébergement mutualisé **Hostinger Business ou Cloud** supportant les applications **Node.js**.

> **Périmètre et honnêteté de vérification** : le bundle de production décrit ici (`release/hostinger-api`) a été **réellement testé en conditions isolées** (hors monorepo, `npm install --omit=dev` avec `npm` uniquement, chargement `.env`, `npm run migrate`, `npm run seed`, lancement `node dist/server.js` sur un `PORT` injecté prioritaire, puis requêtes HTTP réelles `/health`, `/health/db`, login, RBAC, clients, `/internal/cron/*` et `/openapi.json`). Le déploiement sur **votre** serveur Hostinger reste à faire avec vos identifiants Hostinger et votre domaine (section « informations nécessaires » en fin de guide).

---

## 1. Prérequis et contraintes Hostinger mutualisé

Contraintes impératives de l'hébergement mutualisé et comment FideliSalon les respecte :

| Contrainte Hostinger | Conséquence / conformité FideliSalon |
|---|---|
| **Pas de WebSocket entrant** | L'API n'utilise aucun WebSocket serveur. L'état WhatsApp et le QR code (phases 4+) seront lus en HTTP simple (polling) par l'application mobile. |
| **Pas de processus d'arrière-plan fiable** | **Baileys ne tourne jamais dans `apps/api`**. Le worker WhatsApp vivra dans `apps/wa-worker` sur un VPS (PM2) ou votre PC en développement. L'API tourne sous Passenger (géré par Hostinger) et ne lance aucun `cron` interne ni boucle `setInterval` métier persistante. |
| **Requêtes coupées à 120 secondes** | Aucune route n'attend 120 s. Arrêt gracieux (`SIGTERM`/`SIGINT`) borné à **10 s** (`server.ts`). Les futurs jobs `/internal/cron/*` seront par lots bornés (budget interne < 100 s). |
| **Nombre de processus / connexions DB limités** | Pool `pg` limité à **5 connexions max** (`DB_POOL_MAX=5`, plafonné dans le code par `Math.min(max, 5)`), connexion via le **pooler Neon** (`-pooler`). |
| **L'API doit lire `process.env.PORT`** | `server.ts` lit `process.env.PORT` en priorité absolue (`Number(process.env.PORT)`) et écoute sur `0.0.0.0`. Vérifié en test : même si `.env` contient `PORT=39999` et que l'environnement injecte `PORT=65161`, le serveur écoute sur `65161`. |
| **Tâches planifiées via cron HTTP** | Toutes les routes `/internal/cron/*` sont protégées par l'en-tête `x-cron-secret` (comparaison à temps constant `crypto.timingSafeEqual`) et conçues pour être idempotentes et par lots (routes métier ajoutées aux phases 3–5, voir section 8). |
| **Port sortant 5432 à tester tôt** | Script `check-db-connection.cjs` fourni dans le bundle ; bascule de secours `@neondatabase/serverless` documentée en **section 9** si 5432 est bloqué. |

### Versions requises

- **Node.js** : `>= 22.12.0` (`engines.node` du projet, `.nvmrc` = `22`). Dans hPanel, sélectionnez **Node.js 22.x** (version 22.x la plus récente proposée). Node 24 est également conforme aux déclarations `engines`, mais Node 22 LTS est la cible de référence de la spécification (`Node.js 22 ou 24`).
- **Compte Hostinger** : formule **Business** ou **Cloud** (l'option **Node.js** n'est pas incluse sur les formules Single/Premium mutualisées historiques).
- **Base Neon** déjà créée (voir [`deployment-neon.md`](./deployment-neon.md)) avec `DATABASE_URL` (pooled, `-pooler`) et `DIRECT_URL` (directe), toutes deux en `sslmode=require`.

---

## 2. Construire le bundle autonome en local (étape obligatoire)

### Pourquoi ne peut-on pas simplement faire `git clone` + `npm install` sur Hostinger ?

1. `apps/api/package.json` déclare `"@fideli/shared": "workspace:*"`. **`npm` ne comprend pas le protocole `workspace:*`** (propre à pnpm/Yarn modernes) : un `npm install` direct sur `apps/api` échouerait avec `EUNSUPPORTEDPROTOCOL`.
2. Le code source est en TypeScript : Hostinger n'a pas besoin (et ne doit pas avoir) de compiler TypeScript à chaque déploiement. On y déploie le JavaScript compilé **CommonJS** (`"type": "commonjs"`, module `require`/`exports` conforme à Passenger).
3. Les fichiers SQL de migration doivent accompagner le JavaScript compilé dans `dist/db/migrations`.

### Solution livrée : `pnpm bundle:hostinger`

Depuis votre machine de développement, à la racine du dépôt (`fideli-salon`) :

```bash
pnpm install
pnpm bundle:hostinger
```

Ce script (`scripts/build-hostinger-bundle.cjs`) :

1. Compile `@fideli/shared` puis `@fideli/api` (`tsc` + copie des SQL dans `dist/db/migrations`).
2. Crée une archive `pnpm pack` de `@fideli/shared` contenant uniquement son `dist/` et son `package.json` -> `vendor/fideli-shared-0.1.0.tgz`.
3. Génère `release/hostinger-api/` avec un **`package.json` 100 % autonome pour `npm`** :
   - `"type": "commonjs"`, `"main": "dist/server.js"`
   - `"@fideli/shared": "file:./vendor/fideli-shared-0.1.0.tgz"` (plus de `workspace:*` !)
   - **aucune `devDependencies`** : même le bouton « Run NPM Install » de hPanel n'installera que les dépendances de production (`express`, `pg`, `drizzle-orm`, `argon2`, `zod`, `jsonwebtoken`, `cors`, `dotenv`, `libphonenumber-js`, `@fideli/shared`).
   - scripts : `start` (`node dist/server.js`), `migrate` (`node dist/db/migrate.js`), `seed` (`node dist/db/seed/seed.js`).
4. Copie `dist/`, `.env.example`, `check-db-connection.cjs` et `LISEZ-MOI.txt`.

Contenu obtenu de `release/hostinger-api/` :

```text
release/hostinger-api/
├── dist/
│   ├── server.js
│   ├── app.js
│   ├── config/ ...
│   ├── middleware/ ...
│   ├── modules/ ...
│   └── db/
│       ├── migrate.js
│       ├── migrations/           # 0000_*.sql, 0001_*.sql, meta/_journal.json, ...
│       └── seed/seed.js
├── vendor/
│   └── fideli-shared-0.1.0.tgz
├── package.json                  # autonome, CommonJS, sans workspace:*
├── .env.example
├── check-db-connection.cjs
└── LISEZ-MOI.txt
```

Créez une archive ZIP de **ce qui est à l'intérieur** de `release/hostinger-api/` (sélectionnez tous les fichiers du dossier -> Compresser en `.zip`, pour que `dist/server.js` se retrouve à la racine du dossier d'application une fois extrait, et non dans un sous-dossier `release/hostinger-api/dist/server.js`).

---

## 3. Créer le sous-domaine, l'application Node.js et envoyer les fichiers

### Étape 3.1 — Créer le sous-domaine API

Dans **hPanel -> Domaines -> Sous-domaines** (ou via la recherche hPanel « Sous-domaine ») :

- Créez `api.votredomaine.com` (remplacez par votre domaine).
- **SSL / HTTPS** : activez le certificat SSL gratuit (Let's Encrypt) dans **Sécurité -> SSL** et activez le **Forcer HTTPS** (*Force HTTPS*) pour ce sous-domaine. L'API doit être appelée uniquement en **HTTPS** (les jetons Bearer et mots de passe ne doivent jamais circuler en HTTP clair).
- **Vider `public_html` du sous-domaine** : si Hostinger a créé un dossier `public_html` avec un `index.html` par défaut (« Default page »), supprimez ce `index.html` (ou tout `index.php` de parking). Sinon, Apache peut servir ce fichier statique pour `/` avant de transmettre à Node.js. Les requêtes vers l'API doivent toutes arriver à l'application Passenger/Node.js.

### Étape 3.2 — Choisir un dossier d'application hors `public_html`

Pour des raisons de sécurité, placez l'application dans un dossier de votre répertoire personnel qui **n'est pas** un dossier web public :

- Exemple de **Application root** (chemin relatif à `/home/VOTRE_COMPTE/`) : `fideli-api`
- Chemin absolu correspondant : `/home/VOTRE_COMPTE/fideli-api`
- **Ne jamais** placer `.env` dans un `public_html` accessible publiquement.

### Étape 3.3 — Téléverser et extraire le bundle

Option A — **Gestionnaire de fichiers hPanel** (sans SSH pour l'envoi) :

1. Ouvrez **Fichiers -> Gestionnaire de fichiers -> Accéder aux fichiers**.
2. Naviguez jusqu'à `/home/VOTRE_COMPTE/fideli-api` (créez le dossier s'il n'existe pas).
3. Téléversez le ZIP créé à la fin de la section 2, puis faites **Extraire** (*Extract*) **dans ce dossier**.
4. Vérifiez que `/home/VOTRE_COMPTE/fideli-api/dist/server.js` et `/home/VOTRE_COMPTE/fideli-api/package.json` existent directement à cet emplacement.

Option B — **Via SSH + SCP** (depuis votre PC) :

```bash
# Depuis votre PC (exemple)
scp release-hostinger-api.zip VOTRE_USER_SSH@VOTRE_IP_HOSTINGER:/home/VOTRE_COMPTE/
# Puis en SSH sur Hostinger :
ssh VOTRE_USER_SSH@VOTRE_IP_HOSTINGER
mkdir -p ~/fideli-api
unzip -o ~/release-hostinger-api.zip -d ~/fideli-api
cd ~/fideli-api
ls dist/server.js package.json check-db-connection.cjs
```

### Étape 3.4 — Configurer l'application dans hPanel (Node.js)

Ouvrez **Avancé -> Node.js** (ou recherchez « Node.js » dans la barre de recherche hPanel) -> **Créer une application** (ou éditez l'application associée à `api.votredomaine.com`) :

| Champ hPanel | Valeur à saisir |
|---|---|
| **Version de Node.js** (*Node.js version*) | **22.x** (>= 22.12.0) |
| **Mode de l'application** (*Application mode*) | **Production** |
| **Racine de l'application** (*Application root*) | `fideli-api` (le dossier hors `public_html` choisi ci-dessus) |
| **URL de l'application** (*Application URL*) | Domaine `votredomaine.com` + sous-domaine `api` -> `https://api.votredomaine.com` |
| **Fichier de démarrage** (*Application startup file*) | **`dist/server.js`** (pas `src/server.ts`, pas `server.js` seul) |

Laissez hPanel enregistrer l'application. Il créera l'environnement Node virtuel (CloudLinux `nodevenv`) et la configuration Passenger.

---

## 4. Configurer les variables d'environnement

Vous pouvez définir les variables soit dans l'interface hPanel **Node.js -> Variables d'environnement** (recommandé pour le serveur HTTP Passenger), soit dans un fichier **`.env`** placé dans la racine de l'application (`~/fideli-api/.env`).

> **Différence essentielle UI hPanel vs `.env` lorsque vous travaillez en SSH** :
> - Le serveur HTTP lancé par Hostinger (Passenger) reçoit **à la fois** les variables de l'UI hPanel et celles du fichier `.env` (via `dotenv`, sans jamais écraser une variable déjà présente dans `process.env` — donc le `PORT` injecté par Hostinger gagne toujours).
> - Un shell **SSH**, lui, **n'hérite pas automatiquement** des variables saisies dans l'interface hPanel ! En revanche, `migrate.js` et `seed.js` font `import "dotenv/config"`, donc **ils lisent automatiquement `~/fideli-api/.env`** s'il existe.
> - Recommandation pratique : créez `~/fideli-api/.env` (permissions `chmod 600 .env`) avec toutes les variables ci-dessous ; l'API et les scripts CLI fonctionneront alors aussi bien en HTTP qu'en SSH. Si vous ne mettez pas `.env` et définissez tout dans l'UI hPanel, préfixez vos commandes `migrate`/`seed` en SSH par `DIRECT_URL="..." SEED_SUPER_ADMIN_PASSWORD="..." ...`.

### Modèle complet de production (`~/fideli-api/.env`)

```dotenv
NODE_ENV=production
BRAND_NAME=FideliSalon
# PORT est injecté par Hostinger ; la valeur ci-dessous est ignorée au runtime si PORT est déjà défini
PORT=3000

# Neon branche PRODUCTION — pooled (-pooler) pour l'API, directe (sans -pooler) pour migrations/seed
DATABASE_URL=postgresql://USER:PASSWORD@ep-xxxx-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require
DIRECT_URL=postgresql://USER:PASSWORD@ep-xxxx.eu-central-1.aws.neon.tech/neondb?sslmode=require

DB_POOL_MAX=5
DB_CONNECTION_TIMEOUT_MS=20000
DB_WAKE_MAX_ATTEMPTS=3
DB_SSL_REJECT_UNAUTHORIZED=false

# 4 secrets différents, chacun >= 32 caractères (générer avec : node -e "console.log(require('crypto').randomBytes(48).toString('hex'))")
# En production, JWT_ACCESS_SECRET et JWT_REFRESH_SECRET DOIVENT être différents (sinon refus de démarrer)
JWT_ACCESS_SECRET=GENERER_96_CARACTERES_HEX_ACCESS
JWT_REFRESH_SECRET=GENERER_96_CARACTERES_HEX_REFRESH_DIFFERENT
ACCESS_TOKEN_TTL_SECONDS=900
REFRESH_TOKEN_TTL_DAYS=30
CRON_SECRET=GENERER_96_CARACTERES_HEX_CRON
INTERNAL_HMAC_SECRET=GENERER_96_CARACTERES_HEX_HMAC

# CORS strict : origines exactes séparées par des virgules, SANS espace final, JAMAIS "*" en production
# (la validation Zod refuse de démarrer si '*' est présent quand NODE_ENV=production)
CORS_ORIGINS=https://app.votredomaine.com,https://votredomaine.com

PUBLIC_API_URL=https://api.votredomaine.com
PUBLIC_WEB_URL=https://app.votredomaine.com

# Seed initial uniquement (mots de passe >= 10 caractères, à retirer de l'environnement après usage si souhaité)
SEED_SUPER_ADMIN_EMAIL=admin@votredomaine.com
SEED_SUPER_ADMIN_PASSWORD=MotDePasseAdminFort2026!
SEED_STAFF_PASSWORD=MotDePasseStaffFort2026!
```

Si vous utilisez `.env`, protégez le fichier :

```bash
chmod 600 ~/fideli-api/.env
```

---

## 5. Tester tôt Neon (port 5432 / TLS / SQL) et installer les dépendances

C'est une exigence de la spécification : **tester la connexion Neon depuis Hostinger tôt**, avant de s'apercevoir après des heures que le port 5432 sortant est bloqué.

### Étape 5.1 — Utiliser le bon binaire Node.js 22 en SSH

En SSH, la commande `node` par défaut du serveur mutualisé n'est pas toujours la version 22 configurée pour votre application. Vérifiez :

```bash
cd ~/fideli-api
node -v
```

Si `node -v` n'affiche pas `v22.12.0` ou supérieur (ou si vous devez absolument utiliser la même version que Passenger), utilisez l'environnement virtuel créé par hPanel. hPanel affiche le chemin dans **Node.js -> [votre application]** (souvent sous `~/nodevenv/fideli-api/22/bin/activate`) :

```bash
# Adaptez le chemin exact affiché par hPanel si différent :
source ~/nodevenv/fideli-api/22/bin/activate
node -v   # doit maintenant afficher v22.x
```

### Étape 5.2 — Premier test réseau AVANT `npm install` (zéro dépendance requise)

Le script `check-db-connection.cjs` est autonome : sans `pg` installé, il teste déjà **DNS + connexion TCP vers le port 5432 + poignée de main TLS** :

```bash
node check-db-connection.cjs
# ou en passant explicitement l'URL pooled de production :
node check-db-connection.cjs "postgresql://USER:PASSWORD@ep-xxxx-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require"
```

- Si `[OK] TCP sortant vers le port 5432 ouvert` et `[OK] TLS établi` s'affichent -> le port 5432 est ouvert en sortie, continuez.
- Si `[ÉCHEC] Port 5432 injoignable ... ETIMEDOUT` -> le port 5432 sortant est bloqué/filtré sur votre serveur mutualisé : passez directement à la **section 9** (bascule `@neondatabase/serverless`).

### Étape 5.3 — Installer les dépendances de production avec `npm`

Toujours dans `~/fideli-api` (environnement Node 22 activé) :

```bash
npm install --omit=dev --no-audit --no-fund
```

Alternative sans SSH : bouton **Run NPM Install** dans hPanel -> **Node.js -> [votre application]** (comme le `package.json` du bundle ne contient aucune `devDependencies` ni `workspace:*`, ce bouton fonctionne aussi). Avec SSH vous voyez toutefois les journaux complets, ce qui est préférable en cas d'erreur.

### Étape 5.4 — Vérifier le module natif `argon2` et refaire le test SQL complet

`argon2@0.45.3` est un module natif qui embarque des binaires précompilés (`prebuilds`) chargés par `node-gyp-build`. Avec les versions récentes de `npm`, vous pouvez voir un avertissement du type :

```text
npm warn install-scripts 1 package has install scripts not yet covered by allowScripts:
npm warn install-scripts   argon2@0.45.3 ...
```

Cet avertissement est **sans gravité dans la plupart des cas** : le binaire précompilé Linux x64 est déjà dans le paquet et fonctionne sans script post-install. Vérifiez-le **réellement** avec cette commande qui doit afficher `argon2 OK: true` :

```bash
node -e "const a=require('argon2'); a.hash('test-mot-de-passe').then(h=>a.verify(h,'test-mot-de-passe')).then(ok=>{console.log('argon2 OK:',ok); if(!ok) process.exit(1);})"
```

Si cette commande échoue (erreur de chargement `.node` / architecture musl / binaire manquant) :

```bash
npm rebuild argon2
# ou selon la version de npm sur l'hébergeur :
npm install-scripts approve argon2 && npm rebuild argon2
# puis relancez la commande de vérification ci-dessus
```

Ensuite, relancez le script de diagnostic **maintenant que `pg` est installé** : il exécutera de vraies requêtes SQL en lecture seule :

```bash
node check-db-connection.cjs
# Attendu :
# [OK] DNS ...
# [OK] TCP sortant vers le port 5432 ouvert ...
# [OK] TLS établi ...
# [OK] Connexion PostgreSQL établie en ... ms, SELECT 1/version() en ... ms.
# RÉSULTAT : connexion Neon complète OK depuis cet hébergement.
```

---

## 6. Exécuter les migrations et le seed de démonstration

Toujours en SSH dans `~/fideli-api` (avec Node 22 activé) :

### 6.1 — Migrations sur la branche Neon de production

```bash
npm run migrate
# Exécute : node dist/db/migrate.js
# Lit DIRECT_URL dans .env (ou l'environnement SSH), connexion directe sans '-pooler', sslmode=require
```

Attendu dans les journaux JSON :

```json
{"level":"info","message":"Exécution des migrations Drizzle (connexion DIRECT_URL)", ...}
{"level":"info","message":"Migrations appliquées avec succès"}
```

Si vous n'avez pas de `.env` (variables uniquement dans l'UI hPanel), lancez :

```bash
DIRECT_URL="postgresql://USER:PASSWORD@ep-xxxx.eu-central-1.aws.neon.tech/neondb?sslmode=require" npm run migrate
```

### 6.2 — Seed initial (première installation / base de démonstration uniquement)

Le seed exige `DIRECT_URL` (ou `DATABASE_URL` à défaut) et les deux mots de passe de plus de 10 caractères :

```bash
npm run seed
# Exécute : node dist/db/seed/seed.js
# Exécute d'abord runMigrations(DIRECT_URL) puis insère uniquement ce qui n'existe pas encore.
```

Sans `.env`, passez les variables explicitement :

```bash
DIRECT_URL="postgresql://USER:PASSWORD@ep-xxxx.eu-central-1.aws.neon.tech/neondb?sslmode=require" \
SEED_SUPER_ADMIN_EMAIL="admin@votredomaine.com" \
SEED_SUPER_ADMIN_PASSWORD="VotreMotDePasseAdmin10+" \
SEED_STAFF_PASSWORD="VotreMotDePasseStaff10+" \
npm run seed
```

Vous obtiendrez en sortie les UUID des 2 salons créés, l'email du super admin et la liste des 4 comptes staff (`gerant.elegance@example.com`, `employe.elegance@example.com`, `gerant.akanda@example.com`, `employe.akanda@example.com`). Les mots de passe ne sont jamais affichés dans la sortie.

> **Rappel** : le seed est idempotent et **n'écrase jamais le mot de passe** d'un utilisateur déjà existant. Vous pouvez donc changer ensuite les mots de passe via l'API sans risque de les perdre lors d'un futur passage du seed.

### 6.3 — Super administrateur sans seed (recommandé en production)

Le seed n'est pas obligatoire : après `npm run migrate`, deux options simples permettent de créer le super administrateur.

**Option A — depuis le navigateur** : ouvrez la console `https://votre-domaine/#admin`. Si aucun super administrateur n'existe, le formulaire **« Première installation »** s'affiche et crée le compte directement (API : `GET /api/v1/auth/setup-status`, puis `POST /api/v1/auth/setup`).

**Option B — en SSH** (création ou mot de passe oublié), avec `~/fideli-api/.env` renseigné :

```bash
cd ~/fideli-api
node dist/scripts/superadmin.js
# ou en non interactif :
node dist/scripts/superadmin.js --email admin@votredomaine.com --password "VotreMotDePasseAdmin10+" --name "Super Admin"
```

La commande crée le compte s'il n'existe pas, ou réinitialise le mot de passe du compte ayant cet email (rôle super admin rétabli, anciennes sessions révoquées).

---

## 7. Démarrer / redémarrer et valider par des appels HTTP réels

### Redémarrer l'application Node.js

- Dans **hPanel -> Node.js -> [votre application]**, cliquez sur **Redémarrer l'application** (*Restart App*) à chaque mise à jour de fichiers dans `dist/` ou de variables d'environnement.
- Passenger recharge alors le processus en lançant `dist/server.js` (qui charge `dotenv/config` puis `parseEnv(process.env)` — si une variable obligatoire manque ou est trop courte, le processus s'arrête avec le message explicite `Configuration d'environnement invalide : ...` dans les journaux hPanel, ce qui évite de tourner avec une mauvaise configuration).

### Vérifications HTTP par `curl` (depuis votre PC ou en SSH)

Remplacez `https://api.votredomaine.com` par votre sous-domaine réel.

1. **Liveness** (ne dépend pas de Neon, doit toujours répondre immédiatement) :

   ```bash
   curl -i https://api.votredomaine.com/health
   # HTTP/2 200
   # {"status":"ok","brand":"FideliSalon","environment":"production","timestamp":"..."}
   ```

2. **Readiness base de données** (réveille Neon si endormi, mesure la latence) :

   ```bash
   curl -i https://api.votredomaine.com/health/db
   # HTTP/2 200
   # {"status":"ok","database":"up","latencyMs":...}
   ```

3. **Documentation OpenAPI** :

   - Spécification JSON : `https://api.votredomaine.com/openapi.json` (18 chemins documentés en Phase 1)
   - Interface visuelle ReDoc : `https://api.votredomaine.com/docs` (charge le script ReDoc depuis `cdn.redoc.ly` dans le navigateur ; le JSON lui-même est servi par votre API).

4. **Connexion d'un gérant de démonstration** (remplacez par votre `SEED_STAFF_PASSWORD`) :

   ```bash
   curl -s -X POST https://api.votredomaine.com/api/v1/auth/login \
     -H "Content-Type: application/json" \
     -H "X-Device-Name: curl-test" \
     -d '{"identifier":"gerant.elegance@example.com","password":"VOTRE_SEED_STAFF_PASSWORD"}'
   ```

   Réponse `200` : contient `user` (`email`, `memberships` avec `salonId` et `role: "MANAGER"`) et `tokens` (`accessToken` JWT court, `refreshToken` opaque, `tokenType: "Bearer"`, `expiresInSeconds`, `refreshExpiresAt`).

5. **Appel authentifié `/me` puis liste des clients du salon** (PowerShell ou bash) :

   En bash (avec `jq` ou en copiant manuellement le token) :

   ```bash
   TOKEN="COLLER_LE_accessToken_ICI"
   SALON_ID="COLLER_LE_salonId_ICI"
   curl -s https://api.votredomaine.com/api/v1/auth/me -H "Authorization: Bearer $TOKEN"
   curl -s "https://api.votredomaine.com/api/v1/salons/$SALON_ID/clients" -H "Authorization: Bearer $TOKEN"
   ```

6. **Vérifier que l'isolation et le RBAC fonctionnent en production** :

   - Avec le token de `gerant.elegance@example.com`, appeler `/api/v1/admin/salons` -> doit renvoyer **403** (`code: "SUPER_ADMIN_ONLY"`).
   - Avec le token d'`employe.elegance@example.com`, appeler `GET /api/v1/salons/{salonId}/memberships` ou `DELETE .../clients/{id}` -> doit renvoyer **403** (`code: "INSUFFICIENT_ROLE"`).
   - Sans `x-cron-secret`, appeler `POST https://api.votredomaine.com/internal/cron/test` -> doit renvoyer **401** (`code: "INVALID_CRON_SECRET"`).

---

## 8. Configurer les tâches planifiées (cron Hostinger -> `/internal/cron/*`)

### Comment fonctionne la sécurité des crons

Dans `app.ts` :

```ts
const internalCronRouter = express.Router();
internalCronRouter.use(createCronSecretMiddleware(env.CRON_SECRET));
app.use("/internal/cron", internalCronRouter);
```

- `createCronSecretMiddleware` compare l'en-tête HTTP **`x-cron-secret`** à `CRON_SECRET` avec `crypto.timingSafeEqual` (comparaison à temps constant).
- Sans en-tête ou avec une valeur incorrecte -> **HTTP 401**, `error.code = "INVALID_CRON_SECRET"`, message en français `"Secret cron invalide."`.

### Point important : pas de faux job en Phase 1

Conformément à la règle « Ne simule jamais une fonctionnalité » :

- **Aucune tâche métier `/internal/cron/<job>` n'est enregistrée en Phase 1.** Les vraies relances, rappels de rendez-vous et expirations de récompenses arriveront aux **phases 3 à 5**, au moment où leurs tables de files et leur logique métier existeront.
- Conséquence testée et vérifiable dès maintenant :
  - Sans secret (ou mauvais secret) -> **401**.
  - Avec le **bon** `x-cron-secret` -> **404** (`error.code = "ROUTE_NOT_FOUND"`, message `"Cette route n'existe pas."`), car la requête est bien authentifiée par le middleware cron puis atteint le gestionnaire 404 global, aucun handler métier n'étant encore branché. Cela permet de **tester dès aujourd'hui que l'authentification cron fonctionne en HTTPS sur Hostinger**, sans prétendre qu'un faux job a « tourné ».

Test de sécurité du endpoint cron en production :

```bash
# Doit renvoyer 401 INVALID_CRON_SECRET
curl -i -X POST https://api.votredomaine.com/internal/cron/relances

# Avec le vrai secret : renvoie actuellement 404 (authentifié OK, job pas encore implémenté en Phase 1)
curl -i -X POST https://api.votredomaine.com/internal/cron/relances \
  -H "x-cron-secret: VOTRE_CRON_SECRET"
```

### Où et comment configurer les crons dans hPanel (quand les jobs existeront)

1. Ouvrez **hPanel -> Avancé -> Tâches Cron** (*Cron Jobs*).
2. Choisissez le type **Commande personnalisée** (*Custom command* — et non « Script PHP », car nous appelons l'URL HTTPS de l'API, pas un fichier PHP local).
3. Commande type à utiliser plus tard (remplacez par l'URL exacte du job réel fournie au moment de la phase concernée) :

   ```bash
   curl -fsS -m 100 -X POST -H "x-cron-secret: VOTRE_CRON_SECRET" https://api.votredomaine.com/internal/cron/NOM_DU_JOB
   ```

   - `-m 100` borne l'appel côté client à **100 secondes**, sous la limite Hostinger de 120 s.
   - `-fsS` fait échouer `curl` silencieusement en cas de code HTTP non-2xx, pour que l'historique des crons Hostinger signale les échecs au lieu de les masquer.
   - Si `curl` n'est pas disponible dans le cron hPanel, variante `wget` :

     ```bash
     wget -q -O /dev/null -T 100 --method=POST --header="x-cron-secret: VOTRE_CRON_SECRET" https://api.votredomaine.com/internal/cron/NOM_DU_JOB
     ```

4. **Fréquences et fuseau horaire** :
   - Le fuseau métier de FideliSalon est **`Africa/Libreville` (UTC+1 fixe, sans heure d'été)**. L'envoi automatique WhatsApp sera autorisé uniquement de **8 h à 19 h** heure de Libreville.
   - Vérifiez le fuseau horaire affiché dans l'interface Cron Jobs de Hostinger (souvent l'heure du serveur, par exemple UTC ou Europe/Paris) et convertissez vos horaires (`08:00` à Libreville = `07:00 UTC` toute l'année).
   - Pour la Phase 4/5, un contrôle de rattrapage de la file WhatsApp sera déclenché au maximum **toutes les 15 minutes** (et non toutes les minutes, pour ne pas maintenir Neon éveillé inutilement), l'envoi prioritaire étant déclenché par réveil HMAC depuis l'API vers le worker.

---

## 9. Bascule de secours : `@neondatabase/serverless` si le port 5432 est bloqué

Cette section correspond à l'indication affichée par `check-db-connection.cjs` lorsqu'un timeout TCP/ECONNREFUSED est détecté sur le port 5432.

### Principe

Le pilote officiel `@neondatabase/serverless` remplace le transport TCP/PostgreSQL classique (port 5432) par **des WebSockets sortants sécurisés (`wss://` sur le port 443)** via sa classe `Pool` (compatible `pg` et supportant les transactions interactives et sessions). Or le port **443 sortant** est toujours ouvert sur Hostinger mutualisé (c'est le port HTTPS normal).

- La classe `Pool` de `@neondatabase/serverless` est un remplacement direct de `Pool` de `pg`.
- Elle chiffre le transport en TLS via `wss://` (`useSecureWebSocket = true` par défaut) et désactive la double couche SSL Postgres interne (`forceDisablePgSSL = true` par défaut), donc l'option `ssl` passée dans notre `PoolConfig` est simplement ignorée sans couper le chiffrement.
- Sous Node 22, `WebSocket` est **natif** (`globalThis.WebSocket`) : `@neondatabase/serverless` >= 1.x l'utilise automatiquement (le paquet `ws` n'est requis que pour Node <= 21).

> Vérification documentaire effectuée : version actuelle sur npm = **`1.2.2`** (types TypeScript inclus, zéro dépendance d'exécution), documentation officielle `https://www.npmjs.com/package/@neondatabase/serverless` et `CONFIG.md` (compatibilité `Pool`/`Client` avec `node-postgres`, options `webSocketConstructor`, `useSecureWebSocket`, `forceDisablePgSSL`). Conformément à la règle du projet, si vous l'installez, **fixez la version exacte** (`1.2.2`, sans `^`).

### Option recommandée — alias npm de `pg` (aucune modification du code TypeScript)

Comme tout notre code (`config/db.ts`, `db/migrate.ts`, `db/seed/seed.ts`) importe déjà `Pool` depuis `"pg"`, on peut substituer le paquet à l'installation via un **alias npm** :

Dans le `package.json` déployé (celui de `release/hostinger-api/package.json`, ou sur Hostinger dans `~/fideli-api/package.json`) :

1. Dans `"dependencies"`, remplacez la ligne `"pg": "8.23.1"` par :

   ```json
   "pg": "npm:@neondatabase/serverless@1.2.2",
   ```

2. Ajoutez au même niveau un champ `"overrides"` pour que les dépendances internes (`drizzle-orm`) utilisent aussi ce paquet et qu'il n'y ait qu'une seule implémentation :

   ```json
   "overrides": {
     "pg": "npm:@neondatabase/serverless@1.2.2"
   }
   ```

3. Sur Hostinger, en SSH dans `~/fideli-api` :

   ```bash
   rm -rf node_modules package-lock.json
   npm install --omit=dev --no-audit --no-fund
   node -e "const {Pool}=require('pg'); const p=new Pool({connectionString:process.env.DATABASE_URL||'postgresql://u:p@ep-xxxx-pooler.eu-central-1.aws.neon.tech/neondb'}); p.query('SELECT 1 AS ok').then(r=>{console.log('SQL via port 443 OK:',r.rows[0]); return p.end();}).catch(e=>{console.error(e);process.exit(1);});"
   ```

   Pour un test propre chargeant `.env`, utilisez plutôt `npm run migrate` (qui passe par `DIRECT_URL` — pensez à `export DIRECT_URL="..."` ou à `.env` — puis exécute le migrator Drizzle sur `Pool`).

4. Si vous rebuild localement avant d'envoyer le bundle (recommandé pour la reproductibilité) : modifiez `apps/api/package.json` de la même manière **en retirant aussi `@types/pg` des `devDependencies`** (car `@types/pg` masquerait les types `.d.ts` livrés par `@neondatabase/serverless` sous le nom `pg` lors d'un `tsc` local), puis lancez `pnpm install`, `pnpm typecheck`, `pnpm bundle:hostinger` et renvoyez le bundle. Vérifiez les tests avant de livrer.

> **Point d'attention pour `check-db-connection.cjs` en mode alias** : le script teste d'abord le TCP 5432 (qui reste bloqué, donc il s'arrêtera en étape 2 avant de tester SQL). C'est voulu : il diagnostique le réseau TCP 5432. En mode `serverless`, validez la connexion SQL directement par `npm run migrate` et `curl https://api.votredomaine.com/health/db`.

### Pourquoi ne pas utiliser `neon()` (mode HTTP `fetch`) en remplacement direct ?

`@neondatabase/serverless` propose aussi une fonction `neon()` envoyant chaque requête en HTTP `fetch` (`POST https://hote/sql`). Elle est extrêmement résistante au filtrage réseau, **mais** :

- chaque requête est isolée (pas de session persistante entre appels) : `db.transaction(async (tx) => { ... plusieurs requêtes ... })` utilisé dans `ClientsService`, `AuthService` et `SalonsService` **ne fonctionne pas tel quel** avec `neon()` HTTP simple (il faut réécrire en `sql.transaction([...])` non interactif ou basculer `Pool` WebSocket) ;
- nous utilisons des verrous de ligne `FOR UPDATE` et `SELECT ... FOR UPDATE` en transactions pour garantir l'unicité de numérotation `clientNumber` et l'intégrité financière/visites : cela **exige** une session transactionnelle (`Pool` WebSocket), pas des requêtes HTTP indépendantes.

La bascule par `Pool` (`wss://` port 443) préserve donc **toute la logique transactionnelle sans modification métier**.

---

## 10. Sécurité, HMAC worker, CORS et dépannage

### Communication interne API <-> Worker WhatsApp (Phase 4 préparée)

- Préfixe : `/internal/worker/*`, protégé par `createHmacAuthMiddleware(env.INTERNAL_HMAC_SECRET)`.
- En-têtes exigés :
  - `x-internal-timestamp` : timestamp Unix en **secondes** (chaîne numérique).
  - `x-internal-signature` : HMAC-SHA256 hexadécimal de la chaîne `${timestamp}.${rawBody}` (corps brut exact reçu, conservé par `express.json({ verify })` dans `rawBody`) avec la clé `INTERNAL_HMAC_SECRET`.
- Tolérance d'horloge : **±300 secondes (5 minutes)** (`verifyInternalSignature`, `maxSkewSeconds = 300` par défaut). Assurez-vous que l'horloge du VPS worker (NTP) est synchronisée.
- Comparaison de signature à temps constant (`timingSafeEqual`). Comme pour `/internal/cron`, aucune route métier `/internal/worker` n'est enregistrée en Phase 1 (retourne 401 sans signature valide, 404 avec signature valide).

### Sécurité de l'API en production (Phase 1)

- `trust proxy` réglé à `1` saut : `req.ip` provient de `X-Forwarded-For` derrière le proxy Hostinger (rate limiting basé sur la vraie IP cliente, pas sur l'IP du proxy).
- `x-powered-by` désactivé.
- Corps JSON limité à **256 Ko** (`express.json({ limit: "256kb" })`).
- Validation **Zod stricte (`.strict()`)** sur tous les corps et queries : tout champ inconnu (y compris `salonId` envoyé dans le corps d'une requête) provoque un **400 `VALIDATION_ERROR`** en français. Le `salonId` effectif est toujours dérivé de l'URL `:salonId` vérifiée contre l'appartenance active de l'utilisateur en base (`createRequireSalonScope`).
- Mots de passe hachés avec **Argon2id** ; vérification factice (`verifyPasswordOrDummy`) même quand l'email/téléphone n'existe pas, pour limiter l'énumération de comptes par temps de réponse.
- Rate limiting en mémoire par processus sur `/login` (20 requêtes / 15 min / IP) et `/refresh` (60 / 15 min / IP), réponse **429 `RATE_LIMITED`** avec en-tête **`Retry-After`** (en secondes).
- Journaux JSON structurés : `requestId`, méthode, **chemin sans query string** (`req.path` — aucun token dans l'URL n'est journalisé), code HTTP et durée en ms. Aucun mot de passe, jeton, secret ou numéro complet n'est journalisé.
- Export et suppression (anonymisation) des données client disponibles dès la Phase 1 :
  - `GET /api/v1/salons/:salonId/clients/:clientId/export` (gérant uniquement — l'employé reçoit 403 conformément à la section 4 de la spécification)
  - `DELETE /api/v1/salons/:salonId/clients/:clientId` (**gérant uniquement**) : anonymise irréversiblement nom, prénom, téléphone (remplacé par un identifiant technique `+999...` non attribué), retire tous les consentements, passe le statut à `ANONYMIZED` et écrit un `audit_logs` de sévérité `SECURITY`, tout en libérant le numéro réel pour une future inscription et en préservant l'intégrité référentielle des visites.

### Tableau de dépannage

| Symptôme | Cause probable | Solution |
|---|---|---|
| `502 Bad Gateway` ou `503 Service Unavailable` sur toutes les URLs | L'application Node n'a pas démarré (mauvais fichier de démarrage, crash au `parseEnv`, ou `dist/` mal placé) | Vérifiez que **Startup file** = `dist/server.js` (et non `server.js`), consultez les journaux de l'application dans hPanel (ou `stderr` Passenger dans `logs/` du domaine). Testez manuellement en SSH : `node dist/server.js` pour voir l'erreur immédiate. |
| `Configuration d'environnement invalide : ...` au démarrage | Un secret fait moins de 32 caractères, `CORS_ORIGINS` contient `*` en production, ou `JWT_ACCESS_SECRET == JWT_REFRESH_SECRET` | Corrigez la variable indiquée dans le message JSON (`path`) et redémarrez via hPanel. |
| Démarrage OK en local mais sur Hostinger `Cannot find module '@fideli/shared'` | Vous avez uploadé `apps/api` brut au lieu du bundle | Utilisez impérativement `pnpm bundle:hostinger` et envoyez le contenu de `release/hostinger-api` (qui contient `vendor/fideli-shared-*.tgz` et le `package.json` adapté). Puis `npm install --omit=dev`. |
| `Cannot find module ... argon2...node` | Prébuild natif non chargé sur l'architecture de l'hébergeur | Exécutez `npm rebuild argon2` (ou `npm install-scripts approve argon2` puis `npm rebuild argon2`) avec le Node 22 de l'application, puis testez avec la commande `argon2 OK: true` de la section 5.4. |
| `/health` renvoie 200 mais `/health/db` renvoie 503 `DATABASE_UNAVAILABLE` | Neon en cours de réveil (attendez quelques secondes et réessayez), mauvaise `DATABASE_URL`, `sslmode` manquant, ou port 5432 bloqué | Vérifiez `node check-db-connection.cjs`. Si TCP 5432 timeout -> section 9. Vérifiez aussi que `DATABASE_URL` pointe bien sur la branche `production` et contient `-pooler` et `sslmode=require`. |
| Erreurs CORS dans le navigateur (mobile web / PWA), mais `curl` marche | L'origine du site web n'est pas dans `CORS_ORIGINS` (ex. `https://app.votredomaine.com` absent, ou faute de schéma `http` vs `https`) | Ajoutez l'origine exacte (schéma + domaine, sans slash final) dans `CORS_ORIGINS` séparée par une virgule, puis redémarrez l'application dans hPanel. `curl` et l'app mobile native sans en-tête `Origin` ne passent pas par CORS. |
| Tout marche en HTTP mais le SSL n'est pas actif | Certificat non émis ou Force HTTPS désactivé | Dans hPanel **Sécurité -> SSL**, installez/forcez le certificat Let's Encrypt pour `api.votredomaine.com`, puis activez **Force HTTPS**. |
| Le port HTTP est 3000 au lieu du port assigné par Hostinger / page par défaut Hostinger | Fichier statique `index.html` dans `public_html` du sous-domaine qui masque Passenger | Videz le `public_html` associé au sous-domaine API de tout `index.html` ou `index.php` de parking (section 3.1). |

### Informations nécessaires de votre part pour réaliser le déploiement d'essai réel

Pour effectuer moi-même (ou vous accompagner pas à pas dans) le déploiement d'essai de l'API sur Hostinger prévu à la Phase 1, il me faudra :

1. **Neon** : le projet créé (région Europe) et les deux URL de la branche choisie pour l'essai (`DATABASE_URL` pooled et `DIRECT_URL` directe avec `sslmode=require`) — à fournir de façon sécurisée, jamais committées dans le dépôt.
2. **Hostinger** :
   - un sous-domaine ou domaine à utiliser (ex. `api.votredomaine.com`) ;
   - un accès (SSH temporaire dédié au sous-compte, ou accès hPanel via partage sécurisé / accès collaborateur temporaire — n'envoyez pas votre mot de passe principal en clair ici) ;
   - confirmation que votre formule inclut **Node.js** (Business ou Cloud).
