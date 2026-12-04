import { and, eq, sql } from "drizzle-orm";
import { getDbConnection, type AppDb } from "@/server/db/client";
import { rateLimitCounters } from "@/server/db/schema";
import { RateLimitError, type Principal } from "./types";

export interface RateLimitRule {
  bucketKey: string;
  windowMs: number;
  maxRequests: number;
}

export function consumeDurableRateLimit(
  _principal: Principal,
  rule: RateLimitRule,
  options: { now?: number; db?: AppDb } = {},
): { count: number; remaining: number; resetAtMs: number } {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();
  const windowStart = Math.floor(now / rule.windowMs) * rule.windowMs;
  const resetAtMs = windowStart + rule.windowMs;

  const existing = db
    .select({ count: rateLimitCounters.count })
    .from(rateLimitCounters)
    .where(
      and(
        eq(rateLimitCounters.bucketKey, rule.bucketKey),
        eq(rateLimitCounters.windowStart, windowStart),
      ),
    )
    .get();

  const currentCount = existing?.count ?? 0;
  if (currentCount >= rule.maxRequests) {
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAtMs - now) / 1000));
    throw new RateLimitError(retryAfterSeconds);
  }

  db.insert(rateLimitCounters)
    .values({
      bucketKey: rule.bucketKey,
      windowStart,
      count: 1,
    })
    .onConflictDoUpdate({
      target: [rateLimitCounters.bucketKey, rateLimitCounters.windowStart],
      set: { count: sql`${rateLimitCounters.count} + 1` },
    })
    .run();

  const nextCount = currentCount + 1;
  return {
    count: nextCount,
    remaining: Math.max(0, rule.maxRequests - nextCount),
    resetAtMs,
  };
}

export function getRateLimitCount(
  _principal: Principal,
  bucketKey: string,
  windowMs: number,
  options: { now?: number; db?: AppDb } = {},
): number {
  const db = options.db ?? getDbConnection().db;
  const now = options.now ?? Date.now();
  const windowStart = Math.floor(now / windowMs) * windowMs;
  const row = db
    .select({ count: rateLimitCounters.count })
    .from(rateLimitCounters)
    .where(
      and(
        eq(rateLimitCounters.bucketKey, bucketKey),
        eq(rateLimitCounters.windowStart, windowStart),
      ),
    )
    .get();
  return row?.count ?? 0;
}
