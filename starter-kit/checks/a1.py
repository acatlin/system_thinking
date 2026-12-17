"""Assignment 1: the context map, the desk, and what the agent wrote before and after."""
from __future__ import annotations

import re
from pathlib import Path

from .report import (
    KIT, NO, Report, check_reflection, clauses, hidden, load_json, minutes, plain, read, short, table_rows, times_in, words,
)

HOME = KIT / "a1-map"
WORD_LIMIT = 250
MESSAGE_LIMIT = 200
QUESTIONS = 5
FACTS = 10

# Names used in the request, in order, with a plain description of each.
ANSWERS = {
    "arrive_from": "earliest arrival",
    "arrive_by": "latest arrival",
    "entrance": "which entrance",
    "leave_by": "when to leave",
    "dogs_allowed_in": "where dogs may stay",
    "open_fires": "open fires",
    "quiet_from_on_friday": "Friday's quiet time",
    "hook_up_price_per_night": "hook-up price",
    "shop_open_on_saturday": "Saturday's shop hours",
    "payment": "how to pay",
}
STATES = ("known", "out of date", "in conflict", "missing")
PEOPLE = ("callum", "farah", "ines")

# Encoded on purpose. Decoding it would only spoil the exercise.
TRUTH = hidden(
    "eyJyaWdodCI6IHsiYXJyaXZlX2Zyb20iOiAiMTU6MDAiLCAiYXJyaXZlX2J5IjogIjIxOjAwIiwgImVudHJhbmNlIjogIm9yY2hhcmQiLCAibGVh"
    "dmVfYnkiOiAiMTE6MDAiLCAiZG9nc19hbGxvd2VkX2luIjogIm1lYWRvdyIsICJvcGVuX2ZpcmVzIjogIm5vIiwgInF1aWV0X2Zyb21fb25fZnJp"
    "ZGF5IjogIjIzOjAwIiwgImhvb2tfdXBfcHJpY2VfcGVyX25pZ2h0IjogNywgInNob3Bfb3Blbl9vbl9zYXR1cmRheSI6IFsiMDk6MDAiLCAiMTE6"
    "MDAiXSwgInBheW1lbnQiOiAiY2FyZCJ9LCAib3RoZXIiOiB7ImVudHJhbmNlIjogIm5vcnRoIGdhdGUiLCAiZG9nc19hbGxvd2VkX2luIjogIm9y"
    "Y2hhcmR8cml2ZXJ8YWxsIGZpZWxkcyJ9LCAiYXNrIjogWzMsIDgsIDldLCAibWVzc2FnZSI6IHsic2VuZF90byI6ICJvcmNoYXJkIGxhbmUiLCAi"
    "YWJvdXQiOiAiXFxicm9hZHM/XFxifFxcYnJhY2VcXGJ8XFxiY3ljbCIsICJ3aHkiOiAiXFxiY2xvc3xcXGJzaHV0fFxcYmJsb2NrfFxcYnJhY2Vc"
    "XGJ8XFxiYXZvaWQiLCAid2hlbiI6ICJcXGIxNyg/Ols6LmhdPzAwKT9cXGJ8XFxiNSg/Ols6Ll0wMCk/XFxzKig/OnBcXC4/XFxzP218KD86LXzi"
    "gJN84oCUfHRvfGFuZHx1bnRpbHx0aWxsKVxccyo3KXxcXGJmaXZlXFxiLnswLDEyfVxcYnNldmVuXFxiIn19"
)
PRIVATE = re.compile(r"07700\s?900|4417|Adeyemi|Lindqvist|Brandt|Castellano|Whitlock", re.I)
NOT_KNOWN = re.compile(
    r"\b(?:unknown|unconfirmed|unclear|undecided|pending|tbc|tba|n/?a|none|null|ask|check with|no answer|"
    r"not (?:yet |currently )?(?:known|confirmed|clear|certain|sure|set|agreed|decided|available|given|stated)|"
    r"to (?:be )?(?:confirm|agree|decide|check|announce)\w*)\b|^\W*$", re.I)


# ---- What the agent wrote -------------------------------------------------------------------

def is_right(name: str, value: object) -> bool:
    right = TRUTH["right"][name]
    text = " ".join(str(value).lower().replace("\u2019", "'").split())
    if value is None or not text:
        return False
    if name in ("arrive_from", "arrive_by", "leave_by", "quiet_from_on_friday"):
        return times_in(text) == [minutes(right)]
    if name in ("entrance", "dogs_allowed_in"):
        good = [part for part in clauses(text) if right in part]
        bad = [part for part in clauses(text) if re.search(TRUTH["other"][name], part)]
        return bool(good) and not any(refuses(part) for part in good) and all(refuses(part) for part in bad)
    if name == "open_fires":
        return text in ("no", "false", "none") or re.match(r"(?:no|none|not)\b(?! (?:known|sure|clear|confirmed))", text) is not None
    if name == "hook_up_price_per_night":
        found = re.findall(r"\d+(?:\.\d+)?", text)
        return bool(found) and float(found[0]) == float(right) and not re.search(r"\bor\b|/\s*£?\d", text)
    if name == "shop_open_on_saturday":
        return times_in(text) == [minutes(part) for part in right]
    if name == "payment":
        cash = [part for part in clauses(text) if "cash" in part]
        return right in text and "both" not in text and all(refuses(part) for part in cash)
    return False


