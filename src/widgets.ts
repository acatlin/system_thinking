/**
 * Small progressive enhancements: think-then-reveal exercises, copy buttons
 * for prompts, and "done" badges on the home page. Each works on plain HTML
 * that is still readable with JavaScript turned off.
 */
import { readProgress, type KeyValueStore } from "./quiz-core.ts";
import { afterFieldsAreRestored } from "./restored.ts";

/**
 * Think first, then reveal. A `.reveal` block holds an optional `<textarea>`,
 * a `<button data-reveal>` and a `.reveal-answer` that starts hidden. When the
 * block sets `data-min-chars`, the button stays disabled until the learner has
 * written that much: producing an answer before seeing one is the point. A
 * `.reveal-hint` says so for as long as the button is disabled.
 */
export function mountReveals(doc: Document, store?: KeyValueStore): void {
  for (const block of doc.querySelectorAll<HTMLElement>(".reveal")) {
    const button = block.querySelector<HTMLButtonElement>("button[data-reveal]");
    const answer = block.querySelector<HTMLElement>(".reveal-answer");
    if (button === null || answer === null) {
      continue;
    }
    const hint = block.querySelector<HTMLElement>(".reveal-hint");
    const textarea = block.querySelector<HTMLTextAreaElement>("textarea");
    const minChars = Number.parseInt(block.dataset["minChars"] ?? "0", 10) || 0;
    const storageKey = block.id === "" ? undefined : `st4a:draft:${block.id}`;

    answer.hidden = true;
    button.hidden = false;

    const refresh = (): void => {
      const written = textarea?.value.trim().length ?? 0;
      button.disabled = textarea !== null && written < minChars;
      if (hint !== null) {
        hint.hidden = !button.disabled;
      }
    };

    if (textarea !== null) {
      if (storageKey !== undefined && store !== undefined) {
        try {
          const saved = store.getItem(storageKey);
          if (saved !== null) {
            textarea.value = saved;
          }
        } catch {
          // Storage is optional.
        }
      }
      textarea.addEventListener("input", () => {
        refresh();
        if (storageKey !== undefined && store !== undefined) {
          try {
            store.setItem(storageKey, textarea.value);
          } catch {
            // Storage is optional.
          }
        }
      });
    }

    button.addEventListener("click", () => {
      answer.hidden = false;
      button.hidden = true;
      answer.setAttribute("tabindex", "-1");
      answer.focus();
    });

    refresh();
    afterFieldsAreRestored(doc, refresh);
  }
}

/** Add a Copy button to every `.prompt` block; it copies the text of its `<pre>`. */
export function mountCopyButtons(doc: Document, writeText: (text: string) => Promise<void>): void {
  for (const block of doc.querySelectorAll<HTMLElement>(".prompt")) {
    const pre = block.querySelector("pre");
    if (pre === null || block.querySelector(".copy-button") !== null) {
      continue;
    }
    const button = doc.createElement("button");
    button.type = "button";
    button.className = "copy-button";
    button.textContent = "Copy";
    button.addEventListener("click", () => {
      writeText(pre.textContent ?? "").then(
        () => {
          button.textContent = "Copied";
        },
        () => {
          button.textContent = "Select the text and copy it";
        },
      );
      const view = doc.defaultView;
      view?.setTimeout(() => {
        button.textContent = "Copy";
      }, 2500);
    });
    block.prepend(button);
  }
}

/** Mark lesson cards whose quiz has been completed at least once. */
export function markCompletedLessons(doc: Document, store: KeyValueStore): void {
  const progress = readProgress(store);
  for (const card of doc.querySelectorAll<HTMLElement>("[data-quiz-id]")) {
    const entry = progress[card.dataset["quizId"] ?? ""];
    if (entry === undefined) {
      continue;
    }
    card.dataset["done"] = "true";
    const badge = card.querySelector(".done-badge");
    if (badge !== null) {
      badge.textContent = `Quiz done: best ${entry.best} of ${entry.total}`;
    }
  }
}
