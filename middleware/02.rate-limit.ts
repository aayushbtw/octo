import { defineMiddleware } from "void";

import { RateLimiter } from "../durable-objects/rate-limiter";

async function retryAfterMs(key: string): Promise<number> {
  try {
    return await RateLimiter.get(key).retryAfterMs();
  } catch (error) {
    if (!(error instanceof Error)) {
      throw error;
    }

    if ("overloaded" in error && error.overloaded === true) {
      return 60_000;
    }

    // Fail open: a limiter outage shouldn't take down a read-only API.
    console.error(
      JSON.stringify({
        error: error.message,
        message: "rate limiter unavailable",
      })
    );

    return 0;
  }
}

const IPV4_MAPPED = /^::ffff:(?<ipv4>\d{1,3}(?:\.\d{1,3}){3})$/iu;

// One IPv6 client owns a whole /64, so keying on the full address lets it rotate past the limit.
function clientKey(ip: string): string {
  const ipv4 = IPV4_MAPPED.exec(ip)?.groups?.ipv4;

  if (ipv4 !== undefined) {
    return ipv4;
  }

  if (!ip.includes(":")) {
    return ip;
  }

  const [head = "", tail = ""] = ip.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];

  const zeros = Array.from(
    { length: 8 - left.length - right.length },
    () => "0"
  );

  const prefix = [...left, ...zeros, ...right]
    .slice(0, 4)
    .map((group) => Number.parseInt(group, 16).toString(16));

  return `${prefix.join(":")}::/64`;
}

export default defineMiddleware(async (c, next) => {
  const key = clientKey(c.req.header("CF-Connecting-IP") ?? "anonymous");

  const start = performance.now();
  const ms = await retryAfterMs(key);
  c.get("timings").rlMs = performance.now() - start;

  if (ms > 0) {
    return c.json({ error: "Too many requests" }, 429, {
      "Retry-After": String(Math.ceil(ms / 1000)),
    });
  }

  await next();

  return c.res;
});
