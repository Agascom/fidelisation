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
      { name: "Programs" },
      { name: "Catalog" },
      { name: "Cards" },
      { name: "Visits" },
      { name: "Passes" },
      { name: "Referrals" },
      { name: "Redemptions" },
      { name: "Appointments" },
      { name: "Campaigns" },
      { name: "AdminStats" },
      { name: "Relances" },
      { name: "IaConfirmation" },
      { name: "Subscriptions" },
      { name: "Stats" },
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
        SetupSuperAdminRequest: {
          type: "object",
          required: ["fullName", "email", "password"],
          properties: {
            fullName: { type: "string", minLength: 2, maxLength: 120 },
            email: { type: "string", format: "email" },
            password: { type: "string", format: "password", minLength: 10, maxLength: 128 },
          },
        },
        SetupStatus: {
          type: "object",
          required: ["needsSetup"],
          properties: {
            needsSetup: {
              type: "boolean",
              description: "true tant qu'aucun compte super administrateur n'existe",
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
        LoyaltyProgram: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            salonId: { type: "string", format: "uuid" },
            name: { type: "string" },
            type: { type: "string", enum: ["STAMPS", "POINTS"] },
            isActive: { type: "boolean" },
            stampsTarget: { type: ["integer", "null"] },
            pointsPerVisit: { type: "integer" },
            pointsPerXafThreshold: { type: ["integer", "null"] },
            rewardPointsThreshold: { type: ["integer", "null"] },
            rewardLabel: { type: "string" },
            minVisitIntervalMinutes: { type: "integer" },
            createdAt: { type: "string", format: "date-time" },
            updatedAt: { type: "string", format: "date-time" },
          },
        },
        LoyaltyCard: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            salonId: { type: "string", format: "uuid" },
            clientId: { type: "string", format: "uuid" },
            programId: { type: "string", format: "uuid" },
            currentStamps: { type: "integer" },
            currentPoints: { type: "integer" },
            rewardsEarned: { type: "integer" },
            isActive: { type: "boolean" },
            tokenRotatedAt: { type: "string", format: "date-time" },
            createdAt: { type: "string", format: "date-time" },
          },
        },
        Visit: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            clientId: { type: "string", format: "uuid" },
            programId: { type: "string", format: "uuid" },
            serviceId: { type: ["string", "null"], format: "uuid" },
            cardId: { type: ["string", "null"], format: "uuid" },
            visitedAt: { type: "string", format: "date-time" },
            amountXaf: { type: ["integer", "null"] },
            isPaid: { type: "boolean" },
            status: { type: "string", enum: ["VALIDATED", "CANCELLED"] },
            stampsAwarded: { type: "integer" },
            pointsAwarded: { type: "integer" },
            rewardEarned: { type: "boolean" },
            source: { type: "string" },
            createdAt: { type: "string", format: "date-time" },
          },
        },
        Service: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            salonId: { type: "string", format: "uuid" },
            name: { type: "string" },
            priceXaf: { type: "integer" },
            durationMinutes: { type: ["integer", "null"] },
            isHaircut: { type: "boolean" },
            isActive: { type: "boolean" },
          },
        },
        PublicCard: {
          type: "object",
          properties: {
            brandName: { type: "string" },
            salon: { type: "object" },
            client: { type: "object" },
            program: { type: "object" },
            card: { type: "object" },
            consents: { type: "object" },
            visits: { type: "array" },
            cardUrl: { type: "string" },
            qrUrl: { type: "string" },
          },
        },
        ReferralTier: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            salonId: { type: "string", format: "uuid" },
            validatedReferralsRequired: { type: "integer" },
            benefitType: { type: "string", enum: ["PERCENT", "AMOUNT", "FREE_SERVICE"] },
            benefitValue: { type: "integer" },
            serviceScope: { type: "string" },
            serviceIdsJson: { type: ["array", "null"], items: { type: "string", format: "uuid" } },
            maxUsesPerReward: { type: "integer" },
            validityDays: { type: "integer" },
            isActive: { type: "boolean" },
            sortOrder: { type: "integer" },
            createdAt: { type: "string", format: "date-time" },
            updatedAt: { type: "string", format: "date-time" },
          },
        },
        Referral: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            referrerClientId: { type: "string", format: "uuid" },
            referredClientId: { type: "string", format: "uuid" },
            status: { type: "string", enum: ["PENDING", "QUALIFIED", "REJECTED"] },
            qualifiedVisitId: { type: ["string", "null"], format: "uuid" },
            qualifiedAt: { type: ["string", "null"], format: "date-time" },
            rejectionReason: { type: ["string", "null"] },
            createdAt: { type: "string", format: "date-time" },
            updatedAt: { type: "string", format: "date-time" },
          },
        },
        Reward: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            clientId: { type: "string", format: "uuid" },
            sourceType: { type: "string", enum: ["LOYALTY", "REFERRAL_TIER", "REFERRAL_WELCOME"] },
            sourceId: { type: ["string", "null"] },
            label: { type: "string" },
            benefitType: { type: "string", enum: ["PERCENT", "AMOUNT", "FREE_SERVICE"] },
            benefitValue: { type: "integer" },
            serviceScope: { type: "string" },
            serviceIdsJson: { type: ["array", "null"], items: { type: "string", format: "uuid" } },
            status: { type: "string", enum: ["AVAILABLE", "USED", "EXPIRED", "CANCELLED"] },
            remainingUses: { type: "integer" },
            expiresAt: { type: ["string", "null"], format: "date-time" },
            issuedAt: { type: "string", format: "date-time" },
          },
        },
        Redemption: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            rewardId: { type: "string", format: "uuid" },
            clientId: { type: "string", format: "uuid" },
            visitId: { type: ["string", "null"], format: "uuid" },
            redeemedByMembershipId: { type: ["string", "null"], format: "uuid" },
            redeemedAt: { type: "string", format: "date-time" },
            amountBeforeXaf: { type: "integer" },
            discountXaf: { type: "integer" },
            amountAfterXaf: { type: "integer" },
          },
        },
        Subscription: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            salonId: { type: "string", format: "uuid" },
            planCode: { type: "string" },
            status: { type: "string", enum: ["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED", "CANCELLED"] },
            periodStart: { type: "string", format: "date-time" },
            periodEnd: { type: ["string", "null"], format: "date-time" },
            amountXaf: { type: "integer" },
            paymentMethodManual: { type: ["string", "null"] },
            notes: { type: ["string", "null"] },
            createdAt: { type: "string", format: "date-time" },
            updatedAt: { type: "string", format: "date-time" },
          },
        },
        StatsSummary: {
          type: "object",
          properties: {
            salons: { type: "integer" },
            clients: { type: "integer" },
            staff: { type: "integer" },
            visits: { type: "integer" },
            revenueXaf: { type: "integer" },
            activeSubscriptions: { type: "integer" },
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
      "/api/v1/auth/setup-status": {
        get: {
          tags: ["Auth"],
          summary: "Indique si le premier compte super administrateur doit encore être créé",
          responses: {
            "200": {
              description: "Statut de première installation",
              content: {
                "application/json": { schema: { $ref: "#/components/schemas/SetupStatus" } },
              },
            },
          },
        },
      },
      "/api/v1/auth/setup": {
        post: {
          tags: ["Auth"],
          summary: "Crée le premier compte super administrateur (uniquement si aucun n'existe)",
          requestBody: {
            required: true,
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/SetupSuperAdminRequest" } },
            },
          },
          responses: {
            "201": {
              description: "Compte super administrateur créé et session ouverte",
              content: {
                "application/json": { schema: { $ref: "#/components/schemas/TokensResponse" } },
              },
            },
            "400": { description: "Données invalides" },
            "409": { description: "Un compte super administrateur existe déjà" },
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
      // ---- Programmes de fidélité ----
      "/api/v1/salons/{salonId}/programs": {
        get: {
          tags: ["Programs"],
          summary: "Lister les programmes de fidélité du salon",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Programmes du salon" } },
        },
        post: {
          tags: ["Programs"],
          summary: "Créer un programme de fidélité (gérant uniquement)",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["name", "type", "rewardLabel"],
                  properties: {
                    name: { type: "string" },
                    type: { type: "string", enum: ["STAMPS", "POINTS"] },
                    isActive: { type: "boolean", default: true },
                    stampsTarget: { type: "integer", minimum: 2 },
                    pointsPerVisit: { type: "integer", default: 0 },
                    pointsPerXafThreshold: { type: "integer" },
                    rewardPointsThreshold: { type: "integer" },
                    rewardLabel: { type: "string" },
                    minVisitIntervalMinutes: { type: "integer", default: 120 },
                  },
                },
              },
            },
          },
          responses: { "201": { description: "Programme créé" } },
        },
      },
      "/api/v1/salons/{salonId}/programs/{programId}": {
        patch: {
          tags: ["Programs"],
          summary: "Modifier un programme de fidélité (gérant uniquement)",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "programId", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    name: { type: "string" },
                    type: { type: "string", enum: ["STAMPS", "POINTS"] },
                    isActive: { type: "boolean" },
                    stampsTarget: { type: ["integer", "null"] },
                    pointsPerVisit: { type: "integer" },
                    pointsPerXafThreshold: { type: ["integer", "null"] },
                    rewardPointsThreshold: { type: ["integer", "null"] },
                    rewardLabel: { type: "string" },
                    minVisitIntervalMinutes: { type: "integer" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Programme modifié" } },
        },
      },
      // ---- Catalogue de prestations ----
      "/api/v1/salons/{salonId}/catalog/services": {
        get: {
          tags: ["Catalog"],
          summary: "Lister les prestations du salon",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "includeInactive", in: "query", schema: { type: "string", enum: ["true", "false"] } },
          ],
          responses: { "200": { description: "Prestations du salon" } },
        },
        post: {
          tags: ["Catalog"],
          summary: "Créer une prestation (gérant uniquement)",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["name", "priceXaf"],
                  properties: {
                    name: { type: "string" },
                    priceXaf: { type: "integer" },
                    durationMinutes: { type: "integer" },
                    isHaircut: { type: "boolean", default: false },
                  },
                },
              },
            },
          },
          responses: { "201": { description: "Prestation créée" } },
        },
      },
      "/api/v1/salons/{salonId}/catalog/services/{serviceId}": {
        patch: {
          tags: ["Catalog"],
          summary: "Modifier une prestation (gérant uniquement)",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "serviceId", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    name: { type: "string" },
                    priceXaf: { type: "integer" },
                    durationMinutes: { type: ["integer", "null"] },
                    isHaircut: { type: "boolean" },
                    isActive: { type: "boolean" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Prestation modifiée" } },
        },
      },
      // ---- Cartes de fidélité ----
      "/api/v1/salons/{salonId}/clients/{clientId}/cards": {
        get: {
          tags: ["Cards"],
          summary: "Lister les cartes de fidélité d'un client",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "clientId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: { "200": { description: "Cartes du client" } },
        },
        post: {
          tags: ["Cards"],
          summary: "Émettre une carte de fidélité pour un client (retourne le jeton une fois)",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "clientId", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["programId"],
                  properties: {
                    programId: { type: "string", format: "uuid" },
                  },
                },
              },
            },
          },
          responses: { "201": { description: "Carte émise" } },
        },
      },
      "/api/v1/salons/{salonId}/clients/{clientId}/cards/{cardId}/rotate-token": {
        post: {
          tags: ["Cards"],
          summary: "Renouveler le jeton de la carte (gérant uniquement)",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "clientId", in: "path", required: true, schema: { type: "string" } },
            { name: "cardId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: { "200": { description: "Jeton renouvelé" } },
        },
      },
      "/api/v1/salons/{salonId}/clients/{clientId}/cards/{cardId}/revoke": {
        post: {
          tags: ["Cards"],
          summary: "Révoquer une carte de fidélité (gérant uniquement)",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "clientId", in: "path", required: true, schema: { type: "string" } },
            { name: "cardId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: { "200": { description: "Carte révoquée" } },
        },
      },
      "/api/v1/salons/{salonId}/clients/{clientId}/cards/lookup": {
        post: {
          tags: ["Cards"],
          summary: "Résoudre un jeton de carte scanné par le personnel",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "clientId", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["token"],
                  properties: {
                    token: { type: "string" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Carte résolue" } },
        },
      },
      // ---- Carte publique (lien jeton, sans mot de passe) ----
      "/api/v1/cards/{publicToken}": {
        get: {
          tags: ["Cards"],
          summary: "Consulter une carte publique par jeton (sans authentification)",
          parameters: [{ name: "publicToken", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Carte publique" } },
        },
        patch: {
          tags: ["Cards"],
          summary: "Mettre à jour les consentements depuis le lien carte",
          parameters: [{ name: "publicToken", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    serviceOptIn: { type: "boolean" },
                    marketingOptIn: { type: "boolean" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Consentements mis à jour" } },
        },
      },
      "/api/v1/cards/{publicToken}/qr": {
        get: {
          tags: ["Cards"],
          summary: "QR code PNG de la carte publique",
          parameters: [{ name: "publicToken", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            "200": {
              description: "Image PNG du QR code",
              content: { "image/png": { schema: { type: "string", format: "binary" } } },
            },
          },
        },
      },
      // ---- Visites ----
      "/api/v1/salons/{salonId}/visits": {
        get: {
          tags: ["Visits"],
          summary: "Lister les visites du salon",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "clientId", in: "query", schema: { type: "string" } },
            { name: "status", in: "query", schema: { type: "string", enum: ["VALIDATED", "CANCELLED"] } },
            { name: "page", in: "query", schema: { type: "integer" } },
            { name: "limit", in: "query", schema: { type: "integer" } },
          ],
          responses: { "200": { description: "Visites du salon" } },
        },
        post: {
          tags: ["Visits"],
          summary: "Valider une visite (idempotente, anti-doublon, crédits fidélité)",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["clientId", "idempotencyKey"],
                  properties: {
                    clientId: { type: "string", format: "uuid" },
                    programId: { type: "string", format: "uuid" },
                    cardId: { type: "string", format: "uuid" },
                    passId: { type: "string", format: "uuid" },
                    serviceId: { type: "string", format: "uuid" },
                    visitedAt: { type: "string", format: "date-time" },
                    amountXaf: { type: "integer" },
                    isPaid: { type: "boolean", default: true },
                    idempotencyKey: { type: "string" },
                    source: { type: "string", enum: ["MANUAL", "QR_SCAN"] },
                  },
                },
              },
            },
          },
          responses: { "201": { description: "Visite validée" }, "200": { description: "Visite déjà existante (idempotence)" } },
        },
      },
      "/api/v1/salons/{salonId}/visits/{visitId}/cancel": {
        post: {
          tags: ["Visits"],
          summary: "Annuler une visite tracée (gérant ou employé)",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "visitId", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["reason"],
                  properties: {
                    reason: { type: "string" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Visite annulée" } },
        },
      },
      // ---- Forfaits prépayés (cartes d'abonnement) ----
      "/api/v1/salons/{salonId}/pass-plans": {
        get: {
          tags: ["Passes"],
          summary: "Lister les forfaits prépayés du salon",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "includeInactive", in: "query", schema: { type: "string", enum: ["true", "false"] } },
          ],
          responses: { "200": { description: "Catalogue des forfaits" } },
        },
        post: {
          tags: ["Passes"],
          summary: "Créer un forfait prépayé (gérant uniquement)",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["name", "sessionCount", "validityDays"],
                  properties: {
                    name: { type: "string" },
                    description: { type: "string" },
                    sessionLabel: { type: "string", default: "séance" },
                    sessionCount: { type: "integer", minimum: 1, maximum: 100 },
                    validityDays: { type: "integer", minimum: 1, maximum: 730 },
                    priceXaf: { type: "integer", minimum: 0 },
                    serviceId: { type: "string", format: "uuid" },
                    isActive: { type: "boolean", default: true },
                  },
                },
              },
            },
          },
          responses: { "201": { description: "Forfait créé" } },
        },
      },
      "/api/v1/salons/{salonId}/pass-plans/{planId}": {
        patch: {
          tags: ["Passes"],
          summary: "Modifier un forfait prépayé (gérant uniquement)",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "planId", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    name: { type: "string" },
                    description: { type: "string", nullable: true },
                    sessionLabel: { type: "string" },
                    sessionCount: { type: "integer" },
                    validityDays: { type: "integer" },
                    priceXaf: { type: "integer" },
                    serviceId: { type: "string", format: "uuid", nullable: true },
                    isActive: { type: "boolean" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Forfait modifié" } },
        },
      },
      "/api/v1/salons/{salonId}/passes": {
        get: {
          tags: ["Passes"],
          summary: "Lister les forfaits détenus par les clientes du salon",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "status", in: "query", schema: { type: "string", enum: ["ACTIVE", "EXHAUSTED", "EXPIRED", "CANCELLED"] } },
            { name: "clientId", in: "query", schema: { type: "string", format: "uuid" } },
            { name: "page", in: "query", schema: { type: "integer" } },
            { name: "limit", in: "query", schema: { type: "integer" } },
          ],
          responses: { "200": { description: "Forfaits du salon" } },
        },
      },
      "/api/v1/salons/{salonId}/passes/a-relancer": {
        get: {
          tags: ["Passes"],
          summary: "Forfaits actifs à relancer (solde faible ou expiration proche)",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "days", in: "query", schema: { type: "integer", minimum: 1, maximum: 60 } },
            { name: "lowThreshold", in: "query", schema: { type: "integer", minimum: 1, maximum: 10 } },
          ],
          responses: { "200": { description: "Forfaits à relancer" } },
        },
      },
      "/api/v1/salons/{salonId}/clients/{clientId}/passes": {
        get: {
          tags: ["Passes"],
          summary: "Lister les forfaits d'une cliente",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "clientId", in: "path", required: true, schema: { type: "string" } },
            { name: "status", in: "query", schema: { type: "string", enum: ["ACTIVE", "EXHAUSTED", "EXPIRED", "CANCELLED"] } },
          ],
          responses: { "200": { description: "Forfaits de la cliente" } },
        },
        post: {
          tags: ["Passes"],
          summary: "Vendre / attribuer un forfait à une cliente (gérant ou employé)",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "clientId", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["planId"],
                  properties: {
                    planId: { type: "string", format: "uuid" },
                    purchasedAt: { type: "string", format: "date-time" },
                    expiresAt: { type: "string", format: "date-time" },
                    priceXaf: { type: "integer", minimum: 0 },
                    notes: { type: "string" },
                  },
                },
              },
            },
          },
          responses: { "201": { description: "Forfait attribué (mouvement PURCHASE)" } },
        },
      },
      "/api/v1/salons/{salonId}/clients/{clientId}/passes/{passId}": {
        get: {
          tags: ["Passes"],
          summary: "Détail d'un forfait et de ses mouvements",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "clientId", in: "path", required: true, schema: { type: "string" } },
            { name: "passId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: { "200": { description: "Forfait et journal des mouvements" } },
        },
      },
      "/api/v1/salons/{salonId}/clients/{clientId}/passes/{passId}/consume": {
        post: {
          tags: ["Passes"],
          summary: "Décompter une ou plusieurs séances d'un forfait",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "clientId", in: "path", required: true, schema: { type: "string" } },
            { name: "passId", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    sessions: { type: "integer", minimum: 1, maximum: 50, default: 1 },
                    reason: { type: "string" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Séance(s) décomptée(s)" } },
        },
      },
      "/api/v1/salons/{salonId}/clients/{clientId}/passes/{passId}/gift": {
        post: {
          tags: ["Passes"],
          summary: "Offrir une ou plusieurs séances (gérant uniquement, motif obligatoire)",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "clientId", in: "path", required: true, schema: { type: "string" } },
            { name: "passId", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["reason"],
                  properties: {
                    sessions: { type: "integer", minimum: 1, maximum: 50, default: 1 },
                    reason: { type: "string", minLength: 3, maxLength: 300 },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Séance(s) offerte(s)" } },
        },
      },
      "/api/v1/salons/{salonId}/clients/{clientId}/passes/{passId}/extend": {
        post: {
          tags: ["Passes"],
          summary: "Prolonger la date de fin d'un forfait (gérant uniquement)",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "clientId", in: "path", required: true, schema: { type: "string" } },
            { name: "passId", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    additionalDays: { type: "integer", minimum: 1, maximum: 730 },
                    expiresAt: { type: "string", format: "date-time" },
                    reason: { type: "string" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Forfait prolongé" } },
        },
      },
      "/api/v1/salons/{salonId}/clients/{clientId}/passes/{passId}/cancel": {
        post: {
          tags: ["Passes"],
          summary: "Annuler un forfait (gérant uniquement, motif obligatoire)",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "clientId", in: "path", required: true, schema: { type: "string" } },
            { name: "passId", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["reason"],
                  properties: { reason: { type: "string", minLength: 3, maxLength: 300 } },
                },
              },
            },
          },
          responses: { "200": { description: "Forfait annulé" } },
        },
      },
      // ---- Parrainage ----
      "/api/v1/salons/{salonId}/referrals": {
        get: {
          tags: ["Referrals"],
          summary: "Lister les parrainages du salon",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "status", in: "query", schema: { type: "string", enum: ["PENDING", "QUALIFIED", "REJECTED"] } },
            { name: "page", in: "query", schema: { type: "integer" } },
            { name: "limit", in: "query", schema: { type: "integer" } },
          ],
          responses: { "200": { description: "Parrainages du salon" } },
        },
      },
      "/api/v1/salons/{salonId}/referrals/tiers": {
        get: {
          tags: ["Referrals"],
          summary: "Lister les paliers de parrainage actifs",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Paliers de parrainage" } },
        },
        post: {
          tags: ["Referrals"],
          summary: "Créer un palier de parrainage (gérant uniquement)",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["validatedReferralsRequired", "benefitType", "benefitValue", "rewardLabel"],
                  properties: {
                    validatedReferralsRequired: { type: "integer" },
                    benefitType: { type: "string", enum: ["PERCENT", "AMOUNT", "FREE_SERVICE"] },
                    benefitValue: { type: "integer" },
                    serviceScope: { type: "string" },
                    serviceIdsJson: { type: "array", items: { type: "string", format: "uuid" } },
                    maxUsesPerReward: { type: "integer" },
                    validityDays: { type: "integer" },
                    isActive: { type: "boolean" },
                    sortOrder: { type: "integer" },
                  },
                },
              },
            },
          },
          responses: { "201": { description: "Palier créé" } },
        },
      },
      "/api/v1/salons/{salonId}/referrals/tiers/{tierId}": {
        patch: {
          tags: ["Referrals"],
          summary: "Modifier un palier de parrainage (gérant uniquement)",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "tierId", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    validatedReferralsRequired: { type: "integer" },
                    benefitType: { type: "string", enum: ["PERCENT", "AMOUNT", "FREE_SERVICE"] },
                    benefitValue: { type: "integer" },
                    serviceScope: { type: "string" },
                    serviceIdsJson: { type: "array", items: { type: "string", format: "uuid" } },
                    maxUsesPerReward: { type: "integer" },
                    validityDays: { type: "integer" },
                    isActive: { type: "boolean" },
                    sortOrder: { type: "integer" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Palier modifié" } },
        },
      },
      "/api/v1/salons/{salonId}/referrals/clients/{clientId}/progress": {
        get: {
          tags: ["Referrals"],
          summary: "Progression de parrainage d'un client (filleuls validés, prochain palier)",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "clientId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: { "200": { description: "Progression de parrainage" } },
        },
      },
      // ---- Utilisation de récompenses ----
      "/api/v1/salons/{salonId}/redemptions": {
        post: {
          tags: ["Redemptions"],
          summary: "Utiliser une récompense sur une visite (idempotente, pas de cumul)",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["rewardId", "amountBeforeXaf", "idempotencyKey"],
                  properties: {
                    rewardId: { type: "string", format: "uuid" },
                    visitId: { type: "string", format: "uuid" },
                    amountBeforeXaf: { type: "integer" },
                    idempotencyKey: { type: "string" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Remise appliquée" } },
        },
      },
      "/api/v1/salons/{salonId}/redemptions/clients/{clientId}/rewards": {
        get: {
          tags: ["Redemptions"],
          summary: "Lister les récompenses disponibles d'un client",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "clientId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: { "200": { description: "Récompenses disponibles" } },
        },
      },
      // ---- Rendez-vous (Phase 5) ----
      "/api/v1/salons/{salonId}/appointments": {
        get: {
          tags: ["Appointments"],
          summary: "Lister les rendez-vous du salon",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "clientId", in: "query", schema: { type: "string" } },
            { name: "status", in: "query", schema: { type: "string", enum: ["BOOKED", "CONFIRMED", "CANCELLED", "DONE", "NO_SHOW"] } },
            { name: "page", in: "query", schema: { type: "integer" } },
            { name: "limit", in: "query", schema: { type: "integer" } },
          ],
          responses: { "200": { description: "Rendez-vous du salon" } },
        },
        post: {
          tags: ["Appointments"],
          summary: "Créer un rendez-vous",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["clientId", "startsAt"],
                  properties: {
                    clientId: { type: "string", format: "uuid" },
                    serviceId: { type: "string", format: "uuid" },
                    startsAt: { type: "string", format: "date-time" },
                    endsAt: { type: "string", format: "date-time" },
                    notes: { type: "string" },
                  },
                },
              },
            },
          },
          responses: { "201": { description: "Rendez-vous créé" } },
        },
      },
      "/api/v1/salons/{salonId}/appointments/{appointmentId}/status": {
        patch: {
          tags: ["Appointments"],
          summary: "Modifier le statut d'un rendez-vous",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "appointmentId", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["status"],
                  properties: {
                    status: { type: "string", enum: ["BOOKED", "CONFIRMED", "CANCELLED", "DONE", "NO_SHOW"] },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Statut modifié" } },
        },
      },
      // ---- Campagnes / diffusions (Phase 5) ----
      "/api/v1/salons/{salonId}/campaigns": {
        get: {
          tags: ["Campaigns"],
          summary: "Lister les campagnes du salon",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "status", in: "query", schema: { type: "string", enum: ["DRAFT", "PREVIEW", "RUNNING", "PAUSED", "DONE", "CANCELLED"] } },
            { name: "page", in: "query", schema: { type: "integer" } },
            { name: "limit", in: "query", schema: { type: "integer" } },
          ],
          responses: { "200": { description: "Campagnes du salon" } },
        },
        post: {
          tags: ["Campaigns"],
          summary: "Créer une campagne (diffusion WhatsApp)",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["name", "bodyFr"],
                  properties: {
                    name: { type: "string" },
                    type: { type: "string", enum: ["SERVICE", "MARKETING"] },
                    bodyFr: { type: "string" },
                    scheduledAt: { type: "string", format: "date-time" },
                  },
                },
              },
            },
          },
          responses: { "201": { description: "Campagne créée" } },
        },
      },
      "/api/v1/salons/{salonId}/campaigns/{campaignId}/confirm": {
        post: {
          tags: ["Campaigns"],
          summary: "Confirmer une campagne (passe en PREVIEW)",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "campaignId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: { "200": { description: "Campagne confirmée" } },
        },
      },
      "/api/v1/salons/{salonId}/campaigns/{campaignId}/execute": {
        post: {
          tags: ["Campaigns"],
          summary: "Exécuter une campagne (file d'envoi outbox)",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "campaignId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: { "200": { description: "Campagne exécutée" } },
        },
      },
      // ---- Statistiques super admin (Phase 6) ----
      "/api/v1/admin/stats/global": {
        get: {
          tags: ["AdminStats"],
          summary: "Statistiques globales de la plateforme (super admin)",
          security: [{ bearerAuth: [] }],
          responses: { "200": { description: "Statistiques globales" } },
        },
      },
      "/api/v1/admin/stats/bysalon": {
        get: {
          tags: ["AdminStats"],
          summary: "Statistiques par salon (super admin)",
          security: [{ bearerAuth: [] }],
          responses: { "200": { description: "Statistiques par salon" } },
        },
      },
      // ---- Relances configurables (Phase 7) ----
      "/api/v1/salons/{salonId}/relances/config": {
        get: {
          tags: ["Relances"],
          summary: "Configuration des relances d'inactivité",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Configuration relances" } },
        },
        patch: {
          tags: ["Relances"],
          summary: "Modifier la configuration des relances",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    intervalleJours: { type: "integer", minimum: 1, maximum: 365 },
                    actif: { type: "boolean" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Configuration modifiée" } },
        },
      },
      "/api/v1/salons/{salonId}/relances/clients/{clientId}/preferences": {
        get: {
          tags: ["Relances"],
          summary: "Préférences de relance d'un client",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "clientId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: { "200": { description: "Préférences client" } },
        },
        patch: {
          tags: ["Relances"],
          summary: "Modifier les préférences de relance d'un client",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "clientId", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    intervalleJoursOverride: { type: "integer", minimum: 1, maximum: 365 },
                    actif: { type: "boolean" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Préférences modifiées" } },
        },
      },
      "/api/v1/salons/{salonId}/relances/a-relancer": {
        get: {
          tags: ["Relances"],
          summary: "Clients à relancer aujourd'hui",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Liste des clients à relancer" } },
        },
      },
      // ---- Confirmation IA rendez-vous (Phase 7) ----
      "/api/v1/salons/{salonId}/ia-confirmation/config": {
        get: {
          tags: ["IaConfirmation"],
          summary: "Configuration confirmation IA",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Configuration IA" } },
        },
        patch: {
          tags: ["IaConfirmation"],
          summary: "Activer/désactiver la confirmation IA",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: { actif: { type: "boolean" } },
                },
              },
            },
          },
          responses: { "200": { description: "Configuration IA modifiée" } },
        },
      },
      "/api/v1/salons/{salonId}/ia-confirmation/confirmation/envoyer": {
        post: {
          tags: ["IaConfirmation"],
          summary: "Envoyer une confirmation de rendez-vous par IA (WhatsApp)",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["clientId", "telephone"],
                  properties: {
                    clientId: { type: "string", format: "uuid" },
                    appointmentId: { type: "string", format: "uuid" },
                    telephone: { type: "string" },
                    message: { type: "string" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Confirmation envoyée" } },
        },
      },
      "/api/v1/salons/{salonId}/ia-confirmation/confirmation/repondre": {
        post: {
          tags: ["IaConfirmation"],
          summary: "Traiter une réponse client au chatbot IA",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["conversationId", "reponse"],
                  properties: {
                    conversationId: { type: "string", format: "uuid" },
                    reponse: { type: "string" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Réponse traitée" } },
        },
      },
      "/api/v1/salons/{salonId}/ia-confirmation/conversations": {
        get: {
          tags: ["IaConfirmation"],
          summary: "Historique des conversations IA",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "clientId", in: "query", schema: { type: "string" } },
          ],
          responses: { "200": { description: "Conversations IA" } },
        },
      },
      // ---- Abonnements (Phase 8) ----
      "/api/v1/salons/{salonId}/subscription": {
        get: {
          tags: ["Subscriptions"],
          summary: "Détail de l'abonnement du salon",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Abonnement" } },
        },
        post: {
          tags: ["Subscriptions"],
          summary: "Créer un abonnement pour le salon",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["planCode"],
                  properties: {
                    planCode: { type: "string" },
                    status: { type: "string", enum: ["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED", "CANCELLED"] },
                    periodStart: { type: "string", format: "date-time" },
                    periodEnd: { type: "string", format: "date-time" },
                    amountXaf: { type: "integer" },
                    paymentMethodManual: { type: "string" },
                    notes: { type: "string" },
                  },
                },
              },
            },
          },
          responses: { "201": { description: "Abonnement créé" } },
        },
        patch: {
          tags: ["Subscriptions"],
          summary: "Modifier l'abonnement du salon",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "salonId", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    planCode: { type: "string" },
                    status: { type: "string", enum: ["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED", "CANCELLED"] },
                    periodStart: { type: "string", format: "date-time" },
                    periodEnd: { type: "string", format: "date-time" },
                    amountXaf: { type: "integer" },
                    paymentMethodManual: { type: "string" },
                    notes: { type: "string" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Abonnement modifié" } },
        },
      },
      // ---- Statistiques détaillées (Phase 8) ----
      "/api/v1/stats/admin/detailed": {
        get: {
          tags: ["Stats"],
          summary: "Statistiques globales de la plateforme (super admin)",
          security: [{ bearerAuth: [] }],
          responses: { "200": { description: "Statistiques globales" } },
        },
      },
      "/api/v1/stats/admin/bysalon": {
        get: {
          tags: ["Stats"],
          summary: "Statistiques par salon (super admin)",
          security: [{ bearerAuth: [] }],
          responses: { "200": { description: "Statistiques par salon" } },
        },
      },
      "/api/v1/stats/{salonId}": {
        get: {
          tags: ["Stats"],
          summary: "Statistiques détaillées d'un salon",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "salonId", in: "path", required: true, schema: { type: "string" } },
            { name: "dateDebut", in: "query", schema: { type: "string", format: "date-time" } },
            { name: "dateFin", in: "query", schema: { type: "string", format: "date-time" } },
          ],
          responses: { "200": { description: "Statistiques détaillées" } },
        },
      },
    },
  };
}
