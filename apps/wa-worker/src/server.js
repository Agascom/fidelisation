"use strict";

require("dotenv").config();
const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { Pool } = require("pg");
const {
  generatePairingCode,
  useMultiFileAuthState,
  makeWASocket,
} = require("@whiskeysockets/baileys");

const PORT = process.env.PORT || 4000;
const DATABASE_URL = process.env.DATABASE_URL;
const INTERNAL_HMAC_SECRET = process.env.INTERNAL_HMAC_SECRET;

if (!DATABASE_URL) {
  throw new Error("DATABASE_URL est requise pour le wa-worker.");
}
if (!INTERNAL_HMAC_SECRET || INTERNAL_HMAC_SECRET.length < 32) {
  throw new Error("INTERNAL_HMAC_SECRET doit contenir au moins 32 caractères.");
}

const SESSIONS_DIR = path.join(os.tmpdir(), "fideli-wa-sessions");
fs.mkdirSync(SESSIONS_DIR, { recursive: true });

const pool = new Pool({
  connectionString: DATABASE_URL,
  max: 5,
  connectionTimeoutMillis: 20000,
  ssl: DATABASE_URL.includes("sslmode=require") ? { rejectUnauthorized: false } : false,
});

function hmacSha256(secret, payload) {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

function safeEqual(a, b) {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function verifySignature(secret, timestamp, rawBody, signature) {
  if (!timestamp || !signature) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return false;
  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - ts) > 300) return false;
  const expected = hmacSha256(secret, `${timestamp}.${rawBody}`);
  return safeEqual(expected, signature);
}

/** État en mémoire des sessions actives (une par salon) */
const sessions = new Map(); // salonId -> { sock, status, pairingCode, pairingCodeAt, tempDir }

function sessionDir(salonId) {
  return path.join(SESSIONS_DIR, String(salonId).replace(/[^a-zA-Z0-9_-]/g, "_"));
}

async function saveStatus(salonId, status, lastQr = null, pairingCode = null) {
  try {
    await pool.query(
      `INSERT INTO wa_sessions (salon_id, provider, status, last_qr, last_qr_at, updated_at)
       VALUES ($1, 'BAILEYS', $2, $3, $4, now())
       ON CONFLICT (salon_id) DO UPDATE
         SET provider = EXCLUDED.provider,
             status = EXCLUDED.status,
             last_qr = EXCLUDED.last_qr,
             last_qr_at = EXCLUDED.last_qr_at,
             updated_at = now()`,
      [salonId, status, lastQr, pairingCode ? new Date() : null]
    );
  } catch (err) {
    console.error(`[wa-worker] Erreur sauvegarde statut salon ${salonId}:`, err.message);
  }
}

async function connectSalon(salonId) {
  if (sessions.has(salonId)) return sessions.get(salonId);

  const dir = sessionDir(salonId);
  fs.mkdirSync(dir, { recursive: true });

  const { state, saveCreds } = await useMultiFileAuthState(dir);

  const sock = makeWASocket({
    auth: state,
    printQRInTerminal: false,
  });

  let pairingCodeValue = null;
  let pairingCodeExpiration = null;

  sock.ev.on("connection.update", (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) {
      // QR non utilisé en mode pairing code, mais on stocke au cas où
      sessions.get(salonId).qrCode = qr;
      sessions.get(salonId).status = "QR_PENDING";
      saveStatus(salonId, "QR_PENDING", qr).catch(() => {});
    }
    if (connection === "open") {
      sessions.get(salonId).status = "CONNECTED";
      sessions.get(salonId).pairingCode = null;
      saveStatus(salonId, "CONNECTED").catch(() => {});
      console.log(`[wa-worker] Salon ${salonId} connecté à WhatsApp`);
    }
    if (connection === "close") {
      sessions.get(salonId).status = "DISCONNECTED";
      saveStatus(salonId, "DISCONNECTED").catch(() => {});
      // Reconnexion progressive après 5 secondes
      setTimeout(() => {
        if (sessions.has(salonId)) {
          connectSalon(salonId).catch(() => {});
        }
      }, 5000);
    }
  });

  sock.ev.on("creds.update", async () => {
    try {
      await saveCreds();
    } catch {
      // ignorer
    }
  });

  // Générer le code d'appairage (8 chiffres) une fois le socket initialisé
  // On attend un court délai pour que Baileys initialise la connexion
  await new Promise((resolve) => setTimeout(resolve, 2000));
  try {
    const pairing = await generatePairingCode(sock);
    pairingCodeValue = pairing.code;
    pairingCodeExpiration = pairing.expiration;
  } catch (err) {
    console.error(`[wa-worker] Échec génération pairing code salon ${salonId}:`, err.message);
  }

  const entry = {
    salonId,
    sock,
    status: pairingCodeValue ? "PAIRING_PENDING" : "CONNECTING",
    pairingCode: pairingCodeValue,
    pairingCodeExpiration,
    qrCode: null,
    tempDir: dir,
    disconnect: async () => {
      try {
        await sock.logout?.();
      } catch {}
      try {
        sock.destroy?.();
      } catch {}
      sessions.delete(salonId);
      await saveStatus(salonId, "DISCONNECTED");
    },
  };
  sessions.set(salonId, entry);
  return entry;
}

