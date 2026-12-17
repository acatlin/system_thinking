"""The automatic check for the new reply desk.

    python a2-loop/autocheck.py try     see what your agent would be told about a bad draft
    python a2-loop/autocheck.py on      run the check every time your agent saves a draft
    python a2-loop/autocheck.py off     stop doing that

What it checks: the FACT line of a draft must be a line of desk-next/facts.md, word for word.
If it is not, the agent is told at once, in the same session, before anybody sends the draft.

It works with Claude Code, which can run a command after each file it writes (a "hook").
With another agent, add this sentence to your request instead:
"After saving each file, run python ../autocheck.py file out/01.md (with the right number) and fix what it reports."
"""
from __future__ import annotations

import difflib
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve()
DESK = HERE.parent / "desk-next"
FACTS = DESK / "facts.md"
SETTINGS = DESK / ".claude" / "settings.json"
BAD_DRAFT = "ANSWER: A breakfast basket costs £6.\nFACT: A breakfast basket costs £6.\n\nHello ..."


def tidy(line: str) -> str:
    line = re.sub(r"[*_`\"]", "", line).strip().lstrip("-").strip().rstrip(".")
    return re.sub(r"\s+", " ", line).casefold()


def facts() -> list[str]:
    if not FACTS.exists():
        return []
    lines = FACTS.read_text(encoding="utf-8-sig").splitlines()
    return [line.strip() for line in lines if re.match(r"\s*-\s*\S.*:", line)]


def problem_with(draft: str, name: str) -> str:
    """Why a draft fails the check, or an empty string if it passes."""
    known = facts()
    if not known:
        return "AUTOMATIC CHECK: desk-next/facts.md is missing or has no lines such as '- dogs: Meadow field only'."
    match = re.search(r"^\**FACT:?\**:?\s*(.+)$", draft, flags=re.M)
    if not match:
        return f"AUTOMATIC CHECK: {name} has no line that starts with FACT:. Add one, copied from facts.md."
    quoted = tidy(match[1])
    if len(quoted) >= 8 and any(quoted in tidy(fact) for fact in known):
        return ""
    near = difflib.get_close_matches(quoted, [tidy(fact) for fact in known], n=1, cutoff=0.0)
    nearest = next((fact for fact in known if near and tidy(fact) == near[0]), known[0])
    return (
        f"AUTOMATIC CHECK: {name} does not pass.\n"
        f"  Its FACT line says:            {match[1].strip()}\n"
        f"  That is not in facts.md.\n"
        f"  The nearest line there is:     {nearest}\n"
        "Correct the FACT line, the ANSWER line and the reply, so that all three agree with facts.md."
    )


def hook() -> int:
    """Called by Claude Code after a file is written. Exit code 2 shows the message to the agent."""
    try:
        event = json.load(sys.stdin)
        path = Path(event["tool_input"]["file_path"])
    except (KeyError, TypeError, ValueError):
        return 0
    if path.parent.name != "out" or path.suffix != ".md" or not path.exists():
        return 0
    message = problem_with(path.read_text(encoding="utf-8-sig"), f"out/{path.name}")
    if message:
        print(message, file=sys.stderr)
        return 2
    return 0


def switch(on: bool) -> int:
    settings = json.loads(SETTINGS.read_text(encoding="utf-8")) if SETTINGS.exists() else {}
    settings.pop("hooks", None)
    if on:
        command = {"type": "command", "command": sys.executable, "args": ["-X", "utf8", str(HERE), "hook"]}
        settings["hooks"] = {"PostToolUse": [{"matcher": "Write|Edit", "hooks": [command]}]}
    SETTINGS.parent.mkdir(parents=True, exist_ok=True)
    SETTINGS.write_text(json.dumps(settings, indent=2) + "\n", encoding="utf-8")
    print(f"The automatic check is {'ON' if on else 'OFF'} in desk-next. Start a new agent session there to use it.")
    if on and not FACTS.exists():
        print("It needs desk-next/facts.md, which is not there yet.")
    return 0


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(errors="replace", **({} if stream.isatty() else {"encoding": "utf-8"}))
        except (AttributeError, ValueError):
            pass
    command = sys.argv[1] if len(sys.argv) > 1 else ""
    if command == "hook":
        return hook()
    if command in ("on", "off"):
        return switch(command == "on")
    if command == "try":
        print("A draft with an old price would get this answer:\n")
        print(problem_with(BAD_DRAFT, "out/02.md") or "Nothing: the check let it through.")
        return 0
    if command == "file" and len(sys.argv) > 2:
        path = DESK / sys.argv[2] if not Path(sys.argv[2]).exists() else Path(sys.argv[2])
        message = problem_with(path.read_text(encoding="utf-8-sig"), path.name) if path.exists() else f"{path} is not there."
        print(message or f"AUTOMATIC CHECK: {path.name} passes.")
        return 1 if message else 0
    print(__doc__)
    return 0


if __name__ == "__main__":
    sys.exit(main())
