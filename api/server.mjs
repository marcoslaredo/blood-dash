import http from "node:http";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

const PORT = Number(process.env.PORT || 8080);
const DATABASE_ID = process.env.FIRESTORE_DATABASE_ID || "blood-dash-db";
const PROJECT_ID = process.env.GOOGLE_CLOUD_PROJECT || "galvanized-facility-g4flp";
const MAX_SCORES = 500;

const app = initializeApp({ projectId: PROJECT_ID });
const auth = getAuth(app);
const db = getFirestore(app, DATABASE_ID);

function scoresColFor(difficulty) {
  return db.collection("leaderboards").doc(String(difficulty)).collection("scores");
}

function setCors(req, res) {
  const origin = req.headers.origin || "";
  const allowed =
    origin === "https://marcoslaredo.github.io" ||
    origin.startsWith("http://localhost:") ||
    origin === "http://localhost" ||
    origin.startsWith("http://127.0.0.1:") ||
    origin.endsWith(".run.app") ||
    origin.endsWith(".cloud.run");
  if (allowed) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Max-Age", "3600");
}

function sendJson(req, res, status, payload) {
  setCors(req, res);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req, maxBytes = 4096) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch (_) {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function sortEntries(entries) {
  return entries.sort(
    (a, b) =>
      (b.score - a.score) ||
      ((b.stage || 1) - (a.stage || 1)) ||
      ((a.ts || 0) - (b.ts || 0))
  );
}

function docToEntry(docSnap, defaultDiff = 1) {
  const d = docSnap.data() || {};
  const ts = d.createdAt && typeof d.createdAt.toMillis === "function" ? d.createdAt.toMillis() : 0;
  return {
    id: docSnap.id,
    ref: docSnap.ref,
    name: String(d.name || "Player"),
    score: Number(d.score) || 0,
    stage: Number(d.stage) || 1,
    difficulty: Number.isInteger(d.difficulty) ? d.difficulty : defaultDiff,
    ts
  };
}

async function handleGetScores(req, res, url) {
  const rawDiff = url.searchParams.get("difficulty");
  if (rawDiff !== null) {
    const diff = Math.floor(Number(rawDiff));
    if (!Number.isInteger(diff) || diff < 0 || diff > 3) {
      sendJson(req, res, 400, { error: "Invalid difficulty (expected 0..3)" });
      return;
    }
    const snap = await scoresColFor(diff).orderBy("score", "desc").limit(MAX_SCORES).get();
    const entries = sortEntries(snap.docs.map((d) => docToEntry(d, diff))).map(({ ref, ...rest }) => rest);
    sendJson(req, res, 200, { difficulty: diff, scores: entries });
    return;
  }

  const boards = {};
  await Promise.all([0, 1, 2, 3].map(async (diff) => {
    const snap = await scoresColFor(diff).orderBy("score", "desc").limit(MAX_SCORES).get();
    boards[diff] = sortEntries(snap.docs.map((d) => docToEntry(d, diff))).map(({ ref, ...rest }) => rest);
  }));
  sendJson(req, res, 200, { boards });
}

const lastWriteByUid = new Map();

async function handlePostScore(req, res) {
  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) {
    sendJson(req, res, 401, { error: "Missing Firebase ID token" });
    return;
  }
  const idToken = authHeader.slice(7).trim();
  let decoded;
  try {
    decoded = await auth.verifyIdToken(idToken);
  } catch (_) {
    sendJson(req, res, 401, { error: "Invalid or expired Firebase ID token" });
    return;
  }

  const now = Date.now();
  const prev = lastWriteByUid.get(decoded.uid) || 0;
  if (now - prev < 3000) {
    sendJson(req, res, 429, { error: "Please wait a moment before submitting another score" });
    return;
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    sendJson(req, res, 400, { error: err.message });
    return;
  }

  const name = String(body.name || "").replace(/[\x00-\x1F\x7F]+/g, " ").trim().slice(0, 16);
  const score = Math.floor(Number(body.score));
  const stage = Math.floor(Number(body.stage));
  const difficulty = Math.floor(Number(body.difficulty));

  if (
    !name ||
    !Number.isFinite(score) || score < 1 || score > 5000000 ||
    !Number.isFinite(stage) || stage < 1 || stage > 500 ||
    !Number.isFinite(difficulty) || difficulty < 0 || difficulty > 3
  ) {
    sendJson(req, res, 400, { error: "Invalid score payload" });
    return;
  }
  lastWriteByUid.set(decoded.uid, now);

  const col = scoresColFor(difficulty);

  // Check this difficulty's Top 500 cutoff before writing
  const beforeSnap = await col.orderBy("score", "desc").get();
  const existing = sortEntries(beforeSnap.docs.map((d) => docToEntry(d, difficulty)));
  if (existing.length >= MAX_SCORES && score <= existing[MAX_SCORES - 1].score) {
    sendJson(req, res, 200, {
      saved: false,
      belowCutoff: true,
      difficulty,
      cutoff: existing[MAX_SCORES - 1].score
    });
    return;
  }

  // Public leaderboard doc holds strictly non-PII arcade fields (no uid exposed publicly)
  const docRef = await col.add({
    name,
    score,
    stage,
    difficulty,
    createdAt: FieldValue.serverTimestamp()
  });

  // Physically delete every entry ranked 501st and beyond for this difficulty
  const afterSnap = await col.orderBy("score", "desc").get();
  const sorted = sortEntries(afterSnap.docs.map((d) => docToEntry(d, difficulty)));
  const toDelete = sorted.slice(MAX_SCORES);
  if (toDelete.length > 0) {
    for (let i = 0; i < toDelete.length; i += 400) {
      const batch = db.batch();
      for (const item of toDelete.slice(i, i + 400)) {
        batch.delete(item.ref);
      }
      await batch.commit();
    }
  }

  const kept = sorted.slice(0, MAX_SCORES);
  const idx = kept.findIndex((e) => e.id === docRef.id);
  if (idx < 0) {
    sendJson(req, res, 200, {
      saved: false,
      belowCutoff: true,
      difficulty,
      cutoff: kept.length >= MAX_SCORES ? kept[MAX_SCORES - 1].score : 0
    });
    return;
  }

  sendJson(req, res, 201, {
    saved: true,
    id: docRef.id,
    difficulty,
    rank: idx + 1,
    pruned: toDelete.length
  });
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function dailyScoresColFor(dateKey) {
  return db.collection("daily_leaderboards").doc(dateKey).collection("scores");
}
function todayUtcKey() {
  return new Date().toISOString().slice(0, 10);
}

async function handleGetDailyScores(req, res, url) {
  const dateKey = url.searchParams.get("date") || todayUtcKey();
  if (!DATE_RE.test(dateKey)) {
    sendJson(req, res, 400, { error: "Invalid date (expected YYYY-MM-DD)" });
    return;
  }
  const snap = await dailyScoresColFor(dateKey).orderBy("score", "desc").limit(MAX_SCORES).get();
  const scores = sortEntries(snap.docs.map((d) => docToEntry(d, 1))).map(({ ref, ...rest }) => rest);
  sendJson(req, res, 200, { date: dateKey, scores });
}

async function handlePostDailyScore(req, res) {
  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) {
    sendJson(req, res, 401, { error: "Missing Firebase ID token" });
    return;
  }
  let decoded;
  try {
    decoded = await auth.verifyIdToken(authHeader.slice(7).trim());
  } catch (_) {
    sendJson(req, res, 401, { error: "Invalid or expired Firebase ID token" });
    return;
  }
  const now = Date.now();
  if (now - (lastWriteByUid.get(decoded.uid) || 0) < 3000) {
    sendJson(req, res, 429, { error: "Please wait a moment before submitting another score" });
    return;
  }
  let body;
  try { body = await readJsonBody(req); } catch (err) {
    sendJson(req, res, 400, { error: err.message });
    return;
  }
  const dateKey = String(body.date || todayUtcKey()).trim();
  const name = String(body.name || "").replace(/[\x00-\x1F\x7F]+/g, " ").trim().slice(0, 16);
  const score = Math.floor(Number(body.score));
  const stage = Math.floor(Number(body.stage));
  if (
    !DATE_RE.test(dateKey) || !name ||
    !Number.isFinite(score) || score < 1 || score > 5000000 ||
    !Number.isFinite(stage) || stage < 1 || stage > 500
  ) {
    sendJson(req, res, 400, { error: "Invalid daily score payload" });
    return;
  }
  lastWriteByUid.set(decoded.uid, now);
  const col = dailyScoresColFor(dateKey);
  const beforeSnap = await col.orderBy("score", "desc").get();
  const existing = sortEntries(beforeSnap.docs.map((d) => docToEntry(d, 1)));
  if (existing.length >= MAX_SCORES && score <= existing[MAX_SCORES - 1].score) {
    sendJson(req, res, 200, { saved: false, belowCutoff: true, date: dateKey, cutoff: existing[MAX_SCORES - 1].score });
    return;
  }
  const docRef = await col.add({ name, score, stage, date: dateKey, createdAt: FieldValue.serverTimestamp() });
  const afterSnap = await col.orderBy("score", "desc").get();
  const sorted = sortEntries(afterSnap.docs.map((d) => docToEntry(d, 1)));
  const toDelete = sorted.slice(MAX_SCORES);
  for (let i = 0; i < toDelete.length; i += 400) {
    const batch = db.batch();
    for (const item of toDelete.slice(i, i + 400)) batch.delete(item.ref);
    await batch.commit();
  }
  const kept = sorted.slice(0, MAX_SCORES);
  const idx = kept.findIndex((e) => e.id === docRef.id);
  if (idx < 0) {
    sendJson(req, res, 200, { saved: false, belowCutoff: true, date: dateKey, cutoff: kept.length >= MAX_SCORES ? kept[MAX_SCORES - 1].score : 0 });
    return;
  }
  sendJson(req, res, 201, { saved: true, id: docRef.id, date: dateKey, rank: idx + 1, pruned: toDelete.length });
}