async function disconnectSalon(salonId) {
  const entry = sessions.get(salonId);
  if (entry) {
    await entry.disconnect();
  }
}

function getSession(salonId) {
  return sessions.get(salonId);
}

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

app.use(
  cors({
    origin: true,
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Internal-Timestamp", "X-Internal-Signature"],
  })
);

app.use(express.json({ limit: "256kb" }));

// Capturer le rawBody pour la vérification HMAC
app.use((req, res, next) => {
  let data = "";
  req.on("data", (chunk) => { data += chunk; });
  req.on("end", () => { req.rawBody = data; next(); });
});

// Middleware HMAC sur toutes les routes /internal/worker/*
app.use("/internal/worker", (req, res, next) => {
  const timestamp = req.get("x-internal-timestamp");
  const signature = req.get("x-internal-signature");
  if (!verifySignature(INTERNAL_HMAC_SECRET, timestamp, req.rawBody || "", signature)) {
    return res.status(401).json({
      error: { code: "INVALID_HMAC_SIGNATURE", message: "Signature HMAC invalide ou expirée." },
    });
  }
  next();
});

// État de session d'un salon
app.get("/internal/worker/sessions/:salonId/status", async (req, res) => {
  const entry = getSession(req.params.salonId);
  const status = entry ? entry.status : "DISCONNECTED";
  res.json({
    salonId: req.params.salonId,
    status,
    pairingCode: entry ? entry.pairingCode : null,
    pairingCodeExpiration: entry ? entry.pairingCodeExpiration : null,
  });
});

// Code d'appairage (8 chiffres) à saisir sur le téléphone du salon
app.get("/internal/worker/sessions/:salonId/pairing-code", async (req, res) => {
  const entry = getSession(req.params.salonId);
  if (!entry || !entry.pairingCode) {
    // Générer une nouvelle session si nécessaire
    try {
      await connectSalon(req.params.salonId);
      const e2 = getSession(req.params.salonId);
      return res.json({
        salonId: req.params.salonId,
        pairingCode: e2 ? e2.pairingCode : null,
        pairingCodeExpiration: e2 ? e2.pairingCodeExpiration : null,
        instruction: "Saisissez ce code à 8 chiffres dans WhatsApp > Appareils liés > Lier un appareil",
      });
    } catch (err) {
      return res.status(500).json({
        error: { code: "PAIRING_CODE_FAILED", message: err instanceof Error ? err.message : "Impossible de générer le code d'appairage." },
      });
    }
  }
  res.json({
    salonId: req.params.salonId,
    pairingCode: entry.pairingCode,
    pairingCodeExpiration: entry.pairingCodeExpiration,
    instruction: "Saisissez ce code à 8 chiffres dans WhatsApp > Appareils liés > Lier un appareil",
  });
});

// Connecter une session (génère le pairing code si nécessaire)
app.post("/internal/worker/sessions/:salonId/connect", async (req, res) => {
  try {
    const entry = await connectSalon(req.params.salonId);
    res.json({
      salonId: req.params.salonId,
      status: entry.status,
      pairingCode: entry.pairingCode,
      message: entry.pairingCode
        ? "Code d'appairage généré. Saisissez-le sur le téléphone du salon."
        : "Session déjà connectée ou en cours de connexion.",
    });
  } catch (err) {
    res.status(500).json({
      error: { code: "CONNECT_FAILED", message: err instanceof Error ? err.message : "Échec de la connexion WhatsApp." },
    });
  }
});

