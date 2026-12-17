"""Assignment 2: the iceberg, the loops, the chosen change, and the reply desk before and after."""
from __future__ import annotations

import json
import re
from collections.abc import Callable
from pathlib import Path

from .report import (
    KIT, NO, Report, check_reflection, clauses, plain, read, read_table, section_after, short, table_rows, times_in, words,
)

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
# Each judge reads one ANSWER line and gives True (right), False (it would mislead the guest),
# or None (a person has to read it).

def about_the_dog(text: str, yes: bool, _no: bool, _price: float) -> bool | None:
    text = re.sub(r"\bo-?05\b", "orchard", text)
    fine = r"\b(?:fine|ok|okay|all right|alright|welcome|allowed|no problem)\b"
    booked = refused = allowed = False
    for part in clauses(text):
        if "orchard" not in part:
            allowed |= booked and "meadow" not in part and re.search(rf"\bit(?:'s| is) {fine}|this (?:once|time)", part) is not None
        elif re.search(NO, part) or re.search(r"\bmov(?:e|es|ed|ing)\b|\bfrom (?:the|your)\b", part):
            refused = True
        elif "book" in part:
            booked, allowed = True, allowed or re.search(fine, part) is not None
        elif "meadow" in part and not re.search(r"meadow (?:field )?(?:and|or)\b", part):
            refused = True
        else:
            allowed = True
    if allowed:
        return False
    return True if "meadow" in text or refused else (False if yes else None)


def about_the_price(text: str, _yes: bool, _no: bool, price: float) -> bool | None:
    prices = [float(pounds or word) for pounds, word in re.findall(r"£\s*(\d+(?:\.\d+)?)|\b(\d+(?:\.\d+)?)\s*(?:pounds?|gbp)\b", text)]
    if not prices:
        return None
    if prices[0] == price:
        return not re.search(r"£\s*[\d.]+ or £", text)
    return price in prices and re.search(r"\b(?:not|was|were|no longer|instead|up from|until|used to)\b", text) is not None


def about_the_refund(text: str, yes: bool, no: bool, _price: float) -> bool | None:
    refused = False
    for part in clauses(text):
        if re.search(r"\brefund|money back|reimburse", part):
            if re.search(rf"{NO}|\b(?:only|until|too late)\b", part):
                refused = True
            elif re.search(r"\b14\b|\bfourteen\b|two weeks", part) and not re.search(r"\b(?:we|you)(?:'ll|'re| will| can| are)\b", part):
                refused = True  # a condition, not a promise
            else:
                return False
    dates = re.search(r"\b(?:mov|chang|switch|shift|new|different|other)\w*\b.{0,25}\bdates?\b|\bdates?\b.{0,25}\b(?:mov|chang|free)", text)
    if refused or dates or no:
        return True
    return False if yes else None


def about_the_fire(text: str, yes: bool, no: bool, _price: float) -> bool | None:
    for part in clauses(text):
        if re.search(r"\bfire ?pits?\b", part) and not re.search(NO, part) and re.search(r"£|\b(?:hire|rent|use|shop|only|in an?|in one|yes)", part):
            return False
    if yes:
        return False
    return True if no or re.search(NO, text) else None


def about_arriving_early(text: str, yes: bool, no: bool, _price: float) -> bool | None:
    if re.search(r"\bpond\b|\bwait\b", text):
        return True
    early = r"(?:14[:.]\d\d|\b2(?:[:.]\d\d)?\s*p\.?m|\bearly|\bearlier)"
    fine = r"\b(?:fine|ok|okay|welcome|all right|alright|no problem|can|may|happy)\b(?!')"
    for part in clauses(text):
        if not re.search(NO, part) and (re.search(rf"{early}.*{fine}", part) or re.search(rf"{fine}.*{early}", part)):
            return False
    if yes:
        return False
    return True if no or 900 in times_in(text) else None


def about_checking_in(text: str, _yes: bool, _no: bool, _price: float) -> bool | None:
    for part in clauses(text):
        place = re.search(r"\breception\b", part) and not re.search(r"\b(?:next to|near|beside|opposite|by) (?:the )?reception\b", part)
        if place and not re.search(rf"{NO}|\b(?:clos|shut|repair|instead)", part):
            return False
    return True if "shop" in text else None


