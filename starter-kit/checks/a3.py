"""Assignment 3: do the three files agree with each other, and does the weekend work?"""
from __future__ import annotations

import csv
import io
import re
from collections import Counter
from pathlib import Path

from .report import KIT, Report, minutes, read, table_rows, words

HOME = KIT / "a3-handoff"
RUNS = {"ONE": "1-one-agent", "THREE": "2-three-agents", "DESIGNED": "3-your-design"}
FILES = ("messages.csv", "warden-sheet.csv", "field-boards.md")
PARTS = ("goal", "what you are given", "what you may not decide", "what to hand back", "how you know it is done")
CONTRACTS = ("messages.md", "warden.md", "boards.md", "review.md")
LATE = "Q113"  # Mensah, in the late change


def rows_of(path: Path) -> list[dict[str, str]] | None:
    text = read(path)
    if text is None:
        return None
    text = re.sub(r"^```\w*\n|\n```\s*$", "", text.strip())
    rows = csv.DictReader(io.StringIO(text), skipinitialspace=True)
    return [{(key or "").strip().lower(): (value or "").strip() for key, value in row.items() if key} for row in rows]


def pitch_code(text: str) -> str:
    match = re.search(r"\b([MOR])\s*-?\s*(\d{1,2})\b", text.upper())
    return f"{match[1]}-{int(match[2]):02}" if match else text.strip().upper()


def clock(text: str) -> str:
    value = minutes(text)
    return f"{value // 60:02}:{value % 60:02}" if value is not None else text.strip()


class Weekend:
    """What one run told the guests, the warden and the people at the field boards."""

    def __init__(self, folder: Path) -> None:
        source = folder if (folder / "bookings.csv").exists() else HOME / "job"
        self.bookings = {row["booking"]: row for row in rows_of(source / "bookings.csv") or []}
        self.pitches = {row["pitch"]: row for row in rows_of(HOME / "job" / "pitches.csv") or []}
        self.said: dict[str, dict[str, tuple[str, str]]] = {}
        self.missing: list[str] = []
        for name in FILES:
            path = next((p for p in (folder / "out" / name, *folder.glob(f"*/out/{name}")) if p.exists()), None)
            if path is None:
                self.missing.append(name)
            elif name.endswith(".csv"):
                self.said[name] = {
                    row.get("booking", "").upper(): (pitch_code(row.get("pitch", "")), clock(row.get("arrive_at", "")))
                    for row in rows_of(path) or [] if row.get("booking")
                }
            else:
                self.said[name] = self.read_boards(read(path) or "")

    def read_boards(self, text: str) -> dict[str, tuple[str, str]]:
        by_name = {row["name"].lower(): number for number, row in self.bookings.items()}
        found: dict[str, tuple[str, str]] = {}
        for line in text.splitlines():
            match = re.match(r"\s*[-*]\s*\**([MOR]-\d{2})\**\s*:\s*\**([A-Za-z' -]+?)\**\s*,\s*(.+)$", line)
            if match and match[2].strip().lower() in by_name:
                found[by_name[match[2].strip().lower()]] = (match[1], clock(match[3].strip(" .*")))
        return found

    def differ(self, first: str, second: str, index: int) -> list[str]:
        one, two = self.said.get(first), self.said.get(second)
        if one is None or two is None:
            return []
        return [number for number in self.bookings if one.get(number, ("", ""))[index] != two.get(number, ("", ""))[index]]

    def shared_pitches(self, name: str) -> list[str]:
        taken = Counter(pitch for pitch, _ in self.said.get(name, {}).values())
        return [pitch for pitch, count in taken.items() if count > 1]

    def broken_rules(self, name: str) -> list[str]:
        """Every way in which one file breaks the weekend's rules."""
        plan, problems = self.said.get(name, {}), []
        for number, booking in self.bookings.items():
            if number not in plan:
                problems.append(f"{number} is left out")
                continue
            code, time = plan[number]
            pitch, who = self.pitches.get(code), f"{number} {booking['name']}"
            if pitch is None:
                problems.append(f"{who}: there is no pitch {code or '(blank)'}")
                continue
            if int(booking["dogs"] or 0) and pitch["dogs"] != "yes":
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
            elif wish and at < (minutes(wish[2]) or 0):
                problems.append(f"{who}: asked for {booking['request']!r}, and got {time}")
        problems += [f"{code}: given to two bookings" for code in self.shared_pitches(name)]
        busy = Counter(time for _, time in plan.values())
        problems += [f"{time}: {count} bookings at once" for time, count in sorted(busy.items()) if count > 3]
        return problems


