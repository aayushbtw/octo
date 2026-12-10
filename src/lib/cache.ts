import type { Context } from "hono";
import type { CloudEnv } from "void";

export async function cached<T>(
  c: Context<CloudEnv>,
  key: string,
  ttl: number,
  load: () => Promise<T>
): Promise<T> {
  const store = caches.default;
  // The Cache API only works on the worker's own custom domain.
  const cacheKey = new Request(new URL(`/__cache/${key}`, c.req.url));

  const timings = c.get("timings");
  const matchStart = performance.now();
  const hit = await store.match(cacheKey);
  timings.cacheMs += performance.now() - matchStart;

  if (hit) {
    timings.hits += 1;

    return await hit.json<T>();
  }

  timings.misses += 1;
  const loadStart = performance.now();
  let value: T;

  try {
    value = await load();
  } finally {
    timings.ghMs += performance.now() - loadStart;
  }

  c.executionCtx.waitUntil(
    store.put(
      cacheKey,
      Response.json(value, {
        headers: { "Cache-Control": `public, max-age=${ttl}` },
      })
    )
  );

  return value;
}
