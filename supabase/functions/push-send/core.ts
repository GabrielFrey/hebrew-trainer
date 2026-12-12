/**
 * Pure parts of the push sender: texts in the device language, APNs request shape, dead-token rules.
 * No Deno or network here, so the Node tests import it as is (packages/grading/test/push.test.ts).
 */

export type PushKind = "friend_request" | "friend_accepted" | "challenge_new" | "challenge_accepted" | "challenge_result" | "league_result" | "badge";
export type Plural = Partial<Record<"one" | "two" | "few" | "many" | "other", string>>;
export type LangStrings = {
  push: Record<string, { title: string; body: string }>;
  league: Record<string, string>;
  days: Plural;
};
export type Strings = Record<string, LangStrings>;
export type PushText = { title: string; body: string; url: string };

const LEAGUES = ["copper", "bronze", "silver", "gold", "platinum", "jade", "topaz", "diamond"];

function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (all, key: string) => (key in vars ? String(vars[key]) : all));
}

function plural(lang: string, forms: Plural, count: number): string {
  let rule = "other";
  try {
    rule = new Intl.PluralRules(lang).select(count);
  } catch {
    rule = count === 1 ? "one" : "other";
  }
  const form = forms[rule as keyof Plural] ?? forms.other ?? "{count}";
  return fill(form, { count });
}

function textOf(value: unknown, lang: string): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    const map = value as Record<string, unknown>;
    const picked = map[lang] ?? map.en;
    if (typeof picked === "string") return picked;
  }
  return "";
}

/** The notification a person reads, in their language (English when a language is missing). */
export function pushText(kind: PushKind, args: Record<string, unknown>, lang: string, strings: Strings): PushText | null {
  const s = strings[lang] ?? strings.en;
  if (!s) return null;
  const handle = typeof args.handle === "string" ? args.handle : "";
  const days = typeof args.days === "number" ? plural(lang, s.days, args.days) : "";
  let key: string = kind;
  const vars: Record<string, string | number> = { handle, days };
  let url = "biti://friends";
  if (kind === "challenge_result") {
    key = `challenge_${args.result === "won" || args.result === "lost" ? args.result : "draw"}`;
  } else if (kind === "league_result") {
    key = `league_${args.result === "up" || args.result === "down" ? args.result : "stay"}`;
    const tier = typeof args.tier === "number" ? Math.min(8, Math.max(1, Math.round(args.tier))) : 1;
    vars.league = s.league[LEAGUES[tier - 1]] ?? LEAGUES[tier - 1];
    vars.rank = typeof args.rank === "number" ? args.rank : "";
    url = "biti://league";
  } else if (kind === "badge") {
    vars.badge = typeof args.badge === "string" ? args.badge : "";
    vars.event = textOf(args.title, lang);
    url = "biti://league";
  }
  const template = s.push[key] ?? strings.en?.push[key];
  if (!template) return null;
  return { title: fill(template.title, vars).trim(), body: fill(template.body, vars).trim(), url };
}

export function apnsUrl(token: string, sandbox: boolean): string {
  return `https://${sandbox ? "api.sandbox.push.apple.com" : "api.push.apple.com"}/3/device/${token}`;
}

/** expo-notifications on iOS reads the notification's `data` from the `body` key, so the link goes there too. */
export function apnsBody(text: PushText): string {
  return JSON.stringify({ aps: { alert: { title: text.title, body: text.body }, sound: "default" }, url: text.url, body: { url: text.url } });
}

/** APNs says this token will never work again: forget it. */
export function isDeadToken(status: number, reason: string | undefined): boolean {
  return status === 410 || (status === 400 && (reason === "BadDeviceToken" || reason === "DeviceTokenNotForTopic"));
}

export function base64url(bytes: Uint8Array | string): string {
  const raw = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
  let bin = "";
  for (const b of raw) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Header and claims of the APNs provider token; the caller signs `${header}.${claims}` with ES256. */
export function apnsJwtParts(keyId: string, teamId: string, nowSeconds: number): string {
  return `${base64url(JSON.stringify({ alg: "ES256", kid: keyId }))}.${base64url(JSON.stringify({ iss: teamId, iat: nowSeconds }))}`;
}
