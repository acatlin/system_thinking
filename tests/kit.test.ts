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

      assert.equal(run(kit, "a2-loop/autocheck.py", "on").status, 0);
      const settings = JSON.parse(readFileSync(join(desk, ".claude/settings.json"), "utf8")) as { hooks?: object; permissions?: object };
      assert.ok(settings.hooks !== undefined && settings.permissions !== undefined, "it adds the check and keeps the other settings");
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
