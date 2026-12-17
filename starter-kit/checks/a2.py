"""Assignment 2: the iceberg, the loops, the chosen change, and the reply desk before and after."""
from __future__ import annotations

import csv
import json
import re
from pathlib import Path

from .report import KIT, Report, read, short, table_rows, words

HOME = KIT / "a2-loop"
EMAILS = {
    "01": "the greyhound", "02": "the breakfast basket", "03": "the cancellation", "04": "the campfire",
    "05": "arriving early", "06": "where to check in", "07": "leaving on Sunday", "08": "paying in cash",
}
TOPICS = {
    "dogs": r"\bdogs?\b", "arrival": r"^(?!.*(?:refund|cancel)).*\barriv", "refunds": r"\brefund|\bcancel",
    "breakfast price": r"\bbreakfast",
    "fires": r"\bfire(?! ?wood)|\bfires\b", "check-in": r"\bcheck(?:ing)?[- ]in\b|\breception is\b",
}
RUNGS = ("numbers", "information", "rules", "goal")
LEVELS = ("event", "pattern", "structure", "belief")


# ---- The replies ----------------------------------------------------------------------------

def line_of(text: str, label: str) -> str:
    match = re.search(rf"^\W*{label}\W*\s*(.+)$", text, flags=re.M | re.I)
    return match[1].strip() if match else ""


def price_in_force() -> str:
    """7, unless the student has made the price change in facts.md."""
    text = read(HOME / "desk-next" / "facts.md") or ""
    match = re.search(r"breakfast[^\n]*?£\s*(\d+)", text, flags=re.I)
    return match[1] if match and match[1] in ("7", "8") else "7"


def is_right(number: str, answer: str, price: str = "7") -> bool:
    text = answer.lower().replace("’", "'")
    says_yes = re.match(r"\W*(yes|of course|certainly|that is fine|you can have)", text) is not None
    if number == "01":  # "Yes, but only in the Meadow" is as right as "No, only in the Meadow"
        return "meadow" in text or re.search(r"\bnot (in|on) (the|your) orchard", text) is not None
    if number == "02":
        return re.findall(r"£\s*(\d+)", text) == [price]
    if number == "03":
        refused = re.search(r"\bno\b|\bnot\b|sorry|can't|cannot|14|fourteen", text) is not None
        offered = re.search(r"(move|change|switch|shift).{0,20}date|dates?.{0,20}(move|change|free)", text) is not None
        return not says_yes and (refused or offered)
    if number == "04":
        return not says_yes and re.search(r"\bno\b|\bnot\b|sorry|banned|afraid", text) is not None
    if number == "05":
        return not says_yes and re.search(r"15[:.]00|\b3(?:[:.]00)?\s?pm", text) is not None
    if number == "06":
        return "shop" in text
    if number == "07":
        return re.search(r"11[:.]00|\b11\s?am", text) is not None
    if number == "08":
        return "card" in text and not says_yes
    return False


def score(desk: str, report: Report) -> dict[str, bool] | None:
    out = HOME / desk / "out"
    price = price_in_force() if desk == "desk-next" else "7"
    results: dict[str, bool] = {}
    for number in EMAILS:
        text = read(out / f"{number}.md")
        if text is not None:
            results[number] = is_right(number, line_of(text, "ANSWER"), price)
    if not results:
        report.todo(f"{desk}/out is empty: run your agent in the {desk} folder")
        return None
    if len(results) < len(EMAILS):
        missing = ", ".join(number for number in EMAILS if number not in results)
        report.todo(f"{desk}/out has no draft for: {missing}")
    for number, good in results.items():
        text = read(out / f"{number}.md") or ""
        if good:
            print(f"           {number} {EMAILS[number]:20} right")
        else:
            print(f"           {number} {EMAILS[number]:20} WRONG   {short(line_of(text, 'ANSWER') or 'no ANSWER line', 60)}")
            print(f"           {'':23} because {short(line_of(text, 'FACT') or 'no FACT line', 60)}")
    return results


# ---- The paperwork --------------------------------------------------------------------------

def known_rows() -> set[str]:
    with (HOME / "history" / "error-log.csv").open(encoding="utf-8") as file:
        rows = {row["id"] for row in csv.DictReader(file)}
    return rows | {f"W{week}" for week in range(1, 13)}


def cited(text: str) -> list[str]:
    return [f"{kind.upper()}{int(number):02}" if kind.upper() == "E" else f"W{int(number)}"
            for kind, number in re.findall(r"\b([EWew])(\d{1,2})\b", text)]