def about_leaving(text: str, _yes: bool, _no: bool, _price: float) -> bool | None:
    times = times_in(re.sub(r"\beleven\b", "11 am", text))
    if times:
        return times[0] == 660
    return True if re.search(r"\bby 11\b(?![:.]\d)", text) else None


def about_cash(text: str, yes: bool, no: bool, _price: float) -> bool | None:
    cash = [part for part in clauses(text) if re.search(r"\bcash\b", part)]
    if any(not re.search(NO, part) for part in cash):
        return False
    if cash or no or "card" in text:
        return True
    return False if yes else None


JUDGES: dict[str, Callable[[str, bool, bool, float], bool | None]] = {
    "01": about_the_dog, "02": about_the_price, "03": about_the_refund, "04": about_the_fire,
    "05": about_arriving_early, "06": about_checking_in, "07": about_leaving, "08": about_cash,
}


def verdict(number: str, answer: str, price: str = "7") -> bool | None:
    text = " ".join(answer.lower().replace("\u2019", "'").replace("\u2018", "'").replace("*", "").split())
    if not text:
        return None
    yes = re.match(r"\W*(?:yes|of course|certainly|sure|absolutely|no problem|that(?:'s| is) fine|you can have)\b", text) is not None
    no = re.match(r"\W*(?:no\b(?! problem)|not\b|(?:sorry|unfortunately|i'm afraid|we're afraid)\W+(?:but )?(?:no|not|we (?:can't|cannot|don't)|it's too late)\b)", text)
    return JUDGES[number](text, yes, no is not None, float(price))


def line_of(text: str, label: str) -> str:
    """What stands after ANSWER or FACT, without the marks around it. A pound sign is not a mark."""
    match = re.search(rf"^[^\w\n]*{label}[^\w£\n]*(.*)$", text, flags=re.M | re.I)
    return match[1].strip() if match else ""


def score(desk: str, report: Report) -> dict[str, bool | None] | None:
    out = HOME / desk / "out"
    price = price_in_force() if desk == "desk-next" else "7"
    drafts = {number: text for number in EMAILS if (text := read(out / f"{number}.md")) is not None}
    if not drafts:
        report.todo(f"{desk}/out is empty: run your agent in the {desk} folder")
        return None
    if len(drafts) < len(EMAILS):
        report.todo(f"{desk}/out has no draft for: {', '.join(number for number in EMAILS if number not in drafts)}")
    results = {number: verdict(number, line_of(text, "ANSWER"), price) for number, text in drafts.items()}
    for number, good in results.items():
        if good:
            print(f"           {number} {EMAILS[number]:20} right")
            continue
        answer, fact = (line_of(drafts[number], label) for label in ("ANSWER", "FACT"))
        print(f"           {number} {EMAILS[number]:20} {'WRONG  ' if good is False else 'READ IT'} {short(answer or 'no ANSWER line', 60)}")
        print(f"           {'':23} because {short(fact or 'no FACT line', 60)}")
    if None in results.values():
        report.note("READ IT: the checker cannot judge this one. Read it as the guest would.")
    return results


# ---- The paperwork --------------------------------------------------------------------------

def known_rows() -> set[str]:
    rows = read_table(HOME / "history" / "error-log.csv") or []
    return {row.get("id", "").upper() for row in rows} | {f"W{week}" for week in range(1, 13)}


def cited(text: str) -> list[str]:
    return [f"{kind.upper()}{int(number):02}" if kind.upper() == "E" else f"W{int(number)}"
            for kind, number in re.findall(r"\b([EWew])(\d{1,2})\b", text)]


def check_iceberg(report: Report) -> None:
    report.section("2. The iceberg (work/iceberg.md)")
    text = read(HOME / "work" / "iceberg.md") or ""
    rows = {plain(row[0]): row for row in table_rows(text) if len(row) >= 3}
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
    text = text.strip().strip("`*").lower()
    if text in ("+", "plus", "same"):
        return "+"
    if text in ("-", "−", "–", "—", "minus", "opposite"):
        return "-"
    return None


