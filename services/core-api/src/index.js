import express from "express";
import pino from "pino";
import pinoHttp from "pino-http";
import { z } from "zod";
import clientPkg from "prom-client";
import { PrismaClient } from "@prisma/client";

const log = pino({ level: process.env.LOG_LEVEL || "info" });
const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(pinoHttp({ logger: log }));

const prisma = new PrismaClient();

// Metrics
const register = new clientPkg.Registry();
clientPkg.collectDefaultMetrics({ register });

const httpRequests = new clientPkg.Counter({
  name: "http_requests_total",
  help: "Total HTTP requests",
  labelNames: ["route", "method", "status"]
});
register.registerMetric(httpRequests);

app.use((req, res, next) => {
  res.on("finish", () => {
    const route = req.route?.path || req.path || "unknown";
    httpRequests.inc({ route, method: req.method, status: String(res.statusCode) });
  });
  next();
});

app.get("/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ ok: true, service: "core-api" });
  } catch {
    res.status(500).json({ ok: false, service: "core-api", error: "db_unhealthy" });
  }
});

app.get("/metrics", async (_req, res) => {
  res.set("Content-Type", register.contentType);
  res.end(await register.metrics());
});

app.get("/api/core/claims", async (_req, res) => {
  const claims = await prisma.claim.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      snapshots: { orderBy: { createdAt: "desc" }, take: 1 }
    },
    take: 50
  });
  res.json({ claims });
});

const CreateClaim = z.object({
  title: z.string().min(3).max(140),
  body: z.string().min(10).max(4000)
});

app.post("/api/core/claims", async (req, res) => {
  const parsed = CreateClaim.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const claim = await prisma.claim.create({ data: parsed.data });

  await prisma.evaluationSnapshot.create({
    data: {
      claimId: claim.id,
      score: 50,
      state: "insufficient",
      rationale: "Inicial: sem evidências suficientes."
    }
  });

  res.status(201).json({ claimId: claim.id });
});

const AddEvidence = z.object({
  kind: z.string().min(2).max(32),
  source: z.string().min(5).max(2000),
  note: z.string().max(2000).optional(),
  weight: z.number().int().min(1).max(5).optional()
});

function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }

async function recomputeSnapshot(claimId, hint) {
  const evidenceCount = await prisma.evidence.count({ where: { claimId } });
  const conflictCount = await prisma.conflict.count({ where: { claimId } });

  let score = 50 + evidenceCount * 8 - conflictCount * 10;
  score = clamp(score, 0, 100);

  const state =
    score >= 70 ? "supported" :
    score <= 35 ? "contested" :
    "insufficient";

  await prisma.evaluationSnapshot.create({
    data: {
      claimId,
      score,
      state,
      rationale: `${hint} evidências=${evidenceCount}, conflitos=${conflictCount}, score=${score}.`
    }
  });
}

app.post("/api/core/claims/:id/evidences", async (req, res) => {
  const claimId = req.params.id;
  const parsed = AddEvidence.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const claim = await prisma.claim.findUnique({ where: { id: claimId } });
  if (!claim) return res.status(404).json({ error: "claim_not_found" });

  await prisma.evidence.create({ data: { claimId, ...parsed.data, weight: parsed.data.weight ?? 1 } });
  await recomputeSnapshot(claimId, "Evidência registrada.");

  res.status(201).json({ ok: true });
});

app.post("/api/core/claims/:id/conflicts", async (req, res) => {
  const claimId = req.params.id;
  const body = z.object({ description: z.string().min(5).max(2000) }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: body.error.flatten() });

  const claim = await prisma.claim.findUnique({ where: { id: claimId } });
  if (!claim) return res.status(404).json({ error: "claim_not_found" });

  await prisma.conflict.create({ data: { claimId, description: body.data.description } });
  await recomputeSnapshot(claimId, "Conflito registrado.");

  res.status(201).json({ ok: true });
});

app.get("/api/core/claims/:id/timeline", async (req, res) => {
  const claimId = req.params.id;
  const snapshots = await prisma.evaluationSnapshot.findMany({
    where: { claimId },
    orderBy: { createdAt: "asc" }
  });
  res.json({ snapshots });
});

const port = Number(process.env.PORT || 3001);
app.listen(port, () => log.info({ port }, "core-api up"));