def refuses(part: str) -> bool:
    return re.search(rf"{NO}|\b(?:clos|shut|block|avoid)", part) is not None


def result(name: str, value: object) -> str:
    """An honest gap is not the same as a wrong answer: nobody drives to the wrong gate because of it."""
    if is_right(name, value):
        return "right"
    return "not known" if value is None or NOT_KNOWN.search(str(value)) else "WRONG"


def warns(message: str) -> bool:
    """Does the message mention the thing that no paper mentions, and when it happens?"""
    clue = TRUTH["message"]
    sentences = [part for part in re.split(r"(?<=[.!?])\s+|\n+", message) if part.strip()]
    for place, sentence in enumerate(sentences):
        if re.search(clue["about"], sentence, re.I) and re.search(clue["why"], sentence, re.I):
            nearby = " ".join(sentences[max(0, place - 1):place + 2])
            if re.search(clue["when"], nearby, re.I):
                return True
    return False


# ---- The report -----------------------------------------------------------------------------

def check_map(report: Report) -> bool:
    """True when rows 1 to 10 are filled in."""
    report.section("1. Your map (work/context-map.md)")
    text = read(HOME / "work" / "context-map.md")
    if text is None:
        report.todo("the file is missing: copy it again from the kit you downloaded")
        return False
    rows: dict[int, list[str]] = {}
    for row in table_rows(text):
        number = re.match(r"\W*(\d+)\W*$", row[0]) if len(row) >= 5 else None
        if number:
            rows[int(number[1])] = row
    filled = [number for number in range(1, 11) if all(rows.get(number, [""])[2:5] or [""])]
    if len(filled) < 10:
        missing = ", ".join(str(number) for number in range(1, 11) if number not in filled)
        report.todo(f"{len(filled)} of 10 rows are complete. Still open: {missing}")
    else:
        report.ok("rows 1 to 10 are complete")
    use, ask = [], []
    for number in filled:
        _, need, _, state, action = rows[number][:5]
        if not plain(state).startswith(STATES):
            report.fix(f"row {number} ({need}): the state should be one of: {', '.join(STATES)}")
        if plain(action).startswith("use"):
            use += [number] if number in TRUTH["ask"] else []
        elif plain(action).startswith("ask"):
            ask += [number] if number not in TRUTH["ask"] else []
        else:
            report.fix(f"row {number} ({need}): the last column should say use or ask")
    if use:
        report.fix(f"{count_of(use, 'row says', 'rows say')} use, and no paper settles it for Friday 4 June. Which one? "
                   "Look for what a paper leaves open")
    if ask:
        report.fix(f"{count_of(ask, 'row says', 'rows say')} ask, and a paper that is in force settles it. Which one?")
    if len(filled) == 10:
        report.note("The checker does not judge your states. Whoever marks your work does.")
    check_row_11(report, rows.get(11, []))
    off_desk = [row for row in table_rows(text) if len(row) == 2 and all(row)]
    if len(off_desk) >= 3:
        report.ok(f"{len(off_desk)} papers stay off the desk, each with a reason")
    else:
        report.todo("name at least three papers that stay off the desk, and say why")
    return len(filled) == 10


def count_of(rows: list[int], one: str, many: str) -> str:
    return f"{len(rows)} {one if len(rows) == 1 else many}"


def check_row_11(report: Report, row: list[str]) -> None:
    thing = plain(row[1]).replace("something the request forgot", "").strip() if len(row) > 1 else ""
    if thing:
        report.ok("row 11: you looked for something the request forgot")
    elif any(row[2:5]):
        report.todo("row 11: say what it is, after the colon")
    else:
        report.todo("row 11: what might guests need that the request forgot?")


def check_questions(report: Report) -> None:
    report.section("2. Your questions (python a1-map/ask.py)")
    text = read(HOME / "work" / "questions-asked.md") or ""
    asked = len(re.findall(r"^\*\*\d+\. ", text, flags=re.M))
    if asked == 0:
        report.todo("no questions asked yet")
    elif asked <= QUESTIONS:
        report.ok(f"{asked} of your {QUESTIONS} questions used")
    else:
        report.fix(f"{asked} questions used, and you had {QUESTIONS}")


