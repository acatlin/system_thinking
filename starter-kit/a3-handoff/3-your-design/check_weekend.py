"""Check the weekend. Your agents can run this themselves:

    python check_weekend.py decisions     is decisions.csv complete, and does it break a rule?
    python check_weekend.py files         do the three files in out/ agree, does one break a rule,
                                          and does each message say its own pitch and time?

It ends with "PASS" or "FAIL". It never changes a file.
"""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from checks import a3, report  # noqa: E402

if __name__ == "__main__":
    report.prepare_output()
    what = sys.argv[1] if len(sys.argv) > 1 else ""
    if what not in ("decisions", "files"):
        sys.exit(__doc__)
    sys.exit(a3.quick_check(what))
