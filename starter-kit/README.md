# System thinking kit

Three assignments about one small business. Each takes one move from the class and lets you try it with a real agent.

| Assignment | The move | Time |
|---|---|---|
| [1. Map the context](a1-map/README.md) | Find out what the agent needs, and what nobody has written down | 45 minutes |
| [2. Find the loop](a2-loop/README.md) | Find out why a problem keeps coming back, and change what causes it | 90 minutes |
| [3. Design the handoff](a3-handoff/README.md) | Split a job between agents without splitting its decisions | 3 hours |

Do them in order. Each one uses something from the one before. The times are for somebody who reads English easily and has used a terminal. If one of those is new to you, plan half as long again.

**Quillbrook Campsite, its staff and its guests are invented.** Nothing here is real data.

## Before you start

You need:

- **An agent that can read and write files in a folder.** The steps show commands for Claude Code. Any similar agent works.
- **Python 3.10 or later.** Only the checker and three small tools use it, and you never write any code. Type `python --version` to see what you have. On a Mac or on Linux, type `python3` wherever these pages say `python`. You can get it from [python.org](https://www.python.org/downloads/).
- **A plain text editor.** The pages you read and fill in end in `.md`. Open them in Notepad, in TextEdit or in a code editor, and not in Word.

Open a terminal in this folder, the one that holds `check.py`, and try the checker:

```
python check.py a1
```

It should list what there is to do. If it does, you are ready.

**Keep two terminal windows open.** One stays in this folder, for the checker and the small tools. The other one is for your agent.

## Who is who at Quillbrook

| Person | What they do |
|---|---|
| Ines | Owns the campsite |
| Callum | The warden: gates, fields and fires |
| Farah | Bookings and guests' emails |
| Pia and Otto | Cleaning |
| Ben | Ran the shop, and left on 31 May 2027 |

## Running an agent in a folder

The folder that you start in decides what the agent can see, so the steps always name it. In Claude Code:

1. In your second terminal, go to the folder, for example `cd a1-map/room`.
2. Type `claude`. If it asks whether you trust the folder, look at what is in it, and then say yes.
3. Paste the prompt from the step, and let the agent finish. Say yes when it asks to write a file in that folder.
4. Type `/exit` before you move on. **Use a new session for every folder.** A session remembers what it has already read, and that would spoil the comparison.
5. Go back to the kit's main folder, here with `cd ../..`.

With another agent, open that one folder as your project, and start a new chat each time.

### Which files the agent reads by itself

Claude Code reads a file called `CLAUDE.md` when it starts in a folder. It reads any other file only when your prompt, or `CLAUDE.md`, tells it to. Many other agents read `AGENTS.md` instead.

### What the settings files do

Most folders hold a small file, `.claude/settings.json`. It stops Claude Code's file tools from reading outside the folder, switches off its memory, leaves out the personal instructions in your home folder, and stops it from messaging your other sessions. That way you see what the agent does with what is on its desk, and nothing else. It needs Claude Code 2.1.257 or later (`claude --version`).

## Checking your work

```
python check.py a1
python check.py a2
python check.py a3
```

Run it as often as you like. It never changes your files. Each line starts with one of these:

| Label | Meaning |
|---|---|
| `[ok]` | This part is done |
| `[to do]` | This part is not done yet |
| `[fix]` | Something here is wrong, and the line says what |

The checker sees facts, not thinking, and it can misread a sentence. If you are sure that it is wrong, leave your work as it is, and say so in your reflection. Your marks come from the rubric in each folder.

## Handing in

Zip the assignment's folder, for example `a1-map`, and hand that in.

## If you get stuck

- **`python` is not found.** Try `python3`, or `py` on Windows.
- **The agent changed a file that it should not have touched.** Copy that file again from the zip that you downloaded.
- **You want to run an agent again.** Delete the `out` folder in the place where you ran it, and start a new session there.
- **The agent stops and asks you something.** Answer as the person who sent the request would. If they could not know, say so.
- **You have to change a `.csv` file.** Use your text editor. A spreadsheet program can change the commas and the times.