const FIREBASE_WEB_CONFIG = process.env.FB_API_KEY && process.env.FB_APP_ID
  ? {
      apiKey: process.env.FB_API_KEY,
      authDomain: process.env.FB_AUTH_DOMAIN || `${PROJECT_ID}.firebaseapp.com`,
      projectId: PROJECT_ID,
      appId: process.env.FB_APP_ID,
      firestoreDatabaseId: DATABASE_ID
    }
  : null;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  if (req.method === "OPTIONS") {
    setCors(req, res);
    res.writeHead(204);
    res.end();
    return;
  }
  try {
    if (url.pathname === "/healthz" || url.pathname === "/") {
      sendJson(req, res, 200, { ok: true, service: "blood-dash-api", maxScoresPerDifficulty: MAX_SCORES });
      return;
    }
    if (url.pathname === "/api/config" && req.method === "GET") {
      if (!FIREBASE_WEB_CONFIG) {
        sendJson(req, res, 503, { error: "Config unavailable" });
        return;
      }
      sendJson(req, res, 200, FIREBASE_WEB_CONFIG);
      return;
    }
    if (url.pathname === "/api/scores" && req.method === "GET") {
      await handleGetScores(req, res, url);
      return;
    }
    if (url.pathname === "/api/scores" && req.method === "POST") {
      await handlePostScore(req, res);
      return;
    }
    if (url.pathname === "/api/daily-scores" && req.method === "GET") {
      await handleGetDailyScores(req, res, url);
      return;
    }
    if (url.pathname === "/api/daily-scores" && req.method === "POST") {
      await handlePostDailyScore(req, res);
      return;
    }
    sendJson(req, res, 404, { error: "Not found" });
  } catch (err) {
    console.error("API error:", err);
    sendJson(req, res, 500, { error: "Internal server error" });
  }
});

