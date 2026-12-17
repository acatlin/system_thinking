import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { JSDOM } from "jsdom";
import { PROGRESS_KEY, type KeyValueStore } from "../src/quiz-core.ts";
import { mountAllQuizzes, mountQuiz } from "../src/quiz-ui.ts";
import { markCompletedLessons, mountCopyButtons, mountReveals } from "../src/widgets.ts";

const QUIZ = {
  id: "ui-demo",
  questions: [
    {
      id: "u1",
      prompt: "A need is best written as a what?",
      options: ["A verb", "A noun", "A chart", "A model"],
      answer: 0,
      why: "Needs are verbs: things a person is trying to do.",
    },
    {
      id: "u2",
      prompt: "Which comes before defining the problem?",
      options: ["Empathize first", "Prototype first", "Deploy first", "Optimize first"],
      answer: 0,
      why: "You frame the problem from what you learned about people.",
    },
  ],
};

function page(quiz: unknown = QUIZ): JSDOM {
  // A "<" inside inline JSON could close the <script> element early, so it is escaped.
  const json = JSON.stringify(quiz).replace(/</gu, "\\u003c");
  return new JSDOM(`<!doctype html><html lang="en"><body>
    <section class="quiz" id="quiz">
      <h2 class="quiz-title">Check yourself</h2>
      <script type="application/json">${json}</script>
      <p class="quiz-fallback">Turn on JavaScript to use the quiz.</p>
    </section>
  </body></html>`);
}

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

function quizRoot(dom: JSDOM): HTMLElement {
  const root = dom.window.document.querySelector<HTMLElement>("section.quiz");
  assert.ok(root);
  return root;
}

function optionButtons(root: HTMLElement, questionId: string): HTMLButtonElement[] {
  return [...root.querySelectorAll<HTMLButtonElement>(`[data-question-id="${questionId}"] .quiz-option`)];
}

describe("mountQuiz", () => {
  it("renders every question with all of its options and removes the fallback", () => {
    const dom = page();
    const root = quizRoot(dom);
    mountQuiz(root, { seed: 7 });
    assert.equal(root.querySelectorAll("fieldset.quiz-question").length, 2);
    assert.equal(optionButtons(root, "u1").length, 4);
    assert.equal(root.querySelector(".quiz-fallback"), null);
    const labels = optionButtons(root, "u1").map((button) => button.querySelector(".label")?.textContent);
    assert.deepEqual([...labels].sort(), ["A chart", "A model", "A noun", "A verb"]);
  });

  it("gives immediate feedback on a wrong answer and shows the right one", () => {
    const dom = page();
    const root = quizRoot(dom);
    mountQuiz(root, { seed: 7 });
    const buttons = optionButtons(root, "u1");
    const wrong = buttons.find((button) => button.dataset["correct"] === "false");
    const right = buttons.find((button) => button.dataset["correct"] === "true");
    assert.ok(wrong && right);
    wrong.click();

    assert.equal(wrong.dataset["state"], "wrong");
    assert.equal(right.dataset["state"], "correct");
    assert.match(wrong.textContent ?? "", /Not quite:/u);
    assert.match(right.textContent ?? "", /Answer:/u);
    assert.ok(buttons.every((button) => button.disabled), "the question locks after one answer");

    const feedback = root.querySelector<HTMLElement>('[data-question-id="u1"] .quiz-feedback');
    assert.ok(feedback);
    assert.equal(feedback.hidden, false);
    assert.equal(feedback.dataset["result"], "wrong");
    assert.match(feedback.textContent ?? "", /Needs are verbs/u);
  });

  it("scores first attempts, announces the result and stores progress", () => {
    const dom = page();
    const root = quizRoot(dom);
    const store = memoryStore();
    let completed: unknown;
    root.addEventListener("quiz:complete", (event) => {
      completed = (event as CustomEvent).detail;
    });
    mountQuiz(root, { seed: 3, store });

    optionButtons(root, "u1").find((button) => button.dataset["correct"] === "true")?.click();
    const summary = root.querySelector<HTMLElement>(".quiz-summary");
    assert.ok(summary);
    assert.equal(summary.hidden, true, "no summary until every question is answered");

    optionButtons(root, "u2").find((button) => button.dataset["correct"] === "false")?.click();
    assert.equal(summary.hidden, false);
    assert.match(summary.textContent ?? "", /1 of 2/u);
    assert.deepEqual(completed, { id: "ui-demo", correct: 1, total: 2 });
    assert.deepEqual(JSON.parse(store.data.get(PROGRESS_KEY) ?? "{}"), {
      "ui-demo": { best: 1, total: 2, attempts: 1 },
    });
  });

  it("resets when the learner tries again", () => {
    const dom = page();
    const root = quizRoot(dom);
    mountQuiz(root, { seed: 3 });
    for (const id of ["u1", "u2"]) {
      optionButtons(root, id)[0]?.click();
    }
    const retry = root.querySelector<HTMLButtonElement>(".quiz-summary button");
    assert.ok(retry);
    retry.click();
    assert.ok(optionButtons(root, "u1").every((button) => !button.disabled));
    assert.equal(root.querySelector<HTMLElement>(".quiz-summary")?.hidden, true);
    assert.equal(root.querySelectorAll("fieldset.quiz-question").length, 2);
  });

  it("never renders answer text as HTML", () => {
    const hostile = {
      id: "x",
      questions: [
        {
          id: "x1",
          prompt: "Pick <b>one</b>",
          options: ["<img src=x onerror=alert(1)>", "Two", "Three", "Four"],
          answer: 1,
          why: "<script>alert(1)</script>",
        },
      ],
    };
    const dom = page(hostile);
    const root = quizRoot(dom);
    mountQuiz(root, { seed: 1 });
    assert.equal(root.querySelector(".quiz-body img"), null);
    assert.equal(root.querySelector(".quiz-body b"), null);
    optionButtons(root, "x1")[0]?.click();
    assert.equal(root.querySelector(".quiz-feedback script"), null);
  });
});

