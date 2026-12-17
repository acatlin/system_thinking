/**
 * The student kit: it is complete, its agents are kept to their own folders, its
 * checkers run on an untouched kit and catch broken work, and nothing public gives
 * an answer away. The Python checks are skipped where Python 3.10 or later is not
 * installed; CI has it.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

/** Change one file in a throwaway copy of the kit, and run a checker on the copy. */
function runOnCopy(file: string, edit: (text: string) => string, ...args: string[]): { status: number | null; output: string } {
  const copy = mkdtempSync(join(tmpdir(), "st-kit-"));
  try {
    cpSync(STARTER_KIT_DIR, copy, { recursive: true });
    const path = join(copy, file);
    writeFileSync(path, edit(existsSync(path) ? readFileSync(path, "utf8") : ""));
    return run(copy, ...args);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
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
      if (name !== "a1-map/room/.claude/settings.json") {
        assert.equal(data.permissions?.blockReadsOutsideWorkingDirectories, true, `${name} should keep the agent in its folder`);
      }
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

  it("names, in its README, scripts that exist", () => {
    const all = kitFiles.filter(({ name }) => name.endsWith("README.md")).map(({ file }) => readFileSync(file, "utf8")).join("\n");
    for (const script of ["check.py", "a1-map/ask.py", "a2-loop/autocheck.py", "a3-handoff/3-your-design/check_weekend.py"]) {
      assert.ok(existsSync(join(STARTER_KIT_DIR, script)), `${script} is missing`);
      assert.ok(all.includes(script.split("/").at(-1) ?? script), `no README mentions ${script}`);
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