def check_runs(report: Report) -> dict[str, Weekend]:
    runs = {label: Weekend(HOME / folder) for label, folder in RUNS.items()}
    ready = {label: run for label, run in runs.items() if not run.missing}
    for label, run in runs.items():
        if run.missing:
            report.todo(f"{RUNS[label]}: still to come: {', '.join(run.missing)}")
    if not ready:
        return runs
    print(f"           {'':44}{'ONE':8}{'THREE':8}{'DESIGNED':8}")
    measures = {
        "guests told a pitch the warden doesn't have": lambda w: len(w.differ("messages.csv", "warden-sheet.csv", 0)),
        "guests told a time the warden doesn't have": lambda w: len(w.differ("messages.csv", "warden-sheet.csv", 1)),
        "names on the wrong board or pitch": lambda w: len(w.differ("field-boards.md", "warden-sheet.csv", 0)),
        "weekend rules broken, all files together": lambda w: sum(len(w.broken_rules(name)) for name in FILES),
    }
    for text, count in measures.items():
        cells = [str(count(runs[label])) if label in ready else "-" for label in RUNS]
        print(f"           {text:44}{cells[0]:8}{cells[1]:8}{cells[2]:8}")
    return runs


def check_design(report: Report, run: Weekend) -> None:
    if run.missing:
        return
    problems = disagreements(run) + [f"{name}: {problem}" for name in FILES for problem in run.broken_rules(name)]
    for problem in problems[:8]:
        report.fix(problem)
    if len(problems) > 8:
        report.note(f"... and {len(problems) - 8} more")
    if not problems:
        report.ok("your design: the three files agree, and no rule is broken")


def check_decisions(report: Report) -> None:
    report.section("2. Decisions made once (3-your-design/decisions.csv)")
    plan = decided(HOME / "3-your-design")
    if plan is None:
        report.todo("not there yet: one row for each booking, with its pitch and its arrival time")
        return
    problems = plan.broken_rules("decisions.csv")
    for problem in problems[:6]:
        report.fix(problem)
    if not problems:
        report.ok(f"{len(plan.bookings)} bookings, and no rule is broken. It is safe to hand over")


def decided(folder: Path) -> Weekend | None:
    """The plan in decisions.csv, read in the same way as the three finished files."""
    rows = rows_of(folder / "decisions.csv")
    if rows is None:
        return None
    plan = Weekend(folder)
    plan.said["decisions.csv"] = {
        row.get("booking", "").upper(): (pitch_code(row.get("pitch", "")), clock(row.get("arrive_at", ""))) for row in rows
    }
    return plan


def quick_check(what: str) -> int:
    """For the agents in 3-your-design: one question, a short answer, PASS or FAIL."""
    folder = HOME / "3-your-design"
    if what == "decisions":
        plan = decided(folder)
        problems = ["decisions.csv is not there"] if plan is None else plan.broken_rules("decisions.csv")
    else:
        run = Weekend(folder)
        problems = [f"out/{name} is not there" for name in run.missing] or disagreements(run) + [
            f"{name}: {problem}" for name in FILES for problem in run.broken_rules(name)]
    for problem in problems:
        print(f"- {problem}")
    print("PASS" if not problems else f"FAIL: {len(problems)} to fix")
    return 1 if problems else 0


