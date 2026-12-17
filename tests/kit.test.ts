/**
 * The student kit: it is complete, its agents are kept to their own folders, its
 * checkers run on an untouched kit and catch broken work, and nothing public gives
 * an answer away. The Python checks are skipped where Python 3.10 or later is not
 * installed; CI has it.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { ROOT, STARTER_KIT_DIR, posixRelative, rootPages, walk } from "../scripts/site-files.ts";

const FOLDERS = ["a1-map", "a2-loop", "a3-handoff"] as const;
const GENERATED = /(^|\/)(out|__pycache__)\/|\.pyc$|(^|\/)questions-asked\.md$/u;
const kitFiles = walk(STARTER_KIT_DIR)
  .map((file) => ({ file, name: posixRelative(STARTER_KIT_DIR, file) }))
  .filter(({ name }) => !GENERATED.test(name));

function findPython(): string | undefined {
  for (const candidate of [process.env["PYTHON"], "python3", "python"]) {
    if (candidate === undefined || candidate === "") {
      continue;
    }
    const probe = spawnSync(candidate, ["--version"], { encoding: "utf8" });
    if (probe.status === 0 && /Python 3\.(?:1\d|[2-9]\d)/u.test(`${probe.stdout}${probe.stderr}`)) {
      return candidate;
    }
  }
  return undefined;
}

const python = findPython();
const needsPython = python === undefined ? "Python 3.10 or later was not found" : false;

function run(kit: string, ...args: string[]): { status: number | null; output: string } {
  const result = spawnSync(python ?? "python", args, {
    cwd: kit,
    encoding: "utf8",
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

/** Give a test a throwaway copy of the kit. */
function withCopy<T>(use: (kit: string) => T): T {
  const copy = mkdtempSync(join(tmpdir(), "st-kit-"));
  try {
    cpSync(STARTER_KIT_DIR, copy, { recursive: true });
    return use(copy);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}

/** Change one file in a throwaway copy of the kit, and run a checker on the copy. */
function runOnCopy(file: string, edit: (text: string) => string | Buffer, ...args: string[]): { status: number | null; output: string } {
  return withCopy((kit) => {
    const path = join(kit, file);
    writeFileSync(path, edit(existsSync(path) ? readFileSync(path, "utf8") : ""));
    return run(kit, ...args);
  });
}

describe("the student kit", () => {
  it("has the three assignment folders, each with instructions and a rubric", () => {
    for (const folder of FOLDERS) {
      for (const name of ["README.md", "RUBRIC.md"]) {
        assert.ok(existsSync(join(STARTER_KIT_DIR, folder, name)), `${folder}/${name} is missing`);
      }
    }
  });

  it("says, in every set of instructions, that the case is invented", () => {
    const instructions = kitFiles.filter(({ name }) => /(^|\/)README\.md$/u.test(name));
    assert.equal(instructions.length, 4, "expected the kit's README and one for each assignment");
    for (const { file, name } of instructions) {
      assert.match(readFileSync(file, "utf8"), /invented/iu, `${name} should say that the case is invented`);
    }
  });

  it("ships no work that its own scripts produce, and nothing from the instructor's folder", () => {
    for (const { name } of kitFiles) {
      assert.doesNotMatch(name, /(^|\/)(truth|solution|instructor|runs)(\/|\.|$)/iu, `${name} does not belong in the kit`);
    }
  });

  it("keeps every practice agent in its own folder, with no memory and no messages to other sessions", () => {
    const settings = kitFiles.filter(({ name }) => name.endsWith("/.claude/settings.json"));
    assert.ok(settings.length >= 8, `found only ${settings.length} settings files`);
    for (const { file, name } of settings) {
      const data = JSON.parse(readFileSync(file, "utf8")) as {
        autoMemoryEnabled?: boolean;
        permissions?: { deny?: string[]; blockReadsOutsideWorkingDirectories?: boolean };
      };
      assert.equal(data.autoMemoryEnabled, false, `${name}: turn automatic memory off`);
      for (const tool of ["ListAgents", "SendMessage"]) {
        assert.ok(data.permissions?.deny?.includes(tool), `${name} should deny ${tool}`);
      }
      assert.equal(data.permissions?.blockReadsOutsideWorkingDirectories, true, `${name} should keep the agent in its folder`);
    }
  });

  it("gives the three separate agents exactly the same files", () => {
    const base = join(STARTER_KIT_DIR, "a3-handoff");
    for (const name of ["bookings.csv", "pitches.csv", "weekend-rules.md"]) {
      const expected = readFileSync(join(base, "job", name), "utf8");
      for (const folder of ["1-one-agent", "2-three-agents/messages", "2-three-agents/warden", "2-three-agents/boards", "3-your-design"]) {
        assert.equal(readFileSync(join(base, folder, name), "utf8"), expected, `${folder}/${name} differs from job/${name}`);
      }
    }
  });

  it("keeps the rule count that assignment 2 talks about", () => {
    const rules = readFileSync(join(STARTER_KIT_DIR, "a2-loop", "desk-now", "CLAUDE.md"), "utf8");
    assert.equal([...rules.matchAll(/^(?:\d+\.|-)\s+\S/gmu)].length, 45);
  });

  it("gives commands, in its instructions, that name every script and only scripts that exist", () => {
    const instructions = kitFiles.filter(({ name }) => /(^|\/)(README|build)\.md$/u.test(name)).map(({ file }) => readFileSync(file, "utf8"));
    const named = new Set([...instructions.join("\n").matchAll(/^python (\S+\.py)\b/gmu)].map((match) => match[1] ?? ""));
    assert.deepEqual([...named].sort(), ["a1-map/ask.py", "a2-loop/autocheck.py", "check.py", "check_weekend.py"]);
    for (const script of named) {
      const places = [STARTER_KIT_DIR, join(STARTER_KIT_DIR, "a3-handoff", "3-your-design")];
      assert.ok(places.some((place) => existsSync(join(place, script))), `${script} is missing`);
    }
  });

  it("links, in its instructions, only to files that exist", () => {
    for (const { file, name } of kitFiles.filter((entry) => entry.name.endsWith(".md"))) {
      for (const [, target = ""] of readFileSync(file, "utf8").matchAll(/\]\((?!https?:)([^)#]+)\)/gu)) {
        assert.ok(existsSync(join(file, "..", target)), `${name} links to ${target}, which is not there`);
      }
    }
  });

  it("marks data with a pound sign as UTF-8, so that a spreadsheet shows it properly", () => {
    for (const { file, name } of kitFiles.filter((entry) => entry.name.endsWith(".csv"))) {
      const raw = readFileSync(file);
      if (raw.some((byte) => byte > 127)) {
        assert.deepEqual([...raw.subarray(0, 3)], [0xef, 0xbb, 0xbf], `${name} needs a byte order mark`);
      }
    }
  });

  it("gives no answer to assignment 1 away on the site, in the READMEs or in the rubric", () => {
    const source = readFileSync(join(STARTER_KIT_DIR, "checks", "a1.py"), "utf8");
    const block = /TRUTH = hidden\(([\s\S]*?)\n\)/u.exec(source)?.[1] ?? "";
    const encoded = [...block.matchAll(/"([^"]+)"/gu)].map((match) => match[1]).join("");
    const truth = JSON.parse(Buffer.from(encoded, "base64").toString("utf8")) as {
      right: { entrance: string; hook_up_price_per_night: number };
    };
    const entrance = new RegExp(`\\b${truth.right.entrance}\\b`, "iu");
    const price = new RegExp(`hook-?up[^.\\n]{0,60}£${truth.right.hook_up_price_per_night}\\b`, "iu");
    const open = [
      ...rootPages(),
      join(ROOT, "README.md"),
      ...["README.md", "a1-map/README.md", "a1-map/RUBRIC.md", "a2-loop/README.md", "a3-handoff/README.md"].map((name) => join(STARTER_KIT_DIR, name)),
    ];
    for (const file of open) {
      const text = readFileSync(file, "utf8");
      assert.doesNotMatch(text, entrance, `${posixRelative(ROOT, file)} names the entrance`);
      assert.doesNotMatch(text, price, `${posixRelative(ROOT, file)} names the hook-up price`);
    }
  });
});

describe("the kit's checkers", () => {
  for (const [index, folder] of FOLDERS.entries()) {
    it(`${folder}: an untouched kit has work to do and nothing to fix`, { skip: needsPython }, () => {
      const { status, output } = run(STARTER_KIT_DIR, "check.py", `a${index + 1}`);
      assert.equal(status, 0, output);
      assert.match(output, /Summary: 0 to fix, [1-9]\d* to do/u);
      assert.doesNotMatch(output, /Traceback/u);
    });
  }

  it("works in Python's isolated mode, which leaves the kit's folder out of the search path", { skip: needsPython }, () => {
    const { status, output } = run(STARTER_KIT_DIR, "-I", "check.py", "a1");
    assert.equal(status, 0, output);
    assert.match(output, /Summary:/u);
  });

  it("reads a page in any of the ways that Windows programs save it", { skip: needsPython }, () => {
    const page = "a1-map/work/context-map.md";
    const expected = run(STARTER_KIT_DIR, "check.py", "a1").output;
    const windows = (text: string): string => text.replace(/\r?\n/gu, "\r\n");
    const saved: Record<string, (text: string) => Buffer> = {
      "UTF-16": (text) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(windows(text), "utf16le")]),
      "UTF-8 with a mark": (text) => Buffer.from(`\ufeff${windows(text)}`, "utf8"),
      "the old Windows code page": (text) => Buffer.from(windows(text), "latin1"),
    };
    for (const [name, save] of Object.entries(saved)) {
      assert.equal(runOnCopy(page, save, "check.py", "a1").output, expected, name);
    }
  });

  it("a1: the staff answer five questions, one at a time, and repeat an answer for nothing", { skip: needsPython }, () => {
    withCopy((kit) => {
      const ask = (...numbers: string[]) => run(kit, "a1-map/ask.py", ...numbers);
      assert.equal(ask("2", "3").status, 2, "two at once");
      for (const number of ["2", "3", "5", "7"]) {
        assert.equal(ask(number).status, 0);
      }
      assert.match(ask("2").output, /You have 1 question left/u);
      assert.equal(ask("11").status, 0);
      assert.equal(ask("12").status, 1, "a sixth question");
      assert.match(run(kit, "check.py", "a1").output, /5 of your 5 questions used/u);
    });
  });

  it("a1: an empty line inside the map, or a number typed as 5., costs no row", { skip: needsPython }, () => {
    const map = "a1-map/work/context-map.md";
    const before = /(\d+) of 10 rows are complete/u.exec(run(STARTER_KIT_DIR, "check.py", "a1").output)?.[1];
    const { output } = runOnCopy(map, (text) => text.replace("| 5 |", "\n| 5. |").replace("| 8 |", "\n| 8 |"), "check.py", "a1");
    assert.doesNotMatch(output, /Traceback/u);
    assert.equal(/(\d+) of 10 rows are complete/u.exec(output)?.[1], before);
  });

  it("a1: a fact may name a paper, a person or the page of answers as its source", { skip: needsPython }, () => {
    const facts = "\n- One. [booking-terms-2027]\n- Two. [Callum, 2 June]\n- Three. [questions-asked]\n- Four. [my own guess]\n";
    assert.match(runOnCopy("a1-map/desk/CONTEXT.md", () => `# Desk\n${facts}`, "check.py", "a1").output, /3 facts name a source in square brackets/u);
  });

  it("a1: a desk note over the limit has to be fixed", { skip: needsPython }, () => {
    const { status, output } = runOnCopy("a1-map/desk/CONTEXT.md", (text) => `${text}\n${"more words ".repeat(140)}`, "check.py", "a1");
    assert.equal(status, 1, output);
    assert.match(output, /limit is 250/u);
  });

  it("a2: evidence that is not in the log has to be fixed", { skip: needsPython }, () => {
    const { status, output } = runOnCopy(
      "a2-loop/work/iceberg.md",
      (text) => text.replace("| Event | | |", "| Event | A guest got a wrong answer. | E77 |"),
      "check.py",
      "a2",
    );
    assert.equal(status, 1, output);
    assert.match(output, /do not exist/u);
  });

  it("a2: a loop may be written in any order, and its label has to fit its signs", { skip: needsPython }, () => {
    const page = (label: string, order: string): string => `# The loops

| # | Cause | Effect | + or - | Delay? | Evidence |
|---|---|---|---|---|---|
| 1 | apples | pears | + | no | E01, E02 |
| 2 | plums | apples | + | yes | E03, E04 |
| 3 | pears | Plums | - | no | W1, W2 |

| Loop | Links, in order | R or B | What it does |
|---|---|---|---|
| The fruit loop | ${order} | ${label} | It goes round |
`;
    for (const order of ["1, 3, 2", "1, 2, 3", "1 -> 3 -> 2 -> 1"]) {
      assert.match(runOnCopy("a2-loop/work/loop.md", () => page("B", order), "check.py", "a2").output, /The fruit loop: closes, 1 minus sign\(s\), so B/u, order);
    }
    assert.match(runOnCopy("a2-loop/work/loop.md", () => page("R", "1, 2, 3"), "check.py", "a2").output, /\[fix\].*this loop is B, not R/u);
    assert.match(runOnCopy("a2-loop/work/loop.md", () => page("B", "1, 2"), "check.py", "a2").output, /\[fix\].*does not close/u);
  });

  it("a2: an answer may start with the price, and an empty one is not filled from the line below", { skip: needsPython }, () => {
    withCopy((kit) => {
      mkdirSync(join(kit, "a2-loop/desk-now/out"));
      const reply = (text: string): string => {
        writeFileSync(join(kit, "a2-loop/desk-now/out/02.md"), text);
        return run(kit, "check.py", "a2").output;
      };
      for (const answer of ["£7 each, ordered the day before.", "**£7**", "A breakfast basket costs £7."]) {
        assert.match(reply(`ANSWER: ${answer}\nFACT: the price list\n`), /02 the breakfast basket\s+right/u, answer);
      }
      assert.match(reply("ANSWER: £5 each.\nFACT: £7\n"), /02 the breakfast basket\s+WRONG/u);
      assert.match(reply("ANSWER:\nFACT: £7\n"), /02 the breakfast basket\s+READ IT no ANSWER line/u);
    });
  });

  it("a2: the change test finds the new price on any page of the new desk", { skip: needsPython }, () => {
    for (const page of ["CLAUDE.md", "facts.md", "prices.md"]) {
      withCopy((kit) => {
        const desk = join(kit, "a2-loop/desk-next");
        mkdirSync(join(desk, "out"));
        writeFileSync(join(desk, "CLAUDE.md"), "Answer each email from the pages in this folder.\n");
        writeFileSync(join(desk, page), "The breakfast basket is £8 each.\n");
        writeFileSync(join(desk, "out/02.md"), "ANSWER: A basket costs £8.\nFACT: The breakfast basket is £8 each.\n");
        assert.match(run(kit, "check.py", "a2").output, /\[ok\]\s+one change, and the next reply is right/u, page);
      });
    }
  });

  it("a2: a reply that the checker cannot judge goes to a person", { skip: needsPython }, () => {
    withCopy((kit) => {
      mkdirSync(join(kit, "a2-loop/desk-now/out"));
      writeFileSync(join(kit, "a2-loop/desk-now/out/02.md"), "ANSWER: Please see the board by the gate.\nFACT: the board\n\nHello ...\n");
      const { status, output } = run(kit, "check.py", "a2");
      assert.equal(status, 0, output);
      assert.match(output, /02 the breakfast basket\s+READ IT/u);
      assert.match(output, /measured: 0 of 1 replies are right/u);
    });
  });

  it("a2: the automatic check lets a quoted fact and an honest gap through, and stops an invented one", { skip: needsPython }, () => {
    withCopy((kit) => {
      const desk = join(kit, "a2-loop/desk-next");
      mkdirSync(join(desk, "out"));
      assert.match(run(kit, "a2-loop/autocheck.py", "try").output, /First put your facts in desk-next\/facts\.md/u);
      writeFileSync(join(desk, "facts.md"), "# Facts\n\n- the boat's colour: blue, and it's for hire\n");
      const draft = (fact: string): number | null => {
        writeFileSync(join(desk, "out/01.md"), `ANSWER: See below.\nFACT: ${fact}\n\nHello ...\n`);
        return run(kit, "a2-loop/autocheck.py", "file", "out/01.md").status;
      };
      assert.equal(draft("the boat's colour: blue, and it's for hire"), 0);
      assert.equal(draft("The boat\u2019s colour: blue, and it\u2019s for hire."), 0, "the shape of an apostrophe does not change a fact");
      assert.equal(draft("not known"), 0);
      assert.equal(draft("the boat's colour: red"), 1);

      writeFileSync(join(desk, "facts.md"), "# Facts\n\n- The boat leaves at 10:00.\n- Dogs may come on the boat, on a lead.\n");
      assert.equal(draft("Dogs may come on the boat, on a lead."), 0, "a fact is any line with words on it, with or without a colon");
      assert.equal(draft("# Facts"), 1, "a heading is not a fact");

      assert.equal(run(kit, "a2-loop/autocheck.py", "on").status, 0);
      const settings = JSON.parse(readFileSync(join(desk, ".claude/settings.json"), "utf8")) as { hooks?: object; permissions?: object };
      assert.ok(settings.hooks !== undefined && settings.permissions !== undefined, "it adds the check and keeps the other settings");

      // What Claude Code sends after a tool has run. A shell command can save any number of drafts.
      const after = (event: object) =>
        spawnSync(python ?? "python", ["a2-loop/autocheck.py", "hook"], { cwd: kit, encoding: "utf8", input: JSON.stringify(event) });
      const saved = { tool_name: "Write", tool_input: { file_path: join(desk, "out/01.md") } };
      const ran = { tool_name: "Bash", tool_input: { command: "cat facts.md" } };
      draft("The boat leaves at 11:00.");
      for (const event of [saved, ran]) {
        const { status, stderr } = after(event);
        assert.equal(status, 2, event.tool_name);
        assert.match(stderr, /out\/01\.md does not pass[\s\S]*nearest line there is:\s+- The boat leaves at 10:00\./u);
      }
      assert.equal(after({ tool_name: "Write", tool_input: { file_path: join(desk, "CLAUDE.md") } }).status, 0, "only drafts are checked");
      draft("The boat leaves at 10:00.");
      assert.deepEqual([saved, ran].map((event) => after(event).status), [0, 0]);
      assert.equal(run(kit, "a2-loop/autocheck.py", "off").status, 0);
      assert.deepEqual(
        JSON.parse(readFileSync(join(desk, ".claude/settings.json"), "utf8")),
        JSON.parse(readFileSync(join(STARTER_KIT_DIR, "a2-loop/desk-next/.claude/settings.json"), "utf8")),
      );
    });
  });

  it("a3: the example handoff is complete, and the student writes the other three", { skip: needsPython }, () => {
    const { output } = run(STARTER_KIT_DIR, "check.py", "a3");
    assert.match(output, /\[ok\]\s+review\.md: all five parts are there/u);
    for (const name of ["messages.md", "warden.md", "boards.md"]) {
      assert.match(output, new RegExp(`\\[to do\\]\\s+${name}: not written yet`, "u"));
    }
  });

  it("a3: a guest who is listed twice, or who does not exist, is noticed in each kind of file", { skip: needsPython }, () => {
    const files: Record<string, string> = {
      "messages.csv": 'booking,name,pitch,arrive_at,message\nQ101,Abara,M-05,15:00,"M-05, 15:00"\nQ101,Abara,M-06,16:00,"M-06, 16:00"\nQ199,Nobody,M-01,15:00,"M-01, 15:00"\n',
      "warden-sheet.csv": "arrive_at,pitch,booking,name,switch_on_power,note\n15:00,M-05,Q101,Abara,no,\n16:00,M-05,Q101,Abara,no,\n15:00,M-01,Q199,Nobody,no,\n",
      "field-boards.md": "## Meadow\n- M-05: Abara, 15:00\n\n## Orchard\n- O-03: Abara, 15:00\n",
    };
    withCopy((kit) => {
      mkdirSync(join(kit, "a3-handoff/3-your-design/out"));
      for (const [name, text] of Object.entries(files)) {
        writeFileSync(join(kit, "a3-handoff/3-your-design/out", name), text);
      }
      const { output } = run(kit, "a3-handoff/3-your-design/check_weekend.py", "files");
      for (const name of Object.keys(files)) {
        assert.ok(output.includes(`${name}: Q101 Abara is listed 2 times`), `${name}\n${output}`);
      }
      assert.match(output, /messages\.csv: Q199 \(no such booking\)/u);
      assert.match(output, /warden-sheet\.csv: Q199 \(no such booking\)/u);
    });
  });

  it("a3: the message itself has to say the pitch and the time, and a name has to be on its own board", { skip: needsPython }, () => {
    withCopy((kit) => {
      const out = join(kit, "a3-handoff/3-your-design/out");
      mkdirSync(out);
      writeFileSync(join(out, "messages.csv"), 'booking,name,pitch,arrive_at,message\nQ101,Abara,M-05,15:00,"Hello Abara, your pitch is M-06."\n');
      writeFileSync(join(out, "warden-sheet.csv"), "arrive_at,pitch,booking,name,switch_on_power,note\n15:00,M-05,Q101,Abara,no,\n");
      writeFileSync(join(out, "field-boards.md"), "## River\n- M-05: Abara, 15:00\n");
      const { output } = run(kit, "a3-handoff/3-your-design/check_weekend.py", "files");
      assert.match(output, /Q101 Abara: the text of the message does not say M-05/u);
      assert.match(output, /Q101 Abara: the text of the message does not say 15:00/u);
      assert.match(output, /Abara has pitch M-05, and stands on the board for River/u);
    });
  });

  it("a3: what a guest asks about the time is a rule too", { skip: needsPython }, () => {
    const plan = (time: string): string => `booking,name,pitch,arrive_at\nQ103,Cho,M-09,${time}\nQ116,Petrov,M-03,17:30\n`;
    const check = (time: string): string =>
      runOnCopy("a3-handoff/3-your-design/decisions.csv", () => plan(time), "a3-handoff/3-your-design/check_weekend.py", "decisions").output;
    assert.match(check("19:30"), /Q103 Cho: asked for 'as early as we can, please', and got 19:30/u);
    assert.doesNotMatch(check("15:00"), /Q103 Cho: asked/u);
    assert.match(check("15:00"), /Q116 Petrov: asked for 'not before 18:00, please', and got 17:30/u);
  });

  it("a3: the review may be written without naming decisions.csv, and the other handoffs may not", { skip: needsPython }, () => {
    const review = "a3-handoff/3-your-design/handoffs/review.md";
    const without = readFileSync(join(STARTER_KIT_DIR, review), "utf8").replaceAll("decisions.csv", "the plan");
    assert.match(runOnCopy(review, () => without, "check.py", "a3").output, /\[ok\]\s+review\.md: all five parts/u);
    const warden = "a3-handoff/3-your-design/handoffs/warden.md";
    assert.match(runOnCopy(warden, () => without, "check.py", "a3").output, /\[fix\]\s+warden\.md: never mentions decisions\.csv/u);
  });

  it("a3: the late change is found by what changed, so that it works with another guest too", { skip: needsPython }, () => {
    const bookings = "a3-handoff/3-your-design/bookings.csv";
    const untouched = run(STARTER_KIT_DIR, "check.py", "a3").output;
    assert.match(untouched, /set dogs to 1 for Q113/u);
    const gupta = (text: string): string => text.replace("Q107,Gupta,4,large tent,no,0,", "Q107,Gupta,4,large tent,no,1,");
    const { output } = runOnCopy(bookings, gupta, "check.py", "a3");
    assert.doesNotMatch(output, /set dogs to 1 for Q113/u);
    assert.match(output, /the three files are not all there yet/u);
  });

  it("a3: a data file that has lost a column gets a sentence, not a crash", { skip: needsPython }, () => {
    const { status, output } = runOnCopy("a3-handoff/3-your-design/bookings.csv", (text) => text.replace("power", "electric"), "check.py", "a3");
    assert.notEqual(status, 0, output);
    assert.match(output, /has lost its column power\. Copy the file again/u);
    assert.doesNotMatch(output, /Traceback/u);
  });

  it("a3: the weekend check says FAIL, and does not crash, when a booking is missing", { skip: needsPython }, () => {
    const { status, output } = runOnCopy(
      "a3-handoff/3-your-design/decisions.csv",
      () => "booking,name,pitch,arrive\nQ101,Abara,M-05,15:00\n",
      "a3-handoff/3-your-design/check_weekend.py",
      "decisions",
    );
    assert.notEqual(status, 0, output);
    assert.match(output, /FAIL/u);
    assert.doesNotMatch(output, /Traceback/u);
  });
});
