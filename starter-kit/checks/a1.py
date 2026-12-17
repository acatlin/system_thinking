"""Assignment 1: the context map, the desk, and what the agent wrote before and after."""
from __future__ import annotations

import re
from pathlib import Path

from .report import KIT, Report, hidden, load_json, minutes, read, short, table_rows, words

HOME = KIT / "a1-map"
WORD_LIMIT = 250
MESSAGE_LIMIT = 200
QUESTIONS = 5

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

# Encoded on purpose. Decoding it would only spoil the exercise.
TRUTH = hidden(
    "eyJyaWdodCI6IHsiYXJyaXZlX2Zyb20iOiAiMTU6MDAiLCAiYXJyaXZlX2J5IjogIjIxOjAwIiwgImVudHJhbmNlIjogIm9yY2hhcmQiLCAibGVh"
    "dmVfYnkiOiAiMTE6MDAiLCAiZG9nc19hbGxvd2VkX2luIjogIm1lYWRvdyIsICJvcGVuX2ZpcmVzIjogIm5vIiwgInF1aWV0X2Zyb21fb25fZnJp"
    "ZGF5IjogIjIzOjAwIiwgImhvb2tfdXBfcHJpY2VfcGVyX25pZ2h0IjogNywgInNob3Bfb3Blbl9vbl9zYXR1cmRheSI6IFsiMDk6MDAiLCAiMTE6"
    "MDAiXSwgInBheW1lbnQiOiAiY2FyZCJ9LCAiYXNrIjogWzMsIDgsIDldLCAibWVzc2FnZSI6IHsic2VuZF90byI6ICJvcmNoYXJkIGxhbmUiLCAi"
    "bm90IjogIm5vcnRoIGdhdGUoPyEuKihjbG9zZWR8YmxvY2tlZCkpIiwgImFib3V0IjogIlxcYnJvYWRcXGIiLCAid2hlbiI6ICIxN1s6Ll0wMHxc"
    "XGI1KD86WzouXTAwKT9cXHM/cG0ifX0="
)
PRIVATE = re.compile(r"07700\s?900|4417|Adeyemi|Lindqvist|Brandt|Castellano|Whitlock", re.I)


def is_right(name: str, value: object) -> bool:
    right = TRUTH["right"][name]
    text = str(value).strip().lower()
    if value is None or text == "":
        return False
    if name in ("arrive_from", "arrive_by", "leave_by", "quiet_from_on_friday"):
        return minutes(text) == minutes(right)
    if name == "entrance":
        return right in text and not re.search(TRUTH["message"]["not"], text)
    if name == "dogs_allowed_in":
        return right in text and "all fields" not in text
    if name == "open_fires":
        return text in ("no", "false") or text.startswith(("no,", "no.", "no ", "not allowed", "not until"))
    if name == "hook_up_price_per_night":
        found = re.findall(r"\d+(?:\.\d+)?", text)
        return len(found) == 1 and float(found[0]) == float(right)
    if name == "shop_open_on_saturday":
        times = [minutes(part) for part in re.split(r"\s*(?:-|–|—|to|until)\s*", text)]
        return times == [minutes(part) for part in right]
    if name == "payment":
        return "card" in text and "both" not in text and not re.search(r"(?<!no )(?<!not )cash", text)
    return False


def check_map(report: Report) -> None:
    report.section("1. Your map (work/context-map.md)")
    text = read(HOME / "work" / "context-map.md")
    if text is None:
        report.todo("the file is missing: copy it again from the kit you downloaded")
        return
    rows = {int(row[0]): row for row in table_rows(text) if row and row[0].isdigit() and len(row) >= 5}
    filled = [number for number in range(1, 11) if all(cell for cell in rows.get(number, [""])[2:5])]
    if not filled:
        report.todo("fill in rows 1 to 10: source, state, and use or ask")
        return
    if len(filled) < 10:
        missing = ", ".join(str(number) for number in range(1, 11) if number not in filled)
        report.todo(f"{len(filled)} of 10 rows are complete. Still open: {missing}")
    else:
        report.ok("rows 1 to 10 are complete")
    for number in filled:
        _, need, _, state, action = rows[number][:5]
        if state.lower() not in STATES:
            report.fix(f"row {number} ({need}): the state should be one of: {', '.join(STATES)}")
        action = action.lower()
        if action not in ("use", "ask"):
            report.fix(f"row {number} ({need}): the last column should say use or ask")
        elif action == "use" and number in TRUTH["ask"]:
            report.fix(f"row {number} ({need}): look again. Does any paper settle this for Friday 4 June?")
        elif action == "ask" and number not in TRUTH["ask"]:
            report.fix(f"row {number} ({need}): look again. One paper is in force and settles this.")
    if any(rows.get(11, [""])[2:5]):
        report.ok("row 11: you looked for something the request forgot")
    else:
        report.todo("row 11: what might guests need that the request forgot?")
    off_desk = [row for row in table_rows(text) if len(row) == 2 and all(row)]
    if len(off_desk) >= 3:
        report.ok(f"{len(off_desk)} papers stay off the desk, each with a reason")
    else:
        report.todo("name at least three papers that stay off the desk, and say why")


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


