/**
 * Sort a short list of things into groups, and see why straight after each choice.
 *
 * A `section.sorter` holds its data in a `<script type="application/json">` and a
 * `.sorter-fallback` that readers see when there is no JavaScript. Each item becomes a
 * group of radio buttons, so it works with a keyboard and with a screen reader.
 */

export interface SorterItem {
  readonly text: string;
  readonly answer: string;
  readonly why: string;
}

export interface SorterData {
  readonly id: string;
  readonly options: readonly { readonly id: string; readonly label: string }[];
  readonly items: readonly SorterItem[];
}

function fail(message: string): never {
  throw new Error(`Sorter data: ${message}`);
}

export function parseSorter(value: unknown): SorterData {
  const data = value as Partial<SorterData> | null;
  if (data === null || typeof data !== "object" || typeof data.id !== "string" || data.id === "") {
    fail("an id is missing");
  }
  const { id, options, items } = data as SorterData;
  if (!Array.isArray(options) || options.length < 2) {
    fail(`${id} needs at least two groups`);
  }
  if (!Array.isArray(items) || items.length === 0) {
    fail(`${id} has nothing to sort`);
  }
  const groups = new Set(options.map((option) => option.id));
  for (const item of items as readonly SorterItem[]) {
    if (!item.text || !item.why) {
      fail(`${id} has an item without a text or a reason`);
    }
    if (!groups.has(item.answer)) {
      fail(`${id}: "${item.answer}" is not one of the groups`);
    }
  }
  return { id, options, items };
}

export function scoreLine(right: number, answered: number, total: number): string {
  if (answered < total) {
    return `${answered} of ${total} sorted.`;
  }
  return right === total ? `All ${total} as we would sort them.` : `${right} of ${total} as we would sort them. Read the reasons for the others.`;
}

export function mountSorter(section: HTMLElement): void {
  const script = section.querySelector('script[type="application/json"]');
  if (script === null) {
    return;
  }
  const doc = section.ownerDocument;
  const data = parseSorter(JSON.parse(script.textContent ?? ""));
  const given = new Map<number, string>();

  const list = doc.createElement("ol");
  list.className = "sorter-items";
  const score = doc.createElement("p");
  score.className = "sorter-score";
  score.setAttribute("role", "status");

  data.items.forEach((item, index) => {
    const row = doc.createElement("li");
    const group = doc.createElement("fieldset");
    const legend = doc.createElement("legend");
    legend.textContent = item.text;
    group.append(legend);

    const reason = doc.createElement("p");
    reason.className = "sorter-why";
    reason.hidden = true;

    const choices = doc.createElement("div");
    choices.className = "sorter-choices";
    for (const option of data.options) {
      const label = doc.createElement("label");
      const input = doc.createElement("input");
      input.type = "radio";
      input.name = `${data.id}-${index}`;
      input.value = option.id;
      input.addEventListener("change", () => {
        given.set(index, option.id);
        const good = option.id === item.answer;
        row.dataset["state"] = good ? "right" : "other";
        const name = data.options.find((candidate) => candidate.id === item.answer)?.label ?? "";
        reason.textContent = good ? `Yes. ${item.why}` : `We would say: ${name}. ${item.why}`;
        reason.hidden = false;
        const right = data.items.filter((candidate, place) => given.get(place) === candidate.answer).length;
        score.textContent = scoreLine(right, given.size, data.items.length);
      });
      label.append(input, ` ${option.label}`);
      choices.append(label);
    }
    group.append(choices);
    row.append(group, reason);
    list.append(row);
  });

  score.textContent = scoreLine(0, 0, data.items.length);
  section.querySelector(".sorter-fallback")?.remove();
  section.append(list, score);
}

export function mountAllSorters(doc: Document): void {
  for (const section of doc.querySelectorAll<HTMLElement>("section.sorter")) {
    mountSorter(section);
  }
}
