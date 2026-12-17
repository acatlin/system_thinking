"""Small helpers shared by the checkers: printing a report and reading files."""
from __future__ import annotations

import base64
import csv
import io
import json
import re
import sys
from pathlib import Path

KIT = Path(__file__).resolve().parents[1]

# Words that turn a promise into a refusal.
NO = r"(?:\b(?:no|not|never|nor|neither|none|cannot|without|unable|unfortunately|afraid|banned)\b|n't\b)"


def prepare_output() -> None:
    """Never crash on a console that cannot print a character such as the pound sign."""
    for stream in (sys.stdout, sys.stderr):
        try:
            # Git Bash and pipes expect UTF-8; a real Windows console handles Unicode itself.
            stream.reconfigure(errors="replace", **({} if stream.isatty() else {"encoding": "utf-8"}))
        except (AttributeError, ValueError):
            pass


class Report:
    """Collects results and prints them as it goes."""

    def __init__(self, title: str) -> None:
        self.to_fix = 0
        self.to_do = 0
        print(title.upper())

    def section(self, text: str) -> None:
        print(f"\n{text}")

    def ok(self, text: str) -> None:
        print(f"  [ok]     {text}")

    def todo(self, text: str) -> None:
        self.to_do += 1
        print(f"  [to do]  {text}")

    def fix(self, text: str) -> None:
        self.to_fix += 1
        print(f"  [fix]    {text}")

    def note(self, text: str) -> None:
        print(f"           {text}")

    def finish(self) -> int:
        print(f"\nSummary: {self.to_fix} to fix, {self.to_do} to do.")
        if self.to_fix == 0 and self.to_do == 0:
            print("Everything the checker can see is in place. The rubric covers the rest.")
        return 1 if self.to_fix else 0


def read(path: Path) -> str | None:
    """The text of a file in any of the ways that Windows programs save it, or None if it is not there."""
    try:
        raw = path.read_bytes()
    except FileNotFoundError:
        return None
    if raw[:2] in (b"\xff\xfe", b"\xfe\xff"):
        text = raw.decode("utf-16", errors="replace")
    else:
        try:
            text = raw.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = raw.decode("cp1252", errors="replace")
    return text.replace("\r\n", "\n").replace("\r", "\n")


def read_table(path: Path) -> list[dict[str, str]] | None:
    """The rows of a .csv file, with lower-case column names. Some spreadsheets put ; where others put a comma."""
    text = read(path)
    if text is None:
        return None
    text = re.sub(r"^```\w*\n|\n```\s*$", "", text.strip())
    header = text.split("\n", 1)[0]
    rows = csv.DictReader(io.StringIO(text), delimiter=";" if header.count(";") > header.count(",") else ",", skipinitialspace=True)
    return [{(key or "").strip().lower(): (value or "").strip() for key, value in row.items() if key} for row in rows]


def without_hints(text: str) -> str:
    """Leave out the hints that the pages come with (*Hint: ...*), and keep whatever the student wrote."""
    return re.sub(r"\*Hint:[^*]*\*|<!--.*?-->", "", text, flags=re.S)


def words(text: str) -> int:
    """Words as a reader counts them: Markdown marks, comments and code fences do not count."""
    text = re.sub(r"<!--.*?-->", " ", text, flags=re.S)
    text = re.sub(r"[*_`#>|]+", " ", text)
    return len([word for word in text.split() if re.search(r"\w", word)])


def plain(text: str) -> str:
    """Words only, in lower case: no backticks, stars, hyphens or full stops."""
    return " ".join(re.sub(r"[^a-z0-9 ]+", " ", text.lower()).split())


def answers_in(text: str) -> list[int]:
    """How many words there are under each question. Questions are numbered and in bold."""
    parts = re.split(r"^\*\*\d+\..*?\*\*", text, flags=re.M | re.S)
    return [words(part) for part in parts[1:]] or [words(re.sub(r"^#.*$", "", text, flags=re.M))]


