/**
 * A text box that checks a handoff as you ask. Everything stays in the browser.
 *
 * A `section.handoff-check` holds a `<textarea>`, a `button[data-check]`, any number of
 * `button[data-example]` whose value is the id of an element with a ready-made handoff,
 * and an `[data-findings]` where the result goes. It starts hidden. An example takes the
 * place of the learner's own text, so a button to bring that text back appears with it.
 */
import { lintHandoff, verdict } from "./handoff-lint.ts";

export function mountHandoffCheck(section: HTMLElement): void {
  const doc = section.ownerDocument;
  const textarea = section.querySelector("textarea");
  const button = section.querySelector<HTMLButtonElement>("button[data-check]");
  const target = section.querySelector<HTMLElement>("[data-findings]");
  if (textarea === null || button === null || target === null) {
    return;
  }

  const check = (): void => {
    const findings = lintHandoff(textarea.value);
    const headline = doc.createElement("p");
    const strong = doc.createElement("strong");
    strong.textContent = verdict(findings);
    headline.append(strong);
    const list = doc.createElement("ul");
    list.className = "findings";
    for (const finding of findings) {
      const item = doc.createElement("li");
      item.dataset["good"] = String(finding.good);
      item.textContent = finding.good ? `Found: ${finding.message}` : finding.message;
      list.append(item);
    }
    target.replaceChildren(headline, ...(findings.length > 0 ? [list] : []));
  };

  const examples = [...section.querySelectorAll<HTMLButtonElement>("button[data-example]")];
  const textOf = (example: HTMLButtonElement): string =>
    (doc.getElementById(example.dataset["example"] ?? "")?.textContent ?? "").trim();

  let own = "";
  const restore = doc.createElement("button");
  restore.type = "button";
  restore.className = "button secondary";
  restore.dataset["restore"] = "";
  restore.textContent = "Bring my own text back";
  restore.hidden = true;
  examples.at(-1)?.after(restore);

  button.addEventListener("click", check);
  for (const example of examples) {
    example.addEventListener("click", () => {
      const current = textarea.value;
      if (current.trim() !== "" && !examples.some((other) => textOf(other) === current.trim())) {
        own = current;
        restore.hidden = false;
      }
      textarea.value = textOf(example);
      check();
    });
  }
  restore.addEventListener("click", () => {
    textarea.value = own;
    restore.hidden = true;
    check();
    textarea.focus();
  });
  section.hidden = false;
}

export function mountAllHandoffChecks(doc: Document): void {
  for (const section of doc.querySelectorAll<HTMLElement>("section.handoff-check")) {
    mountHandoffCheck(section);
  }
}
