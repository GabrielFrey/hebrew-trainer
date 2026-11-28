/** Runtime side of Biti Plus: the active provider, a cached state and a React hook. See docs/monetization.md. */
import { useSyncExternalStore } from "react";
import { FREE, StubEntitlementProvider, needsPlus, parseState, type EntitlementProvider, type EntitlementState } from "./entitlements-core";
import { flag } from "./flags";
import { kvGet, kvSet } from "./storage";

const KEY = "biti_entitlements_v1";
let provider: EntitlementProvider = new StubEntitlementProvider();
let state: EntitlementState = FREE;
const listeners = new Set<() => void>();

function emit(next: EntitlementState) {
  state = next;
  void kvSet(KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
}

export function setEntitlementProvider(next: EntitlementProvider) {
  provider = next;
}

export function entitlementProvider(): EntitlementProvider {
  return provider;
}

export async function loadEntitlements(): Promise<EntitlementState> {
  state = parseState(await kvGet(KEY));
  if (provider.id !== "stub") emit(await provider.current());
  return state;
}

export function entitlementState(): EntitlementState {
  return state;
}

export function paywallOn(): boolean {
  return flag("paywall");
}

export function lessonNeedsPlus(stageId: string | undefined, completed = false): boolean {
  return needsPlus({ paywall: paywallOn(), stageId, state, completed });
}

export async function purchase(productId: string) {
  const r = await provider.purchase(productId);
  if (r.ok) emit(r.state);
  return r;
}

export async function restorePurchases(): Promise<EntitlementState> {
  const next = await provider.restore();
  emit(next);
  return next;
}

export function useEntitlement(): EntitlementState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

if (paywallOn()) void loadEntitlements();
