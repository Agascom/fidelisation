"use strict";

require("dotenv").config();
const express = require("express");
const cors = require("cors");
const crypto = require("crypto");

const { Pool } = require("pg");

const PORT = process.env.PORT || 4000;
const DATABASE_URL = process.env.DATABASE_URL;
const INTERNAL_HMAC_SECRET = process.env.INTERNAL_HMAC_SECRET;

if (!DATABASE_URL) {
  throw new Error("DATABASE_URL est requise pour le wa-worker.");
}
if (!INTERNAL_HMAC_SECRET || INTERNAL_HMAC_SECRET.length < 32) {
  throw new Error("INTERNAL_HMAC_SECRET doit contenir au moins 32 caractères.");
}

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

// État de session (stub - Baileys à initialiser avec un vrai numéro WhatsApp)
app.get("/internal/worker/sessions/:salonId/status", async (req, res) => {
  res.json({ salonId: req.params.salonId, status: "DISCONNECTED", note: "Baileys non initialis� sans num�ro WhatsApp r�el" });
});

app.get("/internal/worker/sessions/:salonId/qr", (req, res) => {
  res.json({ salonId: req.params.salonId, qrCode: null });
});

app.post("/internal/worker/sessions/:salonId/connect", (req, res) => {
  res.status(501).json({ error: { code: "NOT_IMPLEMENTED", message: "Connexion Baileys n�cessite un num�ro WhatsApp r�el et un scan QR." } });
});

app.post("/internal/worker/sessions/:salonId/disconnect", (req, res) => {
  res.json({ salonId: req.params.salonId, status: "DISCONNECTED" });
});

// Envoi de message (stub)
app.post("/internal/worker/messages/send", async (req, res) => {
  const { salonId, toPhoneE164, text } = req.body || {};
  if (!salonId || !toPhoneE164 || !text) {
    return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Param�tres manquants." } });
  }
  res.status(501).json({ error: { code: "NOT_IMPLEMENTED", message: "Envoi WhatsApp n�cessite Baileys connect�." } });
});

// Traitement de l'outbox (marque les messages comme en attente de traitement par Baileys)
app.post("/internal/worker/outbox/process", async (req, res) => {
  res.json({ processed: 0, note: "Outbox trait�e par le worker Baileys en production." });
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
  console.log(`[wa-worker] d�marr� sur le port ${PORT}`);
});

process.on("SIGTERM", async () => { await pool.end(); server.close(); });
process.on("SIGINT", async () => { await pool.end(); server.close(); });

module.exports = { app };