def check_reflection(report: Report, path: Path, least: int) -> None:
    written = answers_in(read(path) or "")
    empty = [str(number) for number, count in enumerate(written, start=1) if count < 8]
    if sum(written) == 0 or len(empty) == len(written):
        report.todo("answer the three questions. Two sentences for each one is enough")
    elif empty:
        report.todo(f"still to answer: question {' and '.join(empty)}")
    elif sum(written) < least:
        report.todo(f"{sum(written)} words so far. Say a little more")
    else:
        report.ok(f"every question has an answer, {sum(written)} words in all")


def section_after(text: str, label: str) -> str:
    """What stands after a label in bold, on the same line or below it, up to the next label or heading."""
    found = re.search(rf"\*\*{re.escape(label)}:?\*\*:?(.*?)(?=^\*\*[^*\n]+\*\*|^#|\Z)", text, flags=re.M | re.S | re.I)
    return found[1].strip() if found else ""


def table_rows(text: str) -> list[list[str]]:
    """The body rows of every Markdown table in the text, as lists of cells."""
    rows: list[list[str]] = []
    previous_was_table = False
    for line in text.splitlines():
        line = line.strip()
        if not line.startswith("|"):
            previous_was_table = False
            continue
        cells = [cell.strip() for cell in line.strip("|").split("|")]
        if not previous_was_table:
            previous_was_table = True  # the header row
            continue
        if all(re.fullmatch(r":?-{2,}:?", cell) for cell in cells if cell):
            if any(cells):
                continue  # the rule under the header
        rows.append(cells)
    return rows


def load_json(path: Path) -> tuple[dict | None, str]:
    """Parsed JSON and an empty string, or None and the reason."""
    text = read(path)
    if text is None:
        return None, "the file is not there yet"
    try:
        data = json.loads(text)
    except json.JSONDecodeError as error:
        return None, f"it is not valid JSON (line {error.lineno}: {error.msg})"
    if not isinstance(data, dict):
        return None, "it should be one set of names and values in curly brackets"
    return data, ""


def hidden(text: str) -> dict:
    """Answers are stored encoded, so that nobody reads them by accident."""
    return json.loads(base64.b64decode(text).decode("utf-8"))


def minutes(value: object) -> int | None:
    """A time such as 15:00, 15.00, 3 pm or 3:30pm, as minutes after midnight."""
    match = re.fullmatch(r"\s*(\d{1,2})(?:[:.h](\d{2}))?\s*([ap])?\.?m?\.?\s*", str(value).lower())
    if not match:
        return None
    hour, minute = int(match[1]), int(match[2] or 0)
    if match[3] == "p" and hour < 12:
        hour += 12
    if match[3] == "a" and hour == 12:
        hour = 0
    return hour * 60 + minute if hour < 25 and minute < 60 else None


def times_in(text: str) -> list[int]:
    """Every time of day in a text, in order: 15:00, 3 pm, 9 to 11 am, 11 o'clock, noon."""
    text = re.sub(r"\bnoon\b|\bmidday\b", "12:00", text.lower())
    found = re.findall(
        r"(?<![\d£.:])(?<!\b[a-z]-)(\d{1,2})(?:(?:[:.h](\d{2}))|(?=\s*(?:a\.?m|p\.?m|o'clock|to\s|-|–|—|$)))\s*([ap])?(?:\.?m\b\.?)?(?!\d)", text)
    times = [(int(hour), int(minute or 0), half) for hour, minute, half in found if int(hour) < 25 and int(minute or 0) < 60]
    halves = [half for _, _, half in times]
    values = []
    for index, (hour, minute, half) in enumerate(times):
        half = half or next((later for later in halves[index:] if later), "") if hour < 12 and minute == 0 else half
        hour += 12 if half == "p" and hour < 12 else 0
        values.append((0 if half == "a" and hour == 12 else hour) * 60 + minute)
    return values


def clauses(text: str) -> list[str]:
    """The parts of a sentence, so that a "no" in one part does not count for another."""
    text = re.sub(r"\b(?:instead of|rather than|and not)\b", "; not", text)
    parts = re.split(r"[.;:!?,()]+(?:\s|$)|\s\(|\s[-–—]+\s|\b(?:but|however|although|though|because)\b", text)
    return [part.strip() for part in parts if part.strip()]


def short(value: object, limit: int = 44) -> str:
    text = " ".join(str(value).split())
    return text if len(text) <= limit else text[: limit - 3] + "..."
