"""Ask somebody at Quillbrook a question. You have five.

    python a1-map/ask.py         show the questions, and how many you have left
    python a1-map/ask.py 7       ask question 7

Ask one question at a time. Each answer is saved in a1-map/work/questions-asked.md.
Asking the same question again is free.
"""
from __future__ import annotations

import base64
import re
import sys
from pathlib import Path

LIMIT = 5
NOTES = Path(__file__).resolve().parent / "work" / "questions-asked.md"

QUESTIONS = [
    ("Callum, the warden", "Which entrance should guests use on Friday?",
     "T3JjaGFyZCBMYW5lLiBUaGUgZGlnZ2VyIGlzIHBhcmtlZCBhY3Jvc3MgdGhlIHRyYWNrIGluc2lkZSB0aGUgTm9ydGggR2F0ZSB1bnRpbCB0"
     "aGUgMTh0aCwgc28gbm8gY2FyIGNhbiBnZXQgaW4gdGhhdCB3YXkuIEkgaGF2ZSBwdXQgc2lnbnMgdXAu"),
    ("Callum, the warden", "Are fire pits allowed this weekend?",
     "Tm8uIEl0IHNheXMgc28gb24gbXkgZmlyZSBub3RpY2Uu"),
    ("Callum, the warden", "When does quiet time start on Friday?",
     "MjM6MDAsIGJlY2F1c2Ugb2YgdGhlIGZvbGsgbmlnaHQuIEl0IGlzIG9uIEZhcmFoJ3MgbGlzdCBvZiBldmVudHMu"),
    ("Callum, the warden", "What could surprise Friday's guests that nobody has written down?",
     "VGhlIHZpbGxhZ2UgY3ljbGUgcmFjZS4gVGhlIG1haW4gcm9hZCBpcyBjbG9zZWQgZnJvbSAxNzowMCB0byAxOTowMCBvbiBGcmlkYXksIHNv"
     "IHBlb3BsZSBzaG91bGQgYXJyaXZlIGJlZm9yZSBvciBhZnRlci4="),
    ("Farah, bookings", "When can guests arrive?",
     "RnJvbSAxNTowMC4gSXQgaXMgaW4gdGhpcyB5ZWFyJ3MgYm9va2luZyB0ZXJtcy4="),
    ("Farah, bookings", "When is the shop open on Saturday?",
     "T25seSBmcm9tIDA5OjAwIHRvIDExOjAwLiBJIGFtIGNvdmVyaW5nIGl0IG15c2VsZiB1bnRpbCB0aGUgbmV3IHBlcnNvbiBzdGFydHMu"),
    ("Farah, bookings", "Do we still take cash?",
     "Tm8sIGNhcmRzIG9ubHkuIEl0IGlzIGluIHRoaXMgeWVhcidzIGJvb2tpbmcgdGVybXMu"),
    ("Farah, bookings", "What could surprise Friday's guests that nobody has written down?",
     "Tm90aGluZyBJIGNhbiB0aGluayBvZiBmcm9tIHRoZSBkZXNrLiBDYWxsdW0ga25vd3Mgd2hhdCBpcyBnb2luZyBvbiBvdXRzaWRlLg=="),
    ("Ines, the owner", "How much is an electric hook-up?",
     "wqM3IGEgbmlnaHQuIEl0IHdlbnQgdXAgb24gMSBNYXksIGFuZCBJIGhhdmUgbm90IGNoYW5nZWQgdGhlIHdhbGwgc2hlZXQgb3IgdGhlIHRl"
     "bXBsYXRlIHlldC4="),
    ("Ines, the owner", "Has arrival moved to 16:00?",
     "Tm8uIFRoYXQgaXMgb25seSBhbiBpZGVhLiBUaGUgYm9va2luZyB0ZXJtcyBzdGFuZC4="),
    ("Ines, the owner", "How much notice do guests give for a full refund?",
     "Rm91cnRlZW4gZGF5cy4gSXQgaXMgaW4gdGhpcyB5ZWFyJ3MgYm9va2luZyB0ZXJtcy4="),
    ("Ines, the owner", "What could surprise Friday's guests that nobody has written down?",
     "SSBoYXZlIGJlZW4gaW4gdGhlIGZpZWxkcyBzaW5jZSBNb25kYXkuIEFzayBDYWxsdW0u"),
]


def questions(number: int) -> str:
    return f"{number} question{'' if number == 1 else 's'}"


def asked_already() -> list[int]:
    text = NOTES.read_text(encoding="utf-8-sig", errors="replace") if NOTES.exists() else ""
    return [int(number) for number in re.findall(r"^\*\*(\d+)\. ", text, flags=re.M)]


def show_menu(asked: list[int]) -> None:
    print(f"You have {questions(max(0, LIMIT - len(asked)))} left, of {LIMIT}.")
    person = ""
    for number, (who, question, _) in enumerate(QUESTIONS, start=1):
        if who != person:
            person = who
            print(f"\n{who}")
        print(f"  {number:>2}. {question}{'   (asked)' if number in asked else ''}")
    print("\nTo ask one, add its number: python a1-map/ask.py 7")


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(errors="replace", **({} if stream.isatty() else {"encoding": "utf-8"}))
        except (AttributeError, ValueError):
            pass
    asked = asked_already()
    if len(sys.argv) < 2:
        show_menu(asked)
        return 0
    if len(sys.argv) > 2:
        print(f"One question at a time, please. Nothing has been asked, and you still have {questions(LIMIT - len(asked))} left.")
        return 2
    if not sys.argv[1].isdigit() or not 1 <= int(sys.argv[1]) <= len(QUESTIONS):
        print(f"Choose a number from 1 to {len(QUESTIONS)}.")
        return 2
    number = int(sys.argv[1])
    who, question, answer = QUESTIONS[number - 1]
    answer = base64.b64decode(answer).decode("utf-8")
    if number not in asked:
        if len(asked) >= LIMIT:
            print("You have used all five questions. Work with what you know.")
            return 1
        NOTES.parent.mkdir(parents=True, exist_ok=True)
        if not NOTES.exists():
            NOTES.write_text("# Questions I asked\n", encoding="utf-8")
        with NOTES.open("a", encoding="utf-8") as notes:
            notes.write(f"\n**{number}. {who}: {question}**\n\n> {answer}\n")
        asked.append(number)
    print(f"{who}: \"{answer}\"")
    print(f"\nSaved in a1-map/work/questions-asked.md. You have {questions(LIMIT - len(asked))} left.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
