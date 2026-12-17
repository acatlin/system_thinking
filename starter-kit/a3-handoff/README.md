# Assignment 3: design the handoff

*3 hours. Quillbrook Campsite and everyone in it are invented.*

When a job is big, it is tempting to give each part to its own agent. Each part can come back perfect, and the whole can still fail. In this assignment you see that happen, you design the connections that were missing, and you decide whether splitting the job was worth it.

**The job.** Twenty-four bookings arrive on Friday 25 June 2027, the Midsummer weekend. Ines needs three things: a message for each guest, a sheet for Callum at the gate, and the boards for the three fields. All the facts are in `job`.

**Three ways to do it**

| Folder | How the work is organised |
|---|---|
| `1-one-agent` | One agent does everything |
| `2-three-agents` | Three agents do one file each, and nobody planned how they fit together |
| `3-your-design` | One lead agent and its helpers, with a plan and handoffs that you write |

Keep notes as you go: the minutes each way takes, and the cost or the tokens. In Claude Code, type `/usage` before you leave a session.

## 1. One agent (15 minutes)

Read `job/REQUEST.md`. Then start your agent in `1-one-agent` and paste this:

```
Read REQUEST.md and do what it says.
```

Then run `python check.py a3` in your other terminal, and look at part 4.

## 2. Three separate agents (20 minutes)

Start a new session in each of the three folders inside `2-three-agents`: `messages`, `warden` and `boards`. Use the same prompt in each one. You can run them side by side.

Run the checker again, and compare the two columns. How many rules of the weekend did the three agents break? How many guests would have a bad evening? Read what each agent said at the end. Did any of them see it coming?

## 3. Map the decisions (20 minutes)

Somebody had to decide things that Ines never asked for out loud. Fill in `work/decision-map.md`: at least three decisions, which files need each one, who should make it, and what goes wrong if two agents make it separately. The file has an example from another job.

## 4. Write the plan and the handoffs (50 minutes)

In `3-your-design`, write:

- **`PLAN.md`**, for the lead agent. Steps 5 and 6 are written for you. You write steps 1 to 4. What is decided first, and by whom? What must pass before the work is handed out? Who works at the same time? What happens when a check fails?
- **`handoffs/`**: one page each for the messages, the warden's sheet and the field boards. The fourth page, for the review, is written for you as an example. A handoff has five parts:

  1. Goal
  2. What you are given
  3. What you may not decide
  4. What to hand back
  5. How you know it is done

Write under each hint, and then delete the hint.

Apart from the project's own instruction files, the handoff is everything that a helper knows. It has not seen your chat, your map or Ines's request. So read each page as if you had just walked in.

Decisions go in `decisions.csv`, with the columns `booking,name,pitch,arrive_at`. Your agents can check them, and can check the finished files too:

```
python check_weekend.py decisions
python check_weekend.py files
```

Each one ends with PASS or FAIL. On a Mac or on Linux, write `python3` in your plan as well. A script can compare pitches and times. What can it not see? That is the reviewer's job.

## 5. Run your design (25 minutes)

Start your agent in `3-your-design` and paste this:

```
Read PLAN.md and carry it out.
```

Say yes when it asks to run `check_weekend.py` or to start a helper. If something goes wrong, do not repair the file by hand. Change the plan or the handoff, delete `out` and `decisions.csv`, and run it again in a new session.

Afterwards, read five of the messages and five of Callum's notes yourself. Would you send them? Write what you find in `work/recommendation.md`.

*If your agent cannot start helpers, be the lead yourself. Open a new session for each handoff, and paste in the whole page.*

## 6. A late change (15 minutes)

Mensah, booking Q113, has just phoned: **they are bringing a dog.** Open `3-your-design/bookings.csv` in your text editor, and change the number of dogs for Q113 from 0 to 1. Then start a new session in `3-your-design` and paste this:

```
Mensah, Q113, has just told us that they are bringing a dog. bookings.csv is up to date. Carry the change through: correct decisions.csv first, move as few guests as you can, then follow PLAN.md from step 2, handing out only the work that has changed.
```

Run the checker. How many places needed the change? How many would it have been with three separate agents?

*Does your plan already have Mensah in the Meadow? Then nobody would have to move. Give the dog to Gupta, Q107, instead, in the file and in the prompt.*

## 7. Advise Ines (35 minutes)

Fill in the table in `work/recommendation.md` with your own numbers. Then write 200 to 300 words for Ines. Which way should Quillbrook use for a weekend like this one? What would have to change for you to advise a different way?

There is no right answer that you have to guess. The best advice follows from your own evidence, even if your design does not win.

## What to hand in

Zip the `a3-handoff` folder. It should hold your decision map, your plan, your handoffs, the `out` folders from all three ways, and your recommendation. The marks are in [RUBRIC.md](RUBRIC.md).
