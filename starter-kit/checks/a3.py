"""Assignment 3: do the three files agree with each other, and does the weekend work?"""
from __future__ import annotations

import re
import sys
from collections import Counter
from pathlib import Path

from .report import KIT, Report, minutes, plain, read, read_table, table_rows, times_in, without_hints, words

HOME = KIT / "a3-handoff"
DESIGN = HOME / "3-your-design"
RUNS = {"ONE": "1-one-agent", "THREE": "2-three-agents", "DESIGNED": "3-your-design"}
FILES = ("messages.csv", "warden-sheet.csv", "field-boards.md")
PARTS = ("goal", "what you are given", "what you may not decide", "what to hand back", "how you know it is done")
CONTRACTS = ("messages.md", "warden.md", "boards.md", "review.md")
COLUMNS = ("the decision", "which files need it", "who should make it", "what goes wrong")
BOOKING = ("booking", "name", "unit", "power", "dogs", "request")
MESSAGE_LIMIT = 50


# ---- Reading what a run produced ------------------------------------------------------------

def pitches_in(text: str) -> list[str]:
    return [f"{field}-{int(number):02}" for field, number in re.findall(r"\b([MOR])\s*-?\s*(\d{1,2})\b", text.upper())]


def pitch_code(text: str) -> str:
    return next(iter(pitches_in(text)), text.strip().upper())


def clock(text: str) -> str:
    value = minutes(text)
    return f"{value // 60:02}:{value % 60:02}" if value is not None else text.strip()


def dogs_with(booking: dict[str, str]) -> int:
    number = re.search(r"\d+", booking["dogs"])
    return int(number[0]) if number else int(plain(booking["dogs"]) in ("yes", "one", "a dog"))


def bookings_in(path: Path) -> dict[str, dict[str, str]]:
    rows = read_table(path) or []
    if lost := [column for column in BOOKING if any(column not in row for row in rows[:1])]:
        sys.exit(f"{path.parent.name}/{path.name} has lost its column {', '.join(lost)}. Copy the file again from the kit.")
    return {row["booking"].upper(): row for row in rows if row["booking"]}


Plan = dict[str, tuple[str, str]]  # booking -> pitch and time


