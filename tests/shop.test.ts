/**
 * The bike shop model. The loop page, the deck and the class notes all describe what these
 * runs do, so the claims are pinned here: if a number changes, the words must change too.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { JSDOM } from "jsdom";
import { ROOT } from "../scripts/site-files.ts";
import { CHANGES, GUESSES, SHOP, changeById, outcomeOf, simulate, sumUp, weekOf, type ChangeId } from "../src/shop-model.ts";
import { mountShop, readout } from "../src/shop-ui.ts";

const outcome = (id: ChangeId) => outcomeOf(simulate(id));

describe("the bike shop model", () => {
  it("never loses or invents a bike", () => {
    for (const { id } of CHANGES) {
      let waiting: number = SHOP.waitingAtStart;
      let turnedAway = 0;
      for (const day of simulate(id)) {
        const incoming = day.day >= SHOP.busyFrom && day.day <= SHOP.busyTo ? SHOP.newPerBusyDay : SHOP.newPerDay;
        const expected = waiting + incoming - (day.turnedAway - turnedAway) - day.finished;
        assert.ok(Math.abs(expected - day.waiting) < 1e-9, `${id}, day ${day.day}: ${expected} is not ${day.waiting}`);
        assert.ok(day.waiting >= 0 && day.waiting <= SHOP.room, `${id}, day ${day.day}: ${day.waiting} bikes`);
        assert.ok(day.late >= 0 && day.calls >= 0 && day.finished >= 0);
        waiting = day.waiting;
        turnedAway = day.turnedAway;
      }
    }
  });

  it("starts where the class demonstration ends: 31 late bikes and about 13 calls a day", () => {
    const first = simulate("nothing")[0];
    assert.equal(first?.late, 31);
    assert.ok(Math.abs((first?.calls ?? 0) * 5 - 64) < 2, "about 64 calls a week");
  });

  it("changing nothing fills the shop in the busy fortnight", () => {
    const { fullOn, end } = outcome("nothing");
    assert.ok(fullOn !== undefined && fullOn >= SHOP.busyFrom && fullOn <= SHOP.busyTo, `full on day ${fullOn}`);
    assert.ok(end.calls > 25);
  });

  it("changing nothing is a loop that feeds itself: the pile grows before any busy spell", () => {
    const days = simulate("nothing");
    assert.ok((days[39]?.waiting ?? 0) > SHOP.waitingAtStart + 15);
  });

  it("faster calls buy a few days and no more", () => {
    const base = outcome("nothing");
    const faster = outcome("faster");
    assert.ok(faster.fullOn !== undefined && base.fullOn !== undefined);
    assert.ok(faster.fullOn - base.fullOn <= 5, `${faster.fullOn - base.fullOn} days`);
    assert.ok(faster.end.turnedAway < base.end.turnedAway);
  });

  it("the status page makes the pile grow faster than doing nothing", () => {
    const base = simulate("nothing");
    const page = simulate("page");
    assert.ok((page[39]?.waiting ?? 0) > (base[39]?.waiting ?? 0) + 10);
    assert.ok((outcome("page").fullOn ?? 999) < (outcome("nothing").fullOn ?? 0));
    assert.ok((page[0]?.calls ?? 0) < (base[0]?.calls ?? 0), "it does stop some calls at first");
  });

  it("a third mechanic almost clears the pile in two weeks, and then it comes back", () => {
    const days = simulate("mechanic");
    const { growing, fullOn } = outcomeOf(days);
    assert.ok((days[9]?.waiting ?? 99) < 8, `${days[9]?.waiting} bikes after two weeks`);
    assert.ok((days[19]?.waiting ?? 99) < 1);
    assert.equal(growing, true);
    assert.equal(fullOn, undefined);
    assert.ok((days.at(-1)?.waiting ?? 0) > 100);
  });

  it("telling customers first shrinks the pile, before and after the busy fortnight", () => {
    const days = simulate("tell");
    const { growing, fullOn } = outcomeOf(days);
    assert.equal(fullOn, undefined);
    assert.equal(growing, false);
    assert.ok((days[39]?.waiting ?? 99) < SHOP.waitingAtStart / 2);
    assert.ok((days[99]?.waiting ?? 99) < (days[49]?.waiting ?? 0) - 20);
  });

  it("an honest promise holds the pile down, more slowly", () => {
    const promise = outcome("promise");
    assert.equal(promise.fullOn, undefined);
    assert.equal(promise.growing, false);
    assert.ok(promise.end.waiting > outcome("tell").end.waiting);
  });

  it("an honest promise needs a new day for the customers who are already waiting, too", () => {
    const days = simulate("promise", { ...GUESSES, newDayForAll: false });
    const { growing, lowest, end } = outcomeOf(days);
    assert.equal(growing, true);
    assert.ok(lowest.day <= SHOP.busyFrom && end.waiting > (days[SHOP.busyTo - 1]?.waiting ?? 0) - 5, "it grows again after the busy fortnight");
    assert.match(changeById("promise").assumes, new RegExp(`the ${SHOP.waitingAtStart} customers who are already waiting get a new day too`, "u"));
  });

  it("does not count customers who were turned away as bikes in the shop", () => {
    const days = simulate("nothing");
    const wanted = (day: number): number => (day >= SHOP.busyFrom && day <= SHOP.busyTo ? SHOP.newPerBusyDay : SHOP.newPerDay);
    const taken = days.map((day, index) => wanted(day.day) - (day.turnedAway - (days[index - 1]?.turnedAway ?? 0)));
    for (const day of [48, 60, 100]) {
      const inTime = taken.slice(day - 1 - SHOP.promiseDays, day - 1).reduce((sum, count) => sum + count, 0);
      assert.ok(Math.abs((days[day - 2]?.waiting ?? 0) - inTime - (days[day - 1]?.late ?? 0)) < 1e-9, `day ${day}`);
    }
  });

  it("a status page that costs nothing to keep up still fills the shop", () => {
    const { fullOn } = outcomeOf(simulate("page", { ...GUESSES, pageMinutes: 0 }));
    assert.ok(fullOn !== undefined && fullOn <= SHOP.busyTo, `full on day ${fullOn}`);
  });

  it("a status page helps a little below about a minute and a half for each bike, and the shop fills up whatever it costs", () => {
    const at = (pageMinutes: number) => outcomeOf(simulate("page", { ...GUESSES, pageMinutes }));
    const nothing = outcome("nothing");
    assert.ok(at(1.5).end.turnedAway < nothing.end.turnedAway, "just under the line, it is better than nothing");
    assert.ok(at(1.75).end.turnedAway > nothing.end.turnedAway, "just over the line, it is worse");
    for (const minutes of [0, 1, 1.5, 2, 4]) {
      assert.notEqual(at(minutes).fullOn, undefined, `${minutes} minutes for each bike`);
    }
  });

  it("telling customers works while about a third of them or fewer still phone", () => {
    const at = (stillPhone: number) => outcomeOf(simulate("tell", { ...GUESSES, stillPhone }));
    assert.equal(at(0.33).growing, false);
    assert.equal(at(0.33).fullOn, undefined);
    assert.equal(at(0.4).growing, true);
    assert.notEqual(at(0.5).fullOn, undefined);
  });

  it("refuses a change that it does not know", () => {
    assert.throws(() => changeById("magic"), /no change called "magic"/u);
  });

  it("sums a run up in words that match the numbers", () => {
    const { fullOn, end } = outcome("nothing");
    const text = sumUp(simulate("nothing"));
    assert.match(text, new RegExp(`full in week ${weekOf(fullOn ?? 0)}\\.`, "u"));
    assert.match(text, new RegExp(`turned away ${Math.round(end.turnedAway)} customers`, "u"));
    assert.match(sumUp(simulate("tell")), /never full.*shrinking/u);
    assert.match(sumUp(simulate("mechanic")), /never full.*growing/u);
  });
});

describe("what the loop page says about the shop", () => {
  const document = new JSDOM(readFileSync(join(ROOT, "loop.html"), "utf8")).window.document;

  it("shows the model's own results to readers without JavaScript", () => {
    const rows = [...document.querySelectorAll<HTMLElement>("#shop-results tbody tr")];
    assert.deepEqual(rows.map((row) => row.dataset["change"]), CHANGES.map((change) => change.id));
    for (const row of rows) {
      const change = changeById(row.dataset["change"] ?? "");
      const days = simulate(change.id);
      const expected = [days[39]?.waiting, days[99]?.waiting, days[99]?.turnedAway].map((value) => Math.round(value ?? Number.NaN));
      assert.equal(row.querySelector("th")?.textContent, change.name);
      assert.deepEqual([...row.querySelectorAll("td")].map((cell) => Number(cell.textContent)), expected, change.name);
    }
  });

  it("gives the right size for the first day and for the first eight weeks", () => {
    const days = simulate("nothing");
    const text = (document.querySelector("main")?.textContent ?? "").replace(/\s+/gu, " ");
    assert.match(text, new RegExp(`${days[0]?.finished.toFixed(1)} a day`, "u"));
    const steady = Math.round(40 * Number((SHOP.newPerDay - (days[0]?.finished ?? 0)).toFixed(1)));
    const grown = Math.round((days[39]?.waiting ?? 0) - SHOP.waitingAtStart);
    assert.match(text, new RegExp(`After eight weeks there are ${grown} more bikes on the floor, and not ${steady}`, "u"));
    assert.equal((outcome("faster").fullOn ?? 0) - (outcome("nothing").fullOn ?? 0), 2, "the page says that faster calls buy two days");
    assert.match(text, new RegExp(`the ${SHOP.waitingAtStart} customers who are already waiting get a new day too`, "u"));
  });
});

describe("the bike shop on the page", () => {
  const html = '<!doctype html><html lang="en"><body><section class="sim"><div class="sim-fallback">A table</div></section></body></html>';

  function setUp(): { section: HTMLElement; view: JSDOM["window"] } {
    const dom = new JSDOM(html);
    const section = dom.window.document.querySelector<HTMLElement>("section.sim");
    assert.ok(section);
    mountShop(section);
    return { section, view: dom.window };
  }

  it("replaces the fallback with six choices, a named chart, a slider and a table", () => {
    const { section } = setUp();
    assert.equal(section.querySelector(".sim-fallback"), null);
    assert.equal(section.querySelectorAll('input[type="radio"]').length, CHANGES.length);
    const chart = section.querySelector("svg");
    assert.equal(chart?.getAttribute("role"), "img");
    assert.match(chart?.getAttribute("aria-label") ?? "", /full in week/u);
    assert.ok(section.querySelector('input[type="range"]'));
    assert.equal(section.querySelectorAll("details tbody tr").length, 10);
  });

  it("draws one line for no change, and two when a change is chosen", () => {
    const { section, view } = setUp();
    assert.equal(section.querySelectorAll("path.sim-line").length, 1);
    const tell = section.querySelector<HTMLInputElement>('input[value="tell"]');
    assert.ok(tell);
    tell.checked = true;
    tell.dispatchEvent(new view.Event("change"));
    assert.equal(section.querySelectorAll("path.sim-line").length, 2);
    assert.match(section.querySelector(".sim-result")?.textContent ?? "", /Tell customers before they ask/u);
    assert.equal(section.querySelectorAll("details thead th").length, 3);
  });

  it("reads out the day on the slider, in words", () => {
    const { section, view } = setUp();
    const slider = section.querySelector<HTMLInputElement>('input[type="range"]');
    assert.ok(slider);
    slider.value = "10";
    slider.dispatchEvent(new view.Event("input"));
    assert.match(section.querySelector(".sim-reading")?.textContent ?? "", /^Week 2: \d+ bikes waiting/u);
    assert.equal(slider.getAttribute("aria-valuetext"), section.querySelector(".sim-reading")?.textContent);
  });

  it("catches up with choices that the browser puts back when the reader returns", () => {
    const { section, view } = setUp();
    const page = section.querySelector<HTMLInputElement>('input[value="page"]');
    const slider = section.querySelector<HTMLInputElement>('input[type="range"]');
    assert.ok(page && slider);
    page.checked = true; // no event: browsers do this silently
    slider.value = "20";
    view.dispatchEvent(new view.Event("pageshow"));
    assert.match(section.querySelector(".sim-result")?.textContent ?? "", /^Build the status page\./u);
    assert.match(section.querySelector(".sim-reading")?.textContent ?? "", /^Week 4:/u);
  });

  it("compares with no change only when there is something to compare", () => {
    const base = simulate("nothing");
    assert.doesNotMatch(readout(50, base, base), /With no change/u);
    assert.match(readout(50, simulate("tell"), base), /With no change/u);
    assert.equal(readout(1000, base, base), "");
  });
});
