import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  PROGRESS_KEY,
  QuizDataError,
  createRng,
  lintQuiz,
  parseQuiz,
  presentOptions,
  readProgress,
  recordResult,
  scoreAnswers,
  shuffle,
  wordCount,
  type KeyValueStore,
} from "../src/quiz-core.ts";

function memoryStore(initial: Record<string, string> = {}): KeyValueStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

const VALID = {
  id: "demo",
  questions: [
    {
      id: "d1",
      prompt: "Which mode comes first?",
      options: ["Empathize with people", "Prototype an idea", "Test the idea", "Define the need"],
      answer: 0,
      why: "You cannot frame a problem you have not yet seen through someone else's eyes.",
    },
  ],
};

describe("parseQuiz", () => {
  it("accepts well-formed data", () => {
    const quiz = parseQuiz(VALID);
    assert.equal(quiz.id, "demo");
    assert.equal(quiz.questions.length, 1);
    assert.equal(quiz.questions[0]?.answer, 0);
  });

  it("rejects data that is not an object", () => {
    assert.throws(() => parseQuiz([]), QuizDataError);
    assert.throws(() => parseQuiz(null), QuizDataError);
  });

  it("rejects an empty question list", () => {
    assert.throws(() => parseQuiz({ id: "x", questions: [] }), /non-empty array/u);
  });

  it("rejects an answer index that is out of range", () => {
    const bad = { id: "x", questions: [{ ...VALID.questions[0], answer: 4 }] };
    assert.throws(() => parseQuiz(bad), /index of one of the options/u);
  });

  it("rejects a missing explanation", () => {
    const bad = { id: "x", questions: [{ ...VALID.questions[0], why: " " }] };
    assert.throws(() => parseQuiz(bad), /"why"/u);
  });

  it("rejects duplicate question ids", () => {
    const question = VALID.questions[0];
    assert.throws(() => parseQuiz({ id: "x", questions: [question, question] }), /duplicate question id/u);
  });
});

describe("wordCount", () => {
  it("counts runs of non-space characters", () => {
    assert.equal(wordCount("  how might   we\nhelp "), 4);
    assert.equal(wordCount(""), 0);
    assert.equal(wordCount("point-of-view"), 1);
  });
});

describe("lintQuiz", () => {
  it("passes options with equal word counts and similar lengths", () => {
    assert.deepEqual(lintQuiz(parseQuiz(VALID)), []);
  });

  it("flags options with different word counts as an error", () => {
    const quiz = parseQuiz({
      id: "x",
      questions: [{ ...VALID.questions[0], options: ["One", "Two words", "Three", "Four"] }],
    });
    const issues = lintQuiz(quiz);
    assert.ok(issues.some((issue) => issue.severity === "error" && /same number of words/u.test(issue.message)));
  });

  it("warns when one option is much longer than the others", () => {
    const quiz = parseQuiz({
      id: "x",
      questions: [
        {
          ...VALID.questions[0],
          options: ["Extraordinarily comprehensive", "A b", "C d", "E f"],
        },
      ],
    });
    const issues = lintQuiz(quiz);
    assert.ok(issues.some((issue) => issue.severity === "warning" && /characters/u.test(issue.message)));
  });

  it("flags identical options and banned catch-all answers", () => {
    const duplicate = parseQuiz({
      id: "x",
      questions: [{ ...VALID.questions[0], options: ["Same thing", "same thing", "Other one", "Third one"] }],
    });
    assert.ok(lintQuiz(duplicate).some((issue) => /identical/u.test(issue.message)));

    const catchAll = parseQuiz({
      id: "y",
      questions: [
        { ...VALID.questions[0], options: ["All of the above", "Some of the these", "One of the three", "Two of the four"] },
      ],
    });
    assert.ok(lintQuiz(catchAll).some((issue) => /not allowed/u.test(issue.message)));
  });
});

describe("shuffle and presentOptions", () => {
  it("is deterministic for a given seed and keeps every item", () => {
    const items = ["a", "b", "c", "d", "e"];
    const first = shuffle(items, createRng(42));
    const second = shuffle(items, createRng(42));
    assert.deepEqual(first, second);
    assert.deepEqual([...first].sort(), items);
    assert.deepEqual(items, ["a", "b", "c", "d", "e"], "input is not mutated");
  });

  it("produces different orders for different seeds", () => {
    const items = Array.from({ length: 12 }, (_, index) => index);
    assert.notDeepEqual(shuffle(items, createRng(1)), shuffle(items, createRng(2)));
  });

  it("marks exactly one presented option as correct", () => {
    const question = parseQuiz(VALID).questions[0];
    assert.ok(question);
    for (let seed = 0; seed < 25; seed += 1) {
      const presented = presentOptions(question, createRng(seed));
      const correct = presented.filter((option) => option.correct);
      assert.equal(correct.length, 1);
      assert.equal(correct[0]?.text, "Empathize with people");
    }
  });

  it("puts the correct answer in every position over many shuffles", () => {
    const question = parseQuiz(VALID).questions[0];
    assert.ok(question);
    const positions = new Set<number>();
    for (let seed = 0; seed < 200; seed += 1) {
      positions.add(presentOptions(question, createRng(seed)).findIndex((option) => option.correct));
    }
    assert.deepEqual([...positions].sort(), [0, 1, 2, 3]);
  });
});

describe("scoring and progress", () => {
  it("counts first-attempt successes", () => {
    assert.deepEqual(scoreAnswers([true, false, true]), { correct: 2, total: 3 });
  });

  it("keeps the best score and counts attempts", () => {
    const store = memoryStore();
    assert.deepEqual(recordResult(store, "lesson-1", { correct: 2, total: 4 }), { best: 2, total: 4, attempts: 1 });
    assert.deepEqual(recordResult(store, "lesson-1", { correct: 4, total: 4 }), { best: 4, total: 4, attempts: 2 });
    assert.deepEqual(recordResult(store, "lesson-1", { correct: 3, total: 4 }), { best: 4, total: 4, attempts: 3 });
    assert.deepEqual(readProgress(store), { "lesson-1": { best: 4, total: 4, attempts: 3 } });
  });

  it("survives corrupt or unavailable storage", () => {
    assert.deepEqual(readProgress(memoryStore({ [PROGRESS_KEY]: "{not json" })), {});
    assert.deepEqual(readProgress(memoryStore({ [PROGRESS_KEY]: '{"a": 1}' })), {});
    const throwing: KeyValueStore = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    assert.deepEqual(readProgress(throwing), {});
    assert.deepEqual(recordResult(throwing, "q", { correct: 1, total: 1 }), { best: 1, total: 1, attempts: 1 });
  });
});