class Weekend:
    """What one run told the guests, the warden and the people at the field boards."""

    def __init__(self, folder: Path) -> None:
        source = folder if (folder / "bookings.csv").exists() else HOME / "job"
        self.bookings = bookings_in(source / "bookings.csv")
        self.pitches = {row["pitch"]: row for row in read_table(HOME / "job" / "pitches.csv") or []}
        self.said: dict[str, Plan] = {}
        self.texts: dict[str, str] = {}
        self.notes: dict[str, str] = {}
        self.wrong_board: list[str] = []
        self.miscounted: dict[str, list[str]] = {}
        self.missing: list[str] = []
        for name in FILES:
            path = next((p for p in (folder / "out" / name, *folder.glob(f"*/out/{name}")) if p.exists()), None)
            if path is None:
                self.missing.append(name)
            elif name == "field-boards.md":
                self.said[name] = self.read_boards(read(path) or "")
            else:
                rows = read_table(path) or []
                self.read_plan(name, rows)
                if name == "messages.csv":
                    self.texts = {row["booking"].upper(): row.get("message", "") for row in rows if row.get("booking")}
                else:
                    self.notes = {row["booking"].upper(): row.get("note", "") for row in rows if row.get("booking")}

    def read_plan(self, name: str, rows: list[dict[str, str]]) -> None:
        rows = [row for row in rows if row.get("booking")]
        self.said[name] = {row["booking"].upper(): (pitch_code(row.get("pitch", "")), clock(row.get("arrive_at", ""))) for row in rows}
        self.count(name, [row["booking"].upper() for row in rows])

    def count(self, name: str, numbers: list[str]) -> None:
        """A guest who is listed twice gets two messages, and perhaps two pitches."""
        self.miscounted[name] = [f"{self.who(number)} is listed {times} times" for number, times in Counter(numbers).items()
                                 if times > 1 and number in self.bookings]
        self.miscounted[name] += [self.who(number) for number in dict.fromkeys(numbers) if number not in self.bookings]

    def read_boards(self, text: str) -> Plan:
        by_name = {row["name"].lower(): number for number, row in self.bookings.items()}
        found: Plan = {}
        listed: list[str] = []
        board = ""
        for line in text.splitlines():
            if heading := re.match(r"\s*#+\W*(?:the )?(\w+)", line, flags=re.I):
                board = heading[1]
                continue
            match = re.match(r"\s*[-*]\s*\**([MOR]-?\d{1,2})\**\s*:\s*\**([^,:*]+?)\**\s*,\s*(.+)$", line)
            if match and match[2].strip().lower() in by_name:
                name, pitch = match[2].strip(), pitch_code(match[1])
                listed.append(by_name[name.lower()])
                found[listed[-1]] = (pitch, clock(match[3].strip(" .*")))
                if board[:1].upper() != pitch[0]:
                    self.wrong_board.append(f"{name} has pitch {pitch}, and stands on the board {'for ' + board if board else 'without a heading'}")
        self.count("field-boards.md", listed)
        return found

    def who(self, number: str) -> str:
        return f"{number} {self.bookings.get(number, {}).get('name', '(no such booking)')}"

    def differ(self, first: str, second: str, index: int) -> list[str]:
        one, two = self.said.get(first), self.said.get(second)
        if one is None or two is None:
            return []
        return [number for number in self.bookings if one.get(number, ("", ""))[index] != two.get(number, ("", ""))[index]]

    def poor_messages(self) -> list[str]:
        """Messages whose own words leave out the pitch or the time, or that are too long to send."""
        problems = []
        for number, text in self.texts.items():
            pitch, time = self.said["messages.csv"][number]
            if pitch not in pitches_in(text):
                problems.append(f"{self.who(number)}: the text of the message does not say {pitch}")
            if minutes(time) not in times_in(text):
                problems.append(f"{self.who(number)}: the text of the message does not say {time}")
            if words(text) > MESSAGE_LIMIT:
                problems.append(f"{self.who(number)}: the message has {words(text)} words, and the limit is {MESSAGE_LIMIT}")
        return problems

    def broken_rules(self, name: str) -> list[str]:
        """Every way in which one file breaks the weekend's rules."""
        plan, problems = self.said.get(name, {}), list(self.miscounted.get(name, []))
        for number, booking in self.bookings.items():
            if number not in plan:
                problems.append(f"{self.who(number)} is left out")
                continue
            code, time = plan[number]
            pitch, who = self.pitches.get(code), self.who(number)
            if pitch is None:
                problems.append(f"{who}: there is no pitch {code or '(blank)'}")
                continue
            if dogs_with(booking) and pitch["dogs"] != "yes":
                problems.append(f"{who}: a dog on {code}")
            if booking["unit"] in ("large tent", "caravan") and pitch["size"] != "large":
                problems.append(f"{who}: a {booking['unit']} on {code}, a standard pitch")
            if booking["power"] == "yes" and pitch["power"] != "yes":
                problems.append(f"{who}: booked power, and {code} has none")
            if "step-free" in booking["request"] and pitch["step_free"] != "yes":
                problems.append(f"{who}: asked for step-free, and {code} is not")
            at, wish = minutes(time), re.search(r"(after|before) (\d\d:\d\d)", booking["request"])
            if at is None or at % 30 or not 900 <= at <= 1230:
                problems.append(f"{who}: {time or 'no time'} is not an arrival time")
            elif wish and at < (minutes(wish[2]) or 0) or "as early as" in booking["request"] and at > 900:
                problems.append(f"{who}: asked for {booking['request']!r}, and got {time}")
        shared = [code for code, count in Counter(code for code, _ in plan.values()).items() if count > 1]
        problems += [f"{code}: given to two bookings" for code in shared]
        busy = Counter(time for _, time in plan.values())
        problems += [f"{time}: {count} bookings at once" for time, count in sorted(busy.items()) if count > 3]
        return problems


# ---- Your design ----------------------------------------------------------------------------

def decided() -> Weekend | None:
    """The plan in decisions.csv, read in the same way as the three finished files."""
    rows = read_table(DESIGN / "decisions.csv")
    if rows is None:
        return None
    plan = Weekend(DESIGN)
    plan.read_plan("decisions.csv", rows)
    return plan


