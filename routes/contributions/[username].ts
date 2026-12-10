import { HTTPException } from "hono/http-exception";
import { parse } from "node-html-parser";
import { defineHandler } from "void";

import { cached } from "../../src/lib/cache";
import { fetchGitHubHtml, parseUsername } from "../../src/lib/github";

const SIX_HOURS = 21_600;
const ONE_HOUR = 3600;
const SEVEN_DAYS = 604_800;

type Range = "all" | "last" | number[];

function parseRange(query: string[] = []): Range {
  const params = query.filter(Boolean);

  if (params.length === 0) {
    return "all";
  }

  if (params.length === 1 && (params[0] === "all" || params[0] === "last")) {
    return params[0];
  }

  const years = [...new Set(params.map(Number))];
  const currentYear = new Date().getFullYear();

  if (
    !years.every(
      (year) => Number.isInteger(year) && year >= 2005 && year <= currentYear
    )
  ) {
    throw new HTTPException(400, { message: "Invalid year parameter" });
  }

  return years;
}

async function fetchYears(username: string) {
  const html = await fetchGitHubHtml(
    `/${username}?action=show&controller=profiles&tab=contributions&user_id=${username}`,
    username,
    { "X-Requested-With": "XMLHttpRequest" }
  );

  const years = [...html.matchAll(/id="year-link-(?<year>\d+)"/gu)].map(
    (match) => Number(match.groups?.year)
  );

  if (years.length === 0) {
    throw new HTTPException(502, { message: "Bad gateway" });
  }

  return years;
}

function parseHtml(html: string) {
  const root = parse(html);

  const tooltips = new Map(
    root
      .querySelectorAll("tool-tip[for]")
      .map((tip) => [tip.getAttribute("for"), tip.text.trim()])
  );

  const contributions = root
    .querySelectorAll("td.ContributionCalendar-day[data-date]")
    .map((cell) => ({
      date: cell.getAttribute("data-date") ?? "",
      count:
        Number.parseInt(tooltips.get(cell.getAttribute("id")) ?? "0", 10) || 0,
      level: Number.parseInt(cell.getAttribute("data-level") ?? "0", 10),
    }))
    .toSorted((a, b) => a.date.localeCompare(b.date));

  const heading = root.querySelector("h2.f4.text-normal.mb-2");
  const totalMatch = heading?.text.match(/(?<total>[\d,]+)\s+contributions?/u);

  const total = totalMatch?.groups
    ? Number.parseInt(totalMatch.groups.total.replaceAll(",", ""), 10)
    : contributions.reduce((sum, c) => sum + c.count, 0);

  return { total, contributions };
}

export const GET = defineHandler(async (c) => {
  const range = parseRange(c.req.queries("y"));
  const username = parseUsername(c.req.param().username);
  const currentYear = new Date().getFullYear();

  const fetchCalendar = async (year: number) =>
    await cached(
      c,
      `contributions/${username}/${year}`,
      year < currentYear ? SIX_HOURS : ONE_HOUR,
      async () =>
        parseHtml(
          await fetchGitHubHtml(
            `/users/${username}/contributions?from=${year}-01-01&to=${year}-12-31`,
            username
          )
        )
    );

  if (range === "last") {
    const { total, contributions } = await cached(
      c,
      `contributions/${username}/last`,
      ONE_HOUR,
      async () =>
        parseHtml(
          await fetchGitHubHtml(`/users/${username}/contributions`, username)
        )
    );

    c.header("Cache-Control", `public, max-age=${ONE_HOUR}`);

    return c.json({ total: { lastYear: total }, contributions });
  }

  const current = range === "all" ? fetchCalendar(currentYear) : undefined;

  const loadYears = async () => {
    if (range !== "all") {
      return range;
    }

    const joinYear = await cached(c, `join/${username}`, SEVEN_DAYS, async () =>
      Math.min(...(await fetchYears(username)))
    );

    return Array.from(
      { length: currentYear - joinYear + 1 },
      (_, i) => joinYear + i
    );
  };

  const loadCalendars = async () => {
    const list = [...new Set(await loadYears())].toSorted((a, b) => a - b);

    const loaded = await Promise.all(
      list.map(async (year) =>
        year === currentYear && current
          ? await current
          : await fetchCalendar(year)
      )
    );

    return { calendars: loaded, years: list };
  };

  // current joins this Promise.all so its rejection stays handled when the year list fails first.
  const [{ years, calendars }] = await Promise.all([loadCalendars(), current]);

  const isPastOnly =
    range !== "all" && years.every((year) => year < currentYear);

  c.header(
    "Cache-Control",
    `public, max-age=${isPastOnly ? SIX_HOURS : ONE_HOUR}`
  );

  return c.json({
    total: Object.fromEntries(
      years.map((year, i) => [year, calendars[i].total])
    ),
    contributions: calendars.flatMap((calendar) => calendar.contributions),
  });
});
