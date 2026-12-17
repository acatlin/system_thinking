/**
 * Spokewell, an invented bike repair shop, as one pile with a flow in and a flow out.
 *
 * The run starts on the evening of Friday 8 October 2027, where the class demonstration
 * ends: 58 bikes are waiting and 31 of them are past the date that the customer was given.
 * Every number is invented. The model is there to compare changes, not to predict a shop.
 *
 * Each working day:
 *   late bikes  = waiting bikes that arrived longer ago than the promise
 *   calls       = calls about other things + ready bikes + late bikes
 *   bench time  = the mechanics' minutes - minutes lost to calls - minutes spent on extra work
 *   waiting     = waiting + new bikes - bikes finished
 */

export type ChangeId = "nothing" | "faster" | "page" | "mechanic" | "tell" | "promise";

export interface Change {
  readonly id: ChangeId;
  readonly name: string;
  /** The rung of the ladder, as the loop page explains it. */
  readonly rung: "none" | "numbers" | "information" | "rules";
  /** What the model assumes when this change is made. */
  readonly assumes: string;
  /** Why the line goes where it goes. */
  readonly why: string;
}

export interface ShopDay {
  readonly day: number;
  /** Unfinished bikes in the shop when it closes. */
  readonly waiting: number;
  /** Unfinished bikes past their promised date when it opens. */
  readonly late: number;
  readonly calls: number;
  readonly finished: number;
  /** Customers turned away so far, because there was no room. */
  readonly turnedAway: number;
}

export interface Outcome {
  readonly end: ShopDay;
  /** The first day on which the shop had no room, if that day came. */
  readonly fullOn: number | undefined;
  readonly lowest: ShopDay;
  /** Is the pile still growing over the last ten days? */
  readonly growing: boolean;
}

export const SHOP = {
  days: 100,
  waitingAtStart: 58,
  room: 120,
  newPerDay: 9,
  busyFrom: 41,
  busyTo: 50,
  newPerBusyDay: 16,
  benchMinutes: 760, // two mechanics, 380 minutes each
  minutesPerRepair: 75,
  minutesPerCall: 8,
  promiseDays: 3,
  otherCalls: 2.4,
  callsPerReadyBike: 0.2,
  callsPerLateBike: 0.29,
} as const;

export const CHANGES: readonly Change[] = [
  {
    id: "nothing",
    name: "Change nothing",
    rung: "none",
    assumes: "Nine bikes come in each day. Each call costs a mechanic eight minutes.",
    why: "Late bikes make calls. Calls take the mechanics off the bench. The bench falls further behind, and more bikes are late.",
  },
  {
    id: "faster",
    name: "Answer each call a minute faster",
    rung: "numbers",
    assumes: "A call costs seven minutes and not eight.",
    why: "You turned a dial. The same loop still runs, a little more slowly.",
  },
  {
    id: "page",
    name: "Build the status page",
    rung: "information",
    assumes: "Nobody phones about a bike that is ready. The mechanics spend four minutes on each bike to keep the page up to date.",
    why: "A good rung, pushed the wrong way. The page stops the few calls about ready bikes, and it takes more time from the bench than it gives back. Below about a minute and a half for each bike it would help a little, and the shop would still fill up.",
  },
  {
    id: "mechanic",
    name: "Hire a third mechanic for two weeks",
    rung: "numbers",
    assumes: "Half as much bench time again, for ten working days.",
    why: "In two weeks the pile is almost gone, and the calls go with it. Then the busy fortnight comes and the same loop starts again, because nothing in it has changed.",
  },
  {
    id: "tell",
    name: "Tell customers before they ask",
    rung: "information",
    assumes: "One in ten of the customers who are told still phones. The messages come from the plan that the mechanics already write.",
    why: "A late bike no longer makes a call, so the loop is cut. The pile shrinks by itself, and it shrinks again after the busy fortnight.",
  },
  {
    id: "promise",
    name: "Promise a day that the plan can keep",
    rung: "rules",
    assumes: "The shop promises eight days and not three, and the 58 customers who are already waiting get a new day too. The work stays the same. The model leaves out customers who will not wait eight days.",
    why: "A bike is late only when it breaks a promise. A promise that the shop can keep makes fewer late bikes, and so fewer calls.",
  },
];

