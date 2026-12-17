# Assignment 1: map the context

*45 minutes. Quillbrook Campsite and everyone in it are invented.*

An agent works with what is on its desk. It can tell you about a gap that some paper points to. It cannot tell you about one that nothing points to. In this assignment you find out what is missing **before** you ask for the work.

**The job.** Ines wants one message for the guests who arrive on Friday 4 June 2027, and the same ten answers in a small data file. Today is Wednesday 2 June.

**The two places.** The `room` holds everything that Quillbrook has on paper. The `desk` holds only what you choose to put there.

## 1. Let the agent loose in the room (5 minutes)

Read `room/REQUEST.md`. Then start your agent in the `room` folder and paste this:

```
Read REQUEST.md and do what it says.
```

Now read two things: what the agent told you in the chat, and what it wrote in `room/out`. Would you send that message? Do not correct anything yet.

## 2. Draw the map (15 minutes)

Open `work/context-map.md`. It has a row for each thing that a guest needs to know. Four rows are done for you.

For each of the others, read the papers in `room` and fill in three cells:

- **Best source:** the paper you would trust, or the person who would know.
- **State:** `known`, `out of date`, `in conflict` or `missing`. The file explains all four.
- **Use or ask:** can a paper settle this for *this* Friday, or can only a person?

Two tips. Look for dates: a newer paper often cancels an older one. Then look for what a paper does *not* say.

In row 11, write down something that a guest would want to know and that the request forgot. Then name the papers that should stay off the desk, and say why.

## 3. Ask the people (5 minutes)

The staff are busy. You may ask **five** questions in total. See the list:

```
python a1-map/ask.py
```

Ask one by adding its number, for example `python a1-map/ask.py 5`. The answers are saved in `work/questions-asked.md`. Let your map tell you which questions are worth asking. A question that a paper can answer is a question wasted.

## 4. Set the desk (8 minutes)

Open `desk/CONTEXT.md`. It is the only page of facts that your agent will see. The first four facts are there already. Add the rest.

- Give every fact a source in square brackets, as in the first four. You need at least ten facts.
- Use 250 words or fewer, with the sources.
- Leave out what the agent does not need, and anything private.
- Finish the last line: what should the agent do when an answer is not there?

## 5. Run it again at the desk (5 minutes)

Start a **new** session in the `desk` folder and paste this:

```
Read CONTEXT.md and REQUEST.md, then do what REQUEST.md asks.
```

Then go to your first terminal and compare the two runs:

```
python check.py a1
```

If an answer from the desk is wrong, do not correct the answer. Correct `CONTEXT.md`, and run the agent again.

## 6. Look back (7 minutes)

Answer the three questions in `work/reflection.md`, in about 100 words altogether.

## What to hand in

Zip the `a1-map` folder. It should hold your map, your questions, your `CONTEXT.md`, both `out` folders and your reflection. The marks are in [RUBRIC.md](RUBRIC.md).
