# Monetisation (flag `paywall`, off in 1.0)

1.0 is free with no purchases. The Plus skeleton exists so a later release only needs a store provider.

## Model (proposal, prices are set by Gabriel in App Store Connect)

- **Free forever**: alphabet, beginner path and Vocabulary I (A1–A2), Street Hebrew, verbs, alphabet, practice,
  reviews, backup. No ads.
- **Biti Plus** (monthly / yearly auto-renewing subscription): Vocabulary II and III (B1–B2), Idioms, Literary
  Hebrew. Later candidates: recorded audio packs, tutor.
- Lessons already finished stay open if a subscription lapses (`needsPlus(..., completed)`).

## Code

- `lib/entitlements-core.ts` (pure, tested): `EntitlementProvider` interface, `StubEntitlementProvider`
  (no products, `displayPrice: null`, `purchase()` → `store_not_configured`), `PREMIUM_STAGES`, `needsPlus()`.
- `lib/entitlements.ts`: active provider, cached state in the on-device store (`biti_entitlements_v1`),
  `useEntitlement()`, `purchase()`, `restorePurchases()`.
- Gating: `/lessons/:slug/start` throws `plus_required`; `/curriculum/path` marks stages with `plus: true`.
- UI: `app/plus.tsx` (benefits, two plans, prices from the store only, Restore purchases, renewal terms),
  Plus chip on the path, Plus row in Profile.

## To ship real purchases

1. Create the subscription group and products `biti.plus.monthly` / `biti.plus.yearly` in App Store Connect.
2. Implement a StoreKit provider (e.g. `expo-iap` or RevenueCat) behind `EntitlementProvider` and register it
   with `setEntitlementProvider()` at startup; verify receipts.
3. Add Terms of Use (EULA) and Privacy links to the paywall, update the privacy label, then enable the flag.
