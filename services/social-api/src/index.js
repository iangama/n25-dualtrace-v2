import express from "express";
import pino from "pino";
import pinoHttp from "pino-http";
import { z } from "zod";
import Redis from "ioredis";
import clientPkg from "prom-client";
import { PrismaClient } from "@prisma/client";

const log = pino({ level: process.env.LOG_LEVEL || "info" });
const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(pinoHttp({ logger: log }));

const prisma = new PrismaClient();
const redis = new Redis({ host: "redis", port: 6379, maxRetriesPerRequest: 3 });

// Metrics
const register = new clientPkg.Registry();
clientPkg.collectDefaultMetrics({ register });
const socialEvents = new clientPkg.Counter({
  name: "social_events_total",
  help: "Total social events",
  labelNames: ["type"]
});
register.registerMetric(socialEvents);

app.get("/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    await redis.ping();
    res.json({ ok: true, service: "social-api" });
  } catch {
    res.status(500).json({ ok: false, service: "social-api", error: "deps_unhealthy" });
  }
});

app.get("/metrics", async (_req, res) => {
  res.set("Content-Type", register.contentType);
  res.end(await register.metrics());
});

app.post("/api/social/claims/:id/view", async (req, res) => {
  const claimId = req.params.id;
  await prisma.viewEvent.create({ data: { claimId } });
  await redis.incr(`views:${claimId}`);
  socialEvents.inc({ type: "view" });
  res.json({ ok: true });
});

app.get("/api/social/claims/:id/summary", async (req, res) => {
  const claimId = req.params.id;

  const [viewsDb, viewsRedis, commentsCount, reactionsAgg] = await Promise.all([
    prisma.viewEvent.count({ where: { claimId } }),
    redis.get(`views:${claimId}`),
    prisma.comment.count({ where: { claimId } }),
    prisma.reaction.groupBy({
      by: ["kind"],
      _count: { _all: true },
      where: { comment: { claimId } }
    })
  ]);

  const reactions = Object.fromEntries(reactionsAgg.map(r => [r.kind, r._count._all]));
  const views = Math.max(viewsDb, Number(viewsRedis || "0"));

  const likes = reactions.like || 0;
  const dislikes = reactions.dislike || 0;
  const socialScore = Math.max(0, Math.min(100, 50 + likes * 5 - dislikes * 7));

  res.json({ claimId, views, commentsCount, reactions, socialScore });
});

const CreateComment = z.object({
  author: z.string().min(2).max(64),
  body: z.string().min(2).max(2000)
});

app.post("/api/social/claims/:id/comments", async (req, res) => {
  const claimId = req.params.id;
  const parsed = CreateComment.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const c = await prisma.comment.create({ data: { claimId, ...parsed.data } });
  socialEvents.inc({ type: "comment" });
  res.status(201).json({ id: c.id });
});

app.get("/api/social/claims/:id/comments", async (req, res) => {
  const claimId = req.params.id;
  const comments = await prisma.comment.findMany({
    where: { claimId },
    orderBy: { createdAt: "desc" },
    include: { reactions: true },
    take: 100
  });
  res.json({ comments });
});

app.post("/api/social/comments/:id/reactions", async (req, res) => {
  const commentId = req.params.id;
  const body = z.object({ kind: z.enum(["like", "dislike", "laugh", "angry"]) }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: body.error.flatten() });

  await prisma.reaction.create({ data: { commentId, kind: body.data.kind } });
  socialEvents.inc({ type: "reaction" });
  res.status(201).json({ ok: true });
});

const port = Number(process.env.PORT || 3002);
app.listen(port, () => log.info({ port }, "social-api up"));