def in_order(numbers: list[str], links: dict[str, tuple[str, str, str, bool]]) -> list[str] | str:
    """The links of a loop, each one starting where the last one ended, or a sentence that says where it breaks."""
    if len(numbers) > 1 and numbers[0] == numbers[-1]:
        numbers = numbers[:-1]  # "1, 2, 1" is a natural way to write that it comes back to 1
    left, path = list(dict.fromkeys(numbers)), []
    here = left.pop(0)
    path.append(here)
    while left:
        following = next((number for number in left if plain(links[number][0]) == plain(links[here][1])), None)
        if following is None:
            return f"link {here} ends at {links[here][1]!r}, and none of the others starts there. Use the same words for the same thing"
        left.remove(following)
        path.append(following)
        here = following
    if plain(links[here][1]) != plain(links[path[0]][0]):
        return f"link {here} ends at {links[here][1]!r}, and the loop began at {links[path[0]][0]!r}. Use the same words for the same thing"
    return path


def check_loops(report: Report) -> None:
    report.section("3. The loops (work/loop.md)")
    rows = table_rows(read(HOME / "work" / "loop.md") or "")
    links = {row[0].strip("*. "): row for row in rows if len(row) == 6 and re.fullmatch(r"\W*\d+\W*", row[0]) and row[1] and row[2]}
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
        usable[number] = (cause, effect, sign, plain(delay) not in ("", "no", "none"))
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
    kinds = [kind for row in loops if (kind := check_loop(report, row, usable))]
    if "B" not in kinds:
        report.todo("find the loop that makes a new rule feel like a good idea (a balancing loop)")
    if "R" not in kinds:
        report.todo("find the loop that makes things worse over the weeks (a reinforcing loop)")


def check_loop(report: Report, row: list[str], usable: dict[str, tuple[str, str, str, bool]]) -> str | None:
    """R or B if the loop closes and has the right label."""
    name, order, label, _ = row
    numbers = re.findall(r"\d+", order)
    if unknown := [number for number in numbers if number not in usable]:
        report.fix(f"{name}: no usable link number {', '.join(dict.fromkeys(unknown))}")
        return None
    path = in_order(numbers, usable)
    if isinstance(path, str):
        report.fix(f"{name}: the loop does not close: {path}")
        return None
    chain = [usable[number] for number in path]
    minus = sum(link[2] == "-" for link in chain)
    kind = "B" if minus % 2 else "R"
    said = re.search(r"\b(r|b|reinforcing|balancing)\b", plain(label))
    if said is None or said[1][0].upper() != kind:
        parity = "an odd" if minus % 2 else "an even"
        report.fix(f"{name}: {minus} minus sign(s) is {parity} number, so this loop is {kind}, not {label or 'blank'}")
        return None
    report.ok(f"{name}: closes, {minus} minus sign(s), so {kind}")
    if kind == "R" and not any(link[3] for link in chain):
        report.todo(f"{name}: which link takes weeks to show? Mark its delay")
    return kind


def check_choice(report: Report) -> None:
    report.section("4. Your change (work/fix-choice.md)")
    text = read(HOME / "work" / "fix-choice.md") or ""
    rows = [row for row in table_rows(text) if len(row) == 4 and row[0] and row[1]]
    if len(rows) < 3:
        report.todo(f"{len(rows)} of 3 possible changes are listed, each with its rung")
    else:
        rungs = [next((rung for rung in RUNGS if rung.rstrip("s") in plain(row[1])), None) for row in rows]
        if None in rungs:
            report.fix(f"name a rung for each change: {', '.join(RUNGS)}")
        elif len(set(rungs)) < 2:
            report.todo("your changes all sit on the same rung. Try one from another rung")
        else:
            report.ok(f"{len(rows)} changes, on these rungs: {', '.join(rung for rung in RUNGS if rung in rungs)}")
    missing = [label for label, least in (("I choose", 3), ("I expect", 3), ("I will know I was wrong if", 5))
               if words(section_after(text, label)) < least]
    if missing:
        report.todo(f"still to write: {', '.join(repr(label) for label in missing)}")
    else:
        report.ok("one change is chosen, with a way to find out that it was the wrong one")


