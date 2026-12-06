/**
 * Last response per screen, kept for the life of the app. A tab shows its previous data at once
 * on the next visit and refreshes it in the background, instead of flashing "Loading…".
 * Keys include the user id, so another account never sees the previous account's data.
 */
const store = new Map<string, unknown>();

export function screenKey(userId: string | undefined, path: string, lang?: string): string {
  return `${userId ?? "-"}:${lang ?? ""}:${path}`;
}

export function peekScreen<T>(key: string): T | undefined {
  return store.get(key) as T | undefined;
}

export function putScreen(key: string, value: unknown): void {
  store.set(key, value);
}