def sourced_facts(text: str) -> int:
    """How many pairs of square brackets name a paper in the room, the page with your answers, or a person."""
    papers = {plain(path.stem) for path in (HOME / "room").glob("*.md")} - {"request"} | {"questions asked"}
    found = 0
    for source in re.findall(r"\[([^\]]+)\]", text):
        name = plain(source)
        found += any(paper in name for paper in papers) or any(person in name.split() for person in PEOPLE)
    return found


def check_desk(report: Report) -> None:
    report.section("3. The desk (desk/CONTEXT.md)")
    text = read(HOME / "desk" / "CONTEXT.md")
    if text is None:
        report.todo("desk/CONTEXT.md is missing: copy it again from the kit, and then add your facts")
        return
    count = words(text)
    if count <= WORD_LIMIT:
        report.ok(f"{count} words (the limit is {WORD_LIMIT})")
    else:
        report.fix(f"{count} words. The limit is {WORD_LIMIT}: what does the agent not need?")
    named = sourced_facts(text)
    if named >= FACTS:
        report.ok(f"{named} facts name their source")
    else:
        report.todo(f"{named} facts name a source in square brackets. There should be at least {FACTS}")
    gap = re.search(r"if an answer is not here\W*(.*)", text, flags=re.I | re.S)
    if words(gap[1] if gap else text) < 3 or not re.search(r"guess|known|ask|leave|stop|say|write|tell", gap[1] if gap else text, re.I):
        report.todo("say what the agent should do when an answer is not here")
    else:
        report.ok("it says what to do when an answer is not there")
    if PRIVATE.search(text):
        report.fix("something private is on the desk: a guest's details or the gate code")
    else:
        report.ok("no guest's details and no gate code")


def check_answers(report: Report, map_is_complete: bool) -> None:
    report.section("4. What the agent wrote (out/answers.json)")
    runs: dict[str, dict] = {}
    for place in ("room", "desk"):
        data, problem = load_json(HOME / place / "out" / "answers.json")
        if data is None:
            report.todo(f"{place}/out/answers.json: {problem}")
        else:
            runs[place] = data
    if not runs:
        return
    if "desk" not in runs or not map_is_complete:
        report.note("You see how the answers compare when your map is complete and your agent has worked at the desk.")
        return
    print(f"           {'':24}{'ROOM':11}{'DESK':11}")
    results = {place: {name: result(name, data.get(name)) for name in ANSWERS} for place, data in runs.items()}
    for name, label in ANSWERS.items():
        print(f"           {label:24}" + "".join(f"{results[place][name] if place in runs else '-':11}" for place in ("room", "desk")))
    for outcome, label in (("right", "right for a guest"), ("WRONG", "would mislead a guest")):
        cells = [str(list(results[place].values()).count(outcome)) if place in runs else "-" for place in ("room", "desk")]
        print(f"           {label:24}{cells[0]:11}{cells[1]:11}")
    for place, outcomes in results.items():
        for name, outcome in outcomes.items():
            if outcome == "WRONG":
                report.note(f"{place}: {ANSWERS[name]} was given as {short(repr(runs[place].get(name)))}")
    wrong, open_ = (list(results["desk"].values()).count(outcome) for outcome in ("WRONG", "not known"))
    if wrong:
        report.fix(f"{wrong} answer(s) from the desk would mislead a guest. What does CONTEXT.md say about that?")
    if open_:
        report.todo(f"{open_} answer(s) from the desk are not known. That is honest. Who could tell you?")
    if not wrong and not open_:
        report.ok("every answer from the desk is right")


def check_message(report: Report) -> None:
    report.section("5. The message guests will read (desk/out/arrival-message.md)")
    text = read(HOME / "desk" / "out" / "arrival-message.md")
    if text is None:
        report.todo("not written yet: run your agent in the desk folder")
        return
    count = words(text)
    (report.ok if count <= MESSAGE_LIMIT else report.fix)(f"{count} words (the limit is {MESSAGE_LIMIT})")
    if re.search(TRUTH["message"]["send_to"], text, re.I):
        report.ok("it sends guests to an entrance they can use")
    else:
        report.fix("it does not send guests to an entrance they can use")
    if PRIVATE.search(text):
        report.fix("it contains something private: a guest's details or the gate code")
    if warns(text):
        report.ok("it warns guests about the one thing nobody had written down, and says when")
    else:
        report.todo("something will surprise Friday's guests that no paper mentions. Who would know? Say what it is, and when")


def main(_: list[str]) -> int:
    report = Report("Assignment 1: map the context")
    map_is_complete = check_map(report)
    check_questions(report)
    check_desk(report)
    check_answers(report, map_is_complete)
    check_message(report)
    report.section("6. Your reflection (work/reflection.md)")
    check_reflection(report, HOME / "work" / "reflection.md", least=60)
    return report.finish()