def disagreements(run: Weekend) -> list[str]:
    """One line for each booking that the three files, and the decisions, do not agree about."""
    sources = dict(run.said)
    if plan := decided():
        sources["decisions.csv"] = plan.said["decisions.csv"]
    lines = []
    for number in run.bookings:
        said = {name: sources[name].get(number, ("nothing", "no time")) for name in sources}
        if len(set(said.values())) > 1:
            lines.append(f"{run.who(number)}: " + "; ".join(f"{name} says {' at '.join(value)}" for name, value in said.items()))
    return lines


def everything_wrong(run: Weekend) -> list[str]:
    """What a script can see in the finished files: first where they disagree, then what each one gets wrong."""
    return (disagreements(run) + [f"{name}: {problem}" for name in FILES for problem in run.broken_rules(name)]
            + [f"field-boards.md: {problem}" for problem in run.wrong_board]
            + [f"messages.csv: {problem}" for problem in run.poor_messages()])


def quick_check(what: str) -> int:
    """For the agents in 3-your-design: one question, a short answer, PASS or FAIL."""
    if what == "decisions":
        plan = decided()
        problems = ["decisions.csv is not there"] if plan is None else plan.broken_rules("decisions.csv")
    else:
        run = Weekend(DESIGN)
        problems = [f"out/{name} is not there" for name in run.missing] or everything_wrong(run)
    for problem in problems:
        print(f"- {problem}")
    print("PASS" if not problems else f"FAIL: {len(problems)} to fix")
    return 1 if problems else 0


# ---- The report -----------------------------------------------------------------------------

def check_decision_map(report: Report) -> None:
    report.section("1. The map of decisions (work/decision-map.md)")
    rows = [row for row in table_rows(read(HOME / "work" / "decision-map.md") or "") if len(row) == 4 and any(row) and not plain(row[0]).startswith("example")]
    for place, row in enumerate(rows, start=1):
        if empty := [column for column, cell in zip(COLUMNS, row) if not cell]:
            report.todo(f"row {place}: still empty: {', '.join(empty)}")
    if len(rows) < 3:
        report.todo("list at least three decisions, which files need each one, and who should make it")
    elif all(all(row) for row in rows):
        report.ok(f"{len(rows)} decisions, each with the files that need it and who should make it")


def check_decisions(report: Report) -> None:
    report.section("2. Decisions made once (3-your-design/decisions.csv)")
    plan = decided()
    if plan is None:
        report.todo("not there yet: your lead agent writes it, with one row for each booking")
        return
    problems = plan.broken_rules("decisions.csv")
    for problem in problems[:6]:
        report.fix(problem)
    if not problems:
        report.ok(f"{len(plan.bookings)} bookings, and no rule is broken. It is safe to hand over")


def check_contracts(report: Report) -> None:
    report.section("3. Your plan and your handoffs (3-your-design)")
    check_plan(report)
    for name in CONTRACTS:
        text = read(DESIGN / "handoffs" / name)
        if text is None:
            report.todo(f"{name} is missing")
            continue
        text = without_hints(text)
        parts = {plain(title): body for title, body in re.findall(r"^##+ (.+?)\n(.*?)(?=^##+ |\Z)", text, flags=re.M | re.S)}
        empty = [part for part in PARTS if words(parts.get(part, "")) < 4]
        if len(empty) == len(PARTS):
            report.todo(f"{name}: not written yet")
        elif empty:
            report.todo(f"{name}: still empty: {', '.join(empty)}")
        elif "decisions.csv" not in text and name != "review.md":
            report.fix(f"{name}: never mentions decisions.csv. Where will this agent get the pitches from?")
        else:
            report.ok(f"{name}: all five parts are there")


def check_plan(report: Report) -> None:
    steps = re.split(r"^\d+\.\s", without_hints(read(DESIGN / "PLAN.md") or ""), flags=re.M)[1:]
    thin = [number for number, step in enumerate(steps, start=1) if words(re.sub(r"\*\*.*?\*\*", "", step)) < 6]
    if len(steps) < 4:
        report.todo("PLAN.md: at least four numbered steps for the lead agent")
    elif thin:
        report.todo(f"PLAN.md: still to write: step{'s' if len(thin) > 1 else ''} {', '.join(map(str, thin))}")
    else:
        report.ok(f"PLAN.md: {len(steps)} steps")


