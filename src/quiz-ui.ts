/**
 * Turns a `<section class="quiz">` that carries its questions as JSON into an
 * interactive retrieval-practice quiz with immediate feedback.
 */
import {
  createRng,
  parseQuiz,
  presentOptions,
  recordResult,
  scoreAnswers,
  type KeyValueStore,
  type QuizData,
  type QuizQuestion,
} from "./quiz-core.ts";

export interface MountOptions {
  /** Seed for the option shuffle. Defaults to a fresh random seed. */
  readonly seed?: number;
  /** Where to remember results. Leave out to disable persistence. */
  readonly store?: KeyValueStore;
}

function el<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  if (className !== undefined) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function readQuizData(root: HTMLElement): QuizData {
  const script = root.querySelector('script[type="application/json"]');
  if (script === null) {
    throw new Error("quiz: missing <script type=\"application/json\"> with the questions");
  }
  return parseQuiz(JSON.parse(script.textContent ?? ""));
}

export function mountQuiz(root: HTMLElement, options: MountOptions = {}): void {
  const doc = root.ownerDocument;
  const data = readQuizData(root);
  const rng = createRng(options.seed ?? Math.floor(Math.random() * 2 ** 32));

  root.querySelector(".quiz-fallback")?.remove();
  root.querySelector(".quiz-body")?.remove();

  const body = el(doc, "div", "quiz-body");
  root.append(body);

  const render = (): void => {
    body.replaceChildren();
    const firstAttempts: (boolean | undefined)[] = data.questions.map(() => undefined);

    const summary = el(doc, "div", "quiz-summary");
    summary.setAttribute("role", "status");
    summary.hidden = true;

    const finishIfDone = (): void => {
      if (firstAttempts.some((value) => value === undefined)) {
        return;
      }
      const result = scoreAnswers(firstAttempts.map((value) => value === true));
      if (options.store !== undefined) {
        recordResult(options.store, data.id, result);
      }
      const message = el(doc, "p");
      const strong = el(doc, "strong", undefined, `${result.correct} of ${result.total}`);
      message.append(strong, " right on the first try. ");
      message.append(
        result.correct === result.total
          ? "Come back in a few days and do it again: that is when it sticks."
          : "Read the explanations, then try again without looking.",
      );
      const retry = el(doc, "button", "button secondary", "Try again");
      retry.type = "button";
      retry.addEventListener("click", () => {
        render();
        const firstButton = body.querySelector<HTMLButtonElement>(".quiz-option");
        firstButton?.focus();
      });
      summary.replaceChildren(message, retry);
      summary.hidden = false;
      // Use the page's own constructor: the element may live in a different window (an iframe, or a test DOM).
      const EventConstructor = doc.defaultView?.CustomEvent ?? CustomEvent;
      root.dispatchEvent(new EventConstructor("quiz:complete", { bubbles: true, detail: { id: data.id, ...result } }));
    };

    data.questions.forEach((question: QuizQuestion, index: number) => {
      body.append(renderQuestion(doc, question, index, data.questions.length, rng, (correct) => {
        if (firstAttempts[index] === undefined) {
          firstAttempts[index] = correct;
        }
        finishIfDone();
      }));
    });

    body.append(summary);
  };

  render();
}

function renderQuestion(
  doc: Document,
  question: QuizQuestion,
  index: number,
  total: number,
  rng: () => number,
  onAnswer: (correct: boolean) => void,
): HTMLFieldSetElement {
  const fieldset = el(doc, "fieldset", "quiz-question");
  fieldset.dataset["questionId"] = question.id;

  const legend = el(doc, "legend");
  legend.append(el(doc, "span", "qnum", `Question ${index + 1} of ${total}`), question.prompt);
  fieldset.append(legend);

  const list = el(doc, "div", "quiz-options");
  const feedback = el(doc, "div", "quiz-feedback");
  feedback.setAttribute("role", "status");
  feedback.hidden = true;

  const presented = presentOptions(question, rng);
  const buttons: HTMLButtonElement[] = [];

  presented.forEach((option) => {
    const button = el(doc, "button", "quiz-option");
    button.type = "button";
    const mark = el(doc, "span", "mark");
    const label = el(doc, "span", "label", option.text);
    button.append(mark, label);
    button.dataset["correct"] = option.correct ? "true" : "false";
    buttons.push(button);

    button.addEventListener("click", () => {
      for (const other of buttons) {
        other.disabled = true;
        const otherMark = other.querySelector(".mark");
        if (other.dataset["correct"] === "true") {
          other.dataset["state"] = "correct";
          if (otherMark !== null) {
            otherMark.textContent = other === button ? "Correct:" : "Answer:";
          }
        } else if (other === button) {
          other.dataset["state"] = "wrong";
          if (otherMark !== null) {
            otherMark.textContent = "Not quite:";
          }
        }
      }
      feedback.dataset["result"] = option.correct ? "correct" : "wrong";
      feedback.replaceChildren(
        el(doc, "strong", undefined, option.correct ? "Correct." : "Not quite."),
        doc.createTextNode(question.why),
      );
      feedback.hidden = false;
      onAnswer(option.correct);
    });

    list.append(button);
  });

  fieldset.append(list, feedback);
  return fieldset;
}

/** Mount every quiz on the page. A broken quiz reports itself instead of breaking the rest. */
export function mountAllQuizzes(doc: Document, options: MountOptions = {}): void {
  for (const root of doc.querySelectorAll<HTMLElement>("section.quiz")) {
    try {
      mountQuiz(root, options);
    } catch (error) {
      const note = el(doc, "p", "quiz-fallback");
      note.textContent = `This quiz could not be loaded (${error instanceof Error ? error.message : "unknown error"}).`;
      root.append(note);
    }
  }
}
