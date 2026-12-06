import type { Db } from "mongodb";
import { getDbConnection } from "@/db/client";
import { getCollections } from "@/db/collections";
import { RateLimitError, type Principal } from "./types";

export interface RateLimitRule {
  bucketKey: string;
  windowMs: number;
  maxRequests: number;
}

export async function consumeDurableRateLimit(
  _principal: Principal,
  rule: RateLimitRule,
  options: { now?: number; db?: Db } = {},
): Promise<{ count: number; remaining: number; resetAtMs: number }> {
  const db = options.db ?? (await getDbConnection()).db;
  const { rateLimitCounters } = getCollections(db);
  const now = options.now ?? Date.now();
  const windowStart = Math.floor(now / rule.windowMs) * rule.windowMs;
  const resetAtMs = windowStart + rule.windowMs;
  const id = `${rule.bucketKey}:${windowStart}`;

  const existing = await rateLimitCounters.findOne({
    bucketKey: rule.bucketKey,
    windowStart,
  });

  const currentCount = existing?.count ?? 0;
  if (currentCount >= rule.maxRequests) {
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAtMs - now) / 1000));
    throw new RateLimitError(retryAfterSeconds);
  }

  await rateLimitCounters.findOneAndUpdate(
    { bucketKey: rule.bucketKey, windowStart },
    {
      $setOnInsert: {
        _id: id,
        bucketKey: rule.bucketKey,
        windowStart,
        expiresAt: new Date(resetAtMs + 60_000),
      },
      $inc: { count: 1 },
    },
    { upsert: true, returnDocument: "after" },
  );

  const nextCount = currentCount + 1;
  return {
    count: nextCount,
    remaining: Math.max(0, rule.maxRequests - nextCount),
    resetAtMs,
  };
}

export async function getRateLimitCount(
  _principal: Principal,
  bucketKey: string,
  windowMs: number,
  options: { now?: number; db?: Db } = {},
): Promise<number> {
  const db = options.db ?? (await getDbConnection()).db;
  const { rateLimitCounters } = getCollections(db);
  const now = options.now ?? Date.now();
  const windowStart = Math.floor(now / windowMs) * windowMs;
  const row = await rateLimitCounters.findOne({ bucketKey, windowStart });
  return row?.count ?? 0;
}
