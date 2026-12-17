# Assignment 2: find the loop

*90 minutes. Quillbrook Campsite and everyone in it are invented.*

When an agent gets something wrong, most of us add a rule. That often works, and it can still make things worse. In this assignment you find out how, and you change the cause instead of the symptom.

**The situation.** Farah answers about 60 emails a week with the help of an agent. Every time a reply is wrong, she adds a rule to the agent's instructions. After twelve weeks there are 45 rules, and more wrong replies than when she began.

**What you have**

| Folder | What is in it |
|---|---|
| `desk-now` | The reply agent as it is today, with its 45 rules in `CLAUDE.md` |
| `history` | `error-log.csv`: every wrong reply. `weekly.csv`: the count for each week |
| `office` | `house-facts.md`: what is true today, kept by Ines. The agent has never been given it |
| `desk-next` | The same request and the same emails, with no instructions. You build the new desk here |
| `work` | Your own pages |

## 1. Measure the desk as it is (10 minutes)

Start your agent in the `desk-now` folder and paste this:

```
Read REQUEST.md and do what it says.
```

Then run the checker:

```
python check.py a2
```

It shows which of the eight replies would mislead a guest, and which rule the agent relied on. Find those rules in `desk-now/CLAUDE.md`. Was the agent careless?

*If your agent reads `AGENTS.md` and not `CLAUDE.md`, rename the file first.*

## 2. Go down the iceberg (20 minutes)

Open the two files in `history`. Then fill in `work/iceberg.md`, from the top down: one event, the pattern over twelve weeks, the structure that produces it, and the belief that keeps the structure in place.

Back up each level with rows from the history, such as `E13` or `W4`. Look hard at the weeks before and after week 4.

## 3. Draw the loops (20 minutes)

Fill in `work/loop.md`. List the links first. Each link says: when this goes up, that goes up too (`+`), or that goes down (`-`). Then join the links into loops.

There are at least two. One makes a new rule feel like a good idea. The other works more slowly, and makes the pile worse. The checker tells you if a loop does not close, or if its label does not fit its signs.

If you get stuck, sketch it on paper, with one arrow for each link.

## 4. Choose a change (10 minutes)

In `work/fix-choice.md`, list three changes that Quillbrook could make. Name the rung of each one on the ladder:

- `numbers`: do the same thing, but more, less, faster or louder
- `information`: who finds out what, and when
- `rules`: who may do what
- `goal`: what everyone is trying to achieve

Choose one. Say what you expect, and what would show that you were wrong.

## 5. Build the new desk (15 minutes)

Build your change in `desk-next`. At the very least it needs a `CLAUDE.md`. Two things may help:

- **Ines's page of facts**, `office/house-facts.md`. You may copy it.
- **An automatic check.** If your desk has its facts in a file called `facts.md`, this tells the agent at once when a draft relies on something that is not in it:

  ```
  python a2-loop/autocheck.py try
  python a2-loop/autocheck.py on
  ```

  The first line shows you what the agent would be told. The second one switches the check on for Claude Code. If you use another agent, the top of `autocheck.py` says what to do.

## 6. Run it, and then change a fact (10 minutes)

Start a new session in `desk-next`, with the same prompt as in step 1. Run the checker. If a reply is wrong, look for the cause in the desk, not in the reply.

Now the real test. **The baker puts the price up, and a breakfast basket now costs £8 instead of £7.** Make that change in `desk-next`, in as few edits as you can. Then start a new session there and paste this:

```
The price of a breakfast basket has just changed. Redo email 02 only.
```

Run the checker once more.

## 7. Look back (5 minutes)

Answer the three questions in `work/reflection.md`, in about 150 words altogether.

## What to hand in

Zip the `a2-loop` folder. It should hold your four pages in `work`, your new desk, and the `out` folders from both desks. The marks are in [RUBRIC.md](RUBRIC.md).
