/**
 * Check the built site in _site/: every internal link, image, stylesheet and
 * script must resolve to a file, every #fragment to an element id, and nothing
 * may point at instructor-only material. Run after `npm run build`.
 */
import { JSDOM } from "jsdom";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { SITE_DIR, posixRelative, walk } from "./site-files.ts";

interface Problem {
  readonly page: string;
  readonly message: string;
}

const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/iu;

function idsOf(file: string, cache: Map<string, Set<string>>): Set<string> {
  let ids = cache.get(file);
  if (ids === undefined) {
    const dom = new JSDOM(readFileSync(file, "utf8"));
    ids = new Set([...dom.window.document.querySelectorAll("[id]")].map((node) => node.id));
    cache.set(file, ids);
  }
  return ids;
}

function checkSite(): Problem[] {
  if (!existsSync(SITE_DIR)) {
    return [{ page: "_site", message: "not built yet: run `npm run build` first" }];
  }
  const problems: Problem[] = [];
  const idCache = new Map<string, Set<string>>();
  const pages = walk(SITE_DIR).filter((file) => file.endsWith(".html"));

  for (const page of pages) {
    const name = posixRelative(SITE_DIR, page);
    const document = new JSDOM(readFileSync(page, "utf8")).window.document;
    const references: string[] = [];
    for (const node of document.querySelectorAll("[href]")) {
      references.push(node.getAttribute("href") ?? "");
    }
    for (const node of document.querySelectorAll("[src]")) {
      references.push(node.getAttribute("src") ?? "");
    }

    for (const reference of references) {
      if (reference === "" || EXTERNAL.test(reference)) {
        continue;
      }
      if (/instructor/iu.test(reference)) {
        problems.push({ page: name, message: `links to instructor-only material: ${reference}` });
        continue;
      }
      const [pathPart = "", fragment] = reference.split("#", 2);
      let target = pathPart === "" ? page : resolve(dirname(page), decodeURIComponent(pathPart.split("?")[0] ?? ""));
      if (!target.startsWith(resolve(SITE_DIR))) {
        problems.push({ page: name, message: `points outside the site: ${reference}` });
        continue;
      }
      if (existsSync(target) && statSync(target).isDirectory()) {
        target = join(target, "index.html");
      }
      if (!existsSync(target)) {
        problems.push({ page: name, message: `broken link: ${reference}` });
        continue;
      }
      if (fragment !== undefined && fragment !== "" && target.endsWith(".html")) {
        if (!idsOf(target, idCache).has(decodeURIComponent(fragment))) {
          problems.push({ page: name, message: `no element with id "${fragment}" in ${posixRelative(SITE_DIR, target)}` });
        }
      }
    }
  }
  return problems;
}

const problems = checkSite();
if (problems.length > 0) {
  for (const problem of problems) {
    console.error(`${problem.page}: ${problem.message}`);
  }
  console.error(`\n${problems.length} problem(s) found.`);
  process.exit(1);
}
console.log("Site check passed: all internal links and fragments resolve.");