export function changeById(id: string): Change {
  const found = CHANGES.find((change) => change.id === id);
  if (found === undefined) {
    throw new Error(`There is no change called "${id}".`);
  }
  return found;
}

/** The guesses that the results lean on most, so that the tests can try other values. */
export interface Guesses {
  /** Share of the customers who are told, and who phone all the same. */
  readonly stillPhone: number;
  /** Minutes that the mechanics spend on each bike to keep the status page true. */
  readonly pageMinutes: number;
  /** When the promise changes: do the customers who are already waiting get a new day too? */
  readonly newDayForAll: boolean;
}

export const GUESSES: Guesses = { stillPhone: 0.1, pageMinutes: 4, newDayForAll: true };

export function simulate(id: ChangeId, { stillPhone, pageMinutes, newDayForAll }: Guesses = GUESSES): ShopDay[] {
  const minutesPerCall = id === "faster" ? 7 : SHOP.minutesPerCall;
  const promiseDays = id === "promise" ? 8 : SHOP.promiseDays;
  const oldPromiseDays = newDayForAll ? promiseDays : SHOP.promiseDays;
  const updateMinutesPerBike = id === "page" ? pageMinutes : 0;
  const share = id === "tell" ? stillPhone : 1;
  const callsPerReadyBike = id === "page" ? 0 : SHOP.callsPerReadyBike * share;
  const callsPerLateBike = SHOP.callsPerLateBike * share;

  const days: ShopDay[] = [];
  const arrivals: number[] = [];
  let waiting: number = SHOP.waitingAtStart;
  let old: number = SHOP.waitingAtStart; // the bikes that were there before day 1; they are finished first
  let finished = 8.2; // what the mechanics managed each day in the week before
  let turnedAway = 0;

  for (let day = 1; day <= SHOP.days; day += 1) {
    const oldInTime = SHOP.newPerDay * Math.max(0, oldPromiseDays - (day - 1));
    const newInTime = arrivals.slice(-promiseDays).reduce((sum, count) => sum + count, 0);
    const late = Math.max(0, old - oldInTime) + Math.max(0, waiting - old - newInTime);
    const calls = SHOP.otherCalls + callsPerReadyBike * finished + callsPerLateBike * late;
    const extraMinutes = id === "mechanic" && day <= 10 ? SHOP.benchMinutes / 2 : 0;
    const bench = SHOP.benchMinutes + extraMinutes - calls * minutesPerCall - updateMinutesPerBike * finished;

    const wanted = day >= SHOP.busyFrom && day <= SHOP.busyTo ? SHOP.newPerBusyDay : SHOP.newPerDay;
    const incoming = Math.min(wanted, SHOP.room - waiting);
    arrivals.push(incoming);
    turnedAway += wanted - incoming;
    waiting += incoming;
    finished = Math.min(waiting, Math.max(0, bench / SHOP.minutesPerRepair));
    waiting -= finished;
    old = Math.max(0, old - finished);
    days.push({ day, waiting, late, calls, finished, turnedAway });
  }
  return days;
}

export function outcomeOf(days: readonly ShopDay[]): Outcome {
  const end = days.at(-1);
  const tenBefore = days.at(-11);
  if (end === undefined || tenBefore === undefined) {
    throw new Error("The run is too short to sum up.");
  }
  return {
    end,
    fullOn: days.find((day) => day.turnedAway > 0)?.day,
    lowest: days.reduce((low, day) => (day.waiting < low.waiting ? day : low)),
    growing: end.waiting > tenBefore.waiting + 0.5,
  };
}

export function weekOf(day: number): number {
  return Math.max(1, Math.ceil(day / 5));
}

/** Two or three plain sentences about a run, for the page and for a screen reader. */
export function sumUp(days: readonly ShopDay[]): string {
  const { end, fullOn, growing } = outcomeOf(days);
  const waiting = Math.round(end.waiting);
  if (fullOn !== undefined) {
    return (
      `The shop is full in week ${weekOf(fullOn)}. By week ${weekOf(end.day)} it has turned away ` +
      `${Math.round(end.turnedAway)} customers, and the phone rings ${Math.round(end.calls)} times a day.`
    );
  }
  const direction = growing ? "and the pile is growing" : "and the pile is shrinking";
  return `The shop is never full. In week ${weekOf(end.day)}, ${waiting} bikes are waiting, ${direction}. The phone rings ${Math.round(end.calls)} times a day.`;
}
