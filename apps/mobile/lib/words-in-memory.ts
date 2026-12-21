import { useEffect, useState } from "react";
import { api } from "@/lib/api";

/** Words in memory, the count that unlocks Biti's outfits. Cached so the path does not wait for it. */
let cached: number | null = null;

export function useWordsInMemory(refresh?: unknown): number {
  const [words, setWords] = useState(cached ?? 0);
  useEffect(() => {
    let live = true;
    api<{ words: number }>("/me/stats")
      .then((s) => {
        cached = s.words;
        if (live) setWords(s.words);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [refresh]);
  return words;
}
