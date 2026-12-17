# Systems Thinking for Agentic Work

A short course for graduate students who build for customers with AI agents: three moves, three assignments of rising difficulty on one invented case, and a toolkit to print.

**The site:** https://acatlin.github.io/system_thinking/

The course in one line: your agent works on the part it can see, so your job is the whole.

| Move | The question it answers |
| --- | --- |
| 1. Map the context | What does the agent need to know, and which part of that has nobody written down? |
| 2. Find the loop | Why does this problem keep coming back? |
| 3. Design the handoff | Who decides what, and who checks? |

## What is here

| Path | What it is |
| --- | --- |
| `index.html` | Home page: the idea, the three moves, and what to do before, during and after class |
| `map.html`, `loop.html`, `handoff.html` | One page for each move, with practice, a prompt to copy, cited sources and a quiz |
| `assignments.html` | Three assignments (45 minutes, 90 minutes, 3 hours) and how they are marked |
| `toolkit.html` | The three moves on one page, the words the course uses, and the sources with a note on how far to trust each one |
| `starter-kit/` | The folder that students work in: the case, the work files, a checker, and settings that keep each agent inside its folder |
| `assets/`, `src/` | One shared stylesheet, and the TypeScript behind the quizzes, the exercises and the model of the shop |
| `tests/`, `scripts/` | The checks, the build and a small server |

The worked solutions, the slides and the demonstration are not in this repository.

## For students

Start at the site. The assignments page has the kit as a download. Unzip it, open a terminal in that folder, and read its `README.md`.

You do not have to write any code. You need an agent that can read and write files, and Python 3.10 or later for the checker. The steps show commands for Claude Code, version 2.1.257 or later.

## Build and test

You need Node 24 or later, and Python 3.10 or later for the tests of the kit.

```sh
npm ci
npm run check        # types, build, tests, HTML, internal links
npm run serve        # the built site at http://localhost:4173
npm run check:links  # every external link (slow; run it before a release)
```

The pages are plain HTML. They also open straight from disk once `npm run build` has made `assets/js/course.js`.

The tests hold these things in place:

- Every lesson says what you will be able to do, cites its sources, has practice and a quiz, and links to the toolkit.
- Every quiz question has four options with the same number of words and nearly the same length, so that the shape of an answer gives nothing away.
- The numbers in the text about the bike shop are the ones that the model produces.
- The marks on the assignments page are the ones in the kit.
- The checker runs on an untouched kit, and says what is left to do.
- Neither the site nor the kit gives an answer away.
- Every internal link leads somewhere.

GitHub Actions runs the same checks on each pull request, and publishes the site from `main`.

## The model of the shop

`src/shop-model.ts` is a small day-by-day model of a repair shop. Its numbers are invented, and each change lists what it assumes. It is there to show how a loop behaves. It does not predict anything about a real shop.

## Sources

Every source is linked where it is used and listed in the [toolkit](https://acatlin.github.io/system_thinking/toolkit.html#sources), with a note on how far to trust it. Much of what is written about agents comes from companies that sell them, and the notes say which.

The shops, campsites, people and numbers in the examples are invented.

## Reuse

No open licence has been applied yet. Until there is one, please link to the site and do not copy it. Quotations belong to their authors.