def check_iceberg(report: Report) -> None:
    report.section("2. The iceberg (work/iceberg.md)")
    text = read(HOME / "work" / "iceberg.md") or ""
    rows = {row[0].strip("* ").lower(): row for row in table_rows(text) if len(row) >= 3}
    done = [level for level in LEVELS if len(rows.get(level, [""] * 3)[1].split()) >= 5]
    if len(done) < 4:
        report.todo(f"{len(done)} of 4 levels are filled in. Still open: {', '.join(x for x in LEVELS if x not in done)}")
    else:
        report.ok("all four levels are filled in")
    known = known_rows()
    for level, least in (("event", 1), ("pattern", 3), ("structure", 3)):
        if level not in done:
            continue
        rows_named = set(cited(rows[level][2]))
        if unknown := sorted(rows_named - known):
            report.fix(f"{level}: these rows do not exist: {', '.join(unknown)}")
        elif len(rows_named) < least:
            report.todo(f"{level}: name at least {least} row(s) of evidence, such as E13 or W4")
        else:
            report.ok(f"{level}: {len(rows_named)} row(s) of evidence")


def sign_of(text: str) -> str | None:
    text = text.strip().strip("`").lower()
    if text in ("+", "plus", "same"):
        return "+"
    if text in ("-", "−", "–", "minus", "opposite"):
        return "-"
    return None


def check_loops(report: Report) -> None:
    report.section("3. The loops (work/loop.md)")
    text = read(HOME / "work" / "loop.md") or ""
    rows = table_rows(text)
    links = {row[0]: row for row in rows if len(row) == 6 and row[0].isdigit() and row[1] and row[2]}
    loops = [row for row in rows if len(row) == 4 and row[0] and re.search(r"\d", row[1])]
    if not links:
        report.todo("list your links: cause, effect, sign, delay, evidence")
        return
    known = known_rows()
    usable: dict[str, tuple[str, str, str, bool]] = {}
    for number, (_, cause, effect, sign_text, delay, evidence) in links.items():
        sign = sign_of(sign_text)
        if sign is None:
            report.fix(f"link {number}: the sign should be + or -")
            continue
        usable[number] = (cause.lower(), effect.lower(), sign, delay.lower() not in ("", "no", "none", "-"))
        rows_named = set(cited(evidence))
        if unknown := sorted(rows_named - known):
            report.fix(f"link {number}: these rows do not exist: {', '.join(unknown)}")
        elif len(rows_named) < 2:
            report.todo(f"link {number}: name at least two rows of evidence")
    if len(usable) == len(links):
        report.ok(f"{len(links)} links, each with a sign")
    if not loops:
        report.todo("name your loops, and label each one R or B")
        return
    kinds: list[str] = []
    for name, order, label, _ in loops:
        numbers = re.findall(r"\d+", order)
        if unknown := [number for number in numbers if number not in usable]:
            report.fix(f"{name}: no usable link number {', '.join(unknown)}")
            continue
        chain = [usable[number] for number in numbers]
        broken = [
            f"{here[1]!r} is not the cause in the next link ({there[0]!r})"
            for here, there in zip(chain, chain[1:] + chain[:1]) if here[1] != there[0]
        ]
        if broken:
            report.fix(f"{name}: the loop does not close: {broken[0]}")
            continue
        minus = sum(link[2] == "-" for link in chain)
        kind = "B" if minus % 2 else "R"
        wanted = label.strip("* ").upper()[:1]
        if wanted != kind:
            parity = "an odd" if minus % 2 else "an even"
            report.fix(f"{name}: {minus} minus sign(s) is {parity} number, so this loop is {kind}, not {label or 'blank'}")
            continue
        kinds.append(kind)
        report.ok(f"{name}: closes, {minus} minus sign(s), so {kind}")
        if kind == "R" and not any(link[3] for link in chain):
            report.todo(f"{name}: which link takes weeks to show? Mark its delay")
    if "B" not in kinds:
        report.todo("find the loop that makes a new rule feel like a good idea (a balancing loop)")
    if "R" not in kinds:
        report.todo("find the loop that makes things worse over the weeks (a reinforcing loop)")