describe("mountAllQuizzes", () => {
  it("reports a broken quiz instead of throwing", () => {
    const dom = new JSDOM(`<!doctype html><body>
      <section class="quiz"><script type="application/json">{"id":"bad","questions":[]}</script></section>
    </body>`);
    mountAllQuizzes(dom.window.document);
    const note = dom.window.document.querySelector(".quiz-fallback");
    assert.ok(note);
    assert.match(note.textContent ?? "", /could not be loaded/u);
  });
});

describe("mountReveals", () => {
  it("keeps the answer hidden until the learner has written enough", () => {
    const dom = new JSDOM(`<!doctype html><body>
      <div class="reveal" id="r1" data-min-chars="10">
        <textarea></textarea>
        <p class="reveal-hint" hidden>Write a sentence or two first.</p>
        <button type="button" data-reveal>Show a model answer</button>
        <div class="reveal-answer">Model answer</div>
      </div>
    </body>`);
    const doc = dom.window.document;
    const store = memoryStore();
    mountReveals(doc, store);
    const button = doc.querySelector<HTMLButtonElement>("button[data-reveal]");
    const answer = doc.querySelector<HTMLElement>(".reveal-answer");
    const textarea = doc.querySelector<HTMLTextAreaElement>("textarea");
    const hint = doc.querySelector<HTMLElement>(".reveal-hint");
    assert.ok(button && answer && textarea && hint);
    assert.equal(answer.hidden, true);
    assert.equal(button.disabled, true);
    assert.equal(hint.hidden, false, "a button that is greyed out has to say why");

    textarea.value = "A real attempt at an answer";
    textarea.dispatchEvent(new dom.window.Event("input"));
    assert.equal(button.disabled, false);
    assert.equal(hint.hidden, true);
    assert.equal(store.data.get("st4a:draft:r1"), "A real attempt at an answer");

    button.click();
    assert.equal(answer.hidden, false);
    assert.equal(button.hidden, true);
  });

  it("opens the button when the browser puts the learner's text back", () => {
    const dom = new JSDOM(`<!doctype html><body>
      <div class="reveal" id="r3" data-min-chars="5">
        <textarea></textarea><button type="button" data-reveal>Show</button><div class="reveal-answer">A</div>
      </div></body>`);
    mountReveals(dom.window.document);
    const textarea = dom.window.document.querySelector("textarea");
    const button = dom.window.document.querySelector<HTMLButtonElement>("button[data-reveal]");
    assert.ok(textarea && button);
    textarea.value = "Long enough"; // no event: browsers do this silently
    assert.equal(button.disabled, true);
    dom.window.dispatchEvent(new dom.window.Event("pageshow"));
    assert.equal(button.disabled, false);
  });

  it("restores a saved draft", () => {
    const dom = new JSDOM(`<!doctype html><body>
      <div class="reveal" id="r2" data-min-chars="5">
        <textarea></textarea><button type="button" data-reveal>Show</button><div class="reveal-answer">A</div>
      </div></body>`);
    const store = memoryStore();
    store.setItem("st4a:draft:r2", "Saved words");
    mountReveals(dom.window.document, store);
    assert.equal(dom.window.document.querySelector("textarea")?.value, "Saved words");
    assert.equal(dom.window.document.querySelector<HTMLButtonElement>("button[data-reveal]")?.disabled, false);
  });
});

describe("mountCopyButtons", () => {
  it("copies the exact text of the prompt", async () => {
    const dom = new JSDOM(`<!doctype html><body><div class="prompt"><pre>You are a tutor.\nAsk one question.</pre></div></body>`);
    const doc = dom.window.document;
    const copied: string[] = [];
    mountCopyButtons(doc, (text) => {
      copied.push(text);
      return Promise.resolve();
    });
    const button = doc.querySelector<HTMLButtonElement>(".copy-button");
    assert.ok(button);
    button.click();
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(copied, ["You are a tutor.\nAsk one question."]);
    assert.equal(button.textContent, "Copied");
    dom.window.close();
  });
});

describe("markCompletedLessons", () => {
  it("marks only the lessons whose quiz was completed", () => {
    const dom = new JSDOM(`<!doctype html><body>
      <li class="card" data-quiz-id="lesson-1"><span class="done-badge"></span></li>
      <li class="card" data-quiz-id="lesson-2"><span class="done-badge"></span></li>
    </body>`);
    const store = memoryStore();
    store.setItem(PROGRESS_KEY, JSON.stringify({ "lesson-1": { best: 3, total: 4, attempts: 2 } }));
    markCompletedLessons(dom.window.document, store);
    const cards = dom.window.document.querySelectorAll<HTMLElement>(".card");
    assert.equal(cards[0]?.dataset["done"], "true");
    assert.match(cards[0]?.textContent ?? "", /best 3 of 4/u);
    assert.equal(cards[1]?.dataset["done"], undefined);
  });
});
