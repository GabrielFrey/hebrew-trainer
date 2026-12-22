/** Lesson themes of the verbs, in the order of the filter. Labels: `verbs.topic.<id>`. */
export const VERB_TOPICS = [
  "verbs-everyday",
  "family",
  "home",
  "food",
  "body-health",
  "clothes",
  "nature-weather",
  "animals",
  "city-transport",
  "work-money",
  "school-learning",
  "time-calendar",
  "travel",
  "feelings-character",
  "communication-tech",
  "religion-culture",
  "state-society",
] as const;

type Filterable = { binyan: string; topic?: string };

/** Themes that have a verb in this binyan, so no chip leads to an empty list. */
export function topicsFor(verbs: readonly Filterable[], binyan: string): string[] {
  const present = new Set(verbs.filter((v) => binyan === "all" || v.binyan === binyan).map((v) => v.topic));
  return VERB_TOPICS.filter((id) => present.has(id));
}

export function filterVerbs<T extends Filterable>(verbs: readonly T[], binyan: string, topic: string): T[] {
  return verbs.filter((v) => (binyan === "all" || v.binyan === binyan) && (topic === "all" || v.topic === topic));
}