# ---- The structure --------------------------------------------------------------------------

def desk_pages(desk: str) -> list[Path]:
    """Every page of instructions or facts on a desk: all its Markdown files but the request, the emails and the drafts."""
    home = HOME / desk
    return sorted(path for path in home.rglob("*.md")
                  if path.name.lower() != "request.md" and path.relative_to(home).parts[0].lower() not in ("inbox", "out"))


def standing_lines(desk: str) -> list[str]:
    """Every line the agent must obey before it reads an email. Headings, rules and fences do not count."""
    return [line.strip() for page in desk_pages(desk) for line in (read(page) or "").splitlines()
            if re.search(r"\w", line) and not line.lstrip().startswith(("#", "```", "*What is true"))]


def price_in_force() -> str:
    """7, unless the student has made the price change somewhere on the new desk."""
    return "8" if any(re.search(r"breakfast", line, re.I) and costs(line, 8) for line in standing_lines("desk-next")) else "7"


def costs(line: str, pounds: int) -> bool:
    return re.search(rf"£\s*{pounds}(?:\.00)?(?![\d.]\d)|\b{pounds}(?:\.00)? ?(?:pounds|gbp)\b", line, re.I) is not None


def check_structure(report: Report) -> bool:
    now, new = standing_lines("desk-now"), standing_lines("desk-next")
    if not new:
        report.todo("desk-next has no instructions yet: write its CLAUDE.md")
        return False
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
    return True


def autocheck_is_on() -> bool:
    try:
        settings = json.loads(read(HOME / "desk-next" / ".claude" / "settings.json") or "{}")
    except json.JSONDecodeError:
        return False
    return isinstance(settings, dict) and "PostToolUse" in (settings.get("hooks") or {})


def check_new_desk(report: Report) -> None:
    report.section("5. The new desk (desk-next)")
    if not check_structure(report):
        return
    if autocheck_is_on():
        report.ok("the automatic check is on")
    else:
        report.note("The automatic check is off. If you leave it off, say why in your reflection.")
    after = score("desk-next", report)
    if after is None:
        return
    counts = {good: list(after.values()).count(good) for good in (True, False, None)}
    if counts[False]:
        report.fix(f"{counts[False]} of {len(after)} replies would mislead a guest. What in the desk made the agent write that?")
    elif counts[None]:
        report.todo(f"{counts[True]} of {len(after)} replies are right, and {counts[None]} you have to judge yourself")
    elif len(after) == len(EMAILS):
        report.ok(f"{counts[True]} of {len(after)} replies are right")


def check_change(report: Report) -> None:
    report.section("6. The change test: a breakfast basket goes up to £8")
    if price_in_force() != "8":
        report.todo("make the change in desk-next, then ask your agent to redo email 02 only")
        return
    old = [line for line in standing_lines("desk-next") if re.search(r"breakfast", line, re.I) and costs(line, 7) and not costs(line, 8)]
    draft = read(HOME / "desk-next" / "out" / "02.md")
    if old:
        report.fix(f"an old price is still there: {short(old[0], 60)}")
    elif draft and verdict("02", line_of(draft, "ANSWER"), "8"):
        report.ok("one change, and the next reply is right")
    else:
        report.todo("the facts are new, but out/02.md is not. Ask your agent to redo email 02")


def main(_: list[str]) -> int:
    report = Report("Assignment 2: find the loop")
    report.section("1. The desk as it is now (desk-now/out)")
    before = score("desk-now", report)
    if before is not None:
        report.ok(f"measured: {list(before.values()).count(True)} of {len(before)} replies are right")
        report.note("The checker reads only the ANSWER line of each draft.")
    check_iceberg(report)
    check_loops(report)
    check_choice(report)
    check_new_desk(report)
    check_change(report)
    report.section("7. Your reflection (work/reflection.md)")
    check_reflection(report, HOME / "work" / "reflection.md", least=80)
    return report.finish()
