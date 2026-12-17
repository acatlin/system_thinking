/**
 * Check every external link on the site and in README.md. External sites
 * come and go, so this is run by hand before a release and on a schedule,
 * not on every pull request.
 *
 *   node scripts/check-links.ts            check and print a report
 *   node scripts/check-links.ts --strict   also fail on "blocked" responses
 */
import { JSDOM } from "jsdom";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, posixRelative, rootPages } from "./site-files.ts";

type Verdict = "ok" | "blocked" | "broken";

interface LinkResult {
  readonly url: string;
  readonly verdict: Verdict;
  readonly detail: string;
  readonly foundIn: readonly string[];
}

const USER_AGENT = "Mozilla/5.0 (compatible; course-link-check/1.0)";
/** Statuses that usually mean "a human could open this, but robots may not". */
const BLOCKED = new Set([401, 403, 405, 406, 418, 429, 999]);

function collect(): Map<string, Set<string>> {
  const found = new Map<string, Set<string>>();
  const add = (url: string, where: string): void => {
    const clean = url.split("#")[0] ?? url;
    if (!/^https?:\/\//iu.test(clean)) {
      return;
    }
    const set = found.get(clean) ?? new Set<string>();
    set.add(where);
    found.set(clean, set);
  };

  for (const page of rootPages()) {
    const where = posixRelative(ROOT, page);
    const document = new JSDOM(readFileSync(page, "utf8")).window.document;
    for (const node of document.querySelectorAll("a[href], iframe[src]")) {
      add(node.getAttribute("href") ?? node.getAttribute("src") ?? "", where);
    }
  }

  for (const name of ["README.md"]) {
    const file = join(ROOT, name);
    if (!existsSync(file)) {
      continue;
    }
    const text = readFileSync(file, "utf8");
    for (const match of text.matchAll(/\]\((https?:\/\/[^)\s]+)\)/gu)) {
      add(match[1] ?? "", name);
    }
  }
  return found;
}

async function probe(url: string): Promise<{ verdict: Verdict; detail: string }> {
  for (const method of ["HEAD", "GET"] as const) {
    try {
      const response = await fetch(url, {
        method,
        redirect: "follow",
        headers: { "user-agent": USER_AGENT, accept: "text/html,application/pdf,*/*" },
        signal: AbortSignal.timeout(25_000),
      });
      await response.body?.cancel();
      if (response.ok) {
        return { verdict: "ok", detail: String(response.status) };
      }
      if (method === "HEAD") {
        continue; // Many servers refuse HEAD; ask again properly.
      }
      return { verdict: BLOCKED.has(response.status) ? "blocked" : "broken", detail: `HTTP ${response.status}` };
    } catch (error) {
      if (method === "GET") {
        return { verdict: "broken", detail: error instanceof Error ? error.message : "request failed" };
      }
    }
  }
  return { verdict: "broken", detail: "no response" };
}

async function main(): Promise<void> {
  const strict = process.argv.includes("--strict");
  const links = [...collect().entries()];
  const results: LinkResult[] = [];
  const queue = [...links];
  const workers = Array.from({ length: 6 }, async () => {
    for (;;) {
      const next = queue.shift();
      if (next === undefined) {
        return;
      }
      const [url, where] = next;
      results.push({ url, ...(await probe(url)), foundIn: [...where] });
    }
  });
  await Promise.all(workers);

  results.sort((a, b) => a.url.localeCompare(b.url));
  const count = (verdict: Verdict): number => results.filter((result) => result.verdict === verdict).length;
  for (const result of results.filter((item) => item.verdict !== "ok")) {
    console.log(`${result.verdict.toUpperCase().padEnd(8)}${result.detail.padEnd(22)}${result.url}\n          in ${result.foundIn.join(", ")}`);
  }
  console.log(`\n${results.length} external links: ${count("ok")} ok, ${count("blocked")} blocked to robots, ${count("broken")} broken.`);
  if (count("broken") > 0 || (strict && count("blocked") > 0)) {
    process.exit(1);
  }
}

await main();
