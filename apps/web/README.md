# FideliSalon — Application Web

Interface web de la plateforme **FideliSalon**, entièrement en **français**, responsive (ordinateur, tablette, téléphone). Elle regroupe plusieurs espaces routés par React Router :

| Espace | Route | Accès |
|---|---|---|
| **Carte client PWA** | `/` et `/c/:token` | Public (lien secret à jeton long, sans compte) |
| **Connexion** | `/login` | Public |
| **Super Admin** | `/admin/*` | Super administrateur |
| **Gérant** | `/gerant/*` | Gérant du salon |
| **Employé** | `/employe/*` | Employé du salon |

Le frontend communique **exclusivement avec l'API REST** (aucun accès direct à PostgreSQL).

- **Framework** : React 19 + Vite 8
- **Langage** : TypeScript strict
- **Routage** : React Router 7
- **Cache serveur** : TanStack Query 5
- **Styles** : Tailwind CSS 3
- **Icônes** : Lucide React
- **Formulaires** : React Hook Form + Zod

---

## Installation

Depuis la **racine du monorepo** :

```bash
pnpm install
```

Configurer l'environnement du frontend :

```bash
# Windows PowerShell
Copy-Item apps/web/.env.example apps/web/.env
# macOS / Linux
# cp apps/web/.env.example apps/web/.env
```

---

## Dépendances principales

| Bibliothèque | Version | Rôle |
|---|---|---|
| `react` / `react-dom` | 19.3.1 | Interface utilisateur |
| `react-router-dom` | 7.1.0 | Routage par espace et protection des routes |
| `@tanstack/react-query` | 5.66.0 | Cache serveur, mutations, invalidation après modification |
| `tailwindcss` | 3.4.17 | CSS utilitaire (config `tailwind.config.js`) |
| `lucide-react` | 0.475.0 | Bibliothèque d'icônes |
| `react-hook-form` | 7.54.0 | Formulaires |
| `@hookform/resolvers` | 3.10.0 | Résolveur Zod pour React Hook Form |
| `zod` | 4.6.7 | Validation des formulaires (réutilise `@fideli/shared` quand pertinent) |
| `clsx` / `tailwind-merge` | 2.1.0 / 2.6.0 | Fusion de classes conditionnelles |
| `vite-plugin-pwa` | 2.0.0 | Carte client installable (PWA) |

---

## Variables d'environnement et adresse de l'API

L'adresse de l'API est résolue, **par ordre de priorité** :

1. adresse enregistrée depuis l'écran de connexion (bouton « Configurer l'adresse de l'API », stockée dans le navigateur) ;
2. `apiUrl` dans `apps/web/dist/config.js` (copié depuis `apps/web/public/config.js`, modifiable directement sur l'hébergement **sans reconstruire le site**) ;
3. variable de build `VITE_PUBLIC_API_URL` (`apps/web/.env.production` ou variables d'environnement du build) ;
4. `http://localhost:3000` par défaut.

```bash
# apps/web/.env.example
VITE_PUBLIC_API_URL=http://localhost:3000
```

> En développement local, l'API accepte automatiquement les origines `http://localhost:*` lorsque la requête arrive elle-même sur `localhost`. En production, seules les origines de `CORS_ORIGINS` (côté API) sont autorisées.

---

## Commandes

| Commande | Effet |
|---|---|
| `pnpm dev:web` | Démarre le serveur de développement Vite (<http://localhost:5173>) |
| `pnpm dev` | Démarre API + frontend dans un seul terminal |
| `pnpm build:web` | Vérifie les types puis construit le frontend (`apps/web/dist`) |
| `pnpm build` | Construit shared + api + web |

Scripts équivalents dans `apps/web` : `dev` (Vite), `build` (`tsc --noEmit` + `vite build`), `preview` (prévisualisation du build).

---

## Lancement local

```bash
# Terminal 1 : API
pnpm dev:api

# Terminal 2 : frontend
pnpm dev:web
```

Ouvrez <http://localhost:5173> :

- carte client PWA par défaut ;
- console Super Admin, gérant et employé via leurs routes respectives ;
- première installation super admin possible depuis l'écran de connexion.

### Création du compte super administrateur

1. **Navigateur** : tant qu'aucun super administrateur n'existe, l'écran de connexion affiche le formulaire « Première installation » (`GET /api/v1/auth/setup-status`, `POST /api/v1/auth/setup`).
2. **Ligne de commande** (côté API) : `pnpm superadmin`.
3. Le seed (`pnpm db:seed`) crée aussi un super admin de démonstration via `SEED_SUPER_ADMIN_EMAIL` / `SEED_SUPER_ADMIN_PASSWORD`.

---

## Authentification et protection des routes

- `POST /api/v1/auth/login` renvoie un jeton d'accès court + un refresh token rotatif (stocké dans `localStorage`).
- Renouvellement automatique sur `401` ; déconnexion propre si la session est révoquée.
- Les routes sont protégées par rôle côté frontend **et** côté API (le masquage d'un bouton n'est jamais une protection : les permissions sont toujours vérifiées par le backend).
- Le client API centralisé (`src/services/api.ts`) gère les jetons, le refresh, les erreurs et l'invalidation TanStack Query après mutation.

---

## Build de production

```bash
pnpm build:web
```

Le résultat se trouve dans `apps/web/dist` (fichiers statiques : `index.html`, `assets/`, `config.js`, Service Worker PWA).

> Le chunk JavaScript principal peut dépasser 500 kB : un code-splitting par espace (imports dynamiques) est prévu en amélioration continue, sans bloquer la fonctionnalité.

---

## Déploiement Hostinger (fichiers statiques)

Hostinger héberge le frontend en **fichiers statiques** (pas de Node.js requis pour le web) :

1. Lancez `pnpm build:web` (ou `pnpm build`).
2. Téléversez le contenu de `apps/web/dist` vers la racine web de l'hébergement (ex. `public_html`).
3. Configurez l'adresse de l'API **sans reconstruire** : éditez `dist/config.js` sur l'hébergement :
   ```js
   window.FIDELI_CONFIG = { apiUrl: "https://votre-api.example.com" };
   ```
   (ou utilisez la variable de build `VITE_PUBLIC_API_URL` avant compilation).
4. Côté API, ajoutez l'origine du site web à `CORS_ORIGINS` (séparée par des virgules, jamais `*`).
5. La carte client PWA est accessible via `/c/:token` (jeton long et révocable fourni par le salon).

> Le routage React Router utilise l'historique HTML5. Sur un hébergement statique, configurez le serveur pour renvoyer toutes les inconnues vers `index.html` (fallback SPA), ou préférez le mode hash si nécessaire.

---

## Conventions

- **TypeScript strict** (`strict: true`).
- Interfaces, messages et libellés en **français** ; noms de variables, fonctions, types et propriétés en **anglais**.
- Aucune donnée factice : chaque bouton et formulaire est relié à un véritable endpoint de l'API, et chaque opération est persistée dans PostgreSQL.
- Le nom `FideliSalon` provient de la constante centrale `DEFAULT_BRAND_NAME` (`packages/shared/src/constants/index.ts`), surchargeable via `BRAND_NAME` côté API.
