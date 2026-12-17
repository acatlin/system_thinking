"""The automatic check for the new reply desk.

    python a2-loop/autocheck.py try     see what your agent would be told about a bad draft
    python a2-loop/autocheck.py on      run the check every time your agent saves a draft
    python a2-loop/autocheck.py off     stop doing that

What it checks: the FACT line of a draft must be a line of desk-next/facts.md, word for word.
If it is not, the agent is told at once, in the same session, before anybody sends the draft.
When no line answers the guest, "FACT: not known" passes too, so that the agent never has to make a fact up.

It works with Claude Code, which can run a script each time the agent has saved a file or run a command (a "hook").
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
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE.parents[1]))

from checks.report import prepare_output, read  # noqa: E402

DESK = HERE.parent / "desk-next"
FACTS = DESK / "facts.md"
SETTINGS = DESK / ".claude" / "settings.json"
SHELLS = ("Bash", "PowerShell")
BAD_DRAFT = "ANSWER: A breakfast basket costs £6.\nFACT: A breakfast basket costs £6.\n\nHello ..."


def tidy(line: str) -> str:
    """Leave out what does not change a fact: marks, capitals, and the shape of quotation marks and dashes."""
    line = re.sub("[\u2018\u2019]", "'", re.sub("[\u2010-\u2015\u2212]", "-", line))
    line = re.sub("[*_`\"\u201c\u201d]", "", line).strip().lstrip("-").strip().rstrip(".")
    return re.sub(r"\s+", " ", line).casefold()


def facts() -> list[str]:
    """Every line of facts.md with words on it, except the headings."""
    lines = (read(FACTS) or "").splitlines()
    return [line.strip() for line in lines if re.search(r"\w", line) and not line.lstrip().startswith(("#", "```", "<!--"))]


def problem_with(draft: str, name: str) -> str:
    """Why a draft fails the check, or an empty string if it passes."""
    known = facts()
    if not known:
        return "AUTOMATIC CHECK: desk-next/facts.md is missing or empty. It needs one fact on each line, such as '- dogs: Meadow field only'."
    otherwise = 'If no line there answers the guest, write "FACT: not known", and an ANSWER that says a person will reply.'
    match = re.search(r"^\**FACT:?\**:?[ \t]*(\S.*)$", draft, flags=re.M | re.I)
    if not match:
        return f"AUTOMATIC CHECK: {name} has no line that starts with FACT:. Add one, copied from facts.md.\n{otherwise}"
    quoted = tidy(match[1])
    if quoted.startswith("not known") or (len(quoted) >= 8 and any(quoted in tidy(fact) for fact in known)):
        return ""
    near = difflib.get_close_matches(quoted, [tidy(fact) for fact in known], n=1, cutoff=0.0)
    nearest = next((fact for fact in known if near and tidy(fact) == near[0]), known[0])
    return (
        f"AUTOMATIC CHECK: {name} does not pass.\n"
        f"  Its FACT line says:            {match[1].strip()}\n"
        f"  That is not in facts.md.\n"
        f"  The nearest line there is:     {nearest}\n"
        f"Correct the FACT line, the ANSWER line and the reply, so that all three agree with facts.md.\n{otherwise}"
    )


def hook() -> int:
    """Called by Claude Code after the agent has saved a file or run a command. Exit code 2 shows the message to the agent."""
    try:
        event = json.load(sys.stdin)
        if event["tool_name"] in SHELLS:
            drafts = sorted((DESK / "out").glob("*.md"))  # one command can save any number of them
        else:
            drafts = [Path(event["tool_input"]["file_path"])]
    except (KeyError, TypeError, ValueError):
        return 0
    drafts = [path for path in drafts if path.parent.name == "out" and path.suffix == ".md" and path.exists()]
    problems = [problem for path in drafts if (problem := problem_with(read(path) or "", f"out/{path.name}"))]
    if problems:
        print("\n\n".join(problems), file=sys.stderr)
        return 2
    return 0


def switch(on: bool) -> int:
    try:
        settings = json.loads(read(SETTINGS) or "{}")
    except json.JSONDecodeError:
        print("desk-next/.claude/settings.json is damaged. Copy it again from the kit, and then try once more.")
        return 1
    settings.pop("hooks", None)
    if on:
        command = {"type": "command", "command": sys.executable, "args": ["-X", "utf8", str(HERE), "hook"]}
        settings["hooks"] = {"PostToolUse": [{"matcher": "|".join(("Write", "Edit", *SHELLS)), "hooks": [command]}]}
    SETTINGS.parent.mkdir(parents=True, exist_ok=True)
    SETTINGS.write_text(json.dumps(settings, indent=2) + "\n", encoding="utf-8")
    print(f"The automatic check is {'ON' if on else 'OFF'} in desk-next. Start a new agent session there to use it.")
    if on and not FACTS.exists():
        print("It needs desk-next/facts.md, which is not there yet.")
    return 0


def main() -> int:
    prepare_output()
    command = sys.argv[1] if len(sys.argv) > 1 else ""
    if command == "hook":
        return hook()
    if command in ("on", "off"):
        return switch(command == "on")
    if command == "try":
        if not facts():
            print("First put your facts in desk-next/facts.md, with one on each line, like this: - dogs: Meadow field only")
            return 1
        print("A draft with an old price would get this answer:\n")
        print(problem_with(BAD_DRAFT, "out/02.md") or "Nothing: the check let it through.")
        return 0
    if command == "file" and len(sys.argv) > 2:
        path = DESK / sys.argv[2] if not Path(sys.argv[2]).exists() else Path(sys.argv[2])
        message = problem_with(read(path) or "", path.name) if path.exists() else f"{path} is not there."
        print(message or f"AUTOMATIC CHECK: {path.name} passes.")
        return 1 if message else 0
    print(__doc__)
    return 0


if __name__ == "__main__":
    sys.exit(main())
