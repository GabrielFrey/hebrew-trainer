// Writes the static privacy, terms and support pages in docs/ (GitHub Pages) from the app's English
// strings, so the pages say exactly what the app says. Run after changing privacy.*, social.terms.* or
// the support address:  node --experimental-strip-types scripts/site_pages.mjs   (--check: only compare)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { en } from "../packages/i18n/src/en.ts";

const root = new URL("../", import.meta.url);
const UPDATED = "2026-12-20";
const EMAIL = readFileSync(new URL("apps/mobile/lib/support.ts", root), "utf8").match(/SUPPORT_EMAIL = "([^"]+)"/)[1];
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const p = (s) => `<p>${esc(s)}</p>`;
const mail = `<p><a href="mailto:${EMAIL}">${EMAIL}</a></p>`;
const nav = (here) =>
  `<nav class="links"><a href="../">Home</a>${[["privacy", "Privacy policy"], ["terms", "Terms of use"], ["support", "Support"]]
    .filter(([slug]) => slug !== here)
    .map(([slug, name]) => `<a href="../${slug}/">${name}</a>`)
    .join("")}</nav>`;

function page(slug, title, description, body) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Biti</title>
<meta name="description" content="${esc(description)}">
<link rel="icon" href="../assets/favicon.ico">
<link rel="stylesheet" href="../assets/site.css">
</head>
<body>
<main>
<header class="brand"><img src="../assets/icon.png" alt="" width="48" height="48"><span>Biti</span></header>
<h1>${esc(title)}</h1>
<p class="muted">Last updated: ${UPDATED}</p>
${body.join("\n")}
${nav(slug)}
</main>
</body>
</html>
`;
}

const pv = en.privacy;
const tm = en.social.terms;
const pages = {
  privacy: page("privacy", "Privacy policy", "What Biti stores, who can see it, and how to delete it.", [
    ...[pv.intro, pv.device, pv.network, pv.account, pv.visible, pv.delete, pv.analytics, pv.children, pv.contact].map(p),
    mail,
    `<p class="muted">The app shows this policy in the interface language you pick (English, Russian, Ukrainian, Hebrew, Spanish or French).</p>`,
  ]),
  terms: page("terms", tm.title, "Rules for accounts, friends and leagues in Biti.", [
    ...[tm.intro, tm.conduct, tm.fair, tm.moderation, tm.account, tm.content, pv.contact].map(p),
    mail,
  ]),
  support: page("support", "Support", "Help and contact for Biti, the Modern Hebrew course.", [
    p(pv.contact),
    mail,
    `<p>You can also open an issue on <a href="https://github.com/GabrielFrey/hebrew-trainer/issues">GitHub</a>. Please do not post personal information there.</p>`,
    `<h2>Common questions</h2>`,
    `<ul>`,
    `<li><strong>Does Biti need an internet connection?</strong> Not for lessons: they, the answer checks and your progress work on the device. Friends, leagues and the online copy of your progress need a connection.</li>`,
    `<li><strong>Do I need an account?</strong> No. An account (with Apple or by email) is only needed for friends, weekly leagues and moving your progress to a new phone.</li>`,
    `<li><strong>Where is my progress stored?</strong> On your device, and when you are online also as a copy on the server, so it can be restored. Without an account the copy is tied to a random identifier.</li>`,
    `<li><strong>How do I delete my data?</strong> On the Account screen: “Delete account” removes the account and everything tied to it; without an account, “Delete my data from the cloud” removes the online copy and stops copying.</li>`,
    `<li><strong>How do I report a player or a name?</strong> Tap the player in the league or in Friends and choose Report or Block. We check reports.</li>`,
    `<li><strong>What does “Beta” mean on the Ukrainian, Spanish and French courses?</strong> Part of those translations is machine-generated and still being reviewed by native speakers, and later lessons show glosses in English for now. Corrections are very welcome.</li>`,
    `</ul>`,
    `<p>Read the <a href="../privacy/">privacy policy</a> and the <a href="../terms/">terms of use</a>.</p>`,
  ]),
};

const check = process.argv.includes("--check");
let stale = 0;
for (const [slug, html] of Object.entries(pages)) {
  const file = new URL(`docs/${slug}/index.html`, root);
  let old = "";
  try {
    old = readFileSync(file, "utf8");
  } catch {}
  if (old === html) continue;
  stale += 1;
  if (check) console.log(`docs/${slug}/index.html is out of date`);
  else {
    mkdirSync(new URL(`docs/${slug}/`, root), { recursive: true });
    writeFileSync(file, html);
    console.log(`wrote docs/${slug}/index.html`);
  }
}
if (check && stale) process.exit(1);
