import Link from "next/link";
import type { ReactNode } from "react";

/** Same address as the app (apps/mobile/lib/support.ts). */
export const SUPPORT_EMAIL = "alexfreypublic@gmail.com";
export const LEGAL_UPDATED = "2026-12-20";

/** Layout shared by the privacy, terms and support pages; the text comes from the app's own strings. */
export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 px-6 py-12">
      <h1 className="text-3xl font-bold">{title}</h1>
      <p className="text-sm text-ink-soft">Last updated: {LEGAL_UPDATED}</p>
      {children}
      <p>
        <a href={`mailto:${SUPPORT_EMAIL}`} className="text-indigo underline">
          {SUPPORT_EMAIL}
        </a>
      </p>
      <nav className="flex flex-wrap gap-5">
        <Link href="/privacy" className="text-indigo underline">Privacy policy</Link>
        <Link href="/terms" className="text-indigo underline">Terms of use</Link>
        <Link href="/support" className="text-indigo underline">Support</Link>
        <Link href="/" className="text-indigo underline">Back</Link>
      </nav>
    </main>
  );
}
