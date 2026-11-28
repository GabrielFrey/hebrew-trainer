/**
 * Biti Plus entitlements (feature flag `paywall`, OFF in 1.0). Pure (runs under node:test).
 * No store products and no payments exist yet: the only provider is StubEntitlementProvider, whose purchase()
 * always answers "store_not_configured". A real StoreKit/Play provider plugs in through EntitlementProvider.
 */
export type Product = { id: string; period: "P1M" | "P1Y"; /** Localised price from the store; null until a store is wired. */ displayPrice: string | null };

export type EntitlementState = { plus: boolean; expiresAt: string | null; source: "none" | "store" | "dev" };

export type PurchaseResult = { ok: true; state: EntitlementState } | { ok: false; reason: "store_not_configured" | "cancelled" | "failed" };

export interface EntitlementProvider {
  readonly id: string;
  products(): Promise<Product[]>;
  current(): Promise<EntitlementState>;
  purchase(productId: string): Promise<PurchaseResult>;
  restore(): Promise<EntitlementState>;
}

export const PRODUCT_IDS = ["biti.plus.monthly", "biti.plus.yearly"] as const;

export const FREE: EntitlementState = { plus: false, expiresAt: null, source: "none" };

/**
 * What Plus would cover when the paywall flag is on. The core path through A2 (alphabet, beginner,
 * Vocabulary I), street Hebrew, verbs, alphabet, review and practice stay free forever.
 */
export const PREMIUM_STAGES: readonly string[] = ["advanced", "fluent", "idioms", "literary"];

export function isPremiumStage(stageId: string | undefined): boolean {
  return Boolean(stageId && PREMIUM_STAGES.includes(stageId));
}

export function isActive(state: EntitlementState, now: Date = new Date()): boolean {
  if (!state.plus) return false;
  return !state.expiresAt || new Date(state.expiresAt).getTime() > now.getTime();
}

/** Whether a lesson in `stageId` needs Plus. Already-completed lessons stay open (never take away progress). */
export function needsPlus(opts: { paywall: boolean; stageId: string | undefined; state: EntitlementState; completed?: boolean; now?: Date }): boolean {
  if (!opts.paywall || opts.completed) return false;
  return isPremiumStage(opts.stageId) && !isActive(opts.state, opts.now);
}

export class StubEntitlementProvider implements EntitlementProvider {
  readonly id = "stub";
  private state: EntitlementState;
  constructor(initial: EntitlementState = FREE) {
    this.state = initial;
  }
  async products(): Promise<Product[]> {
    return PRODUCT_IDS.map((id) => ({ id, period: id.endsWith("yearly") ? "P1Y" : "P1M", displayPrice: null }));
  }
  async current(): Promise<EntitlementState> {
    return this.state;
  }
  async purchase(): Promise<PurchaseResult> {
    return { ok: false, reason: "store_not_configured" };
  }
  async restore(): Promise<EntitlementState> {
    return this.state;
  }
  /** Development builds only: lets QA see the Plus state without a store. */
  grantForDevelopment(): EntitlementState {
    this.state = { plus: true, expiresAt: null, source: "dev" };
    return this.state;
  }
}

export function parseState(raw: string | null): EntitlementState {
  try {
    const v = raw ? JSON.parse(raw) : null;
    if (v && typeof v.plus === "boolean") return { plus: v.plus, expiresAt: v.expiresAt ?? null, source: v.source === "store" || v.source === "dev" ? v.source : "none" };
  } catch {
    /* fall through */
  }
  return FREE;
}