// Déconnecter une session
app.post("/internal/worker/sessions/:salonId/disconnect", async (req, res) => {
  try {
    await disconnectSalon(req.params.salonId);
    res.json({ salonId: req.params.salonId, status: "DISCONNECTED" });
  } catch (err) {
    res.status(500).json({
      error: { code: "DISCONNECT_FAILED", message: err instanceof Error ? err.message : "Échec de la déconnexion." },
    });
  }
});

// Envoi de message WhatsApp immédiat
app.post("/internal/worker/messages/send", async (req, res) => {
  const { salonId, toPhoneE164, text } = req.body || {};
  if (!salonId || !toPhoneE164 || !text) {
    return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "salonId, toPhoneE164 et text sont requis." } });
  }
  const entry = getSession(salonId);
  if (!entry || entry.status !== "CONNECTED" || !entry.sock) {
    return res.status(409).json({
      error: { code: "WHATSAPP_NOT_CONNECTED", message: "La session WhatsApp de ce salon n'est pas connectée. Connectez-la d'abord avec le code d'appairage." },
    });
  }
  try {
    const jid = `${toPhoneE164.replace("+", "")}@s.whatsapp.net`;
    await entry.sock.sendMessage(jid, { text });
    res.json({ sent: true, to: toPhoneE164, messageId: Date.now().toString() });
  } catch (err) {
    res.status(500).json({
      error: { code: "MESSAGE_SEND_FAILED", message: err instanceof Error ? err.message : "Échec d'envoi WhatsApp." },
    });
  }
});

// Traitement de l'outbox (marque les messages comme prêts à être envoyés par Baileys)
app.post("/internal/worker/outbox/process", async (req, res) => {
  try {
    const now = new Date();
    const { rows } = await pool.query(
      `SELECT id, salon_id, to_phone_e164, body_text, attempt_count
       FROM outbox_messages
       WHERE status = 'PENDING' AND next_attempt_at <= $1
       ORDER BY created_at
       LIMIT 50`,
      [now]
    );

    let processed = 0;
    for (const row of rows) {
      const entry = getSession(row.salon_id);
      if (!entry || entry.status !== "CONNECTED" || !entry.sock) {
        // Session pas prête, on laisse le message en PENDING pour le prochain tour
        continue;
      }
      try {
        const jid = `${row.to_phone_e164.replace("+", "")}@s.whatsapp.net`;
        await entry.sock.sendMessage(jid, { text: row.body_text });
        await pool.query(
          `UPDATE outbox_messages SET status = 'SENT', sent_at = now(), updated_at = now() WHERE id = $1`,
          [row.id]
        );
        processed += 1;
      } catch (err) {
        const attemptCount = (row.attempt_count || 0) + 1;
        let newStatus = "PENDING";
        let nextAttempt = new Date(Date.now() + Math.min(attemptCount * 60 * 1000, 30 * 60 * 1000));
        if (attemptCount >= 5) {
          newStatus = "FAILED";
          nextAttempt = null;
        }
        await pool.query(
          `UPDATE outbox_messages SET status = $1, attempt_count = $2, last_error = $3, next_attempt_at = $4, updated_at = now() WHERE id = $5`,
          [newStatus, attemptCount, err instanceof Error ? err.message : String(err), nextAttempt, row.id]
        );
        processed += 1;
      }
    }
    res.json({ processed });
  } catch (err) {
    res.status(500).json({
      error: { code: "OUTBOX_PROCESS_FAILED", message: err instanceof Error ? err.message : "Échec du traitement de l'outbox." },
    });
  }
});

app.get("/health", (_req, res) => res.json({ status: "ok", service: "wa-worker" }));

app.get("/health/db", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", db: "reachable" });
  } catch {
    res.status(503).json({ status: "error", db: "unreachable" });
  }
});

const server = app.listen(PORT, () => {
  console.log(`[wa-worker] démarré sur le port ${PORT}`);
  console.log(`[wa-worker] Flux d'appairage : code à 8 chiffres (WhatsApp > Appareils liés > Lier un appareil)`);
});

process.on("SIGTERM", async () => {
  for (const [, entry] of sessions.entries()) {
    await entry.disconnect().catch(() => {});
  }
  sessions.clear();
  await pool.end();
  server.close();
});

process.on("SIGINT", async () => {
  for (const [, entry] of sessions.entries()) {
    await entry.disconnect().catch(() => {});
  }
  sessions.clear();
  await pool.end();
  server.close();
});

module.exports = { app };
