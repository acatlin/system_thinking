/**
 * Rules that every published page must meet. These run in CI, so a page that
 * forgets its primary source, or a quiz whose answer options give the game
 * away by their length, cannot be merged.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { lintQuiz, parseQuiz, type QuizData } from "../src/quiz-core.ts";
import { lintHandoff } from "../src/handoff-lint.ts";
import { parseSorter } from "../src/sorter.ts";
import { ROOT, posixRelative, rootPages } from "../scripts/site-files.ts";

const pages = rootPages().map((file) => {
  const html = readFileSync(file, "utf8");
  return { file, name: posixRelative(ROOT, file), html, document: new JSDOM(html).window.document };
});

/** The three pages that teach one move each, in reading order. */
const LESSONS = ["map.html", "loop.html", "handoff.html"] as const;
const lessons = LESSONS.map((name) => {
  const page = pages.find((candidate) => candidate.name === name);
  assert.ok(page, `${name} is missing`);
  return page;
});

function quizzesOf(document: Document): QuizData[] {
  return [...document.querySelectorAll('section.quiz script[type="application/json"]')].map((script) =>
    parseQuiz(JSON.parse(script.textContent ?? "")),
  );
}

describe("every page", () => {
  it("the site has four to six pages", () => {
    assert.ok(pages.length >= 4 && pages.length <= 6, `found ${pages.length} pages`);
  });

  for (const page of pages) {
    describe(page.name, () => {
      it("has the basics: language, title, viewport, one h1, a main landmark, a skip link", () => {
        const { document } = page;
        assert.equal(document.documentElement.getAttribute("lang"), "en");
        assert.ok((document.title ?? "").trim().length > 0, "missing <title>");
        assert.ok(document.querySelector('meta[name="viewport"]'), "missing viewport meta");
        assert.ok(document.querySelector('meta[name="description"]'), "missing meta description");
        assert.equal(document.querySelectorAll("h1").length, 1, "expected exactly one <h1>");
        assert.ok(document.querySelector("main#main"), "missing <main id=\"main\">");
        assert.ok(document.querySelector('a.skip-link[href="#main"]'), "missing skip link");
      });

      it("uses the shared stylesheet and script", () => {
        const { document } = page;
        assert.ok(
          document.querySelector('link[rel="stylesheet"][href="assets/css/course.css"]'),
          "must link the shared stylesheet",
        );
        assert.ok(document.querySelector('script[src="assets/js/course.js"]'), "must load the shared script");
        assert.equal(document.querySelectorAll("style").length, 0, "no inline <style>: put rules in course.css");
      });

      it("opens external links safely and gives images alt text", () => {
        const { document } = page;
        for (const link of document.querySelectorAll('a[target="_blank"]')) {
          assert.match(link.getAttribute("rel") ?? "", /noopener/u, `add rel="noopener" to ${link.getAttribute("href")}`);
        }
        for (const image of document.querySelectorAll("img")) {
          assert.ok(image.hasAttribute("alt"), `image ${image.getAttribute("src")} needs alt text`);
        }
        for (const svg of document.querySelectorAll("figure svg")) {
          assert.ok(
            svg.getAttribute("role") === "img" && (svg.hasAttribute("aria-labelledby") || svg.hasAttribute("aria-label")),
            "figure SVGs need role=\"img\" and an accessible name",
          );
        }
      });

      it("has fair, well-formed quizzes", () => {
        for (const quiz of quizzesOf(page.document)) {
          const errors = lintQuiz(quiz).filter((issue) => issue.severity === "error");
          assert.deepEqual(errors, [], `quiz ${quiz.id}`);
          const warnings = lintQuiz(quiz).filter((issue) => issue.severity === "warning");
          assert.deepEqual(warnings, [], `quiz ${quiz.id}`);
        }
      });
    });
  }

  it("never explains a quiz by the place of an option, because the options are shuffled", () => {
    const place = /\b(?:the )?(?:first|second|third|fourth|last)(?: (?:one|two|three|option|answer|choice))?,? (?:and|or|is|are|was|were)\b|\bthe other (?:two|three)\b/iu;
    assert.match("The second and the fourth are numbers.", place);
    for (const page of pages) {
      for (const { id, why } of quizzesOf(page.document).flatMap((quiz) => quiz.questions)) {
        assert.doesNotMatch(why, place, `${page.name}: ${id}`);
      }
    }
  });

  it("uses each quiz id and question id only once across the site", () => {
    const quizIds = new Map<string, string>();
    const questionIds = new Map<string, string>();
    for (const page of pages) {
      for (const quiz of quizzesOf(page.document)) {
        assert.equal(quizIds.get(quiz.id), undefined, `quiz id "${quiz.id}" is used twice`);
        quizIds.set(quiz.id, page.name);
        for (const question of quiz.questions) {
          assert.equal(questionIds.get(question.id), undefined, `question id "${question.id}" is used twice`);
          questionIds.set(question.id, page.name);
        }
      }
    }
  });
});

