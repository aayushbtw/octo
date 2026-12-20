import { setMetric, timing } from "hono/timing";
import { defineMiddleware } from "void";

interface RequestTimings {
  cacheMs: number;
  ghMs: number;
  hits: number;
  misses: number;
  rlMs?: number;
}

declare module "void" {
  interface CloudContextVariables {
    timings: RequestTimings;
  }
}

const serverTiming = timing({ total: false });

export default defineMiddleware(
  async (c, next) =>
    await serverTiming(c, async () => {
      const start = performance.now();

      const timings: RequestTimings = {
        cacheMs: 0,
        ghMs: 0,
        hits: 0,
        misses: 0,
      };

      c.set("timings", timings);

      await next();

      const totalMs = performance.now() - start;

      if (timings.rlMs !== undefined) {
        setMetric(c, "rl", timings.rlMs);
      }

      if (timings.hits + timings.misses > 0) {
        setMetric(c, "cache", timings.cacheMs);
      }

      if (timings.misses > 0) {
        setMetric(c, "gh", timings.ghMs);
      }

      setMetric(c, "total", totalMs);

      console.log(
        JSON.stringify({
          cache_ms: timings.cacheMs,
          colo: c.req.raw.cf?.colo,
          gh_ms: timings.ghMs,
          hits: timings.hits,
          message: "request",
          misses: timings.misses,
          path: c.req.path,
          rl_ms: timings.rlMs ?? null,
          status: c.res.status,
          total_ms: totalMs,
        })
      );
    })
);