async function migrateLegacyScoresOnce() {
  try {
    const legacySnap = await db.collection("scores").get();
    if (legacySnap.empty) return;
    let migrated = 0;
    const touchedDiffs = new Set();
    for (const docSnap of legacySnap.docs) {
      const d = docSnap.data() || {};
      const name = String(d.name || "").replace(/[\x00-\x1F\x7F]+/g, " ").trim().slice(0, 16);
      const score = Math.floor(Number(d.score));
      const stage = Math.floor(Number(d.stage) || 1);
      const diff = Number.isInteger(d.difficulty) && d.difficulty >= 0 && d.difficulty <= 3 ? d.difficulty : 1;
      if (!name || !Number.isFinite(score) || score < 1) continue;
      const targetRef = scoresColFor(diff).doc(`legacy_${docSnap.id}`);
      const exists = await targetRef.get();
      if (!exists.exists) {
        await targetRef.set({
          name,
          score,
          stage: Math.max(1, Math.min(500, stage)),
          difficulty: diff,
          createdAt: d.createdAt || FieldValue.serverTimestamp()
        });
        migrated += 1;
        touchedDiffs.add(diff);
      }
    }
    if (migrated > 0) {
      console.log(`Migrated ${migrated} legacy /scores entries into /leaderboards/{0..3}/scores`);
    }
  } catch (err) {
    console.error("Legacy score migration skipped:", err && err.message ? err.message : err);
  }
}

server.listen(PORT, "0.0.0.0", () => {
  console.log(`blood-dash-api listening on :${PORT} (db=${DATABASE_ID}, per-diff max=${MAX_SCORES})`);
  migrateLegacyScoresOnce();
});