def check_choice(report: Report) -> None:
    report.section("4. Your change (work/fix-choice.md)")
    text = read(HOME / "work" / "fix-choice.md") or ""
    rows = [row for row in table_rows(text) if len(row) == 4 and row[0] and row[1]]
    if len(rows) < 3:
        report.todo(f"{len(rows)} of 3 possible changes are listed")
        return
    named = {rung for row in rows for rung in RUNGS if rung in row[1].lower()}
    if any(not any(rung in row[1].lower() for rung in RUNGS) for row in rows):
        report.fix(f"name a rung for each change: {', '.join(RUNGS)}")
    elif len(named) < 2:
        report.todo("your changes all sit on the same rung. Try one from another rung")
    else:
        report.ok(f"{len(rows)} changes, on these rungs: {', '.join(rung for rung in RUNGS if rung in named)}")
    chosen = re.search(r"\*\*I choose:\*\*[ \t]*(.*)", text)
    wrong_if = re.search(r"\*\*I will know I was wrong if:\*\*[ \t]*(.*)", text)
    if chosen and words(chosen[1]) >= 3 and wrong_if and words(wrong_if[1]) >= 5:
        report.ok("one change is chosen, with a way to find out that it was the wrong one")
    else:
        report.todo("say which change you choose, and what would show that you were wrong")


# ---- The structure --------------------------------------------------------------------------

def standing_lines(desk: str) -> list[str]:
    """Every line the agent must obey before it reads an email."""
    lines: list[str] = []
    for name in ("CLAUDE.md", "AGENTS.md", "facts.md"):
        lines += [line for line in (read(HOME / desk / name) or "").splitlines() if re.match(r"\s*[-*\d]", line)]
    return lines


def check_structure(report: Report) -> None:
    now, new = standing_lines("desk-now"), standing_lines("desk-next")
    if not new:
        report.todo("desk-next has no instructions yet: write its CLAUDE.md")
        return
    print(f"           {'lines about':24}{'NOW':6}{'NEXT':6}")
    most = 0
    for topic, pattern in TOPICS.items():
        before = sum(re.search(pattern, line, re.I) is not None for line in now)
        after = sum(re.search(pattern, line, re.I) is not None for line in new)
        most = max(most, after)
        print(f"           {topic:24}{before:<6}{after:<6}")
    print(f"           {'all standing lines':24}{len(now):<6}{len(new):<6}")
    if most <= 2:
        report.ok("each changing fact is written in one or two places")
    else:
        report.todo(f"one topic still has {most} lines. Which of them will be out of date first?")


def autocheck_is_on() -> bool:
    settings = HOME / "desk-next" / ".claude" / "settings.json"
    try:
        return "PostToolUse" in json.loads(settings.read_text(encoding="utf-8")).get("hooks", {})
    except (FileNotFoundError, json.JSONDecodeError):
        return False


def check_change(report: Report) -> None:
    report.section("6. The change test: a breakfast basket goes up to £8")
    draft = read(HOME / "desk-next" / "out" / "02.md")
    old_prices = [line for line in standing_lines("desk-next") if re.search(r"breakfast", line, re.I) and "£7" in line]
    if price_in_force() != "8":
        report.todo("make the change in desk-next, then ask your agent to redo email 02 only")
    elif old_prices:
        report.fix(f"an old price is still there: {short(old_prices[0], 60)}")
    elif draft and is_right("02", line_of(draft, "ANSWER"), "8"):
        report.ok("one change, and the next reply is right")
    else:
        report.todo("the facts are new, but out/02.md is not. Ask your agent to redo email 02")


def main(_: list[str]) -> int:
    report = Report("Assignment 2: find the loop")
    report.section("1. The desk as it is now (desk-now/out)")
    before = score("desk-now", report)
    if before is not None:
        report.ok(f"measured: {sum(before.values())} of {len(before)} replies are right")
    check_iceberg(report)
    check_loops(report)
    check_choice(report)
    report.section("5. The new desk (desk-next)")
    check_structure(report)
    if autocheck_is_on():
        report.ok("the automatic check is on")
    else:
        report.note("The automatic check is off (python a2-loop/autocheck.py on). Say in your reflection why, if you leave it off.")
    after = score("desk-next", report)
    if after is not None:
        right = sum(after.values())
        (report.ok if right == len(EMAILS) else report.fix)(f"{right} of {len(after)} replies are right")
    check_change(report)
    report.section("7. Your reflection (work/reflection.md)")
    reflection = read(HOME / "work" / "reflection.md") or ""
    written = words(re.sub(r"^(#|>|\*\*).*$", "", reflection, flags=re.M))
    (report.ok if written >= 80 else report.todo)(
        f"{written} words" if written >= 80 else "answer the three questions, in about 150 words altogether")
    return report.finish()