describe("every lesson", () => {
  for (const lesson of lessons) {
    describe(lesson.name, () => {
      const { document } = lesson;

      it("states the win and recommends a primary source", () => {
        assert.ok(document.querySelector(".callout.win"), "missing the 'by the end you can' box");
        const source = document.querySelector(".callout.source");
        assert.ok(source, "missing the primary source box");
        assert.ok(source.querySelector('a[href^="http"]'), "the primary source box needs a link");
      });

      it("cites its sources", () => {
        const external = document.querySelectorAll('main a[href^="http"]');
        assert.ok(external.length >= 5, `only ${external.length} external citations`);
      });

      it("ends with retrieval practice of at least four questions", () => {
        const quizzes = quizzesOf(document);
        assert.equal(quizzes.length, 1, "expected exactly one quiz");
        assert.ok((quizzes[0]?.questions.length ?? 0) >= 4, "a lesson quiz needs at least four questions");
      });

      it("gives the learner something to do before the quiz", () => {
        const practice = document.querySelectorAll(".sorter, .sim, .reveal, .handoff-check");
        assert.ok(practice.length >= 2, `only ${practice.length} exercises`);
      });

      it("links onward: the toolkit and the neighbouring pages", () => {
        assert.ok(document.querySelector('main a[href^="toolkit.html"]'), "link the toolkit");
        assert.ok(document.querySelector(".pager a"), "missing pager");
      });
    });
  }
});

describe("the site as a whole", () => {
  it("has no unfinished markers left in any page", () => {
    for (const page of pages) {
      assert.doesNotMatch(page.html, /TODO|FIXME|\bTK\b|lorem ipsum/iu, `${page.name} still has a placeholder`);
    }
  });

  it("shows the same navigation, in the same order, on every page", () => {
    const navOf = (document: Document): string[] =>
      [...document.querySelectorAll(".site-nav a")].map(
        (link) => `${link.textContent?.trim()} -> ${link.getAttribute("href") ?? ""}`,
      );
    const [first, ...rest] = pages;
    assert.ok(first, "no pages");
    const expected = navOf(first.document);
    assert.ok(expected.length >= 5, "the navigation looks too short");
    for (const page of rest) {
      assert.deepEqual(navOf(page.document), expected, `${page.name} has a different navigation`);
    }
  });

  it("marks at most one navigation link as current on each page", () => {
    for (const page of pages) {
      assert.ok(page.document.querySelectorAll(".site-nav a[aria-current]").length <= 1, page.name);
    }
  });

  const KIT_ASSIGNMENTS = [
    { table: "rubric-a1", folder: "a1-map" },
    { table: "rubric-a2", folder: "a2-loop" },
    { table: "rubric-a3", folder: "a3-handoff" },
  ] as const;

  for (const { table, folder } of KIT_ASSIGNMENTS) {
    it(`keeps the rubric for ${folder} on the assignments page in step with the kit's RUBRIC.md`, () => {
      const assignments = pages.find((page) => page.name === "assignments.html");
      assert.ok(assignments, "assignments.html is missing");
      const onPage = [...assignments.document.querySelectorAll(`#${table} tbody tr`)].map((row) => [
        row.querySelector("th")?.textContent?.trim() ?? "",
        Number(row.querySelector("td")?.textContent ?? Number.NaN),
      ]);
      const inKit = [
        ...readFileSync(join(ROOT, "starter-kit", folder, "RUBRIC.md"), "utf8").matchAll(/^\| \*\*(.+?)\*\* \| (\d+) \|/gmu),
      ].map((match) => [match[1], Number(match[2])]);
      assert.ok(inKit.length >= 5, "could not read the criteria from RUBRIC.md");
      assert.deepEqual(onPage, inKit);
      assert.equal(
        onPage.reduce((sum, [, points]) => sum + Number(points), 0),
        100,
        "rubric points must add up to 100",
      );
    });
  }

  it("sorts things into groups that exist, with a reason for each", () => {
    let found = 0;
    for (const page of pages) {
      for (const script of page.document.querySelectorAll('section.sorter script[type="application/json"]')) {
        const data = parseSorter(JSON.parse(script.textContent ?? ""));
        assert.ok(data.items.length >= 5, `${page.name}: ${data.id} is too short to practise on`);
        for (const option of data.options) {
          assert.ok(
            data.items.some((item) => item.answer === option.id),
            `${page.name}: nothing in ${data.id} belongs under "${option.label}"`,
          );
        }
        found += 1;
      }
    }
    assert.ok(found >= 2, "expected sorting practice on at least two pages");
  });

  it("shows a good handoff that passes the page's own checker, and a poor one that does not", () => {
    const handoff = pages.find((page) => page.name === "handoff.html");
    assert.ok(handoff);
    const textOf = (id: string): string => {
      const node = handoff.document.getElementById(id);
      assert.ok(node, `handoff.html has no element with id ${id}`);
      return node.textContent ?? "";
    };
    const open = (id: string): string[] => lintHandoff(textOf(id)).filter((finding) => !finding.good).map((finding) => finding.message);
    assert.deepEqual(open("example-good"), []);
    assert.ok(open("example-poor").length >= 4, "the poor example should show several problems");
  });

  it("every example button names an element that exists", () => {
    for (const page of pages) {
      for (const button of page.document.querySelectorAll<HTMLElement>("button[data-example]")) {
        assert.ok(page.document.getElementById(button.dataset["example"] ?? ""), `${page.name}: no example for ${button.textContent}`);
      }
    }
  });

  it("uses each saved-draft id only once across the site", () => {
    const seen = new Map<string, string>();
    for (const page of pages) {
      for (const block of page.document.querySelectorAll(".reveal")) {
        assert.ok(block.id !== "", `${page.name}: a .reveal needs an id, so that the draft can be kept`);
        assert.equal(seen.get(block.id), undefined, `"${block.id}" is used on ${seen.get(block.id)} and ${page.name}`);
        seen.set(block.id, page.name);
      }
    }
  });

  it("gives every ordinary table a caption or a label", () => {
    for (const page of pages) {
      for (const table of page.document.querySelectorAll("table")) {
        assert.ok(table.querySelector("caption") ?? table.getAttribute("aria-label") ?? table.getAttribute("aria-labelledby"), `${page.name}: a table has no name`);
      }
    }
  });
});
