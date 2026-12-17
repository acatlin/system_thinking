"""Small helpers shared by the checkers: printing a report and reading files."""
from __future__ import annotations

import base64
import json
import re
import sys
from pathlib import Path

KIT = Path(__file__).resolve().parents[1]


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
    """The text of a file, or None if it is not there."""
    try:
        return path.read_text(encoding="utf-8-sig")
    except FileNotFoundError:
        return None
    except UnicodeDecodeError:
        return path.read_text(encoding="cp1252", errors="replace")


def words(text: str) -> int:
    """Words as a reader counts them: Markdown marks, comments and code fences do not count."""
    text = re.sub(r"<!--.*?-->", " ", text, flags=re.S)
    text = re.sub(r"[*_`#>|]+", " ", text)
    return len([word for word in text.split() if re.search(r"\w", word)])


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


def short(value: object, limit: int = 44) -> str:
    text = " ".join(str(value).split())
    return text if len(text) <= limit else text[: limit - 3] + "..."