def check_runs(report: Report) -> dict[str, Weekend]:
    runs = {label: Weekend(HOME / folder) for label, folder in RUNS.items()}
    ready = {label: run for label, run in runs.items() if not run.missing}
    for label, run in runs.items():
        if run.missing:
            report.todo(f"{RUNS[label]}: still to come: {', '.join(run.missing)}")
    if not ready:
        return runs
    print(f"           {'':46}{'ONE':8}{'THREE':8}{'DESIGNED':8}")
    measures = {
        "guests told a pitch that the warden doesn't have": lambda w: len(w.differ("messages.csv", "warden-sheet.csv", 0)),
        "guests told a time that the warden doesn't have": lambda w: len(w.differ("messages.csv", "warden-sheet.csv", 1)),
        "names on the wrong board or pitch": lambda w: len(w.differ("field-boards.md", "warden-sheet.csv", 0)) + len(w.wrong_board),
        "weekend rules broken, all files together": lambda w: sum(len(w.broken_rules(name)) for name in FILES),
        "messages with a fault in their own words": lambda w: len(w.poor_messages()),
    }
    for text, count in measures.items():
        cells = [str(count(runs[label])) if label in ready else "-" for label in RUNS]
        print(f"           {text:50}{cells[0]:8}{cells[1]:8}{cells[2]:8}")
    return runs


def check_design(report: Report, run: Weekend) -> None:
    if run.missing:
        return
    problems = everything_wrong(run)
    for problem in problems[:8]:
        report.fix(problem)
    if len(problems) > 8:
        report.note(f"... and {len(problems) - 8} more")
    if not problems:
        report.ok("your design: the three files agree, and no rule is broken")


def check_change(report: Report, run: Weekend) -> None:
    report.section("5. The late change: Mensah is bringing a dog")
    before = bookings_in(HOME / "job" / "bookings.csv")
    late = [number for number, booking in run.bookings.items() if dogs_with(booking) and number in before and not dogs_with(before[number])]
    if not late:
        report.todo("when your design works, set dogs to 1 for Q113 in 3-your-design/bookings.csv and carry it through")
        return
    if run.missing:
        report.todo("the three files are not all there yet")
        return
    for number in late:
        name = run.bookings[number]["name"]
        if wrong := [file for file in FILES if not run.said[file].get(number, ("", ""))[0].startswith("M-")]:
            report.fix(f"{name}'s dog is not in the Meadow yet, according to: {', '.join(wrong)}")
        elif everything_wrong(run):
            report.fix(f"{name}'s dog is in the Meadow, and part 4 lists what is wrong now")
        else:
            report.ok("the change reached every file, and they still agree")
        if "dog" not in run.notes.get(number, "").lower():
            report.note(f"Callum's note for {name} does not mention a dog. Would he want to know?")


def check_recommendation(report: Report) -> None:
    report.section("6. Your recommendation (work/recommendation.md)")
    text = without_hints(read(HOME / "work" / "recommendation.md") or "")
    cells = [cell for row in table_rows(text) if len(row) == 4 for cell in row[1:]]
    if not cells or "" in cells:
        report.todo(f"fill in the table: {cells.count('') or 'all'} cells are still empty")
    else:
        report.ok("the table is filled in")
    seen, advice = (re.search(rf"^## {title}[^\n]*\n(.*?)(?=^## |\Z)", text, flags=re.M | re.S) for title in ("What I saw", "My advice"))
    if words(seen[1] if seen else "") < 15:
        report.todo("say what you found in the finished files that the script did not")
    else:
        report.ok("you read some of the finished files yourself")
    written = words(advice[1] if advice else "")
    if written < 150:
        report.todo(f"your advice has {written} words. Compare the three ways, and advise Ines in 200 to 300 words")
    else:
        report.ok(f"your advice has {written} words" + (". Ines asked for 300 at most" if written > 330 else ""))


def main(_: list[str]) -> int:
    report = Report("Assignment 3: design the handoff")
    check_decision_map(report)
    check_decisions(report)
    check_contracts(report)
    report.section("4. Three ways of doing the same job")
    runs = check_runs(report)
    check_design(report, runs["DESIGNED"])
    check_change(report, runs["DESIGNED"])
    check_recommendation(report)
    return report.finish()
