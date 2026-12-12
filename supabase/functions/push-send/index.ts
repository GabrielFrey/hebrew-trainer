/**
 * push-send: woken every minute by pg_cron (public.push_kick) when the queue has records.
 * Claims records, writes each text in the device language and sends it straight to APNs.
 * Secrets: APNS_KEY (the .p8 file contents), APNS_KEY_ID, APNS_TEAM_ID, APNS_TOPIC (bundle id), PUSH_CRON_SECRET.
 * Deploy with --no-verify-jwt: the caller is the database, checked by the shared x-biti-cron secret.
 */
import { apnsBody, apnsJwtParts, apnsUrl, base64url, isDeadToken, pushText, type PushKind, type Strings } from "./core.ts";
import strings from "./strings.json" with { type: "json" };

const env = (name: string) => Deno.env.get(name) ?? "";
let cached: { token: string; at: number } | null = null;

async function providerToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cached && now - cached.at < 50 * 60) return cached.token;
  const pem = env("APNS_KEY").replace(/\\n/g, "\n").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const unsigned = apnsJwtParts(env("APNS_KEY_ID"), env("APNS_TEAM_ID"), now);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(unsigned)));
  cached = { token: `${unsigned}.${base64url(sig)}`, at: now };
  return cached.token;
}

async function rpc(name: string, body: unknown): Promise<unknown> {
  const res = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: env("SUPABASE_SERVICE_ROLE_KEY"),
      Authorization: `Bearer ${env("SUPABASE_SERVICE_ROLE_KEY")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${name}: ${res.status} ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

type Device = { token: string; lang: string; sandbox: boolean };
type Job = { id: number; kind: PushKind; args: Record<string, unknown>; devices: Device[] };

Deno.serve(async (req) => {
  const secret = env("PUSH_CRON_SECRET");
  if (!secret || req.headers.get("x-biti-cron") !== secret) return new Response("forbidden", { status: 403 });
  const jobs = ((await rpc("push_claim", { p_limit: 100 })) as Job[]) ?? [];
  const sent: number[] = [];
  const failed: Record<string, string> = {};
  const dead: string[] = [];
  const auth = jobs.length ? await providerToken() : "";
  for (const job of jobs) {
    let ok = false;
    let lastError = "no device";
    for (const device of job.devices) {
      const text = pushText(job.kind, job.args, device.lang, strings as Strings);
      if (!text) {
        lastError = "no text";
        continue;
      }
      try {
        const res = await fetch(apnsUrl(device.token, device.sandbox), {
          method: "POST",
          headers: {
            authorization: `bearer ${auth}`,
            "apns-topic": env("APNS_TOPIC"),
            "apns-push-type": "alert",
            "apns-priority": "10",
            "content-type": "application/json",
          },
          body: apnsBody(text),
        });
        if (res.ok) {
          ok = true;
          await res.body?.cancel();
          continue;
        }
        const reason = ((await res.json().catch(() => ({}))) as { reason?: string }).reason;
        if (isDeadToken(res.status, reason)) dead.push(device.token);
        lastError = `${res.status} ${reason ?? ""}`.trim();
      } catch (err) {
        lastError = String(err).slice(0, 200);
      }
    }
    if (ok || job.devices.length === 0) sent.push(job.id);
    else failed[String(job.id)] = lastError;
  }
  await rpc("push_done", { p_sent: sent, p_failed: failed, p_dead_tokens: dead });
  return Response.json({ claimed: jobs.length, sent: sent.length, failed: Object.keys(failed).length, dead: dead.length });
});