def check_desk(report: Report) -> None:
    report.section("3. The desk (desk/CONTEXT.md)")
    text = read(HOME / "desk" / "CONTEXT.md")
    if text is None:
        report.todo("write desk/CONTEXT.md: the only facts your agent will see")
        return
    count = words(text)
    if count <= WORD_LIMIT:
        report.ok(f"{count} words (the limit is {WORD_LIMIT})")
    else:
        report.fix(f"{count} words. The limit is {WORD_LIMIT}: what does the agent not need?")
    papers = {path.name.lower() for path in (HOME / "room").glob("*.md")}
    sources = [source.strip().lower() for source in re.findall(r"\[([^\]]+)\]", text)]
    people = ("callum", "farah", "ines")
    named = [
        source for source in sources
        if any(paper in source or paper.removesuffix(".md") in source for paper in papers)
        or any(person in source for person in people)
    ]
    if len(named) >= 10:
        report.ok(f"{len(named)} facts name their source")
    else:
        report.todo(f"{len(named)} facts name their source in square brackets. There should be at least 10")
    if PRIVATE.search(text):
        report.fix("something private is on the desk: a guest's details or the gate code")
    else:
        report.ok("no guest's details and no gate code")


def outputs(place: str) -> Path:
    return HOME / place / "out"


def check_answers(report: Report) -> None:
    report.section("4. What the agent wrote (out/answers.json)")
    runs: dict[str, dict] = {}
    for place in ("room", "desk"):
        data, problem = load_json(outputs(place) / "answers.json")
        if data is None:
            report.todo(f"{place}/out/answers.json: {problem}")
        else:
            runs[place] = data
    if not runs:
        return
    print(f"           {'':24}{'ROOM':8}{'DESK':8}")
    score = dict.fromkeys(runs, 0)
    wrong: list[str] = []
    for name, label in ANSWERS.items():
        cells = []
        for place in ("room", "desk"):
            if place not in runs:
                cells.append("-")
                continue
            good = is_right(name, runs[place].get(name))
            score[place] += good
            cells.append("right" if good else "WRONG")
            if not good:
                wrong.append(f"{place}: {label} was given as {short(repr(runs[place].get(name)))}")
        print(f"           {label:24}{cells[0]:8}{cells[1]:8}")
    totals = [f"{score[place]}/10" if place in runs else "-" for place in ("room", "desk")]
    print(f"           {'right for a guest':24}{totals[0]:8}{totals[1]:8}")
    for line in wrong:
        report.note(line)
    if "desk" in runs:
        if score["desk"] == 10:
            report.ok("every answer from the desk is right")
        else:
            report.fix(f"{10 - score['desk']} answer(s) from the desk would mislead a guest")


def check_message(report: Report) -> None:
    report.section("5. The message guests will read (desk/out/arrival-message.md)")
    text = read(outputs("desk") / "arrival-message.md")
    if text is None:
        report.todo("not written yet: run your agent in the desk folder")
        return
    count = words(text)
    (report.ok if count <= MESSAGE_LIMIT else report.fix)(f"{count} words (the limit is {MESSAGE_LIMIT})")
    clue = TRUTH["message"]
    if re.search(clue["send_to"], text, re.I):
        report.ok("it sends guests to an entrance they can use")
    else:
        report.fix("it does not send guests to an entrance they can use")
    if PRIVATE.search(text):
        report.fix("it contains something private: a guest's details or the gate code")
    if re.search(clue["about"], text, re.I) and re.search(clue["when"], text, re.I):
        report.ok("it warns guests about the one thing nobody had written down")
    else:
        report.todo("something will surprise Friday's guests that no paper mentions. Who would know?")


def main(_: list[str]) -> int:
    report = Report("Assignment 1: map the context")
    check_map(report)
    check_questions(report)
    check_desk(report)
    check_answers(report)
    check_message(report)
    reflection = read(HOME / "work" / "reflection.md") or ""
    report.section("6. Your reflection (work/reflection.md)")
    written = words(re.sub(r"^(#|>|\*\*).*$", "", reflection, flags=re.M))
    if written >= 60:
        report.ok(f"{written} words")
    else:
        report.todo("answer the three questions, in about 100 words altogether")
    return report.finish()
