/**
 * Quiz logic with no DOM in it, so it can be unit-tested and reused by the
 * content checks that run in CI.
 */

export interface QuizQuestion {
  /** Stable id, unique within the site (for example "l1-q2"). */
  readonly id: string;
  readonly prompt: string;
  /** Answer options as authored. The widget shuffles them when it renders. */
  readonly options: readonly string[];
  /** Index into `options` of the single correct answer. */
  readonly answer: number;
  /** Shown after answering: why the right answer is right. */
  readonly why: string;
}

export interface QuizData {
  /** Stable id for the quiz (for example "lesson-1"). */
  readonly id: string;
  readonly questions: readonly QuizQuestion[];
}

export class QuizDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QuizDataError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireString(source: Record<string, unknown>, key: string, where: string): string {
  const value = source[key];
  if (typeof value !== "string" || value.trim() === "") {
    throw new QuizDataError(`${where}: "${key}" must be a non-empty string`);
  }
  return value;
}

/** Validate untrusted JSON and return it as typed quiz data. */
export function parseQuiz(raw: unknown): QuizData {
  if (!isRecord(raw)) {
    throw new QuizDataError("quiz: expected an object");
  }
  const id = requireString(raw, "id", "quiz");
  const rawQuestions = raw["questions"];
  if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) {
    throw new QuizDataError(`quiz ${id}: "questions" must be a non-empty array`);
  }

  const seen = new Set<string>();
  const questions = rawQuestions.map((item: unknown, index: number): QuizQuestion => {
    const where = `quiz ${id}, question ${index + 1}`;
    if (!isRecord(item)) {
      throw new QuizDataError(`${where}: expected an object`);
    }
    const questionId = requireString(item, "id", where);
    if (seen.has(questionId)) {
      throw new QuizDataError(`${where}: duplicate question id "${questionId}"`);
    }
    seen.add(questionId);

    const prompt = requireString(item, "prompt", where);
    const why = requireString(item, "why", where);

    const rawOptions = item["options"];
    if (!Array.isArray(rawOptions) || rawOptions.length < 2) {
      throw new QuizDataError(`${where}: "options" must list at least two answers`);
    }
    const options = rawOptions.map((option: unknown, optionIndex: number): string => {
      if (typeof option !== "string" || option.trim() === "") {
        throw new QuizDataError(`${where}: option ${optionIndex + 1} must be a non-empty string`);
      }
      return option;
    });

    const answer = item["answer"];
    if (typeof answer !== "number" || !Number.isInteger(answer) || answer < 0 || answer >= options.length) {
      throw new QuizDataError(`${where}: "answer" must be the index of one of the options`);
    }

    return { id: questionId, prompt, options, answer, why };
  });

  return { id, questions };
}

/** Count words the way a reader would: runs of non-space characters. */
export function wordCount(text: string): number {
  const trimmed = text.trim();
  return trimmed === "" ? 0 : trimmed.split(/\s+/u).length;
}

export interface LintIssue {
  readonly questionId: string;
  readonly severity: "error" | "warning";
  readonly message: string;
}

export interface LintOptions {
  /**
   * Largest allowed difference, in characters, between the longest and the
   * shortest option of one question before a warning is raised.
   */
  readonly maxCharSpread?: number;
}

/**
 * House rules for fair multiple-choice questions. The format of an option must
 * never hint at the answer, so every option of a question has the same number
 * of words, and the lengths in characters stay close.
 */
export function lintQuiz(data: QuizData, options: LintOptions = {}): LintIssue[] {
  const maxCharSpread = options.maxCharSpread ?? 12;
  const issues: LintIssue[] = [];

  for (const question of data.questions) {
    const counts = question.options.map(wordCount);
    const first = counts[0] ?? 0;
    if (counts.some((count) => count !== first)) {
      issues.push({
        questionId: question.id,
        severity: "error",
        message: `options must all have the same number of words (found ${counts.join(", ")})`,
      });
    }

    const lengths = question.options.map((option) => option.trim().length);
    const spread = Math.max(...lengths) - Math.min(...lengths);
    if (spread > maxCharSpread) {
      issues.push({
        questionId: question.id,
        severity: "warning",
        message: `option lengths differ by ${spread} characters (limit ${maxCharSpread})`,
      });
    }

    const normalised = question.options.map((option) => option.trim().toLowerCase());
    if (new Set(normalised).size !== normalised.length) {
      issues.push({ questionId: question.id, severity: "error", message: "two options are identical" });
    }

    if (question.options.length !== 4) {
      issues.push({
        questionId: question.id,
        severity: "warning",
        message: `expected 4 options, found ${question.options.length}`,
      });
    }

    const lower = normalised.join(" | ");
    if (/\b(all|none) of the above\b/u.test(lower)) {
      issues.push({
        questionId: question.id,
        severity: "error",
        message: '"all of the above" and "none of the above" are not allowed',
      });
    }
  }

  return issues;
}

/** A small, seedable random number generator (mulberry32). Returns values in [0, 1). */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher-Yates shuffle. Returns a new array and leaves the input untouched. */
export function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const a = result[i] as T;
    result[i] = result[j] as T;
    result[j] = a;
  }
  return result;
}

export interface PresentedOption {
  readonly text: string;
  readonly correct: boolean;
}

/** The options of one question in the order they will be shown. */
export function presentOptions(question: QuizQuestion, rng: () => number): PresentedOption[] {
  const tagged = question.options.map((text, index) => ({ text, correct: index === question.answer }));
  return shuffle(tagged, rng);
}

export interface QuizResult {
  readonly correct: number;
  readonly total: number;
}

/** Summarise first-attempt answers: `true` means the first choice was right. */
export function scoreAnswers(firstAttempts: readonly boolean[]): QuizResult {
  return { correct: firstAttempts.filter(Boolean).length, total: firstAttempts.length };
}

/* ---- Progress, kept in the browser only ---------------------------------- */

/** The subset of the Web Storage API that the progress store needs. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface QuizProgress {
  /** Best first-attempt score so far. */
  readonly best: number;
  readonly total: number;
  /** How many times the quiz has been completed. */
  readonly attempts: number;
}

export const PROGRESS_KEY = "st4a:progress:v1";

export function readProgress(store: KeyValueStore): Record<string, QuizProgress> {
  let raw: string | null;
  try {
    raw = store.getItem(PROGRESS_KEY);
  } catch {
    return {};
  }
  if (raw === null) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return {};
    }
    const result: Record<string, QuizProgress> = {};
    for (const [quizId, value] of Object.entries(parsed)) {
      if (
        isRecord(value) &&
        typeof value["best"] === "number" &&
        typeof value["total"] === "number" &&
        typeof value["attempts"] === "number"
      ) {
        result[quizId] = { best: value["best"], total: value["total"], attempts: value["attempts"] };
      }
    }
    return result;
  } catch {
    return {};
  }
}

/** Record a completed quiz and return the updated entry. Storage failures are ignored. */
export function recordResult(store: KeyValueStore, quizId: string, result: QuizResult): QuizProgress {
  const all = readProgress(store);
  const previous = all[quizId];
  const entry: QuizProgress = {
    best: Math.max(previous?.best ?? 0, result.correct),
    total: result.total,
    attempts: (previous?.attempts ?? 0) + 1,
  };
  all[quizId] = entry;
  try {
    store.setItem(PROGRESS_KEY, JSON.stringify(all));
  } catch {
    // Private browsing or a full quota: the quiz still works, it just forgets.
  }
  return entry;
}