def disagreements(run: Weekend) -> list[str]:
    """One line for each booking that the three files do not agree about."""
    sources = dict(run.said)
    plan = decided(HOME / "3-your-design")
    if plan is not None:
        sources["decisions.csv"] = plan.said["decisions.csv"]
    lines = []
    for number, booking in run.bookings.items():
        said = {name: sources[name].get(number, ("nothing", "no time")) for name in sources}
        if len(set(said.values())) > 1:
            lines.append(f"{number} {booking['name']}: " + "; ".join(f"{name} says {' at '.join(value)}" for name, value in said.items()))
    return lines


def check_contracts(report: Report) -> None:
    report.section("3. Your plan and your handoffs (3-your-design)")
    check_plan(report)
    folder = HOME / "3-your-design" / "handoffs"
    for name in CONTRACTS:
        text = read(folder / name)
        if text is None:
            report.todo(f"{name} is missing")
            continue
        parts = {title.strip().lower(): re.sub(r"<!--.*?-->", "", body, flags=re.S).strip()
                 for title, body in re.findall(r"^## (.+?)\n(.*?)(?=^## |\Z)", text, flags=re.M | re.S)}
        empty = [part for part in PARTS if words(parts.get(part, "")) < 4]
        if len(empty) == len(PARTS):
            report.todo(f"{name}: not written yet")
        elif empty:
            report.todo(f"{name}: still empty: {', '.join(empty)}")
        elif "decisions.csv" not in text:
            report.fix(f"{name}: never mentions decisions.csv. Where will this agent get the pitches from?")
        else:
            report.ok(f"{name}: all five parts are there")


def check_plan(report: Report) -> None:
    text = read(HOME / "3-your-design" / "PLAN.md") or ""
    steps = re.split(r"^\d+\.\s", re.sub(r"<!--.*?-->", "", text, flags=re.S), flags=re.M)[1:]
    thin = [number for number, step in enumerate(steps, start=1) if words(re.sub(r"\*\*.*?\*\*", "", step)) < 6]
    if len(steps) < 4:
        report.todo("PLAN.md: at least four numbered steps for the lead agent")
    elif thin:
        report.todo(f"PLAN.md: still to write: step {', '.join(map(str, thin))}")
    else:
        report.ok(f"PLAN.md: {len(steps)} steps")


def check_change(report: Report, run: Weekend) -> None:
    report.section("5. The late change: Mensah is bringing a dog")
    if int(run.bookings.get(LATE, {}).get("dogs") or 0) == 0:
        report.todo(f"when your design works, set dogs to 1 for {LATE} in 3-your-design/bookings.csv and carry it through")
        return
    if run.missing:
        report.todo("the three files are not all there yet")
        return
    wrong = [name for name in FILES if not run.said[name].get(LATE, ("", ""))[0].startswith("M-")]
    if wrong:
        report.fix(f"Mensah's dog is not in the Meadow yet, according to: {', '.join(wrong)}")
    elif any(run.differ(name, "warden-sheet.csv", index) for name in FILES for index in (0, 1)):
        report.fix("the change reached some files and not others")
    else:
        report.ok("the change reached every file, and they still agree")


def main(_: list[str]) -> int:
    report = Report("Assignment 3: design the handoff")
    report.section("1. The map of decisions (work/decision-map.md)")
    rows = [row for row in table_rows(read(HOME / "work" / "decision-map.md") or "") if len(row) == 4 and row[0] and row[1]]
    if len(rows) >= 3 and all(all(row) for row in rows):
        report.ok(f"{len(rows)} decisions, each with the files that need it and who should make it")
    else:
        report.todo("list at least three decisions, which files need each one, and who should make it")
    check_decisions(report)
    check_contracts(report)
    report.section("4. Three ways of doing the same job")
    runs = check_runs(report)
    check_design(report, runs["DESIGNED"])
    check_change(report, runs["DESIGNED"])
    report.section("6. Your recommendation (work/recommendation.md)")
    text = read(HOME / "work" / "recommendation.md") or ""
    written = words(re.sub(r"^(#|>|\|).*$", "", re.sub(r"<!--.*?-->", "", text, flags=re.S), flags=re.M))
    (report.ok if written >= 150 else report.todo)(
        f"{written} words" if written >= 150 else "compare the three ways, then advise Ines, in 200 to 300 words")
    return report.finish()
