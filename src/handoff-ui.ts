/**
 * A text box that checks a handoff as you ask. Everything stays in the browser.
 *
 * A `section.handoff-check` holds a `<textarea>`, a `button[data-check]`, any number of
 * `button[data-example]` whose value is the id of an element with a ready-made handoff,
 * and an `[data-findings]` where the result goes. It starts hidden.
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

  button.addEventListener("click", check);
  for (const example of section.querySelectorAll<HTMLButtonElement>("button[data-example]")) {
    example.addEventListener("click", () => {
      const source = doc.getElementById(example.dataset["example"] ?? "");
      textarea.value = (source?.textContent ?? "").trim();
      check();
    });
  }
  section.hidden = false;
}

export function mountAllHandoffChecks(doc: Document): void {
  for (const section of doc.querySelectorAll<HTMLElement>("section.handoff-check")) {
    mountHandoffCheck(section);
  }
}
