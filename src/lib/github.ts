import { HTTPException } from "hono/http-exception";

const BASE_URL = "https://github.com";

const USERNAME = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/iu;

function notFound(username: string): HTTPException {
  return new HTTPException(404, {
    message: `GitHub user "${username}" not found.`,
  });
}

export function parseUsername(raw: string): string {
  if (!USERNAME.test(raw)) {
    throw notFound(raw);
  }

  return raw.toLowerCase();
}

export async function fetchGitHubHtml(
  path: string,
  username: string,
  headers: Record<string, string> = {}
): Promise<string> {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: {
      Accept: "text/html",
      "User-Agent": "octo-cf-worker/1.0",
      ...headers,
    },
    redirect: "manual",
  });

  if (res.status === 404) {
    throw notFound(username);
  }

  if (!res.ok) {
    throw new HTTPException(502, { message: "Bad gateway" });
  }

  return await res.text();
}
