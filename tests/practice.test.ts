/** The sorting exercise and the handoff checker. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { JSDOM } from "jsdom";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { STARTER_KIT_DIR } from "../scripts/site-files.ts";
import { countWords, lintHandoff, verdict, written } from "../src/handoff-lint.ts";
import { mountHandoffCheck } from "../src/handoff-ui.ts";
import { mountSorter, parseSorter, scoreLine } from "../src/sorter.ts";

const SORTER = {
  id: "demo",
  options: [
    { id: "known", label: "Known" },
    { id: "missing", label: "Missing" },
  ],
  items: [
    { text: "The price is on the rate card.", answer: "known", why: "One current source." },
    { text: "Nobody wrote it down <b>yet</b>.", answer: "missing", why: "It is only in somebody's head." },
  ],
};

function sorterPage(data: unknown): { section: HTMLElement; view: JSDOM["window"] } {
  const json = JSON.stringify(data).replace(/</gu, "\\u003c");
  const dom = new JSDOM(`<!doctype html><html lang="en"><body><section class="sorter">
    <script type="application/json">${json}</script><div class="sorter-fallback">A table</div></section></body></html>`);
  const section = dom.window.document.querySelector<HTMLElement>("section.sorter");
  assert.ok(section);
  return { section, view: dom.window };
}

describe("parseSorter", () => {
  it("accepts good data and refuses bad data", () => {
    assert.equal(parseSorter(SORTER).items.length, 2);
    assert.throws(() => parseSorter(null), /id is missing/u);
    assert.throws(() => parseSorter({ ...SORTER, options: [SORTER.options[0]] }), /at least two groups/u);
    assert.throws(() => parseSorter({ ...SORTER, items: [] }), /nothing to sort/u);
    assert.throws(() => parseSorter({ ...SORTER, items: [{ text: "x", answer: "known", why: "" }] }), /without a text or a reason/u);
    assert.throws(() => parseSorter({ ...SORTER, items: [{ text: "x", answer: "lost", why: "y" }] }), /not one of the groups/u);
  });
});

describe("mountSorter", () => {
  it("shows the reason after a choice, and the score at the end", () => {
    const { section, view } = sorterPage(SORTER);
    mountSorter(section);
    assert.equal(section.querySelector(".sorter-fallback"), null);
    assert.equal(section.querySelectorAll("fieldset").length, 2);
    assert.equal(section.querySelector("legend b"), null, "text is never read as HTML");

    const pick = (row: number, value: string): void => {
      const input = section.querySelector<HTMLInputElement>(`input[name="demo-${row}"][value="${value}"]`);
      assert.ok(input);
      input.checked = true;
      input.dispatchEvent(new view.Event("change", { bubbles: true }));
    };
    const reasons = section.querySelectorAll<HTMLElement>(".sorter-why");
    assert.equal(reasons[0]?.hidden, true);
    pick(0, "missing");
    assert.equal(reasons[0]?.hidden, false);
    assert.match(reasons[0]?.textContent ?? "", /^We would say: Known\. One current source\./u);
    assert.match(section.querySelector(".sorter-score")?.textContent ?? "", /1 of 2 sorted/u);

    pick(0, "known"); // a change of mind counts
    assert.match(reasons[0]?.textContent ?? "", /^Yes\./u);
    pick(1, "missing");
    assert.match(section.querySelector(".sorter-score")?.textContent ?? "", /All 2/u);
  });

  it("gives nothing away while the arrow keys pass over the other groups", () => {
    const { section, view } = sorterPage(SORTER);
    mountSorter(section);
    const [first, second] = [...section.querySelectorAll("fieldset")];
    const reason = section.querySelector<HTMLElement>(".sorter-why");
    const score = section.querySelector<HTMLElement>(".sorter-score");
    const input = first?.querySelector<HTMLInputElement>('input[value="known"]');
    assert.ok(first && second && reason && score && input);
    const arrow = (): void => {
      input.dispatchEvent(new view.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
      input.checked = true;
      input.dispatchEvent(new view.Event("change", { bubbles: true }));
    };

    arrow();
    assert.equal(reason.textContent, "Press Enter to check this choice.");
    assert.match(score.textContent ?? "", /^0 of 2/u);
    input.dispatchEvent(new view.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    assert.match(reason.textContent ?? "", /^Yes\./u);
    assert.match(score.textContent ?? "", /^1 of 2/u);

    arrow();
    assert.match(reason.textContent ?? "", /^Press Enter/u);
    input.dispatchEvent(new view.KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    input.dispatchEvent(new view.FocusEvent("focusout", { relatedTarget: second.querySelector("input"), bubbles: true }));
    assert.match(reason.textContent ?? "", /^Yes\./u, "moving on checks the choice as well");
  });

  it("tells a screen reader whether the choice was right, from a region that is always there", () => {
    const { section } = sorterPage(SORTER);
    mountSorter(section);
    const reason = section.querySelector<HTMLElement>(".sorter-why");
    const region = reason?.closest('[role="status"]');
    assert.ok(region && region !== reason);
    assert.equal(region.hasAttribute("hidden"), false);
  });

  it("catches up with choices that the browser puts back when the reader returns", () => {
    const { section, view } = sorterPage(SORTER);
    mountSorter(section);
    const input = section.querySelector<HTMLInputElement>('input[value="known"]');
    assert.ok(input);
    input.checked = true; // no event: browsers do this silently
    view.dispatchEvent(new view.Event("pageshow"));
    assert.match(section.querySelector(".sorter-why")?.textContent ?? "", /^Yes\./u);
    assert.match(section.querySelector(".sorter-score")?.textContent ?? "", /^1 of 2/u);
  });

  it("words the score for each case", () => {
    assert.equal(scoreLine(1, 1, 3), "1 of 3 sorted.");
    assert.match(scoreLine(2, 3, 3), /^2 of 3 as we would/u);
    assert.match(scoreLine(3, 3, 3), /^All 3/u);
  });
});

const GOOD = `Goal: text the customers whose bikes will be late, so that they do not need to phone.
You are given: jobs.csv and workshop-plan.csv. If they disagree, the plan is right.
You may not change a date in the plan. If a date looks wrong, report it.
Hand back: messages.csv, with the columns job, phone and message.
You know it is done when: there are 31 rows and no job appears twice.`;

describe("lintHandoff", () => {
  it("finds all five parts in a full handoff", () => {
    const findings = lintHandoff(GOOD);
    assert.deepEqual(findings.filter((finding) => !finding.good), []);
    assert.match(verdict(findings), /All five parts/u);
  });

  for (const [part, line] of [
    ["Goal", 0],
    ["What you are given", 1],
    ["What you may not decide", 2],
    ["What to hand back", 3],
    ["How you know it is done", 4],
  ] as const) {
    it(`notices when "${part}" is missing`, () => {
      const without = GOOD.split("\n").filter((_, index) => index !== line).join("\n");
      const open = lintHandoff(without).filter((finding) => !finding.good);
      assert.deepEqual(open.map((finding) => finding.message.startsWith(`Not found. ${part}`)), [true], JSON.stringify(open));
    });
  }

  it("points at words that only an insider understands, and at words nobody can check", () => {
    const messages = lintHandoff(`${GOOD}\nUse the usual tone, as discussed. Make it look good.`)
      .filter((finding) => !finding.good)
      .map((finding) => finding.message);
    assert.ok(messages.some((message) => message.includes('"the usual"')));
    assert.ok(messages.some((message) => message.includes('"as discussed"')));
    assert.ok(messages.some((message) => message.includes('"look good"')));
  });

  it("reads a curly apostrophe, and other ways to say no", () => {
    const part = (line: string): boolean | undefined =>
      lintHandoff(`Goal: tell each guest where to park.\n${line}`).find((finding) => finding.message.includes("What you may not decide"))?.good;
    for (const line of ["Don\u2019t change the times.", "You cannot change the times.", "You should not move anybody."]) {
      assert.equal(part(line), true, line);
    }
    assert.equal(part("The times are in the plan for today."), false);
  });

  it("knows 'how you know' from 'you know'", () => {
    const phrases = (line: string): string[] =>
      lintHandoff(`Goal: tell each guest where to park.\n${line}`).map((finding) => finding.message).filter((message) => message.startsWith('"'));
    assert.deepEqual(phrases("How you know the list is complete: it has 24 rows."), []);
    assert.equal(phrases("Use the list that you know.").length, 1);
  });

  it("does not take words inside other words for a problem", () => {
    const open = lintHandoff(`${GOOD}\nImproperly sized tyres are listed in the plan.`).filter((finding) => !finding.good);
    assert.deepEqual(open, []);
  });

  it("does not count a heading with nothing under it", () => {
    assert.equal(written("# Handoff\n\n## Goal\n<!-- Who is it for? -->\n\n## What to hand back\nOne list.\n\n## Done\n"), "## What to hand back\nOne list.");
    const folder = join(STARTER_KIT_DIR, "a3-handoff", "3-your-design", "handoffs");
    for (const name of readdirSync(folder).filter((file) => file !== "review.md")) {
      assert.deepEqual(lintHandoff(readFileSync(join(folder, name), "utf8")), [], `${name} holds nothing but hints`);
    }
    assert.deepEqual(
      lintHandoff(readFileSync(join(folder, "review.md"), "utf8")).filter((finding) => !finding.good),
      [],
      "the finished example in the kit should pass the site's own check",
    );
    const half = lintHandoff("## Goal\nHelp the guests who arrive late find their pitch in the dark.\n\n## What to hand back\n<!-- name it -->\n");
    assert.ok(half.some((finding) => finding.good && finding.message === "Goal"));
    assert.ok(half.some((finding) => finding.message.startsWith("Not found. What to hand back")));
  });

  it("asks about length, and says nothing about an empty box", () => {
    assert.ok(lintHandoff(`${GOOD}\n${"word ".repeat(400)}`).some((finding) => /Which of them does this agent not need/u.test(finding.message)));
    assert.deepEqual(lintHandoff("  "), []);
    assert.match(verdict([]), /Write or paste/u);
    assert.equal(countWords("one, two - three"), 3);
  });
});

describe("mountHandoffCheck", () => {
  it("checks what was typed, and can fill in an example", () => {
    const dom = new JSDOM(`<!doctype html><html lang="en"><body>
      <pre id="example">${GOOD}</pre>
      <section class="handoff-check" hidden>
        <textarea></textarea><button type="button" data-check>Check</button>
        <button type="button" data-example="example">A full one</button><div data-findings></div>
      </section></body></html>`);
    const section = dom.window.document.querySelector<HTMLElement>("section");
    assert.ok(section);
    mountHandoffCheck(section);
    assert.equal(section.hidden, false);
    const textarea = section.querySelector("textarea");
    assert.ok(textarea);
    textarea.value = "Please write <b>something</b> nice about the bikes for us.";
    section.querySelector<HTMLButtonElement>("[data-check]")?.click();
    assert.ok(section.querySelectorAll('[data-good="false"]').length >= 4);
    section.querySelector<HTMLButtonElement>("[data-example]")?.click();
    assert.equal(section.querySelectorAll('[data-good="false"]').length, 0);
    assert.equal(textarea.value, GOOD);
  });

  it("keeps the learner's own text when an example is loaded, and can bring it back", () => {
    const dom = new JSDOM(`<!doctype html><html lang="en"><body>
      <pre id="thin">Make the texts.</pre><pre id="full">${GOOD}</pre>
      <section class="handoff-check" hidden>
        <textarea></textarea><button type="button" data-check>Check</button>
        <button type="button" data-example="thin">A thin one</button>
        <button type="button" data-example="full">A full one</button><div data-findings></div>
      </section></body></html>`);
    const section = dom.window.document.querySelector<HTMLElement>("section");
    assert.ok(section);
    mountHandoffCheck(section);
    const textarea = section.querySelector("textarea");
    const restore = section.querySelector<HTMLButtonElement>("[data-restore]");
    const [thin, full] = section.querySelectorAll<HTMLButtonElement>("[data-example]");
    assert.ok(textarea && restore && thin && full);
    assert.equal(restore.hidden, true);

    thin.click();
    assert.equal(restore.hidden, true, "there was nothing of the learner's own to keep");
    full.click();
    assert.equal(restore.hidden, true, "an example is not the learner's own text");

    textarea.value = "My own handoff, after ten minutes of work.";
    thin.click();
    full.click();
    assert.equal(textarea.value, GOOD);
    assert.equal(restore.hidden, false);
    restore.click();
    assert.equal(textarea.value, "My own handoff, after ten minutes of work.");
    assert.equal(restore.hidden, true);
  });
});
