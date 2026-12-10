import { getRedisClient } from "../lib/redis";

const memoryLimitMap = new Map<string, { count: number; resetAt: number }>();

// Atomic INCR + EXPIRE Lua script so keys never get stranded without a TTL
const ATOMIC_RATE_LIMIT_LUA = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("EXPIRE", KEYS[1], tonumber(ARGV[1]))
end
local ttl = redis.call("TTL", KEYS[1])
if ttl < 0 then
  redis.call("EXPIRE", KEYS[1], tonumber(ARGV[1]))
  ttl = tonumber(ARGV[1])
end
return {current, ttl}
`;

function pruneExpiredMemoryEntries(now: number) {
  if (memoryLimitMap.size < 5000) return;
  for (const [k, v] of memoryLimitMap.entries()) {
    if (v.resetAt <= now) {
      memoryLimitMap.delete(k);
    }
  }
}

export async function checkRateLimit(
  keyPrefix: string,
  identifier: string,
  maxRequests: number = 30,
  windowSeconds: number = 60
): Promise<{ success: boolean; remaining: number; reset: number }> {
  const safeId = (identifier || "unknown").trim().slice(0, 128);
  const key = `ratelimit:${keyPrefix}:${safeId}`;
  const now = Date.now();
  const redis = getRedisClient();

  if (redis) {
    try {
      const res = (await redis.eval(ATOMIC_RATE_LIMIT_LUA, 1, key, String(windowSeconds))) as [number, number];
      const current = Number(res?.[0] ?? 1);
      const ttl = Math.max(1, Number(res?.[1] ?? windowSeconds));
      return {
        success: current <= maxRequests,
        remaining: Math.max(0, maxRequests - current),
        reset: ttl,
      };
    } catch {
      // Fallback to bounded in-memory limiter if Redis is transiently unreachable
    }
  }

  pruneExpiredMemoryEntries(now);

  const record = memoryLimitMap.get(key);
  if (!record || record.resetAt <= now) {
    memoryLimitMap.set(key, {
      count: 1,
      resetAt: now + windowSeconds * 1000,
    });
    return {
      success: true,
      remaining: maxRequests - 1,
      reset: windowSeconds,
    };
  }

  record.count += 1;
  const remaining = Math.max(0, maxRequests - record.count);
  const resetSecs = Math.max(1, Math.ceil((record.resetAt - now) / 1000));

  return {
    success: record.count <= maxRequests,
    remaining,
    reset: resetSecs,
  };
}
