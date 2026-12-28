import type { AppEnv } from "../config/env";

export function createOpenApiDocument(env: AppEnv): Record<string, unknown> {
  return {
    openapi: "3.1.0",
    info: {
      title: `${env.BRAND_NAME} API`,
      version: "0.1.0",
      description:
        "API REST multi-salons FideliSalon (Phase 1 : authentification, RBAC, isolation multi-salons, salons, abonnements manuels, membres, clients de base).",
    },
    servers: [{ url: env.PUBLIC_API_URL }],
    tags: [
      { name: "Health" },
      { name: "Auth" },
      { name: "AdminSalons" },
      { name: "Salons" },
      { name: "Clients" },
      { name: "Memberships" },
    ],
    components: {
      securitySchemes: {
        bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
      },
      schemas: {
        Error: {
          type: "object",
          required: ["error"],
          properties: {
            error: {
              type: "object",
              required: ["code", "message"],
              properties: {
                code: { type: "string" },
                message: { type: "string" },
                details: {},
                requestId: { type: "string" },
              },
            },
          },
        },
        LoginRequest: {
          type: "object",
          required: ["identifier", "password"],
          properties: {
            identifier: { type: "string", description: "Email ou téléphone du staff" },
            password: { type: "string", format: "password" },
          },
        },
        RefreshRequest: {
          type: "object",
          required: ["refreshToken"],
          properties: { refreshToken: { type: "string" } },
        },
        TokensResponse: {
          type: "object",
          properties: {
            accessToken: { type: "string" },
            refreshToken: { type: "string" },
            tokenType: { type: "string", example: "Bearer" },
            expiresInSeconds: { type: "integer", example: 900 },
            refreshExpiresAt: { type: "string", format: "date-time" },
          },
        },
        User: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            fullName: { type: "string" },
            email: { type: "string", format: "email" },
            phoneE164: { type: ["string", "null"] },
            isSuperAdmin: { type: "boolean" },
            status: { type: "string" },
            memberships: { type: "array", items: { type: "object" } },
          },
        },
        CreateSalonRequest: {
          type: "object",
          required: ["name", "slug"],
          properties: {
            name: { type: "string" },
            slug: { type: "string" },
            phone: { type: "string" },
            address: { type: "string" },
            subscriptionPlanCode: { type: "string", default: "TRIAL" },
            trialDays: { type: "integer", default: 14 },
            manager: {
              type: "object",
              required: ["fullName", "email", "password"],
              properties: {
                fullName: { type: "string" },
                email: { type: "string", format: "email" },
                phone: { type: "string" },
                password: { type: "string" },
              },
            },
          },
        },
        CreateClientRequest: {
          type: "object",
          required: ["firstName", "phone"],
          properties: {
            firstName: { type: "string" },
            lastName: { type: "string" },
            phone: { type: "string", example: "06 61 23 45" },
            referralCodeUsed: { type: "string" },
            consentService: { type: "boolean", default: true },
            consentMarketing: { type: "boolean", default: false },
          },
        },
      },
    },
    paths: {
      "/health": {
        get: {
          tags: ["Health"],
          summary: "Santé processus API (sans requête DB)",
          responses: { "200": { description: "OK" } },
        },
      },
      "/health/db": {
        get: {
          tags: ["Health"],
          summary: "Santé base PostgreSQL (avec logique de réveil Neon)",
          responses: {
            "200": { description: "Base disponible" },
            "503": { description: "Base indisponible" },
          },
        },
      },
      "/api/v1/auth/login": {
        post: {
          tags: ["Auth"],
          summary: "Connexion staff / super admin",
          requestBody: {
            required: true,
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/LoginRequest" } },
            },
          },
          responses: {
            "200": {
              description: "Session ouverte",
              content: {
                "application/json": { schema: { $ref: "#/components/schemas/TokensResponse" } },
              },
            },
            "401": { description: "Identifiants incorrects" },
          },
        },
      },
      "/api/v1/auth/refresh": {
        post: {
          tags: ["Auth"],
          summary: "Rotation du jeton de rafraîchissement (détection de rejeu)",
          requestBody: {
            required: true,
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/RefreshRequest" } },
            },
          },
          responses: { "200": { description: "Nouveaux jetons" }, "401": { description: "Jeton invalide" } },
        },
      },
      "/api/v1/auth/logout": {
        post: {
          tags: ["Auth"],
          summary: "Révoque un jeton de rafraîchissement",
          requestBody: {
            required: true,
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/RefreshRequest" } },
            },
          },
          responses: { "200": { description: "Déconnecté" } },
        },
      },
      "/api/v1/auth/logout-all": {
        post: {
          tags: ["Auth"],
          summary: "Révoque tous les jetons de l'utilisateur",
          security: [{ bearerAuth: [] }],
          responses: { "200": { description: "Toutes les sessions révoquées" } },
        },
      },
      "/api/v1/auth/me": {
        get: {
          tags: ["Auth"],
          summary: "Profil de l'utilisateur connecté et ses appartenances",
          security: [{ bearerAuth: [] }],
          responses: { "200": { description: "Profil" } },
        },
      },
      "/api/v1/auth/password/change": {
        post: {
          tags: ["Auth"],
          summary: "Changement de mot de passe (révoque les autres sessions)",
          security: [{ bearerAuth: [] }],
          responses: { "200": { description: "Mot de passe modifié" } },
        },
      },
      "/api/v1/admin/salons": {
        get: {
          tags: ["AdminSalons"],
          summary: "Lister tous les salons (super admin)",
          security: [{ bearerAuth: [] }],
          responses: { "200": { description: "Liste paginée" } },
        },
        post: {
          tags: ["AdminSalons"],
          summary: "Créer un salon (avec gérant, paliers par défaut, abonnement)",
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/CreateSalonRequest" } },
            },
          },
          responses: { "201": { description: "Salon créé" } },
        },
      },
      "/api/v1/admin/salons/{salonId}": {
        get: {
          tags: ["AdminSalons"],
          summary: "Détail d'un salon (super admin)",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Détail" } },
        },
        patch: {
          tags: ["AdminSalons"],
          summary: "Modifier / suspendre / réactiver un salon (super admin)",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Salon modifié" } },
        },
      },
      "/api/v1/admin/salons/{salonId}/subscription": {
        put: {
          tags: ["AdminSalons"],
          summary: "Mettre à jour le suivi manuel d'abonnement (super admin)",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Abonnement mis à jour" } },
        },
      },
      "/api/v1/salons/{salonId}": {
        get: {
          tags: ["Salons"],
          summary: "Paramètres du salon (membre actif du salon ou super admin)",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            "200": { description: "Salon" },
            "403": { description: "Appartenance refusée" },
          },
        },
        patch: {
          tags: ["Salons"],
          summary: "Modifier les paramètres du salon (gérant uniquement, sans suspension)",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Salon modifié" }, "403": { description: "Rôle insuffisant" } },
        },
      },
      "/api/v1/salons/{salonId}/dashboard/summary": {
        get: {
          tags: ["Salons"],
          summary: "Résumé réel du tableau de bord du salon",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Compteurs du jour (Africa/Libreville)" } },
        },
      },
      "/api/v1/salons/{salonId}/clients": {
        get: {
          tags: ["Clients"],
          summary: "Lister les clients du salon",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Clients du salon uniquement" } },
        },
        post: {
          tags: ["Clients"],
          summary: "Créer un client dans le salon (gérant ou employé)",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/CreateClientRequest" } },
            },
          },
          responses: { "201": { description: "Client créé" }, "409": { description: "Téléphone en doublon dans ce salon" } },
        },
      },
      "/api/v1/salons/{salonId}/clients/{clientId}": {
        get: {
          tags: ["Clients"],
          summary: "Lire un client du salon",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "clientId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": { description: "Client" },
            "404": { description: "Client absent de ce salon" },
          },
        },
        delete: {
          tags: ["Clients"],
          summary: "Anonymiser les données d'un client (gérant uniquement, droit à l'effacement)",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "clientId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": { description: "Client anonymisé" },
            "403": { description: "Réservé au gérant" },
            "404": { description: "Client absent de ce salon" },
            "409": { description: "Client déjà anonymisé" },
          },
        },
      },
      "/api/v1/salons/{salonId}/clients/{clientId}/export": {
        get: {
          tags: ["Clients"],
          summary: "Exporter les données d'un client (gérant uniquement)",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "clientId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: { "200": { description: "Données client" }, "403": { description: "Réservé au gérant" } },
        },
      },
      "/api/v1/salons/{salonId}/memberships": {
        get: {
          tags: ["Memberships"],
          summary: "Lister l'équipe du salon (gérant uniquement)",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Équipe du salon" } },
        },
        post: {
          tags: ["Memberships"],
          summary: "Ajouter un employé ou gérant (gérant uniquement)",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          responses: { "201": { description: "Membre créé" } },
        },
      },
      "/api/v1/salons/{salonId}/memberships/{membershipId}": {
        patch: {
          tags: ["Memberships"],
          summary: "Modifier rôle/statut d'un membre (gérant uniquement)",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "membershipId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: { "200": { description: "Membre modifié" } },
        },
      },
    },
  };
}
