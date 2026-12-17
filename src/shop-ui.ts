/**
 * The bike shop on the loop page: pick one change, and compare it with changing nothing.
 *
 * The chart shows one highlighted line against one grey line. A slider under it reads out any
 * day, by mouse, touch or keyboard, and a table holds the same numbers. Without JavaScript the
 * page shows a plain table of results instead.
 */
import { afterFieldsAreRestored } from "./restored.ts";
import { CHANGES, SHOP, changeById, simulate, sumUp, weekOf, type ChangeId, type ShopDay } from "./shop-model.ts";

const SVG = "http://www.w3.org/2000/svg";
const HEIGHT = 300;
const TOP = 14;
const BOTTOM = 40;
const LEFT = 34;
const Y_MAX = 130;

interface Frame {
  readonly width: number;
  readonly x: (day: number) => number;
  readonly y: (bikes: number) => number;
}

function frameFor(width: number): Frame {
  const right = width < 520 ? 10 : 108;
  const plot = width - LEFT - right;
  return {
    width,
    x: (day) => LEFT + (day / SHOP.days) * plot,
    y: (bikes) => TOP + (1 - bikes / Y_MAX) * (HEIGHT - TOP - BOTTOM),
  };
}

function svg(doc: Document, name: string, attributes: Record<string, string | number>, text?: string): SVGElement {
  const node = doc.createElementNS(SVG, name) as SVGElement;
  for (const [key, value] of Object.entries(attributes)) {
    node.setAttribute(key, typeof value === "number" ? String(Math.round(value * 10) / 10) : value);
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function pathOf(days: readonly ShopDay[], frame: Frame): string {
  const points = [{ day: 0, waiting: SHOP.waitingAtStart }, ...days];
  return points.map((point, index) => `${index === 0 ? "M" : "L"}${frame.x(point.day).toFixed(1)} ${frame.y(point.waiting).toFixed(1)}`).join("");
}

function drawChart(doc: Document, frame: Frame, base: readonly ShopDay[], chosen: readonly ShopDay[], name: string, day: number): SVGElement {
  const same = base === chosen;
  const chart = svg(doc, "svg", {
    class: "sim-chart",
    viewBox: `0 0 ${frame.width} ${HEIGHT}`,
    width: frame.width,
    height: HEIGHT,
    role: "img",
    "aria-label": `Line chart of bikes waiting over ${SHOP.days / 5} weeks. ${name}: ${sumUp(chosen)}${same ? "" : ` Change nothing: ${sumUp(base)}`}`,
  });
  const { x, y } = frame;
  const end = x(SHOP.days);

  chart.append(svg(doc, "rect", { class: "sim-busy", x: x(SHOP.busyFrom - 1), y: TOP, width: x(SHOP.busyTo) - x(SHOP.busyFrom - 1), height: y(0) - TOP }));
  for (const bikes of [0, 40, 80]) {
    chart.append(svg(doc, "line", { class: bikes === 0 ? "sim-axis" : "sim-grid", x1: LEFT, x2: end, y1: y(bikes), y2: y(bikes) }));
    chart.append(svg(doc, "text", { class: "sim-tick", x: LEFT - 6, y: y(bikes) + 4, "text-anchor": "end" }, String(bikes)));
  }
  chart.append(svg(doc, "line", { class: "sim-limit", x1: LEFT, x2: end, y1: y(SHOP.room), y2: y(SHOP.room) }));
  chart.append(svg(doc, "text", { class: "sim-tick", x: LEFT + 4, y: y(SHOP.room) - 5 }, `room for ${SHOP.room} bikes`));
  const narrow = frame.width < 520;
  for (let week = 0; week <= 20; week += narrow ? 10 : 4) {
    const anchor = narrow && week === 20 ? "end" : "middle";
    chart.append(svg(doc, "text", { class: "sim-tick", x: x(week * 5), y: y(0) + 17, "text-anchor": anchor }, week === 0 ? "now" : `week ${week}`));
  }
  chart.append(svg(doc, "text", { class: "sim-tick", x: (x(SHOP.busyFrom - 1) + x(SHOP.busyTo)) / 2, y: y(0) + 33, "text-anchor": "middle" }, "busy fortnight"));

  if (!same) {
    chart.append(svg(doc, "path", { class: "sim-line base", d: pathOf(base, frame) }));
  }
  chart.append(svg(doc, "path", { class: "sim-line chosen", d: pathOf(chosen, frame) }));

  chart.append(svg(doc, "line", { class: "sim-cross", x1: x(day), x2: x(day), y1: TOP, y2: y(0) }));
  const dots: [readonly ShopDay[], string][] = same ? [[chosen, "chosen"]] : [[base, "base"], [chosen, "chosen"]];
  for (const [days, kind] of dots) {
    const at = days[day - 1];
    if (at !== undefined) {
      chart.append(svg(doc, "circle", { class: `sim-dot ${kind}`, cx: x(day), cy: y(at.waiting), r: 4.5 }));
    }
  }

  // Names at the line ends, but only where they sit well apart. The key above the chart always has them.
  const endOf = (days: readonly ShopDay[]): number => y(days.at(-1)?.waiting ?? 0) + 4;
  if (!same && !narrow && Math.abs(endOf(base) - endOf(chosen)) >= 18) {
    chart.append(svg(doc, "text", { class: "sim-tick", x: end + 8, y: endOf(chosen) }, "your change"));
    chart.append(svg(doc, "text", { class: "sim-tick", x: end + 8, y: endOf(base) }, "change nothing"));
  }
  return chart;
}

function keyOf(doc: Document, names: readonly [chosen: string, base?: string]): HTMLLIElement[] {
  return names.map((name, index) => {
    const item = doc.createElement("li");
    item.className = index === 0 ? "chosen" : "base";
    item.textContent = name ?? "";
    return item;
  });
}

function tableOf(doc: Document, base: readonly ShopDay[], chosen: readonly ShopDay[], name: string): HTMLTableElement {
  const table = doc.createElement("table");
  const caption = table.createCaption();
  caption.textContent = `Bikes waiting at the end of the week. The shop has room for ${SHOP.room}.`;
  const head = table.createTHead().insertRow();
  for (const title of base === chosen ? ["Week", "Change nothing"] : ["Week", "Change nothing", name]) {
    const cell = doc.createElement("th");
    cell.scope = "col";
    cell.textContent = title;
    head.append(cell);
  }
  const body = table.createTBody();
  for (let week = 2; week <= 20; week += 2) {
    const row = body.insertRow();
    const label = doc.createElement("th");
    label.scope = "row";
    label.textContent = String(week);
    row.append(label);
    for (const days of base === chosen ? [base] : [base, chosen]) {
      row.insertCell().textContent = String(Math.round(days[week * 5 - 1]?.waiting ?? 0));
    }
  }
  return table;
}

export function readout(day: number, chosen: readonly ShopDay[], base: readonly ShopDay[]): string {
  const at = chosen[day - 1];
  const before = base[day - 1];
  if (at === undefined || before === undefined) {
    return "";
  }
  const first = `Week ${weekOf(day)}: ${Math.round(at.waiting)} bikes waiting and ${Math.round(at.calls)} calls a day.`;
  return chosen === base ? first : `${first} With no change: ${Math.round(before.waiting)} bikes and ${Math.round(before.calls)} calls.`;
}

export function mountShop(section: HTMLElement): void {
  const doc = section.ownerDocument;
  const base = simulate("nothing");
  const runs = new Map<ChangeId, readonly ShopDay[]>([["nothing", base]]);
  let current: ChangeId = "nothing";
  let day = 60;

  const choices = doc.createElement("fieldset");
  choices.className = "sim-choices";
  const legend = doc.createElement("legend");
  legend.textContent = "Make one change, starting on Monday";
  choices.append(legend);

  const title = doc.createElement("p");
  title.className = "sim-title";
  title.textContent = "Bikes waiting at the end of each day";
  const key = doc.createElement("ul");
  key.className = "sim-key";
  const holder = doc.createElement("div");
  holder.className = "sim-holder";
  const sliderLabel = doc.createElement("label");
  sliderLabel.className = "sim-slider";
  const slider = doc.createElement("input");
  slider.type = "range";
  slider.min = "1";
  slider.max = String(SHOP.days);
  slider.value = String(day);
  sliderLabel.append("Look at a day", slider);
  const reading = doc.createElement("p");
  reading.className = "sim-reading";
  const result = doc.createElement("div");
  result.className = "sim-result";
  result.setAttribute("role", "status");
  const details = doc.createElement("details");
  const summary = doc.createElement("summary");
  summary.textContent = "See the numbers as a table";
  const tableHolder = doc.createElement("div");
  tableHolder.className = "table-wrap";
  details.append(summary, tableHolder);

  const runOf = (id: ChangeId): readonly ShopDay[] => {
    const run = runs.get(id) ?? simulate(id);
    runs.set(id, run);
    return run;
  };
  const widthNow = (): number => Math.max(300, Math.round(holder.clientWidth || 640));

  const drawDay = (): void => {
    const change = changeById(current);
    const frame = frameFor(widthNow());
    holder.replaceChildren(drawChart(doc, frame, base, runOf(current), change.name, day));
    const text = readout(day, runOf(current), base);
    reading.textContent = text;
    slider.value = String(day);
    slider.setAttribute("aria-valuetext", text);
  };
  const drawAll = (): void => {
    const change = changeById(current);
    const run = runOf(current);
    const headline = doc.createElement("p");
    const strong = doc.createElement("strong");
    strong.textContent = `${change.name}. `;
    headline.append(strong, sumUp(run));
    const why = doc.createElement("p");
    why.textContent = change.why;
    const assumes = doc.createElement("p");
    assumes.className = "meta";
    assumes.textContent = `${change.rung === "none" ? "" : `Rung: ${change.rung}. `}The model assumes: ${change.assumes}`;
    result.replaceChildren(headline, why, assumes);
    tableHolder.replaceChildren(tableOf(doc, base, run, change.name));
    key.replaceChildren(...keyOf(doc, current === "nothing" ? [change.name] : [`Your change: ${change.name.toLowerCase()}`, "Change nothing"]));
    drawDay();
  };

  const inputs: HTMLInputElement[] = [];
  for (const change of CHANGES) {
    const label = doc.createElement("label");
    const input = doc.createElement("input");
    input.type = "radio";
    input.name = "sim-change";
    input.value = change.id;
    input.checked = change.id === current;
    inputs.push(input);
    input.addEventListener("change", () => {
      current = change.id;
      drawAll();
    });
    label.append(input, ` ${change.name}`);
    choices.append(label);
  }

  slider.addEventListener("input", () => {
    day = Number(slider.value);
    drawDay();
  });
  const follow = (event: PointerEvent): void => {
    const box = holder.getBoundingClientRect();
    const frame = frameFor(widthNow());
    const span = frame.x(SHOP.days) - frame.x(0);
    const at = Math.round(((event.clientX - box.left - frame.x(0)) / span) * SHOP.days);
    const next = Math.min(SHOP.days, Math.max(1, at));
    if (next !== day) {
      day = next;
      drawDay();
    }
  };
  holder.addEventListener("pointermove", follow);
  holder.addEventListener("pointerdown", follow);

  section.querySelector(".sim-fallback")?.remove();
  section.append(choices, title, key, holder, sliderLabel, reading, result, details);
  drawAll();
  afterFieldsAreRestored(doc, () => {
    current = CHANGES[inputs.findIndex((input) => input.checked)]?.id ?? current;
    day = Number(slider.value);
    drawAll();
  });

  const view = doc.defaultView;
  if (view !== null && "ResizeObserver" in view) {
    let width = widthNow();
    new view.ResizeObserver(() => {
      if (widthNow() !== width) {
        width = widthNow();
        drawDay();
      }
    }).observe(holder);
  }
}

export function mountAllShops(doc: Document): void {
  for (const section of doc.querySelectorAll<HTMLElement>("section.sim")) {
    mountShop(section);
  }
}
