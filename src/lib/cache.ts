import type { Context } from "hono";

export async function cached<T>(
  c: Context,
  key: string,
  ttl: number,
  load: () => Promise<T>
): Promise<T> {
  const store = caches.default;
  // The Cache API only works on the worker's own custom domain.
  const cacheKey = new Request(new URL(`/__cache/${key}`, c.req.url));

  const hit = await store.match(cacheKey);
  if (hit) {
    return await hit.json<T>();
  }

  const value = await load();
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
