"""Check your work on an assignment. Run it as often as you like:

    python check.py a1        Assignment 1: map the context
    python check.py a2        Assignment 2: find the loop
    python check.py a3        Assignment 3: design the handoff

On a Mac or on Linux, type python3 instead of python.
It needs Python 3.10 or later and nothing else. It never changes your files.
"""
from __future__ import annotations

import sys
from pathlib import Path

if sys.version_info < (3, 10):
    sys.exit("This checker needs Python 3.10 or later. You have " + sys.version.split()[0] + ".")

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

from checks import a1, a2, a3, report  # noqa: E402

ASSIGNMENTS = {"a1": a1.main, "a2": a2.main, "a3": a3.main}


def main() -> int:
    report.prepare_output()
    name = sys.argv[1].lower() if len(sys.argv) > 1 else ""
    if name not in ASSIGNMENTS:
        print(__doc__)
        return 0 if name in ("", "-h", "--help", "help") else 2
    return ASSIGNMENTS[name](sys.argv[2:])


if __name__ == "__main__":
    sys.exit(main())
