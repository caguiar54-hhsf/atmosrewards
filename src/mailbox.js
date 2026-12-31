// Trip emails forwarded to the app. supabase/functions/trip-mail puts each one in this person's own
// storage as atmos-inbox-<id>; it's deleted once it's added or dismissed.

// The receiving address's domain from Resend. Until it's set, the feature stays out of the menu.
export const MAIL_DOMAIN = import.meta.env.VITE_MAIL_DOMAIN || "";

const PREFIX = "atmos-inbox-";
const read = async (key) => (await window.storage.get(key))?.value ?? null;

export async function loadInbox() {
  try {
    const { keys } = (await window.storage.list(PREFIX)) || { keys: [] };
    const mails = await Promise.all(keys.map(async (key) => ({ key, ...JSON.parse((await read(key)) || "{}") })));
    return mails.filter((m) => m.text !== undefined).sort((a, b) => (a.at < b.at ? -1 : 1));
  } catch {
    return null; // offline or similar: keep whatever is showing
  }
}
export const removeMail = (key) => window.storage.delete(key);

// The private code in this person's address, made the first time it's needed.
export async function mailAddress() {
  let code = await read("atmos-mail-code");
  if (!code) {
    code = Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => b.toString(16).padStart(2, "0")).join("");
    if (!(await window.storage.set("atmos-mail-code", code))) throw new Error("not saved");
  }
  return `trips-${code}@${MAIL_DOMAIN}`;
}
export const loadSenders = async () => JSON.parse((await read("atmos-mail-senders")) || "[]");
export const saveSenders = (list) => window.storage.set("atmos-mail-senders", JSON.stringify(list));

export const mailTitle = (m) => m.subject.replace(/^\s*((fwd?|re)\s*:\s*)+/i, "").trim() || "Trip email";
