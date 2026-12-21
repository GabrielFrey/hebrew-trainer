/**
 * The remote tutor provider, kept for the phase when AI is switched on (docs/ai-core.md, phase B).
 * In this build it makes no requests and returns null. Do not import it statically from lesson code:
 * packages/grading/test/ai-core.test.ts checks that no other file imports it.
 */
import type { TutorProvider } from "./tutor-core.ts";

export const remoteProvider: TutorProvider = {
  id: "remote",
  explain: async () => null,
};
