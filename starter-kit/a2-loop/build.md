# Two things that may help you build

*For step 5. Open this page when your choice is written down.*

You do not have to use either of them. Use what fits the change that you chose.

## Ines's page of facts

`office/house-facts.md` says what is true at Quillbrook today. You may copy it into `desk-next`. If you do, decide who will keep the copy up to date, and write that in your `CLAUDE.md` or in your reflection.

## An automatic check

This one needs the facts in a file called `desk-next/facts.md`, with one fact on each line, like this: `- dogs: Meadow field only`. Each time your agent saves a draft, a script compares its FACT line with that file. If the line is not there, the agent is told at once, in the same session, and not days later by a guest.

See what the agent would be told, and then switch it on for Claude Code:

```
python a2-loop/autocheck.py try
python a2-loop/autocheck.py on
```

Start a new session afterwards. If you use another agent, the top of `autocheck.py` says what to do instead.

The check can see that a fact is in the file. What can it not see? Keep that question for your reflection.
