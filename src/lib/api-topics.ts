import { CATEGORY_IDS, categoriesOf, categoryName } from "@/data/categories";
import type { Benchmark, Snapshot } from "@/data/types";
import { searchBenchmarks } from "./benchmark-search";
import { NOT_A_DOMAIN, olderIds } from "./model-view";
import { categoryIn } from "./search-needs";

/** Fields of work inside the "Professional work" category, which is too wide to answer "finance". `asked` is what a caller may write, `about` what a benchmark's name or description says. */
const FIELDS: Record<string, { asked: RegExp; about: RegExp }> = {
  finance: {
    asked: /^(?:financ(?:e|ial)|accounting|banking|invest(?:ing|ment)|tax(?:es)?|trading)$/,
    about: /\b(?:financ\w*|accounting|bank(?:s|ers|ing)?|investment|tax(?:es|eval)?|mortgage\w*|trading)\b/i,
  },
  legal: { asked: /^(?:legal|law)$/, about: /\b(?:legal\w*|law|lawyers?|contracts?|court|case ?law)\b/i },
  medical: {
    asked: /^(?:medic(?:al|ine)|health(?:care)?|clinical)$/,
    about: /\b(?:medic\w*|health\w*|clinic\w*|doctors?|patients?)\b/i,
  },
};
const DOMAINS = CATEGORY_IDS.filter((c) => !NOT_A_DOMAIN.has(c));
/** Topics that always have benchmarks, for the API's index and its error messages. Any other word is searched for. */
export const TOPIC_NAMES = [...Object.keys(FIELDS), ...DOMAINS];

export interface Topic {
  topic: string;
  /** How the word was read, so a caller sees when it was taken more widely than meant. */ readAs: string;
  ids: Set<string>;
}

/** The current benchmarks a topic covers: a field of work, a category, or else a search of names and descriptions. */
export function readTopic(snapshot: Snapshot, topic: string): Topic | undefined {
  const word = topic.trim().toLowerCase(),
    older = olderIds(snapshot);
  const live = snapshot.benchmarks.filter(
      (b) => !b.proxy && !b.stoppedPublishing && !older.has(b.id) && categoriesOf(b).some((c) => !NOT_A_DOMAIN.has(c)),
    ),
    whole = live.filter((b) => !b.variantOf);
  const found = (readAs: string, list: Benchmark[]): Topic | undefined =>
    list.length ? { topic: word, readAs, ids: new Set(list.map((b) => b.id)) } : undefined;

  const field = Object.entries(FIELDS).find(([, f]) => f.asked.test(word));
  if (field) {
    const [name, { about }] = field,
      work = live.filter((b) => categoriesOf(b).includes("professional"));
    // A board that covers many fields gives way to its own part about this one, and so does another reading of it under the same name.
    const parts = work.filter((b) => b.variantOf && about.test(b.name)),
      split = new Set(snapshot.benchmarks.filter((b) => parts.some((p) => p.variantOf === b.id)).map((b) => b.name));
    const boards = work.filter((b) => !b.variantOf && !split.has(b.name) && about.test(`${b.name} ${b.description}`));
    return found(`benchmarks about ${name} work`, [...boards, ...parts]);
  }
  const category = DOMAINS.find((c) => c === word) ?? categoryIn(word);
  if (category)
    return found(
      `the ${categoryName(category)} category`,
      whole.filter((b) => (categoriesOf(b) as string[]).includes(category)),
    );
  return found(`benchmarks whose name or description says "${word}"`, searchBenchmarks(whole, word));
}
