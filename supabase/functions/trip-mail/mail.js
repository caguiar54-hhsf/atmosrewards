// Takes in a forwarded trip email. Resend calls this when mail arrives; the text is put in the
// owner's own storage, and the app asks them to look it over before anything becomes a trip.
//
// Mail is kept only if all of these hold: Resend signed the request, the address carries a
// person's private code, and the sender is that person, someone they've allowed, or the airline
// (its site can email an itinerary straight here).
const MAX_WAITING = 20;
const MAX_TEXT = 60000;

const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

export async function verified(headers, body, secret, now = Date.now()) {
  const id = headers.get("svix-id");
  const time = headers.get("svix-timestamp");
  const given = headers.get("svix-signature");
  if (!secret || !id || !time || !given) return false;
  if (!(Math.abs(now / 1000 - Number(time)) <= 300)) return false;
  try {
    const key = await crypto.subtle.importKey("raw", bytes(secret.trim().replace(/^whsec_/, "")), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const signed = new TextEncoder().encode(`${id}.${time}.${body}`);
    for (const part of given.split(" ")) {
      const [version, signature] = part.split(",");
      if (version === "v1" && signature && (await crypto.subtle.verify("HMAC", key, bytes(signature), signed))) return true;
    }
  } catch {
    // a malformed secret or signature is simply not valid
  }
  return false;
}

const bare = (address) => (String(address || "").match(/<([^>]+)>/)?.[1] || String(address || "")).trim().toLowerCase();
const AIRLINE = /@([a-z0-9-]+\.)*(alaskaair|hawaiianairlines)\.com$/;
export const codeIn = (addresses) => addresses.map((a) => bare(a).match(/^trips-([a-f0-9]{20})@/)?.[1]).find(Boolean) || null;

const ENTITIES = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", reg: "\u00ae" };
export function htmlToText(html) {
  return String(html || "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\b[^>]*>|<\/(p|div|td|th|tr|li|h\d|table)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(x?)([0-9a-f]+);/gi, (m, hex, n) => {
      const code = parseInt(n, hex ? 16 : 10);
      return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : " ";
    })
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m)
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n[ \n]*/g, "\n")
    .trim();
}
// The plain version when it lists the flights, otherwise the formatted one.
const stops = (text) => (text.match(/\([A-Z]{3}\)/g) || []).length;
export function readable(email) {
  const plain = String(email.text || "").trim();
  const formatted = htmlToText(email.html);
  return (stops(formatted) > stops(plain) || !plain ? formatted : plain).slice(0, MAX_TEXT);
}

export function makeHandler({ env, fetch }) {
  const reply = (status, message) => new Response(message, { status });
  const db = async (path, init = {}) => {
    const key = env("SUPABASE_SERVICE_ROLE_KEY");
    const res = await fetch(`${env("SUPABASE_URL")}${path}`, {
      ...init,
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...init.headers },
    });
    if (!res.ok) throw new Error(`storage ${res.status}`);
    return init.method === "POST" ? null : res.json();
  };
  const rows = (query) => db(`/rest/v1/kv_store?${new URLSearchParams(query)}`);

  return async (req) => {
    if (req.method !== "POST") return reply(405, "POST only");
    const body = await req.text();
    if (!(await verified(req.headers, body, env("RESEND_WEBHOOK_SECRET")))) return reply(401, "not signed by Resend");
    const event = JSON.parse(body);
    if (event.type !== "email.received") return reply(200, "ignored");
    const data = event.data || {};

    const code = codeIn([data.to, data.received_for, data.cc, data.bcc].flat().filter(Boolean));
    if (!code) return reply(200, "ignored");
    try {
      const [owner] = await rows({ select: "user_id", key: "eq.atmos-mail-code", value: `eq.${code}`, limit: "1" });
      if (!owner) return reply(200, "ignored");
      const user = await db(`/auth/v1/admin/users/${owner.user_id}`);
      const [extra] = await rows({ select: "value", key: "eq.atmos-mail-senders", user_id: `eq.${owner.user_id}` });
      const allowed = [user.email, ...(extra ? JSON.parse(extra.value) : [])].map(bare);
      const from = bare(data.from);
      // The reason shows in Resend's webhook log, to help when an email doesn't turn up.
      if (!allowed.includes(from) && !AIRLINE.test(from)) return reply(200, `ignored: mail from ${from.split("@")[1]} isn't allowed`);

      const waiting = await rows({ select: "key", user_id: `eq.${owner.user_id}`, key: "like.atmos-inbox-*" });
      if (waiting.length >= MAX_WAITING) return reply(200, "ignored");

      const got = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(data.email_id)}`, {
        headers: { Authorization: `Bearer ${(env("RESEND_API_KEY") || "").trim()}` },
      });
      if (!got.ok) throw new Error(`resend ${got.status}`);
      const email = await got.json();
      const now = new Date().toISOString();
      await db("/rest/v1/kv_store?on_conflict=user_id,key", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({
          user_id: owner.user_id,
          key: `atmos-inbox-${data.email_id}`,
          value: JSON.stringify({ at: data.created_at || now, subject: String(data.subject || "").slice(0, 200), text: readable(email) }),
          updated_at: now,
        }),
      });
      return reply(200, "saved");
    } catch (e) {
      console.error("trip-mail:", e.message); // never the email itself
      return reply(500, "try again"); // Resend retries
    }
  };
}
