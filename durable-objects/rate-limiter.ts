import { DurableObject } from "cloudflare:workers";
import { defineDurableObject } from "void/durable";

const LIMIT = 60;
const WINDOW_MS = 60_000;

// Timestamps live in memory on purpose: the object outlives a window while traffic flows, and persisting would cost a write per request.
class RateLimiterObject extends DurableObject {
  // The last LIMIT allowed requests; `next` points at the oldest.
  hits = Array.from({ length: LIMIT }, () => Number.NEGATIVE_INFINITY);
  next = 0;

  // 0 means this request was allowed and recorded.
  retryAfterMs(): number {
    const now = Date.now();
    const elapsed = now - this.hits[this.next];

    if (elapsed < WINDOW_MS) {
      return WINDOW_MS - elapsed;
    }

    this.hits[this.next] = now;
    this.next = (this.next + 1) % LIMIT;

    return 0;
  }
}

export const RateLimiter = defineDurableObject({
  class: RateLimiterObject,
  name: "rate-limiter",
});

export default RateLimiter;
