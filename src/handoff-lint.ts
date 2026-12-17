/**
 * Read a handoff the way a stranger would: is each of the five parts there, and does
 * anything in it make sense only to somebody who was in the room?
 *
 * This is a rough check of wording. It cannot tell whether the handoff is wise.
 */

export interface Finding {
  readonly good: boolean;
  readonly message: string;
}

interface Part {
  readonly name: string;
  readonly signs: RegExp;
  readonly missing: string;
}

const PARTS: readonly Part[] = [
  {
    name: "Goal",
    signs: /\b(goal|objective|purpose|so that|in order to)\b/iu,
    missing: "Goal: say what the work is for, and who will use it.",
  },
  {
    name: "What you are given",
    signs: /\b(given|input|inputs|source|sources|you have|read|use)\b[^\n]*(?:\n[^\n]*){0,3}?[\w-]+\.[a-z]{2,5}\b/iu,
    missing: "What you are given: name the files, and say which one to trust if two disagree.",
  },
  {
    name: "What you may not decide",
    signs:
      /\b(?:may not|must not|not yours|already (?:settled|decided)|out of scope|leave .{1,30} alone|(?:do not|don't|never|cannot|can't|should not|shouldn't) (?:\w+ )?(?:decide|change|choose|pick|invent|guess|edit|alter|move|swap|add|remove|delete|touch|send|promise|offer|fix))\b/iu,
    missing: "What you may not decide: say what is settled, and what to do about a disagreement.",
  },
  {
    name: "What to hand back",
    signs: /\b(hand back|return|output|deliver|write|save|produce)\b[^\n]*(?:\n[^\n]*){0,3}?(?:[\w-]+\.[a-z]{2,5}\b|\blist\b|\btable\b|\bcolumns?\b)/iu,
    missing: "What to hand back: one file or one short list, with its name and its shape.",
  },
  {
    name: "How you know it is done",
    signs: /\b(done when|you know it is done|it is done|done check|pass(?:es)?\b|must be \d+|exactly \d+|there are \d+|run\b[^\n]*\b(?:check|test)s?)/iu,
    missing: "How you know it is done: give a check that comes back pass or fail.",
  },
];

/**
 * Words that point at something a new agent has never seen. "How you know" is fine, so it is matched
 * as well and then left out. (Looking behind a match would stop the whole script in older Safaris.)
 */
const INSIDER =
  /\b(as (?:we )?(?:discussed|agreed|mentioned|said)|as before|as usual|the usual|like last time|the above|see above|earlier in (?:this|our) chat|(?:how )?you know(?! (?:it is|it's|that it is) done)|same as the others?)\b/giu;

/** Words that sound like a standard and cannot be checked. */
const VAGUE = /\b(looks? good|high[- ]quality|good quality|as needed|as appropriate|where necessary|etc\.?|and so on|properly|nicely|professional)(?=\W|$)/giu;

function unique(text: string, pattern: RegExp): string[] {
  const found = [...text.matchAll(pattern)].map((match) => match[0].toLowerCase());
  return [...new Set(found.filter((phrase) => !phrase.startsWith("how ")))];
}

/** The text with straight apostrophes, and without its comments, the kit's hints, and headings that have nothing under them. */
export function written(text: string): string {
  const isHeading = (line: string): boolean => /^\s*#{1,6}\s/u.test(line);
  const lines = text
    .replace(/[\u2018\u2019]/gu, "'")
    .replace(/<!--[\s\S]*?(?:-->|$)/gu, "")
    .replace(/^[ \t]*\*Hint:.*\*[ \t]*$/gmu, "")
    .split(/\r?\n/u)
    .filter((line) => line.trim() !== "");
  return lines.filter((line, index) => !isHeading(line) || !isHeading(lines[index + 1] ?? "#  ")).join("\n");
}

export function countWords(text: string): number {
  return text.split(/\s+/u).filter((word) => /\w/u.test(word)).length;
}

export function lintHandoff(draft: string): Finding[] {
  const text = written(draft);
  const words = countWords(text);
  if (words < 5) {
    return [];
  }
  const findings: Finding[] = PARTS.map((part) =>
    part.signs.test(text) ? { good: true, message: part.name } : { good: false, message: `Not found. ${part.missing}` },
  );
  for (const phrase of unique(text, INSIDER)) {
    findings.push({ good: false, message: `"${phrase}": a new agent was not there. Write down what it refers to.` });
  }
  for (const phrase of unique(text, VAGUE)) {
    findings.push({ good: false, message: `"${phrase}": nobody can check this. What would you look at to decide?` });
  }
  if (words > 400) {
    findings.push({ good: false, message: `${words} words. Which of them does this agent not need?` });
  }
  return findings;
}

export function verdict(findings: readonly Finding[]): string {
  if (findings.length === 0) {
    return "Write or paste a handoff first.";
  }
  const open = findings.filter((finding) => !finding.good).length;
  return open === 0
    ? "All five parts seem to be there. Now give it to somebody who knows nothing about the job, and ask what they would do first."
    : `${open} ${open === 1 ? "thing" : "things"} to look at.`;
}
